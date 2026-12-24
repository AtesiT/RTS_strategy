// Neutral buildings: Derrick income and Repair Depot aura. (Capture and
// ruin-restore live in Simulation.capture; production at captured Ports /
// Spec Barracks uses the normal producer queues.)

import { DT } from '../../../shared/constants.js';

let accumulator = 0;

export function updateNeutrals(sim) {
  // Run the income/heal logic at 10 Hz.
  if (sim.tick % 2 !== 0) return;
  accumulator += DT * 2;
  for (const b of sim.buildings) {
    if (b.dead || !b.def.neutral || b.def.ruin || b.owner < 0) continue;
    if (b.def.income && b.owner !== sim.neutralIndex) {
      b._income = (b._income || 0) + b.def.income * DT * 2;
      if (b._income >= 1) {
        sim.addCredits(b.owner, Math.floor(b._income));
        b._income -= Math.floor(b._income);
      }
    }
    if (b.def.repairAura) {
      const r = b.def.repairAura;
      for (const u of sim.units) {
        if (u.dead || u.loaded || u.owner !== b.owner) continue;
        if (Math.hypot(u.x - b.x, u.y - b.y) > r + u.radius) continue;
        const rate = u.def.kind === 'infantry' ? 1.5 : 4;
        if (u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + rate * DT * 2);
      }
    }
  }
  accumulator = 0;
}
