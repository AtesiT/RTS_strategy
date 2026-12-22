// Builds a simulation plus bot controllers from a list of seats. Used by the
// live match and by the headless simulator.

import { assignStarts } from '../../shared/teams.js';
import { Simulation } from '../sim/simulation.js';
import { Blackboard } from '../ai/blackboard.js';
import { BotController } from '../ai/bot.js';
import { DIFFICULTY } from '../ai/difficulty.js';

/**
 * @param {object} options
 * @param {{name:string, team:number, color:number, isBot:boolean}[]} options.seats
 */
export function createGame({ seed, seats, difficulty = 'normal', startCredits, superweaponTime }) {
  const starts = assignStarts(seats.map((s) => s.team), seed);
  const params = DIFFICULTY[difficulty] || DIFFICULTY.normal;
  const sim = new Simulation({
    seed,
    startCredits,
    superweaponTime,
    players: seats.map((s, i) => ({
      ...s,
      start: starts[i],
      buildSpeed: s.isBot ? params.buildSpeed : 1,
      incomeBonus: s.isBot ? params.income : 1,
    })),
  });
  const blackboards = new Map();
  const blackboardFor = (team) => {
    if (!blackboards.has(team)) blackboards.set(team, new Blackboard(sim, team));
    return blackboards.get(team);
  };
  const bots = [];
  const attachBot = (playerIndex) => new BotController(sim, playerIndex, blackboardFor(sim.players[playerIndex].team), difficulty);
  sim.players.forEach((p, i) => {
    if (p.isBot) bots.push(attachBot(i));
  });
  return { sim, bots, attachBot };
}
