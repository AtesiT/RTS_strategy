// Tile grid: terrain, ore, building occupancy and reserved exit cells.

import { isPassableTerrain, isWaterTerrain, blocksSight } from '../../shared/constants.js';

export class Grid {
  constructor(map) {
    this.n = map.size;
    this.terrain = map.tiles.slice();
    this.ore = Float32Array.from(map.ore);
    this.oreMax = Float32Array.from(map.ore);
    this.resKind = map.res ? Uint8Array.from(map.res) : new Uint8Array(this.n * this.n);
    this.kind = map.kind || 'desert';
    this.occupant = new Int32Array(this.n * this.n); // building id or 0
    this.reserved = new Uint8Array(this.n * this.n); // exit-cell reservation count
    this.version = 1; // bumped whenever passability changes (invalidates caches)
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.n && y < this.n;
  }

  index(x, y) {
    return y * this.n + x;
  }

  passable(x, y) {
    if (x < 0 || y < 0 || x >= this.n || y >= this.n) return false;
    const i = y * this.n + x;
    return isPassableTerrain(this.terrain[i]) && this.occupant[i] === 0;
  }

  /** Passability test for a continuous position (tile units). */
  passableAt(px, py) {
    return this.passable(Math.floor(px), Math.floor(py));
  }

  /** Passability for a movement domain: land, water, air or amphibious. */
  passableDomain(x, y, domain = 'land') {
    if (domain === 'air') return this.inBounds(x, y);
    if (x < 0 || y < 0 || x >= this.n || y >= this.n) return false;
    const i = y * this.n + x;
    if (this.occupant[i] !== 0) return false;
    const t = this.terrain[i];
    if (domain === 'water') return isWaterTerrain(t);
    if (domain === 'amphibious') return isPassableTerrain(t) || isWaterTerrain(t);
    return isPassableTerrain(t);
  }

  passableDomainAt(px, py, domain) {
    return this.passableDomain(Math.floor(px), Math.floor(py), domain);
  }

  /** True when any tile around the rectangle is water (port placement). */
  touchesWater(tx, ty, w, h) {
    for (let y = ty - 1; y < ty + h + 1; y++) {
      for (let x = tx - 1; x < tx + w + 1; x++) {
        if (this.inBounds(x, y) && isWaterTerrain(this.terrain[y * this.n + x])) return true;
      }
    }
    return false;
  }

  buildable(x, y) {
    if (!this.passable(x, y)) return false;
    const i = y * this.n + x;
    return this.ore[i] <= 0 && this.reserved[i] === 0;
  }

  blocksSightIndex(i) {
    return blocksSight(this.terrain[i]);
  }

  /** Marks a building's footprint (and dock reservation). */
  occupy(b) {
    for (let y = b.ty; y < b.ty + b.h; y++) {
      for (let x = b.tx; x < b.tx + b.w; x++) this.occupant[y * this.n + x] = b.id;
    }
    for (const [dx, dy] of b.def.dock || []) {
      if (this.inBounds(b.tx + dx, b.ty + dy)) this.reserved[(b.ty + dy) * this.n + b.tx + dx]++;
    }
    this.version++;
  }

  vacate(b) {
    for (let y = b.ty; y < b.ty + b.h; y++) {
      for (let x = b.tx; x < b.tx + b.w; x++) {
        const i = y * this.n + x;
        if (this.occupant[i] === b.id) this.occupant[i] = 0;
      }
    }
    for (const [dx, dy] of b.def.dock || []) {
      if (this.inBounds(b.tx + dx, b.ty + dy)) this.reserved[(b.ty + dy) * this.n + b.tx + dx]--;
    }
    this.version++;
  }
}
