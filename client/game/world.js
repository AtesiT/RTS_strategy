// Client-side mirror of the server state. Snapshots are queued and played back
// about two ticks behind the newest one, interpolating unit positions, so
// movement stays smooth despite network jitter. The client never simulates.

import { TILE, TICK_RATE, FLAG, TERRAIN, isPassableTerrain } from '../../shared/constants.js';
import { BUILDINGS, UNITS, typeFromCode } from '../../shared/data/index.js';
import { base64ToBytes, decodeRLE, decodeEntity } from '../../shared/protocol.js';

const INTERP_TICKS = 1.5;
const MAX_BACKLOG = 40; // older snapshots are applied silently

export class World {
  constructor(start) {
    const { map } = start;
    this.n = map.size;
    this.size = map.size * TILE;
    this.map = { size: map.size, seed: map.seed, kind: map.kind || 'desert', tiles: base64ToBytes(map.tiles), fields: map.fields, starts: map.starts };
    this.res = map.res ? base64ToBytes(map.res) : new Uint8Array(map.size * map.size);
    this.ore = base64ToBytes(map.ore); // levels 0..4
    this.you = start.you;
    this.players = start.players;
    this.team = start.players[start.you].team;
    this.config = start.config;
    this.matchId = start.match;
    this.units = new Map();
    this.buildings = new Map();
    this.ghosts = new Map(); // enemy buildings as last seen
    const cells = this.n * this.n;
    this.visible = new Uint8Array(cells);
    this.explored = new Uint8Array(cells);
    this.occupant = new Uint8Array(cells);
    this.reserved = new Uint8Array(cells);
    this.occupancyDirty = true;
    this.fogDirty = true;
    this.oreChanged = [];
    this.me = { c: 0, p: [0, 0], s: null, d: null, q: [], y: [], st: 0, x: 0 };
    this.global = { sw: [], st: [] };
    this.queue = [];
    this.tick = start.tick;
    this.renderTick = start.tick;
    this.alpha = 0;
    this.prepared = [];
    this.preparedFor = null;
    this.onEvent = () => {};
  }

  receive(msg) {
    if (msg.full) {
      this.queue.length = 0;
      this.applyFull(msg);
      return;
    }
    this.queue.push(msg);
    while (this.queue.length > MAX_BACKLOG * 4) this.apply(this.queue.shift(), true);
  }

  applyFull(msg) {
    this.units.clear();
    this.buildings.clear();
    this.ghosts.clear();
    this.visible = decodeRLE(msg.fv, this.n * this.n);
    this.explored = decodeRLE(msg.fx, this.n * this.n);
    for (let i = 0; i < this.visible.length; i++) if (this.visible[i]) this.explored[i] = 1;
    if (msg.ol) {
      for (let i = 0; i < msg.ol.length; i++) {
        if (this.ore[i] !== msg.ol[i]) this.oreChanged.push(i);
        this.ore[i] = msg.ol[i];
      }
    }
    this.fogDirty = true;
    this.renderTick = msg.k;
    this.preparedFor = null;
    this.apply(msg, true);
  }

  apply(msg, quiet = false) {
    this.tick = msg.k;
    if (msg.e) for (const rec of msg.e) this.upsert(rec);
    if (msg.r) for (let i = 0; i < msg.r.length; i += 2) this.remove(msg.r[i], msg.r[i + 1]);
    if (msg.f) {
      for (const i of msg.f) {
        this.visible[i] ^= 1;
        if (this.visible[i]) this.explored[i] = 1;
      }
      this.fogDirty = true;
    }
    if (msg.o) {
      for (let k = 0; k < msg.o.length; k += 2) {
        this.ore[msg.o[k]] = msg.o[k + 1];
        this.oreChanged.push(msg.o[k]);
      }
    }
    if (msg.me) this.me = msg.me;
    if (msg.g) this.global = msg.g;
    if (msg.f || msg.e) this.pruneGhosts();
    if (msg.ev) for (const ev of msg.ev) this.onEvent(ev, quiet);
  }

  upsert(rec) {
    const d = decodeEntity(rec);
    const type = typeFromCode(d.code);
    const owner = this.players[d.owner];
    if (d.code >= 100) {
      let b = this.buildings.get(d.id);
      if (!b) {
        const def = BUILDINGS[type];
        const [w, h] = def.size;
        b = {
          id: d.id, kind: 'building', type, def, tx: d.tx, ty: d.ty, w, h,
          x: (d.tx + w / 2) * TILE, y: (d.ty + h / 2) * TILE, maxHp: def.hp, fireTime: -10, emit: Math.random(),
        };
        this.buildings.set(d.id, b);
        this.ghosts.delete(d.id);
        this.occupancyDirty = true;
      }
      b.owner = d.owner;
      b.team = owner.team;
      b.hp = d.hp;
      b.progress = d.progress / 100;
      b.flags = d.flags;
      b.turret = d.turret;
      b.aux = d.aux;
      return;
    }
    let u = this.units.get(d.id);
    if (!u) {
      const def = UNITS[type];
      u = {
        id: d.id, kind: 'unit', type, def, x: d.x, y: d.y, rx: d.x, ry: d.y, maxHp: def.hp,
        fireTime: -10, animTime: Math.random() * 5, emit: Math.random() * 2,
      };
      this.units.set(d.id, u);
    }
    u.owner = d.owner;
    u.team = owner.team;
    u.x = d.x;
    u.y = d.y;
    u.nx = d.x;
    u.ny = d.y;
    u.hp = d.hp;
    u.facing = d.facing;
    u.turret = d.turret;
    u.flags = d.flags;
    u.cargo = d.aux;
    u.order = d.order;
  }

  remove(id, destroyed) {
    if (this.units.delete(id)) return;
    const b = this.buildings.get(id);
    if (!b) return;
    this.buildings.delete(id);
    if (!destroyed && b.team !== this.team) this.ghosts.set(id, { ...b, ghost: true });
    this.occupancyDirty = true;
  }

  /** A ghost disappears once we can see its spot again and it is not there. */
  pruneGhosts() {
    for (const [id, g] of this.ghosts) {
      for (let y = g.ty; y < g.ty + g.h; y++) {
        for (let x = g.tx; x < g.tx + g.w; x++) {
          if (this.visible[y * this.n + x]) {
            this.ghosts.delete(id);
            this.occupancyDirty = true;
            y = g.ty + g.h;
            break;
          }
        }
      }
    }
  }

  prepare(next) {
    for (const u of this.prepared) {
      u.nx = u.x;
      u.ny = u.y;
    }
    this.prepared.length = 0;
    this.preparedFor = next;
    if (!next?.e) return;
    for (const rec of next.e) {
      if (rec[1] >= 100) continue;
      const u = this.units.get(rec[0]);
      if (u) {
        u.nx = rec[3];
        u.ny = rec[4];
        this.prepared.push(u);
      }
    }
  }

  update(dt) {
    this.renderTick += dt * TICK_RATE;
    const newest = this.queue.length ? this.queue[this.queue.length - 1].k : this.tick;
    const target = newest - INTERP_TICKS;
    const error = target - this.renderTick;
    if (error > 10 || error < -12) this.renderTick = target;
    else this.renderTick += error * Math.min(1, dt * 2);
    while (this.queue.length > MAX_BACKLOG) this.apply(this.queue.shift(), true);
    while (this.queue.length && this.queue[0].k <= this.renderTick) this.apply(this.queue.shift());
    const next = this.queue[0] || null;
    if (next !== this.preparedFor) this.prepare(next);
    this.alpha = next ? Math.max(0, Math.min(1, (this.renderTick - this.tick) / (next.k - this.tick))) : 0;
    for (const u of this.units.values()) {
      u.rx = u.x + (u.nx - u.x) * this.alpha;
      u.ry = u.y + (u.ny - u.y) * this.alpha;
    }
  }

  // ---------------------------------------------------------------- queries

  get(id) {
    return this.units.get(id) || this.buildings.get(id) || this.ghosts.get(id) || null;
  }

  player(i) {
    return this.players[i];
  }

  get myPlayer() {
    return this.players[this.you];
  }

  isAlly(e) {
    return e.team === this.team;
  }

  tileVisible(wx, wy) {
    const tx = Math.floor(wx / TILE);
    const ty = Math.floor(wy / TILE);
    return tx >= 0 && ty >= 0 && tx < this.n && ty < this.n && this.visible[ty * this.n + tx] === 1;
  }

  /** Completed building types of the local player (for prerequisites). */
  ownedTypes() {
    const set = new Set();
    for (const b of this.buildings.values()) if (b.owner === this.you && !(b.flags & FLAG.CONSTRUCTING)) set.add(b.type);
    return set;
  }

  ownBuildings(type) {
    const out = [];
    for (const b of this.buildings.values()) if (b.owner === this.you && (!type || b.type === type)) out.push(b);
    return out;
  }

  updateOccupancy() {
    if (!this.occupancyDirty) return;
    this.occupancyDirty = false;
    this.occupant.fill(0);
    this.reserved.fill(0);
    for (const b of [...this.buildings.values(), ...this.ghosts.values()]) {
      for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) this.occupant[y * this.n + x] = 1;
      for (const [dx, dy] of b.def.dock || []) {
        const i = (b.ty + dy) * this.n + b.tx + dx;
        if (i >= 0 && i < this.reserved.length) this.reserved[i] = 1;
      }
    }
  }

  passable(x, y) {
    if (x < 0 || y < 0 || x >= this.n || y >= this.n) return false;
    const i = y * this.n + x;
    return isPassableTerrain(this.map.tiles[i]) && !this.occupant[i];
  }

  /** The same view of the world the server's placement check uses. */
  placementWorld() {
    this.updateOccupancy();
    const enemies = [...this.units.values()].filter((u) => u.team !== this.team);
    return {
      isPassable: (x, y) => this.passable(x, y),
      isBuildable: (x, y) => this.passable(x, y) && !this.ore[y * this.n + x] && !this.reserved[y * this.n + x],
      unitBlocks: (x, y) => enemies.some((u) => {
        const ux = u.rx / TILE;
        const uy = u.ry / TILE;
        return ux > x - 0.3 && ux < x + 1.3 && uy > y - 0.3 && uy < y + 1.3;
      }),
      ownBuildings: this.ownBuildings(),
      touchesWater: (tx, ty, w, h) => {
        for (let y = ty - 1; y < ty + h + 1; y++) {
          for (let x = tx - 1; x < tx + w + 1; x++) {
            if (x < 0 || y < 0 || x >= this.n || y >= this.n) continue;
            if (this.map.tiles[y * this.n + x] === TERRAIN.WATER) return true;
          }
        }
        return false;
      },
    };
  }
}
