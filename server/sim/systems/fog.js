// Fog of war per team. Each entity adds its visible tiles to its team's
// reference-counted grid and only recomputes when it changes tile. Recursive
// shadowcasting lets ridges and boulders block sight.

import { CONSTRUCTION_TIME, TERRAIN } from '../../../shared/constants.js';
import { sightBonus } from './generals.js';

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
    this.tempReveals = new Map(); // team -> [{x,y,r,until}]
    this.tempApplied = new Map(); // team -> Int32Array cells currently counted
    for (const t of teams) {
      this.tempReveals.set(t, []);
      this.tempApplied.set(t, null);
    }
  }

  /** Temporary circular reveal (radar scan). */
  addTempReveal(team, x, y, radius, untilTick) {
    if (!this.tempReveals.has(team)) {
      this.tempReveals.set(team, []);
      this.tempApplied.set(team, null);
    }
    this.tempReveals.get(team).push({ x: Math.floor(x), y: Math.floor(y), r: Math.round(radius), until: untilTick });
  }

  applyTempReveals(sim) {
    for (const [team, sources] of this.tempReveals) {
      const vis = this.visCount.get(team);
      const explored = this.explored.get(team);
      if (!vis) continue;
      const previous = this.tempApplied.get(team);
      if (previous) for (const i of previous) vis[i]--;
      const active = sources.filter((s) => s.until > sim.tick);
      this.tempReveals.set(team, active);
      const cells = [];
      for (const s of active) {
        for (let y = Math.max(0, s.y - s.r); y <= Math.min(this.n - 1, s.y + s.r); y++) {
          for (let x = Math.max(0, s.x - s.r); x <= Math.min(this.n - 1, s.x + s.r); x++) {
            if (Math.hypot(x - s.x, y - s.y) <= s.r) {
              const i = y * this.n + x;
              vis[i]++;
              explored[i] = 1;
              cells.push(i);
            }
          }
        }
      }
      this.tempApplied.set(team, cells.length ? Int32Array.from(cells) : null);
    }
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
  computeVisible(cx, cy, radius, ignoreBlockers = false) {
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
          const opaque = !ignoreBlockers && (!inside || grid.blocksSightIndex(y * n + x));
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
      const player = sim.players[e.owner];
      if (e.def.lowPowerSight && player?.power?.low) return e.def.lowPowerSight;
      return e.def.sight + (player ? sightBonus(player, e) : 0);
    }
    let sight = e.def.sight + sightBonus(sim.players[e.owner], e);
    // Elevation bonus: units on a hill see farther.
    const tx = Math.floor(e.x);
    const ty = Math.floor(e.y);
    if (this.grid.inBounds(tx, ty) && this.grid.terrain[ty * this.n + tx] === TERRAIN.HILL) sight += 3;
    if (e.domain === 'air') sight += 2;
    return Math.max(1, sight);
  }

  /** Lazily creates fog grids for a team (e.g. the neutral pseudo-team 0). */
  ensureTeam(team) {
    if (!this.visCount.has(team)) {
      this.visCount.set(team, new Uint16Array(this.n * this.n));
      this.explored.set(team, new Uint8Array(this.n * this.n));
      this.tempReveals.set(team, []);
      this.tempApplied.set(team, null);
    }
  }

  /** Recomputes an entity's contribution if it moved or its sight changed. */
  update(sim, e) {
    const radius = this.sightOf(sim, e);
    const cx = Math.floor(e.x);
    const cy = Math.floor(e.y);
    const key = (cy * this.n + cx) * 64 + radius;
    if (key === e.visKey && e.visTeam === e.team) return;
    this.remove(e);
    this.ensureTeam(e.team);
    const vis = this.visCount.get(e.team);
    const explored = this.explored.get(e.team);
    const cells = this.computeVisible(cx, cy, radius, e.domain === 'air');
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
    for (const u of sim.units) if (!u.dead && !u.loaded) this.update(sim, u);
    for (const b of sim.buildings) if (!b.dead) this.update(sim, b);
    this.applyTempReveals(sim);
  }
}
