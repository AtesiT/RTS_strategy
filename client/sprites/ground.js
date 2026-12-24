// Per-pixel desert painting: sand, dunes, cracked earth, gravel and the rocky
// ridges. Ridges are a height field drawn in 3/4 view and sliced into one strip
// per tile row, so units behind them are correctly hidden.

import { TILE, TERRAIN } from '../../shared/constants.js';
import { valueNoise } from '../../shared/noise.js';
import { hash2 } from '../../shared/rng.js';
import { hexToRgb, abgr } from './palette.js';

const ramp = (hexes) => hexes.map((h) => abgr(...hexToRgb(h)));
const SAND = ramp(['#b38c57', '#c19b65', '#cba770', '#d4b27b', '#e0c18e']);
const DUNE = ramp(['#b8905a', '#c9a265', '#d6b274', '#e2c185', '#eed29c']);
const CRACKED = ramp(['#7f5f40', '#a37e58', '#b79468', '#c3a174', '#cfae82']);
const GRAVEL = ramp(['#7e6548', '#9a7f5b', '#a98e68', '#b69c75', '#cbb28a']);
const FLOOR = ramp(['#4e382b', '#664b37', '#7b5c43', '#8c6b4e', '#9c7a5a']);
const ROCK_TOP = ramp(['#8a6a4f', '#9b7a5c', '#ae8c6b', '#bd9d7c', '#d4b592']);
const ROCK_FACE = ramp(['#3d2a21', '#4f382b', '#634737', '#765845', '#8a6a52']);
const OUTLINE = abgr(36, 24, 17);
const GRASS = ramp(['#6d5a2c', '#8b7436']);
const WATER = ramp(['#12406e', '#185385', '#1f6da3', '#2b8ab9', '#4db3d4']);
const SHALLOW = ramp(['#7fb069', '#a9c47e', '#c9d68f', '#e3e3a0', '#f0eec0']);
const SNOW = ramp(['#b9c6d4', '#cfdce8', '#e3edf5', '#f2f7fb', '#ffffff']);
const MEADOW = ramp(['#4d6b2c', '#61813a', '#75954a', '#8cab5b', '#a5c274']);
const FOREST_FLOOR = ramp(['#33501f', '#40632c', '#4f7537', '#628a44', '#7aa254']);
const HILL_TOP = ramp(['#8d99a4', '#a7b2bc', '#c0c9d1', '#d5dde3', '#e8eff4']);

const RIDGE_HEIGHT = 16;
// Ordered-dither thresholds for soft tone transitions.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

export function createGroundPainter(map) {
  const { size: n, tiles, seed } = map;
  const tileType = (tx, ty) => (tx < 0 || ty < 0 || tx >= n || ty >= n ? TERRAIN.SAND : tiles[ty * n + tx]);

  const warp = (wx, wy, amp) => [
    wx + (valueNoise(wx / 11, wy / 11, seed + 11) - 0.5) * amp,
    wy + (valueNoise(wx / 11, wy / 11, seed + 12) - 0.5) * amp,
  ];

  // Tiles that are on or next to a ridge, so most pixels skip the height math.
  const ridgeZone = new Uint8Array(n * n);
  for (let ty = 0; ty < n; ty++) {
    for (let tx = 0; tx < n; tx++) {
      if (tiles[ty * n + tx] !== TERRAIN.RIDGE) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (tx + dx >= 0 && ty + dy >= 0 && tx + dx < n && ty + dy < n) ridgeZone[(ty + dy) * n + tx + dx] = 1;
        }
      }
    }
  }
  const nearRidge = (tx, ty) => tx >= 0 && ty >= 0 && tx < n && ty < n && ridgeZone[ty * n + tx] === 1;

  // Voronoi feature points for cracked earth, computed once per cell.
  const CELL = 11;
  const cells = Math.ceil((n * TILE) / CELL) + 4;
  const featureX = new Float32Array(cells * cells);
  const featureY = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      featureX[j * cells + i] = (i - 2 + hash2(i - 2, j - 2, seed + 25)) * CELL;
      featureY[j * cells + i] = (j - 2 + hash2(i - 2, j - 2, seed + 26)) * CELL;
    }
  }

  // Low-frequency fields (domain warp and tone patches) are evaluated on a
  // coarse grid and interpolated, which is several times faster.
  const STEP = 4;
  const fields = (x0, y0, w, h) => {
    const cols = Math.ceil(w / STEP) + 2;
    const rows = Math.ceil(h / STEP) + 2;
    const wx = new Float32Array(cols * rows);
    const wy = new Float32Array(cols * rows);
    const patch = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = x0 + i * STEP;
        const y = y0 + j * STEP;
        const k = j * cols + i;
        wx[k] = (valueNoise(x / 17, y / 17, seed + 11) - 0.5) * 22;
        wy[k] = (valueNoise(x / 17, y / 17, seed + 12) - 0.5) * 22;
        patch[k] = valueNoise(x / 70, y / 70, seed + 22) * 0.72 + valueNoise(x / 21, y / 21, seed + 23) * 0.28;
      }
    }
    return { cols, wx, wy, patch };
  };

  /** Height of the ridge at a ground pixel, 0 outside ridges. */
  function ridgeHeight(wx, wy) {
    if (!nearRidge(Math.floor(wx / TILE), Math.floor(wy / TILE))) return 0;
    const [qx, qy] = warp(wx, wy, 11);
    const tx = Math.floor(qx / TILE);
    const ty = Math.floor(qy / TILE);
    if (tileType(tx, ty) !== TERRAIN.RIDGE) return 0;
    let edge = 14;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (tileType(tx + dx, ty + dy) === TERRAIN.RIDGE) continue;
        const rx = Math.max((tx + dx) * TILE - qx, 0, qx - (tx + dx + 1) * TILE);
        const ry = Math.max((ty + dy) * TILE - qy, 0, qy - (ty + dy + 1) * TILE);
        edge = Math.min(edge, Math.hypot(rx, ry));
      }
    }
    const h = Math.min(RIDGE_HEIGHT - 4, edge * 1.9) + (valueNoise(wx / 9, wy / 9, seed + 13) - 0.3) * 7;
    return Math.max(2, Math.round(h));
  }

  function groundColor(wx, wy, offsetX, offsetY, patch) {
    const t = tileType(Math.floor((wx + offsetX) / TILE), Math.floor((wy + offsetY) / TILE));
    const grain = hash2(wx, wy, seed + 21);
    let shade = Math.round(2 + (patch - 0.5) * 4.2 + BAYER[(wy & 3) * 4 + (wx & 3)] * 0.8);
    shade = Math.max(1, Math.min(3, shade));
    if (grain < 0.05) shade--;
    else if (grain > 0.96) shade++;
    if (t === TERRAIN.DUNE) {
      const v = Math.sin((wx * 0.28 + wy * 0.92 + valueNoise(wx / 38, wy / 38, seed + 24) * 26) * 0.52);
      if (v > 0.72) shade = 4;
      else if (v < -0.78) shade = 0;
      else if (v > 0.35) shade = 3;
      return DUNE[Math.max(0, Math.min(4, shade))];
    }
    if (t === TERRAIN.CRACKED) {
      // Jittered-grid Voronoi: cell borders become cracks.
      const cx = Math.floor(wx / CELL) + 2;
      const cy = Math.floor(wy / CELL) + 2;
      let d1 = 1e9;
      let d2 = 1e9;
      let owner = 0;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const k = (cy + j) * cells + cx + i;
          const dx = wx - featureX[k];
          const dy = wy - featureY[k];
          const d = dx * dx + dy * dy;
          if (d < d1) {
            d2 = d1;
            d1 = d;
            owner = k;
          } else if (d < d2) d2 = d;
        }
      }
      d1 = Math.sqrt(d1);
      d2 = Math.sqrt(d2);
      if (d2 - d1 < 0.9) return CRACKED[0];
      if (d2 - d1 < 2) return CRACKED[1];
      const tone = 2 + Math.floor(hash2(owner, 3, seed) * 3) - (grain < 0.08 ? 1 : 0);
      return CRACKED[Math.max(1, Math.min(4, tone))];
    }
    if (t === TERRAIN.GRAVEL || t === TERRAIN.MINE) {
      // Scattered round pebbles: lit on top, shadowed underneath.
      const px = Math.floor(wx / 5);
      const py = Math.floor(wy / 5);
      const k = hash2(px, py, seed + 27);
      if (k < 0.3) {
        const lx = wx - px * 5 - Math.floor(k * 90) % 3;
        const ly = wy - py * 5 - Math.floor(k * 700) % 3;
        if (lx >= 0 && lx <= 1 && ly === 0) return GRAVEL[4];
        if (lx >= 0 && lx <= 1 && ly === 1) return GRAVEL[1];
        if (lx === 1 && ly === 2) return GRAVEL[0];
      }
      return GRAVEL[Math.max(0, Math.min(4, shade))];
    }
    if (t === TERRAIN.WATER) {
      // Deep water with moving-looking wavelets; shallows near land.
      const txp = Math.floor((wx + offsetX) / TILE);
      const typ = Math.floor((wy + offsetY) / TILE);
      const nearLand = tileType(txp, typ + 1) !== TERRAIN.WATER || tileType(txp, typ - 1) !== TERRAIN.WATER
        || tileType(txp + 1, typ) !== TERRAIN.WATER || tileType(txp - 1, typ) !== TERRAIN.WATER;
      const wave = hash2(Math.floor(wx / 7), Math.floor(wy / 4), seed + 31);
      if (nearLand) {
        const edgeDist = Math.min((wx + offsetX) % TILE, TILE - ((wx + offsetX) % TILE), (wy + offsetY) % TILE, TILE - ((wy + offsetY) % TILE));
        if (edgeDist < 7) {
          if (wave > 0.93) return SHALLOW[4];
          return SHALLOW[Math.max(0, Math.min(4, shade))];
        }
      }
      if (wave > 0.96) return WATER[4];
      if (wave < 0.04) return WATER[0];
      return WATER[Math.max(0, Math.min(4, shade))];
    }
    if (t === TERRAIN.SNOW) {
      if (grain > 0.985) return SNOW[4];
      if (grain < 0.02) return SNOW[0];
      return SNOW[Math.max(0, Math.min(4, shade))];
    }
    if (t === TERRAIN.GRASS) {
      const px = Math.floor(wx / 3);
      const py = Math.floor(wy / 3);
      if (hash2(px, py, seed + 32) < 0.06) return MEADOW[4];
      if (hash2(Math.floor(wx / 9), Math.floor(wy / 9), seed + 33) < 0.05) return MEADOW[1];
      return MEADOW[Math.max(0, Math.min(4, shade))];
    }
    if (t === TERRAIN.FOREST) {
      // Dark canopy floor with sunlit crowns picked out by coarse noise.
      const crown = hash2(Math.floor(wx / 8), Math.floor(wy / 8), seed + 34);
      if (crown > 0.82) return FOREST_FLOOR[4];
      if (crown < 0.18) return FOREST_FLOOR[0];
      return FOREST_FLOOR[Math.max(0, Math.min(4, shade))];
    }
    if (t === TERRAIN.HILL) {
      // Elevated snow-rock plateau: bright top, shaded where the ground falls away.
      const txp = Math.floor((wx + offsetX) / TILE);
      const typ = Math.floor((wy + offsetY) / TILE);
      const below = tileType(txp, typ + 1) !== TERRAIN.HILL;
      const above = tileType(txp, typ - 1) !== TERRAIN.HILL;
      const rowInTile = (wy + offsetY) % TILE;
      if (below && rowInTile > TILE - 6) return ROCK_FACE[Math.max(0, Math.min(4, shade))];
      if (above && rowInTile < 5) return HILL_TOP[4];
      if (grain > 0.97) return ROCK_TOP[3];
      return FLOOR[Math.max(0, Math.min(4, shade))];
    }
    if (t === TERRAIN.RIDGE) return FLOOR[Math.max(0, Math.min(4, shade))];
    // Sand with the occasional pebble and dry grass tuft.
    const px = Math.floor(wx / 2);
    const py = Math.floor(wy / 2);
    const speck = hash2(px, py, seed + 28);
    if (speck < 0.0045) return (wy & 1) === 0 ? GRAVEL[4] : GRAVEL[0];
    const tx = Math.floor(wx / 9);
    const ty = Math.floor(wy / 9);
    if (hash2(tx, ty, seed + 29) < 0.035) {
      const lx = wx - tx * 9 - 4;
      const ly = wy - ty * 9 - 5;
      if (ly >= -3 && ly <= 0 && (lx === -ly || lx === ly || (lx === 0 && ly > -3))) return GRASS[(lx + ly) & 1];
    }
    return SAND[Math.max(0, Math.min(4, shade))];
  }

  /** Paints the ground rectangle starting at (x0, y0) into a Uint32 buffer. */
  function paint(out, x0, y0, w, h) {
    const f = fields(x0, y0, w, h);
    const { cols } = f;
    for (let y = 0; y < h; y++) {
      const wy = y0 + y;
      const gy = y / STEP;
      const j = gy | 0;
      const fy = gy - j;
      for (let x = 0; x < w; x++) {
        const wx = x0 + x;
        const gx = x / STEP;
        const i = gx | 0;
        const fx = gx - i;
        const k = j * cols + i;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        let c = groundColor(
          wx, wy,
          f.wx[k] * w00 + f.wx[k + 1] * w10 + f.wx[k + cols] * w01 + f.wx[k + cols + 1] * w11,
          f.wy[k] * w00 + f.wy[k + 1] * w10 + f.wy[k + cols] * w01 + f.wy[k + cols + 1] * w11,
          f.patch[k] * w00 + f.patch[k + 1] * w10 + f.patch[k + cols] * w01 + f.patch[k + cols + 1] * w11,
        );
        // Ridge shadows fall towards the east.
        if (nearRidge((wx / TILE) | 0, (wy / TILE) | 0) && ridgeHeight(wx - 9, wy - 3) > 4 && ridgeHeight(wx, wy) === 0) c = darken(c, 0.7);
        out[y * w + x] = c;
      }
    }
  }

  /** Connected groups of ridge tiles, as tile bounding boxes. */
  function ridgeClusters() {
    const seen = new Uint8Array(n * n);
    const boxes = [];
    for (let i = 0; i < n * n; i++) {
      if (tiles[i] !== TERRAIN.RIDGE || seen[i]) continue;
      const box = { x0: n, y0: n, x1: 0, y1: 0 };
      const stack = [i];
      seen[i] = 1;
      while (stack.length) {
        const j = stack.pop();
        const x = j % n;
        const y = (j / n) | 0;
        box.x0 = Math.min(box.x0, x);
        box.y0 = Math.min(box.y0, y);
        box.x1 = Math.max(box.x1, x);
        box.y1 = Math.max(box.y1, y);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
            const k = ny * n + nx;
            if (tiles[k] === TERRAIN.RIDGE && !seen[k]) {
              seen[k] = 1;
              stack.push(k);
            }
          }
        }
      }
      boxes.push({ x0: Math.max(0, box.x0 - 1), y0: Math.max(0, box.y0 - 1), x1: Math.min(n - 1, box.x1 + 1), y1: Math.min(n - 1, box.y1 + 1) });
    }
    return mergeBoxes(boxes);
  }

  /**
   * Renders one cluster and returns row strips:
   * {x, y, w, h, sortY, pixels:Uint32Array} in world art pixels.
   */
  function renderRidgeCluster(box, claimed) {
    const X0 = box.x0 * TILE;
    const Y0 = box.y0 * TILE;
    const W = (box.x1 - box.x0 + 1) * TILE;
    const GH = (box.y1 - box.y0 + 1) * TILE;
    const head = RIDGE_HEIGHT + 4;
    const H = GH + head;
    const heights = new Uint8Array(W * GH);
    for (let y = 0; y < GH; y++) {
      const tileY = Math.floor((Y0 + y) / TILE);
      for (let x = 0; x < W; x++) {
        const tileX = Math.floor((X0 + x) / TILE);
        if (claimed[tileY * n + tileX]) continue;
        heights[y * W + x] = ridgeHeight(X0 + x, Y0 + y);
      }
    }
    for (let ty = box.y0; ty <= box.y1; ty++) for (let tx = box.x0; tx <= box.x1; tx++) claimed[ty * n + tx] = 1;

    const color = new Uint32Array(W * H);
    const row = new Int16Array(W * H).fill(-1);
    for (let y = 0; y < GH; y++) {
      const wy = Y0 + y;
      for (let x = 0; x < W; x++) {
        const h = heights[y * W + x];
        if (!h) continue;
        const wx = X0 + x;
        const west = x > 2 ? heights[y * W + x - 3] : h;
        const east = x < W - 3 ? heights[y * W + x + 3] : h;
        let tone = 2;
        if (h > west + 1) tone = 4;
        else if (h > east + 2) tone = 1;
        const grain = hash2(wx, wy, seed + 31);
        const blotch = valueNoise(wx / 6, wy / 6, seed + 32);
        if (blotch > 0.68) tone++;
        else if (blotch < 0.3) tone--;
        if (grain < 0.05) tone--;
        tone = Math.max(0, Math.min(4, tone));
        for (let z = 0; z <= h; z++) {
          const sy = y + head - z;
          const i = sy * W + x;
          if (z === h) color[i] = ROCK_TOP[tone];
          else {
            const strata = (z + Math.floor(valueNoise(wx / 8, wy / 30, seed + 33) * 4)) % 5 === 0;
            const face = Math.max(0, Math.min(4, (strata ? 1 : 2) + (h > west + 1 ? 1 : 0) - (h > east + 2 ? 1 : 0) - (z < 2 ? 1 : 0)));
            color[i] = ROCK_FACE[face];
          }
          row[i] = Math.floor(wy / TILE);
        }
      }
    }
    // Outline the silhouette (assigned to the row of the pixel it borders).
    const src = row.slice();
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (src[i] >= 0) continue;
        let r = -1;
        if (x > 0 && src[i - 1] >= 0) r = src[i - 1];
        else if (x < W - 1 && src[i + 1] >= 0) r = src[i + 1];
        else if (y < H - 1 && src[i + W] >= 0) r = src[i + W];
        else if (y > 0 && src[i - W] >= 0) r = src[i - W];
        if (r >= 0) {
          color[i] = OUTLINE;
          row[i] = r;
        }
      }
    }
    return sliceRows(color, row, W, H, X0, Y0 - head);
  }

  function ridgeStrips() {
    const claimed = new Uint8Array(n * n);
    return ridgeClusters().flatMap((box) => renderRidgeCluster(box, claimed));
  }

  return { paint, ridgeStrips, ridgeHeight };
}

function darken(c, k) {
  const r = (c & 255) * k;
  const g = ((c >>> 8) & 255) * k;
  const b = ((c >>> 16) & 255) * k;
  return abgr(r | 0, g | 0, b | 0);
}

/** Merges overlapping tile boxes so no ridge pixel is drawn twice. */
function mergeBoxes(boxes) {
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < boxes.length && !merged; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        if (a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1) {
          boxes[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
          boxes.splice(j, 1);
          merged = true;
          break;
        }
      }
    }
  }
  return boxes;
}

/** Splits the cluster image into one tightly cropped strip per tile row. */
function sliceRows(color, row, W, H, originX, originY) {
  const rows = new Map();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const r = row[y * W + x];
      if (r < 0) continue;
      let b = rows.get(r);
      if (!b) rows.set(r, (b = { minX: x, maxX: x, minY: y, maxY: y }));
      b.minX = Math.min(b.minX, x);
      b.maxX = Math.max(b.maxX, x);
      b.minY = Math.min(b.minY, y);
      b.maxY = Math.max(b.maxY, y);
    }
  }
  const strips = [];
  for (const [r, b] of rows) {
    const w = b.maxX - b.minX + 1;
    const h = b.maxY - b.minY + 1;
    const pixels = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (b.minY + y) * W + b.minX + x;
        if (row[i] === r) pixels[y * w + x] = color[i];
      }
    }
    strips.push({ x: originX + b.minX, y: originY + b.minY, w, h, sortY: (r + 1) * TILE - 1, pixels });
  }
  return strips;
}
