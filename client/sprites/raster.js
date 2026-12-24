// A tiny software renderer that turns 3D primitives into pixel-art sprites.
//
// Model axes: x east (forward for vehicles), y south, z up. The projection is a
// top-down 3/4 view: screen = (x, y - z), and larger y + z is closer to the
// viewer. Each pixel stores a material and one of five tones, so the same
// rasterisation can be colourised for every team.

import { createRng, hash2 } from '../../shared/rng.js';
import { MAT_ID, MATERIAL_NAMES, MATERIALS, TEAM_RAMPS, OUTLINE_COLOR, SHADOW_COLOR, hexToRgb, abgr } from './palette.js';

const normalize = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const LIGHT = normalize([-0.5, 0.25, 0.83]);
const SHADOW_SKEW_X = 0.5;
const SHADOW_SKEW_Y = 0.12;
const NOISY = new Set(['concrete', 'paint', 'rock', 'rust', 'burnt'].map((n) => MAT_ID[n]));

export const CODE_OUTLINE = 1;
export const CODE_SHADOW = 2;
const code = (mat, tone) => 3 + mat * 5 + tone;

export class Raster {
  constructor(width, height, originX, originY) {
    this.w = width;
    this.h = height;
    this.ox = originX;
    this.oy = originY;
    const n = width * height;
    this.mat = new Int16Array(n).fill(-1);
    this.tone = new Uint8Array(n);
    this.depth = new Float32Array(n).fill(-Infinity);
    this.shadow = new Uint8Array(n);
    this.thin = new Uint8Array(n); // 1px lines get no outline
    this.castShadows = true;
    this.setTransform();
  }

  /** Model transform: rotation about the vertical axis, then translation. */
  setTransform(angle = 0, x = 0, y = 0, z = 0) {
    this.cos = Math.cos(angle);
    this.sin = Math.sin(angle);
    this.t = [x, y, z];
    return this;
  }

  transform([x, y, z]) {
    return [x * this.cos - y * this.sin + this.t[0], x * this.sin + y * this.cos + this.t[1], z + this.t[2]];
  }

  // ------------------------------------------------------------------ faces

  /**
   * One convex face given in world space.
   * @param {object} opts {tone, bias, noShadow, twoSided}
   */
  worldFace(pts, normal, mat, opts = {}) {
    if (!opts.noShadow) this.castShadow(pts);
    const facing = normal[1] + normal[2];
    if (facing <= 1e-4) {
      if (!opts.twoSided) return;
      normal = [-normal[0], -normal[1], -normal[2]];
    }
    const lambert = normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2];
    const tone = opts.tone ?? (lambert > 0.75 ? 3 : lambert > 0.42 ? 2 : lambert > 0.05 ? 1 : 0);
    const bias = opts.bias || 0;
    const m = MAT_ID[mat];
    const screen = pts.map((p) => [p[0] + this.ox, p[1] - p[2] + this.oy, p[1] + p[2] + bias]);
    for (let i = 1; i < screen.length - 1; i++) this.triangle(screen[0], screen[i], screen[i + 1], m, tone);
  }

  /** A face in model space; the normal comes from the winding and `centre`. */
  face(points, mat, opts = {}, centre = null) {
    const pts = points.map((p) => this.transform(p));
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]); // Newell's method
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
      cx += a[0];
      cy += a[1];
      cz += a[2];
    }
    let n = normalize([nx, ny, nz]);
    if (centre) {
      const o = this.transform(centre);
      const d = (cx / pts.length - o[0]) * n[0] + (cy / pts.length - o[1]) * n[1] + (cz / pts.length - o[2]) * n[2];
      if (d < 0) n = [-n[0], -n[1], -n[2]];
    } else if (n[2] < 0 || (n[2] === 0 && n[1] < 0)) {
      n = [-n[0], -n[1], -n[2]]; // flat decals face up / towards the viewer
    }
    this.worldFace(pts, n, mat, opts);
  }

  /** A convex solid: every face is oriented away from the common centre. */
  solid(faces, mat, opts = {}) {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let n = 0;
    for (const f of faces) {
      for (const p of f.pts) {
        cx += p[0];
        cy += p[1];
        cz += p[2];
        n++;
      }
    }
    const centre = [cx / n, cy / n, cz / n];
    for (const f of faces) this.face(f.pts, f.mat || mat, { ...opts, ...f.opts }, centre);
    return this;
  }

  // ------------------------------------------------------------- primitives

  /** Box, or a truncated pyramid when the top rectangle differs. */
  frustum([x0, y0, x1, y1], z0, [X0, Y0, X1, Y1], z1, mat, opts = {}) {
    const b = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]];
    const t = [[X0, Y0, z1], [X1, Y0, z1], [X1, Y1, z1], [X0, Y1, z1]];
    const faces = [{ pts: t, mat: opts.topMat }, { pts: [b[0], b[3], b[2], b[1]] }];
    for (let i = 0; i < 4; i++) faces.push({ pts: [b[i], b[(i + 1) % 4], t[(i + 1) % 4], t[i]] });
    return this.solid(faces, mat, opts);
  }

  box(x0, y0, z0, x1, y1, z1, mat, opts = {}) {
    return this.frustum([x0, y0, x1, y1], z0, [x0, y0, x1, y1], z1, mat, opts);
  }

  /** Vertical (optionally elliptical or tapered) cylinder. */
  prism(cx, cy, z0, z1, r, mat, { sides = 10, top = r, ry = r, topMat, ...opts } = {}) {
    const bottom = [];
    const upper = [];
    const k = top / r;
    for (let i = 0; i < sides; i++) {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      bottom.push([cx + Math.cos(a) * r, cy + Math.sin(a) * ry, z0]);
      upper.push([cx + Math.cos(a) * top, cy + Math.sin(a) * ry * k, z1]);
    }
    const faces = [{ pts: upper, mat: topMat }, { pts: [...bottom].reverse() }];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      faces.push({ pts: [bottom[i], bottom[j], upper[j], upper[i]] });
    }
    return this.solid(faces, mat, opts);
  }

  /** Cylinder along an arbitrary axis (barrels, wheels, pipes). */
  tube(p0, p1, r, mat, { sides = 8, r1 = r, capMat, ...opts } = {}) {
    const axis = normalize([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]);
    const ref = Math.abs(axis[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const u = normalize([
      axis[1] * ref[2] - axis[2] * ref[1],
      axis[2] * ref[0] - axis[0] * ref[2],
      axis[0] * ref[1] - axis[1] * ref[0],
    ]);
    const v = [
      axis[1] * u[2] - axis[2] * u[1],
      axis[2] * u[0] - axis[0] * u[2],
      axis[0] * u[1] - axis[1] * u[0],
    ];
    const ring = (p, radius) => Array.from({ length: sides }, (_, i) => {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      const c = Math.cos(a) * radius;
      const s = Math.sin(a) * radius;
      return [p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s];
    });
    const a = ring(p0, r);
    const b = ring(p1, r1);
    const faces = [{ pts: a, mat: capMat }, { pts: b, mat: capMat }];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      faces.push({ pts: [a[i], a[j], b[j], b[i]] });
    }
    return this.solid(faces, mat, opts);
  }

  /** Hemisphere-like dome built from stacked frusta. */
  dome(cx, cy, z, r, height, mat, opts = {}) {
    const rings = 3;
    for (let i = 0; i < rings; i++) {
      const a0 = (i / rings) * (Math.PI / 2);
      const a1 = ((i + 1) / rings) * (Math.PI / 2);
      this.prism(cx, cy, z + Math.sin(a0) * height, z + Math.sin(a1) * height, r * Math.cos(a0), mat, {
        ...opts, top: Math.max(0.5, r * Math.cos(a1)), sides: opts.sides || 12,
      });
    }
    return this;
  }

  /** One-pixel line (antennas, cables, flag poles). */
  line(p0, p1, mat, tone = 2) {
    const a = this.transform(p0);
    const b = this.transform(p1);
    const sa = [a[0] + this.ox, a[1] - a[2] + this.oy, a[1] + a[2]];
    const sb = [b[0] + this.ox, b[1] - b[2] + this.oy, b[1] + b[2]];
    const steps = Math.ceil(Math.max(Math.abs(sb[0] - sa[0]), Math.abs(sb[1] - sa[1])) * 1.4) + 1;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.plot(Math.floor(sa[0] + (sb[0] - sa[0]) * t), Math.floor(sa[1] + (sb[1] - sa[1]) * t), sa[2] + (sb[2] - sa[2]) * t + 0.4, MAT_ID[mat], tone, 1);
    }
    return this;
  }

  /** Single pixel; `thin` pixels get no outline (glitter, sparks). */
  dot(p, mat, tone = 3, thin = false) {
    const a = this.transform(p);
    this.plot(Math.floor(a[0] + this.ox), Math.floor(a[1] - a[2] + this.oy), a[1] + a[2] + 1.5, MAT_ID[mat], tone, thin ? 1 : 0);
    return this;
  }

  // ------------------------------------------------------------- internals

  plot(x, y, d, mat, tone, thin = 0) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    if (d >= this.depth[i] - 0.01) {
      this.depth[i] = d;
      this.mat[i] = mat;
      this.tone[i] = tone;
      this.thin[i] = thin;
    }
  }

  triangle(a, b, c, mat, tone) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-6) return;
    const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const maxX = Math.min(this.w - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const maxY = Math.min(this.h - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const inv = 1 / area;
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) * inv;
        const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) * inv;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-5 || w1 < -1e-5 || w2 < -1e-5) continue;
        this.plot(x, y, w0 * a[2] + w1 * b[2] + w2 * c[2], mat, tone);
      }
    }
  }

  castShadow(pts) {
    if (!this.castShadows) return;
    const p = pts.map((q) => [q[0] + q[2] * SHADOW_SKEW_X + this.ox, q[1] + q[2] * SHADOW_SKEW_Y + this.oy]);
    for (let i = 1; i < p.length - 1; i++) {
      const [a, b, c] = [p[0], p[i], p[i + 1]];
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-6) continue;
      const inv = 1 / area;
      const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
      const maxX = Math.min(this.w - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
      const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
      const maxY = Math.min(this.h - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const w0 = ((b[0] - x - 0.5) * (c[1] - y - 0.5) - (b[1] - y - 0.5) * (c[0] - x - 0.5)) * inv;
          const w1 = ((c[0] - x - 0.5) * (a[1] - y - 0.5) - (c[1] - y - 0.5) * (a[0] - x - 0.5)) * inv;
          if (w0 >= -1e-5 && w1 >= -1e-5 && 1 - w0 - w1 >= -1e-5) this.shadow[y * this.w + x] = 1;
        }
      }
    }
  }

  /** Scorch marks, holes and cracks for damaged buildings. */
  applyDamage(level, seed) {
    if (!level) return;
    const rng = createRng(seed * 31 + level);
    const filled = [];
    for (let i = 0; i < this.mat.length; i++) if (this.mat[i] >= 0) filled.push(i);
    if (!filled.length) return;
    const burnt = MAT_ID.burnt;
    const blot = (i, r) => {
      const cx = i % this.w;
      const cy = (i / this.w) | 0;
      for (let y = -Math.ceil(r); y <= r; y++) {
        for (let x = -Math.ceil(r); x <= r; x++) {
          const j = (cy + y) * this.w + cx + x;
          if (x * x + y * y > r * r + rng() * 2 || cx + x < 0 || cx + x >= this.w || j < 0 || j >= this.mat.length) continue;
          if (this.mat[j] < 0) continue;
          const inner = x * x + y * y < r * r * 0.3;
          this.mat[j] = burnt;
          this.tone[j] = inner ? 0 : Math.min(3, 1 + Math.floor(rng() * 2));
        }
      }
    };
    const blots = level === 1 ? 5 : 11;
    for (let k = 0; k < blots; k++) blot(filled[Math.floor(rng() * filled.length)], rng.range(1.2, level === 1 ? 2.6 : 4));
    for (let k = 0; k < level * 4; k++) {
      let i = filled[Math.floor(rng() * filled.length)];
      let dir = rng.range(0, Math.PI * 2);
      let x = i % this.w;
      let y = (i / this.w) | 0;
      for (let s = 0; s < 4 + rng() * 8; s++) {
        dir += rng.range(-0.8, 0.8);
        x += Math.cos(dir);
        y += Math.sin(dir);
        i = Math.floor(y) * this.w + Math.floor(x);
        if (i < 0 || i >= this.mat.length || this.mat[i] < 0) break;
        this.mat[i] = burnt;
        this.tone[i] = 0;
      }
    }
  }

  /** Edge shading, texture noise, outline and shadow -> compact colour codes. */
  finish({ outline = true, noiseSeed = 7 } = {}) {
    const { w, h, mat, tone, depth } = this;
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const m = mat[i];
        if (m < 0) continue;
        let t = tone[i];
        const d = depth[i] + 2.5;
        const covered =
          (x > 0 && mat[i - 1] >= 0 && depth[i - 1] > d) || (x < w - 1 && mat[i + 1] >= 0 && depth[i + 1] > d) ||
          (y > 0 && mat[i - w] >= 0 && depth[i - w] > d) || (y < h - 1 && mat[i + w] >= 0 && depth[i + w] > d);
        if (covered) t = Math.max(0, t - 1);
        else if (t >= 2 && t < 4 && ((y > 0 && mat[i - w] < 0) || (x > 0 && mat[i - 1] < 0))) t++;
        if (NOISY.has(m)) {
          const r = hash2(x, y, noiseSeed);
          if (r < 0.07) t = Math.max(0, t - 1);
          else if (r > 0.95) t = Math.min(4, t + 1);
        }
        out[i] = code(m, t);
      }
    }
    if (outline) {
      const solidAt = (i) => mat[i] >= 0 && !this.thin[i];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (mat[i] >= 0) continue;
          if ((x > 0 && solidAt(i - 1)) || (x < w - 1 && solidAt(i + 1)) || (y > 0 && solidAt(i - w)) || (y < h - 1 && solidAt(i + w))) {
            out[i] = CODE_OUTLINE;
          }
        }
      }
    }
    for (let i = 0; i < out.length; i++) if (!out[i] && this.shadow[i]) out[i] = CODE_SHADOW;
    return out;
  }
}

/** Crops codes to their non-empty bounding box. */
export function trimCodes(codes, w, h) {
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!codes[y * w + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return { codes: new Uint8Array(1), w: 1, h: 1, left: 0, top: 0 };
  const tw = maxX - minX + 1;
  const th = maxY - minY + 1;
  const out = new Uint8Array(tw * th);
  for (let y = 0; y < th; y++) out.set(codes.subarray((minY + y) * w + minX, (minY + y) * w + minX + tw), y * tw);
  return { codes: out, w: tw, h: th, left: minX, top: minY };
}

const lutCache = new Map();

/** Colour lookup table for one team colour. */
export function paletteLut(colorIndex) {
  let lut = lutCache.get(colorIndex);
  if (lut) return lut;
  lut = new Uint32Array(256);
  lut[CODE_OUTLINE] = abgr(...OUTLINE_COLOR);
  lut[CODE_SHADOW] = abgr(...SHADOW_COLOR);
  MATERIAL_NAMES.forEach((name, m) => {
    const ramp = name === 'team' ? TEAM_RAMPS[colorIndex] : MATERIALS[name];
    ramp.forEach((hex, t) => (lut[code(m, t)] = abgr(...hexToRgb(hex))));
  });
  lutCache.set(colorIndex, lut);
  return lut;
}

export function codesToImageData(codes, w, h, colorIndex) {
  const image = new ImageData(w, h);
  const px = new Uint32Array(image.data.buffer);
  const lut = paletteLut(colorIndex);
  for (let i = 0; i < codes.length; i++) px[i] = lut[codes[i]];
  return image;
}
