// A running match: fixed-timestep loop, bots, per-client snapshots, AI
// takeover for disconnected players, and the end-of-match summary.

import { TICK_RATE } from '../../shared/constants.js';
import { S2C, bytesToBase64 } from '../../shared/protocol.js';
import { oreLevel } from '../sim/systems/harvesting.js';
import { createGame } from './setup.js';
import { Snapshotter } from './snapshot.js';

const TICK_MS = 1000 / TICK_RATE;
const MAX_BUFFERED = 512 * 1024; // skip snapshots for clients that fall behind
const TAKEOVER_MS = 30_000;
const ABANDON_MS = 120_000;

let nextMatchId = 1;

export class Match {
  /**
   * @param {object} options
   * @param {object} options.config lobby configuration
   * @param {object[]} options.seats from buildSeats()
   * @param {(object|null)[]} options.connections client per seat (null = bot)
   */
  constructor({ config, seats, connections, seed, onEnd }) {
    this.id = nextMatchId++;
    this.config = config;
    this.onEnd = onEnd;
    this.seed = seed;
    const { sim, bots, attachBot } = createGame({
      seed,
      seats,
      difficulty: config.difficulty,
      startCredits: config.startCredits,
      superweaponTime: config.superweaponTime,
      mapKind: config.mapKind || 'desert',
    });
    this.sim = sim;
    this.bots = bots;
    this.attachBot = attachBot;
    this.connections = connections.slice();
    this.tokens = connections.map((c) => c?.token ?? null);
    this.snapshotters = new Map();
    this.takeovers = new Map(); // seat -> {timer, bot}
    this.timer = null;
    this.abandonTimer = null;
    this.ended = false;
    this.stopped = false;
    this.mapMessage = this.encodeMap();
  }

  encodeMap() {
    const { map } = this.sim;
    const levels = new Uint8Array(map.ore.length);
    for (let i = 0; i < levels.length; i++) levels[i] = oreLevel(map.ore[i]);
    return {
      seed: this.seed,
      size: map.size,
      tiles: bytesToBase64(map.tiles),
      ore: bytesToBase64(levels),
      fields: map.fields,
      starts: map.starts,
      kind: map.kind,
      res: bytesToBase64(map.res || new Uint8Array(map.ore.length)),
      neutrals: (map.neutrals || []).map((n) => ({ type: n.type, tx: n.tx, ty: n.ty })),
    };
  }

  startMessage(seat) {
    return {
      t: S2C.START,
      match: this.id,
      you: seat,
      tick: this.sim.tick,
      config: {
        difficulty: this.config.difficulty,
        superweaponTime: this.config.superweaponTime,
        mapKind: this.config.mapKind || 'desert',
      },
      map: this.mapMessage,
      players: this.sim.players.slice(0, this.sim.neutralIndex).map((p) => ({
        name: p.name,
        team: p.team,
        color: p.color,
        isBot: p.isBot,
        start: p.start,
        general: p.general,
        difficulty: p.difficulty,
      })),
    };
  }

  sendInitial(seat) {
    const client = this.connections[seat];
    if (!client) return;
    const snap = new Snapshotter(this.sim, seat);
    this.snapshotters.set(seat, snap);
    client.send(this.startMessage(seat));
    client.send(snap.buildFull());
  }

  start() {
    this.connections.forEach((c, seat) => c && this.sendInitial(seat));
    let last = performance.now();
    let acc = 0;
    this.timer = setInterval(() => {
      const now = performance.now();
      acc += now - last;
      last = now;
      let steps = 0;
      while (acc >= TICK_MS && steps < 5 && !this.ended) {
        this.tick();
        acc -= TICK_MS;
        steps++;
      }
      if (acc > TICK_MS * 5) acc = 0; // never spiral after a stall
    }, 10);
  }

  tick() {
    for (const bot of this.bots) bot.update();
    this.sim.step();
    for (const snap of this.snapshotters.values()) snap.collect();
    this.sim.events.length = 0;
    this.sim.oreDirty.clear();
    this.broadcastSnapshots();
    if (this.sim.winner !== undefined) this.finish();
  }

  broadcastSnapshots() {
    for (const [seat, snap] of this.snapshotters) {
      const client = this.connections[seat];
      if (!client || !client.isOpen || client.bufferedAmount > MAX_BUFFERED) continue;
      client.send(snap.build());
    }
  }

  command(seat, cmd) {
    if (this.ended) return;
    const error = this.sim.applyCommand(seat, cmd);
    const snap = this.snapshotters.get(seat);
    if (error && snap) snap.pendingEvents.push(['notice', 'error', error]);
  }

  summary() {
    return {
      t: S2C.END,
      winner: this.sim.winner,
      time: Math.round(this.sim.time),
      players: this.sim.players.slice(0, this.sim.neutralIndex).map((p) => ({
        name: p.name,
        team: p.team,
        color: p.color,
        isBot: p.isBot,
        defeated: p.defeated,
        stats: { ...p.stats, earned: Math.round(p.stats.earned), score: Math.round(p.stats.score) },
      })),
    };
  }

  finish() {
    if (this.ended) return;
    this.ended = true;
    this.broadcastSnapshots(); // full reveal for the closing moments
    const end = this.summary();
    for (const client of this.connections) client?.send(end);
    this.stop();
    this.onEnd?.(this);
  }

  seatOfToken(token) {
    return token ? this.tokens.findIndex((t, i) => t === token && !this.connections[i]) : -1;
  }

  /** A player dropped: after a grace period the AI takes over their seat. */
  detach(client) {
    const seat = this.connections.indexOf(client);
    if (seat < 0) return;
    this.connections[seat] = null;
    this.snapshotters.delete(seat);
    if (this.ended) return;
    const takeover = { bot: null, timer: null };
    takeover.timer = setTimeout(() => {
      if (this.ended || this.connections[seat] || this.sim.players[seat].defeated) return;
      takeover.bot = this.attachBot(seat);
      this.bots.push(takeover.bot);
    }, TAKEOVER_MS);
    this.takeovers.set(seat, takeover);
    if (this.connections.every((c) => !c)) {
      this.abandonTimer = setTimeout(() => {
        this.ended = true;
        this.stop();
        this.onEnd?.(this, { abandoned: true });
      }, ABANDON_MS);
    }
  }

  reattach(seat, client) {
    const takeover = this.takeovers.get(seat);
    if (takeover) {
      clearTimeout(takeover.timer);
      if (takeover.bot) {
        this.bots = this.bots.filter((b) => b !== takeover.bot);
        const bb = takeover.bot.blackboard;
        bb.bots = bb.bots.filter((b) => b !== takeover.bot);
      }
      this.takeovers.delete(seat);
    }
    clearTimeout(this.abandonTimer);
    this.connections[seat] = client;
    this.sendInitial(seat);
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    clearInterval(this.timer);
    clearTimeout(this.abandonTimer);
    for (const t of this.takeovers.values()) clearTimeout(t.timer);
    this.timer = null;
  }
}
