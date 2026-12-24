// Angle helpers (radians, screen space: 0 = east, clockwise).

export const angleTo = (x0, y0, x1, y1) => Math.atan2(y1 - y0, x1 - x0);

export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function rotateToward(a, target, maxStep) {
  const d = angleDiff(a, target);
  if (Math.abs(d) <= maxStep) return target;
  return a + Math.sign(d) * maxStep;
}

/** 0..15, 0 = east, clockwise. */
export const facingIndex = (a) => ((Math.round((a / (Math.PI * 2)) * 16) % 16) + 16) % 16;
