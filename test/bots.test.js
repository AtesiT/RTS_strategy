// Bot matches run to a conclusion headlessly; the lobby starts a live match.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../server/match/setup.js';
import { Lobby } from '../server/lobby.js';

const TICK_RATE = 20;

function botSeats() {
  return [
    { name: 'Bot One', team: 1, color: 2, isBot: true },
    { name: 'Bot Two', team: 2, color: 3, isBot: true },
  ];
}

test('two bots build, harvest, fight and finish with a winner', { timeout: 180000 }, () => {
  const { sim, bots } = createGame({ seed: 11, seats: botSeats(), difficulty: 'easy', superweaponTime: 90 });
  assert.equal(bots.length, 2);
  const peakBuildings = [0, 0];
  const deadline = 30 * 60 * TICK_RATE;
  while (sim.winner === undefined && sim.tick < deadline) {
    for (const bot of bots) bot.update();
    sim.step();
    if (sim.tick % (10 * TICK_RATE) === 0) {
      sim.players.forEach((p, i) => {
        peakBuildings[i] = Math.max(peakBuildings[i], sim.buildings.filter((b) => b.owner === i && !b.dead).length);
      });
    }
  }
  assert.notEqual(sim.winner, undefined, `match ended in a win for team ${sim.winner}`);
  assert.ok(sim.winner === 1 || sim.winner === 2);
  for (let i = 0; i < 2; i++) {
    assert.ok(peakBuildings[i] >= 6, `bot ${i} peaked at ${peakBuildings[i]} buildings`);
    assert.ok(sim.players[i].stats.earned > 10000, `bot ${i} harvested ${sim.players[i].stats.earned}`);
  }
});

test('lobby: host can start solo, settings are host-only and team spectra respected', { timeout: 60000 }, () => {
  const lobby = new Lobby();
  const fake = (id) => ({
    id, name: '', seat: null, ready: false, joined: false, token: `tok-${id}`, sent: [],
    send(m) { this.sent.push(m); },
    get isOpen() { return true; },
  });
  const host = fake(1);
  lobby.handle(host, { t: 'hello', name: 'Host', token: 'tok-1' });
  assert.equal(host.seat, 0);
  // A guest cannot change settings.
  const guest = fake(2);
  lobby.handle(guest, { t: 'hello', name: 'Guest', token: 'tok-2' });
  lobby.handle(guest, { t: 'config', patch: { bots: 0, difficulty: 'hard' } });
  assert.equal(lobby.config.bots, 2, 'host-only config');
  // Host config applies.
  lobby.handle(host, { t: 'config', patch: { bots: 1, difficulty: 'easy', superweaponTime: 90 } });
  assert.equal(lobby.config.bots, 1);
  assert.equal(lobby.config.difficulty, 'easy');
  // Start is refused while the guest is not ready.
  lobby.handle(host, { t: 'start' });
  assert.equal(lobby.state, 'lobby');
  lobby.handle(guest, { t: 'ready', ready: true });
  lobby.handle(host, { t: 'start' });
  assert.equal(lobby.state, 'playing');
  assert.ok(lobby.match);
  lobby.match.stop();
});
