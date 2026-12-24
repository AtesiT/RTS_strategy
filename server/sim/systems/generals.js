// Generals: experience and levels, skill choices, active abilities, research
// upgrades and the combined modifier calculator used by combat/movement/
// production. All effects are data-driven from shared/data/generals.js and
// shared/data/upgrades.js.

import { DT, TICK_RATE, TILE, XP_LEVELS } from '../../../shared/constants.js';
import { GENERALS, UPGRADES, choicesAt, skillById } from '../../../shared/data/index.js';
import { EV } from '../../../shared/protocol.js';
import { categoryOf } from '../entities.js';
import { splashDamage } from './combat.js';

export { categoryOf };

const AURAS = {
  foundry: { hp: { vehicles: 1.25 }, damage: { vehicles: 1.15 }, desc: 'Foundry aura' },
  muster: { damage: { infantry: 1.15 }, speed: { infantry: 1.1 } },
  airfield: { speed: { air: 1.15 }, damage: { air: 1.1 } },
  fleetcommand: { hp: { ships: 1.2 }, range: { ships: 1 } },
  blacksite: { stealthNetwork: true },
};

function blankMods() {
  return {
    damage: {}, hp: {}, speed: {}, sight: {}, cost: {}, range: {}, regen: {}, reload: {},
    build: 1, damageVsAir: 1, captureSpeed: 1,
    stealthNetwork: false, permanentCloak: false, stealthIdle: false, grants: new Set(),
  };
}

function mergeMods(into, mods) {
  if (!mods) return;
  for (const key of ['damage', 'hp', 'speed', 'cost', 'reload']) {
    if (!mods[key]) continue;
    for (const [cat, v] of Object.entries(mods[key])) into[key][cat] = (into[key][cat] ?? 1) * (typeof v === 'number' && v <= 2.5 && key !== 'regen' ? v : v);
  }
  for (const key of ['sight', 'range', 'regen']) {
    if (!mods[key]) continue;
    for (const [cat, v] of Object.entries(mods[key])) into[key][cat] = (into[key][cat] ?? 0) + v;
  }
  if (mods.build) into.build *= mods.build;
  if (mods.damageVsAir) into.damageVsAir *= mods.damageVsAir;
  if (mods.captureSpeed && mods.captureSpeed > into.captureSpeed) into.captureSpeed = mods.captureSpeed;
  if (mods.stealthNetwork) into.stealthNetwork = true;
  if (mods.permanentCloak) into.permanentCloak = true;
  if (mods.stealthIdle) into.stealthIdle = true;
  for (const g of mods.grants || []) into.grants.add(g);
}

export function ownsBuilding(sim, player, type) {
  return sim.buildings.some((b) => !b.dead && b.built && b.owner === player.index && b.type === type);
}

/** Recomputes a player's modifiers from general, skills, upgrades and auras. */
export function refreshMods(sim, player) {
  if (!player || player.index < 0) return player?.mods;
  const mods = blankMods();
  const general = GENERALS[player.general] || GENERALS.tank;
  // Aura building the general brings with them.
  const aura = AURAS[general.auraBuilding];
  if (aura && ownsBuilding(sim, player, general.auraBuilding)) mergeMods(mods, aura);
  for (const skillId of player.skills) {
    const skill = skillById(player.general, skillId);
    if (!skill) continue;
    if (skill.requiresBuilding && !ownsBuilding(sim, player, skill.requiresBuilding)) continue;
    mergeMods(mods, skill.mods);
    if (skill.grants) for (const g of skill.grants) mods.grants.add(g);
  }
  for (const upgradeId of player.upgrades) {
    const upgrade = UPGRADES[upgradeId];
    if (!upgrade) continue;
    mergeMods(mods, upgrade.mods);
    if (upgrade.grants) for (const g of upgrade.grants) mods.grants.add(g);
  }
  const old = player.mods;
  player.mods = mods;
  // Rescale existing units' HP pools when their category multiplier changed.
  if (old && sim.units) {
    for (const cat of Object.keys(mods.hp)) {
      const before = old.hp[cat] ?? 1;
      const after = mods.hp[cat] ?? 1;
      if (Math.abs(after - before) < 1e-6) continue;
      for (const u of sim.units) {
        if (u.dead || u.owner !== player.index || categoryOf(u.def) !== cat) continue;
        const ratio = u.hp / u.maxHp;
        u.maxHp = Math.max(1, Math.round(u.maxHp * (after / before)));
        u.hp = Math.min(u.maxHp, Math.max(1, Math.round(u.maxHp * ratio)));
      }
    }
  }
  return mods;
}

// ------------------------------------------------------------ modifier reads

export const modOf = (player, group, cat) => player?.mods?.[group]?.[cat] ?? player?.mods?.[group]?.all ?? 1;
export const addOf = (player, group, cat) => (player?.mods?.[group]?.[cat] ?? 0) + (player?.mods?.[group]?.all ?? 0);
export function costMul(player, def) {
  return modOf(player, 'cost', categoryOf(def)) * modOf(player, 'cost', def.kind === 'infantry' ? 'infantry' : 'vehicles');
}
export function effectiveCost(player, def) {
  return Math.max(1, Math.round(def.cost * Math.min(2, costMul(player, def))));
}
export function sightBonus(player, e) {
  if (!player?.mods) return 0;
  return addOf(player, 'sight', e?.def ? categoryOf(e.def) : 'all');
}
export function isStealthed(sim, u) {
  if (!u || u.kind !== 'unit' || u.dead) return false;
  const tick = sim.tick;
  if (u.stealthUntil > tick) return true;
  const player = sim.players[u.owner];
  const mods = player?.mods;
  if (u.def.kind !== 'infantry') return false;
  if (u.def.stealth && !u.moving) return true;
  if (mods?.permanentCloak) return true;
  if (mods?.stealthIdle && !u.moving && !u.targetId) return true;
  if (mods?.stealthNetwork) {
    for (const b of sim.buildings) {
      if (!b.dead && b.built && b.owner === u.owner && b.type === 'blacksite' && Math.hypot(b.x - u.x, b.y - u.y) < 12) return true;
    }
  }
  return false;
}
export const isEmped = (sim, e) => e && !e.dead && (e.empUntil || 0) > sim.tick;

// ------------------------------------------------------------------ XP / skills

export function gainXp(sim, player, amount) {
  if (!player || player.index < 0 || player.defeated || !amount) return;
  player.xp += amount;
  while (player.level < XP_LEVELS.length && player.xp >= XP_LEVELS[player.level]) {
    player.level++;
    const group = choicesAt(player.general, player.level).map((s) => s.id);
    if (group.length) player.pendingSkillGroups.push(group);
    sim.emit(EV.LEVELUP, { player: player.index, data: [player.level] });
  }
}

export function chooseSkill(sim, player, skillId) {
  const groupIndex = player.pendingSkillGroups.findIndex((g) => g.includes(skillId));
  if (groupIndex < 0) return 'No such skill choice';
  player.pendingSkillGroups.splice(groupIndex, 1);
  player.skills.push(skillId);
  refreshMods(sim, player);
  sim.emit(EV.SKILL, { player: player.index, data: [skillId] });
  return null;
}

/** The ability definition for a skill id (owned skill or neutral-radar scan). */
export function abilityOf(sim, player, skillId) {
  const skill = skillById(player.general, skillId);
  if (skill?.ability && player.skills.includes(skillId)) return skill.ability;
  if (skillId === 'scan' && ownsBuilding(sim, player, 'neutralradar')) return { kind: 'scan', cooldown: 45, radius: 12, time: 12 };
  return null;
}

export function abilityReadyAt(player, skillId) {
  return player.cooldowns[skillId] || 0;
}

export function useAbility(sim, player, skillId, x = player.homeX ?? 64, y = player.homeY ?? 64) {
  const ability = abilityOf(sim, player, skillId);
  if (!ability) return 'Ability not available';
  if (sim.tick < abilityReadyAt(player, skillId)) return 'Ability on cooldown';
  const err = runAbility(sim, player, ability, x, y);
  if (err) return err;
  player.cooldowns[skillId] = sim.tick + ability.cooldown * TICK_RATE;
  sim.emit(EV.ABILITY, { team: player.team, data: [skillId, Math.round(x * TILE), Math.round(y * TILE)] });
  return null;
}

function runAbility(sim, player, ability, x, y) {
  const n = sim.grid.n;
  x = Math.max(1, Math.min(n - 1, x ?? player.x ?? 64));
  y = Math.max(1, Math.min(n - 1, y ?? player.y ?? 64));
  const source = { id: 0, owner: player.index, team: player.team };
  switch (ability.kind) {
    case 'supply':
      sim.addCredits(player.index, ability.amount || 1500);
      return null;
    case 'scan':
      sim.fog.addTempReveal(player.team, x, y, ability.radius || 11, sim.tick + (ability.time || 15) * TICK_RATE);
      sim.emit(EV.SCAN, { team: player.team, data: [Math.round(x * TILE), Math.round(y * TILE), Math.round((ability.radius || 11) * TILE)] });
      return null;
    case 'barrage': {
      for (let i = 0; i < (ability.shells || 5); i++) {
        const a = sim.rng.range(0, Math.PI * 2);
        const r = sim.rng.range(0, ability.radius || 3);
        sim.abilityShots.push({
          tick: sim.tick + Math.round(sim.rng.range(0, 0.9) * TICK_RATE),
          x: x + Math.cos(a) * r, y: y + Math.sin(a) * r,
          damage: ability.damage || 300, radius: 1.6, owner: player.index, team: player.team,
        });
      }
      return null;
    }
    case 'paradrop': {
      const type = ability.elite && player.general === 'infantry' ? 'guardsman' : 'rifle';
      for (let i = 0; i < (ability.count || 4); i++) {
        const a = (i / (ability.count || 4)) * Math.PI * 2;
        const spot = sim.pathfinder.nearestPassable(x + Math.cos(a) * 1.5, y + Math.sin(a) * 1.5, 8);
        if (!spot) continue;
        const u = sim.addUnit(type, player.index, spot.x + 0.5, spot.y + 0.5);
        u.facing = a;
      }
      sim.emit(EV.BOOM, { points: [{ x, y }], data: [Math.round(x * TILE), Math.round(y * TILE), 1, 'shell'] });
      return null;
    }
    case 'spawn_uav': {
      const u = sim.addUnit('uav', player.index, x, y);
      u.facing = Math.PI / 2;
      return null;
    }
    case 'landing': {
      const spot = sim.pathfinder.nearestPassable(x, y, 20, 'water') || sim.pathfinder.nearestPassable(x, y, 12);
      if (!spot) return 'No landing zone';
      const apc = sim.addUnit('amphib', player.index, spot.x + 0.5, spot.y + 0.5);
      for (let i = 0; i < 4; i++) {
        const t = sim.addUnit('rifle', player.index, apc.x, apc.y);
        t.loaded = true;
        t.carrierId = apc.id;
        apc.passengers.push(t.id);
        sim.fog.remove(t);
      }
      return null;
    }
    case 'cloak': {
      for (const u of sim.units) {
        if (u.dead || u.owner !== player.index || u.loaded) continue;
        if (ability.infantryOnly && u.def.kind !== 'infantry') continue;
        u.stealthUntil = sim.tick + (ability.time || 20) * TICK_RATE;
      }
      return null;
    }
    case 'emp': {
      for (const u of sim.units) {
        if (u.dead || u.loaded || u.team === player.team) continue;
        if (Math.hypot(u.x - x, u.y - y) <= (ability.radius || 4) + u.radius) u.empUntil = sim.tick + (ability.time || 6) * TICK_RATE;
      }
      for (const b of sim.buildings) {
        if (b.dead || b.team === player.team) continue;
        if (Math.hypot(b.x - x, b.y - y) <= (ability.radius || 4) + b.radius) b.empUntil = sim.tick + (ability.time || 6) * TICK_RATE;
      }
      sim.emit(EV.BOOM, { points: [{ x, y }], data: [Math.round(x * TILE), Math.round(y * TILE), 1, 'emp'] });
      return null;
    }
    case 'snipe': {
      const victims = sim.units.filter((u) => !u.dead && !u.loaded && u.team !== player.team && u.def.kind === 'infantry' && Math.hypot(u.x - x, u.y - y) <= (ability.radius || 2.5));
      for (const v of victims) splashDamage(sim, v.x, v.y, 0.4, ability.damage || 400, 'bullet', source);
      return null;
    }
    default:
      return 'Unknown ability';
  }
}

// ------------------------------------------------------------------- research

export function startResearch(sim, player, upgradeId) {
  const upgrade = UPGRADES[upgradeId];
  if (!upgrade) return 'Unknown upgrade';
  if (upgrade.general && upgrade.general !== player.general) return 'Available to another general';
  if (!ownsBuilding(sim, player, 'lab')) return 'Requires a Research Lab';
  if (player.upgrades.has(upgradeId)) return 'Already researched';
  if (player.upgradeQueue) return 'Research already in progress';
  player.upgradeQueue = { type: upgradeId, progress: 0, paid: 0 };
  return null;
}

export function cancelResearch(sim, player, upgradeId) {
  const q = player.upgradeQueue;
  if (!q || q.type !== upgradeId) return 'Nothing to cancel';
  player.credits += q.paid;
  player.upgradeQueue = null;
  return null;
}

function updateResearch(sim, player) {
  const q = player.upgradeQueue;
  if (!q) return;
  if (!ownsBuilding(sim, player, 'lab')) {
    player.credits += q.paid;
    player.upgradeQueue = null;
    return;
  }
  if (!sim.buildings.some((b) => !b.dead && b.built && b.owner === player.index && b.type === 'lab' && (b.empUntil || 0) <= sim.tick)) return;
  const upgrade = UPGRADES[q.type];
  const speed = (player.power.low ? 0.5 : 1) * (player.buildSpeed || 1) * (player.mods?.build || 1);
  let step = Math.min((DT * speed) / upgrade.time, 1 - q.progress);
  let due = upgrade.cost * step;
  if (player.credits < due) {
    step *= due > 0 ? player.credits / due : 0;
    due = player.credits;
  }
  player.credits -= due;
  q.paid += due;
  q.progress += step;
  if (q.progress >= 1 - 1e-9) {
    player.upgrades.add(q.type);
    player.upgradeQueue = null;
    refreshMods(sim, player);
    sim.emit(EV.RESEARCH, { player: player.index, data: [q.type] });
  }
}

// --------------------------------------------------------------------- gifting

export function giftCredits(sim, from, toIndex, amount) {
  const to = sim.players[toIndex];
  if (!to || to.index < 0 || to.team !== from.team || to.index === from.index) return 'You can only gift credits to allies';
  if (!Number.isFinite(amount) || amount <= 0) return 'Invalid amount';
  amount = Math.floor(amount);
  if (from.credits < amount) return 'Not enough credits';
  from.credits -= amount;
  to.credits += amount;
  to.stats.earned += amount;
  sim.emit(EV.GIFT, { player: to.index, data: [from.index, to.index, amount] });
  sim.emit(EV.GIFT, { player: from.index, data: [from.index, to.index, amount] });
  return null;
}

// ------------------------------------------------------------------ per-tick

export function updateGenerals(sim) {
  for (const player of sim.players) {
    if (player.index < 0 || player.defeated) continue;
    updateResearch(sim, player);
    // Regeneration from skills/upgrades (vehicles patch up, infantry medics…)
    const regen = player.mods?.regen;
    if (regen && Object.keys(regen).length) {
      for (const u of sim.units) {
        if (u.dead || u.loaded || u.owner !== player.index) continue;
        const rate = regen[categoryOf(u.def)] || 0;
        if (!rate || u.hp >= u.maxHp || sim.tick - u.lastHitTick <= TICK_RATE * 3) continue;
        u.hp = Math.min(u.maxHp, u.hp + rate * DT);
      }
    }
  }
  // Delayed ability shells.
  for (let i = sim.abilityShots.length - 1; i >= 0; i--) {
    const shot = sim.abilityShots[i];
    if (shot.tick > sim.tick) continue;
    sim.abilityShots.splice(i, 1);
    splashDamage(sim, shot.x, shot.y, shot.radius, shot.damage, 'explosive', { id: 0, owner: shot.owner, team: shot.team });
    sim.emit(EV.BOOM, { points: [{ x: shot.x, y: shot.y }], data: [Math.round(shot.x * TILE), Math.round(shot.y * TILE), 2, 'explosive'] });
  }
}
export { ownsBuilding as _ownsBuilding };
