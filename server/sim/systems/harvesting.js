// Harvester behaviour: find ore, mine it, haul it to a refinery, unload, repeat.

import { DT, HARVEST, RESOURCE_VALUE, RESOURCE_REGROW, isPassableTerrain } from '../../../shared/constants.js';
import { EV } from '../../../shared/protocol.js';
import { moveTo, stopMoving } from './movement.js';

export function hasOreNear(sim, x, y, r) {
  const g = sim.grid;
  for (let ty = Math.floor(y - r); ty <= y + r; ty++) {
    for (let tx = Math.floor(x - r); tx <= x + r; tx++) {
      if (g.inBounds(tx, ty) && g.ore[ty * g.n + tx] > 0 && Math.hypot(tx + 0.5 - x, ty + 0.5 - y) <= r) return true;
    }
  }
  return false;
}

/** Best ore tile: close to the harvester and its preferred spot, not already claimed. */
function findOre(sim, u, px, py) {
  const g = sim.grid;
  const claimed = sim.oreClaims;
  let best = -1;
  let bestScore = Infinity;
  const scan = (radius) => {
    const x0 = Math.max(0, Math.floor(px - radius));
    const y0 = Math.max(0, Math.floor(py - radius));
    const x1 = Math.min(g.n - 1, Math.floor(px + radius));
    const y1 = Math.min(g.n - 1, Math.floor(py + radius));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * g.n + x;
        if (g.ore[i] <= 0 || g.occupant[i]) continue;
        const owner = claimed.get(i);
        const penalty = owner && owner !== u.id ? 6 : 0;
        const score = Math.hypot(x + 0.5 - u.x, y + 0.5 - u.y) + Math.hypot(x + 0.5 - px, y + 0.5 - py) * 0.6 + penalty - RESOURCE_VALUE[g.resKind[i]] * 1.2 - g.resKind[i] * 0.8;
        if (score < bestScore) {
          bestScore = score;
          best = i;
        }
      }
    }
  };
  scan(10);
  if (best < 0) scan(30);
  if (best < 0) scan(g.n);
  return best;
}

function releaseClaim(sim, u) {
  const i = u.harvest.tile;
  if (i >= 0 && sim.oreClaims.get(i) === u.id) sim.oreClaims.delete(i);
  u.harvest.tile = -1;
}

export function startHarvest(sim, u, order) {
  if (!u.harvest) return;
  releaseClaim(sim, u);
  const full = u.cargo >= HARVEST.capacity;
  u.harvest.phase = full ? 'toRefinery' : 'seek';
  u.harvest.anchorX = order.x ?? u.x;
  u.harvest.anchorY = order.y ?? u.y;
  u.harvest.refinery = 0;
}

export function dockPosition(refinery) {
  return { x: refinery.tx + refinery.w / 2, y: refinery.ty + refinery.h + 0.55 };
}

function nearestRefinery(sim, u) {
  let best = null;
  let bestD = Infinity;
  for (const b of sim.buildings) {
    if (b.dead || b.type !== 'refinery' || b.owner !== u.owner || !b.built) continue;
    // Spread harvesters across refineries a little.
    let load = 0;
    for (const o of sim.units) {
      if (o !== u && !o.dead && o.harvest && o.harvest.refinery === b.id && (o.harvest.phase === 'toRefinery' || o.harvest.phase === 'unloading')) load++;
    }
    const d = Math.hypot(b.x - u.x, b.y - u.y) + load * 4;
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

export function updateHarvester(sim, u) {
  const h = u.harvest;
  const g = sim.grid;
  switch (h.phase) {
    case 'seek': {
      if (u.cargo >= HARVEST.capacity) {
        h.phase = 'toRefinery';
        break;
      }
      const tile = findOre(sim, u, h.anchorX ?? u.x, h.anchorY ?? u.y);
      if (tile < 0) {
        h.phase = u.cargo > 0 ? 'toRefinery' : 'wait';
        h.timer = 3;
        break;
      }
      h.tile = tile;
      sim.oreClaims.set(tile, u.id);
      h.phase = 'toOre';
      moveTo(sim, u, (tile % g.n) + 0.5, Math.floor(tile / g.n) + 0.5, { arrive: 0.3 });
      break;
    }
    case 'toOre': {
      if (g.ore[h.tile] <= 0) {
        releaseClaim(sim, u);
        stopMoving(u);
        h.phase = 'seek';
        break;
      }
      const tx = (h.tile % g.n) + 0.5;
      const ty = Math.floor(h.tile / g.n) + 0.5;
      const d = Math.hypot(tx - u.x, ty - u.y);
      if (d < 0.6 || (!u.goal && d < 1.5)) {
        stopMoving(u);
        h.phase = 'mining';
      } else if (!u.goal) {
        // Blocked: pick a different tile next time.
        releaseClaim(sim, u);
        h.phase = 'seek';
        h.anchorX = u.x;
        h.anchorY = u.y;
      }
      break;
    }
    case 'mining': {
      const i = h.tile;
      const take = Math.min(HARVEST.rate * DT, g.ore[i], HARVEST.capacity - u.cargo);
      if (take > 0) {
        g.ore[i] -= take;
        u.cargo += take;
        h.value = (h.value || 0) + take * RESOURCE_VALUE[g.resKind[i]];
        if (g.ore[i] < 1) g.ore[i] = 0;
        sim.markOre(i);
      }
      if (u.cargo >= HARVEST.capacity - 0.5) {
        u.cargo = HARVEST.capacity;
        h.anchorX = u.x;
        h.anchorY = u.y;
        releaseClaim(sim, u);
        h.phase = 'toRefinery';
      } else if (g.ore[i] <= 0) {
        h.anchorX = u.x;
        h.anchorY = u.y;
        releaseClaim(sim, u);
        h.phase = 'seek';
      }
      break;
    }
    case 'toRefinery': {
      let refinery = sim.entities.get(h.refinery);
      if (!refinery || refinery.dead || refinery.owner !== u.owner) {
        refinery = nearestRefinery(sim, u);
        if (!refinery) {
          h.phase = 'wait';
          h.timer = 2;
          stopMoving(u);
          break;
        }
        h.refinery = refinery.id;
        stopMoving(u);
      }
      const dock = dockPosition(refinery);
      const d = Math.hypot(dock.x - u.x, dock.y - u.y);
      if (d < 0.6 || (!u.goal && d < 2)) {
        stopMoving(u);
        h.phase = 'unloading';
        h.timer = HARVEST.unloadTime;
      } else if (!u.goal) {
        moveTo(sim, u, dock.x, dock.y, { arrive: 0.4 });
      }
      break;
    }
    case 'unloading': {
      const refinery = sim.entities.get(h.refinery);
      if (!refinery || refinery.dead) {
        h.phase = 'toRefinery';
        break;
      }
      u.facing = -Math.PI / 2;
      h.timer -= DT;
      if (h.timer <= 0) {
        const amount = Math.round(h.value || u.cargo);
        if (amount > 0) sim.addCredits(u.owner, amount);
        u.cargo = 0;
        h.value = 0;
        sim.emit(EV.DEPOSIT, { player: u.owner, data: [refinery.id, amount] });
        h.refinery = 0;
        if (u.order.type === 'return') sim.setOrder(u, { type: 'harvest', x: h.anchorX ?? u.x, y: h.anchorY ?? u.y });
        else h.phase = 'seek';
      }
      break;
    }
    default: {
      h.timer -= DT;
      if (h.timer <= 0) h.phase = u.cargo > 0 ? 'toRefinery' : 'seek';
    }
  }
}

/** Fields slowly regrow from their ore mines. Called once per second. */
export function regrowOre(sim) {
  const g = sim.grid;
  for (const f of sim.map.fields) {
    let budget = RESOURCE_REGROW[f.res || 0];
    const r = f.r + 0.5;
    for (let attempt = 0; attempt < 6 && budget > 0; attempt++) {
      const x = Math.floor(f.x + sim.rng.range(-r, r) + 0.5);
      const y = Math.floor(f.y + sim.rng.range(-r, r) + 0.5);
      if (!g.inBounds(x, y) || Math.hypot(x - f.x, y - f.y) > r) continue;
      const i = y * g.n + x;
      if (!isPassableTerrain(g.terrain[i]) || g.occupant[i]) continue;
      const cap = g.oreMax[i] || 400;
      if (g.ore[i] >= cap) continue;
      const add = Math.min(budget, cap - g.ore[i]);
      g.ore[i] += add;
      budget -= add;
      sim.markOre(i);
    }
  }
}

/** Coarse ore level (0..4) used for rendering and change detection. */
export const oreLevel = (amount) => (amount <= 0 ? 0 : amount < 200 ? 1 : amount < 450 ? 2 : amount < 800 ? 3 : 4);
