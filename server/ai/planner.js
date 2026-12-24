// Finds building spots for bots: valid placement, lanes kept between buildings,
// scored by a preference point (ore for refineries, the front for turrets...).

import { BUILDINGS } from '../../shared/data/index.js';
import { checkPlacement, rectGap } from '../../shared/rules.js';
import { placementWorld } from '../sim/systems/production.js';

export function findBuildSpot(sim, player, type, prefer, { gap = 1, radius = 16 } = {}) {
  const def = BUILDINGS[type];
  const [w, h] = def.size;
  const world = placementWorld(sim, player);
  const anchors = world.ownBuildings;
  if (!anchors.length) return null;
  const blockers = sim.buildings.filter((b) => !b.dead);
  let best = null;
  let bestScore = Infinity;
  let cx = 0;
  let cy = 0;
  for (const b of anchors) {
    cx += b.x;
    cy += b.y;
  }
  cx = prefer ? prefer.x : cx / anchors.length;
  cy = prefer ? prefer.y : cy / anchors.length;
  const seen = new Set();
  for (const a of anchors) {
    const reach = 6;
    for (let ty = Math.floor(a.ty - h - reach); ty <= a.ty + a.h + reach; ty++) {
      for (let tx = Math.floor(a.tx - w - reach); tx <= a.tx + a.w + reach; tx++) {
        const key = ty * 1000 + tx;
        if (seen.has(key)) continue;
        seen.add(key);
        const score = Math.hypot(tx + w / 2 - cx, ty + h / 2 - cy);
        if (score >= bestScore || score > radius * 2) continue;
        if (gap > 0 && blockers.some((b) => rectGap(tx, ty, w, h, b.tx, b.ty, b.w, b.h) < gap)) continue;
        if (!checkPlacement(type, tx, ty, world).ok) continue;
        best = { tx, ty };
        bestScore = score;
      }
    }
  }
  if (!best && gap > 0) return findBuildSpot(sim, player, type, prefer, { gap: 0, radius });
  return best;
}

/** Ore remaining within `r` tiles of a point. */
export function oreAround(sim, x, y, r) {
  const g = sim.grid;
  let total = 0;
  for (let ty = Math.max(0, Math.floor(y - r)); ty <= Math.min(g.n - 1, y + r); ty++) {
    for (let tx = Math.max(0, Math.floor(x - r)); tx <= Math.min(g.n - 1, x + r); tx++) {
      if (Math.hypot(tx + 0.5 - x, ty + 0.5 - y) <= r) total += g.ore[ty * g.n + tx];
    }
  }
  return total;
}

/** Ore field with the best ore-to-distance trade-off, skipping taken ones. */
export function bestField(sim, x, y, { minOre = 4000, exclude = [] } = {}) {
  let best = null;
  let bestScore = -Infinity;
  for (const f of sim.map.fields) {
    if (exclude.some((e) => Math.hypot(e.x - f.x, e.y - f.y) < 14)) continue;
    const ore = oreAround(sim, f.x + 0.5, f.y + 0.5, f.r + 1);
    if (ore < minOre) continue;
    const score = ore / 1000 - Math.hypot(f.x - x, f.y - y);
    if (score > bestScore) {
      bestScore = score;
      best = { x: f.x + 0.5, y: f.y + 0.5, ore };
    }
  }
  return best;
}
