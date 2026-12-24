// Pathfinding on the tile grid:
//  * A* (binary heap, capped expansions) for individual units,
//  * Dijkstra flow fields (bucket queue, LRU cache) shared by groups,
//  * thick line-of-walk test so units go straight whenever they can.

const DIRS = [
  [1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10],
  [1, 1, 14], [-1, 1, 14], [1, -1, 14], [-1, -1, 14],
];

export class Pathfinder {
  constructor(grid) {
    this.grid = grid;
    const size = grid.n * grid.n;
    this.g = new Int32Array(size);
    this.parent = new Int32Array(size);
    this.seen = new Uint32Array(size);
    this.closed = new Uint32Array(size);
    this.generation = 0;
    this.heapKeys = new Int32Array(size * 4);
    this.heapVals = new Int32Array(size * 4);
    this.heapSize = 0;
    this.flowCache = new Map();
    this.expandedThisTick = 0;
  }

  resetBudget() {
    this.expandedThisTick = 0;
  }

  canStep(x, y, dx, dy, domain = 'land') {
    const g = this.grid;
    if (!g.passableDomain(x + dx, y + dy, domain)) return false;
    if (dx && dy) return g.passableDomain(x + dx, y, domain) && g.passableDomain(x, y + dy, domain);
    return true;
  }

  /** Closest passable tile to (x, y), searching outward in rings. */
  nearestPassable(x, y, maxRadius = 12, domain = 'land') {
    x = Math.max(0, Math.min(this.grid.n - 1, Math.floor(x)));
    y = Math.max(0, Math.min(this.grid.n - 1, Math.floor(y)));
    if (this.grid.passableDomain(x, y, domain)) return { x, y };
    for (let r = 1; r <= maxRadius; r++) {
      let best = null;
      let bestD = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (!this.grid.passableDomain(x + dx, y + dy, domain)) continue;
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = { x: x + dx, y: y + dy };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** True if a disc of `radius` can travel straight between two points. */
  lineClear(x0, y0, x1, y1, radius = 0.3, domain = 'land') {
    const g = this.grid;
    if (domain === 'air') return this.grid.inBounds(Math.floor(x1), Math.floor(y1));
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const steps = Math.ceil(len / 0.3);
    const r = Math.min(radius, 0.45);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = x0 + dx * t;
      const y = y0 + dy * t;
      if (
        !g.passableDomain(Math.floor(x - r), Math.floor(y - r), domain) ||
        !g.passableDomain(Math.floor(x + r), Math.floor(y - r), domain) ||
        !g.passableDomain(Math.floor(x - r), Math.floor(y + r), domain) ||
        !g.passableDomain(Math.floor(x + r), Math.floor(y + r), domain)
      ) {
        return false;
      }
    }
    return true;
  }

  // --- binary heap ---------------------------------------------------------
  push(key, val) {
    const keys = this.heapKeys;
    const vals = this.heapVals;
    let i = this.heapSize++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      keys[i] = keys[p];
      vals[i] = vals[p];
      i = p;
    }
    keys[i] = key;
    vals[i] = val;
  }

  pop() {
    const keys = this.heapKeys;
    const vals = this.heapVals;
    const top = vals[0];
    const key = keys[--this.heapSize];
    const val = vals[this.heapSize];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.heapSize) break;
      if (c + 1 < this.heapSize && keys[c + 1] < keys[c]) c++;
      if (keys[c] >= key) break;
      keys[i] = keys[c];
      vals[i] = vals[c];
      i = c;
    }
    keys[i] = key;
    vals[i] = val;
    return top;
  }

  /**
   * A* from a continuous start to a continuous goal. Returns smoothed
   * waypoints (continuous), ending as close to the goal as possible.
   */
  findPath(sx, sy, gx, gy, radius = 0.3, maxExpand = 6000, domain = 'land') {
    const n = this.grid.n;
    const start = this.nearestPassable(sx, sy, 4, domain);
    let goal = this.nearestPassable(gx, gy, 10, domain);
    if (!start || !goal) return null;
    const startIdx = start.y * n + start.x;
    const goalIdx = goal.y * n + goal.x;
    const gen = ++this.generation;
    const h = (x, y) => {
      const dx = Math.abs(x - goal.x);
      const dy = Math.abs(y - goal.y);
      return dx > dy ? 10 * dx + 4 * dy : 10 * dy + 4 * dx;
    };
    this.heapSize = 0;
    this.g[startIdx] = 0;
    this.seen[startIdx] = gen;
    this.parent[startIdx] = -1;
    this.push(h(start.x, start.y), startIdx);
    let best = startIdx;
    let bestH = h(start.x, start.y);
    let expanded = 0;
    while (this.heapSize > 0) {
      const idx = this.pop();
      if (this.closed[idx] === gen) continue;
      this.closed[idx] = gen;
      if (idx === goalIdx) {
        best = idx;
        break;
      }
      if (++expanded > maxExpand) break;
      const x = idx % n;
      const y = (idx / n) | 0;
      for (let d = 0; d < 8; d++) {
        const dx = DIRS[d][0];
        const dy = DIRS[d][1];
        if (!this.canStep(x, y, dx, dy, domain)) continue;
        const ni = (y + dy) * n + x + dx;
        if (this.closed[ni] === gen) continue;
        const cost = this.g[idx] + DIRS[d][2];
        if (this.seen[ni] !== gen || cost < this.g[ni]) {
          this.seen[ni] = gen;
          this.g[ni] = cost;
          this.parent[ni] = idx;
          const hv = h(x + dx, y + dy);
          if (hv < bestH) {
            bestH = hv;
            best = ni;
          }
          this.push(cost + hv, ni);
        }
      }
    }
    this.expandedThisTick += expanded;

    const tiles = [];
    for (let i = best; i !== -1; i = this.parent[i]) tiles.push(i);
    tiles.reverse();
    const points = tiles.map((i) => ({ x: (i % n) + 0.5, y: ((i / n) | 0) + 0.5 }));
    // Use the exact goal position when the goal tile is reachable.
    if (best === goalIdx && this.grid.passableDomainAt(gx, gy, domain)) points[points.length - 1] = { x: gx, y: gy };
    return this.smooth(sx, sy, points, radius, domain);
  }

  /** String pulling: skip waypoints that are directly reachable. */
  smooth(sx, sy, points, radius, domain = 'land') {
    if (points.length <= 1) return points;
    const out = [];
    let cx = sx;
    let cy = sy;
    let i = 0;
    while (i < points.length) {
      let far = i;
      const limit = Math.min(points.length - 1, i + 24);
      for (let j = limit; j > i; j--) {
        if (this.lineClear(cx, cy, points[j].x, points[j].y, radius, domain)) {
          far = j;
          break;
        }
      }
      out.push(points[far]);
      cx = points[far].x;
      cy = points[far].y;
      i = far + 1;
    }
    return out;
  }

  /** Cached flow field toward a goal tile: per tile, an index into DIRS. */
  flowField(gx, gy, domain = 'land') {
    const goal = this.nearestPassable(gx, gy, 10, domain);
    if (!goal) return null;
    const n = this.grid.n;
    const goalIdx = goal.y * n + goal.x;
    const key = `${domain}:${goalIdx}`;
    const cached = this.flowCache.get(key);
    if (cached && cached.version === this.grid.version) {
      this.flowCache.delete(key);
      this.flowCache.set(key, cached); // LRU refresh
      return cached;
    }

    const dist = new Int32Array(n * n).fill(0x7fffffff);
    const dir = new Uint8Array(n * n).fill(255);
    const buckets = Array.from({ length: 15 }, () => []);
    dist[goalIdx] = 0;
    buckets[0].push(goalIdx);
    let pending = 1;
    for (let d = 0; pending > 0; d++) {
      const bucket = buckets[d % 15];
      while (bucket.length) {
        const idx = bucket.pop();
        pending--;
        if (dist[idx] !== d) continue;
        const x = idx % n;
        const y = (idx / n) | 0;
        for (let k = 0; k < 8; k++) {
          const dx = DIRS[k][0];
          const dy = DIRS[k][1];
          if (!this.canStep(x, y, dx, dy, domain)) continue;
          const ni = idx + dy * n + dx;
          const nd = d + DIRS[k][2];
          if (nd < dist[ni]) {
            dist[ni] = nd;
            // The neighbour walks back toward us: opposite direction.
            dir[ni] = OPPOSITE[k];
            buckets[nd % 15].push(ni);
            pending++;
          }
        }
      }
    }
    const field = { dir, dist, goal, version: this.grid.version };
    this.flowCache.set(key, field);
    if (this.flowCache.size > 48) this.flowCache.delete(this.flowCache.keys().next().value);
    return field;
  }

  /** Next waypoint (tile centre) from (x, y) according to a flow field. */
  flowStep(field, x, y) {
    const n = this.grid.n;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 0 || ty < 0 || tx >= n || ty >= n) return null;
    const k = field.dir[ty * n + tx];
    if (k === 255) return null;
    return { x: tx + DIRS[k][0] + 0.5, y: ty + DIRS[k][1] + 0.5 };
  }
}

const OPPOSITE = DIRS.map(([dx, dy]) => DIRS.findIndex(([ox, oy]) => ox === -dx && oy === -dy));
