// A bot player: observes its own forces, then runs its managers in priority
// order. All actions go through the same command interface humans use.

import { TICK_RATE } from '../../shared/constants.js';
import { UNITS } from '../../shared/data/index.js';
import { DIFFICULTY } from './difficulty.js';
import { Builder } from './builder.js';
import { Economy } from './economy.js';
import { Military } from './military.js';
import { Army } from './army.js';
import { SuperweaponAI } from './superweapon.js';
import { GeneralsAI } from './generals.js';

export class BotController {
  constructor(sim, playerIndex, blackboard, difficulty = 'normal') {
    this.sim = sim;
    this.player = sim.players[playerIndex];
    this.blackboard = blackboard;
    this.params = DIFFICULTY[difficulty] || DIFFICULTY.normal;
    this.interval = Math.max(1, Math.round(this.params.think * TICK_RATE));
    this.offset = (playerIndex * 3) % this.interval;
    this.builder = new Builder(this);
    this.economy = new Economy(this);
    this.military = new Military(this);
    this.army = new Army(this);
    this.superweapon = new SuperweaponAI(this);
    this.generals = new GeneralsAI(this);
    this.lastError = null;
    blackboard.register(this);
  }

  command(cmd) {
    const error = this.sim.applyCommand(this.player.index, cmd);
    if (error) this.lastError = { cmd, error, tick: this.sim.tick };
    return !error;
  }

  /** Unit vector from the base toward the known enemy (or the map centre). */
  frontDirection(from) {
    const known = this.blackboard.bestTarget(from.x, from.y);
    const c = this.sim.map.size / 2;
    const tx = known ? (known.x + c) / 2 : c;
    const ty = known ? (known.y + c) / 2 : c;
    const dx = tx - from.x;
    const dy = ty - from.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }

  observe() {
    const { sim, player } = this;
    const buildings = [];
    const byBuilding = {};
    for (const b of sim.buildings) {
      if (b.dead || b.owner !== player.index) continue;
      buildings.push(b);
      (byBuilding[b.type] ||= []).push(b);
    }
    const units = [];
    const byUnit = {};
    const combat = [];
    for (const u of sim.units) {
      if (u.dead || u.owner !== player.index) continue;
      units.push(u);
      (byUnit[u.type] ||= []).push(u);
      if (u.def.weapon) combat.push(u);
    }
    const queued = {};
    for (const b of buildings) for (const t of b.queue) queued[t] = (queued[t] || 0) + 1;
    const home = byBuilding.cyard?.[0] || buildings[0] || units[0] || null;
    return {
      player,
      buildings,
      combat,
      home: home && { x: home.x, y: home.y },
      all: (type) => byBuilding[type] || [],
      has: (type) => (byBuilding[type] || []).some((b) => b.built),
      units: (type) => byUnit[type] || [],
      queued: (type) => queued[type] || 0,
      value: () => combat.reduce((s, u) => s + UNITS[u.type].cost, 0),
    };
  }

  update() {
    if (this.player.defeated || (this.sim.tick + this.offset) % this.interval !== 0) return;
    this.blackboard.update();
    const view = this.observe();
    this.generals.update(view);
    this.army.update(view);
    this.builder.update(view);
    this.economy.update(view);
    this.military.update(view);
    this.superweapon.update(view);
  }
}
