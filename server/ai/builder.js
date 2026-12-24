// Construction manager: rule-based build order, defences and placement.

import { BUILDINGS, GENERALS } from '../../shared/data/index.js';
import { CMD } from '../../shared/protocol.js';
import { findBuildSpot, bestField, oreAround } from './planner.js';

export class Builder {
  constructor(bot) {
    this.bot = bot;
    this.retryAt = 0;
  }

  nextStructure(view) {
    const { bot } = this;
    const { sim, params } = bot;
    const time = sim.time;
    const count = (t) => view.all(t).length;
    const power = view.player.power;
    const margin = power.produced - power.consumed;

    const want = (type) => {
      const need = -(BUILDINGS[type].power || 0);
      // Build power first if this building would push us into low power.
      return need > 0 && margin - need < 0 && count('power') < 10 ? 'power' : type;
    };

    if (margin < 0 || (count('power') === 0)) return 'power';
    if (!count('refinery')) return want('refinery');
    if (!count('barracks')) return want('barracks');
    if (!count('factory')) return want('factory');
    if (count('refinery') < 2 && (time > 150 || view.player.credits > 3000)) return want('refinery');
    if (!count('tech') && time > params.techAt) return want('tech');
    // The general's aura building (needs its prerequisites in place first).
    const aura = GENERALS[view.player.general]?.auraBuilding;
    if (aura && !count(aura)) {
      const def = BUILDINGS[aura];
      const ready = (def.requires || []).every((r) => view.has(r));
      if (ready && view.player.credits > 1200) return want(aura);
    }
    if (!count('silo') && count('tech') && time > params.superweaponAt) return want('silo');
    if (count('factory') < 2 && view.player.credits > 3500) return want('factory');
    // Expansion bases get their own refinery.
    for (const yard of view.all('cyard')) {
      if (oreAround(sim, yard.x, yard.y, 14) > 6000 && !view.all('refinery').some((r) => Math.hypot(r.x - yard.x, r.y - yard.y) < 16)) {
        return want('refinery');
      }
    }
    if (margin < 20 && count('power') < 10) return 'power';
    if (count('barracks') < 2 && view.player.credits > 7000) return want('barracks');
    return null;
  }

  nextDefense(view) {
    const { sim, params } = this.bot;
    const turrets = view.all('turret').length;
    const missiles = view.all('missile').length;
    if (!view.has('barracks')) return null;
    if (view.player.power.produced - view.player.power.consumed < 10) return null;
    if (turrets < Math.min(params.turrets, 1 + Math.floor(sim.time / 150)) && sim.time > 90) return 'turret';
    if (view.has('tech') && missiles < params.turrets && view.player.credits > 1500) return 'missile';
    if (view.player.credits > 8000 && turrets + missiles < params.turrets * 3) return view.has('tech') ? 'missile' : 'turret';
    return null;
  }

  /** Where the building should go: near ore, toward the front, or behind. */
  preference(view, type) {
    const { sim } = this.bot;
    const yard = view.all('cyard')[0];
    if (!yard) return null;
    const front = this.bot.frontDirection(yard);
    if (type === 'refinery') {
      const yards = view.all('cyard');
      const target = yards.find((y) => !view.all('refinery').some((r) => Math.hypot(r.x - y.x, r.y - y.y) < 16)) || yard;
      const field = bestField(sim, target.x, target.y, { minOre: 3000 });
      return field ? { x: (field.x + target.x) / 2, y: (field.y + target.y) / 2 } : target;
    }
    if (type === 'turret' || type === 'missile') {
      const spread = ((view.all('turret').length + view.all('missile').length) % 3) - 1;
      const c = Math.cos(spread * 0.7);
      const s = Math.sin(spread * 0.7);
      return { x: yard.x + (front.x * c - front.y * s) * 9, y: yard.y + (front.x * s + front.y * c) * 9 };
    }
    if (type === 'silo' || type === 'tech' || type === 'power') return { x: yard.x - front.x * 5, y: yard.y - front.y * 5 };
    return { x: yard.x + front.x * 3, y: yard.y + front.y * 3 };
  }

  update(view) {
    const { bot } = this;
    const { sim } = bot;
    const player = view.player;
    if (!view.has('cyard')) return;

    for (const [key, pick] of [['structureQueue', () => this.nextStructure(view)], ['defenseQueue', () => this.nextDefense(view)]]) {
      const q = player[key];
      if (q) {
        if (q.ready && sim.tick >= this.retryAt) {
          const spot = findBuildSpot(sim, player, q.type, this.preference(view, q.type), {
            gap: q.type === 'turret' || q.type === 'missile' ? 0 : 1,
          });
          if (spot) bot.command({ c: CMD.PLACE, type: q.type, tx: spot.tx, ty: spot.ty });
          else {
            bot.command({ c: CMD.CANCEL, type: q.type });
            this.retryAt = sim.tick + 20 * 20;
          }
        }
        continue;
      }
      if (sim.tick < this.retryAt) continue;
      const type = pick();
      if (!type) continue;
      // Don't start expensive luxuries while broke.
      if (type === 'silo' && player.credits < 1200) continue;
      bot.command({ c: CMD.BUILD, type });
    }
  }
}
