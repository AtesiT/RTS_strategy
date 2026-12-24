// Army manager: scouting, base defence, harassment raids and coordinated attack
// waves (GATHER -> ATTACK -> RETREAT).

import { CMD } from '../../shared/protocol.js';

const FLANK_ANGLES = [0, 1.05, -1.05, 1.7, -1.7];

const valueOf = (units) => units.reduce((sum, u) => sum + u.def.cost * Math.max(0.3, u.hp / u.maxHp), 0);
const centroid = (units) => {
  let x = 0;
  let y = 0;
  for (const u of units) {
    x += u.x;
    y += u.y;
  }
  return { x: x / units.length, y: y / units.length };
};

export class Army {
  constructor(bot) {
    this.bot = bot;
    this.state = 'gather';
    this.wave = 0;
    this.members = new Set();
    this.defenders = new Set();
    this.raiders = new Set();
    this.waveValue = 0;
    this.target = null;
    this.retreatUntil = 0;
    this.scoutId = 0;
    this.scoutTarget = null;
    this.nextScout = 45;
    this.nextRaid = 160;
  }

  get sim() {
    return this.bot.sim;
  }

  move(units, x, y, attack = true, queued = false) {
    if (!units.length) return;
    this.bot.command({ c: attack ? CMD.AMOVE : CMD.MOVE, ids: units.map((u) => u.id), x, y, q: queued });
  }

  alive(set) {
    const out = [];
    for (const id of set) {
      const u = this.sim.entities.get(id);
      if (u && !u.dead && u.owner === this.bot.player.index) out.push(u);
      else set.delete(id);
    }
    return out;
  }

  freeUnits(view) {
    return view.combat.filter(
      (u) => !this.members.has(u.id) && !this.defenders.has(u.id) && !this.raiders.has(u.id) && u.id !== this.scoutId,
    );
  }

  staging(view) {
    const home = view.home;
    const front = this.bot.frontDirection(home);
    const p = this.sim.pathfinder.nearestPassable(home.x + front.x * 9, home.y + front.y * 9, 10);
    return p ? { x: p.x + 0.5, y: p.y + 0.5 } : home;
  }

  update(view) {
    if (!view.home) return;
    this.scout(view);
    const threatened = this.defend(view);
    if (!threatened) this.helpAllies(view);
    this.raid(view);
    if (this.state === 'gather') this.gather(view);
    else if (this.state === 'attack') this.attack(view);
    else this.retreat(view);
  }

  scout(view) {
    const sim = this.sim;
    let scout = this.scoutId && sim.entities.get(this.scoutId);
    if (!scout || scout.dead) {
      this.scoutId = 0;
      this.scoutTarget = null;
      if (sim.time < this.nextScout) return;
      const free = this.freeUnits(view);
      scout = free.find((u) => u.type === 'buggy') || (free.length > 4 ? free.find((u) => u.type === 'rifle') : null);
      if (!scout) return;
      this.scoutId = scout.id;
    }
    if (!this.scoutTarget) {
      this.scoutTarget = this.bot.blackboard.candidateStarts(scout.x, scout.y)[0];
      if (!this.scoutTarget) return;
      this.move([scout], this.scoutTarget.x, this.scoutTarget.y, false);
      return;
    }
    const d = Math.hypot(scout.x - this.scoutTarget.x, scout.y - this.scoutTarget.y);
    if (d < 9) {
      this.bot.blackboard.scouted.set(this.scoutTarget.i, sim.tick);
      this.scoutTarget = null;
      // After finding someone, head home; scout again later.
      if (this.bot.blackboard.intel.size > 0) {
        this.move([scout], view.home.x, view.home.y, false);
        this.scoutId = 0;
        this.nextScout = sim.time + 100;
      }
    } else if (scout.order.type === 'idle') {
      this.bot.blackboard.scouted.set(this.scoutTarget.i, sim.tick);
      this.scoutTarget = null;
    }
  }

  threats(view) {
    const sim = this.sim;
    const out = [];
    const assets = [...view.buildings, ...view.units('harvester')];
    for (const u of sim.units) {
      if (u.dead || u.team === this.bot.player.team || !sim.fog.canSee(this.bot.player.team, u)) continue;
      const near = assets.some((a) => Math.abs(a.x - u.x) < 13 && Math.abs(a.y - u.y) < 13 && Math.hypot(a.x - u.x, a.y - u.y) < (a.kind === 'unit' ? 8 : 12));
      if (near) out.push(u);
    }
    return out;
  }

  defend(view) {
    const threats = this.threats(view);
    const defenders = this.alive(this.defenders);
    if (!threats.length) {
      if (defenders.length) {
        const s = this.staging(view);
        this.move(defenders.filter((u) => u.order.type === 'idle' || u.order.type === 'amove'), s.x, s.y);
        this.defenders.clear();
      }
      return false;
    }
    const center = centroid(threats);
    const threatValue = threats.reduce((s, u) => s + (u.def.weapon ? u.def.cost : 200), 0);
    let force = valueOf(defenders);
    if (force < threatValue * 1.4) {
      let pool = this.freeUnits(view);
      // A big assault on home recalls the attack wave too.
      if (valueOf(pool) + force < threatValue * 0.8 && this.state === 'attack') {
        for (const id of this.members) this.defenders.add(id);
        this.members.clear();
        this.state = 'gather';
        pool = this.freeUnits(view);
      }
      pool.sort((a, b) => Math.hypot(a.x - center.x, a.y - center.y) - Math.hypot(b.x - center.x, b.y - center.y));
      for (const u of pool) {
        if (force >= threatValue * 1.4) break;
        this.defenders.add(u.id);
        force += u.def.cost;
      }
    }
    const responders = this.alive(this.defenders).filter((u) => u.order.type === 'idle' || (u.order.type !== 'attack' && (!u.targetId) && Math.hypot(u.order.x - center.x, u.order.y - center.y) > 5));
    this.move(responders, center.x, center.y);
    if (force < threatValue) {
      this.bot.blackboard.help = { x: center.x, y: center.y, value: threatValue - force, bot: this.bot.player.index, tick: this.sim.tick };
    }
    return true;
  }

  helpAllies(view) {
    const help = this.bot.blackboard.help;
    if (!help || help.bot === this.bot.player.index || help.answered) return;
    const pool = this.freeUnits(view);
    if (valueOf(pool) < 900) return;
    const send = pool.slice(0, Math.ceil(pool.length * 0.6));
    this.move(send, help.x, help.y);
    help.answered = true;
  }

  raid(view) {
    const sim = this.sim;
    const raiders = this.alive(this.raiders);
    for (const u of raiders) if (u.order.type === 'idle') this.raiders.delete(u.id);
    if (!this.bot.params.harass || sim.time < this.nextRaid || raiders.length) return;
    // Only one bot per team raids; the others build up.
    if (this.bot.blackboard.bots.indexOf(this.bot) !== 0 && this.bot.blackboard.bots.length > 1) return;
    const buggies = this.freeUnits(view).filter((u) => u.type === 'buggy').slice(0, 3);
    if (buggies.length < 2) return;
    const harvester = sim.units.find((u) => !u.dead && u.team !== this.bot.player.team && u.harvest && sim.fog.canSee(this.bot.player.team, u));
    const yard = [...this.bot.blackboard.intel.values()].find((b) => b.type === 'refinery' || b.type === 'cyard');
    const goal = harvester || yard;
    if (!goal) return;
    for (const u of buggies) this.raiders.add(u.id);
    this.move(buggies, goal.x, goal.y);
    this.nextRaid = sim.time + 110;
  }

  pickTarget(from) {
    const bb = this.bot.blackboard;
    const known = bb.bestTarget(from.x, from.y);
    if (known) return { x: known.x, y: known.y, owner: known.owner, known: true };
    const seat = bb.candidateStarts(from.x, from.y)[0];
    return seat ? { x: seat.x, y: seat.y, seat: seat.i, known: false } : null;
  }

  gather(view) {
    const sim = this.sim;
    const { params, player, blackboard } = this.bot;
    const free = this.freeUnits(view);
    const s = this.staging(view);
    const stragglers = free.filter((u) => u.order.type === 'idle' && Math.hypot(u.x - s.x, u.y - s.y) > 6);
    this.move(stragglers, s.x, s.y);

    const value = valueOf(free);
    const threshold = Math.min(14000, params.armyValue + this.wave * params.waveGrowth);
    const plan = blackboard.attack;
    if (sim.time >= params.firstAttack && (value >= threshold || free.length >= 40)) {
      const target = this.pickTarget(view.home);
      if (!target) return;
      blackboard.attack = { x: target.x, y: target.y, leader: player.index, tick: sim.tick, joined: 0 };
      this.launch(view, free, target);
    } else if (
      plan && plan.leader !== player.index && sim.tick - plan.tick < 20 * 45 &&
      value >= threshold * 0.45 && sim.time >= params.firstAttack * 0.7
    ) {
      this.launch(view, free, { x: plan.x, y: plan.y, known: true });
    }
  }

  launch(view, units, target) {
    const plan = this.bot.blackboard.attack;
    const index = plan ? plan.joined++ : 0;
    this.members = new Set(units.map((u) => u.id));
    this.waveValue = valueOf(units);
    this.state = 'attack';
    this.wave++;
    this.target = target;
    // Approach along a flank so allied waves converge from different sides.
    const dx = view.home.x - target.x;
    const dy = view.home.y - target.y;
    const len = Math.hypot(dx, dy) || 1;
    const a = FLANK_ANGLES[index % FLANK_ANGLES.length];
    const c = Math.cos(a);
    const s = Math.sin(a);
    const fx = target.x + ((dx / len) * c - (dy / len) * s) * 20;
    const fy = target.y + ((dx / len) * s + (dy / len) * c) * 20;
    const via = this.sim.pathfinder.nearestPassable(Math.max(2, Math.min(125, fx)), Math.max(2, Math.min(125, fy)), 10);
    if (via && len > 30) {
      this.move(units, via.x + 0.5, via.y + 0.5);
      this.move(units, target.x, target.y, true, true);
    } else {
      this.move(units, target.x, target.y);
    }
  }

  attack(view) {
    const sim = this.sim;
    const members = this.alive(this.members);
    if (!members.length || valueOf(members) < this.waveValue * 0.3) {
      this.state = 'retreat';
      this.retreatUntil = sim.time + 30;
      const s = this.staging(view);
      this.move(members, s.x, s.y, false);
      return;
    }
    const center = centroid(members);
    const t = this.target;
    const team = this.bot.player.team;
    const arrived = Math.hypot(center.x - t.x, center.y - t.y) < 8;
    const stillThere = t.known
      ? [...this.bot.blackboard.intel.values()].some((b) => Math.hypot(b.x - t.x, b.y - t.y) < 4)
      : !(arrived && sim.fog.visibleAt(team, t.x, t.y));
    if (!stillThere) {
      if (!t.known && t.seat !== undefined) this.bot.blackboard.scouted.set(t.seat, sim.tick);
      const next = this.pickTarget(center);
      if (next) {
        this.target = next;
        if (this.bot.blackboard.attack?.leader === this.bot.player.index) {
          this.bot.blackboard.attack = { ...this.bot.blackboard.attack, x: next.x, y: next.y };
        }
        this.move(members, next.x, next.y);
      }
      return;
    }
    const idle = members.filter((u) => u.order.type === 'idle');
    if (idle.length) {
      const near = this.bot.blackboard.bestTarget(center.x, center.y);
      if (near && Math.hypot(near.x - t.x, near.y - t.y) < 14) this.move(idle, near.x, near.y);
      else this.move(idle, t.x, t.y);
    }
  }

  retreat(view) {
    const members = this.alive(this.members);
    const s = this.staging(view);
    const home = members.filter((u) => Math.hypot(u.x - s.x, u.y - s.y) < 10).length;
    if (!members.length || home >= members.length * 0.6 || this.sim.time > this.retreatUntil) {
      this.members.clear();
      this.state = 'gather';
    }
  }
}
