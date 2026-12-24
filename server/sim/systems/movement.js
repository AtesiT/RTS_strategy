// Unit locomotion: straight-line, flow-field or A* steering, stuck handling and
// soft collision separation (including vehicles crushing infantry).

import { DT } from '../../../shared/constants.js';
import { rotateToward, angleDiff } from './angles.js';
import { modOf, isEmped } from './generals.js';
import { categoryOf } from '../entities.js';

/** Sets a movement goal. `final` marks the destination of the current order. */
export function moveTo(sim, u, x, y, { flow = null, final = false, arrive = 0.12 } = {}) {
  u.goal = { x, y, final, arrive };
  u.path = null;
  u.pathIndex = 0;
  u.flow = flow;
  u.direct = false;
  u.losCheckAt = 0;
  u.stuckX = u.x;
  u.stuckY = u.y;
  u.stuckTick = sim.tick;
  u.stuckCount = 0;
}

export function stopMoving(u) {
  u.goal = null;
  u.path = null;
  u.flow = null;
}

function arrive(u) {
  if (u.goal?.final) {
    u.arrived = true;
    u.homeX = u.x;
    u.homeY = u.y;
  }
  stopMoving(u);
}

const TURN_RATE = { infantry: 20, vehicle: 7, air: 9, naval: 3.5 };

function steer(sim, u) {
  const g = u.goal;
  const d = Math.hypot(g.x - u.x, g.y - u.y);
  if (d <= g.arrive) {
    arrive(u);
    return;
  }
  const pf = sim.pathfinder;
  if (sim.tick >= u.losCheckAt) {
    u.direct = d < 24 && pf.lineClear(u.x, u.y, g.x, g.y, u.radius * 0.8, u.domain);
    u.losCheckAt = sim.tick + 6 + (u.id % 4);
  }
  let wx = g.x;
  let wy = g.y;
  if (!u.direct) {
    if (u.flow) {
      const step = pf.flowStep(u.flow, u.x, u.y);
      if (step) {
        wx = step.x;
        wy = step.y;
      } else {
        u.flow = null;
      }
    }
    if (!u.flow) {
      if (!u.path) {
        if (pf.expandedThisTick > 30000) return; // path budget: try next tick
        u.path = pf.findPath(u.x, u.y, g.x, g.y, u.radius * 0.8, 6000, u.domain);
        u.pathIndex = 0;
        if (!u.path || u.path.length === 0) {
          arrive(u);
          return;
        }
      }
      let wp = u.path[u.pathIndex];
      while (u.pathIndex < u.path.length - 1 && Math.hypot(wp.x - u.x, wp.y - u.y) < 0.4) wp = u.path[++u.pathIndex];
      if (u.pathIndex === u.path.length - 1 && Math.hypot(wp.x - u.x, wp.y - u.y) < 0.15) {
        // Path ends short of the goal (unreachable): settle here.
        arrive(u);
        return;
      }
      wx = wp.x;
      wy = wp.y;
    }
  }

  const dx = wx - u.x;
  const dy = wy - u.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return;
  const desired = Math.atan2(dy, dx);
  u.facing = rotateToward(u.facing, desired, (TURN_RATE[u.def.kind] || 7) * DT);

  const player = sim.players[u.owner];
  let speed = u.def.speed * modOf(player, 'speed', categoryOf(u.def)) * DT;
  // Vehicles slow down while turning sharply.
  if ((u.def.kind === 'vehicle' || u.def.kind === 'naval') && Math.abs(angleDiff(u.facing, desired)) > 1.2) speed *= 0.35;
  if (len < speed && wx === g.x && wy === g.y) speed = len;
  const nx = u.x + (dx / len) * speed;
  const ny = u.y + (dy / len) * speed;
  const grid = sim.grid;
  if (grid.passableDomainAt(nx, ny, u.domain)) {
    u.x = nx;
    u.y = ny;
    u.moving = true;
  } else if (Math.abs(dx) > 0.05 && grid.passableDomainAt(nx, u.y, u.domain)) {
    u.x = nx;
    u.moving = true;
  } else if (Math.abs(dy) > 0.05 && grid.passableDomainAt(u.x, ny, u.domain)) {
    u.y = ny;
    u.moving = true;
  } else {
    u.path = null;
    u.flow = null;
    u.direct = false;
    u.losCheckAt = sim.tick + 5;
  }
}

function checkStuck(sim, u) {
  if (!u.goal || sim.tick - u.stuckTick < 20) return;
  const progressed = Math.hypot(u.x - u.stuckX, u.y - u.stuckY);
  if (progressed < u.def.speed * 0.25) {
    u.stuckCount++;
    const d = Math.hypot(u.goal.x - u.x, u.goal.y - u.y);
    if ((d < 2.2 && u.goal.final) || u.stuckCount >= 6) {
      arrive(u);
    } else {
      u.path = null;
      u.flow = null;
      u.direct = false;
      u.losCheckAt = sim.tick + 10;
    }
  } else if (u.stuckCount > 0) {
    u.stuckCount--;
  }
  u.stuckX = u.x;
  u.stuckY = u.y;
  u.stuckTick = sim.tick;
}

export function updateMovement(sim) {
  sim.pathfinder.resetBudget();
  for (const u of sim.units) {
    if (u.dead) continue;
    u.moving = false;
    if (u.loaded) continue;
    if (isEmped(sim, u)) { u.goal = null; u.path = null; u.flow = null; continue; }
    // A building placed on top of a unit: step out of it.
    if (!sim.grid.passableDomainAt(u.x, u.y, u.domain)) {
      const p = sim.pathfinder.nearestPassable(u.x, u.y, 6, u.domain);
      if (p) {
        const dx = p.x + 0.5 - u.x;
        const dy = p.y + 0.5 - u.y;
        const len = Math.hypot(dx, dy) || 1;
        const step = Math.min(len, Math.max(u.def.speed * DT, 0.25));
        u.x += (dx / len) * step;
        u.y += (dy / len) * step;
        u.moving = true;
        continue;
      }
    }
    if (u.goal) {
      steer(sim, u);
      checkStuck(sim, u);
    }
  }
}

// ---------------------------------------------------------------------------
// Separation

function nudge(sim, u, dx, dy) {
  const nx = u.x + dx;
  if (sim.grid.passableDomainAt(nx, u.y, u.domain)) u.x = nx;
  const ny = u.y + dy;
  if (sim.grid.passableDomainAt(u.x, ny, u.domain)) u.y = ny;
}

function sameMedium(a, b) {
  if (a.domain === b.domain) return true;
  const pair = [a.domain, b.domain].sort().join('/');
  return pair === 'amphibious/land' || pair === 'amphibious/water';
}

const isAnchored = (u) => u.harvest && (u.harvest.phase === 'mining' || u.harvest.phase === 'unloading');

function resolvePair(sim, a, b) {
  if (a.loaded || b.loaded || !sameMedium(a, b)) return;
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  const min = a.radius + b.radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return;

  // Heavy vehicles flatten enemy infantry they drive over.
  const crushes = (v, f) => v.def.crusher && v.moving && f.def.kind === 'infantry' && f.team !== v.team && d2 < (v.radius + 0.1) ** 2;
  if (crushes(a, b)) {
    sim.destroy(b, a.owner);
    return;
  }
  if (crushes(b, a)) {
    sim.destroy(a, b.owner);
    return;
  }

  let d = Math.sqrt(d2);
  if (d < 1e-3) {
    dx = Math.cos(a.id * 2.4);
    dy = Math.sin(a.id * 2.4);
    d = 1;
  }
  const overlap = Math.min(min - d, 0.18);
  const ux = dx / d;
  const uy = dy / d;

  let wa = 0.5;
  if (a.moving && !b.moving) wa = 0.2;
  else if (!a.moving && b.moving) wa = 0.8;
  if (a.def.kind === 'vehicle' && b.def.kind === 'infantry') wa *= 0.3;
  else if (a.def.kind === 'infantry' && b.def.kind === 'vehicle') wa = 1 - (1 - wa) * 0.3;
  if (isAnchored(a)) wa *= 0.2;
  if (isAnchored(b)) wa = 1 - (1 - wa) * 0.2;
  const wb = 1 - wa;

  // Head-on movers slide past each other instead of stalling.
  const slide = a.moving && b.moving ? overlap * 0.35 : 0;
  nudge(sim, a, -ux * overlap * wa - uy * slide, -uy * overlap * wa + ux * slide);
  nudge(sim, b, ux * overlap * wb + uy * slide, uy * overlap * wb - ux * slide);
}

export function separateUnits(sim) {
  for (const a of sim.units) {
    if (a.dead) continue;
    sim.spatial.forEachNear(a.x, a.y, a.radius + 0.75, (b) => {
      if (b.id > a.id && !a.dead && !b.dead) resolvePair(sim, a, b);
    });
  }
}
