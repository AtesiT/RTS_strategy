// Generals manager: spends skill points, runs research and fires active
// abilities for bot commanders. Uses the same commands a human would.

import { CMD } from '../../shared/protocol.js';
import { GENERALS, UPGRADES, skillById } from '../../shared/data/index.js';
import { abilityOf } from '../sim/systems/generals.js';

export class GeneralsAI {
  constructor(bot) {
    this.bot = bot;
    this.lastAbilityAt = 0;
  }

  update(view) {
    const { bot, bot: { sim } } = this;
    const player = view.player;

    // 1) Spend pending skill choices. Different bots favour different trees:
    //    pick by a per-bot offset so allied bots diversify.
    while (player.pendingSkillGroups?.length) {
      const group = player.pendingSkillGroups[0];
      const pick = group[(this.bot.player.index + player.level) % group.length];
      bot.command({ c: CMD.CHOOSE_SKILL, skill: pick });
    }

    // 2) Research: queue the cheapest applicable upgrade once a lab stands.
    if (view.has('lab') && !player.upgradeQueue && player.credits > 1800) {
      const owned = player.upgrades || new Set();
      const options = Object.entries(UPGRADES)
        .map(([id, u]) => ({ id, ...u }))
        .filter((u) => !owned.has(u.id) && (!u.general || u.general === player.general))
        .sort((a, b) => a.cost - b.cost);
      if (options.length) bot.command({ c: CMD.RESEARCH, upgrade: options[0].id });
    }

    // 3) Abilities, throttled to once per think cycle.
    if (sim.tick - this.lastAbilityAt < 20 * 20) return;
    const target = this.bot.blackboard.bestTarget(
      view.home?.x ?? sim.map.size / 2, view.home?.y ?? sim.map.size / 2,
    );
    for (const skillId of player.skills || []) {
      const ability = abilityOf(sim, player, skillId);
      if (!ability || (player.cooldowns[skillId] || 0) > sim.tick) continue;
      const skill = skillById(player.general, skillId);
      let used = false;
      switch (ability.kind) {
        case 'supply':
          used = player.credits < 1500;
          if (used) bot.command({ c: CMD.ABILITY, skill: skillId });
          break;
        case 'scan':
          if (target && this.bot.army.state === 'attack') {
            used = bot.command({ c: CMD.ABILITY, skill: skillId, x: target.x, y: target.y });
          }
          break;
        case 'barrage':
          if (target && this.bot.army.state === 'attack') {
            used = bot.command({ c: CMD.ABILITY, skill: skillId, x: target.x, y: target.y });
          }
          break;
        case 'paradrop':
          if (target) used = bot.command({ c: CMD.ABILITY, skill: skillId, x: target.x, y: target.y });
          break;
        case 'emp':
        case 'snipe':
          if (target && this.bot.army.state === 'attack') {
            used = bot.command({ c: CMD.ABILITY, skill: skillId, x: target.x, y: target.y });
          }
          break;
        case 'cloak':
          if (this.bot.army.state === 'attack') used = bot.command({ c: CMD.ABILITY, skill: skillId });
          break;
        case 'spawn_uav':
          used = bot.command({ c: CMD.ABILITY, skill: skillId, x: view.home?.x ?? 64, y: view.home?.y ?? 64 });
          break;
        case 'landing':
          if (target) used = bot.command({ c: CMD.ABILITY, skill: skillId, x: target.x, y: target.y });
          break;
        default:
          break;
      }
      if (used) {
        this.lastAbilityAt = sim.tick;
        break;
      }
      void skill;
    }
  }
}

export { GENERALS };
