// View transform between world art pixels and CSS pixels, with zoom around the
// cursor and screen shake.

const MAX_ZOOM = 3.5;

export class Camera {
  constructor(worldSize) {
    this.world = worldSize;
    this.x = worldSize / 2;
    this.y = worldSize / 2;
    this.zoom = 2;
    this.targetZoom = 2;
    this.anchor = null;
    this.viewW = 800;
    this.viewH = 600;
    this.shakeAmount = 0;
    this.shakeX = 0;
    this.shakeY = 0;
  }

  resize(w, h) {
    this.viewW = w;
    this.viewH = h;
    this.clamp();
  }

  get minZoom() {
    return Math.max(0.55, Math.min(this.viewW, this.viewH) / this.world);
  }

  clamp() {
    const margin = 24;
    const halfW = this.viewW / 2 / this.zoom;
    const halfH = this.viewH / 2 / this.zoom;
    this.x = halfW * 2 > this.world + margin * 2 ? this.world / 2 : Math.max(halfW - margin, Math.min(this.world - halfW + margin, this.x));
    this.y = halfH * 2 > this.world + margin * 2 ? this.world / 2 : Math.max(halfH - margin - 24, Math.min(this.world - halfH + margin, this.y));
  }

  /** Pans by screen pixels. */
  pan(dx, dy) {
    this.x += dx / this.zoom;
    this.y += dy / this.zoom;
    this.anchor = null;
    this.clamp();
  }

  centerOn(wx, wy) {
    this.x = wx;
    this.y = wy;
    this.anchor = null;
    this.clamp();
  }

  zoomAt(factor, sx, sy) {
    this.targetZoom = Math.max(this.minZoom, Math.min(MAX_ZOOM, this.targetZoom * factor));
    const [wx, wy] = this.toWorld(sx, sy);
    this.anchor = { sx, sy, wx, wy };
  }

  shake(amount) {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  update(dt) {
    if (Math.abs(this.zoom - this.targetZoom) > 0.001) {
      this.zoom += (this.targetZoom - this.zoom) * Math.min(1, dt * 14);
      if (Math.abs(this.zoom - this.targetZoom) < 0.004) this.zoom = this.targetZoom;
      if (this.anchor) {
        const { sx, sy, wx, wy } = this.anchor;
        this.x = wx - (sx - this.viewW / 2) / this.zoom;
        this.y = wy - (sy - this.viewH / 2) / this.zoom;
      }
      this.clamp();
    }
    if (this.shakeAmount > 0.3) {
      this.shakeX = (Math.random() * 2 - 1) * this.shakeAmount;
      this.shakeY = (Math.random() * 2 - 1) * this.shakeAmount;
      this.shakeAmount *= Math.exp(-dt * 2.6);
    } else {
      this.shakeAmount = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }

  toWorld(sx, sy) {
    return [this.x + (sx - this.viewW / 2) / this.zoom, this.y + (sy - this.viewH / 2) / this.zoom];
  }

  toScreen(wx, wy) {
    return [(wx - this.x) * this.zoom + this.viewW / 2, (wy - this.y) * this.zoom + this.viewH / 2];
  }

  /** World rectangle currently on screen, grown by `margin` art pixels. */
  view(margin = 0) {
    const hw = this.viewW / 2 / this.zoom + margin;
    const hh = this.viewH / 2 / this.zoom + margin;
    return { x0: this.x - hw, y0: this.y - hh, x1: this.x + hw, y1: this.y + hh };
  }
}
