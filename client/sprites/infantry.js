// Infantry sprites composed from hand-drawn pixel templates: head, torso and
// legs per facing, plus a weapon drawn towards the facing direction.

import { MAT_ID } from './palette.js';
import { CODE_OUTLINE, CODE_SHADOW } from './raster.js';

export const INFANTRY_FACINGS = 8; // 0 = east, clockwise
export const INFANTRY_SIZE = { w: 22, h: 22, ox: 11, oy: 18 };

const code = (mat, tone) => 3 + MAT_ID[mat] * 5 + tone;

// Template characters.
const BASE = {
  A: ['team', 4], a: ['team', 3], b: ['team', 2], c: ['team', 1],
  s: ['skin', 3], S: ['skin', 2],
  u: ['uniform', 3], v: ['uniform', 2], w: ['uniform', 1], p: ['uniform', 1], q: ['uniform', 0],
  k: ['dark', 1], g: ['dark', 2], G: ['metal', 3],
  y: ['hazard', 3], Y: ['hazard', 2], z: ['hazard', 1],
  o: ['olive', 2], O: ['olive', 3], r: ['lamp', 2],
};

const HEADS = {
  S: ['..aAa..', '.baaab.', '.cbbbc.', '..sss..', '..SsS..'],
  SE: ['..aAa..', '.baaaa.', '.cbbbbb', '..Ssss.', '...SS..'],
  E: ['..aA...', '.baaa..', '.cbbbb.', '..Sss..', '...S...'],
  NE: ['..aAa..', '.baaab.', '.cbbbb.', '..cwwS.', '...S...'],
  N: ['..aAa..', '.baaab.', '.cbbbc.', '..cwc..', '...S...'],
};

const TORSOS = {
  S: ['.uubuu.', 'uubbbuu', 'uwvbvwu', 's.vvv.s'],
  SE: ['.uuubb.', 'uuubbbu', 'wvvvbvs', '.wvvvu.'],
  E: ['..ubb..', '..uubu.', '..vvbvs', '..wvv..'],
  NE: ['.wwuu..', 'uwwuuu.', 'uvwvvus', '..vvv..'],
  N: ['.uuuuu.', 'uuwOwuu', 'uvwowvu', 's.vvv.s'],
};

const LEGS_FRONT = [
  ['..p.p..', '..p.p..', '..p.p..', '..k.k..'],
  ['..p.p..', '..p.p..', '..p.k..', '..k....'],
  ['..p.p..', '..p.p..', '..p.p..', '..k.k..'],
  ['..p.p..', '..p.p..', '..k.p..', '....k..'],
];
const LEGS_SIDE = [
  ['...pp..', '...pp..', '...pp..', '...kkk.'],
  ['...pp..', '..qpp..', '..p..p.', '.kk..kk'],
  ['...pp..', '...pp..', '..qp...', '..kkkk.'],
  ['...pp..', '..ppq..', '..p.q..', '.kk.kk.'],
];
const LEGS_DIAG = [
  ['..p.p..', '..p.p..', '..p.p..', '..kk.kk'],
  ['..p.p..', '..p..p.', '.p...p.', '.k...kk'],
  ['..p.p..', '..p.p..', '..pp...', '..kkk..'],
  ['..p.p..', '..pp...', '..p.p..', '..k..kk'],
];

const FACING_KEYS = ['E', 'SE', 'S', 'SE', 'E', 'NE', 'N', 'NE']; // 3..5 mirrored
const MIRRORED = [false, false, false, true, true, true, false, false];
const LEGS = { S: LEGS_FRONT, N: LEGS_FRONT, E: LEGS_SIDE, SE: LEGS_DIAG, NE: LEGS_DIAG };

// Weapon segments in template coordinates (7 wide, head at rows 0-4).
const RIFLE = {
  E: [[4, 7], [10, 7]], SE: [[4, 7], [9, 10]], S: [[5, 6], [3, 11]], NE: [[3, 8], [8, 3]], N: [[4, 7], [6, 1]],
};
const ROCKET = {
  E: [[-1, 4], [10, 4]], SE: [[0, 3], [8, 9]], S: [[1, 2], [1, 10]], NE: [[0, 8], [8, 2]], N: [[5, 8], [5, 0]],
};

const FALLEN = [
  ['...........', '..ss.......', '.aaSuuuu.kk', '.bbuubuuppk', '...........'],
  ['....aAa....', '...baaab...', '..uubbbuu..', '.uwvvvvvwu.', '..pp..pp...', '.kk....kk..'],
];

class Canvas {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h);
  }

  set(x, y, c) {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.data[y * this.w + x] = c;
  }

  stamp(rows, x0, y0, mirror, swap) {
    const width = rows[0].length;
    for (let y = 0; y < rows.length; y++) {
      for (let x = 0; x < width; x++) {
        let ch = rows[y][x];
        if (ch === '.') continue;
        if (swap && swap[ch]) ch = swap[ch];
        const [mat, tone] = BASE[ch];
        this.set(x0 + (mirror ? width - 1 - x : x), y0 + y, code(mat, tone));
      }
    }
  }

  lineOf(x0, y0, x1, y1, pick) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) {
      const t = i / (n || 1);
      pick(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), i, n);
    }
  }

  outline() {
    const src = this.data.slice();
    const at = (x, y) => (x >= 0 && y >= 0 && x < this.w && y < this.h ? src[y * this.w + x] : 0);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (!src[y * this.w + x] && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) {
          this.data[y * this.w + x] = CODE_OUTLINE;
        }
      }
    }
  }

  shadow(cx, cy, rx, ry) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
      for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 && x >= 0 && y >= 0 && x < this.w && y < this.h && !this.data[y * this.w + x]) {
          this.data[y * this.w + x] = CODE_SHADOW;
        }
      }
    }
  }
}

const TYPE_SWAPS = {
  sniper: { a: 'o', A: 'O', b: 'o', c: 'k', u: 'o', v: 'O', w: 'o', p: 'o', q: 'O' },
  guardsman: { a: 'G', A: 'G', b: 'G', c: 'g', u: 'u', v: 'v', w: 'w', p: 'k', q: 'k' },
  commando: { a: 'k', A: 'G', b: 'g', c: 'k', u: 'k', v: 'g', w: 'k', p: 'k', q: 'k' },
  ghost: { a: 'G', A: 'G', b: 'g', c: 'k', u: 'q', v: 'w', w: 'p', p: 'q', q: 'k' },
};

function drawWeapon(cv, type, key, mirror, ox, oy, recoil) {
  let seg = (type === 'rocket' ? ROCKET : RIFLE)[key];
  if (type === 'sniper') {
    const [[ax, ay], [bx, by]] = seg;
    seg = [[ax, ay], [ax + (bx - ax) * 1.7, ay + (by - ay) * 1.7]];
  }
  const mx = (x) => ox + (mirror ? 6 - x : x);
  const dir = Math.sign(seg[1][0] - seg[0][0]) * (mirror ? -1 : 1);
  const back = recoil ? -dir : 0;
  const [[ax, ay], [bx, by]] = seg;
  if (type === 'rocket') {
    const nx = Math.abs(bx - ax) > Math.abs(by - ay) ? 0 : 1;
    const ny = 1 - nx;
    cv.lineOf(mx(ax) + back, oy + ay, mx(bx) + back, oy + by, (x, y, i, n) => {
      cv.set(x, y, code(i === n ? 'lamp' : 'olive', i === n ? 2 : 3));
      cv.set(x + nx, y + ny, code('olive', 1));
    });
  } else {
    cv.lineOf(mx(ax) + back, oy + ay, mx(bx) + back, oy + by, (x, y, i, n) => {
      cv.set(x, y, i >= n - 2 ? code('metal', 3) : code('dark', 2));
    });
  }
}

/**
 * @param {'rifle'|'rocket'|'engineer'} type
 * @param {number} facing 0..7
 * @param {'idle'|'walk'|'fire'} anim
 * @param {number} frame
 */
export function renderInfantry(type, facing, anim, frame) {
  const { w, h } = INFANTRY_SIZE;
  const cv = new Canvas(w, h);
  const key = FACING_KEYS[facing];
  const mirror = MIRRORED[facing];
  const walk = anim === 'walk' ? frame % 4 : 0;
  const bob = anim === 'walk' ? (walk % 2 ? -1 : 0) : anim === 'idle' && frame % 2 ? 1 : 0;
  const x0 = 8;
  const top = 6;
  const swap = type === 'engineer' ? { a: 'y', A: 'y', b: 'Y', c: 'z' } : TYPE_SWAPS[type] || null;
  const behind = key === 'N' || key === 'NE';

  if (type !== 'engineer' && behind) drawWeapon(cv, type, key, mirror, x0, top + bob, anim === 'fire' && frame === 0);
  cv.stamp(LEGS[key][walk], x0, top + 9, mirror, type === 'engineer' ? null : swap);
  cv.stamp(TORSOS[key], x0, top + 5 + bob, mirror, type === 'engineer' ? (swap ? { b: 'Y' } : null) : swap);
  cv.stamp(HEADS[key], x0, top + bob, mirror, swap);
  if (type !== 'engineer' && !behind) drawWeapon(cv, type, key, mirror, x0, top + bob, anim === 'fire' && frame === 0);
  if (type === 'engineer') {
    // Toolbox in hand.
    const hx = mirror ? x0 - 1 : x0 + 5;
    cv.stamp(['.gg.', 'yyyy', 'YYzY'], hx, top + 8 + bob + (behind ? -2 : 0), false, null);
  }
  cv.outline();
  cv.shadow(x0 + 3.5, top + 13, 4.5, 1.8);
  return { codes: cv.data, w, h, ox: INFANTRY_SIZE.ox, oy: INFANTRY_SIZE.oy };
}

/** Falling (frame 0) and lying (frame 1) sprites for a killed soldier. */
export function renderFallen(frame) {
  const { w, h } = INFANTRY_SIZE;
  const cv = new Canvas(w, h);
  const rows = frame === 0 ? FALLEN[1] : FALLEN[0];
  cv.stamp(rows, 5, h - rows.length - 3, false, null);
  cv.outline();
  cv.shadow(10.5, h - 4, 6, 1.6);
  return { codes: cv.data, w, h, ox: INFANTRY_SIZE.ox, oy: INFANTRY_SIZE.oy };
}
