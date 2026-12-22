// Lobby: seats for up to two humans, host-only settings, ready checks and the
// match lifecycle (lobby -> playing -> ended).

import { MAX_HUMANS, MAX_BOTS, DEFAULT_BOTS, CREDIT_OPTIONS, DEFAULT_CREDITS, SUPERWEAPON } from '../shared/constants.js';
import { C2S, S2C } from '../shared/protocol.js';
import { TEAM_PRESETS, presetTeams, buildSeats } from '../shared/teams.js';
import { DIFFICULTY } from './ai/difficulty.js';
import { Match } from './match/match.js';

const randomSeed = () => 1 + Math.floor(Math.random() * 1_000_000);
const cleanText = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);

export function defaultConfig() {
  return {
    bots: DEFAULT_BOTS,
    difficulty: 'normal',
    preset: 'hvb',
    teams: presetTeams('hvb'),
    startCredits: DEFAULT_CREDITS,
    superweaponTime: SUPERWEAPON.defaultCharge,
    seed: randomSeed(),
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
          taken.add(seat);
          break;
        }
      }
    }
    const seated = this.seated();
    if (!seated.some((m) => m.id === this.hostId)) this.hostId = seated[0]?.id ?? null;
  }

  join(client, msg) {
    client.name = cleanText(msg.name, 16) || `Commander ${client.id}`;
    client.token = cleanText(msg.token, 64) || client.token;
    client.joined = true;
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
      if (t.index >= 0 && t.index < c.teams[t.kind].length && t.team >= 1 && t.team <= 6) {
        c.teams = { humans: c.teams.humans.slice(), bots: c.teams.bots.slice() };
        c.teams[t.kind][t.index] = t.team;
        c.preset = 'custom';
      }
    }
    if (CREDIT_OPTIONS.includes(patch.startCredits)) c.startCredits = patch.startCredits;
    if (SUPERWEAPON.chargeOptions.includes(patch.superweaponTime)) c.superweaponTime = patch.superweaponTime;
    if (patch.reseed) c.seed = randomSeed();
    this.broadcast();
  }

  start(client, { skipReady = false } = {}) {
    if (client.id !== this.hostId || this.state === 'playing') return;
    const humans = this.seated();
    if (!humans.length) return;
    if (!skipReady && humans.some((m) => m.id !== this.hostId && !m.ready)) {
      client.send({ t: S2C.ERROR, text: 'Waiting for the other commander to be ready' });
      return;
    }
    const seats = buildSeats(this.config, humans);
    if (seats.length > 1 && new Set(seats.map((s) => s.team)).size < 2) {
      client.send({ t: S2C.ERROR, text: 'Put the commanders on at least two different teams' });
      return;
    }
    const connections = seats.map((s, i) => (s.isBot ? null : humans[i]));
    this.match?.stop();
    this.match = new Match({
      config: { ...this.config },
      seats,
      connections,
      seed: this.config.seed,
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

  toLobby(client) {
    if (this.state === 'playing' && client.id !== this.hostId) return;
    if (this.state === 'lobby') {
      client.send(this.stateFor(client));
      return;
    }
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
      players: this.seated().map((m) => ({ id: m.id, name: m.name, seat: m.seat, ready: m.ready, host: m.id === this.hostId })),
      waiting: [...this.members].filter((m) => m.seat === null).length,
      you: { id: client.id, seat: client.seat, host: client.id === this.hostId },
    };
  }

  broadcast() {
    for (const m of this.members) m.send(this.stateFor(m));
  }

  send(msg) {
    for (const m of this.members) m.send(msg);
  }
}
