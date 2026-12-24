// Game rules that the server enforces and the client previews (placement ghost,
// greyed-out build icons). Keeping them here means both always agree.

import { BUILD_RADIUS } from './constants.js';
import { BUILDINGS } from './data/buildings.js';

export function missingRequirements(def, owned) {
  return (def.requires || []).filter((type) => !owned.has(type));
}

/** Chebyshev gap in tiles between two tile rectangles (0 = touching/overlapping). */
export function rectGap(ax, ay, aw, ah, bx, by, bw, bh) {
  const gx = Math.max(bx - (ax + aw), ax - (bx + bw), 0);
  const gy = Math.max(by - (ay + ah), ay - (by + bh), 0);
  return Math.max(gx, gy);
}

/**
 * @param world {{
 *   isBuildable(x, y): boolean,  // passable terrain, no ore, no building, not a reserved exit
 *   isPassable(x, y): boolean,   // passable terrain without a building
 *   unitBlocks(x, y): boolean,   // a unit that cannot be shoved aside stands here
 *   ownBuildings: Iterable<{tx, ty, w, h}>
 * }}
 */
export function checkPlacement(type, tx, ty, world) {
  const def = BUILDINGS[type];
  const [w, h] = def.size;
  let near = false;
  for (const b of world.ownBuildings) {
    if (rectGap(tx, ty, w, h, b.tx, b.ty, b.w, b.h) < BUILD_RADIUS) {
      near = true;
      break;
    }
  }

  const cells = [];
  let ok = near;
  let reason = near ? '' : 'Too far from your base';
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const x = tx + dx;
      const y = ty + dy;
      const free = world.isBuildable(x, y) && !world.unitBlocks(x, y);
      if (!free) {
        ok = false;
        reason ||= 'Cannot build on this terrain';
      }
      cells.push({ x, y, ok: free && near });
    }
  }
  if (def.needsWater) {
    const water = world.touchesWater ? world.touchesWater(tx, ty, w, h) : true;
    if (!water) {
      ok = false;
      reason ||= 'Must be placed next to water';
    }
  }
  for (const [dx, dy] of def.dock || []) {
    const free = world.isPassable(tx + dx, ty + dy);
    if (!free) {
      ok = false;
      reason ||= 'The exit would be blocked';
    }
    cells.push({ x: tx + dx, y: ty + dy, ok: free && near, dock: true });
  }
  return { ok, reason, cells };
}
