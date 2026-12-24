// Economy manager: harvester count, repairs, and expansion with an MCV when the
// ore near home runs low.

import { CMD } from '../../shared/protocol.js';
import { BUILDINGS } from '../../shared/data/index.js';
import { bestField, oreAround } from './planner.js';
import { checkPlacement } from '../../shared/rules.js';

export class Economy {
  constructor(bot) {
    this.bot = bot;
    this.expansion = null; // {x, y} field an MCV is heading to
  }

  update(view) {
    this.harvesters(view);
    this.repairs(view);
    this.expand(view);
  }

  harvesters(view) {
    const { bot } = this;
    const refineries = view.all('refinery');
    if (!refineries.length) return;
    const target = Math.min(bot.params.maxHarvesters, refineries.length * 2);
    const have = view.units('harvester').length + view.queued('harvester');
    if (have < target && (view.player.credits > 600 || have === 0)) bot.command({ c: CMD.TRAIN, type: 'harvester' });
    // Restart harvesters that ended up idle.
    for (const h of view.units('harvester')) {
      if (h.order.type === 'idle') {
        const r = refineries[0];
        bot.command({ c: CMD.HARVEST, ids: [h.id], x: r.x, y: r.y + 3 });
      }
    }
  }

  repairs(view) {
    const player = view.player;
    for (const b of view.buildings) {
      if (b.built && !b.repairing && b.hp < b.maxHp * 0.65 && player.credits > 700) this.bot.command({ c: CMD.REPAIR, id: b.id });
    }
  }

  expand(view) {
    const { bot } = this;
    const { sim } = bot;
    const mcvs = view.units('mcv');
    // An MCV without a yard: deploy it right away.
    if (mcvs.length && !view.has('cyard')) {
      this.deploy(view, mcvs[0]);
      return;
    }
    if (mcvs.length) {
      const mcv = mcvs[0];
      if (!this.expansion) this.expansion = this.pickSite(view);
      if (!this.expansion) {
        this.deploy(view, mcv);
        return;
      }
      const d = Math.hypot(mcv.x - this.expansion.x, mcv.y - this.expansion.y);
      if (d < 4 || (mcv.order.type === 'idle' && d < 10)) this.deploy(view, mcv);
      else if (mcv.order.type === 'idle') bot.command({ c: CMD.MOVE, ids: [mcv.id], x: this.expansion.x, y: this.expansion.y });
      return;
    }
    const yards = view.all('cyard');
    if (!yards.length || !view.has('factory') || !view.has('tech') || view.queued('mcv')) return;
    if (yards.length >= 2 || sim.time < 420) return;
    const local = view.all('refinery').reduce((sum, r) => sum + oreAround(sim, r.x, r.y, 14), 0);
    if ((local < 20000 || view.player.credits > 7000) && view.player.credits > 1500 && this.pickSite(view)) {
      bot.command({ c: CMD.TRAIN, type: 'mcv' });
      this.expansion = null;
    }
  }

  pickSite(view) {
    const { sim } = this.bot;
    const home = view.all('cyard')[0] || view.buildings[0];
    if (!home) return null;
    const taken = [...view.all('cyard'), ...view.all('refinery'), ...this.bot.blackboard.intel.values()];
    const field = bestField(sim, home.x, home.y, { minOre: 12000, exclude: taken });
    if (!field) return null;
    // Stand a few tiles off the field, toward home.
    const dx = home.x - field.x;
    const dy = home.y - field.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: field.x + (dx / len) * 7, y: field.y + (dy / len) * 7 };
  }

  deploy(view, mcv) {
    const { bot } = this;
    const { sim } = bot;
    const [w, h] = BUILDINGS.cyard.size;
    const world = { isBuildable: (x, y) => sim.grid.buildable(x, y), isPassable: (x, y) => sim.grid.passable(x, y), unitBlocks: () => false, ownBuildings: [{ tx: Math.floor(mcv.x), ty: Math.floor(mcv.y), w: 1, h: 1 }] };
    if (checkPlacement('cyard', Math.floor(mcv.x) - (w >> 1), Math.floor(mcv.y) - (h >> 1), world).ok) {
      bot.command({ c: CMD.DEPLOY, id: mcv.id });
      this.expansion = null;
      return;
    }
    // Nudge to a nearby clear area.
    const angle = sim.rng() * Math.PI * 2;
    bot.command({ c: CMD.MOVE, ids: [mcv.id], x: mcv.x + Math.cos(angle) * 3, y: mcv.y + Math.sin(angle) * 3 });
  }
}
