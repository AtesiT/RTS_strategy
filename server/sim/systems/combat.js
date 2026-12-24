// Targeting, weapon fire, projectiles and damage.

import { DT, TICK_RATE, TILE, TERRAIN } from '../../../shared/constants.js';
import { categoryOf } from '../entities.js';
import { modOf, addOf, isStealthed, isEmped } from './generals.js';
import { WEAPONS, DAMAGE_TABLE } from '../../../shared/data/index.js';
import { EV } from '../../../shared/protocol.js';
import { distanceToEntity } from '../entities.js';
import { angleTo, rotateToward, angleDiff } from './angles.js';

export const armorOf = (e) => (e.kind === 'building' ? 'building' : e.def.armor);

/** Alive, hostile and visible to the shooter's team. */
export function canEngage(shooter, target, weapon) {
  if (target.loaded) return false;
  const td = target.def?.domain || target.domain || (target.kind === 'unit' ? (target.def.kind === 'air' ? 'air' : target.def.kind === 'naval' ? 'water' : 'land') : 'land');
  if (td === 'air') {
    if (weapon.aa || weapon.type === 'rocket') return true;
    if (weapon.type === 'bullet') return true;
    return !!(weapon.air && (shooter.def?.domain === 'air' || shooter.domain === 'air'));
  }
  return true;
}

/** Stealthed units are only targetable when a friendly detector is close. */
export function detectedBy(sim, team, u) {
  let found = false;
  sim.spatial.forEachNear(u.x, u.y, 3.5, (o) => {
    if (o.team === team && !o.dead) found = true;
  });
  return found;
}

export function validTarget(sim, shooter, id) {
  if (!id) return null;
  const t = sim.entities.get(id);
  if (!t || t.dead || t.team === shooter.team || t.loaded) return null;
  const weapon = WEAPONS[shooter.def?.weapon];
  if (weapon && !canEngage(shooter, t, weapon)) return null;
  if (t.kind === 'unit' && isStealthed(sim, t) && !detectedBy(sim, shooter.team, t)) return null;
  return sim.fog.canSee(shooter.team, t) ? t : null;
}

/** Direct-fire weapons cannot shoot through ridges and boulders. */
export function hasLineOfFire(sim, x0, y0, x1, y1) {
  const grid = sim.grid;
  const len = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.ceil(len / 0.5);
  for (let i = 1; i < steps; i++) {
    const x = Math.floor(x0 + ((x1 - x0) * i) / steps);
    const y = Math.floor(y0 + ((y1 - y0) * i) / steps);
    if (grid.inBounds(x, y) && grid.blocksSightIndex(y * grid.n + x)) return false;
  }
  return true;
}

function aimPoint(shooter, target) {
  if (target.kind !== 'building') return { x: target.x, y: target.y };
  return {
    x: Math.max(target.tx + 0.3, Math.min(target.tx + target.w - 0.3, shooter.x)),
    y: Math.max(target.ty + 0.3, Math.min(target.ty + target.h - 0.3, shooter.y)),
  };
}

export function hillBonus(sim, shooter) {
  if (shooter.kind !== 'unit') return 0;
  const tx = Math.floor(shooter.x);
  const ty = Math.floor(shooter.y);
  return sim.grid.inBounds(tx, ty) && sim.grid.terrain[ty * sim.grid.n + tx] === TERRAIN.HILL ? 1 : 0;
}

export function effectiveRange(sim, shooter, weapon) {
  const player = sim.players[shooter.owner];
  const cat = shooter.def ? categoryOf(shooter.def) : 'vehicles';
  return weapon.range + addOf(player, 'range', cat) + hillBonus(sim, shooter);
}

export function inRange(sim, shooter, target, weapon, slack = 0) {
  const d = distanceToEntity(shooter.x, shooter.y, target);
  if (d > effectiveRange(sim, shooter, weapon) - slack) return false;
  if (weapon.minRange && d < weapon.minRange) return false;
  if (weapon.indirect || weapon.air || shooter.domain === 'air' || hillBonus(sim, shooter) > 0) return true;
  const p = aimPoint(shooter, target);
  return hasLineOfFire(sim, shooter.x, shooter.y, p.x, p.y);
}

/**
 * Best enemy within `range` tiles that the team can see. Prefers targets this
 * weapon is effective against, units and turrets over other buildings.
 */
export function findTarget(sim, shooter, range) {
  const weapon = WEAPONS[shooter.def.weapon];
  if (!weapon) return null;
  const table = DAMAGE_TABLE[weapon.type];
  let best = null;
  let bestScore = Infinity;
  const consider = (t) => {
    if (t.team === shooter.team || t.dead || t.loaded) return;
    if (!canEngage(shooter, t, weapon)) return;
    if (t.kind === 'unit' && isStealthed(sim, t) && !detectedBy(sim, shooter.team, t)) return;
    const d = distanceToEntity(shooter.x, shooter.y, t);
    if (d > range) return;
    if (weapon.minRange && d < weapon.minRange) return;
    if (!sim.fog.canSee(shooter.team, t)) return;
    let score = d - table[armorOf(t)] * 2.5;
    if (t.kind === 'building') score += t.def.weapon ? 0.5 : 4;
    else if (!t.def.weapon) score += 1.5;
    if (score < bestScore) {
      if (!weapon.indirect && d <= weapon.range) {
        const p = aimPoint(shooter, t);
        if (!hasLineOfFire(sim, shooter.x, shooter.y, p.x, p.y)) return;
      }
      bestScore = score;
      best = t;
    }
  };
  sim.spatial.forEachNear(shooter.x, shooter.y, range + 1, consider);
  for (const b of sim.buildings) {
    if (b.team === shooter.team || b.dead) continue;
    if (Math.abs(b.x - shooter.x) > range + 2 || Math.abs(b.y - shooter.y) > range + 2) continue;
    consider(b);
  }
  return best;
}

export function applyDamage(sim, target, base, type, attacker) {
  if (target.dead || target.loaded) return;
  let mul = 1;
  if (attacker && attacker.owner >= 0) {
    const atkUnit = attacker.def ? attacker : sim.entities.get(attacker.id);
    const player = sim.players[attacker.owner];
    if (atkUnit?.def && player?.mods) {
      mul *= modOf(player, 'damage', categoryOf(atkUnit.def));
      if (target.def?.domain === 'air' || target.domain === 'air') mul *= player.mods.damageVsAir || 1;
    }
  }
  const amount = base * mul * DAMAGE_TABLE[type][armorOf(target)];
  target.hp -= amount;
  target.lastHitTick = sim.tick;
  target.lastAttacker = attacker ? attacker.id : 0;
  if (attacker && attacker.team !== target.team) {
    sim.noteAttack(target);
    // Retaliation: idle armed units answer whoever shoots them.
    if (target.kind === 'unit' && target.def.weapon && target.order.type === 'idle' && !target.targetId && attacker.id) {
      target.targetId = attacker.id;
    }
  }
  if (target.hp <= 0) sim.destroy(target, attacker ? attacker.owner : -1);
}

/** Damages every hostile entity within `radius` of a point, with linear falloff. */
export function splashDamage(sim, x, y, radius, damage, type, attacker, exclude = null, edge = 0.4) {
  const hit = (e) => {
    if (e.dead || e === exclude || (attacker && e.team === attacker.team)) return;
    const d = distanceToEntity(x, y, e);
    if (d > radius) return;
    applyDamage(sim, e, damage * (1 - (1 - edge) * (d / radius)), type, attacker);
  };
  const near = [];
  sim.spatial.forEachNear(x, y, radius + 1, (e) => near.push(e));
  for (const e of near) hit(e);
  for (const b of sim.buildings) {
    if (Math.abs(b.x - x) < radius + 3 && Math.abs(b.y - y) < radius + 3) hit(b);
  }
}

function muzzlePosition(e, angle) {
  const offset = e.kind === 'building' ? 0.45 : e.def.kind === 'infantry' ? 0.3 : e.radius + 0.15;
  return { x: e.x + Math.cos(angle) * offset, y: e.y + Math.sin(angle) * offset };
}

/** One shot (or one round of a burst). */
/** Borrows a projectile record from the pool. */
export function obtainProjectile(sim) {
  const p = sim.projectilePool.pop() || null;
  if (p) {
    p.attacker.id = 0;
    p.attacker.owner = -1;
    p.attacker.team = -1;
    return p;
  }
  return { weapon: '', x: 0, y: 0, targetId: 0, ticks: 0, attacker: { id: 0, owner: -1, team: -1 } };
}


function shoot(sim, e, target, weapon, weaponName) {
  const angle = angleTo(e.x, e.y, target.x, target.y);
  const from = muzzlePosition(e, angle);
  const aim = aimPoint(e, target);
  let flight = 0;
  if (weapon.speed === 0) {
    aim.x += sim.rng.range(-0.15, 0.15);
    aim.y += sim.rng.range(-0.15, 0.15);
    applyDamage(sim, target, weapon.damage, weapon.type, e);
  } else {
    if (weapon.arc) {
      aim.x = target.x + sim.rng.range(-0.45, 0.45);
      aim.y = target.y + sim.rng.range(-0.45, 0.45);
    }
    flight = Math.max(0.1, Math.hypot(aim.x - from.x, aim.y - from.y) / weapon.speed);
    const projectile = obtainProjectile(sim);
    projectile.weapon = weaponName;
    projectile.x = aim.x;
    projectile.y = aim.y;
    projectile.targetId = target.id;
    projectile.ticks = Math.max(1, Math.round(flight * TICK_RATE));
    projectile.attacker.id = e.id;
    projectile.attacker.owner = e.owner;
    projectile.attacker.team = e.team;
    sim.projectiles.push(projectile);
  }
  sim.emit(EV.SHOT, {
    points: [from, aim],
    data: [e.id, weaponName, Math.round(from.x * TILE), Math.round(from.y * TILE), Math.round(aim.x * TILE), Math.round(aim.y * TILE), target.id, Math.round(flight * 100) / 100],
  });
}

function fire(sim, e, target, weapon, weaponName) {
  const player = sim.players[e.owner];
  const reloadMul = e.def ? modOf(player, 'reload', categoryOf(e.def)) : 1;
  e.cooldown = weapon.reload * reloadMul * sim.rng.range(0.95, 1.05);
  if (weapon.burst > 1) {
    e.burstLeft = weapon.burst - 1;
    e.burstTimer = weapon.burstDelay;
  }
  shoot(sim, e, target, weapon, weaponName);
}

function updateBurst(sim, e, weapon, weaponName) {
  if (e.burstLeft <= 0) return;
  e.burstTimer -= DT;
  if (e.burstTimer > 0) return;
  const t = validTarget(sim, e, e.targetId);
  e.burstLeft--;
  e.burstTimer = weapon.burstDelay;
  if (t) shoot(sim, e, t, weapon, weaponName);
}

function updateUnitCombat(sim, u) {
  if (u.loaded) return;
  const name = u.def.weapon;
  const weapon = WEAPONS[name];
  u.cooldown = Math.max(0, u.cooldown - DT);
  if (isEmped(sim, u)) { u.targetId = 0; return; }
  updateBurst(sim, u, weapon, name);

  let t = validTarget(sim, u, u.targetId);
  const order = u.order.type;
  const opportunist = u.def.turret && (order === 'move' || order === 'amove' || order === 'harvest');
  if (t && opportunist && order === 'move' && !inRange(sim, u, t, weapon)) t = null;
  if (!t && opportunist && (sim.tick + u.id) % 5 === 0) t = findTarget(sim, u, effectiveRange(sim, u, weapon));
  if (!t) {
    u.targetId = 0;
    if (u.def.turret) u.turret = rotateToward(u.turret, u.facing, 4 * DT);
    return;
  }
  u.targetId = t.id;
  if (!inRange(sim, u, t, weapon)) {
    if (u.def.turret) u.turret = rotateToward(u.turret, angleTo(u.x, u.y, t.x, t.y), 6 * DT);
    return;
  }
  if (!u.def.turret && u.moving) return;

  const angle = angleTo(u.x, u.y, t.x, t.y);
  let aligned = true;
  if (u.def.turret) {
    u.turret = rotateToward(u.turret, angle, 8 * DT);
    aligned = Math.abs(angleDiff(u.turret, angle)) < 0.3;
  } else if (u.def.kind === 'infantry') {
    u.facing = angle;
  } else {
    u.facing = rotateToward(u.facing, angle, 3 * DT);
    aligned = Math.abs(angleDiff(u.facing, angle)) < 0.2;
  }
  if (aligned && u.cooldown <= 0) fire(sim, u, t, weapon, name);
}

function updateTurretCombat(sim, b) {
  const name = b.def.weapon;
  const weapon = WEAPONS[name];
  b.cooldown = Math.max(0, b.cooldown - DT);
  if (!b.built || isEmped(sim, b) || (b.def.needsPower && sim.players[b.owner].power.low)) {
    b.targetId = 0;
    return;
  }
  let t = validTarget(sim, b, b.targetId);
  if (t && !inRange(sim, b, t, weapon)) t = null;
  if (!t && (sim.tick + b.id) % 4 === 0) t = findTarget(sim, b, weapon.range);
  b.targetId = t ? t.id : 0;
  if (!t) return;
  if (!inRange(sim, b, t, weapon)) return;
  const angle = angleTo(b.x, b.y, t.x, t.y);
  b.turret = rotateToward(b.turret, angle, 9 * DT);
  if (b.cooldown <= 0 && Math.abs(angleDiff(b.turret, angle)) < 0.25) fire(sim, b, t, weapon, name);
}

function updateGarrisonCombat(sim, b) {
  if (!b.garrison?.length || isEmped(sim, b)) return;
  for (const id of [...b.garrison]) {
    const u = sim.entities.get(id);
    if (!u || u.dead || !u.loaded) continue;
    u.x = b.x;
    u.y = b.y;
    if (!u.def.weapon || isEmped(sim, u)) continue;
    u.cooldown = Math.max(0, (u.cooldown || 0) - DT);
    const weapon = WEAPONS[u.def.weapon];
    let t = validTarget(sim, u, u.targetId);
    if (!t || !inRange(sim, u, t, weapon)) t = (sim.tick + u.id) % 4 === 0 ? findTarget(sim, u, effectiveRange(sim, u, weapon)) : null;
    u.targetId = t ? t.id : 0;
    if (!t || !inRange(sim, u, t, weapon)) continue;
    u.facing = angleTo(u.x, u.y, t.x, t.y);
    if (u.cooldown <= 0) fire(sim, u, t, weapon, u.def.weapon);
  }
}

export function updateCombat(sim) {
  for (const u of sim.units) {
    if (!u.dead && !u.loaded && u.def.weapon) updateUnitCombat(sim, u);
  }
  for (const b of sim.buildings) {
    if (b.dead) continue;
    if (b.garrison) updateGarrisonCombat(sim, b);
    else if (b.def.weapon && !isEmped(sim, b)) updateTurretCombat(sim, b);
  }
}

export function updateProjectiles(sim) {
  const list = sim.projectiles;
  let w = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p === null || p === undefined) continue;
    if (--p.ticks > 0) {
      list[w++] = p;
      continue;
    }
    const weapon = WEAPONS[p.weapon];
    const target = sim.entities.get(p.targetId);
    if (weapon.homing && target && !target.dead) {
      const aim = target.kind === 'building' ? { x: p.x, y: p.y } : { x: target.x, y: target.y };
      p.x = aim.x;
      p.y = aim.y;
    }
    if (weapon.type === 'explosive') {
      splashDamage(sim, p.x, p.y, weapon.splash, weapon.damage, weapon.type, p.attacker);
    } else {
      if (target && !target.dead && distanceToEntity(p.x, p.y, target) < 0.6) {
        applyDamage(sim, target, weapon.damage, weapon.type, p.attacker);
      }
      if (weapon.splash) splashDamage(sim, p.x, p.y, weapon.splash, weapon.damage * 0.5, weapon.type, p.attacker, target);
    }
    sim.emit(EV.BOOM, {
      points: [p],
      data: [Math.round(p.x * TILE), Math.round(p.y * TILE), weapon.type === 'explosive' ? 2 : 1, weapon.type],
    });
    sim.projectilePool.push(p);
  }
  list.length = w;
}
