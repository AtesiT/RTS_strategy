// The authoritative world: entities, players and the fixed-order tick.

import { MAP_SIZE, TICK_RATE, DEFAULT_CREDITS, SUPERWEAPON, TILE } from '../../shared/constants.js';
import { UNITS, BUILDINGS, typeCode } from '../../shared/data/index.js';
import { generateMap } from '../../shared/mapgen.js';
import { createRng } from '../../shared/rng.js';
import { EV } from '../../shared/protocol.js';
import { Grid } from './grid.js';
import { SpatialHash } from './spatial.js';
import { Pathfinder } from './pathfinding.js';
import { createUnit, createBuilding, distanceToBuilding } from './entities.js';
import { applyCommand } from './commands.js';
import { updateProduction, updateConstructionAndRepair, spawnFromProducer } from './systems/production.js';
import { updatePower } from './systems/power.js';
import { updateOrders, setOrder } from './systems/orders.js';
import { updateMovement, separateUnits } from './systems/movement.js';
import { updateCombat, updateProjectiles } from './systems/combat.js';
import { updateSuperweapons } from './systems/superweapon.js';
import { gainXp, refreshMods, updateGenerals } from './systems/generals.js';
import { ejectPassengers, detachPassenger, loadList } from './systems/transport.js';
import { updateNeutrals } from './systems/neutrals.js';
import { regrowOre } from './systems/harvesting.js';
import { Fog } from './systems/fog.js';
import { updateVictory } from './systems/victory.js';

const START_FORCE = ['rifle', 'rifle', 'rifle', 'rocket', 'buggy'];

export class Simulation {
  /**
   * @param {object} options
   * @param {number} options.seed
   * @param {{name:string, team:number, color:number, isBot:boolean, start:number}[]} options.players
   */
  constructor({ seed = 1, mapKind = 'desert', players, startCredits = DEFAULT_CREDITS, superweaponTime = SUPERWEAPON.defaultCharge }) {
    this.seed = seed;
    this.mapKind = mapKind;
    this.map = generateMap(seed, mapKind);
    this.grid = new Grid(this.map);
    this.spatial = new SpatialHash(MAP_SIZE);
    this.pathfinder = new Pathfinder(this.grid);
    this.rng = createRng(seed ^ 0x5eed);
    this.entities = new Map();
    this.units = [];
    this.buildings = [];
    this.projectilePool = []; // pooled projectiles
    this.projectiles = [];
    this.abilityShots = [];
    this.strikes = [];
    this.radiation = [];
    this.events = [];
    this.oreClaims = new Map();
    this.oreDirty = new Set();
    this.nextId = 1;
    this.tick = 0;
    this.superweaponTime = superweaponTime;
    this.winner = undefined;
    this.eliminated = new Set();
    this.typeCache = new Map();

    this.players = players.map((p, index) => ({
      index,
      name: p.name,
      team: p.team,
      color: p.color,
      isBot: p.isBot,
      start: p.start,
      credits: startCredits,
      buildSpeed: p.buildSpeed ?? 1,
      incomeBonus: p.incomeBonus ?? 1,
      power: { produced: 0, consumed: 0, low: false },
      structureQueue: null,
      defenseQueue: null,
      general: p.general || 'tank',
      difficulty: p.difficulty || 'normal',
      xp: 0,
      level: 1,
      pendingSkillGroups: [],
      skills: [],
      cooldowns: {},
      upgrades: new Set(),
      upgradeQueue: null,
      mods: null,
      defeated: false,
      stalled: false,
      lastAlert: { tick: -10000, x: 0, y: 0 },
      stats: { unitsBuilt: 0, unitsLost: 0, kills: 0, buildingsLost: 0, buildingsDestroyed: 0, earned: 0, score: 0 },
    }));
    // Neutral pseudo-player: owns capturable sites, never fights, not in teams.
    this.neutralIndex = this.players.length;
    this.players.push({
      index: this.neutralIndex, name: 'Neutral', team: 0, color: 8, isBot: false, start: -1,
      general: 'tank', difficulty: 'normal', credits: 0, buildSpeed: 1, incomeBonus: 1,
      power: { produced: 0, consumed: 0, low: false }, structureQueue: null, defenseQueue: null,
      xp: 0, level: 1, pendingSkillGroups: [], skills: [], cooldowns: {}, upgrades: new Set(),
      upgradeQueue: null, mods: null, defeated: false, stalled: false,
      lastAlert: { tick: -10000, x: 0, y: 0 },
      stats: { unitsBuilt: 0, unitsLost: 0, kills: 0, buildingsLost: 0, buildingsDestroyed: 0, earned: 0, score: 0 },
    });
    this.teams = [...new Set(this.players.slice(0, this.neutralIndex).map((p) => p.team))];
    this.fog = new Fog(this.grid, this.teams);
    for (const player of this.players) refreshMods(this, player);

    for (const player of this.players.slice(0, this.neutralIndex)) this.setupBase(player);
    for (const site of this.map.neutrals || []) this.addBuilding(site.type, this.neutralIndex, site.tx, site.ty, true);
    updatePower(this);
    this.fog.updateAll(this);
    this.events.length = 0;
  }

  setupBase(player) {
    const s = this.map.starts[player.start];
    this.addBuilding('cyard', player.index, s.x - 1, s.y - 1, true);
    // Starting force in an arc facing the centre of the map.
    const c = this.map.size / 2;
    const angle = Math.atan2(c - s.y, c - s.x);
    START_FORCE.forEach((type, i) => {
      const spread = (i - (START_FORCE.length - 1) / 2) * 0.35;
      const x = s.x + 0.5 + Math.cos(angle + spread) * 4;
      const y = s.y + 0.5 + Math.sin(angle + spread) * 4;
      const p = this.pathfinder.nearestPassable(x, y) || { x: s.x + 3, y: s.y };
      const u = this.addUnit(type, player.index, p.x + 0.5, p.y + 0.5);
      u.facing = angle;
      u.turret = angle;
    });
  }

  // -------------------------------------------------------------------------
  // Entity lifecycle

  addUnit(type, ownerIndex, x, y) {
    const u = createUnit(this.nextId++, type, this.players[ownerIndex], x, y);
    this.entities.set(u.id, u);
    this.units.push(u);
    this.fog.update(this, u);
    return u;
  }

  addBuilding(type, ownerIndex, tx, ty, built = true) {
    const b = createBuilding(this.nextId++, type, this.players[ownerIndex], tx, ty);
    this.entities.set(b.id, b);
    this.buildings.push(b);
    this.grid.occupy(b);
    for (let y = b.ty; y < b.ty + b.h; y++) {
      for (let x = b.tx; x < b.tx + b.w; x++) {
        this.grid.ore[y * this.grid.n + x] = 0;
        this.markOre(y * this.grid.n + x);
      }
    }
    if (!built) {
      b.built = false;
      b.progress = 0;
      b.hp = b.maxHp * 0.25;
    }
    this.shoveUnits(b);
    this.typeCache.clear();
    this.fog.update(this, b);
    return b;
  }

  /** Moves units out from under a newly placed footprint. */
  shoveUnits(b) {
    for (const u of this.units) {
      if (u.dead || distanceToBuilding(u.x, u.y, b) > 0.05) continue;
      const p = this.pathfinder.nearestPassable(u.x, u.y, 8);
      if (p) {
        u.x = p.x + 0.5;
        u.y = p.y + 0.5;
        u.path = null;
        u.homeX = u.x;
        u.homeY = u.y;
      }
    }
  }

  completeBuilding(b) {
    b.built = true;
    b.progress = 1;
    this.typeCache.clear();
    refreshMods(this, this.players[b.owner]);
    this.emit(EV.BUILT, { player: b.owner, data: [b.id, typeCode(b.type)] });
    if (b.def.freeUnit && !b.freeUnitGiven) {
      b.freeUnitGiven = true;
      spawnFromProducer(this, b, b.def.freeUnit);
    }
  }

  /** Removes an entity. `options.silent` skips death effects (deploy, consume). */
  destroy(e, killerOwner = -1, options = {}) {
    if (e.dead) return;
    e.dead = true;
    e.hp = 0;
    this.entities.delete(e.id);
    this.fog.remove(e);
    const player = this.players[e.owner];
    if (e.passengers || e.garrison) ejectPassengers(this, e);
    if (e.loaded) detachPassenger(this, e);
    if (e.kind === 'building') {
      this.grid.vacate(e);
      this.typeCache.clear();
    }
    if (!options.silent && !options.sold) {
      const killer = this.players[killerOwner];
      if (killer && killer.team !== e.team) {
        if (e.kind === 'unit') killer.stats.kills++;
        else killer.stats.buildingsDestroyed++;
        killer.stats.score += e.def.cost;
        gainXp(this, killer, Math.max(5, Math.round((e.def.cost || 200) / (e.kind === 'unit' ? 25 : 8))));
      }
      if (e.kind === 'unit') player.stats.unitsLost++;
      else player.stats.buildingsLost++;
    }
    if (!options.silent) {
      this.emit(EV.DEATH, {
        points: [e],
        data: [e.id, typeCode(e.type), Math.round(e.x * TILE), Math.round(e.y * TILE), e.owner, options.sold ? 1 : 0],
      });
    }
    if (e.harvest && e.harvest.tile >= 0 && this.oreClaims.get(e.harvest.tile) === e.id) this.oreClaims.delete(e.harvest.tile);
    // Destroyed neutral sites leave a ruin an Engineer can restore.
    if (e.kind === 'building' && e.def.neutral && !e.def.ruin && !options.sold && !options.silent) {
      const ruinType = e.w >= 3 ? 'ruin3' : e.w === 2 ? 'ruin2' : 'ruin1';
      const ruin = this.addBuilding(ruinType, this.neutralIndex, e.tx, e.ty, true);
      ruin.restoreType = e.type;
      ruin.hp = 1;
      ruin.maxHp = 1;
      ruin.built = true;
      ruin.progress = 1;
    }
    if (e.kind === 'building') refreshMods(this, this.players[e.owner]);
  }

  capture(engineer, b) {
    const newOwner = this.players[engineer.owner];
    if (b.def.ruin && b.restoreType) {
      // Restoring a neutral site: the original building rises, full HP, yours.
      const original = b.restoreType;
      b.type = original;
      b.def = BUILDINGS[original];
      const [w, h] = b.def.size;
      b.w = w;
      b.h = h;
      b.x = b.tx + w / 2;
      b.y = b.ty + h / 2;
      b.maxHp = b.def.hp;
      b.hp = b.maxHp;
      b.progress = 1;
      b.built = true;
      b.restoreType = null;
      this.grid.vacate(b);
      this.grid.occupy(b);
      b.owner = newOwner.index;
      b.team = newOwner.team;
      b.queue = [];
      b.job = { progress: 0, paid: 0 };
      b.repairing = false;
      b.rally = null;
      this.typeCache.clear();
      this.fog.remove(b);
      this.fog.update(this, b);
      refreshMods(this, newOwner);
      this.emit(EV.CAPTURED, { global: false, points: [b], data: [b.id, newOwner.index, this.neutralIndex] });
      this.destroy(engineer, -1, { silent: true });
      return;
    }
    if (b.garrison?.length) ejectPassengers(this, b);
    if (b.team === engineer.team) {
      b.hp = b.maxHp;
    } else {
      const oldOwner = b.owner;
      this.fog.remove(b);
      b.owner = newOwner.index;
      b.team = newOwner.team;
      b.queue = [];
      b.job = { progress: 0, paid: 0 };
      b.repairing = false;
      b.rally = null;
      this.typeCache.clear();
      this.fog.update(this, b);
      this.emit(EV.CAPTURED, { global: false, points: [b], data: [b.id, newOwner.index, oldOwner] });
      this.emit(EV.ALERT, { player: oldOwner, data: [Math.round(b.x * TILE), Math.round(b.y * TILE), 'captured'] });
    }
    this.destroy(engineer, -1, { silent: true });
  }

  deploy(mcv, tx, ty) {
    const owner = mcv.owner;
    this.destroy(mcv, -1, { silent: true });
    const b = this.addBuilding('cyard', owner, tx, ty, false);
    this.emit(EV.PLACED, { points: [b], data: [b.id, typeCode('cyard'), tx, ty, owner] });
  }

  setOrder(u, order) {
    setOrder(this, u, order);
  }

  // -------------------------------------------------------------------------
  // Helpers used by systems

  /** Completed building types owned by a player (cached until buildings change). */
  ownedTypes(ownerIndex) {
    let set = this.typeCache.get(ownerIndex);
    if (!set) {
      set = new Set();
      for (const b of this.buildings) if (!b.dead && b.built && b.owner === ownerIndex) set.add(b.type);
      this.typeCache.set(ownerIndex, set);
    }
    return set;
  }

  addCredits(ownerIndex, amount) {
    const player = this.players[ownerIndex];
    const gain = amount * player.incomeBonus;
    player.credits += gain;
    player.stats.earned += gain;
    player.stats.score += Math.round(gain * 0.1);
  }

  markOre(i) {
    this.oreDirty.add(i);
  }

  /** Raises "under attack" alerts for bases and harvesters, rate limited. */
  noteAttack(target) {
    if (target.kind !== 'building' && !target.harvest) return;
    const player = this.players[target.owner];
    const last = player.lastAlert;
    const far = Math.hypot(target.x - last.x, target.y - last.y) > 24;
    if (this.tick - last.tick < TICK_RATE * (far ? 5 : 20)) return;
    last.tick = this.tick;
    last.x = target.x;
    last.y = target.y;
    const kind = target.harvest ? 'harvester' : 'base';
    this.emit(EV.ALERT, { player: target.owner, data: [Math.round(target.x * TILE), Math.round(target.y * TILE), kind] });
  }

  emit(type, { player, team, global = false, points, data = [] }) {
    this.events.push({ type, player, team, global, points: points ? points.map((p) => ({ x: p.x, y: p.y })) : null, data });
  }

  applyCommand(playerIndex, cmd) {
    return applyCommand(this, playerIndex, cmd);
  }

  // -------------------------------------------------------------------------
  // Tick

  rebuildSpatial() {
    this.spatial.clear();
    for (const u of this.units) if (!u.dead && !u.loaded) this.spatial.insert(u);
  }

  step() {
    this.tick++;
    updateProduction(this);
    updateGenerals(this);
    updateNeutrals(this);
    if (this.tick % 4 === 1) updatePower(this);
    this.rebuildSpatial();
    updateOrders(this);
    updateMovement(this);
    this.rebuildSpatial();
    separateUnits(this);
    updateCombat(this);
    updateProjectiles(this);
    updateSuperweapons(this);
    updateConstructionAndRepair(this);
    if (this.tick % TICK_RATE === 0) regrowOre(this);
    if (this.tick % 2 === 0) this.fog.updateAll(this);
    this.sweep();
    if (this.tick % 10 === 0) updateVictory(this);
  }

  sweep() {
    let w = 0;
    for (const u of this.units) if (!u.dead) this.units[w++] = u;
    this.units.length = w;
    w = 0;
    for (const b of this.buildings) if (!b.dead) this.buildings[w++] = b;
    this.buildings.length = w;
  }

  get time() {
    return this.tick / TICK_RATE;
  }
}

export { UNITS, BUILDINGS };
