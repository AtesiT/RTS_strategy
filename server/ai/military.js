// Production manager: keeps barracks and factories busy with a composition that
// counters what the team has seen.

import { UNITS } from '../../shared/data/index.js';
import { CMD } from '../../shared/protocol.js';
import { missingRequirements } from '../../shared/rules.js';

const BASE_MIX = { rifle: 0.18, rocket: 0.2, buggy: 0.08, tank: 0.36, artillery: 0.09, heavy: 0.09 };

const GENERAL_MIX = {
  tank: { tank: 0.2, panther: 0.16, heavy: 0.08 },
  infantry: { rifle: 0.12, guardsman: 0.2, rocket: 0.08 },
  air: { heli: 0.22, jet: 0.18 },
  naval: { gunboat: 0.2, destroyer: 0.12 },
  specops: { sniper: 0.16, ghost: 0.16, commando: 0.1 },
};

export class Military {
  constructor(bot) {
    this.bot = bot;
  }

  composition(view) {
    const enemy = this.bot.blackboard.enemy;
    const mix = { ...BASE_MIX };
    const flavor = GENERAL_MIX[view?.player.general] || {};
    for (const [type, share] of Object.entries(flavor)) {
      // Air/naval flavours only kick in once their producer stands; the naval
      // general otherwise fights as a land army (viable on dry maps).
      const producer = UNITS[type].producer;
      if (producer === 'factory' || producer === 'barracks' || view.all(producer).length) {
        mix[type] = (mix[type] || 0) + share;
      }
    }
    const total = enemy.infantry + enemy.vehicle + 1;
    const infantryShare = enemy.infantry / total;
    const vehicleShare = enemy.vehicle / total;
    if (infantryShare > 0.45) {
      mix.buggy += 0.12;
      mix.artillery += 0.06;
      mix.rocket -= 0.1;
    }
    if (vehicleShare > 0.55) {
      mix.rocket += 0.1;
      mix.tank += 0.08;
      mix.heavy += 0.05;
      mix.buggy -= 0.04;
    }
    if (enemy.defense > 1200) mix.artillery += 0.1;
    return mix;
  }

  update(view) {
    const { bot } = this;
    const player = view.player;
    const mix = this.composition(view);
    const counts = {};
    let total = 0;
    for (const type of Object.keys(mix)) {
      counts[type] = (view.units(type).length + view.queued(type)) * UNITS[type].cost;
      total += counts[type];
    }
    const owned = bot.sim.ownedTypes(player.index);
    // Save up when an important structure is waiting for money.
    const saving = player.structureQueue && !player.structureQueue.ready && player.credits < 800;
    const reserve = view.all('refinery').length ? 0 : 2000;

    for (const producer of ['factory', 'barracks', 'airfield', 'port']) {
      const buildings = view.all(producer);
      if (!buildings.length) continue;
      const queued = buildings.reduce((n, b) => n + b.queue.length, 0);
      if (queued >= buildings.length) continue;
      if (saving && view.value() > bot.params.armyValue * 0.3) continue;
      const minCredits = (producer === 'factory' ? 700 : 250) + reserve;
      if (player.credits < minCredits) continue;

      let best = null;
      let bestDeficit = -Infinity;
      for (const [type, share] of Object.entries(mix)) {
        const def = UNITS[type];
        if (def.producer !== producer || missingRequirements(def, owned).length) continue;
        if (def.cost > player.credits + 600) continue;
        const deficit = share - counts[type] / (total + 1);
        if (deficit > bestDeficit) {
          bestDeficit = deficit;
          best = type;
        }
      }
      if (best) {
        bot.command({ c: CMD.TRAIN, type: best });
        counts[best] += UNITS[best].cost;
        total += UNITS[best].cost;
      }
    }
  }
}
