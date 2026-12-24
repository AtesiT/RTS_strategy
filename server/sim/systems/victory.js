// A team is eliminated when it has no buildings left. The match ends when only
// one team remains (or, with a single team, when it loses everything).

import { EV } from '../../../shared/protocol.js';

export function updateVictory(sim) {
  if (sim.winner !== undefined) return;
  const standing = new Set();
  for (const b of sim.buildings) if (!b.dead) standing.add(b.team);

  for (const team of sim.teams) {
    if (!sim.eliminated.has(team) && !standing.has(team)) {
      sim.eliminated.add(team);
      for (const p of sim.players) if (p.team === team) p.defeated = true;
      for (const u of sim.units) if (u.team === team && !u.dead) sim.destroy(u, -1);
      sim.emit(EV.ELIMINATED, { global: true, data: [team] });
    }
  }

  const alive = sim.teams.filter((t) => !sim.eliminated.has(t));
  if (alive.length === 0) sim.winner = 0;
  else if (alive.length === 1 && sim.teams.length > 1) sim.winner = alive[0];
}

/** Removes a player's holdings (surrender). Their team may fight on. */
export function surrender(sim, player) {
  if (player.defeated) return 'Already defeated';
  for (const b of sim.buildings) if (b.owner === player.index && !b.dead) sim.destroy(b, -1);
  for (const u of sim.units) if (u.owner === player.index && !u.dead) sim.destroy(u, -1);
  player.structureQueue = null;
  player.defenseQueue = null;
  player.defeated = true;
  return null;
}
