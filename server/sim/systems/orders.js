// Order state machine for every unit: idle/guard, move, attack-move, attack,
// harvest (delegated), capture and deploy. Orders decide *where* to go; the
// movement system gets there and the combat system shoots.

import { WEAPONS, BUILDINGS } from '../../../shared/data/index.js';
import { EV } from '../../../shared/protocol.js';
import { distanceToBuilding, distanceToEntity } from '../entities.js';
import { findTarget, validTarget, inRange, effectiveRange } from './combat.js';
import { moveTo, stopMoving } from './movement.js';
import { updateBoarding } from './transport.js';
import { isEmped } from './generals.js';
import { updateHarvester, startHarvest, hasOreNear } from './harvesting.js';

const LEASH = 7; // how far idle units chase before returning to their post

export function setOrder(sim, u, order) {
  u.order = order;
  u.arrived = false;
  u.targetId = 0;
  stopMoving(u);
  if (order.type === 'idle') {
    u.homeX = u.x;
    u.homeY = u.y;
  } else if (order.type === 'move' || order.type === 'amove') {
    moveTo(sim, u, order.x, order.y, { flow: order.flow, final: true });
  } else if (order.type === 'harvest') {
    startHarvest(sim, u, order);
  } else if (order.type === 'return') {
    u.harvest.phase = 'toRefinery';
    u.harvest.refinery = order.refineryId || 0;
  }
}

export function finishOrder(sim, u) {
  const next = u.queue.shift();
  if (next) {
    setOrder(sim, u, next);
    return;
  }
  const previous = u.order.type;
  if (u.harvest && previous === 'move' && hasOreNear(sim, u.x, u.y, 5)) {
    setOrder(sim, u, { type: 'harvest', x: u.x, y: u.y });
    return;
  }
  setOrder(sim, u, { type: 'idle' });
}

/** Moves toward a target until it is within weapon range. */
function chase(sim, u, t) {
  const weapon = WEAPONS[u.def.weapon];
  if (inRange(sim, u, t, weapon, 0.15)) {
    if (u.goal) stopMoving(u);
    return;
  }
  let gx;
  let gy;
  if (t.kind === 'building') {
    // Aim just outside the nearest face of the footprint.
    const cx = Math.max(t.tx, Math.min(t.tx + t.w, u.x));
    const cy = Math.max(t.ty, Math.min(t.ty + t.h, u.y));
    const d = Math.hypot(u.x - cx, u.y - cy) || 1;
    gx = cx + ((u.x - cx) / d) * 0.6;
    gy = cy + ((u.y - cy) / d) * 0.6;
  } else {
    gx = t.x;
    gy = t.y;
  }
  if (weapon.minRange && distanceToEntity(u.x, u.y, t) < weapon.minRange) {
    const d = Math.hypot(u.x - t.x, u.y - t.y) || 1;
    gx = t.x + ((u.x - t.x) / d) * (weapon.minRange + 1.5);
    gy = t.y + ((u.y - t.y) / d) * (weapon.minRange + 1.5);
  }
  if (!u.goal || Math.hypot(u.goal.x - gx, u.goal.y - gy) > 1.2) moveTo(sim, u, gx, gy, { arrive: 0.3 });
}

function updateIdle(sim, u) {
  // UAV autopilot: drift toward unexplored territory.
  if (u.type === 'uav') {
    const player = sim.players[u.owner];
    if (player?.mods?.grants?.has('uav_ai') && (sim.tick + u.id * 13) % 90 === 0) {
      const explored = sim.fog.explored.get(u.team);
      const n = sim.grid.n;
      for (let r = 4; r < 44; r += 4) {
        let done = false;
        for (let a = 0; a < Math.PI * 2 && !done; a += 0.7) {
          const tx = Math.floor(u.x + Math.cos(a + u.id) * r);
          const ty = Math.floor(u.y + Math.sin(a + u.id) * r);
          if (tx < 0 || ty < 0 || tx >= n || ty >= n) continue;
          if (!explored[ty * n + tx]) { moveTo(sim, u, tx + 0.5, ty + 0.5, { arrive: 0.5 }); done = true; }
        }
        if (done) break;
      }
    }
    return;
  }
  if (!u.def.weapon) return;
  const weapon = WEAPONS[u.def.weapon];
  let t = validTarget(sim, u, u.targetId);
  if (!t && (sim.tick + u.id) % 8 === 0) t = findTarget(sim, u, Math.max(effectiveRange(sim, u, weapon), u.def.sight));
  if (t) {
    u.targetId = t.id;
    if (inRange(sim, u, t, weapon, 0)) {
      if (u.goal) stopMoving(u);
    } else if (Math.hypot(u.x - u.homeX, u.y - u.homeY) < LEASH && distanceToEntity(u.homeX, u.homeY, t) < LEASH + weapon.range) {
      chase(sim, u, t);
    } else {
      u.targetId = 0;
      if (!u.goal) moveTo(sim, u, u.homeX, u.homeY, { arrive: 0.4 });
    }
    return;
  }
  u.targetId = 0;
  if (!u.goal && Math.hypot(u.x - u.homeX, u.y - u.homeY) > 2.5) moveTo(sim, u, u.homeX, u.homeY, { arrive: 0.6 });
}

function updateMove(sim, u) {
  if (u.arrived || (!u.goal && !u.flow)) finishOrder(sim, u);
}

function updateAttackMove(sim, u) {
  const o = u.order;
  if (u.def.weapon) {
    const weapon = WEAPONS[u.def.weapon];
    let t = validTarget(sim, u, u.targetId);
    if (t && distanceToEntity(u.x, u.y, t) > Math.max(weapon.range, u.def.sight) + 3) t = null;
    if (!t && (sim.tick + u.id) % 8 === 0) t = findTarget(sim, u, Math.max(weapon.range, u.def.sight) + 0.5);
    u.targetId = t ? t.id : 0;
    if (t) {
      chase(sim, u, t);
      return;
    }
  }
  if (u.arrived) {
    finishOrder(sim, u);
    return;
  }
  if (!u.goal?.final) moveTo(sim, u, o.x, o.y, { flow: o.flow, final: true });
}

function updateAttack(sim, u) {
  const o = u.order;
  const t = sim.entities.get(o.targetId);
  if (!t || t.dead || t.team === u.team) {
    finishOrder(sim, u);
    return;
  }
  if (sim.fog.canSee(u.team, t)) {
    o.lastX = t.x;
    o.lastY = t.y;
    u.targetId = t.id;
    u.arrived = false;
    if (u.def.weapon) chase(sim, u, t);
    else if (!u.goal && distanceToEntity(u.x, u.y, t) > 1.5) moveTo(sim, u, t.x, t.y);
    return;
  }
  u.targetId = 0;
  if (u.arrived) finishOrder(sim, u);
  else if (!u.goal?.final) moveTo(sim, u, o.lastX, o.lastY, { final: true, arrive: 1.0 });
}

function updateCapture(sim, u) {
  const t = sim.entities.get(u.order.targetId);
  if (!t || t.dead || t.kind !== 'building' || (t.team === u.team && t.hp >= t.maxHp)) {
    finishOrder(sim, u);
    return;
  }
  if (distanceToBuilding(u.x, u.y, t) < 0.75) {
    sim.capture(u, t);
    return;
  }
  if (u.arrived) {
    finishOrder(sim, u);
    return;
  }
  if (!u.goal) {
    const cx = Math.max(t.tx, Math.min(t.tx + t.w, u.x));
    const cy = Math.max(t.ty, Math.min(t.ty + t.h, u.y));
    const d = Math.hypot(u.x - cx, u.y - cy) || 1;
    moveTo(sim, u, cx + ((u.x - cx) / d) * 0.4, cy + ((u.y - cy) / d) * 0.4, { final: true, arrive: 0.2 });
  }
}

function updateDeploy(sim, u) {
  const tx = Math.floor(u.x) - 1;
  const ty = Math.floor(u.y) - 1;
  const [w, h] = BUILDINGS.cyard.size;
  let clear = true;
  for (let y = ty; y < ty + h && clear; y++) {
    for (let x = tx; x < tx + w; x++) {
      if (!sim.grid.buildable(x, y)) {
        clear = false;
        break;
      }
    }
  }
  if (!clear) {
    sim.emit(EV.NOTICE, { player: u.owner, data: ['cannotDeploy'] });
    finishOrder(sim, u);
    return;
  }
  sim.deploy(u, tx, ty);
}

export function updateOrders(sim) {
  for (const u of sim.units) {
    if (u.dead || u.loaded) continue;
    if (isEmped(sim, u)) { u.moving = false; continue; }
    switch (u.order.type) {
      case 'idle':
        updateIdle(sim, u);
        break;
      case 'move':
        updateMove(sim, u);
        break;
      case 'amove':
        updateAttackMove(sim, u);
        break;
      case 'attack':
        updateAttack(sim, u);
        break;
      case 'harvest':
      case 'return':
        updateHarvester(sim, u);
        break;
      case 'capture':
        updateCapture(sim, u);
        break;
      case 'deploy':
        updateDeploy(sim, u);
        break;
      case 'load':
      case 'garrison':
        updateBoarding(sim, u);
        break;
      default:
        finishOrder(sim, u);
    }
  }
}
