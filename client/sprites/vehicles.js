// Vehicle models, built from primitives in art pixels. +x is forward, +y is the
// vehicle's right side. Turrets are modelled around their own pivot.

import { Raster } from './raster.js';

export const VEHICLE_FACINGS = 16;

/** Caterpillar track on one side between y0 and y1; `frame` scrolls the links. */
function track(r, x0, x1, y0, y1, h, frame) {
  r.box(x0 + h / 2, y0, 0, x1 - h / 2, y1, h, 'track');
  r.tube([x0 + h / 2, y0, h / 2], [x0 + h / 2, y1, h / 2], h / 2, 'track');
  r.tube([x1 - h / 2, y0, h / 2], [x1 - h / 2, y1, h / 2], h / 2, 'track');
  for (let x = x0 + 1 + frame; x < x1 - 1.5; x += 3) {
    r.box(x, y0, h, x + 1, y1, h + 0.5, 'metal', { noShadow: true });
  }
  const side = y1 > 0 ? y1 + 0.2 : y0 - 0.2;
  for (let x = x0 + 3; x < x1 - 2; x += 5) r.dot([x, side, h / 2], 'metal', 2);
}

const tracks = (r, half, inner, outer, h, frame) => {
  track(r, -half, half, -outer, -inner, h, frame);
  track(r, -half, half, inner, outer, h, frame);
};

function wheel(r, x, y, radius, width, frame) {
  r.tube([x, y - width / 2, radius], [x, y + width / 2, radius], radius, 'dark', { sides: 10 });
  const face = y > 0 ? y + width / 2 + 0.3 : y - width / 2 - 0.3;
  const a = frame * (Math.PI / 2) + 0.4;
  r.dot([x, face, radius], 'steel', 3);
  r.dot([x + Math.cos(a) * radius * 0.55, face, radius + Math.sin(a) * radius * 0.55], 'metal', 3);
}

const MODELS = {
  tank: {
    canvas: [64, 56, 32, 38],
    frames: 3,
    pivot: [-1, 0],
    hull(r, frame) {
      tracks(r, 11.5, 4, 8.5, 4.2, frame);
      r.frustum([-10, -5, 10.5, 5], 3, [-8.5, -4.5, 7, 4.5], 7.5, 'team');
      r.box(-9.6, -3.6, 7.5, -5.5, 3.6, 8.8, 'metal');
      for (let i = 0; i < 3; i++) r.line([-9 + i * 1.3, -3, 9], [-9 + i * 1.3, 3, 9], 'dark', 1);
      r.tube([-10, -5, 6.6], [-10, 5, 6.6], 1.3, 'olive');
      r.dot([10.4, -3.4, 5], 'glow', 3).dot([10.4, 3.4, 5], 'glow', 3);
      r.prism(5, -2.4, 7.5, 8.4, 1.6, 'metal', { sides: 8 });
    },
    turret(r, recoil) {
      r.prism(0, 0, 7.5, 8.2, 5.4, 'metal');
      r.frustum([-5.5, -4.6, 4.5, 4.6], 8, [-4.6, -3.2, 3, 3.2], 12.2, 'team');
      r.box(3.6 - recoil, -1.9, 8.6, 5.6 - recoil, 1.9, 11.2, 'metal');
      r.tube([5 - recoil, 0, 10], [15 - recoil, 0, 10], 1.15, 'steel');
      r.tube([13.8 - recoil, 0, 10], [16.4 - recoil, 0, 10], 1.7, 'metal');
      r.prism(-1.6, 1.8, 12.2, 13.2, 1.8, 'team', { sides: 8, top: 1.4 });
      r.dot([-0.4, 1.8, 13.4], 'glass', 3);
      r.line([-4, -3, 12], [-6.5, -3.4, 20], 'dark', 1);
    },
  },

  buggy: {
    canvas: [56, 52, 28, 34],
    frames: 2,
    pivot: [-4.5, 0],
    hull(r, frame) {
      for (const x of [-7, 7]) for (const y of [-5.6, 5.6]) wheel(r, x, y, 3.2, 2.8, frame);
      r.frustum([-9.5, -4, 9.5, 4], 2.6, [-9, -3.6, 8.8, 3.6], 5.6, 'team');
      r.frustum([3, -3.6, 9, 3.6], 5.6, [3, -2.8, 7.8, 2.8], 7.2, 'team');
      r.box(-3, -3, 5.6, 1.5, 3, 6.4, 'dark');
      r.prism(-0.6, -1.4, 6.4, 9, 1.5, 'uniform', { sides: 8 });
      r.prism(-0.6, -1.4, 9, 10.4, 1.4, 'team', { sides: 8, top: 0.9 });
      for (const y of [-3.6, 3.6]) {
        r.tube([-4.6, y, 5.6], [-4.6, y, 11], 0.65, 'metal', { sides: 5 });
        r.tube([1.8, y, 5.6], [0.2, y, 11], 0.55, 'metal', { sides: 5 });
        r.tube([-4.6, y, 11], [0.2, y, 11], 0.55, 'metal', { sides: 5 });
      }
      r.face([[2.6, -2.8, 6.6], [2.6, 2.8, 6.6], [1.6, 2.8, 9.4], [1.6, -2.8, 9.4]], 'glass', { twoSided: true });
      r.tube([-10.6, 0, 6], [-9.6, 0, 6], 2.3, 'dark');
      r.dot([9.6, -2.4, 4.6], 'glow', 3).dot([9.6, 2.4, 4.6], 'glow', 3);
      r.line([-8.5, 3, 6], [-11, 3, 16], 'dark', 1);
    },
    turret(r, recoil) {
      r.prism(0, 0, 11, 12.4, 1.9, 'metal', { sides: 8 });
      r.box(-2.6, -2.3, 11.6, -1.4, 2.3, 15.2, 'team');
      r.box(-1.4, -1.2, 12.4, 2.2, 1.2, 14.6, 'dark');
      r.tube([1.8, 0, 13.6], [9.6 - recoil, 0, 13.6], 0.75, 'steel', { sides: 6 });
      r.dot([-3.4, 0, 15.2], 'skin', 3);
    },
  },

  artillery: {
    canvas: [68, 60, 33, 42],
    frames: 3,
    hull(r, frame, _cargo, recoil = 0) {
      tracks(r, 12.5, 4, 8, 4, frame);
      r.frustum([-11, -5, 10, 5], 3, [-10, -4.5, 9, 4.5], 6, 'team');
      r.box(-14, -4.2, 1, -11.5, 4.2, 4.2, 'metal');
      r.box(-10.5, -4.4, 6, -7, -2.2, 8.4, 'wood');
      r.box(-10.5, 2.2, 6, -7, 4.4, 8.4, 'olive');
      r.prism(-3, 0, 6, 8.4, 4.2, 'metal');
      r.frustum([0, -4.8, 2, 4.8], 6, [-1.6, -4.2, 0.2, 4.2], 12.6, 'team');
      r.box(-9 - recoil * 0.6, -2.1, 7.4, -2 - recoil * 0.6, 2.1, 11, 'metal');
      r.tube([-3 - recoil, 0, 9.6], [15 - recoil, 0, 15.8], 1.35, 'steel');
      r.tube([13.4 - recoil, 0, 15.25], [16.8 - recoil, 0, 16.4], 2, 'metal');
      r.dot([9.6, -3.4, 4.6], 'glow', 2).dot([9.6, 3.4, 4.6], 'glow', 2);
    },
  },

  harvester: {
    canvas: [72, 60, 36, 42],
    frames: 4,
    cargoLevels: 3,
    hull(r, frame, cargo = 0) {
      tracks(r, 12, 5, 9, 4.5, frame % 3);
      r.box(-13, -6.6, 4.4, 10, 6.6, 6.6, 'metal');
      r.frustum([2, -6.2, 11, 6.2], 6.6, [3, -5.4, 9.6, 5.4], 14.4, 'team');
      r.face([[11.2, -4.6, 8.6], [11.2, 4.6, 8.6], [10.1, 4.2, 12.8], [10.1, -4.2, 12.8]], 'glass', { bias: 0.8 });
      for (const s of [-1, 1]) {
        r.face([[5, s * 6.1, 9], [9.2, s * 6.1, 9], [8.8, s * 5.6, 12.8], [5, s * 5.6, 12.8]], 'glass', { bias: 0.8 });
      }
      r.box(5, -1.2, 14.4, 7.4, 1.2, 15.6, 'hazard');
      // Ore hopper.
      r.box(-13, -7.4, 6.6, 1, -5.8, 12, 'team');
      r.box(-13, 5.8, 6.6, 1, 7.4, 12, 'team');
      r.box(-13, -5.8, 6.6, -11.4, 5.8, 11, 'team');
      r.box(0, -5.8, 6.6, 1.6, 5.8, 12, 'team');
      r.box(-11.4, -5.8, 6.6, 0, 5.8, 7.2, 'dark');
      if (cargo > 0) {
        const top = 8 + cargo * 1.8;
        const heap = [[-8.5, -2.4], [-4, 2], [-2.4, -2.8], [-8, 2.6], [-5.5, -0.4]].slice(0, 2 + cargo);
        for (const [x, y] of heap) r.prism(x, y, 7.2, top + ((x * 7 + y * 3) % 1.6), 3, 'ore', { sides: 5, top: 0.8 });
      }
      r.tube([1.2, -4.4, 12], [1.2, -4.4, 18], 1.2, 'metal', { capMat: 'dark' });
      // Front drill drum; teeth spin with the frame.
      r.box(10, -6.6, 3, 13.4, -5.4, 6.4, 'metal');
      r.box(10, 5.4, 3, 13.4, 6.6, 6.4, 'metal');
      r.tube([14.4, -8.4, 3.6], [14.4, 8.4, 3.6], 3.2, 'steel', { capMat: 'metal' });
      for (let k = 0; k < 4; k++) {
        const a = frame * (Math.PI / 8) + k * (Math.PI / 2);
        for (const y of [-6, -2, 2, 6]) r.dot([14.4 + Math.cos(a) * 3.8, y, 3.6 + Math.sin(a) * 3.8], 'dark', 1);
      }
    },
  },

  heavy: {
    canvas: [84, 72, 42, 50],
    frames: 3,
    pivot: [-1, 0],
    hull(r, frame) {
      for (const s of [-1, 1]) {
        const y0 = Math.min(s * 7, s * 13);
        const y1 = Math.max(s * 7, s * 13);
        track(r, -17, -1.5, y0, y1, 5, frame);
        track(r, 1.5, 17, y0, y1, 5, frame);
      }
      r.frustum([-15, -8, 15, 8], 3.4, [-13, -7, 11.5, 7], 10, 'team');
      r.box(-13, -5, 10, -9, 5, 11.6, 'metal');
      for (const y of [-4, 4]) r.tube([-15, y, 8], [-17.5, y, 9.6], 1.5, 'metal', { capMat: 'dark' });
      r.dot([15, -5.5, 6], 'glow', 3).dot([15, 5.5, 6], 'glow', 3);
      r.line([10, -7, 10.2], [10, 7, 10.2], 'metal', 3);
    },
    turret(r, recoil) {
      r.prism(0, 0, 10, 10.8, 8.4, 'metal', { sides: 12 });
      r.frustum([-9.5, -7.6, 6.5, 7.6], 10.6, [-8, -5.6, 4.4, 5.6], 16.4, 'team');
      for (const y of [-3.4, 3.4]) {
        r.box(5 - recoil, y - 1.7, 11.4, 8.4 - recoil, y + 1.7, 15, 'metal');
        r.tube([7.6 - recoil, y, 13.2], [20 - recoil, y, 13.2], 1.25, 'steel');
        r.tube([18.8 - recoil, y, 13.2], [21.8 - recoil, y, 13.2], 1.85, 'metal', { capMat: 'dark' });
      }
      for (const s of [-1, 1]) {
        r.box(-7.5, s * 7.2 - 1.4, 12, -0.5, s * 7.2 + 1.4, 15.8, 'olive');
        r.dot([-0.3, s * 7.2 - 0.6, 14], 'lamp', 2).dot([-0.3, s * 7.2 + 0.8, 14], 'lamp', 2);
      }
      r.prism(-4, 2.4, 16.4, 17.8, 2.3, 'team', { sides: 8 });
      r.dot([-2.8, 2.4, 18], 'glass', 3);
      r.line([-7, -4, 16], [-10.5, -4.5, 25], 'dark', 1);
      r.line([-7, 4.5, 16], [-9, 5, 22], 'dark', 1);
    },
  },

  mcv: {
    canvas: [92, 80, 46, 56],
    frames: 2,
    hull(r, frame) {
      for (const x of [-15.5, -7, 5, 14]) for (const y of [-9, 9]) wheel(r, x, y, 4.2, 3.2, frame);
      r.box(-20, -7.6, 3.6, 18, 7.6, 7.4, 'metal');
      r.frustum([9, -8.6, 20, 8.6], 7.4, [10, -7.6, 18.4, 7.6], 16.6, 'team');
      r.face([[20.2, -6.2, 9.4], [20.2, 6.2, 9.4], [18.9, 5.8, 14.6], [18.9, -5.8, 14.6]], 'glass', { bias: 0.9 });
      for (const s of [-1, 1]) {
        r.face([[12, s * 8.4, 10], [17, s * 8.4, 10], [16.6, s * 7.9, 14], [12, s * 7.9, 14]], 'glass', { bias: 0.9 });
      }
      r.box(-20, -9.4, 7.4, 6, 9.4, 17.6, 'team');
      r.box(-17.5, -7.4, 17.6, 4, 7.4, 19.4, 'paint');
      for (let x = -15; x < 3; x += 4) r.line([x, -7, 19.8], [x, 7, 19.8], 'concrete', 1);
      r.box(-17, -5.4, 19.4, -13, -0.8, 23, 'metal');
      r.tube([-15, -3, 21.6], [7, -3, 23], 1.5, 'hazard');
      r.tube([7, -3, 23], [7, -3, 18], 0.7, 'metal', { sides: 5 });
      for (const s of [-1, 1]) {
        r.face([[-11, s * 9.6, 9.6], [-2, s * 9.6, 9.6], [-2, s * 9.6, 15.6], [-11, s * 9.6, 15.6]], 'white', { bias: 0.6, twoSided: true });
        r.line([-9.5, s * 9.8, 11], [-3.5, s * 9.8, 14.4], 'team', 1);
        r.line([-9.5, s * 9.8, 14.4], [-3.5, s * 9.8, 11], 'team', 1);
      }
      for (const y of [-7.4, 7.4]) r.tube([7.8, y, 10], [7.8, y, 22], 1.25, 'metal', { capMat: 'dark' });
      r.box(-20.6, -8.6, 7.4, -20, 8.6, 9.4, 'hazard');
    },
  },
  apc: {
    canvas: [64, 56, 32, 38],
    frames: 2,
    pivot: [1, 0],
    hull(r, frame) {
      for (const x of [-8, 0, 8]) for (const y of [-5.8, 5.8]) wheel(r, x, y, 3.4, 2.6, frame);
      r.frustum([-11, -4.6, 11, 4.6], 3, [-10, -4.2, 10, 4.2], 8.6, 'team');
      r.face([[10.6, -4, 4.4], [10.6, 4, 4.4], [9, 4, 8], [9, -4, 8]], 'glass', { bias: 0.8 });
      r.box(-11.4, -3, 3, -8, 3, 7, 'metal');
      r.box(-3, -3.4, 8.6, 3, 3.4, 10.2, 'metal');
      for (const x of [-7, -1, 5]) r.box(x, -2.4, 10.2, x + 3.4, 2.4, 11, 'dark');
      r.dot([11.2, -3.4, 5], 'glow', 3).dot([11.2, 3.4, 5], 'glow', 3);
      r.line([-11, 4.4, 6], [-15, 4.4, 13], 'dark', 1);
    },
    turret(r, recoil) {
      r.prism(0, 0, 10, 4.6, 2.6, 'metal', { sides: 8 });
      r.prism(0, 0, 12.4, 3.4, 1.8, 'team', { sides: 8 });
      r.tube([2.5 - recoil, 0, 13.4], [10 - recoil, 0, 13.4], 0.6, 'steel', { sides: 5 });
    },
  },

  panther: {
    canvas: [72, 60, 36, 42],
    frames: 3,
    pivot: [-1, 0],
    hull(r, frame) {
      tracks(r, 13, 5, 9.5, 4.6, frame);
      r.frustum([-12, -5.6, 12, 5.6], 3, [-10, -5, 9, 5], 8.4, 'team');
      r.box(-11.5, -4, 8.4, -6, 4, 9.8, 'metal');
      for (let i = 0; i < 4; i++) r.box(-2 + i * 3.4, -5.4, 5, 0.4 + i * 3.4, -4.2, 8, 'metal');
      r.dot([12.2, -3.8, 5.4], 'glow', 3).dot([12.2, 3.8, 5.4], 'glow', 3);
      r.line([-10, -3, 9.6], [-12.4, -3.4, 20], 'dark', 1);
    },
    turret(r, recoil) {
      r.prism(0, 0, 8.4, 9, 5.6, 'metal');
      r.frustum([-6, -5, 5, 5], 8.6, [-5, -3.6, 3.6, 3.6], 13.2, 'team');
      for (const y of [-2.2, 2.2]) {
        r.box(4 - recoil, y - 1.1, 9.4, 6.4 - recoil, y + 1.1, 12, 'metal');
        r.tube([6 - recoil, y, 10.8], [17 - recoil, y, 10.8], 1.05, 'steel');
        r.tube([15 - recoil, y, 10.8], [18 - recoil, y, 10.8], 1.5, 'metal');
      }
      r.prism(-1.6, 0, 13.2, 12.4, 1.8, 'team', { sides: 8, top: 1.4 });
      r.dot([-0.2, 0, 14.6], 'glass', 3);
    },
  },

  amphib: {
    canvas: [68, 58, 34, 40],
    frames: 2,
    pivot: [1, 0],
    hull(r, frame) {
      r.frustum([-12, -5.2, 12, 5.2], 1.6, [-9, -5, 13.5, 5], 7.4, 'team');
      r.box(-12.4, -5.4, 0, 12.4, 5.4, 1.8, 'metal');
      for (const x of [-8, 0, 8]) for (const y of [-5.6, 5.6]) wheel(r, x, y, 2.8, 2.2, frame);
      r.face([[13.2, -4.4, 2.6], [13.2, 4.4, 2.6], [15.4, 3.6, 6.4], [15.4, -3.6, 6.4]], 'metal', { bias: 0.8 });
      r.face([[9.5, -4.6, 4], [9.5, 4.6, 4], [11.5, 4, 7], [11.5, -4, 7]], 'glass', { bias: 0.9 });
      r.box(-4, -3.6, 7.4, 4, 3.6, 9.2, 'metal');
      for (const x of [-9, -3, 3]) r.box(x, -2.6, 9.2, x + 3.2, 2.6, 10, 'dark');
      r.dot([15, -3.4, 4], 'glow', 3).dot([15, 3.4, 4], 'glow', 3);
    },
    turret(r, recoil) {
      r.prism(0, 0, 9, 4.8, 2.6, 'metal', { sides: 8 });
      r.prism(0, 0, 11.4, 3.6, 1.8, 'team', { sides: 8 });
      r.tube([2.5 - recoil, 0, 12.4], [10.5 - recoil, 0, 12.4], 0.6, 'steel', { sides: 5 });
    },
  },

  heli: {
    canvas: [80, 66, 40, 46],
    frames: 2,
    hull(r, frame) {
      // Fuselage, tail boom, skids — drawn high (air units sit above the hull shadow).
      r.frustum([-4, -3.4, 9, 3.4], 9, [-2, -2.8, 10, 2.8], 13.4, 'team');
      r.face([[9.6, -2.8, 10], [9.6, 2.8, 10], [10.6, 2, 13], [10.6, -2, 13]], 'glass', { bias: 0.8 });
      r.tube([-3, 0, 11.4], [-19, 0, 12.6], 1.5, 'metal');
      r.box(-20.5, -0.7, 9, -18, 0.7, 16, 'team');
      r.box(-19.4, -0.5, 12, -17.8, 0.5, 15.4, 'dark');
      for (const y of [-3.2, 3.2]) {
        r.tube([6, y, 9.2], [8, y, 4.2], 0.6, 'steel', { sides: 5 });
        r.tube([-3, y, 9.2], [-2, y, 4.2], 0.6, 'steel', { sides: 5 });
        r.tube([-4, y, 4], [10, y, 4], 0.55, 'metal', { sides: 5 });
      }
      // Stub wings with rocket pods.
      for (const y of [-7.5, 7.5]) {
        r.box(0, y > 0 ? 2.6 : -6.4, 10.6, 5, y > 0 ? 7.4 : -2.6, 11.6, 'metal');
        r.tube([1, y, 9.6], [6.4, y, 9.6], 1.5, 'dark');
        r.dot([6.6, y, 9.6], 'lamp', 2);
      }
      // Main rotor: two blades whose angle alternates per frame.
      r.tube([3, 0, 13.4], [3, 0, 16.4], 0.9, 'steel', { sides: 6 });
      r.setTransform(frame * 1.05, 3, 0, 16.6);
      r.box(-17, -0.8, -0.5, 17, 0.8, 0.4, 'dark', { noShadow: true });
      r.setTransform();
      r.prism(3, 0, 16.2, 2.4, 1.2, 'metal', { sides: 8 });
    },
  },

  jet: {
    canvas: [84, 62, 42, 44],
    frames: 1,
    hull(r) {
      // Sleek strike jet: long needle nose, swept wings, twin tail fins.
      r.frustum([-14, -2.6, 8, 2.6], 9, [-12, -2.2, 15, 2.2], 11.8, 'team');
      r.face([[8, -2.2, 9.6], [8, 2.2, 9.6], [15.5, 1.1, 11.4], [15.5, -1.1, 11.4]], 'metal', { bias: 0.8 });
      r.face([[5, -1.8, 11.2], [5, 1.8, 11.2], [10.5, 0.9, 13], [10.5, -0.9, 13]], 'glass', { bias: 0.9 });
      for (const sd of [-1, 1]) {
        r.box(-8, sd > 0 ? 2 : -9, 9.4, 3, sd > 0 ? 9.5 : -2, 10.4, 'metal');
        r.box(-13, sd > 0 ? 1.8 : -5.4, 10, -8, sd > 0 ? 5.4 : -1.8, 12.6, 'team');
        r.box(-2, sd > 0 ? 2.4 : -5.6, 8.6, 4, sd > 0 ? 5.6 : -2.4, 9.8, 'dark');
        r.dot([-13.6, sd * 2.4, 10.6], 'lamp', 3);
      }
      r.box(-15, -2, 11.8, -12.5, 2, 13.6, 'metal');
      r.dot([-15.4, 0, 12.6], 'glow', 2);
    },
  },

  uav: {
    canvas: [52, 44, 26, 32],
    frames: 1,
    hull(r) {
      r.frustum([-6, -1.8, 7, 1.8], 8, [-4, -1.4, 8, 1.4], 10.4, 'team');
      r.box(-7, -0.9, 8.6, -3, 0.9, 10.2, 'metal');
      for (const s of [-1, 1]) {
        r.box(-4, s > 0 ? 1.2 : -5.4, 8.8, 1, s > 0 ? 5.4 : -1.2, 9.4, 'metal');
        r.box(-8, s > 0 ? 3.4 : -4.6, 9, -6, s > 0 ? 5.6 : -3.4, 10.6, 'team');
      }
      r.prism(7.6, 0, 8.4, 1.7, 1.8, 'glass', { sides: 8 });
      r.dot([8.4, 0, 9.2], 'glow', 3);
    },
  },

  gunboat: {
    canvas: [66, 54, 33, 38],
    frames: 1,
    pivot: [10, 0],
    hull(r) {
      r.frustum([-13, -4.4, 10, 4.4], 0, [-11, -4, 14, 4], 3.6, 'dark');
      r.frustum([-12, -4, 12, 4], 3.6, [-9, -3.4, 11, 3.4], 6.4, 'metal');
      r.face([[12, -3.6, 3.8], [12, 3.6, 3.8], [14.4, 3, 6], [14.4, -3, 6]], 'steel', { bias: 0.7 });
      r.box(-2, -3.2, 6.4, 5, 3.2, 9.4, 'team');
      r.face([[5, -3.2, 7.4], [5, 3.2, 7.4], [6.4, 2.4, 9.2], [6.4, -2.4, 9.2]], 'glass', { bias: 0.9 });
      r.box(-9, -2.6, 6.4, -4, 2.6, 8.4, 'metal');
      r.tube([-7, 0, 8.4], [-7, 0, 13], 0.5, 'steel', { sides: 5 });
      r.box(-8.5, -1.6, 12.6, -5.5, 1.6, 13.4, 'dark');
      r.dot([14.2, -3, 4.4], 'glow', 3).dot([14.2, 3, 4.4], 'glow', 3);
    },
    turret(r, recoil) {
      r.prism(0, 0, 6.2, 4.6, 3, 'team', { sides: 8 });
      r.tube([3 - recoil, 0, 8], [11 - recoil, 0, 8], 0.8, 'steel', { sides: 6 });
    },
  },
  bomber: {
    canvas: [92, 70, 46, 50],
    frames: 1,
    hull(r) {
      // Stealth bomber: broad flying-wing fuselage, twin engine humps.
      r.frustum([-10, -6, 8, 6], 10, [-6, -4, 12, 4], 13.4, 'team');
      r.face([[8, -4, 10.6], [8, 4, 10.6], [13, 2.2, 12.6], [13, -2.2, 12.6]], 'metal', { bias: 0.8 });
      r.face([[3, -3, 12.8], [3, 3, 12.8], [8.5, 1.6, 14.2], [8.5, -1.6, 14.2]], 'glass', { bias: 0.9 });
      for (const sd of [-1, 1]) {
        r.box(-12, sd > 0 ? 3 : -13, 10.2, 4, sd > 0 ? 13 : -3, 11.4, 'metal');
        r.tube([-6, sd * 5.6, 11.6], [8, sd * 5.6, 11.8], 2.3, 'dark');
        r.dot([-7, sd * 5.6, 11.7], 'glow', 2);
        r.box(-14, sd > 0 ? 8 : -12.4, 11.2, -9, sd > 0 ? 12.4 : -8, 13.4, 'team');
      }
      r.box(-13, -3, 9.8, -4, 3, 10.8, 'dark');
    },
  },

  destroyer: {
    canvas: [92, 62, 46, 46],
    frames: 1,
    pivot: [14, 0],
    hull(r) {
      r.frustum([-22, -4.8, 16, 4.8], 0, [-19, -4.4, 21, 4.4], 4, 'dark');
      r.frustum([-20, -4.4, 18, 4.4], 4, [-15, -3.8, 16, 3.8], 7.2, 'metal');
      r.face([[18, -4, 4.2], [18, 4, 4.2], [21.4, 3.2, 6.8], [21.4, -3.2, 6.8]], 'steel', { bias: 0.7 });
      // Bridge tower.
      r.box(0, -3.4, 7.2, 7, 3.4, 13, 'team');
      r.face([[7, -3.2, 9.6], [7, 3.2, 9.6], [7.4, 2.6, 12.4], [7.4, -2.6, 12.4]], 'glass', { bias: 0.9 });
      r.tube([2, 0, 13], [2, 0, 19], 0.6, 'steel', { sides: 5 });
      r.box(0.4, -2.4, 18, 3.6, 2.4, 19.4, 'dark');
      // Missile cells aft.
      for (const y of [-2.4, 0, 2.4]) r.box(-14, y - 0.9, 7.2, -8, y + 0.9, 10.4, 'dark');
      r.box(-13, -3.4, 6.8, -4, 3.4, 7.8, 'team');
      r.dot([21, -3.2, 4.8], 'glow', 3).dot([21, 3.2, 4.8], 'glow', 3);
    },
    turret(r, recoil) {
      r.prism(0, 0, 6.8, 5.4, 3.4, 'team', { sides: 8 });
      r.tube([4 - recoil, -1.4, 8.6], [15 - recoil, -1.4, 8.6], 0.85, 'steel', { sides: 6 });
      r.tube([4 - recoil, 1.4, 8.6], [15 - recoil, 1.4, 8.6], 0.85, 'steel', { sides: 6 });
    },
  },
};

export const vehicleModel = (type) => MODELS[type];
export const isVehicle = (type) => type in MODELS;

/** Screen offset of the turret pivot for a given hull facing (radians). */
export function turretOffset(type, angle) {
  const p = MODELS[type]?.pivot;
  if (!p) return [0, 0];
  return [p[0] * Math.cos(angle) - p[1] * Math.sin(angle), p[0] * Math.sin(angle) + p[1] * Math.cos(angle)];
}

export const facingAngle = (facing) => (facing / VEHICLE_FACINGS) * Math.PI * 2;

/** Rasterises a hull frame: returns {codes, w, h, ox, oy}. */
export function renderHull(type, facing, frame, cargo = 0, recoil = 0) {
  const model = MODELS[type];
  const [w, h, ox, oy] = model.canvas;
  const r = new Raster(w, h, ox, oy);
  r.setTransform(facingAngle(facing));
  model.hull(r, frame, cargo, recoil);
  return { codes: r.finish(), w, h, ox, oy };
}

export function renderTurret(type, facing, recoil) {
  const model = MODELS[type];
  const [w, h, ox, oy] = model.canvas;
  const r = new Raster(w, h, ox, oy);
  r.castShadows = false; // the hull already casts one
  r.setTransform(facingAngle(facing));
  model.turret(r, recoil);
  return { codes: r.finish(), w, h, ox, oy };
}
