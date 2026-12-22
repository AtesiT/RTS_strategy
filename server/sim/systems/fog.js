// Fog of war per team. Each entity adds its visible tiles to its team's
// reference-counted grid and only recomputes when it changes tile. Recursive
// shadowcasting lets ridges and boulders block sight.

import { CONSTRUCTION_TIME } from '../../../shared/constants.js';

// Octant transforms for shadowcasting.
const OCTANTS = [
  [1, 0, 0, 1], [0, 1, 1, 0], [0, -1, 1, 0], [-1, 0, 0, 1],
  [-1, 0, 0, -1], [0, -1, -1, 0], [0, 1, -1, 0], [1, 0, 0, -1],
];

export class Fog {
  constructor(grid, teams) {
    this.grid = grid;
    this.n = grid.n;
    this.visCount = new Map();
    this.explored = new Map();
    for (const t of teams) {
      this.visCount.set(t, new Uint16Array(this.n * this.n));
      this.explored.set(t, new Uint8Array(this.n * this.n));
    }
    this.stamp = new Uint32Array(this.n * this.n);
    this.generation = 0;
  }

  isVisible(team, index) {
    const v = this.visCount.get(team);
    return v ? v[index] > 0 : false;
  }

  visibleAt(team, x, y) {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 0 || ty < 0 || tx >= this.n || ty >= this.n) return false;
    return this.isVisible(team, ty * this.n + tx);
  }

  exploredAt(team, x, y) {
    const e = this.explored.get(team);
    return e ? e[Math.floor(y) * this.n + Math.floor(x)] > 0 : false;
  }

  /** Can `team` see this entity right now? */
  canSee(team, e) {
    if (e.team === team) return true;
    const vis = this.visCount.get(team);
    if (!vis) return false;
    if (e.kind === 'unit') return vis[Math.floor(e.y) * this.n + Math.floor(e.x)] > 0;
    for (let y = e.ty; y < e.ty + e.h; y++) {
      for (let x = e.tx; x < e.tx + e.w; x++) if (vis[y * this.n + x] > 0) return true;
    }
    return false;
  }

  /** Tiles seen from (cx, cy) with the given radius (shadowcasting). */
  computeVisible(cx, cy, radius) {
    const n = this.n;
    const grid = this.grid;
    const gen = ++this.generation;
    const stamp = this.stamp;
    const cells = [];
    const r2 = radius * radius + radius;
    const add = (x, y) => {
      const i = y * n + x;
      if (stamp[i] !== gen) {
        stamp[i] = gen;
        cells.push(i);
      }
    };
    add(cx, cy);
    const cast = (row, start, end, xx, xy, yx, yy) => {
      if (start < end) return;
      let newStart = 0;
      let blocked = false;
      for (let distance = row; distance <= radius && !blocked; distance++) {
        const dy = -distance;
        for (let dx = -distance; dx <= 0; dx++) {
          const x = cx + dx * xx + dy * xy;
          const y = cy + dx * yx + dy * yy;
          const leftSlope = (dx - 0.5) / (dy + 0.5);
          const rightSlope = (dx + 0.5) / (dy - 0.5);
          if (start < rightSlope) continue;
          if (end > leftSlope) break;
          const inside = x >= 0 && y >= 0 && x < n && y < n;
          if (inside && dx * dx + dy * dy <= r2) add(x, y);
          const opaque = !inside || grid.blocksSightIndex(y * n + x);
          if (blocked) {
            if (opaque) {
              newStart = rightSlope;
              continue;
            }
            blocked = false;
            start = newStart;
          } else if (opaque && distance < radius) {
            blocked = true;
            cast(distance + 1, start, leftSlope, xx, xy, yx, yy);
            newStart = rightSlope;
          }
        }
      }
    };
    for (const [xx, xy, yx, yy] of OCTANTS) cast(1, 1.0, 0.0, xx, xy, yx, yy);
    return Int32Array.from(cells);
  }

  sightOf(sim, e) {
    if (e.kind === 'building') {
      if (!e.built) return e.progress * CONSTRUCTION_TIME > 1 ? 4 : 3;
      if (e.def.lowPowerSight && sim.players[e.owner].power.low) return e.def.lowPowerSight;
    }
    return e.def.sight;
  }

  /** Recomputes an entity's contribution if it moved or its sight changed. */
  update(sim, e) {
    const radius = this.sightOf(sim, e);
    const cx = Math.floor(e.x);
    const cy = Math.floor(e.y);
    const key = (cy * this.n + cx) * 64 + radius;
    if (key === e.visKey && e.visTeam === e.team) return;
    this.remove(e);
    const vis = this.visCount.get(e.team);
    const explored = this.explored.get(e.team);
    const cells = this.computeVisible(cx, cy, radius);
    for (let i = 0; i < cells.length; i++) {
      vis[cells[i]]++;
      explored[cells[i]] = 1;
    }
    e.visKey = key;
    e.visCells = cells;
    e.visTeam = e.team;
  }

  remove(e) {
    if (!e.visCells) return;
    const vis = this.visCount.get(e.visTeam);
    const cells = e.visCells;
    for (let i = 0; i < cells.length; i++) vis[cells[i]]--;
    e.visCells = null;
    e.visKey = -1;
  }

  updateAll(sim) {
    for (const u of sim.units) if (!u.dead) this.update(sim, u);
    for (const b of sim.buildings) if (!b.dead) this.update(sim, b);
  }
}
