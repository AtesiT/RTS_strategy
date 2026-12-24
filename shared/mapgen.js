// Procedural, D4-symmetric desert map with 8 equivalent start positions.
//
// All features are described in the top-left quadrant (0..63) and mirrored
// across both axes and the quadrant diagonal, so every start position sees an
// identical layout. The seed only varies edge jitter and scatter.

import { MAP_SIZE, TERRAIN, RESOURCE, isPassableTerrain } from './constants.js';
import { valueNoise, fbm } from './noise.js';
import { hash2 } from './rng.js';

const N = MAP_SIZE;

/** Centre tile of the Construction Yard for each of the 8 seats, clockwise. */
export const START_POSITIONS = [
  { x: 38, y: 13 }, { x: 89, y: 13 }, { x: 114, y: 38 }, { x: 114, y: 89 },
  { x: 89, y: 114 }, { x: 38, y: 114 }, { x: 13, y: 89 }, { x: 13, y: 38 },
];

const RIDGES = [
  { pts: [[18, 18], [27, 27]], r: 2.1 }, // divides neighbouring bases
  { pts: [[44, 58], [46, 50], [50, 46], [58, 44]], r: 1.7 }, // ring around the centre
  { pts: [[63.5, 17], [63.5, 27]], r: 1.4 }, // splits the contested edge field
  { pts: [[43, 24], [51, 24]], r: 1.4 }, // splits the lane in front of each base
];

// res: RESOURCE kind — start fields ore, expansions green Tiberium, centre blue.
const FIELDS = [
  { x: 25, y: 11, r: 4.6, rich: false, res: RESOURCE.ORE },
  { x: 46, y: 35, r: 3.8, rich: false, res: RESOURCE.GREEN },
  { x: 63.5, y: 8, r: 4.2, rich: false, res: RESOURCE.GREEN },
  { x: 55, y: 55, r: 3.8, rich: true, res: RESOURCE.BLUE },
];

function segmentDistance(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

function polylineDistance(px, py, pts) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) best = Math.min(best, segmentDistance(px, py, pts[i], pts[i + 1]));
  return best;
}

/** All eight images of a point under the map's symmetry group, deduplicated. */
function symmetricImages(x, y) {
  const out = [];
  const m = N - 1;
  for (const [a, b] of [[x, y], [m - x, y], [x, m - y], [m - x, m - y], [y, x], [m - y, x], [y, m - x], [m - y, m - x]]) {
    if (!out.some((p) => Math.abs(p.x - a) < 1.5 && Math.abs(p.y - b) < 1.5)) out.push({ x: a, y: b });
  }
  return out;
}

export function generateMap(seed = 1, kind = 'desert') {
  const tiles = new Uint8Array(N * N);
  const ore = new Uint16Array(N * N);
  const res = new Uint8Array(N * N);

  const nearStart = (x, y, r) => START_POSITIONS.some((s) => Math.hypot(x - s.x, y - s.y) < r);

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const cx = Math.min(x, N - 1 - x);
      const cy = Math.min(y, N - 1 - y);
      const lo = Math.min(cx, cy); // canonical octant coordinates (symmetric noise)
      const hi = Math.max(cx, cy);
      const i = y * N + x;

      let t = TERRAIN.SAND;
      if (fbm(lo * 0.075, hi * 0.075, seed + 1) > 0.6) t = TERRAIN.DUNE;
      if (fbm(lo * 0.09, hi * 0.09, seed + 2) > 0.63) t = TERRAIN.CRACKED;

      // Ridges.
      let ridge = Infinity;
      for (const r of RIDGES) {
        const d = Math.min(polylineDistance(cx, cy, r.pts), polylineDistance(cy, cx, r.pts)) - r.r;
        if (d < ridge) ridge = d;
      }
      const jitter = (valueNoise(lo * 0.45, hi * 0.45, seed + 3) - 0.5) * 1.4;
      if (ridge + jitter < 0) t = TERRAIN.RIDGE;
      else if (ridge + jitter < 1.4) t = TERRAIN.GRAVEL;

      // Scattered boulders and cacti, away from bases and fields.
      if (t !== TERRAIN.RIDGE && !nearStart(x, y, 14)) {
        const fieldClear = FIELDS.every((f) => Math.min(Math.hypot(cx - f.x, cy - f.y), Math.hypot(cy - f.x, cx - f.y)) > f.r + 2.5);
        if (fieldClear) {
          const h = hash2(lo, hi, seed + 4);
          if (h < 0.008) t = TERRAIN.ROCK;
          else if (h < 0.016) t = TERRAIN.CACTUS;
        }
      }

      // Ore fields with a regrowing mine in the middle.
      for (const f of FIELDS) {
        const d = Math.min(Math.hypot(cx - f.x, cy - f.y), Math.hypot(cy - f.x, cx - f.y));
        if (d < 0.8) {
          t = TERRAIN.MINE;
          ore[i] = 0;
          break;
        }
        const edge = f.r + (valueNoise(lo * 0.6, hi * 0.6, seed + 5) - 0.5) * 1.8;
        if (d < edge && isPassableTerrain(t)) {
          const base = f.rich ? 1300 : 950;
          ore[i] = Math.round(base * (1 - 0.5 * (d / (f.r + 1))));
          res[i] = f.res;
          if (t === TERRAIN.DUNE || t === TERRAIN.CRACKED) t = TERRAIN.SAND;
        }
      }
      tiles[i] = t;
    }
  }

  const fields = [];
  for (const f of FIELDS) {
    for (const p of symmetricImages(f.x, f.y)) fields.push({ x: p.x, y: p.y, r: f.r, rich: f.rich, res: f.res });
  }

  if (kind === 'winter') applyWinter(tiles, ore);
  if (kind === 'forest') applyForest(tiles, ore, seed);
  const neutrals = placeNeutrals(tiles, kind);

  return { size: N, seed, kind, tiles, ore, res, fields, neutrals, starts: START_POSITIONS.map((s) => ({ ...s })) };
}

/** Winter: snow ground cover and a central elevated plateau (HILL tiles). */
function applyWinter(tiles, ore) {
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const t = tiles[i];
      if (t === TERRAIN.SAND || t === TERRAIN.DUNE || t === TERRAIN.CRACKED || t === TERRAIN.GRAVEL) tiles[i] = TERRAIN.SNOW;
      const d = Math.hypot(x - 63.5, y - 63.5);
      if (d <= 12.5 && t !== TERRAIN.RIDGE && t !== TERRAIN.ROCK && t !== TERRAIN.MINE) tiles[i] = TERRAIN.HILL;
    }
  }
  void ore;
}

/** Forest: grass, tree clusters (impassable) and a water border ring. */
function applyForest(tiles, ore, seed) {
  const fieldImages = FIELDS.flatMap((f) => symmetricImages(f.x, f.y));
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const cx = Math.min(x, N - 1 - x);
      const cy = Math.min(y, N - 1 - y);
      const lo = Math.min(cx, cy);
      const hi = Math.max(cx, cy);
      let t = tiles[i];
      if (isPassableTerrain(t)) tiles[i] = TERRAIN.GRASS;
      // Tree clusters.
      if (tiles[i] === TERRAIN.GRASS && !ore[i]) {
        const nearStart = START_POSITIONS.some((s) => Math.hypot(x - s.x, y - s.y) < 13);
        const nearField = fieldImages.some((f) => Math.hypot(x - f.x, y - f.y) < f.r + 3.5);
        const nearCentre = Math.hypot(x - 63.5, y - 63.5) < 13;
        if (!nearStart && !nearField && !nearCentre && fbm(lo * 0.14, hi * 0.14, seed + 31) > 0.66) tiles[i] = TERRAIN.FOREST;
      }
      // Water ring around the edges (land clearings around starts/fields).
      const edgeDist = Math.min(x, y, N - 1 - x, N - 1 - y);
      const width = 7 + valueNoise(lo * 0.18, hi * 0.18, seed + 32) * 5;
      if (edgeDist < width) {
        const protectedTile =
          START_POSITIONS.some((s) => Math.hypot(x - s.x, y - s.y) < 8) ||
          fieldImages.some((f) => Math.hypot(x - f.x, y - f.y) < f.r + 2.5);
        if (!protectedTile) tiles[i] = TERRAIN.WATER;
      }
      void t;
    }
  }
}

const NEUTRAL_SPOTS = [
  { type: 'derrick', size: [2, 2], at: [47, 37] },
  { type: 'specbarracks', size: [2, 2], at: [55, 14] },
  { type: 'repairdepot', size: [2, 2], at: [43, 45] },
  { type: 'watchtower', size: [1, 1], at: [33, 33] },
  { type: 'neutralradar', size: [2, 2], at: [24, 24] },
  { type: 'derrick', size: [2, 2], at: [30, 48] },
];

/**
 * Symmetric neutral sites (mirrored on both axes + 180° rotation). Each
 * canonical anchor is searched in rings for a clear land footprint.
 */
function placeNeutrals(tiles, kind) {
  const spots = [...NEUTRAL_SPOTS];
  if (kind === 'forest') spots.push({ type: 'port', size: [3, 2], at: [57, 13], water: true });
  const placed = [];
  const isLand = (x, y) => x >= 0 && y >= 0 && x < N && y < N && isPassableTerrain(tiles[y * N + x]);
  const clear = (tx, ty, w, h, water) => {
    if (tx < 1 || ty < 1 || tx + w > N - 1 || ty + h > N - 1) return false;
    for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) if (!isLand(x, y)) return false;
    const cx = tx + w / 2;
    const cy = ty + h / 2;
    if (START_POSITIONS.some((s) => Math.hypot(s.x - cx, s.y - cy) < 7)) return false;
    if (placed.some((p) => Math.abs(p.tx - tx) < w + 2 && Math.abs(p.ty - ty) < h + 2)) return false;
    if (water) {
      let ok = false;
      for (let y = ty - 1; y < ty + h + 1 && !ok; y++) for (let x = tx - 1; x < tx + w + 1; x++) if (tiles[y * N + x] === TERRAIN.WATER) ok = true;
      if (!ok) return false;
    }
    return true;
  };
  for (const spot of spots) {
    const [w, h] = spot.size;
    let found = null;
    outer: for (let r = 0; r <= 8; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = spot.at[0] + dx;
          const ty = spot.at[1] + dy;
          if (clear(tx, ty, w, h, spot.water)) { found = { tx, ty }; break outer; }
        }
      }
    }
    if (!found) continue;
    const images = [
      { tx: found.tx, ty: found.ty },
      { tx: N - w - found.tx, ty: found.ty },
      { tx: found.tx, ty: N - h - found.ty },
      { tx: N - w - found.tx, ty: N - h - found.ty },
    ];
    for (const im of images) {
      if (clear(im.tx, im.ty, w, h, spot.water)) {
        placed.push({ type: spot.type, tx: im.tx, ty: im.ty });
        // Reserve against later canonical searches by marking with the check above (placed list).
      }
    }
  }
  return placed;
}
