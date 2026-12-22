// Procedural pixel-art effect frames: explosions, smoke, fire, muzzle flashes,
// projectiles, the nuclear mushroom cloud and world-space markers. Each frame
// is {w, h, ox, oy, pixels: Uint32Array} (ABGR).

import { abgr, hexToRgb } from './palette.js';
import { valueNoise } from '../../shared/noise.js';
import { hash2 } from '../../shared/rng.js';

const c = (hex, a = 255) => abgr(...hexToRgb(hex), a);
const withAlpha = (color, a) => ((color & 0x00ffffff) | (Math.max(0, Math.min(255, a | 0)) << 24)) >>> 0;

const FIRE = [c('#fffbe6'), c('#ffe45a'), c('#ffae2b'), c('#f0611c'), c('#a62c12')];
const SMOKE = [c('#8d837a'), c('#6c625b'), c('#4f4641'), c('#37302d')];
const DUST = [c('#e9d3a2'), c('#cfb27c'), c('#a98c5c')];

export function frame(w, h, ox, oy, fn) {
  const pixels = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pixels[y * w + x] = fn(x + 0.5 - ox, y + 0.5 - oy, x, y) || 0;
  return { w, h, ox, oy, pixels };
}

/** 2×2 ordered dither so fading edges stay crisp. */
const dither = (x, y, density) => density > ((x & 1) * 2 + (y & 1) * 3) % 4 / 4 + 0.12;

export function explosion(size, seed, count = 10) {
  const R = size / 2;
  const s = size + 6;
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    const radius = R * (0.35 + 0.65 * Math.min(1, t * 1.9) ** 0.5);
    return frame(s, s, s / 2, s / 2, (dx, dy, x, y) => {
      const n = valueNoise(x / (size / 9 + 1.5), y / (size / 9 + 1.5), seed + i * 3);
      const d = Math.hypot(dx, dy * 1.15) / radius + (n - 0.5) * 0.75;
      if (d > 1) return 0;
      const hollow = t > 0.55 && d < (t - 0.55) * 1.6 && n < 0.6;
      if (hollow) return 0;
      const heat = (1 - d) * 1.1 + (0.75 - t * 1.35) + (n - 0.5) * 0.35;
      if (heat > 0.95) return FIRE[0];
      if (heat > 0.66) return FIRE[1];
      if (heat > 0.4) return FIRE[2];
      if (heat > 0.18) return FIRE[3];
      if (heat > 0 && t < 0.7) return FIRE[4];
      const fade = 1 - Math.max(0, t - 0.6) / 0.4;
      if (!dither(x, y, fade + 0.1)) return 0;
      return withAlpha(SMOKE[n > 0.55 ? 0 : d > 0.7 ? 2 : 1], 90 + 160 * fade);
    });
  });
}

export function smokePuff(size, seed, count = 8, tint = SMOKE) {
  const s = size + 4;
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    const radius = (size / 2) * (0.45 + 0.55 * t);
    return frame(s, s, s / 2, s / 2, (dx, dy, x, y) => {
      const n = valueNoise(x / 3, y / 3, seed + i);
      const d = Math.hypot(dx, dy) / radius + (n - 0.5) * 0.6;
      if (d > 1 || !dither(x, y, 1.2 - t)) return 0;
      const light = (-dx - dy) / radius;
      const tone = light > 0.45 ? 0 : light < -0.4 ? 2 : 1;
      return withAlpha(tint[tone], 215 * (1 - t * 0.7));
    });
  });
}

export const dustPuff = (size, seed) => smokePuff(size, seed, 7, DUST);

export function fireLoop(width, height, count = 6) {
  return Array.from({ length: count }, (_, i) => frame(width + 2, height + 2, width / 2 + 1, height + 1, (dx, dy, x, y) => {
    const up = -dy / height; // 0 at the base, 1 at the tip
    if (up < 0 || up > 1) return 0;
    const half = (width / 2) * Math.sin(Math.min(1, up * 0.9 + 0.12) * Math.PI) ** 0.7 * (1 - up * 0.5);
    const n = valueNoise(x / 2.2, (y + i * 3) / 3, 91);
    const v = 1 - Math.abs(dx) / (half + 0.01) + (n - 0.5) * 1.2 - up * 0.35;
    if (v < 0.05) return 0;
    if (v > 0.75) return FIRE[0];
    if (v > 0.5) return FIRE[1];
    if (v > 0.3) return FIRE[2];
    return up > 0.55 ? withAlpha(FIRE[4], 200) : FIRE[3];
  }));
}

export function muzzleFlash(dir, big) {
  const angle = (dir / 8) * Math.PI * 2;
  const len = big ? 10 : 6;
  const s = len * 2 + 4;
  return frame(s, s, s / 2, s / 2, (dx, dy) => {
    const along = dx * Math.cos(angle) + dy * Math.sin(angle);
    const side = Math.abs(-dx * Math.sin(angle) + dy * Math.cos(angle));
    const d = Math.hypot(dx, dy);
    if (d < (big ? 2.6 : 1.8)) return FIRE[0];
    if (along < 0 || along > len) return 0;
    const width = (big ? 3.4 : 2.2) * (1 - along / len) + 0.3;
    if (side > width) return 0;
    return side < width * 0.45 ? FIRE[1] : FIRE[2];
  });
}

export function tracer(dir) {
  const angle = (dir / 16) * Math.PI * 2;
  return frame(16, 16, 8, 8, (dx, dy) => {
    const along = dx * Math.cos(angle) + dy * Math.sin(angle);
    const side = Math.abs(-dx * Math.sin(angle) + dy * Math.cos(angle));
    if (side > 0.75 || along < -6 || along > 1.5) return 0;
    if (along > -1) return FIRE[0];
    return along > -3.5 ? FIRE[1] : withAlpha(FIRE[2], 170);
  });
}

export function rocketSprite(dir, flicker) {
  const angle = (dir / 16) * Math.PI * 2;
  return frame(20, 20, 10, 10, (dx, dy) => {
    const along = dx * Math.cos(angle) + dy * Math.sin(angle);
    const side = -dx * Math.sin(angle) + dy * Math.cos(angle);
    const a = Math.abs(side);
    if (along > -3 && along <= 3 && a < 1.3) return along > 1.5 ? c('#d8332a') : side < 0 ? c('#eeeae0') : c('#a9a39a');
    if (along > -3 && along < -1.5 && a < 2.4) return c('#56534f');
    if (along > 3 && along < 4.2 && a < 0.8) return c('#d8332a');
    const tail = flicker ? -7.5 : -6;
    if (along <= -3 && along > tail && a < 1.4 * (1 - (-3 - along) / 6)) return along > -4.5 ? FIRE[1] : FIRE[2];
    return along > -3.4 && along < 3.4 && a < 2.2 && a >= 1.3 ? c('#17110c', 200) : 0;
  });
}

export function shellSprite(kind) {
  const r = kind === 'heavy' ? 3 : 2;
  return frame(r * 2 + 4, r * 2 + 4, r + 2, r + 2, (dx, dy) => {
    const d = Math.hypot(dx, dy);
    if (kind === 'heavy') {
      if (d < r) return dx + dy < -1 ? c('#c2c8cf') : c('#3a3d44');
      return d < r + 1 ? c('#140d08', 220) : 0;
    }
    if (d < 1) return FIRE[0];
    if (d < r) return FIRE[1];
    return d < r + 0.8 ? withAlpha(FIRE[3], 200) : 0;
  });
}

export function spark(seed) {
  return Array.from({ length: 4 }, (_, i) => frame(12, 12, 6, 6, (dx, dy, x, y) => {
    const d = Math.hypot(dx, dy);
    const r = 1.5 + i * 1.6;
    if (i === 0 && d < 2) return FIRE[0];
    return Math.abs(d - r) < 0.9 && hash2(x, y, seed + i) < 0.45 - i * 0.07 ? FIRE[Math.min(3, i)] : 0;
  }));
}

export function debrisChunk(seed) {
  const shapes = ['#3f3a36', '#7d858e', '#88421e', '#251a14', '#6c6253'];
  const color = c(shapes[seed % shapes.length]);
  return frame(5, 5, 2.5, 2.5, (dx, dy, x, y) => {
    if (Math.abs(dx) + Math.abs(dy) > 2.4 || hash2(x, y, seed) < 0.2) return 0;
    return dy < 0 && dx < 0 ? withAlpha(c('#b6aa92'), 255) : color;
  });
}

/** Expanding dust ring for the nuclear shockwave. */
export function shockwave(radius, count = 12) {
  const s = radius * 2 + 10;
  return Array.from({ length: count }, (_, i) => {
    const t = (i + 1) / count;
    const r = radius * t ** 0.7;
    const width = 10 * (1 - t) + 3;
    return frame(s, s, s / 2, s / 2, (dx, dy, x, y) => {
      const d = Math.hypot(dx, dy) + (valueNoise(x / 5, y / 5, i) - 0.5) * 6;
      const off = Math.abs(d - r);
      if (off > width || !dither(x, y, (1 - t) * 1.2 + 0.2)) return 0;
      return withAlpha(off < width * 0.35 ? c('#fff3cf') : DUST[1], 230 * (1 - t * 0.75));
    });
  });
}

/** Rising mushroom cloud; the anchor is ground zero. */
export function mushroomCloud(count = 28) {
  const W = 180;
  const H = 190;
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    const rise = Math.min(1, t * 1.7) ** 0.6;
    const capY = -104 * rise - 10;
    const capR = 16 + 50 * Math.min(1, t * 1.5) ** 0.5;
    const stemW = 8 + 10 * (1 - t) + 6 * rise;
    const fade = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
    return frame(W, H, W / 2, H - 22, (dx, dy, x, y) => {
      const n = valueNoise(x / 9, (y + i * 5) / 9, 401);
      const n2 = valueNoise(x / 4, (y + i * 4) / 4, 402);
      const wobble = (n - 0.5) * 20 + (n2 - 0.5) * 9;
      // Cap: a lumpy ellipse with a darker rolled underside.
      const cx = dx / capR;
      const cy = (dy - capY) / (capR * 0.62);
      const cap = Math.hypot(cx, cy) + wobble / capR;
      let part = 0;
      let light = 0;
      if (cap < 1) {
        part = 2;
        light = -cx * 0.5 - cy * 0.8 - (cy > 0.35 ? 0.4 : 0);
      } else if (dy > capY && dy < 12 + wobble * 0.4) {
        const k = Math.max(0, (dy - capY) / -capY);
        const w = stemW * (0.75 + 0.55 * k * k + (k < 0.14 ? 0.7 : 0));
        if (Math.abs(dx + wobble * 0.6) < w && (dy < -2 || dither(x, y, 1 - (dy + 2) / 12))) {
          part = 1;
          light = -dx / w;
        }
      }
      // Base surge.
      if (!part) {
        const br = 18 + 66 * t;
        const base = Math.hypot(dx / br, (dy - 3) / (br * 0.3)) + wobble / br;
        if (base < 1 && dither(x, y, fade * (1.1 - t * 0.5) * (1.2 - base * 0.5))) return withAlpha(DUST[n2 > 0.5 ? 1 : 2], 220 * fade);
        return 0;
      }
      if (!dither(x, y, fade + 0.15)) return 0;
      const heat = (1 - t * 2.1) + (part === 2 ? (1 - cap) * 0.55 : 0.1) + (n - 0.5) * 0.8;
      let color;
      if (heat > 0.95) color = FIRE[0];
      else if (heat > 0.7) color = FIRE[1];
      else if (heat > 0.45) color = FIRE[2];
      else if (heat > 0.22) color = FIRE[3];
      else if (heat > 0.05) color = FIRE[4];
      else {
        const tone = light + (n2 - 0.5) * 1.1;
        color = tone > 0.45 ? c('#b7a18b') : tone > 0 ? SMOKE[0] : tone > -0.45 ? SMOKE[1] : SMOKE[2];
      }
      return withAlpha(color, 255 * Math.min(1, fade + 0.25));
    });
  });
}

/** Nuclear missile, pointing up or down, with exhaust when rising. */
export function nukeMissile(up, flicker) {
  return frame(17, 46, 8.5, up ? 30 : 16, (dx, dy) => {
    const y = up ? dy : -dy;
    const a = Math.abs(dx);
    if (y >= -28 && y < -20 && a < (y + 29) * 0.55) return dx < 0 ? c('#e05046') : c('#b52d27');
    if (y >= -20 && y < 6 && a < 4.5) return y > -10 && y < -7 ? c('#2a2a2a') : dx < -1.5 ? c('#fdfcf5') : dx < 2 ? c('#c3c2b9') : c('#96958d');
    if (y >= -2 && y < 8 && a < 4.5 + (y + 2) * 0.4) return dx < 0 ? c('#e05046') : c('#7d1c1a');
    if (up && y >= 8 && y < (flicker ? 16 : 14) && a < 4 - (y - 8) * 0.5) return y < 10 ? FIRE[0] : y < 12 ? FIRE[1] : FIRE[2];
    if (y >= -29 && y < 9 && a < 5.5 + Math.max(0, y + 2) * 0.4 && a >= 4.5) return c('#17110c', 230);
    return 0;
  });
}

/** Animated targeting reticle for the superweapon (radius in art px). */
export function reticle(radius, color, count = 6) {
  const s = radius * 2 + 12;
  const main = c(color);
  const dim = withAlpha(main, 150);
  const fill = withAlpha(main, 40);
  return Array.from({ length: count }, (_, i) => frame(s, s, s / 2, s / 2, (dx, dy, x, y) => {
    const d = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx) + (i / count) * (Math.PI / 8);
    if (Math.abs(d - radius) < 2 && Math.floor((a / Math.PI) * 16 + 32) % 2 === 0) return main;
    if (Math.abs(d - radius + 4) < 0.8) return dim;
    const inner = radius * (0.25 + 0.04 * i);
    if (Math.abs(d - inner) < 1) return dim;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if ((ax < 1 && ay > radius * 0.55 && ay < radius + 5) || (ay < 1 && ax > radius * 0.55 && ax < radius + 5)) return main;
    if (d < radius - 5 && (x + y) % 6 === 0 && (x - y + 60) % 6 === 0) return fill;
    return 0;
  }));
}

/** Pixel selection ring under a unit. */
export function selectionRing(radius, color) {
  const rx = radius;
  const ry = Math.max(4, Math.round(radius * 0.72));
  const main = c(color);
  const shade = c('#0c1a0c', 190);
  return frame(rx * 2 + 6, ry * 2 + 6, rx + 3, ry + 3, (dx, dy) => {
    const k = Math.hypot(dx / rx, dy / ry);
    const thick = 1.2 / Math.min(rx, ry);
    if (Math.abs(k - 1) < thick) {
      const a = Math.atan2(dy / ry, dx / rx);
      // Four arcs with gaps at the compass points.
      return Math.abs(Math.sin(a * 2)) > 0.35 ? main : 0;
    }
    if (Math.abs(k - 1 - thick * 1.6) < thick * 0.8 && Math.abs(Math.sin(Math.atan2(dy / ry, dx / rx) * 2)) > 0.35) return shade;
    return 0;
  });
}

/** Corner brackets around a selected building footprint (w×h art px). */
export function selectionBrackets(w, h, color) {
  const main = c(color);
  const shade = c('#0c1a0c', 200);
  const len = Math.max(5, Math.min(10, Math.floor(Math.min(w, h) / 3)));
  return frame(w + 8, h + 8, 4, 4, (dx, dy, x, y) => {
    const corner = (px, py) => {
      const left = px < len + 2;
      const right = px > w + 8 - len - 3;
      const top = py < len + 2;
      const bottom = py > h + 8 - len - 3;
      const onX = px === 1 || px === 2 || px === w + 5 || px === w + 6;
      const onY = py === 1 || py === 2 || py === h + 5 || py === h + 6;
      return (onX && (top || bottom)) || (onY && (left || right));
    };
    if (corner(x, y)) return main;
    return corner(x - 1, y - 1) ? shade : 0;
  });
}

/** Converging chevrons shown where units were ordered to go. */
export function orderMarker(color, count = 8) {
  const main = c(color);
  return Array.from({ length: count }, (_, i) => frame(28, 22, 14, 11, (dx, dy) => {
    const gap = 9 - i * 0.9;
    for (const [ux, uy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const along = dx * ux + dy * uy * 1.35 - gap;
      const side = Math.abs(dx * uy - dy * ux * 1.35);
      if (along >= 0 && along < 4 && Math.abs(side - along) < 1.1) return main;
      if (along >= -1 && along < 5 && Math.abs(side - along) < 2.1) return c('#10200c', 160);
    }
    return 0;
  }));
}

/** Small flag used for rally points. */
export function rallyFlag(wave) {
  return frame(20, 28, 4, 25, (dx, dy, x, y) => {
    if (x >= 3 && x <= 4 && y >= 2 && y <= 25) return x === 3 ? c('#e6eaee') : c('#545a64');
    const w = Math.round(Math.sin((x + wave * 2) * 0.7) * 1.2);
    if (x > 4 && x < 17 && y >= 3 + w && y <= 10 + w) return y === 3 + w || y === 10 + w || x === 16 ? c('#17110c') : x < 10 ? c('#ffd07e') : c('#ee8e1c');
    if (y >= 24 && Math.hypot((dx - 0.5) / 4, dy / 2) < 1) return c('#17110c', 120);
    return 0;
  });
}

/** Placement preview tile. */
export function placementTile(ok, dock) {
  const fill = ok ? c('#4ee06a', dock ? 60 : 85) : c('#ff4b3e', 110);
  const edge = ok ? c('#8dffa0', 210) : c('#ff8a7d', 230);
  return frame(24, 24, 0, 0, (dx, dy, x, y) => {
    if (x === 0 || y === 0 || x === 23 || y === 23) return (x + y) % 3 ? edge : 0;
    if (dock) return (x + y) % 6 === 0 ? edge : 0;
    return (x + y) % 2 ? fill : 0;
  });
}

/** Scorch mark or crater baked into the terrain. */
export function scorch(radius, seed, crater) {
  const s = radius * 2 + 8;
  return frame(s, s, s / 2, s / 2, (dx, dy, x, y) => {
    const n = valueNoise(x / 4, y / 4, seed);
    const d = Math.hypot(dx, dy * 1.25) / radius + (n - 0.5) * 0.6;
    if (d > 1.15) return 0;
    if (crater && Math.abs(d - 0.85) < 3 / radius + 0.02) {
      if (dy < -radius * 0.1) return c('#3b2719', 230);
      if (dy > radius * 0.2) return c('#e8cc98', 200);
    }
    const density = (1.2 - d) * (crater ? 1.3 : 0.9);
    if (!dither(x, y, density)) return 0;
    return withAlpha(c(d < 0.45 ? '#2e2016' : '#553b28'), crater ? 205 : 105);
  });
}
