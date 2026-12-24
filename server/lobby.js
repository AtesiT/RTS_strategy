// Lobby: seats for up to 8 humans, host-only match settings (bots, teams,
// map, per-bot difficulty/general/spawn), ready checks and the match
// lifecycle (lobby -> playing -> ended -> rematch or back to lobby).

import { MAX_HUMANS, MAX_BOTS, CREDIT_OPTIONS, DEFAULT_CREDITS, SUPERWEAPON, MAP_KINDS } from '../shared/constants.js';
import { C2S, S2C } from '../shared/protocol.js';
import { TEAM_PRESETS, presetTeams, buildSeats } from '../shared/teams.js';
import { GENERALS, isGeneral } from '../shared/data/generals.js';
import { DIFFICULTY } from './ai/difficulty.js';
import { Match } from './match/match.js';

const randomSeed = () => 1 + Math.floor(Math.random() * 1_000_000);
const cleanText = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);
const clampTeam = (v) => Math.max(1, Math.min(6, Math.round(v)));

export function defaultConfig() {
  return {
    bots: 2,
    difficulty: 'normal',
    preset: 'hvb',
    teams: presetTeams('hvb'),
    startCredits: DEFAULT_CREDITS,
    superweaponTime: SUPERWEAPON.defaultCharge,
    seed: randomSeed(),
    mapKind: 'desert',
    botDifficulties: [],
    botGenerals: [],
    botStarts: [],
  };
}

export class Lobby {
  constructor() {
    this.members = new Set();
    this.hostId = null;
    this.config = defaultConfig();
    this.state = 'lobby';
    this.match = null;
  }

  seated() {
    return [...this.members].filter((m) => m.seat !== null).sort((a, b) => a.seat - b.seat);
  }

  assignSeats() {
    const taken = new Set(this.seated().map((m) => m.seat));
    for (const m of this.members) {
      if (m.seat !== null || !m.joined) continue;
      for (let seat = 0; seat < MAX_HUMANS; seat++) {
        if (!taken.has(seat)) {
          m.seat = seat;
          if (m.start === null || m.start === undefined) m.start = seat;
          taken.add(seat);
          break;
        }
      }
    }
    this.assignSpawns();
    const seated = this.seated();
    if (!seated.some((m) => m.id === this.hostId)) this.hostId = seated[0]?.id ?? null;
  }

  /** Every seated human gets a unique spawn seat (0..7); conflicts resolve to the lowest free seat. */
  assignSpawns() {
    const used = new Set();
    for (const m of this.seated()) {
      if (!Number.isInteger(m.start) || m.start < 0 || m.start > 7 || used.has(m.start)) {
        let s = 0;
        while (used.has(s)) s++;
        m.start = s;
      }
      used.add(m.start);
    }
  }

  join(client, msg) {
    client.name = cleanText(msg.name, 16) || `Commander ${client.id}`;
    client.token = cleanText(msg.token, 64) || client.token;
    client.joined = true;
    if (isGeneral(msg.general)) client.general = msg.general;
    this.members.add(client);
    if (this.state === 'playing' && this.match) {
      const seat = this.match.seatOfToken(client.token);
      if (seat >= 0) {
        client.seat = seat < MAX_HUMANS ? seat : null;
        this.assignSeats();
        this.broadcast();
        this.match.reattach(seat, client);
        return;
      }
    }
    if (this.state !== 'playing') this.assignSeats();
    this.broadcast();
  }

  leave(client) {
    if (!this.members.delete(client)) return;
    if (this.match) this.match.detach(client);
    client.seat = null;
    if (this.state !== 'playing') this.assignSeats();
    else if (this.hostId === client.id) this.hostId = this.seated()[0]?.id ?? null;
    this.broadcast();
  }

  handle(client, msg) {
    if (!client.joined && msg.t !== C2S.HELLO) return;
    switch (msg.t) {
      case C2S.HELLO:
        if (!client.joined) this.join(client, msg);
        break;
      case C2S.NAME:
        client.name = cleanText(msg.name, 16) || client.name;
        this.broadcast();
        break;
      case C2S.READY:
        client.ready = !!msg.ready;
        this.broadcast();
        break;
      case C2S.GENERAL:
        if (isGeneral(msg.general)) {
          client.general = msg.general;
          this.broadcast();
        }
        break;
      case C2S.SPAWN:
        if (Number.isInteger(msg.start) && msg.start >= 0 && msg.start <= 7) {
          client.start = msg.start;
          // Swap with the other owner so placements stay unique.
          for (const m of this.seated()) {
            if (m !== client && m.start === client.start) m.start = client.seat;
          }
          this.assignSpawns();
          this.assignSeats();
          this.broadcast();
        }
        break;
      case C2S.TEAM:
        if (Number.isInteger(msg.team)) {
          client.team = clampTeam(msg.team);
          this.broadcast();
        }
        break;
      case C2S.CONFIG:
        this.configure(client, msg.patch || {});
        break;
      case C2S.START:
        this.start(client);
        break;
      case C2S.CMD:
        if (this.match && client.seat !== null) {
          const seat = this.match.connections.indexOf(client);
          if (seat >= 0) this.match.command(seat, msg.c);
        }
        break;
      case C2S.CHAT: {
        const text = cleanText(msg.text, 140);
        if (text) this.send({ t: S2C.CHAT, from: client.name, seat: client.seat, text });
        break;
      }
      case C2S.PING:
        client.send({ t: S2C.PONG, ts: msg.ts });
        break;
      case C2S.AGAIN:
        if (this.state === 'ended' && client.id === this.hostId) {
          this.config.seed = randomSeed();
          this.state = 'lobby';
          this.start(client, { skipReady: true });
        }
        break;
      case C2S.TO_LOBBY:
        this.toLobby(client);
        break;
      default:
        break;
    }
  }

  configure(client, patch) {
    if (client.id !== this.hostId || this.state === 'playing') return;
    const c = this.config;
    if (Number.isInteger(patch.bots) && patch.bots >= 0 && patch.bots <= MAX_BOTS) c.bots = patch.bots;
    if (Object.hasOwn(DIFFICULTY, String(patch.difficulty))) c.difficulty = patch.difficulty;
    if (TEAM_PRESETS.some((p) => p.id === patch.preset)) {
      c.preset = patch.preset;
      if (patch.preset !== 'custom') c.teams = presetTeams(patch.preset);
    }
    const t = patch.team;
    if (t && (t.kind === 'humans' || t.kind === 'bots') && Number.isInteger(t.index) && Number.isInteger(t.team)) {
      if (t.index >= 0 && t.index < 8 && t.team >= 1 && t.team <= 6) {
        c.teams = { humans: c.teams.humans.slice(), bots: c.teams.bots.slice() };
        while (c.teams[t.kind].length <= t.index) c.teams[t.kind].push(t.kind === 'bots' ? 2 : t.index + 1);
        c.teams[t.kind][t.index] = t.team;
        c.preset = 'custom';
      }
    }
    const b = patch.bot;
    if (b && Number.isInteger(b.index) && b.index >= 0 && b.index < MAX_BOTS) {
      if (Object.hasOwn(DIFFICULTY, String(b.difficulty))) c.botDifficulties[b.index] = b.difficulty;
      if (isGeneral(b.general)) c.botGenerals[b.index] = b.general;
      if (Number.isInteger(b.start) && b.start >= 0 && b.start <= 7) {
        c.botStarts[b.index] = b.start;
        for (let i = 0; i < c.botStarts.length; i++) {
          if (i !== b.index && c.botStarts[i] === b.start) {
            const used = new Set([...this.seated().map((m) => m.start), b.start, ...c.botStarts.filter((_, j) => j !== i && j !== b.index)]);
            let s = 0;
            while (used.has(s)) s++;
            c.botStarts[i] = s;
          }
        }
      }
    }
    if (CREDIT_OPTIONS.includes(patch.startCredits)) c.startCredits = patch.startCredits;
    if (SUPERWEAPON.chargeOptions.includes(patch.superweaponTime)) c.superweaponTime = patch.superweaponTime;
    if (MAP_KINDS.includes(patch.mapKind)) c.mapKind = patch.mapKind;
    if (patch.reseed) c.seed = randomSeed();
    this.broadcast();
  }

  start(client, { skipReady = false } = {}) {
    if (client.id !== this.hostId || this.state === 'playing') return;
    const humans = this.seated();
    if (!humans.length) return;
    if (!skipReady && humans.some((m) => m.id !== this.hostId && !m.ready)) {
      client.send({ t: S2C.ERROR, text: 'Waiting for the other commanders to be ready' });
      return;
    }
    this.assignSeats();
    const config = { ...this.config, bots: Math.min(this.config.bots, 8 - humans.length) };
    const seats = buildSeats(config, humans);
    if (seats.length > 1 && new Set(seats.map((s) => s.team)).size < 2) {
      client.send({ t: S2C.ERROR, text: 'Put the commanders on at least two different teams' });
      return;
    }
    const taken = new Set();
    for (const s of seats) {
      if (taken.has(s.start)) {
        let n = 0;
        while (taken.has(n)) n++;
        s.start = n;
      }
      taken.add(s.start);
    }
    const connections = seats.map((s, i) => (s.isBot ? null : humans[i]));
    this.match?.stop();
    this.match = new Match({
      config,
      seats,
      connections,
      seed: config.seed,
      onEnd: (match, info) => this.matchEnded(match, info),
    });
    this.state = 'playing';
    this.broadcast();
    this.match.start();
  }

  matchEnded(match, info = {}) {
    if (match !== this.match) return;
    this.state = info.abandoned ? 'lobby' : 'ended';
    if (info.abandoned) this.match = null;
    for (const m of this.members) m.ready = false;
    this.assignSeats();
    this.broadcast();
  }

  /**
   * Reliable return to the lobby (bug fix): the host may end a running match;
   * once a match has ended any seated player may go back. Match.stop is
   * idempotent, so late timers can never corrupt the lobby state.
   */
  toLobby(client) {
    if (this.state === 'lobby') {
      this.assignSeats();
      client.send(this.stateFor(client));
      return;
    }
    if (this.state === 'playing' && client.id !== this.hostId) return;
    if (this.state === 'ended' && client.seat === null) return;
    this.match?.stop();
    this.match = null;
    this.state = 'lobby';
    this.config.seed = randomSeed();
    for (const m of this.members) m.ready = false;
    this.assignSeats();
    this.broadcast();
  }

  stateFor(client) {
    return {
      t: S2C.LOBBY,
      state: this.state,
      config: this.config,
      players: this.seated().map((m) => ({
        id: m.id, name: m.name, seat: m.seat, ready: m.ready, host: m.id === this.hostId,
        general: m.general || 'tank', start: m.start ?? m.seat, team: m.team ?? null,
      })),
      waiting: [...this.members].filter((m) => m.seat === null).length,
      generals: Object.keys(GENERALS),
      you: { id: client.id, seat: client.seat, host: client.id === this.hostId, general: client.general || 'tank' },
    };
  }

  broadcast() {
    for (const m of this.members) m.send(this.stateFor(m));
  }

  send(msg) {
    for (const m of this.members) m.send(msg);
  }
}
