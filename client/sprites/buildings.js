// Building models. Origin is the centre of the footprint at ground level,
// x east, y south, z up; all measurements in art pixels (24 px per tile).

import { Raster } from './raster.js';
import { BUILDINGS } from '../../shared/data/buildings.js';
import { createRng } from '../../shared/rng.js';
import { TILE } from '../../shared/constants.js';

/** Flat rectangle on the south (front) wall of something. */
function panel(r, x0, x1, y, z0, z1, mat, opts = {}) {
  r.face([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], mat, { bias: 0.8, ...opts });
}

/** Flat rectangle lying on a horizontal surface. */
function decal(r, x0, y0, x1, y1, z, mat, opts = {}) {
  r.face([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], mat, { bias: 0.5, noShadow: true, ...opts });
}

function pad(r, half) {
  r.frustum([-half + 1, -half + 1, half - 1, half - 1], 0, [-half + 3, -half + 3, half - 3, half - 3], 3, 'concrete', { noShadow: true });
  for (let y = -half + 13; y < half - 6; y += 12) r.line([-half + 4, y, 3], [half - 4, y, 3], 'concrete', 1);
  for (let x = -half + 13; x < half - 6; x += 12) r.line([x, -half + 4, 3], [x, half - 4, 3], 'concrete', 1);
}

const lamp = (r, x, y, z, on, mat = 'glow') => {
  r.box(x - 1, y - 1, z - 1, x + 1, y + 1, z, 'metal', { noShadow: true });
  r.dot([x, y, z + 1], mat, on ? 4 : 0);
};

function windows(r, xs, y, z0, z1, mat = 'glass') {
  for (const x of xs) panel(r, x, x + 4, y, z0, z1, mat);
}

const MODELS = {
  cyard: {
    frames: 8,
    fps: 4,
    draw(r, f) {
      pad(r, 36);
      r.box(-31, -29, 3, 5, 6, 17, 'paint');
      r.frustum([-32, -30, 6, 7], 17, [-28, -25, 2, 2], 23, 'team');
      r.prism(-19, -15, 23, 26, 3.4, 'metal').prism(-7, -15, 23, 25, 2.6, 'metal', { topMat: 'dark' });
      windows(r, [-28, -21, -14], 6.2, 9, 13);
      panel(r, -6, 3, 6.2, 3, 12.5, 'dark');
      r.line([-6.6, 6.6, 3], [-6.6, 6.6, 13], 'hazard', 3).line([3.4, 6.6, 3], [3.4, 6.6, 13], 'hazard', 3);
      r.line([-6.6, 6.6, 13.4], [3.4, 6.6, 13.4], 'hazard', 3);
      r.box(10, -31, 3, 31, -10, 13, 'concrete');
      r.frustum([10, -31, 31, -10], 13, [13, -28, 28, -13], 16.5, 'team');
      windows(r, [13, 19, 25], -9.8, 6, 10);
      // Tower crane with a slewing boom.
      r.box(17, 12, 3, 23, 18, 38, 'hazard');
      for (let z = 6; z < 34; z += 8) {
        r.line([17.5, 18.4, z], [22.5, 18.4, z + 7], 'dark', 1).line([22.5, 18.4, z], [17.5, 18.4, z + 7], 'dark', 1);
      }
      r.box(16, 11, 36, 24, 19, 43, 'metal');
      panel(r, 17, 23, 19.2, 38, 41, 'glass');
      const a = -2.55 + Math.sin((f / 8) * Math.PI * 2) * 0.55;
      const tip = [20 + Math.cos(a) * 30, 15 + Math.sin(a) * 30, 43];
      r.tube([20, 15, 43], tip, 1.3, 'hazard', { sides: 6 });
      r.tube([20, 15, 43], [20 - Math.cos(a) * 9, 15 - Math.sin(a) * 9, 43], 1.6, 'metal', { sides: 6 });
      r.line(tip, [tip[0], tip[1], 27], 'dark', 1);
      r.box(tip[0] - 2, tip[1] - 2, 23, tip[0] + 2, tip[1] + 2, 27, 'rust');
      r.box(-30, 16, 3, -22, 24, 10, 'wood').box(-20, 19, 3, -13, 26, 9, 'wood').box(-28, 17, 10, -23, 22, 14, 'wood');
      r.tube([-10, 28, 5], [8, 28, 5], 2.2, 'rust');
      r.tube([-10, 23, 5], [8, 23, 5], 2.2, 'rust');
      decal(r, -10, 30, 10, 33, 3.1, 'team');
      lamp(r, -31, 30, 4, f % 4 < 2);
      lamp(r, 31, 30, 4, f % 4 >= 2);
      lamp(r, -1, -12, 24, f % 2 === 0, 'lamp');
    },
  },

  power: {
    frames: 4,
    fps: 3,
    draw(r, f) {
      pad(r, 24);
      for (const [x, y, s] of [[-10, -8, 1], [10.5, -11, 0.85]]) {
        r.prism(x, y, 3, 14 * s, 9.5 * s, 'concrete', { top: 6.8 * s, sides: 14 });
        r.prism(x, y, 14 * s, 27 * s, 6.8 * s, 'concrete', { top: 8 * s, sides: 14, topMat: 'dark' });
        r.prism(x, y, 21 * s, 23.6 * s, 7.6 * s, 'team', { top: 7.9 * s, sides: 14 });
      }
      r.box(-20, 4, 3, 19, 18, 10, 'paint');
      r.frustum([-21, 3, 20, 19], 10, [-18, 6, 17, 16], 13.5, 'team');
      for (let x = -16; x < 16; x += 5) r.line([x, 18.3, 4], [x, 18.3, 8.5], 'dark', 1);
      r.box(13, -2, 3, 21, 3.5, 9, 'metal');
      for (const x of [15, 19]) r.prism(x, 0.5, 9, 13, 1.4, 'steel', { sides: 6, topMat: 'glow' });
      r.tube([-10, 0, 7], [-10, 5, 7], 2.2, 'metal').tube([10.5, -5, 7], [10.5, 5, 7], 2.2, 'metal');
      for (let i = 0; i < 4; i++) lamp(r, -15 + i * 9, 18.6, 7.5, i === f, 'glow');
    },
  },

  refinery: {
    frames: 8,
    fps: 8,
    draw(r, f) {
      pad(r, 36);
      r.prism(-20, -20, 3, 22, 11, 'steel', { sides: 16 });
      r.dome(-20, -20, 22, 11, 5, 'team', { sides: 16 });
      r.prism(3, -24, 3, 17, 8, 'steel', { sides: 14 });
      r.dome(3, -24, 17, 8, 4, 'team', { sides: 14 });
      r.prism(-20, -20, 9, 10.4, 11.4, 'metal', { sides: 16 }).prism(-20, -20, 16, 17.4, 11.4, 'metal', { sides: 16 });
      r.box(-33, -5, 3, -5, 15, 16, 'paint');
      r.frustum([-34, -6, -4, 16], 16, [-31, -3, -7, 12], 20, 'concrete');
      windows(r, [-30, -23, -16], 15.2, 7, 11);
      r.prism(-27, 2, 20, 35, 3.3, 'rust', { topMat: 'dark' });
      r.prism(-27, 2, 31, 33, 3.9, 'metal', { topMat: 'dark' });
      r.box(13, -12, 3, 31, -2, 12, 'concrete');
      r.frustum([13, -12, 31, -2], 12, [15, -10, 29, -4], 15, 'team');
      r.tube([10, -24, 8], [20, -12, 8], 2, 'rust').tube([-13, -11, 10], [-13, -4, 10], 2.2, 'rust');
      // Ore intake hopper with a conveyor up into the processing hall.
      r.box(4, 3, 3, 33, 25, 7, 'metal');
      r.box(5, 4, 7, 31, 7, 13, 'team').box(5, 4, 7, 8, 24, 13, 'team').box(28, 4, 7, 31, 24, 13, 'team');
      decal(r, 8, 7, 28, 24, 7.2, 'dark');
      const rng = createRng(f % 2 === 0 ? 5 : 9);
      for (let i = 0; i < 12; i++) {
        r.prism(10 + rng() * 16, 9 + rng() * 13, 7, 9 + rng() * 2.5, 2.4, 'ore', { sides: 5, top: 0.7 });
      }
      r.tube([9, 9, 12], [-6, 2, 19], 2.8, 'dark', { sides: 6 });
      for (let k = 0; k < 5; k++) {
        const t = ((k * 8 + f) % 40) / 40;
        r.dot([9 - 15 * t, 9 - 7 * t, 15.2 + 7 * t], 'ore', 3);
      }
      r.frustum([6, 25, 31, 35], 0, [6, 25, 31, 26], 6, 'metal');
      for (let x = 8; x < 30; x += 6) r.line([x, 26, 6.2], [x + 3, 34, 1.2], 'hazard', 3);
      lamp(r, 32, 24, 13.5, f < 4, 'glow');
    },
  },

  barracks: {
    frames: 4,
    fps: 5,
    draw(r, f) {
      pad(r, 24);
      r.box(-21, -14, 3, 17, 8, 9, 'paint');
      r.frustum([-22, -15, 18, 9], 9, [-21, -11, 17, 5], 14, 'team');
      r.frustum([-21, -11, 17, 5], 14, [-20, -7, 16, 1], 17, 'team');
      for (let x = -15; x < 16; x += 7) r.line([x, 8.5, 9.6], [x, 4.6, 14.4], 'dark', 1).line([x, 4.6, 14.4], [x, 0.8, 17.4], 'dark', 1);
      panel(r, -7, 2, 8.2, 3, 9.2, 'dark');
      r.line([-7.6, 8.6, 9.6], [2.4, 8.6, 9.6], 'wood', 3);
      windows(r, [-18, -13, 6, 11], 8.2, 4.5, 7.5);
      for (let x = -19; x <= 8; x += 5.4) {
        if (x > -10 && x < 4) continue;
        r.dome(x, 15, 3, 3, 2.6, 'paint', { sides: 8 });
      }
      r.box(-20, 12, 3, -15, 18, 8, 'wood');
      // Flag snapping in the wind.
      r.tube([19.6, 13, 3], [19.6, 13, 34], 0.9, 'steel', { sides: 5, noShadow: true });
      const wave = [0, 1.2, 0, -1.2];
      const w1 = wave[f % 4];
      const w2 = wave[(f + 1) % 4];
      r.face([[20, 13, 33], [25, 13, 32.5 + w1], [25, 13, 25.5 + w1], [20, 13, 26]], 'team', { twoSided: true, tone: 3, noShadow: true });
      r.face([[25, 13, 32.5 + w1], [31, 13, 32 + w2], [31, 13, 26 + w2], [25, 13, 25.5 + w1]], 'team', { twoSided: true, tone: 2, noShadow: true });
      r.dot([19.6, 13, 35], 'glow', 3);
      lamp(r, -2.5, 9.4, 12, f < 2);
    },
  },

  factory: {
    frames: 4,
    fps: 4,
    draw(r, f) {
      pad(r, 36);
      r.box(-32, -30, 3, 32, 14, 20, 'concrete');
      r.frustum([-33, -31, 33, 15], 20, [-30, -24, 30, 8], 27, 'team');
      r.box(-27, -12, 27, 27, -4, 29.5, 'metal');
      for (let x = -22; x < 20; x += 10) decal(r, x, -1, x + 6, 5, 27.2, 'glass');
      panel(r, -15, 15, 14.3, 3, 18, 'dark');
      for (let z = 12.5; z < 18; z += 2) r.line([-14, 14.8, z], [14, 14.8, z], 'metal', 2);
      r.box(-17.5, 14, 3, -15, 16.4, 20, 'hazard').box(15, 14, 3, 17.5, 16.4, 20, 'hazard').box(-17.5, 14, 18, 17.5, 16.4, 21.5, 'metal');
      for (let x = -14; x < 14; x += 5) panel(r, x, x + 2.5, 16.6, 19, 20.8, 'hazard');
      r.prism(-25, -24, 23, 41, 3.6, 'rust', { topMat: 'dark' }).prism(-15.5, -25, 23, 36, 3, 'rust', { topMat: 'dark' });
      r.box(21, 17, 3, 33, 31, 11, 'paint');
      r.frustum([21, 17, 33, 31], 11, [23, 19, 31, 29], 13.5, 'team');
      r.tube([26, 22, 13], [26, 22, 25], 1.6, 'hazard').tube([26, 22, 25], [11 + (f % 2), 19, 25], 1.3, 'hazard');
      r.line([12 + (f % 2), 19.2, 25], [12 + (f % 2), 19.2, 19], 'dark', 1);
      r.prism(-25, 25, 3, 6, 5, 'dark', { sides: 10, topMat: 'metal' }).prism(-25, 25, 6.2, 9, 5, 'dark', { sides: 10, topMat: 'metal' });
      r.prism(-16, 27, 3, 10, 3, 'olive', { sides: 8 }).prism(-31, 16, 3, 10, 3, 'rust', { sides: 8 });
      decal(r, -13, 17, -10, 34, 3.1, 'hazard');
      decal(r, 10, 17, 13, 34, 3.1, 'hazard');
      lamp(r, -16.2, 17, 22.5, f % 2 === 0);
      lamp(r, 16.2, 17, 22.5, f % 2 === 1);
    },
  },

  tech: {
    frames: 8,
    fps: 6,
    draw(r, f) {
      pad(r, 24);
      r.frustum([-21, -15, 21, 19], 3, [-17, -11, 17, 15], 14, 'concrete');
      for (const x of [-14, -7, 3, 10]) r.face([[x, 18, 6], [x + 4, 18, 6], [x + 4, 16.6, 10], [x, 16.6, 10]], 'glass', { bias: 1 });
      r.box(-15, -9, 14, 15, 13, 16, 'team');
      r.line([-13, 10, 16], [-13, 10, 31], 'steel', 2);
      r.dot([-13, 10, 32], 'lamp', f % 4 < 2 ? 4 : 1);
      r.box(7, 3, 16, 14, 10, 20, 'metal');
      r.prism(0, -3, 16, 25, 3.2, 'metal');
      // Rotating parabolic dish.
      const a = (f / 8) * Math.PI * 2 + 0.3;
      const len = Math.hypot(Math.cos(a), Math.sin(a), 0.65);
      const n = [Math.cos(a) / len, Math.sin(a) / len, 0.65 / len];
      const ul = Math.hypot(n[1], n[0]) || 1;
      const u = [-n[1] / ul, n[0] / ul, 0];
      const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      const c = [0, -3, 30];
      const ring = (radius, push) => Array.from({ length: 12 }, (_, i) => {
        const t = (i / 12) * Math.PI * 2;
        const cs = Math.cos(t) * radius;
        const sn = Math.sin(t) * radius;
        return [c[0] + u[0] * cs + v[0] * sn + n[0] * push, c[1] + u[1] * cs + v[1] * sn + n[1] * push, c[2] + u[2] * cs + v[2] * sn + n[2] * push];
      });
      const frontVisible = n[1] + n[2] > 0;
      r.face(ring(12, 0), frontVisible ? 'white' : 'metal', { twoSided: true, tone: frontVisible ? 3 : 2 });
      r.face(ring(7, frontVisible ? 0.6 : -0.6), frontVisible ? 'white' : 'steel', { twoSided: true, tone: frontVisible ? 2 : 3, bias: 0.6 });
      const rim = ring(12, 0.2);
      for (let i = 0; i < 12; i++) r.line(rim[i], rim[(i + 1) % 12], 'steel', 2);
      const feed = [c[0] + n[0] * 9, c[1] + n[1] * 9, c[2] + n[2] * 9];
      r.line(c, feed, 'dark', 2);
      r.dot(feed, 'lamp', 3);
    },
  },

  silo: {
    frames: 4,
    fps: 4,
    draw(r, f, { ready } = {}) {
      pad(r, 36);
      r.prism(0, 2, 3, 8, 28, 'concrete', { sides: 8 });
      r.prism(0, 2, 8, 8.5, 22, 'hazard', { sides: 16 });
      r.prism(0, 2, 8.5, 9, 18.5, 'dark', { sides: 16, noShadow: true });
      if (!ready) {
        r.prism(0, 2, 9, 11, 17, 'metal', { sides: 16 });
        r.line([-17, 2, 11.3], [17, 2, 11.3], 'dark', 0);
        for (const x of [-9, 9]) r.prism(x, 2, 11, 12.4, 2.4, 'steel', { sides: 8 });
      } else {
        for (const s of [-1, 1]) r.frustum([s * 17 - 4, -9, s * 17 + 4, 13], 8, [s * 21 - 3, -9, s * 21 + 3, 13], 15, 'metal');
        r.prism(0, 2, 9, 31, 6.4, 'white', { sides: 12 });
        r.prism(0, 2, 19, 22.5, 6.7, 'team', { sides: 12 });
        r.prism(0, 2, 31, 41, 6.4, 'team', { sides: 12, top: 0.8 });
        r.line([0, 2, 41], [0, 2, 45], 'metal', 2);
        for (const x of [-7.5, 7.5]) r.box(x - 1, 1, 9, x + 1, 3, 18, 'team');
        r.box(-1, 7, 9, 1, 11, 18, 'team');
      }
      r.box(15, -33, 3, 32, -18, 13, 'concrete');
      r.frustum([15, -33, 32, -18], 13, [18, -30, 29, -21], 16, 'team');
      panel(r, 20, 26, -17.8, 3, 9, 'dark');
      r.prism(-26, -25, 3, 16, 6.5, 'steel', { sides: 12 });
      r.dome(-26, -25, 16, 6.5, 3, 'team', { sides: 12 });
      r.tube([-24, -19, 6], [-18, -6, 6], 1.8, 'rust');
      r.tube([-32, 24, 5], [-20, 24, 5], 2.2, 'rust');
      const lamps = [[-27, -5], [27, -5], [-22, 27], [22, 27]];
      lamps.forEach(([x, y], i) => {
        const on = ready ? f % 2 === i % 2 : f === i;
        lamp(r, x, y, 8, on, ready ? 'lamp' : 'glow');
      });
    },
  },

  turret: {
    frames: 1,
    fps: 1,
    draw(r) {
      r.prism(0, 0, 0, 4, 11.2, 'concrete', { sides: 8, top: 9.6 });
      r.prism(0, 0, 4, 6, 6.8, 'metal', { sides: 10 });
      r.dot([-8, 4, 4.5], 'team', 3).dot([8, 4, 4.5], 'team', 3).dot([0, 9.4, 4.5], 'team', 3);
    },
    head(r, recoil) {
      r.prism(0, 0, 6, 11.4, 6.4, 'team', { sides: 8, top: 5 });
      r.box(-7, -3, 6.6, -4.4, 3, 10, 'olive');
      for (const y of [-2.3, 2.3]) {
        r.tube([3, y, 9.2], [12.8 - recoil, y, 9.2], 0.95, 'steel', { sides: 6 });
        r.tube([10.8 - recoil, y, 9.2], [13.2 - recoil, y, 9.2], 1.3, 'metal', { sides: 6, capMat: 'dark' });
      }
      r.prism(-1.2, 0, 11.4, 12.4, 2, 'metal', { sides: 8 });
      r.dot([0.6, 0, 12.6], 'glass', 4);
    },
  },

  missile: {
    frames: 1,
    fps: 1,
    draw(r) {
      r.prism(0, 0, 0, 4, 11.2, 'concrete', { sides: 8, top: 9.6 });
      r.tube([0, 0, 4], [0, 0, 9.5], 3.6, 'metal', { sides: 10 });
      r.dot([-8, 4, 4.5], 'team', 3).dot([8, 4, 4.5], 'team', 3).dot([0, 9.4, 4.5], 'team', 3);
    },
    head(r, recoil) {
      r.box(-6.5, -7.4, 9.4, 4, 7.4, 15.4, 'team');
      r.box(-6.5, -7.4, 15.4, 1, 7.4, 16.4, 'metal');
      for (const y of [-5, -1.7, 1.7, 5]) {
        r.tube([2.4, y, 12.4], [6.4 - recoil * 2, y, 12.4], 1.35, 'white', { sides: 6, capMat: 'lamp' });
      }
      r.line([-5, 0, 16.4], [-6.5, 0, 22], 'dark', 1);
      r.dot([-6.5, 0, 22.5], 'lamp', 4);
    },
  },
  lab: {
    frames: 4,
    fps: 3,
    draw(r, f) {
      pad(r, 24);
      r.box(-20, -14, 3, 10, 14, 15, 'paint');
      r.frustum([-21, -15, 11, 15], 15, [-17, -11, 7, 11], 19, 'team');
      windows(r, [-17, -10, -3], 14.2, 7, 11);
      // Flask tower with bubbling glow liquid.
      r.prism(16, -12, 3, 8, 10, 'steel', { sides: 10 });
      r.prism(16, -12, 6, 6.4, 7, 'glass', { sides: 10 });
      for (let i = 0; i < 5; i++) {
        const t = ((i * 7 + f * 3) % 22) / 22;
        r.dot([16 - 4 + (i % 3) * 4, -12 + (i % 2) * 3 - 1, 7 + t * 9], 'glow', 3);
      }
      r.tube([16, -12, 13], [16, -12, 24], 0.8, 'metal', { sides: 5 });
      r.dot([16, -12, 24.6], 'lamp', f < 2 ? 4 : 1);
      r.box(-20, 6, 3, -8, 14, 8, 'metal');
      lamp(r, -19, 14.6, 8, f % 2 === 0, 'glow');
    },
  },

  airfield: {
    frames: 4,
    fps: 2,
    draw(r, f) {
      pad(r, 36);
      // Hangar with team doors.
      r.box(-32, -30, 3, 8, -2, 20, 'paint');
      r.frustum([-33, -31, 9, -1], 20, [-28, -26, 4, -6], 26, 'concrete');
      panel(r, -26, 2, -1.8, 4, 17, 'team');
      for (let x = -24; x < 2; x += 6) r.line([x, -1.6, 4], [x, -1.6, 17], 'dark', 1);
      // Control tower.
      r.box(14, -30, 3, 31, -14, 24, 'concrete');
      r.box(15, -29, 24, 30, -15, 29, 'glass');
      r.tube([22, -22, 29], [22, -22, 38], 0.9, 'metal', { sides: 6 });
      r.prism(22, -22, 36, 5, 2.2, 'white', { sides: 10, topMat: 'glow' });
      // Runway strip with centreline lights.
      decal(r, -33, 4, 33, 20, 3.2, 'dark');
      for (let x = -30; x < 32; x += 8) {
        decal(r, x, 11, x + 4, 13, 3.5, 'white');
        r.dot([x + 2, 5, 4], 'glow', f % 2 ? 3 : 1);
      }
      for (const y of [5, 19]) for (let x = -30; x < 32; x += 12) r.dot([x, y, 4], 'hazard', 2);
    },
  },

  port: {
    frames: 2,
    fps: 2,
    draw(r, f) {
      pad(r, 30);
      // Warehouse block.
      r.box(-30, -22, 3, 4, 6, 17, 'paint');
      r.frustum([-31, -23, 5, 7], 17, [-26, -18, 0, 2], 22, 'team');
      panel(r, -24, -6, 6.2, 4, 14, 'dark');
      // Crane over the dock.
      r.box(12, -20, 3, 18, -8, 26, 'hazard');
      r.box(12, -2, 24, 16, 14, 27, 'hazard');
      r.tube([14.6, -14, 26], [14.6, -14, 34], 0.8, 'metal', { sides: 6 });
      r.line([14.6, 12, 26], [14.6, 12, 30], 'dark', 1);
      r.box(10, 8, 24, 19, 17, 30, 'metal');
      // Piers reaching south into the water.
      for (const x of [-26, -6]) {
        r.box(x, 6, 0, x + 7, 30, 5, 'wood');
        for (let y = 10; y < 30; y += 8) r.line([x, y, 5], [x + 7, y, 5], 'dark', 1);
      }
      lamp(r, -8, 24, 6, f === 0, 'glow');
      lamp(r, 14, 12, 28, f === 1, 'glow');
    },
  },

  bunker: {
    frames: 1,
    fps: 1,
    draw(r) {
      pad(r, 24);
      r.box(-20, -16, 3, 20, 16, 13, 'concrete');
      r.frustum([-21, -17, 21, 17], 13, [-15, -11, 15, 11], 17, 'concrete');
      // Firing slits.
      for (const x of [-14, -4, 6]) panel(r, x, x + 6, 16.2, 8, 10.5, 'dark');
      panel(r, -3, 3, 16.2, 4, 8, 'metal');
      // Camouflage netting draped on top.
      r.box(-13, -9, 17, 13, 9, 18.4, 'olive');
      for (let x = -11; x < 13; x += 6) r.line([x, -8, 18.6], [x + 3, 8, 18.6], 'dark', 1);
      // Sandbag lip along the front.
      for (let x = -18; x < 19; x += 6) r.prism(x, 19, 3, 4.2, 3.4, 'paint', { sides: 8 });
    },
  },

  foundry: {
    frames: 4,
    fps: 4,
    draw(r, f) {
      pad(r, 24);
      r.box(-22, -12, 3, 12, 14, 16, 'paint');
      r.frustum([-23, -13, 13, 15], 16, [-19, -9, 9, 11], 20, 'team');
      panel(r, -16, 6, 14.2, 4, 13, 'dark');
      // Twin chimneys with drifting smoke.
      for (const x of [-16, 16]) {
        r.tube([x, -8, 3], [x, -8, 26], 3.4, 'rust');
        r.tube([x, -8, 24], [x, -8, 27.4], 4, 'dark');
        for (let i = 0; i < 3; i++) {
          const t = ((i * 9 + f * 6) % 18) / 18;
          r.dot([x + t * 6, -8 - t * 3, 28 + t * 8], 'white', 1);
        }
      }
      r.box(12, 2, 3, 22, 14, 10, 'metal');
      lamp(r, -20, 14.6, 9, f % 2 === 0, 'glow');
    },
  },

  muster: {
    frames: 2,
    fps: 2,
    draw(r, f) {
      pad(r, 24);
      r.box(-20, -14, 3, 14, 14, 15, 'paint');
      r.frustum([-22, -15, 16, 15], 15, [-16, -10, 10, 10], 20, 'team');
      panel(r, -4, 8, 14.2, 3, 13, 'dark');
      windows(r, [-18, -11], 14.2, 8, 12);
      // Parade banner and flag pole.
      panel(r, -20, -8, -13.8, 16, 26, 'team');
      r.tube([20, -10, 3], [20, -10, 30], 0.9, 'metal', { sides: 6 });
      r.box(20, -10.6, 24, 29, -9.4, 29, 'hazard');
      lamp(r, 12, 14.6, 8, f === 0, 'glow');
    },
  },

  blacksite: {
    frames: 2,
    fps: 2,
    draw(r, f) {
      pad(r, 24);
      r.box(-20, -14, 3, 16, 14, 14, 'dark');
      r.frustum([-21, -15, 17, 15], 14, [-16, -10, 12, 10], 17.4, 'metal');
      for (const x of [-15, -6, 3]) panel(r, x, x + 5, 14.2, 8, 11, 'glass');
      panel(r, 10, 14, 14.2, 4, 10, 'lamp');
      // Antenna farm.
      for (const [x, y, h] of [[-16, -10, 30], [-6, -12, 24], [12, -8, 34]]) {
        r.tube([x, y, 14], [x, y, h], 0.7, 'steel', { sides: 5 });
        r.line([x - 4, y, h - 4], [x + 4, y, h - 4], 'steel', 1);
      }
      lamp(r, 12, -8, 35, f === 0, 'lamp');
      lamp(r, -16, -10, 31, f === 1, 'lamp');
    },
  },

  fleetcommand: {
    frames: 2,
    fps: 2,
    draw(r, f) {
      pad(r, 30);
      r.box(-26, -18, 3, 10, 16, 18, 'paint');
      r.frustum([-27, -19, 11, 17], 18, [-22, -14, 6, 12], 22.4, 'team');
      windows(r, [-22, -14, -6], 16.2, 8, 13);
      panel(r, -24, -2, -18.8, 6, 15, 'dark');
      // Mast with sweeping radar bar.
      r.tube([18, -12, 3], [18, -12, 32], 1.1, 'metal', { sides: 6 });
      const a = (f / 2) * Math.PI * 2;
      r.box(18 + Math.cos(a) * 9 - 1, -12 + Math.sin(a) * 9 - 1.4, 30, 18 + Math.cos(a) * 9 + 1, -12 + Math.sin(a) * 9 + 1.4, 31.4, 'white');
      r.box(14, 2, 3, 26, 14, 9, 'metal');
      lamp(r, 18, -12, 33, f === 0, 'glow');
    },
  },

  derrick: {
    frames: 4,
    fps: 3,
    draw(r, f) {
      pad(r, 22);
      // Lattice mast.
      const leg = (x0, y0) => r.line([x0, y0, 6], [x0 * 0.3, y0 * 0.3, 34], 'rust', 3);
      leg(-13, -13); leg(13, -13); leg(-13, 13); leg(13, 13);
      for (let i = 0; i < 4; i++) {
        const t = i / 4;
        const s = 13 * (1 - t * 0.7);
        const z = 8 + i * 7;
        r.line([-s, -s, z], [s, -s, z], 'metal', 2).line([-s, s, z], [s, s, z], 'metal', 2)
          .line([-s, -s, z], [-s, s, z], 'metal', 2).line([s, -s, z], [s, s, z], 'metal', 2);
      }
      r.box(-6, -6, 34, 6, 6, 38, 'team');
      r.tube([0, 0, 38], [0, 0, 44], 1.4, 'steel', { sides: 6 });
      r.dot([0, 0, 44.6], 'lamp', f % 2 ? 4 : 1);
      // Pump house and wellhead pipes.
      r.box(-20, 4, 3, -8, 16, 11, 'rust');
      r.tube([-14, 8, 11], [-4, 2, 8], 1.6, 'metal');
      r.tube([4, 2, 3], [4, 2, 10], 1.8, 'steel', { sides: 6 });
      r.box(0, -2, 8, 8, 6, 11, 'team');
    },
  },

  specbarracks: {
    frames: 2,
    fps: 2,
    draw(r, f) {
      pad(r, 24);
      r.box(-20, -14, 3, 16, 14, 15, 'dark');
      r.frustum([-22, -15, 18, 15], 15, [-16, -10, 12, 10], 19.4, 'metal');
      panel(r, -6, 8, 14.2, 5, 12, 'team');
      panel(r, -18, -10, 14.2, 8, 11, 'glass');
      // Red training banner.
      panel(r, -20, -8, -13.8, 15, 24, 'lamp');
      r.box(16, -4, 3, 22, 8, 9, 'olive');
      lamp(r, -19, 14.6, 9, f === 0, 'lamp');
    },
  },

  neutralradar: {
    frames: 8,
    fps: 6,
    draw(r, f) {
      pad(r, 24);
      r.box(-18, -12, 3, 10, 14, 12, 'concrete');
      r.frustum([-19, -13, 11, 15], 12, [-14, -8, 6, 10], 15, 'metal');
      windows(r, [-14, -7, 0], 14.2, 6, 10);
      // Rotating scanner dish.
      r.tube([14, -8, 3], [14, -8, 22], 1.4, 'metal', { sides: 6 });
      const a = (f / 8) * Math.PI * 2;
      const dx = 14 + Math.cos(a) * 8, dy = -8 + Math.sin(a) * 8;
      r.setTransform(a, 14, -8, 24);
      r.prism(5, 0, 0, 5.4, 2.6, 'white', { sides: 12, topMat: 'glow' });
      r.setTransform();
      r.line([14, -8, 24], [dx, dy, 27], 'steel', 1);
      lamp(r, -16, 14.6, 8, true, 'glow');
    },
  },

  repairdepot: {
    frames: 2,
    fps: 2,
    draw(r, f) {
      pad(r, 24);
      r.box(-21, -14, 3, 21, 14, 12, 'paint');
      r.frustum([-22, -15, 22, 15], 12, [-18, -11, 18, 11], 15, 'team');
      panel(r, -8, 10, 14.2, 4, 11, 'dark');
      // Glowing repair cross on the roof.
      r.box(-3, -8, 15.2, 3, 8, 15.8, 'glow');
      r.box(-8, -3, 15.2, 8, 3, 15.8, 'glow');
      r.box(12, 4, 3, 21, 13, 8, 'metal');
      r.tube([16, -6, 8], [16, -6, 16], 1.6, 'rust');
      lamp(r, -19, 14.6, 8, f === 0, 'glow');
    },
  },

  watchtower: {
    frames: 1,
    fps: 1,
    draw(r) {
      for (const [x, y] of [[-9, -9], [9, -9], [-9, 9], [9, 9]]) r.tube([x, y, 0], [x * 0.7, y * 0.7, 24], 1.7, 'wood');
      r.line([-9, 9, 4], [-7, 9, 20], 'dark', 1).line([-7, 9, 4], [-9, 9, 20], 'dark', 1);
      r.box(-11, -11, 24, 11, 11, 33, 'wood');
      panel(r, -9, 9, 11.2, 26, 31, 'glass');
      r.prism(0, 0, 33, 13, 3.4, 'rust', { sides: 4, topMat: 'dark' });
      r.dot([0, 11.4, 30], 'glow', 3);
    },
  },

  ruin1: {
    frames: 1,
    fps: 1,
    draw(r) {
      const rng = createRng(41);
      r.box(-9, -8, 0, 2, 8, 5, 'concrete');
      r.box(2, -3, 0, 10, 6, 3, 'burnt');
      r.box(-4, 4, 0, 6, 10, 2, 'rust');
      for (let i = 0; i < 7; i++) r.dot([rng.range(-10, 10), rng.range(-8, 8), 1], rng.pick(['concrete', 'burnt', 'metal']), 1);
    },
  },

  ruin2: {
    frames: 1,
    fps: 1,
    draw(r) {
      const rng = createRng(43);
      r.box(-20, -16, 0, -2, 16, 10, 'concrete');
      r.box(4, -10, 0, 20, 4, 5, 'burnt');
      r.box(-12, 8, 0, 8, 18, 3, 'concrete');
      r.prism(0, -14, 8, 4, 4, 'rust', { sides: 6 });
      for (let i = 0; i < 12; i++) r.dot([rng.range(-20, 20), rng.range(-16, 16), 1], rng.pick(['concrete', 'burnt', 'metal', 'rust']), 1);
    },
  },

  ruin3: {
    frames: 1,
    fps: 1,
    draw(r) {
      const rng = createRng(47);
      r.box(-32, -20, 0, -6, 18, 12, 'concrete');
      r.box(2, -14, 0, 30, 2, 6, 'burnt');
      r.box(-18, 10, 0, 12, 22, 3, 'concrete');
      r.box(20, 6, 0, 33, 16, 4, 'rust');
      r.tube([8, -4, 0], [14, 2, 7], 1.6, 'metal');
      for (let i = 0; i < 16; i++) r.dot([rng.range(-32, 33), rng.range(-20, 22), 1], rng.pick(['concrete', 'burnt', 'metal', 'rust']), 1);
    },
  },
};

export const buildingModel = (type) => MODELS[type];

function canvasFor(type) {
  const [w, h] = BUILDINGS[type].size;
  if (w === 1) return [44, 48, 20, 32];
  return [w * TILE + 30, h * TILE + 56, (w * TILE) / 2 + 8, (h * TILE) / 2 + 46];
}

export function renderBuilding(type, frame, damage = 0, state = {}) {
  const model = MODELS[type];
  const [w, h, ox, oy] = canvasFor(type);
  const r = new Raster(w, h, ox, oy);
  model.draw(r, frame % model.frames, state);
  r.applyDamage(damage, type.length * 97 + type.charCodeAt(0));
  return { codes: r.finish(), w, h, ox, oy };
}

/** Rotating head of a defensive turret, 16 facings. */
export function renderTurretHead(type, facing, recoil = 0) {
  const [w, h, ox, oy] = canvasFor(type);
  const r = new Raster(w, h, ox, oy);
  r.castShadows = false;
  r.setTransform((facing / 16) * Math.PI * 2);
  MODELS[type].head(r, recoil);
  return { codes: r.finish(), w, h, ox, oy };
}

/** Timber scaffolding drawn over buildings that are under construction. */
export function renderScaffold(tw, th) {
  const hw = (tw * TILE) / 2 - 1;
  const hh = (th * TILE) / 2 - 1;
  const [w, h, ox, oy] = [tw * TILE + 30, th * TILE + 56, (tw * TILE) / 2 + 8, (th * TILE) / 2 + 46];
  const r = new Raster(w, h, ox, oy);
  const top = 26;
  const posts = [];
  for (let x = -hw; x <= hw + 0.1; x += hw / Math.max(1, tw)) posts.push([x, hh]);
  for (let y = -hh; y < hh; y += hh / Math.max(1, th)) posts.push([-hw, y], [hw, y]);
  for (const [x, y] of posts) r.line([x, y, 0], [x, y, top], 'wood', 3);
  for (const z of [9, 18, top]) {
    r.line([-hw, hh, z], [hw, hh, z], 'wood', 2);
    r.line([-hw, -hh, z], [-hw, hh, z], 'wood', 2);
    r.line([hw, -hh, z], [hw, hh, z], 'wood', 2);
  }
  const step = hw / Math.max(1, tw);
  for (let x = -hw; x < hw - 0.1; x += step * 2) r.line([x, hh + 0.5, 0], [x + step, hh + 0.5, 18], 'hazard', 2);
  return { codes: r.finish({ outline: false }), w, h, ox, oy };
}

/** Broken concrete and twisted metal left where a building stood. */
export function renderRubble(tw, th, seed) {
  const hw = (tw * TILE) / 2;
  const hh = (th * TILE) / 2;
  const [w, h, ox, oy] = [tw * TILE + 16, th * TILE + 24, hw + 8, hh + 16];
  const r = new Raster(w, h, ox, oy);
  const rng = createRng(seed);
  const count = 9 * tw * th;
  for (let i = 0; i < count; i++) {
    const x = rng.range(-hw + 4, hw - 4);
    const y = rng.range(-hh + 4, hh - 4);
    const s = rng.range(1.2, 3.8);
    const mat = rng.pick(['concrete', 'concrete', 'burnt', 'burnt', 'metal', 'rust']);
    r.setTransform(rng.range(0, Math.PI), x, y, 0);
    r.frustum([-s, -s * 0.7, s, s * 0.7], 0, [-s * 0.5, -s * 0.4, s * 0.7, s * 0.3], rng.range(1, 4), mat);
  }
  r.setTransform();
  for (let i = 0; i < 3 * tw; i++) {
    const x = rng.range(-hw + 6, hw - 6);
    const y = rng.range(-hh + 6, hh - 6);
    r.line([x, y, 0], [x + rng.range(-6, 6), y + rng.range(-4, 4), rng.range(3, 9)], 'rust', 1);
  }
  return { codes: r.finish(), w, h, ox, oy };
}
