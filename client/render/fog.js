// Fog of war: one pixel per tile, scaled up with bilinear filtering for soft
// edges. Unexplored is black, explored-but-unseen is dimmed.

import { TILE } from '../../shared/constants.js';
import { makeCanvas } from '../sprites/atlas.js';

const UNEXPLORED = [9, 7, 5, 255];
const SHROUD = [14, 10, 8, 138];

export class FogLayer {
  constructor(n) {
    this.n = n;
    this.canvas = makeCanvas(n, n);
    this.ctx = this.canvas.getContext('2d');
    this.image = this.ctx.createImageData(n, n);
  }

  update(visible, explored) {
    const data = this.image.data;
    for (let i = 0; i < visible.length; i++) {
      const color = visible[i] ? null : explored[i] ? SHROUD : UNEXPLORED;
      const o = i * 4;
      if (color) {
        data[o] = color[0];
        data[o + 1] = color[1];
        data[o + 2] = color[2];
        data[o + 3] = color[3];
      } else {
        data[o + 3] = 0;
        data[o] = SHROUD[0];
        data[o + 1] = SHROUD[1];
        data[o + 2] = SHROUD[2];
      }
    }
    this.ctx.putImageData(this.image, 0, 0);
  }

  draw(ctx, view, scale, offX, offY) {
    const x0 = Math.max(0, Math.floor(view.x0 / TILE) - 1);
    const y0 = Math.max(0, Math.floor(view.y0 / TILE) - 1);
    const x1 = Math.min(this.n, Math.ceil(view.x1 / TILE) + 1);
    const y1 = Math.min(this.n, Math.ceil(view.y1 / TILE) + 1);
    if (x1 <= x0 || y1 <= y0) return;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(
      this.canvas, x0, y0, x1 - x0, y1 - y0,
      x0 * TILE * scale + offX, y0 * TILE * scale + offY, (x1 - x0) * TILE * scale, (y1 - y0) * TILE * scale,
    );
    ctx.imageSmoothingEnabled = false;
  }
}
