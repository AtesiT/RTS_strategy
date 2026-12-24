// Props drawn on top of the ground: boulders, cacti, ore crystals and the ore
// mines that regrow fields.

import { Raster } from './raster.js';
import { createRng } from '../../shared/rng.js';

const finish = (r, w, h, ox, oy, outline = true) => ({ codes: r.finish({ outline }), w, h, ox, oy });

/** Irregular boulder: a jittered polygon tapering to a smaller jittered top. */
function boulder(r, rng, cx, cy, radius, height, mat = 'rock') {
  const n = 7;
  const bottom = [];
  const top = [];
  const tx = rng.range(-2, 2);
  const ty = rng.range(-2, 1);
  for (let i = 0; i < n; i++) {
    const a = ((i + rng.range(-0.3, 0.3)) / n) * Math.PI * 2;
    const k = rng.range(0.75, 1.15);
    bottom.push([cx + Math.cos(a) * radius * k, cy + Math.sin(a) * radius * k * 0.8, 0]);
    top.push([cx + tx + Math.cos(a) * radius * k * 0.55, cy + ty + Math.sin(a) * radius * k * 0.45, height * rng.range(0.7, 1.15)]);
  }
  const faces = [{ pts: top }, { pts: [...bottom].reverse() }];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push({ pts: [bottom[i], bottom[j], top[j], top[i]] });
  }
  r.solid(faces, mat);
}

export function renderRock(variant) {
  const [w, h, ox, oy] = [40, 40, 18, 28];
  const r = new Raster(w, h, ox, oy);
  const rng = createRng(1000 + variant * 37);
  boulder(r, rng, rng.range(-2, 2), rng.range(-1, 2), rng.range(8, 10), rng.range(8, 12));
  boulder(r, rng, rng.range(5, 8), rng.range(3, 6), rng.range(3.5, 5), rng.range(3, 6));
  if (variant % 2) boulder(r, rng, rng.range(-9, -6), rng.range(3, 6), rng.range(2.5, 4), rng.range(2, 4));
  return finish(r, w, h, ox, oy);
}

export function renderCactus(variant) {
  const [w, h, ox, oy] = [36, 44, 17, 36];
  const r = new Raster(w, h, ox, oy);
  const rng = createRng(2000 + variant * 53);
  if (variant % 3 === 2) {
    // A clump of barrel cacti with flowers.
    for (const [x, y, s] of [[-4, 0, 1], [4, 3, 0.8], [2, -5, 0.65]]) {
      r.prism(x, y, 0, 6 * s, 4.6 * s, 'cactus', { top: 4 * s, sides: 10 });
      r.dome(x, y, 6 * s, 4 * s, 3 * s, 'cactus', { sides: 10 });
      r.dot([x, y, 9.6 * s], 'lamp', 3);
    }
    return finish(r, w, h, ox, oy);
  }
  const height = variant % 3 === 0 ? 23 : 19;
  r.tube([0, 0, 0], [0, 0, height], 2.9, 'cactus', { sides: 10 });
  r.dome(0, 0, height, 2.9, 2.4, 'cactus', { sides: 10 });
  const arms = variant % 3 === 0 ? [-1, 1] : [rng() < 0.5 ? -1 : 1];
  for (const side of arms) {
    const z = rng.range(7, 11);
    const top = z + rng.range(6, 9);
    r.tube([0, 0, z], [side * 7, 0, z + 1], 1.9, 'cactus', { sides: 8 });
    r.tube([side * 7, 0, z], [side * 7, 0, top], 2, 'cactus', { sides: 8 });
    r.dome(side * 7, 0, top, 2, 1.8, 'cactus', { sides: 8 });
  }
  for (let z = 3; z < height; z += 4) r.dot([1, 2.9, z], 'white', 2);
  return finish(r, w, h, ox, oy);
}

/** Ore crystal cluster for one tile; `level` 1..4 is how much ore is left. */
export function renderOre(level, variant, kind = 0) {
  const mat = kind === 2 ? 'glass' : kind === 1 ? 'cactus' : 'ore';
  const [w, h, ox, oy] = [30, 34, 15, 20];
  const r = new Raster(w, h, ox, oy);
  r.castShadows = level > 2;
  const rng = createRng(3000 + variant * 97 + level);
  const count = [0, 2, 3, 4, 6][level];
  for (let i = 0; i < count; i++) {
    const x = rng.range(-8, 8);
    const y = rng.range(-7, 8);
    const s = rng.range(1.7, 2.8) * (0.8 + level * 0.07);
    const tall = rng.range(1.5, 2.2 + level * 0.75);
    r.setTransform(rng.range(0, Math.PI), x, y, 0);
    r.frustum([-s, -s * 0.8, s, s * 0.8], 0, [-s * 0.35, -s * 0.3, s * 0.35, s * 0.3], tall, mat);
  }
  r.setTransform();
  for (let i = 0; i < 3 + level * 2; i++) r.dot([rng.range(-11, 11), rng.range(-10, 11), 0.5], mat, rng() < 0.5 ? 1 : 3, true);
  return finish(r, w, h, ox, oy);
}

/** Ore mine: a derrick over a crystal outcrop. `frame` moves the pump. */
export function renderMine(frame) {
  const [w, h, ox, oy] = [52, 64, 24, 48];
  const r = new Raster(w, h, ox, oy);
  const rng = createRng(77);
  r.prism(0, 1, 0, 2.5, 13, 'concrete', { sides: 8, top: 11.5 });
  const legs = [[-11, -8], [11, -8], [-11, 9], [11, 9]];
  for (const [x, y] of legs) r.tube([x, y, 2], [x * 0.22, y * 0.22, 30], 1.25, 'rust', { sides: 6 });
  for (const z of [10, 20]) {
    const k = 1 - (z / 30) * 0.78;
    r.tube([-11 * k, 9 * k, z], [11 * k, 9 * k, z], 0.7, 'rust', { sides: 4 });
    r.tube([11 * k, 9 * k, z], [11 * k, -8 * k, z], 0.7, 'rust', { sides: 4 });
    r.line([-11 * k, 9 * k + 1, z], [11 * (k - 0.25), 9 * (k - 0.25) + 1, z + 9], 'hazard', 2);
  }
  r.box(-4, -4, 29, 4, 4, 32, 'hazard');
  r.prism(0, 0, 32, 34, 2.5, 'metal', { sides: 8 });
  const rod = [6, 9, 12, 9][frame % 4];
  r.tube([0, 0, rod], [0, 0, 29], 0.9, 'steel', { sides: 5 });
  r.prism(0, 0, 2.5, rod, 3, 'metal', { sides: 8 });
  for (let i = 0; i < 12; i++) {
    const a = rng.range(0, Math.PI * 2);
    const d = rng.range(6, 13);
    const s = rng.range(1.3, 2.4);
    r.setTransform(a, Math.cos(a) * d, Math.sin(a) * d * 0.7 + 3, 0);
    r.frustum([-s, -s, s, s], 2, [-s * 0.2, -s * 0.2, s * 0.2, s * 0.2], 4 + rng.range(0, 6), 'ore');
  }
  return finish(r, w, h, ox, oy);
}

/** Pine tree prop for forest tiles. */
export function renderTree(variant) {
  const [w, h, ox, oy] = [40, 52, 19, 42];
  const r = new Raster(w, h, ox, oy);
  const rng = createRng(5000 + variant * 61);
  const s = 0.85 + (variant % 3) * 0.14;
  r.tube([0, 0, 0], [0, 0, 9 * s], 1.6, 'wood', { sides: 7 });
  r.prism(0, 0, 6 * s, 8.5 * s, 8 * s, 'cactus', { sides: 10, top: 2.5 * s });
  r.prism(0, 0, 12 * s, 6.4 * s, 7.5 * s, 'cactus', { sides: 10, top: 1.8 * s });
  r.prism(0, 0, 18 * s, 4.2 * s, 7 * s, 'olive', { sides: 10, top: 0.4 });
  if (variant % 2) r.dot([3 * s, 2 * s, 16 * s], 'cactus', 4);
  void rng;
  return finish(r, w, h, ox, oy);
}
