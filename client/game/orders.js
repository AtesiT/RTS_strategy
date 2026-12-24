// Turns a right-click (or minimap click) into commands, depending on what was
// clicked and what is selected.

import { TILE } from '../../shared/constants.js';
import { CMD } from '../../shared/protocol.js';

const MARK = { move: '#7dff6e', attack: '#ff5640', harvest: '#ffd23c', special: '#6cc4ff' };
const RALLY_TYPES = new Set(['barracks', 'factory', 'refinery', 'airfield', 'port', 'specbarracks']);

export function oreAt(world, wx, wy) {
  const x = Math.floor(wx / TILE);
  const y = Math.floor(wy / TILE);
  if (x < 0 || y < 0 || x >= world.n || y >= world.n) return false;
  const i = y * world.n + x;
  return world.explored[i] === 1 && world.ore[i] > 0;
}

/** What a right-click would do; also drives the mouse cursor. */
export function contextIntent(world, selection, target, wx, wy, attackMove = false) {
  const units = selection.ownUnits();
  if (!units.length) {
    const rally = selection.ownBuildings().filter((b) => RALLY_TYPES.has(b.type));
    return rally.length ? { kind: 'rally', buildings: rally } : null;
  }
  if (attackMove) return { kind: 'amove', units };
  if (target && target.team !== world.team) {
    const engineers = units.some((u) => u.def.captures);
    return { kind: target.kind === 'building' && engineers && units.every((u) => !u.def.weapon) ? 'capture' : 'attack', units, target };
  }
  const harvesters = units.filter((u) => u.type === 'harvester');
  if (target?.kind === 'building' && target.owner === world.you && target.type === 'refinery' && harvesters.length) {
    return { kind: 'return', units, harvesters, target };
  }
  const engineers = units.filter((u) => u.def.captures);
  if (target?.kind === 'building' && target.team === world.team && target.hp < target.maxHp && engineers.length) {
    return { kind: 'repair', units, engineers, target };
  }
  const infantry = units.filter((u) => u.def.kind === 'infantry');
  if (infantry.length && target) {
    const capacity = target.kind === 'unit' ? target.def.transport || 0 : target.def.garrison || 0;
    if (target.owner === world.you && capacity > 0) {
      return { kind: target.kind === 'unit' ? 'load' : 'garrison', units, infantry, target };
    }
  }
  if (harvesters.length && oreAt(world, wx, wy)) return { kind: 'harvest', units };
  return { kind: 'move', units };
}

/** Sends the commands for an intent. Returns the marker colour, if any. */
export function issueOrder(game, intent, wx, wy, queued) {
  const x = wx / TILE;
  const y = wy / TILE;
  const ids = intent.units?.map((u) => u.id);
  switch (intent.kind) {
    case 'rally':
      game.command({ c: CMD.RALLY, ids: intent.buildings.map((b) => b.id), x, y });
      return MARK.special;
    case 'amove':
      game.command({ c: CMD.AMOVE, ids, x, y, q: queued });
      return MARK.attack;
    case 'attack':
    case 'capture':
      game.command({ c: CMD.ATTACK, ids, target: intent.target.id, q: queued });
      return MARK.attack;
    case 'return': {
      const harvesterIds = intent.harvesters.map((u) => u.id);
      game.command({ c: CMD.RETURN, ids: harvesterIds, target: intent.target.id, q: queued });
      const rest = ids.filter((id) => !harvesterIds.includes(id));
      if (rest.length) game.command({ c: CMD.MOVE, ids: rest, x, y, q: queued });
      return MARK.harvest;
    }
    case 'repair': {
      const engineerIds = intent.engineers.map((u) => u.id);
      game.command({ c: CMD.CAPTURE, ids: engineerIds, target: intent.target.id, q: queued });
      const rest = ids.filter((id) => !engineerIds.includes(id));
      if (rest.length) game.command({ c: CMD.MOVE, ids: rest, x, y, q: queued });
      return MARK.special;
    }
    case 'harvest':
      game.command({ c: CMD.HARVEST, ids, x, y, q: queued });
      return MARK.harvest;
    case 'load':
    case 'garrison':
      game.command({ c: intent.kind === 'load' ? CMD.LOAD : CMD.GARRISON, ids: intent.infantry.map((u) => u.id), at: intent.target.id, q: queued });
      return MARK.special;
    default:
      game.command({ c: CMD.MOVE, ids, x, y, q: queued });
      return MARK.move;
  }
}
