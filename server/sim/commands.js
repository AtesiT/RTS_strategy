// The single entry point for player intent. Humans and bots use the same
// commands, so bots can never do anything a player couldn't.

import { CMD } from '../../shared/protocol.js';
import { isUnitType, isBuildingType } from '../../shared/data/index.js';
import {
  startStructure, cancelStructure, trainUnit, cancelUnit, placeStructure, sellBuilding, toggleRepair,
} from './systems/production.js';
import { launchNuke } from './systems/superweapon.js';
import { chooseSkill, useAbility, giftCredits, startResearch } from './systems/generals.js';
import { unloadCarrier, capacityOf, canBoard } from './systems/transport.js';
import { surrender } from './systems/victory.js';

const MAX_IDS = 500;
const MAX_QUEUE = 16;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function ownUnits(sim, player, ids) {
  if (!Array.isArray(ids)) return [];
  const out = [];
  for (const id of ids.slice(0, MAX_IDS)) {
    const e = sim.entities.get(id);
    if (e && !e.dead && e.kind === 'unit' && e.owner === player.index && !out.includes(e)) out.push(e);
  }
  return out;
}

function give(sim, u, order, queued) {
  if (queued && u.order.type !== 'idle') {
    if (u.queue.length < MAX_QUEUE) u.queue.push(order);
    return;
  }
  u.queue = [];
  sim.setOrder(u, order);
}

/** Destination slots around a point, assigned so the group keeps its shape. */
export function formation(sim, units, x, y) {
  let maxR = 0.3;
  let cx = 0;
  let cy = 0;
  for (const u of units) {
    maxR = Math.max(maxR, u.radius);
    cx += u.x;
    cy += u.y;
  }
  cx /= units.length;
  cy /= units.length;
  const spacing = maxR * 2 + 0.15;
  const slots = [];
  for (let ring = 0; slots.length < units.length && ring < 24; ring++) {
    const ringSlots = [];
    for (let j = -ring; j <= ring; j++) {
      for (let i = -ring; i <= ring; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        const sx = x + i * spacing;
        const sy = y + j * spacing;
        if (sim.grid.passableAt(sx, sy)) ringSlots.push({ x: sx, y: sy, d: i * i + j * j });
      }
    }
    ringSlots.sort((a, b) => a.d - b.d);
    slots.push(...ringSlots);
  }
  slots.length = Math.min(slots.length, units.length);
  const used = new Array(slots.length).fill(false);
  const sorted = [...units].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  const result = [];
  const reach = Math.sqrt(units.length) * spacing * 0.5 + 0.5;
  const clamp = (v) => Math.max(-reach, Math.min(reach, v));
  for (const u of sorted) {
    const px = x + clamp(u.x - cx);
    const py = y + clamp(u.y - cy);
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < slots.length; i++) {
      if (used[i]) continue;
      const d = (slots[i].x - px) ** 2 + (slots[i].y - py) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) {
      used[best] = true;
      result.push([u, slots[best]]);
    } else {
      result.push([u, { x, y }]);
    }
  }
  return result;
}

function groupOrder(sim, units, type, x, y, queued) {
  if (!units.length) return;
  const flow = units.length >= 3 ? sim.pathfinder.flowField(x, y) : null;
  for (const [u, slot] of formation(sim, units, x, y)) give(sim, u, { type, x: slot.x, y: slot.y, flow }, queued);
}

export function applyCommand(sim, playerIndex, cmd) {
  const player = sim.players[playerIndex];
  if (!player || player.defeated || !cmd || typeof cmd.c !== 'string') return 'Invalid command';
  const n = sim.grid.n;
  const hasPoint = isNum(cmd.x) && isNum(cmd.y);
  const x = hasPoint ? Math.max(0.1, Math.min(n - 0.1, cmd.x)) : 0;
  const y = hasPoint ? Math.max(0.1, Math.min(n - 0.1, cmd.y)) : 0;
  const queued = cmd.q === true;

  switch (cmd.c) {
    case CMD.MOVE:
    case CMD.AMOVE: {
      if (!hasPoint) return 'Missing target';
      const units = ownUnits(sim, player, cmd.ids);
      groupOrder(sim, units, cmd.c === CMD.AMOVE ? 'amove' : 'move', x, y, queued);
      return null;
    }
    case CMD.ATTACK: {
      const t = sim.entities.get(cmd.target);
      if (!t || t.dead || t.team === player.team) return 'Invalid target';
      if (!sim.fog.canSee(player.team, t) && !(t.kind === 'building' && sim.fog.exploredAt(player.team, t.x, t.y))) {
        return 'Target not visible';
      }
      const movers = [];
      for (const u of ownUnits(sim, player, cmd.ids)) {
        if (u.def.weapon) give(sim, u, { type: 'attack', targetId: t.id, lastX: t.x, lastY: t.y }, queued);
        else if (u.def.captures && t.kind === 'building') give(sim, u, { type: 'capture', targetId: t.id }, queued);
        else movers.push(u);
      }
      groupOrder(sim, movers, 'move', t.x, t.y, queued);
      return null;
    }
    case CMD.CAPTURE: {
      const t = sim.entities.get(cmd.target);
      if (!t || t.dead || t.kind !== 'building') return 'Invalid target';
      if (t.team === player.team && t.hp >= t.maxHp) return 'Building is not damaged';
      for (const u of ownUnits(sim, player, cmd.ids)) {
        if (u.def.captures) give(sim, u, { type: 'capture', targetId: t.id }, queued);
      }
      return null;
    }
    case CMD.STOP: {
      for (const u of ownUnits(sim, player, cmd.ids)) {
        u.queue = [];
        sim.setOrder(u, { type: 'idle' });
      }
      return null;
    }
    case CMD.HARVEST: {
      if (!hasPoint) return 'Missing target';
      const units = ownUnits(sim, player, cmd.ids);
      for (const u of units) if (u.harvest) give(sim, u, { type: 'harvest', x, y }, queued);
      groupOrder(sim, units.filter((u) => !u.harvest), 'move', x, y, queued);
      return null;
    }
    case CMD.RETURN: {
      const refinery = sim.entities.get(cmd.target);
      const id = refinery && refinery.type === 'refinery' && refinery.owner === playerIndex ? refinery.id : 0;
      for (const u of ownUnits(sim, player, cmd.ids)) if (u.harvest) give(sim, u, { type: 'return', refineryId: id }, queued);
      return null;
    }
    case CMD.DEPLOY: {
      const [u] = ownUnits(sim, player, [cmd.id]);
      if (!u || !u.def.deploysTo) return 'Cannot deploy that';
      u.queue = [];
      sim.setOrder(u, { type: 'deploy' });
      return null;
    }
    case CMD.BUILD:
      return startStructure(sim, player, String(cmd.type));
    case CMD.PLACE:
      if (!Number.isInteger(cmd.tx) || !Number.isInteger(cmd.ty)) return 'Missing position';
      return placeStructure(sim, player, String(cmd.type), cmd.tx, cmd.ty);
    case CMD.TRAIN:
      return trainUnit(sim, player, String(cmd.type), cmd.at);
    case CMD.CANCEL:
      if (isBuildingType(cmd.type)) return cancelStructure(sim, player, cmd.type);
      if (isUnitType(cmd.type)) return cancelUnit(sim, player, cmd.type, cmd.at);
      return 'Unknown type';
    case CMD.RALLY: {
      if (!hasPoint || !Array.isArray(cmd.ids)) return 'Missing target';
      for (const id of cmd.ids.slice(0, 50)) {
        const b = sim.entities.get(id);
        if (b && b.kind === 'building' && b.owner === playerIndex) b.rally = { x, y };
      }
      return null;
    }
    case CMD.SELL: {
      const sb = sim.entities.get(+cmd.id);
      if (sb && sb.def.neutral) return 'Neutral sites cannot be sold';
      return sellBuilding(sim, player, cmd.id);
    }
    case CMD.REPAIR:
      return toggleRepair(sim, player, cmd.id);
    case CMD.NUKE:
      if (!hasPoint) return 'Missing target';
      return launchNuke(sim, player, x, y);
    case CMD.CHOOSE_SKILL:
      return chooseSkill(sim, player, cmd.skill);
    case CMD.ABILITY:
      return useAbility(sim, player, cmd.skill, cmd.x, cmd.y);
    case CMD.GIFT:
      return giftCredits(sim, player, +cmd.to, +cmd.amount);
    case CMD.LOAD:
    case CMD.UNLOAD:
    case CMD.GARRISON:
    case CMD.UNGARRISON:
    case CMD.RESEARCH: {
      if (cmd.c === CMD.LOAD) {
        const carrier = sim.entities.get(+cmd.at);
        if (!carrier || carrier.dead || carrier.owner !== player.index || capacityOf(carrier) <= 0) return 'No carrier';
        let n = 0;
        for (const u of ownUnits(sim, player, cmd.ids)) {
          if (canBoard(u) && u.carrierId !== carrier.id) { give(sim, u, { type: 'load', carrierId: carrier.id }, queued); n++; }
        }
        return n ? null : 'Nothing can board';
      }
      if (cmd.c === CMD.UNLOAD) {
        const carriers = ownUnits(sim, player, cmd.ids).filter((u) => capacityOf(u) > 0);
        if (!carriers.length) return 'No carrier selected';
        for (const c of carriers) unloadCarrier(sim, c, cmd.x, cmd.y, hasPoint);
        return null;
      }
      if (cmd.c === CMD.GARRISON) {
        const bunker = sim.entities.get(+cmd.at);
        if (!bunker || bunker.dead || bunker.owner !== player.index || bunker.kind !== 'building' || capacityOf(bunker) <= 0) return 'No bunker';
        let n = 0;
        for (const u of ownUnits(sim, player, cmd.ids)) {
          if (canBoard(u) && u.carrierId !== bunker.id) { give(sim, u, { type: 'garrison', carrierId: bunker.id }, queued); n++; }
        }
        return n ? null : 'No infantry to garrison';
      }
      if (cmd.c === CMD.UNGARRISON) {
        const bunker = sim.entities.get(+cmd.at);
        if (!bunker || bunker.dead || bunker.owner !== player.index) return 'No bunker';
        unloadCarrier(sim, bunker);
        return null;
      }
      return startResearch(sim, player, cmd.upgrade);
    }
    case CMD.SURRENDER:
      return surrender(sim, player);
    default:
      return 'Unknown command';
  }
}
