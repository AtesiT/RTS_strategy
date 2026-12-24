// Structure queues, unit training, placement, construction, repair and selling.
// Money drains continuously while something is in production (C&C style).

import {
  DT, LOW_POWER_FACTOR, CONSTRUCTION_TIME, REPAIR_RATE, REPAIR_COST_RATIO, SELL_REFUND,
} from '../../../shared/constants.js';
import { BUILDINGS, UNITS, typeCode, isUnitType, isBuildingType } from '../../../shared/data/index.js';
import { missingRequirements, checkPlacement } from '../../../shared/rules.js';
import { effectiveCost } from './generals.js';
import { domainOf } from '../entities.js';
import { EV } from '../../../shared/protocol.js';

export const MAX_UNIT_QUEUE = 9;
export const queueKey = (type) => (BUILDINGS[type].category === 'defense' ? 'defenseQueue' : 'structureQueue');

const productionSpeed = (player) => (player.power.low ? LOW_POWER_FACTOR : 1) * player.buildSpeed;

/** Buildings of one player that can train `type` (falls back to the alternate producer). */
export function producersFor(sim, player, type) {
  const def = UNITS[type];
  const kinds = def.altProducer ? [def.producer, def.altProducer] : [def.producer];
  return sim.buildings.filter((b) => !b.dead && b.owner === player.index && b.built && kinds.includes(b.type));
}

/** The producer a purchase without an explicit building goes to. */
export function defaultProducer(sim, player, type) {
  const def = UNITS[type];
  const producers = producersFor(sim, player, type);
  if (!producers.length) return null;
  const primary = producers.filter((b) => b.type === def.producer);
  const pool = primary.length ? primary : producers;
  return pool.reduce((a, b) => (b.queue.length < a.queue.length ? b : a));
}

const countOwned = (sim, player, type) => sim.buildings.reduce((n, b) => n + (!b.dead && b.owner === player.index && b.built && b.type === type ? 1 : 0), 0);

// ---------------------------------------------------------------------------
// Commands

export function startStructure(sim, player, type) {
  if (!isBuildingType(type) || BUILDINGS[type].buildable === false) return 'Unknown structure';
  const def = BUILDINGS[type];
  if (countOwned(sim, player, 'cyard') === 0) return 'You need a Construction Yard';
  if (def.general && def.general !== player.general) return 'Built by another general';
  if (missingRequirements(def, sim.ownedTypes(player.index)).length) return 'Requirements not met';
  const key = queueKey(type);
  if (player[key]) return 'Construction already in progress';
  player[key] = { type, progress: 0, paid: 0, ready: false };
  return null;
}

export function cancelStructure(sim, player, type) {
  if (!isBuildingType(type)) return 'Unknown structure';
  const key = queueKey(type);
  const q = player[key];
  if (!q || q.type !== type) return 'Nothing to cancel';
  player.credits += q.paid;
  player[key] = null;
  return null;
}

export function trainUnit(sim, player, type, atId) {
  if (!isUnitType(type)) return 'Unknown unit';
  const def = UNITS[type];
  if (def.general && def.general !== player.general) return 'Trained by another general';
  const missing = missingRequirements(def, sim.ownedTypes(player.index)).filter(
    (r) => r !== def.producer && r !== def.altProducer,
  );
  if (missing.length) return 'Requirements not met';
  const producers = producersFor(sim, player, type);
  if (!producers.length) return `No ${BUILDINGS[def.producer].name}`;
  // An explicit producer (the one the player clicked) always wins — this is
  // what makes a Harvester bought at a Refinery spawn at that Refinery.
  let target = producers.find((b) => b.id === atId) || defaultProducer(sim, player, type);
  if (target.queue.length >= MAX_UNIT_QUEUE) return 'Queue is full';
  target.queue.push(type);
  return null;
}

export function cancelUnit(sim, player, type, atId) {
  const holders = sim.buildings.filter((b) => !b.dead && b.owner === player.index && b.queue.includes(type));
  if (!holders.length) return 'Nothing to cancel';
  let b = holders.find((h) => h.id === atId);
  if (!b) b = holders.reduce((a, c) => (c.queue.length > a.queue.length ? c : a));
  const index = b.queue.lastIndexOf(type);
  b.queue.splice(index, 1);
  if (index === 0) {
    player.credits += b.job.paid;
    b.job = { progress: 0, paid: 0 };
  }
  return null;
}

export function placementWorld(sim, player) {
  return {
    isBuildable: (x, y) => sim.grid.buildable(x, y),
    isPassable: (x, y) => sim.grid.passable(x, y),
    touchesWater: (tx, ty, w, h) => sim.grid.touchesWater(tx, ty, w, h),
    unitBlocks: (x, y) =>
      sim.units.some((u) => !u.dead && u.team !== player.team && u.x > x - 0.3 && u.x < x + 1.3 && u.y > y - 0.3 && u.y < y + 1.3),
    ownBuildings: sim.buildings.filter((b) => !b.dead && b.owner === player.index),
  };
}

export function placeStructure(sim, player, type, tx, ty) {
  if (!isBuildingType(type)) return 'Unknown structure';
  const key = queueKey(type);
  const q = player[key];
  if (!q || q.type !== type || !q.ready) return 'Not ready';
  const check = checkPlacement(type, tx, ty, placementWorld(sim, player));
  if (!check.ok) return check.reason;
  player[key] = null;
  const b = sim.addBuilding(type, player.index, tx, ty, false);
  sim.emit(EV.PLACED, { points: [b], data: [b.id, typeCode(type), b.tx, b.ty, player.index] });
  return null;
}

export function sellBuilding(sim, player, id) {
  const b = sim.entities.get(id);
  if (!b || b.kind !== 'building' || b.owner !== player.index) return 'Not your building';
  player.credits += Math.round(b.def.cost * SELL_REFUND * Math.max(0.2, b.hp / b.maxHp));
  sim.destroy(b, -1, { sold: true });
  return null;
}

export function toggleRepair(sim, player, id) {
  const b = sim.entities.get(id);
  if (!b || b.kind !== 'building' || b.owner !== player.index) return 'Not your building';
  b.repairing = !b.repairing && b.hp < b.maxHp;
  return null;
}

// ---------------------------------------------------------------------------
// Per tick

/** Advances a job; returns true when complete. */
function advance(job, time, cost, speed, player) {
  let step = Math.min((DT * speed) / time, 1 - job.progress);
  let due = cost * step;
  if (player.credits < due) {
    step *= due > 0 ? player.credits / due : 0;
    due = player.credits;
    player.stalled = true;
  }
  player.credits -= due;
  job.paid += due;
  job.progress += step;
  return job.progress >= 1 - 1e-9;
}

function rallyPoint(sim, b) {
  const dock = b.def.dock ? b.def.dock[b.def.dock.length >> 1] : [b.w >> 1, b.h];
  const exit = { x: b.tx + dock[0] + 0.5, y: b.ty + dock[1] + 0.5 };
  const base = b.rally || { x: exit.x, y: exit.y + 2.5 };
  // Fan arrivals out so units don't fight for the same spot.
  const k = (b.spawnCount = (b.spawnCount || 0) + 1) % 9;
  const offsets = [[0, 0], [1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1], [2, 0], [-2, 0], [0, 2]];
  return { exit, x: base.x + offsets[k][0] * 0.8, y: base.y + offsets[k][1] * 0.8 };
}

export function spawnFromProducer(sim, b, type) {
  const { exit, x, y } = rallyPoint(sim, b);
  const domain = domainOf(UNITS[type]);
  let spot;
  if (domain === 'air') spot = { x: Math.floor(b.x), y: Math.floor(b.y) };
  else if (domain === 'water') spot = sim.pathfinder.nearestPassable(b.x, b.y, 18, 'water') || sim.pathfinder.nearestPassable(exit.x, exit.y, 14, 'water');
  else spot = sim.pathfinder.nearestPassable(exit.x, exit.y, 8, domain);
  if (!spot) return null;
  const u = sim.addUnit(type, b.owner, spot.x + 0.5, spot.y + 0.5);
  u.facing = Math.PI / 2;
  if (u.harvest) {
    sim.setOrder(u, b.rally ? { type: 'harvest', x: b.rally.x, y: b.rally.y } : { type: 'harvest', x: u.x, y: u.y });
  } else if (domain === 'water' && !sim.grid.passableDomainAt(x, y, 'water')) {
    // Rally points are land coordinates; ships settle in the nearest water.
    const w = sim.pathfinder.nearestPassable(x, y, 14, 'water');
    sim.setOrder(u, { type: 'move', x: w ? w.x + 0.5 : u.x, y: w ? w.y + 0.5 : u.y });
  } else {
    sim.setOrder(u, { type: 'move', x, y });
  }
  return u;
}

function updateStructureQueues(sim, player) {
  for (const key of ['structureQueue', 'defenseQueue']) {
    const q = player[key];
    if (!q || q.ready) continue;
    const def = BUILDINGS[q.type];
    const yards = countOwned(sim, player, 'cyard');
    if (!yards || missingRequirements(def, sim.ownedTypes(player.index)).length) {
      cancelStructure(sim, player, q.type);
      continue;
    }
    const speed = productionSpeed(player) * (1 + 0.25 * (yards - 1));
    if (advance(q, def.time, def.cost, speed, player)) {
      q.ready = true;
      sim.emit(EV.READY, { player: player.index, data: [typeCode(q.type)] });
    }
  }
}

function updateUnitQueue(sim, b) {
  const player = sim.players[b.owner];
  const type = b.queue[0];
  const def = UNITS[type];
  const missing = missingRequirements(def, sim.ownedTypes(player.index)).filter((r) => r !== def.producer && r !== def.altProducer);
  if (missing.length) {
    player.credits += b.job.paid;
    b.job = { progress: 0, paid: 0 };
    b.queue = b.queue.filter((t) => t !== type);
    return;
  }
  if (advance(b.job, def.time, effectiveCost(player, def), productionSpeed(player) * (player.mods?.build || 1), player)) {
    const u = spawnFromProducer(sim, b, type);
    b.queue.shift();
    b.job = { progress: 0, paid: 0 };
    if (u) {
      player.stats.unitsBuilt++;
      sim.emit(EV.UNIT, { player: player.index, data: [u.id, typeCode(type)] });
    }
  }
}

export function updateProduction(sim) {
  for (const player of sim.players) {
    if (player.defeated) continue;
    player.stalled = false;
    updateStructureQueues(sim, player);
  }
  for (const b of sim.buildings) {
    if (b.dead || !b.built || !b.queue.length) continue;
    if ((b.empUntil || 0) > sim.tick) continue; // EMP shuts the production line down
    updateUnitQueue(sim, b);
  }
}

export function updateConstructionAndRepair(sim) {
  for (const b of sim.buildings) {
    if (b.dead) continue;
    if (!b.built) {
      b.progress = Math.min(1, b.progress + DT / CONSTRUCTION_TIME);
      b.hp = Math.min(b.maxHp, b.hp + (b.maxHp * 0.75 * DT) / CONSTRUCTION_TIME);
      if (b.progress >= 1) sim.completeBuilding(b);
      continue;
    }
    if (b.repairing) {
      const player = sim.players[b.owner];
      const amount = Math.min(b.maxHp * REPAIR_RATE * DT, b.maxHp - b.hp);
      const cost = (amount / b.maxHp) * b.def.cost * REPAIR_COST_RATIO;
      if (amount <= 0 || player.credits < cost) b.repairing = false;
      else {
        b.hp += amount;
        player.credits -= cost;
      }
    }
  }
  // Heavy tanks patch themselves up to a fraction of full health.
  for (const u of sim.units) {
    const heal = u.def.selfHeal;
    if (heal && !u.dead && u.hp < u.maxHp * heal && sim.tick - u.lastHitTick > 100) {
      u.hp = Math.min(u.maxHp * heal, u.hp + u.maxHp * 0.012 * DT);
    }
  }
}
