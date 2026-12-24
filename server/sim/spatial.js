// Uniform-grid spatial hash for units. Rebuilt every tick; queries do not
// allocate.

export class SpatialHash {
  constructor(mapSize, cellSize = 2) {
    this.cell = cellSize;
    this.cols = Math.ceil(mapSize / cellSize);
    this.buckets = Array.from({ length: this.cols * this.cols }, () => []);
    this.used = [];
  }

  clear() {
    for (const i of this.used) this.buckets[i].length = 0;
    this.used.length = 0;
  }

  insert(e) {
    const cx = Math.min(this.cols - 1, Math.max(0, (e.x / this.cell) | 0));
    const cy = Math.min(this.cols - 1, Math.max(0, (e.y / this.cell) | 0));
    const i = cy * this.cols + cx;
    const b = this.buckets[i];
    if (b.length === 0) this.used.push(i);
    b.push(e);
  }

  /** Calls fn(entity) for every entity in cells overlapping the circle. */
  forEachNear(x, y, r, fn) {
    const c = this.cell;
    const x0 = Math.max(0, ((x - r) / c) | 0);
    const y0 = Math.max(0, ((y - r) / c) | 0);
    const x1 = Math.min(this.cols - 1, ((x + r) / c) | 0);
    const y1 = Math.min(this.cols - 1, ((y + r) / c) | 0);
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const b = this.buckets[cy * this.cols + cx];
        for (let i = 0; i < b.length; i++) fn(b[i]);
      }
    }
  }
}
