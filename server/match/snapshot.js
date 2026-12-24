// Builds one client's view of the world: only what their team can see, as a
// delta against what was last sent (the transport is reliable and ordered).

import { TILE, TICK_RATE, FLAG, ORDER_CODE } from '../../shared/constants.js';
import { typeCode } from '../../shared/data/index.js';
import { S2C, encodeRLE } from '../../shared/protocol.js';
import { facingIndex } from '../sim/systems/angles.js';
import { oreLevel } from '../sim/systems/harvesting.js';

function unitOrderCode(u) {
  switch (u.order.type) {
    case 'move':
      return ORDER_CODE.MOVE;
    case 'amove':
      return ORDER_CODE.AMOVE;
    case 'attack':
      return ORDER_CODE.ATTACK;
    case 'capture':
      return ORDER_CODE.CAPTURE;
    case 'deploy':
      return ORDER_CODE.DEPLOY;
    case 'boarding':
      return ORDER_CODE.BUILD;
    case 'harvest':
    case 'return': {
      const phase = u.harvest.phase;
      if (phase === 'unloading') return ORDER_CODE.UNLOAD;
      if (phase === 'toRefinery') return ORDER_CODE.RETURN;
      if (phase === 'seek') return ORDER_CODE.SEEK;
      if (phase === 'wait') return ORDER_CODE.WAIT;
      return ORDER_CODE.HARVEST;
    }
    default:
      return u.targetId ? ORDER_CODE.ATTACK : ORDER_CODE.IDLE;
  }
}

export function encodeUnit(u, allied) {
  let flags = 0;
  if (u.moving) flags |= FLAG.MOVING;
  if (u.empUntil > 0) flags |= FLAG.DISABLED;
  if (u.stealthUntil > 0) flags |= FLAG.STEALTH;
  if (u.harvest) {
    if (u.harvest.phase === 'mining') flags |= FLAG.HARVESTING;
    if (u.harvest.phase === 'unloading') flags |= FLAG.UNLOADING;
    if (u.cargo > 0) flags |= FLAG.CARRYING;
  }
  return [
    u.id, typeCode(u.type), u.owner,
    Math.round(u.x * TILE), Math.round(u.y * TILE), Math.ceil(u.hp),
    facingIndex(u.facing), facingIndex(u.turret), flags,
    u.harvest ? Math.round((u.cargo / 700) * 100) : 0,
    allied ? unitOrderCode(u) : 0,
  ];
}

export function encodeBuilding(sim, b, allied) {
  let flags = 0;
  const player = sim.players[b.owner];
  if (!b.built) flags |= FLAG.CONSTRUCTING;
  if (b.repairing) flags |= FLAG.REPAIRING;
  if ((b.empUntil || 0) > 0) flags |= FLAG.DISABLED;
  if (player.power.low && (b.def.needsPower || b.def.lowPowerSight || b.def.superweapon)) flags |= FLAG.UNPOWERED;
  if (b.ready) flags |= FLAG.READY;
  let aux = 0;
  if (b.queue.length && allied) aux = Math.round(b.job.progress * 100);
  else if (b.garrison && allied) aux = b.garrison.length;
  return [
    b.id, typeCode(b.type), b.owner, b.tx, b.ty, Math.ceil(b.hp),
    Math.round(b.progress * 100), flags, b.def.weapon ? facingIndex(b.turret) : 0, aux,
  ];
}

export class Snapshotter {
  constructor(sim, playerIndex) {
    this.sim = sim;
    this.playerIndex = playerIndex;
    const n = sim.grid.n * sim.grid.n;
    this.sent = new Map(); // id -> {key, gen}
    this.gen = 0;
    this.sentFog = new Uint8Array(n);
    this.knownOre = new Uint8Array(n);
    for (let i = 0; i < n; i++) this.knownOre[i] = oreLevel(sim.map.ore[i]);
    this.pendingOre = new Set();
    this.pendingEvents = [];
    this.lastMe = '';
    this.lastGlobal = '';
  }

  get player() {
    return this.sim.players[this.playerIndex];
  }

  /** Spectators (eliminated players, or after the match) see everything. */
  get reveal() {
    return this.player.defeated || this.sim.winner !== undefined;
  }

  visibleIndex(i) {
    return this.reveal || this.sim.fog.isVisible(this.player.team, i);
  }

  visibleTo(e) {
    return this.reveal || this.sim.fog.canSee(this.player.team, e);
  }

  /** Called every tick, even when no snapshot is sent, so nothing is lost. */
  collect() {
    for (const i of this.sim.oreDirty) this.pendingOre.add(i);
    const team = this.player.team;
    const n = this.sim.grid.n;
    for (const e of this.sim.events) {
      let keep = false;
      if (e.global) keep = true;
      else if (e.player !== undefined) keep = e.player === this.playerIndex;
      else if (e.team !== undefined && e.team === team) keep = true;
      else if (e.points) keep = e.points.some((p) => this.visibleIndex(Math.floor(p.y) * n + Math.floor(p.x)));
      if (keep) this.pendingEvents.push([e.type, ...e.data]);
    }
    if (this.pendingEvents.length > 600) this.pendingEvents.splice(0, this.pendingEvents.length - 600);
  }

  fogToggles() {
    const sim = this.sim;
    const vis = sim.fog.visCount.get(this.player.team);
    const reveal = this.reveal;
    const out = [];
    const sent = this.sentFog;
    for (let i = 0; i < sent.length; i++) {
      const v = reveal || vis[i] > 0 ? 1 : 0;
      if (v !== sent[i]) {
        sent[i] = v;
        out.push(i);
      }
    }
    return out;
  }

  oreChanges(toggled) {
    const ore = this.sim.grid.ore;
    const out = [];
    const check = (i) => {
      if (!this.visibleIndex(i)) return;
      const level = oreLevel(ore[i]);
      if (level !== this.knownOre[i]) {
        this.knownOre[i] = level;
        out.push(i, level);
      }
    };
    for (const i of this.pendingOre) check(i);
    this.pendingOre.clear();
    for (const i of toggled) check(i);
    return out;
  }

  entityChanges() {
    const sim = this.sim;
    const team = this.player.team;
    const gen = ++this.gen;
    const changed = [];
    const process = (e, rec) => {
      const key = rec.join(',');
      const entry = this.sent.get(e.id);
      if (!entry) {
        this.sent.set(e.id, { key, gen });
        changed.push(rec);
      } else {
        entry.gen = gen;
        if (entry.key !== key) {
          entry.key = key;
          changed.push(rec);
        }
      }
    };
    for (const u of sim.units) {
      if (u.dead || u.loaded || !this.visibleTo(u)) continue;
      process(u, encodeUnit(u, u.team === team));
    }
    for (const b of sim.buildings) {
      if (b.dead || !this.visibleTo(b)) continue;
      process(b, encodeBuilding(sim, b, b.team === team));
    }
    const removed = [];
    for (const [id, entry] of this.sent) {
      if (entry.gen !== gen) {
        removed.push(id, sim.entities.has(id) ? 0 : 1);
        this.sent.delete(id);
      }
    }
    return { changed, removed };
  }

  /** Private state of this player (credits, power, queues). */
  me() {
    const sim = this.sim;
    const p = this.player;
    const q = (s) => (s ? [typeCode(s.type), Math.floor(s.progress * 100), s.ready ? 1 : 0] : null);
    const queues = [];
    const rally = [];
    for (const b of sim.buildings) {
      if (b.dead || b.owner !== p.index) continue;
      if (b.queue.length) queues.push([b.id, Math.floor(b.job.progress * 100), ...b.queue.map(typeCode)]);
      if (b.rally) rally.push([b.id, Math.round(b.rally.x * TILE), Math.round(b.rally.y * TILE)]);
    }
    const cooldowns = {};
    for (const [id, until] of Object.entries(p.cooldowns || {})) {
      const left = Math.ceil((+until - sim.tick) / TICK_RATE);
      if (left > 0) cooldowns[id] = left;
    }
    const allies = [];
    for (const o of sim.players) {
      if (o.index === p.index || o.index === sim.neutralIndex || o.team !== p.team || o.defeated) continue;
      allies.push([o.index, Math.floor(o.credits), o.isBot ? 1 : 0, o.defeated ? 1 : 0, o.name]);
    }
    return {
      c: Math.floor(p.credits),
      p: [p.power.produced, p.power.consumed],
      s: q(p.structureQueue),
      d: q(p.defenseQueue),
      q: queues,
      y: rally,
      st: p.stalled ? 1 : 0,
      x: p.defeated ? 1 : 0,
      xp: Math.floor(p.xp || 0),
      lvl: p.level || 1,
      pend: p.pendingSkillGroups || [],
      sk: p.skills || [],
      cd: cooldowns,
      up: [...(p.upgrades || [])],
      uq: p.upgradeQueue ? [p.upgradeQueue.type, Math.floor(p.upgradeQueue.job.progress * 100)] : null,
      ally: allies,
    };
  }

  /** Information everybody gets: superweapon clocks and incoming strikes. */
  global() {
    const sim = this.sim;
    const sw = [];
    for (const b of sim.buildings) {
      if (b.dead || !b.built || !b.def.superweapon) continue;
      sw.push([b.owner, Math.ceil(sim.superweaponTime - b.charge), b.ready ? 1 : 0, sim.players[b.owner].power.low ? 1 : 0]);
    }
    const strikes = sim.strikes.map((s) => [s.owner, Math.round(s.x * TILE), Math.round(s.y * TILE), Math.ceil(s.ticks / TICK_RATE)]);
    return { sw, st: strikes };
  }

  build() {
    const fog = this.fogToggles();
    const ore = this.oreChanges(fog);
    const { changed, removed } = this.entityChanges();
    const msg = { t: S2C.SNAPSHOT, k: this.sim.tick };
    if (changed.length) msg.e = changed;
    if (removed.length) msg.r = removed;
    if (fog.length) msg.f = fog;
    if (ore.length) msg.o = ore;
    const me = JSON.stringify(this.me());
    if (me !== this.lastMe) {
      this.lastMe = me;
      msg.me = JSON.parse(me);
    }
    const global = JSON.stringify(this.global());
    if (global !== this.lastGlobal) {
      this.lastGlobal = global;
      msg.g = JSON.parse(global);
    }
    if (this.pendingEvents.length) {
      msg.ev = this.pendingEvents;
      this.pendingEvents = [];
    }
    return msg;
  }

  /** Full state for a client that just joined (match start or rejoin). */
  buildFull() {
    this.sent.clear();
    this.sentFog.fill(0);
    this.lastMe = '';
    this.lastGlobal = '';
    const msg = this.build();
    delete msg.f;
    msg.full = 1;
    msg.fv = encodeRLE(this.sentFog);
    msg.fx = encodeRLE(this.sim.fog.explored.get(this.player.team));
    msg.ol = Array.from(this.knownOre);
    return msg;
  }
}
