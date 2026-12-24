// Extension pass regression tests: per-building queues, harvester spawn
// origin, generals/XP/skills/abilities, gifting, transports, garrisons,
// neutral capture and ruin restore, EMP, stealth and naval production.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../server/sim/simulation.js';
import { CMD } from '../shared/protocol.js';
import { gainXp, isStealthed } from '../server/sim/systems/generals.js';

const base = (name, team, start, general = 'tank') => ({ name, team, color: team, start, isBot: false, general });
const mk = (kind, players) => new Simulation({ seed: 7, mapKind: kind, players });
const run = (sim, secs, until) => {
  const limit = sim.tick + secs * 60;
  while (sim.tick < limit && (!until || !until())) sim.step();
};

test('bug1/2: per-building queues; refinery-bought harvester spawns at the refinery', () => {
  const sim = mk('desert', [base('A', 1, 0), base('B', 2, 4)]);
  const p = sim.players[0];
  p.credits = 100000;
  const cy = sim.buildings.find((b) => b.type === 'cyard' && b.owner === 0);
  const refinery = sim.addBuilding('refinery', 0, cy.tx + 3, cy.ty + 3, false);
  run(sim, 30, () => refinery.built);
  assert.ok(refinery.built, 'refinery completed');
  assert.ok(
    sim.units.some((u) => u.type === 'harvester' && u.owner === 0 && Math.hypot(u.x - refinery.x, u.y - refinery.y) < 10),
    'free first harvester spawned at the completing refinery',
  );
  const factory = sim.addBuilding('factory', 0, refinery.tx + 6, refinery.ty, true);
  assert.equal(sim.applyCommand(0, { c: CMD.TRAIN, type: 'tank', at: factory.id }), null);
  assert.equal(sim.applyCommand(0, { c: CMD.TRAIN, type: 'harvester', at: refinery.id }), null);
  assert.equal(sim.applyCommand(0, { c: CMD.TRAIN, type: 'harvester', at: factory.id }), null);
  assert.deepEqual(refinery.queue, ['harvester']);
  assert.deepEqual(factory.queue, ['tank', 'harvester']);
  const before = new Set(sim.units.map((u) => u.id));
  let spawned = null;
  run(sim, 120, () => { spawned = sim.units.find((u) => !before.has(u.id) && u.type === 'harvester') || null; return spawned; });
  assert.ok(spawned, 'refinery harvester completed');
  assert.ok(
    Math.hypot(spawned.x - refinery.x, spawned.y - refinery.y) < Math.hypot(spawned.x - factory.x, spawned.y - factory.y),
    'harvester bought at the refinery spawned there, not at the factory',
  );
});

test('generals: XP levels, skill choice, ability payout and cooldown', () => {
  const sim = mk('desert', [base('A', 1, 0), base('B', 2, 4)]);
  const p = sim.players[0];
  gainXp(sim, p, 500);
  assert.ok(p.level >= 3);
  assert.equal(p.pendingSkillGroups.length, 2);
  assert.equal(sim.applyCommand(0, { c: CMD.CHOOSE_SKILL, skill: 'tank_supply' }), null);
  const credits = p.credits;
  assert.equal(sim.applyCommand(0, { c: CMD.ABILITY, skill: 'tank_supply', x: 32, y: 32 }), null);
  assert.ok(p.credits > credits, 'supply drop paid out');
  assert.ok(sim.applyCommand(0, { c: CMD.ABILITY, skill: 'tank_supply', x: 32, y: 32 }), 'cooldown blocks reuse');
  assert.equal(sim.applyCommand(0, { c: CMD.CHOOSE_SKILL, skill: 'tank_mortar' }), null);
  assert.ok(Math.abs((p.mods?.damage?.vehicles || 1) - 1.12) < 1e-6, 'damage modifier applied');
});

test('gifting: allies only, balances move', () => {
  const sim = mk('desert', [base('A', 1, 0), base('B', 1, 1), base('C', 2, 4)]);
  sim.players[0].credits = 3000;
  sim.players[1].credits = 100;
  assert.equal(sim.applyCommand(0, { c: CMD.GIFT, to: 1, amount: 500 }), null);
  assert.equal(sim.players[1].credits, 600);
  assert.equal(sim.players[0].credits, 2500);
  assert.ok(sim.applyCommand(0, { c: CMD.GIFT, to: 2, amount: 100 }), 'enemy gift rejected');
});

test('transport and garrison: board, unload attack-move, bunker fire', () => {
  const sim = mk('desert', [base('A', 1, 0), base('B', 2, 4)]);
  const cy = sim.buildings.find((b) => b.type === 'cyard' && b.owner === 0);
  const apc = sim.addUnit('apc', 0, cy.x + 3, cy.y + 4);
  const i1 = sim.addUnit('rifle', 0, cy.x + 2, cy.y + 4);
  const i2 = sim.addUnit('rocket', 0, cy.x + 4, cy.y + 4);
  assert.equal(sim.applyCommand(0, { c: CMD.LOAD, ids: [i1.id, i2.id], at: apc.id }), null);
  run(sim, 20, () => i1.loaded && i2.loaded);
  assert.ok(i1.loaded && i2.loaded && apc.passengers.length === 2, 'infantry boarded');
  assert.equal(sim.applyCommand(0, { c: CMD.UNLOAD, ids: [apc.id], x: apc.x + 6, y: apc.y + 6 }), null);
  assert.ok(!i1.loaded && apc.passengers.length === 0, 'unloaded');
  assert.equal(i1.order.type, 'amove', 'unload orders attack-move');

  const bunker = sim.addBuilding('bunker', 0, cy.tx + 8, cy.ty + 4, true);
  const gi = sim.addUnit('rocket', 0, bunker.x + 2, bunker.y + 2);
  assert.equal(sim.applyCommand(0, { c: CMD.GARRISON, ids: [gi.id], at: bunker.id }), null);
  run(sim, 20, () => gi.loaded);
  assert.ok(gi.loaded && bunker.garrison.includes(gi.id), 'infantry garrisoned');
  const enemy = sim.addUnit('tank', 1, bunker.x + 4, bunker.y);
  const hp0 = enemy.hp;
  run(sim, 25, () => enemy.hp < hp0);
  assert.ok(enemy.hp < hp0, 'garrisoned infantry fires from inside');
});

test('neutrals: capture pays income; destruction leaves a restorable ruin', () => {
  const sim = mk('desert', [base('A', 1, 0), base('B', 2, 4)]);
  const p = sim.players[0];
  const derrick = sim.buildings.find((b) => b.type === 'derrick');
  const eng = sim.addUnit('engineer', 0, derrick.x + 4, derrick.y + 4);
  assert.equal(sim.applyCommand(0, { c: CMD.CAPTURE, ids: [eng.id], target: derrick.id }), null);
  run(sim, 60, () => derrick.owner === 0);
  assert.equal(derrick.owner, 0, 'derrick captured');
  const before = p.credits;
  run(sim, 10);
  assert.ok(p.credits > before, 'captured derrick pays income');

  sim.destroy(derrick, 1);
  const ruin = sim.buildings.find((b) => b.def.ruin && b.restoreType === 'derrick');
  assert.ok(ruin, 'ruin left behind');
  const eng2 = sim.addUnit('engineer', 0, ruin.x + 4, ruin.y + 4);
  assert.equal(sim.applyCommand(0, { c: CMD.CAPTURE, ids: [eng2.id], target: ruin.id }), null);
  run(sim, 60, () => ruin.type === 'derrick' && ruin.owner === 0);
  assert.equal(ruin.type, 'derrick', 'engineer restored the site');
  assert.equal(ruin.hp, ruin.maxHp, 'restored at full health');
});

test('emp freezes units; idle ghosts are stealthed', () => {
  const sim = mk('desert', [base('A', 1, 0, 'specops'), base('B', 2, 4)]);
  const enemy = sim.addUnit('tank', 1, 40, 40);
  sim.applyCommand(1, { c: CMD.MOVE, ids: [enemy.id], x: 60, y: 40 });
  run(sim, 1);
  const x0 = enemy.x;
  enemy.empUntil = sim.tick + 60 * 5;
  run(sim, 2);
  assert.ok(Math.abs(enemy.x - x0) < 0.2, 'EMPed unit cannot move');
  const ghost = sim.addUnit('ghost', 0, 50, 50);
  sim.step();
  assert.equal(isStealthed(sim, ghost), true);
});

test('naval: gunboat trains at a captured port and spawns in water', () => {
  const sim = mk('forest', [base('A', 1, 0, 'naval'), base('B', 2, 4)]);
  sim.players[0].credits = 100000;
  const port = sim.buildings.find((b) => b.type === 'port');
  assert.ok(port, 'forest map has neutral ports');
  port.owner = 0;
  port.team = 1;
  assert.equal(sim.applyCommand(0, { c: CMD.TRAIN, type: 'gunboat', at: port.id }), null);
  let ship = null;
  run(sim, 90, () => { ship = sim.units.find((u) => u.type === 'gunboat' && u.owner === 0) || null; return ship; });
  assert.ok(ship, 'gunboat spawned');
  assert.equal(ship.domain, 'water');
});
