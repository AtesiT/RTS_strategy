// Nuclear missile: silos charge, launches are announced to everyone, impact
// deals area damage and leaves short-lived radiation.

import { DT, TICK_RATE, SUPERWEAPON, TILE } from '../../../shared/constants.js';
import { EV } from '../../../shared/protocol.js';
import { distanceToEntity } from '../entities.js';
import { applyDamage } from './combat.js';

export function updateSuperweapons(sim) {
  for (const b of sim.buildings) {
    if (b.dead || !b.built || !b.def.superweapon || b.ready) continue;
    if (sim.players[b.owner].power.low) continue;
    b.charge += DT;
    if (b.charge >= sim.superweaponTime) {
      b.charge = sim.superweaponTime;
      b.ready = true;
      sim.emit(EV.NUKE_READY, { global: true, data: [b.owner] });
    }
  }

  for (const s of sim.strikes) {
    if (--s.ticks <= 0) detonate(sim, s);
  }
  sim.strikes = sim.strikes.filter((s) => s.ticks > 0);

  for (const r of sim.radiation) {
    if (r.ticks-- % 10 === 0) {
      for (const u of sim.units) {
        if (!u.dead && Math.hypot(u.x - r.x, u.y - r.y) <= SUPERWEAPON.radiationRadius) {
          applyDamage(sim, u, SUPERWEAPON.radiationDps * 0.5, 'nuke', r.source);
        }
      }
    }
  }
  sim.radiation = sim.radiation.filter((r) => r.ticks > 0);
}

export function launchNuke(sim, player, x, y) {
  const silo = sim.buildings.find((b) => !b.dead && b.owner === player.index && b.def.superweapon && b.built && b.ready);
  if (!silo) return 'Superweapon not ready';
  const n = sim.grid.n;
  x = Math.max(0, Math.min(n - 0.01, x));
  y = Math.max(0, Math.min(n - 0.01, y));
  silo.ready = false;
  silo.charge = 0;
  const warning = SUPERWEAPON.warningTime;
  sim.strikes.push({ owner: player.index, team: player.team, x, y, ticks: Math.round(warning * TICK_RATE) });
  sim.emit(EV.NUKE_LAUNCH, {
    global: true,
    data: [player.index, Math.round(x * TILE), Math.round(y * TILE), warning, Math.round(silo.x * TILE), Math.round(silo.y * TILE)],
  });
  return null;
}

function detonate(sim, strike) {
  const { x, y } = strike;
  const { radius, centerDamage, edgeDamage } = SUPERWEAPON;
  const source = { id: 0, owner: strike.owner, team: strike.team };
  const victims = [];
  for (const u of sim.units) if (!u.dead) victims.push(u);
  for (const b of sim.buildings) if (!b.dead) victims.push(b);
  sim.emit(EV.NUKE_IMPACT, { global: true, data: [Math.round(x * TILE), Math.round(y * TILE)] });
  for (const e of victims) {
    const d = distanceToEntity(x, y, e);
    if (d > radius) continue;
    const dmg = centerDamage + (edgeDamage - centerDamage) * (d / radius);
    // Friendly fire applies: don't drop it on your own head.
    applyDamage(sim, e, dmg, 'nuke', e.team === strike.team ? { id: 0, owner: -1, team: -1 } : source);
  }
  sim.radiation.push({ x, y, ticks: SUPERWEAPON.radiationTime * TICK_RATE, source: { id: 0, owner: strike.owner, team: -1 } });
}
