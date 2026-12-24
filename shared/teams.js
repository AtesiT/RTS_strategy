// Team presets and start-position assignment (used by the server for the match
// and by the lobby for its map preview).

import { START_POSITIONS } from './mapgen.js';
import { createRng } from './rng.js';

export const TEAM_PRESETS = [
  { id: 'hvb', label: 'Humans vs Bots' },
  { id: 'ffa', label: 'Free-for-all (bots stay allied)' },
  { id: 'coop', label: 'Humans + wingman bot vs Bots' },
  { id: 'custom', label: 'Custom teams' },
];

export const BOT_NAMES = [
  'General Vex', 'Colonel Dune', 'Major Kestrel', 'Captain Sol',
  'Admiral Frost', 'General Blaze', 'Marshal Onyx', 'Commander Rune',
];

/** The 8 fixed start seats on every map (also used by the lobby preview). */
export function defaultStarts(n) {
  return Array.from({ length: n }, (_, i) => i);
}

/**
 * Seats of a match, humans first. `config` is the lobby configuration and
 * `humans` the seated players (by seat index).
 */
export function buildSeats(config, humans, takenSeats = null) {
  const seats = humans.map((h, i) => ({
    name: h.name,
    team: h.team ?? (config.teams?.humans || [])[i] ?? (i + 1),
    color: i,
    isBot: false,
    general: h.general || 'tank',
    start: h.start ?? i,
  }));
  const nBots = Math.min(config.bots || 0, 8 - humans.length);
  for (let i = 0; i < nBots; i++) {
    const used = new Set(seats.map((s) => s.start));
    let start = (config.botStarts || [])[i];
    if (!Number.isInteger(start) || used.has(start)) {
      start = 0;
      while (used.has(start)) start++;
    }
    seats.push({
      name: BOT_NAMES[i] || `Bot ${i + 1}`,
      team: (config.teams?.bots || [])[i] ?? (humans.length ? 2 : i + 1),
      color: (2 + i) % 8,
      isBot: true,
      general: (config.botGenerals || [])[i] || 'tank',
      difficulty: (config.botDifficulties || [])[i] || config.difficulty || 'normal',
      start,
    });
  }
  // With no bots, two humans "vs bots" would be pointless allies: make it a duel.
  if (config.bots === 0 && config.preset === 'hvb' && humans.length === 2) seats[1].team = 2;
  return seats;
}

/** Returns team numbers for the two human seats and four bot seats. */
export function presetTeams(preset) {
  if (preset === 'ffa') return { humans: [1, 2], bots: [3, 3, 3, 3, 4, 4, 5, 6] };
  if (preset === 'coop') return { humans: [1, 1], bots: [1, 2, 2, 2, 2, 2, 2, 2] };
  return { humans: [1, 1], bots: [2, 2, 2, 2, 2, 2, 2, 2] };
}

function mirrorAndRotate(index, flip, turns) {
  let i = flip ? [1, 0, 7, 6, 5, 4, 3, 2][index] : index;
  return (i + 2 * turns) % 8;
}

/**
 * Picks one of the 8 seats for every player: allies cluster together, enemies
 * are pushed apart. Brute force is fine (at most 8!/2! = 20160 layouts).
 */
export function assignStarts(playerTeams, seed = 1) {
  const n = playerTeams.length;
  const dist = (a, b) => Math.hypot(START_POSITIONS[a].x - START_POSITIONS[b].x, START_POSITIONS[a].y - START_POSITIONS[b].y);
  let best = null;
  let bestScore = -Infinity;
  const chosen = [];
  const used = new Array(8).fill(false);

  const score = () => {
    let minEnemy = Infinity;
    let enemy = 0;
    let enemyPairs = 0;
    let ally = 0;
    let allyPairs = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = dist(chosen[i], chosen[j]);
        if (playerTeams[i] === playerTeams[j]) {
          ally += d;
          allyPairs++;
        } else {
          enemy += d;
          enemyPairs++;
          if (d < minEnemy) minEnemy = d;
        }
      }
    }
    const e = enemyPairs ? minEnemy * 3 + enemy / enemyPairs : 0;
    const a = allyPairs ? ally / allyPairs : 0;
    return e - a * 1.5;
  };

  const search = (k) => {
    if (k === n) {
      const s = score();
      if (s > bestScore + 1e-9) {
        bestScore = s;
        best = chosen.slice();
      }
      return;
    }
    for (let seat = 0; seat < 8; seat++) {
      if (used[seat] || (k === 0 && seat > 1)) continue; // symmetry: fix the first player
      used[seat] = true;
      chosen.push(seat);
      search(k + 1);
      chosen.pop();
      used[seat] = false;
    }
  };
  search(0);

  const rng = createRng(seed * 7919 + 13);
  const flip = rng() < 0.5;
  const turns = Math.floor(rng() * 4);
  return best.map((seat) => mirrorAndRotate(seat, flip, turns));
}
