// Superweapon manager: aim at the most valuable known cluster, never at friends.

import { SUPERWEAPON } from '../../shared/constants.js';
import { CMD } from '../../shared/protocol.js';

export class SuperweaponAI {
  constructor(bot) {
    this.bot = bot;
    this.readySince = 0;
  }

  score(x, y) {
    const { sim, player, blackboard } = this.bot;
    const r = SUPERWEAPON.radius;
    let score = 0;
    for (const info of blackboard.intel.values()) {
      const d = Math.hypot(info.x - x, info.y - y);
      if (d < r) score += info.cost * (info.type === 'silo' || info.type === 'cyard' ? 1.6 : 1) * (1 - d / (r * 2));
    }
    for (const u of sim.units) {
      if (u.dead) continue;
      const d = Math.hypot(u.x - x, u.y - y);
      if (d > r + 1) continue;
      if (u.team === player.team) score -= u.def.cost * 2;
      else if (sim.fog.canSee(player.team, u)) score += u.def.cost * 0.6;
    }
    for (const b of sim.buildings) {
      if (!b.dead && b.team === player.team && Math.hypot(b.x - x, b.y - y) < r + 1) score -= b.def.cost * 3;
    }
    return score;
  }

  update(view) {
    const { sim } = this.bot;
    const silo = view.all('silo').find((b) => b.ready);
    if (!silo) {
      this.readySince = 0;
      return;
    }
    if (!this.readySince) this.readySince = sim.time;
    if (sim.time - this.readySince < this.bot.params.superweaponDelay) return;

    let best = null;
    let bestScore = 1400;
    for (const info of this.bot.blackboard.intel.values()) {
      for (const [ox, oy] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) {
        const s = this.score(info.x + ox, info.y + oy);
        if (s > bestScore) {
          bestScore = s;
          best = { x: info.x + ox, y: info.y + oy };
        }
      }
    }
    if (best) this.bot.command({ c: CMD.NUKE, x: best.x, y: best.y });
  }
}
