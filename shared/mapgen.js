// Procedural, D4-symmetric desert map with 8 equivalent start positions.
//
// All features are described in the top-left quadrant (0..63) and mirrored
// across both axes and the quadrant diagonal, so every start position sees an
// identical layout. The seed only varies edge jitter and scatter.

import { MAP_SIZE, TERRAIN, isPassableTerrain } from './constants.js';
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

const FIELDS = [
  { x: 25, y: 11, r: 4.6, rich: false }, // primary
  { x: 46, y: 35, r: 3.8, rich: false }, // natural expansion
  { x: 63.5, y: 8, r: 4.2, rich: false }, // contested edge
  { x: 55, y: 55, r: 3.8, rich: true }, // rich centre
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

export function generateMap(seed = 1) {
  const tiles = new Uint8Array(N * N);
  const ore = new Uint16Array(N * N);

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
          if (t === TERRAIN.DUNE || t === TERRAIN.CRACKED) t = TERRAIN.SAND;
        }
      }
      tiles[i] = t;
    }
  }

  const fields = [];
  for (const f of FIELDS) {
    for (const p of symmetricImages(f.x, f.y)) fields.push({ x: p.x, y: p.y, r: f.r, rich: f.rich });
  }

  return { size: N, seed, tiles, ore, fields, starts: START_POSITIONS.map((s) => ({ ...s })) };
}
