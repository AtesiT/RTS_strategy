// Builds a simulation plus bot controllers from a list of seats. Used by the
// live match and by the headless simulator.

import { assignStarts, defaultStarts } from '../../shared/teams.js';
import { MAP_KINDS } from '../../shared/constants.js';
import { Simulation } from '../sim/simulation.js';
import { Blackboard } from '../ai/blackboard.js';
import { BotController } from '../ai/bot.js';
import { DIFFICULTY } from '../ai/difficulty.js';

/**
 * @param {object} options
 * @param {{name:string, team:number, color:number, isBot:boolean}[]} options.seats
 */
export function createGame({ seed, seats, difficulty = 'normal', startCredits, superweaponTime, mapKind = 'desert' }) {
  if (!MAP_KINDS.includes(mapKind)) mapKind = 'desert';
  const explicit = seats.every((s) => Number.isInteger(s.start));
  const starts = explicit ? seats.map((s) => s.start) : assignStarts(seats.map((s) => s.team), seed);
  const params = DIFFICULTY[difficulty] || DIFFICULTY.normal;
  const sim = new Simulation({
    seed,
    mapKind,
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
  const attachBot = (playerIndex) => new BotController(sim, playerIndex, blackboardFor(sim.players[playerIndex].team), sim.players[playerIndex].difficulty || difficulty);
  sim.players.forEach((p, i) => {
    if (p.isBot) bots.push(attachBot(i));
  });
  return { sim, bots, attachBot, mapKind, starts };
}

export { defaultStarts };
