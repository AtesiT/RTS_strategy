// Colour ramps for the pixel-art sprites. Every material has five tones:
// 0 deep shadow, 1 shadow, 2 base, 3 lit, 4 highlight. Shadows lean cool and
// highlights warm, the usual pixel-art hue shift.

/** Team ramps, indexed like PLAYER_COLORS. */
export const TEAM_RAMPS = [
  ['#142650', '#1f4686', '#2f6ac2', '#4d92e6', '#a8d0ff'], // blue
  ['#10391f', '#1b6331', '#2a8c43', '#46b85a', '#a8eca8'], // green
  ['#47100f', '#7d1c1a', '#b52d27', '#e05046', '#ffac9a'], // red
  ['#552706', '#90430a', '#c8650f', '#ee8e1c', '#ffd07e'], // orange
  ['#2b124b', '#4a2381', '#7039b2', '#9c63d8', '#d8b4ff'], // purple
  ['#4d0f30', '#841f56', '#ba3880', '#e266a6', '#ffc2df'], // pink
];

export const MATERIALS = {
  team: null, // resolved per player
  metal: ['#1b1d22', '#33373f', '#545a64', '#7d858e', '#c2cad2'],
  steel: ['#383b41', '#5b6069', '#858b94', '#afb5bc', '#e6eaee'],
  dark: ['#0d0c0c', '#1b1918', '#2c2926', '#3f3a36', '#5c554e'],
  track: ['#121010', '#211f1e', '#353231', '#4b4745', '#6c6765'],
  concrete: ['#474036', '#6c6253', '#928671', '#b6aa92', '#ddd3bd'],
  paint: ['#46361c', '#70562b', '#9a7a41', '#c29f60', '#ead198'], // desert tan
  uniform: ['#2e2a17', '#4a4526', '#6c6537', '#90874c', '#bdb372'],
  olive: ['#22280f', '#3a431b', '#55622a', '#76853c', '#a7b86a'],
  rust: ['#37180b', '#5b2b13', '#88421e', '#b05e2d', '#dd8e5e'],
  glass: ['#0b2031', '#154059', '#286889', '#53a5c7', '#c8f1ff'],
  glow: ['#8a6a10', '#c99a18', '#ffd23c', '#ffe680', '#fffbe0'],
  lamp: ['#5a0a0a', '#9a1010', '#e02020', '#ff5a4a', '#ffc0b0'],
  ore: ['#5b3a05', '#9a6607', '#d99a12', '#ffc933', '#fff1a8'],
  rock: ['#38271f', '#583f31', '#7b5c45', '#a27e5f', '#cbaa86'],
  cactus: ['#132d0e', '#244f17', '#397524', '#569c33', '#93cf66'],
  wood: ['#2b1b0b', '#4a2f15', '#6d4823', '#936836', '#bd915a'],
  white: ['#66655f', '#96958d', '#c3c2b9', '#e4e3da', '#fdfcf5'],
  hazard: ['#6a4a05', '#a57608', '#e0a80f', '#ffca28', '#ffe98c'],
  burnt: ['#0b0807', '#17100d', '#251a14', '#382821', '#524037'],
  skin: ['#5a3420', '#8a5434', '#b97a4e', '#dca271', '#f7cb9c'],
};

export const MATERIAL_NAMES = Object.keys(MATERIALS);
export const MAT_ID = Object.fromEntries(MATERIAL_NAMES.map((name, i) => [name, i]));

export const OUTLINE_COLOR = [23, 16, 11, 235];
export const SHADOW_COLOR = [28, 18, 8, 90];

export function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** ABGR packing for Uint32 views of ImageData (little-endian hosts). */
export const abgr = (r, g, b, a = 255) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
