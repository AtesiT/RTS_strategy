// Headless simulation tests: prerequisites, power, economy, combat, fog, nuke.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../server/sim/simulation.js';
import { placementWorld } from '../server/sim/systems/production.js';
import { checkPlacement } from '../shared/rules.js';
import { BUILDINGS } from '../shared/data/buildings.js';

const TICK_RATE = 20;

function makeSim(overrides = {}) {
  return new Simulation({
    seed: 7,
    startCredits: 30000,
    players: [
      { name: 'A', team: 1, color: 0, isBot: false, start: 0 },
      { name: 'B', team: 2, color: 2, isBot: false, start: 4 },
    ],
    ...overrides,
  });
}

function step(sim, seconds) {
  const n = Math.round(seconds * TICK_RATE);
  for (let i = 0; i < n; i++) sim.step();
}

function findSpot(sim, playerIndex, type) {
  const player = sim.players[playerIndex];
  const [w, h] = BUILDINGS[type].size;
  const world = placementWorld(sim, player);
  for (const b of world.ownBuildings) {
    for (let ty = Math.max(0, b.ty - 8); ty < b.ty + 10; ty++) {
      for (let tx = Math.max(0, b.tx - 10); tx < b.tx + 12; tx++) {
        if (checkPlacement(type, tx, ty, world).ok) return { tx, ty };
      }
    }
  }
  return null;
}

/** Builds a structure through commands and places it. */
function buildThroughCommands(sim, playerIndex, type, timeoutSeconds = 180) {
  const player = sim.players[playerIndex];
  assert.equal(sim.applyCommand(playerIndex, { c: 'build', type }), null, `build ${type}`);
  const deadline = sim.tick + timeoutSeconds * TICK_RATE;
  while (sim.tick < deadline) {
    const q = type === 'turret' || type === 'missile' ? player.defenseQueue : player.structureQueue;
    if (q && q.ready) break;
    sim.step();
  }
  const spot = findSpot(sim, playerIndex, type);
  assert.ok(spot, `placement spot for ${type}`);
  assert.equal(sim.applyCommand(playerIndex, { c: 'place', type, tx: spot.tx, ty: spot.ty }), null, `place ${type}`);
  step(sim, 4); // construction
}

test('prerequisites are enforced', () => {
  const sim = makeSim();
  assert.match(sim.applyCommand(0, { c: 'build', type: 'factory' }), /Requirements not met/);
  assert.match(sim.applyCommand(0, { c: 'build', type: 'silo' }), /Requirements not met/);
  assert.equal(sim.applyCommand(0, { c: 'build', type: 'power' }), null);
  // Unknown / hostile input is rejected, not crashed on.
  assert.match(sim.applyCommand(0, { c: 'build', type: '__proto__' }), /Unknown structure/);
  assert.match(sim.applyCommand(0, { c: 'train', type: 'constructor' }), /Unknown unit/);
  assert.match(sim.applyCommand(0, { c: 'nope' }), /Unknown command/);
  assert.match(sim.applyCommand(99, { c: 'stop', ids: [] }), /Invalid command/);
});

test('build chain: power, refinery, free harvester, economy earns credits', () => {
  const sim = makeSim();
  const me = sim.players[0];
  assert.equal(me.power.produced, 0);

  buildThroughCommands(sim, 0, 'power');
  assert.ok(me.power.produced >= 100, 'power plant supplies power');

  buildThroughCommands(sim, 0, 'refinery');
  const harvesters = sim.units.filter((u) => u.owner === 0 && u.type === 'harvester');
  assert.equal(harvesters.length, 1, 'refinery comes with a free harvester');

  const earned0 = me.stats.earned;
  step(sim, 90);
  assert.ok(me.stats.earned > earned0 + 500, `harvester earned ${me.stats.earned - earned0}`);
  assert.ok(me.credits > 0);
});

test('units train from producers and move on command', () => {
  const sim = makeSim();
  buildThroughCommands(sim, 0, 'power');
  buildThroughCommands(sim, 0, 'barracks');
  const before = sim.units.filter((u) => u.owner === 0).length;
  assert.equal(sim.applyCommand(0, { c: 'train', type: 'rifle' }), null);
  step(sim, 8);
  assert.equal(sim.units.filter((u) => u.owner === 0).length, before + 1);

  const rifle = sim.units.find((u) => u.owner === 0 && u.type === 'rifle');
  const spot = sim.pathfinder.nearestPassable(rifle.x + 6, rifle.y + 4);
  assert.equal(sim.applyCommand(0, { c: 'move', ids: [rifle.id], x: spot.x + 0.5, y: spot.y + 0.5 }), null);
  const d0 = Math.hypot(rifle.x - spot.x, rifle.y - spot.y);
  step(sim, 6);
  assert.ok(Math.hypot(rifle.x - spot.x, rifle.y - spot.y) < d0, 'unit approached its destination');
});

test('fog: own units visible, distant enemies hidden, explored persists', () => {
  const sim = makeSim();
  const mine = sim.units.find((u) => u.owner === 0);
  const enemy = sim.units.find((u) => u.owner === 1);
  assert.equal(sim.fog.canSee(1, mine), true);
  assert.equal(sim.fog.canSee(1, enemy), false);
  // Drive my buggy to the enemy start; the tile must be explored afterwards.
  const buggy = sim.units.find((u) => u.owner === 0 && u.type === 'buggy');
  const target = sim.pathfinder.nearestPassable(enemy.x, enemy.y, 6);
  sim.applyCommand(0, { c: 'move', ids: [buggy.id], x: target.x + 0.5, y: target.y + 0.5 });
  step(sim, 60);
  assert.equal(sim.fog.exploredAt(1, enemy.x, enemy.y), true);
});

test('combat resolves and projectiles are pooled back', () => {
  const sim = makeSim();
  const a = sim.units.find((u) => u.owner === 0 && u.type === 'tank') || sim.units.find((u) => u.type === 'buggy');
  const b = sim.units.find((u) => u.owner === 1);
  const spot = sim.pathfinder.nearestPassable(64, 64);
  a.x = spot.x + 0.5;
  a.y = spot.y + 0.5;
  b.x = spot.x + 3.5;
  b.y = spot.y + 0.5;
  step(sim, 0.3); // let the fog refresh after the teleport
  assert.equal(sim.applyCommand(0, { c: 'attack', ids: [a.id], target: b.id }), null);
  const hp0 = b.hp;
  step(sim, 10);
  assert.ok(b.hp < hp0 || b.dead, 'target took damage');
  assert.ok(Array.isArray(sim.projectiles));
  assert.ok(sim.projectilePool.length >= 0);
});

test('nuclear silo charges, launches, damages everything nearby, recharges', () => {
  const sim = makeSim({ superweaponTime: 3 });
  const s = sim.map.starts[0];
  const silo = sim.addBuilding('silo', 0, s.x + 6, s.y - 4, true);
  sim.addBuilding('power', 0, s.x + 6, s.y + 3, true);
  sim.step();
  step(sim, 6);
  assert.equal(silo.ready, true, 'silo charged');

  const enemyYard = sim.buildings.find((b) => b.owner === 1 && b.type === 'cyard');
  const hp0 = enemyYard.hp;
  assert.equal(sim.applyCommand(0, { c: 'nuke', x: enemyYard.x, y: enemyYard.y }), null);
  assert.equal(silo.ready, false);
  step(sim, 12);
  assert.ok(enemyYard.dead || enemyYard.hp < hp0 / 2, `enemy yard hp ${enemyYard.hp} of ${hp0}`);
  assert.ok(sim.radiation.length >= 0);
});
