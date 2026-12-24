// Transports and garrisons: infantry boarding APCs/amphibious vehicles and
// bunkers, unloading with immediate attack-move orders, and ejection when a
// carrier is destroyed.

import { EV } from '../../../shared/protocol.js';
import { TILE } from '../../../shared/constants.js';
import { distanceToEntity } from '../entities.js';
import { moveTo } from './movement.js';

export const isCarrier = (e) => e && (e.passengers || e.garrison);
export const loadList = (e) => e.passengers || e.garrison || [];
export const capacityOf = (e) => (e.kind === 'unit' ? e.def.transport || 0 : e.def.garrison || 0);

export function canBoard(u) {
  return u.def.kind === 'infantry' && !u.loaded && !u.dead;
}

/** Puts a unit into a carrier (transport vehicle or bunker). */
export function board(sim, u, carrier) {
  const list = loadList(carrier);
  if (!list || list.length >= capacityOf(carrier)) return false;
  if (u.harvest) {
    const i = u.harvest.tile;
    if (i >= 0 && sim.oreClaims.get(i) === u.id) sim.oreClaims.delete(i);
    u.harvest.tile = -1;
  }
  u.loaded = true;
  u.carrierId = carrier.id;
  u.x = carrier.x;
  u.y = carrier.y;
  u.path = null;
  u.goal = null;
  u.flow = null;
  u.queue = [];
  u.order = { type: 'idle' };
  u.targetId = 0;
  sim.fog.remove(u);
  list.push(u.id);
  sim.pathfinder.grid.version++;
  return true;
}

/** Ejects all passengers around the carrier; optionally with orders. */
export function unloadCarrier(sim, carrier, x = null, y = null, attackFrom = false) {
  const list = loadList(carrier);
  if (!list?.length) return 0;
  const out = [];
  for (const id of [...list]) {
    const u = sim.entities.get(id);
    if (!u || u.dead) continue;
    u.loaded = false;
    u.carrierId = 0;
    const a = out.length * 1.7 + carrier.id;
    const tx = x ?? carrier.x;
    const ty = y ?? carrier.y;
    const spot = sim.pathfinder.nearestPassable(
      carrier.kind === 'building' ? carrier.x + Math.cos(a) * 2.2 : tx + Math.cos(a) * (carrier.kind === 'building' ? 0 : 1.2),
      carrier.kind === 'building' ? carrier.y + 2 + Math.sin(a) * 0.8 : ty + Math.sin(a) * (carrier.kind === 'building' ? 0.8 : 1.2),
      8, u.domain,
    );
    if (spot) {
      u.x = spot.x + 0.5;
      u.y = spot.y + 0.5;
    }
    u.homeX = u.x;
    u.homeY = u.y;
    sim.fog.update(sim, u);
    if (attackFrom && (x !== null)) sim.setOrder(u, { type: 'amove', x, y });
    else sim.setOrder(u, { type: 'idle' });
    out.push(u);
  }
  list.length = 0;
  sim.pathfinder.grid.version++;
  if (out.length) sim.emit(EV.BOOM, { points: [{ x: carrier.x, y: carrier.y }], data: [Math.round(carrier.x * TILE), Math.round(carrier.y * TILE), 0, 'dust'] });
  return out.length;
}

export function ejectPassengers(sim, carrier) {
  return unloadCarrier(sim, carrier);
}

/** Removes a passenger id from its carrier when the passenger dies. */
export function detachPassenger(sim, u) {
  if (!u.loaded || !u.carrierId) return;
  const carrier = sim.entities.get(u.carrierId);
  const list = carrier && loadList(carrier);
  if (list) {
    const i = list.indexOf(u.id);
    if (i >= 0) list.splice(i, 1);
  }
  u.loaded = false;
  u.carrierId = 0;
}

/** Drives load/garrison orders: approach the carrier, then board. */
export function updateBoarding(sim, u) {
  const o = u.order;
  const carrier = sim.entities.get(o.carrierId);
  if (!carrier || carrier.dead || carrier.owner !== u.owner) {
    sim.setOrder(u, { type: 'idle' });
    return;
  }
  const d = distanceToEntity(u.x, u.y, carrier);
  const list = loadList(carrier);
  if (d < 1.1) {
    if (list.length >= capacityOf(carrier)) {
      sim.setOrder(u, { type: 'idle' });
      return;
    }
    board(sim, u, carrier);
    return;
  }
  if (!u.goal) moveTo(sim, u, carrier.x, carrier.y, { arrive: 0.5, final: false });
}
