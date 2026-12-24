// Headless bot-vs-bot match, run as fast as possible. Useful for balancing and
// smoke testing:  node scripts/simulate.js [--teams=1,2] [--minutes=30] [--seed=7]

import { createGame } from '../server/match/setup.js';
import { TICK_RATE } from '../shared/constants.js';
import { botColor } from '../shared/constants.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const teams = (args.teams || '1,2').split(',').map(Number);
const minutes = Number(args.minutes || 30);
const seed = Number(args.seed || 7);
const difficulty = args.difficulty || 'normal';
const verbose = 'verbose' in args;

const seats = teams.map((team, i) => ({ name: `Bot ${i + 1}`, team, color: botColor(i), isBot: true }));
const { sim, bots } = createGame({ seed, seats, difficulty, superweaponTime: 180, mapKind: args.map || 'desert' });

const events = {};
let maxTick = 0;
const started = performance.now();
const limit = minutes * 60 * TICK_RATE;
while (sim.tick < limit && sim.winner === undefined) {
  const t0 = performance.now();
  for (const bot of bots) bot.update();
  sim.step();
  maxTick = Math.max(maxTick, performance.now() - t0);
  for (const e of sim.events) {
    events[e.type] = (events[e.type] || 0) + 1;
    if (verbose && (e.type === 'nlaunch' || e.type === 'elim')) console.log(fmt(sim.time), e.type, e.data.slice(0, 3));
  }
  sim.events.length = 0;
  sim.oreDirty.clear();
  if (verbose && sim.tick % (TICK_RATE * 60) === 0) report();
}

function fmt(t) {
  return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
}

function report() {
  console.log(`--- ${fmt(sim.time)} units=${sim.units.length} buildings=${sim.buildings.length}`);
  for (const p of sim.players) {
    const own = sim.buildings.filter((b) => b.owner === p.index);
    const counts = {};
    for (const b of own) counts[b.type] = (counts[b.type] || 0) + 1;
    const army = sim.units.filter((u) => u.owner === p.index);
    const unitCounts = {};
    for (const u of army) unitCounts[u.type] = (unitCounts[u.type] || 0) + 1;
    const bot = bots.find((b) => b.player === p);
    console.log(
      `${p.name} t${p.team} $${Math.round(p.credits)} earned=${Math.round(p.stats.earned)} kills=${p.stats.kills}/${p.stats.buildingsDestroyed} ` +
        `pw=${p.power.produced}/${p.power.consumed} [${Object.entries(counts).map(([k, v]) => `${k}:${v}`).join(' ')}] ` +
        `{${Object.entries(unitCounts).map(([k, v]) => `${k}:${v}`).join(' ')}} ${bot?.army.state} w${bot?.army.wave}`,
    );
  }
}

report();
const wall = (performance.now() - started) / 1000;
console.log('events', events);
console.log(
  `result: ${sim.winner === undefined ? 'no winner yet' : `team ${sim.winner} wins`} at ${fmt(sim.time)} ` +
    `(${wall.toFixed(1)}s wall, avg ${((wall * 1000) / sim.tick).toFixed(2)}ms/tick, max ${maxTick.toFixed(1)}ms)`,
);
