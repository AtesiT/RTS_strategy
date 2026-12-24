// Knowledge and plans shared by all bots on one team. Intel only comes from
// what the team can actually see (no cheating through the fog).

export class Blackboard {
  constructor(sim, team) {
    this.sim = sim;
    this.team = team;
    this.intel = new Map(); // building id -> {id, type, x, y, owner, cost}
    this.enemy = { infantry: 0, vehicle: 0, defense: 0 };
    this.attack = null; // {x, y, leader, tick, flanks}
    this.help = null; // {x, y, value, bot, tick}
    this.scouted = new Map(); // start index -> tick
    this.lastUpdate = -1;
    this.bots = [];
  }

  register(bot) {
    this.bots.push(bot);
  }

  update() {
    const sim = this.sim;
    if (sim.tick === this.lastUpdate || (this.lastUpdate >= 0 && sim.tick - this.lastUpdate < 10)) return;
    this.lastUpdate = sim.tick;

    for (const b of sim.buildings) {
      if (b.dead || b.team === this.team) continue;
      if (sim.fog.canSee(this.team, b)) {
        this.intel.set(b.id, { id: b.id, type: b.type, x: b.x, y: b.y, owner: b.owner, cost: b.def.cost });
      }
    }
    for (const [id, info] of this.intel) {
      if (!sim.entities.has(id) && sim.fog.visibleAt(this.team, info.x, info.y)) this.intel.delete(id);
      else if (sim.players[info.owner]?.defeated) this.intel.delete(id);
    }

    let infantry = 0;
    let vehicle = 0;
    for (const u of sim.units) {
      if (u.dead || u.team === this.team || !u.def.weapon || !sim.fog.canSee(this.team, u)) continue;
      if (u.def.kind === 'infantry') infantry += u.def.cost;
      else vehicle += u.def.cost;
    }
    let defense = 0;
    for (const info of this.intel.values()) if (info.type === 'turret' || info.type === 'missile') defense += info.cost;
    const blend = (old, now) => Math.max(now, old * 0.97);
    this.enemy.infantry = blend(this.enemy.infantry, infantry);
    this.enemy.vehicle = blend(this.enemy.vehicle, vehicle);
    this.enemy.defense = defense;

    if (this.attack && sim.tick - this.attack.tick > 20 * 90) this.attack = null;
    if (this.help && sim.tick - this.help.tick > 20 * 8) this.help = null;
  }

  /** Enemy start seats this team should check, nearest to (x, y) first. */
  candidateStarts(x, y) {
    const sim = this.sim;
    const friendly = new Set(sim.players.filter((p) => p.team === this.team).map((p) => p.start));
    return sim.map.starts
      .map((s, i) => ({ ...s, i }))
      .filter((s) => !friendly.has(s.i))
      .sort((a, b) => {
        const sa = this.scouted.get(a.i) ?? -1;
        const sb = this.scouted.get(b.i) ?? -1;
        if (sa !== sb) return sa - sb; // never-scouted first, then oldest
        return Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y);
      });
  }

  /** Most valuable known enemy building from the viewpoint of (x, y). */
  bestTarget(x, y) {
    const priority = { silo: 30, cyard: 22, refinery: 14, factory: 14, tech: 12, barracks: 8, power: 6, turret: 2, missile: 2 };
    let best = null;
    let bestScore = -Infinity;
    for (const info of this.intel.values()) {
      const score = priority[info.type] - Math.hypot(info.x - x, info.y - y) * 0.45;
      if (score > bestScore) {
        bestScore = score;
        best = info;
      }
    }
    return best;
  }
}
