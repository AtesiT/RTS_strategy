// Entity factories. Positions are continuous tile coordinates.

import { UNITS, BUILDINGS } from '../../shared/data/index.js';

export const domainOf = (def) => def.domain || (def.kind === 'air' ? 'air' : def.kind === 'naval' ? 'water' : 'land');
export const categoryOf = (def) =>
  def.domain === 'air' || def.kind === 'air' ? 'air'
    : def.domain === 'water' || def.kind === 'naval' || def.armor === 'ship' ? 'ships'
      : def.harvests ? 'harvesters'
        : def.kind === 'infantry' ? 'infantry' : 'vehicles';

export function createUnit(id, type, player, x, y) {
  const def = UNITS[type];
  const hpMul = player.mods?.hp?.[categoryOf(def)] || 1;
  const maxHp = Math.max(1, Math.round(def.hp * hpMul));
  return {
    id,
    kind: 'unit',
    type,
    def,
    owner: player.index,
    team: player.team,
    x,
    y,
    hp: maxHp,
    maxHp,
    radius: def.radius,
    facing: Math.PI / 2, // radians, 0 = east, clockwise (screen space)
    turret: Math.PI / 2,
    order: { type: 'idle' },
    queue: [],
    goal: null,
    path: null,
    pathIndex: 0,
    flow: null,
    direct: false,
    losCheckAt: 0,
    moving: false,
    stuckX: x,
    stuckY: y,
    stuckCount: 0,
    targetId: 0,
    cooldown: 0,
    burstLeft: 0,
    burstTimer: 0,
    homeX: x,
    homeY: y,
    cargo: 0,
    domain: domainOf(def),
    loaded: false, // inside a transport or bunker: hidden, cannot act
    carrierId: 0,
    passengers: def.transport ? [] : null,
    stealthUntil: 0,
    empUntil: 0,
    harvest: def.harvests ? { phase: 'seek', tile: -1, timer: 0, refinery: 0, value: 0 } : null,
    lastHitTick: -1000,
    lastAttacker: 0,
    visKey: -1,
    visCells: null,
    dead: false,
  };
}

export function createBuilding(id, type, player, tx, ty) {
  const def = BUILDINGS[type];
  const [w, h] = def.size;
  return {
    id,
    kind: 'building',
    type,
    def,
    owner: player.index,
    team: player.team,
    tx,
    ty,
    w,
    h,
    x: tx + w / 2,
    y: ty + h / 2,
    radius: Math.min(w, h) / 2,
    hp: def.hp,
    maxHp: def.hp,
    progress: 1,
    built: true,
    repairing: false,
    rally: null,
    queue: [],
    job: { progress: 0, paid: 0 }, // progress of the unit at the head of the queue
    spawnCount: 0,
    turret: Math.PI / 2,
    targetId: 0,
    cooldown: 0,
    burstLeft: 0,
    burstTimer: 0,
    charge: 0,
    ready: false,
    garrison: def.garrison ? [] : null,
    empUntil: 0,
    restoreType: null, // original type when this is a neutral-site ruin
    freeUnitGiven: false,
    lastHitTick: -1000,
    lastAttacker: 0,
    visKey: -1,
    visCells: null,
    dead: false,
  };
}

/** Distance from a point to a building's footprint rectangle (0 if inside). */
export function distanceToBuilding(px, py, b) {
  const dx = Math.max(b.tx - px, 0, px - (b.tx + b.w));
  const dy = Math.max(b.ty - py, 0, py - (b.ty + b.h));
  return Math.hypot(dx, dy);
}

/** Distance from a point to the closest part of an entity. */
export function distanceToEntity(px, py, e) {
  if (e.kind === 'building') return distanceToBuilding(px, py, e);
  return Math.max(0, Math.hypot(e.x - px, e.y - py) - e.radius);
}
