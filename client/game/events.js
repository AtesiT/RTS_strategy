// Maps server events onto effects, sounds and notifications.

import { TILE } from '../../shared/constants.js';
import { BUILDINGS, UNITS, typeFromCode } from '../../shared/data/index.js';
import { EV } from '../../shared/protocol.js';

const ALERTS = {
  base: 'Our base is under attack!',
  harvester: 'A harvester is under attack!',
  captured: 'One of our buildings has been captured!',
};
const NOTICES = {
  lowPower: 'Low power! Production is slowed. Build more Power Plants.',
  cannotDeploy: 'The MCV cannot deploy here. Find open ground.',
};
const HEAVY_GUNS = new Set(['cannon', 'twinCannon', 'howitzer']);

export function createEventHandler(game) {
  return (event, quiet) => {
    if (!game.ready) return;
    const [type, ...d] = event;
    const { world, effects, audio } = game;
    const you = world.you;
    switch (type) {
      case EV.SHOT: {
        const [shooterId, weapon, sx, sy, tx, ty, targetId, flight] = d;
        const shooter = world.units.get(shooterId) || world.buildings.get(shooterId);
        if (shooter) shooter.fireTime = effects.time;
        if (quiet) return;
        const height = shooter?.def.kind === 'infantry' ? 6 : 10;
        const angle = Math.atan2(ty - sy, tx - sx);
        if (weapon !== 'bazooka') effects.muzzle(sx, sy, height, angle, HEAVY_GUNS.has(weapon));
        effects.shoot(weapon, sx, sy, height, tx, ty, flight, targetId);
        audio.play(weapon, { x: sx, y: sy, volume: 0.55 });
        break;
      }
      case EV.BOOM: {
        const [x, y, size] = d;
        if (quiet) return;
        effects.impact(x, y, size);
        audio.play(size >= 2 ? 'explosion' : 'explosionSmall', { x, y, volume: 0.6 });
        break;
      }
      case EV.DEATH: {
        const [id, code, x, y, owner, sold] = d;
        game.selection.remove(id);
        if (quiet) return;
        const name = typeFromCode(code);
        if (code >= 100) {
          const [w, h] = BUILDINGS[name].size;
          effects.buildingDeath(x, y, w * TILE, h * TILE, sold);
          audio.play(sold ? 'sell' : 'explosionBig', { x, y });
        } else {
          const def = UNITS[name];
          effects.unitDeath(def, x, y, world.players[owner].color, name);
          audio.play(def.kind === 'infantry' ? 'explosionSmall' : 'explosion', { x, y, volume: def.kind === 'infantry' ? 0.3 : 0.8 });
        }
        break;
      }
      case EV.PLACED: {
        const [, code, tx, ty] = d;
        if (quiet) return;
        const [w, h] = BUILDINGS[typeFromCode(code)].size;
        for (let i = 0; i < 4 + w * 2; i++) {
          effects.dust((tx + Math.random() * w) * TILE, (ty + h - Math.random() * 0.6) * TILE, 16);
        }
        audio.play('place', { x: (tx + w / 2) * TILE, y: (ty + h / 2) * TILE });
        break;
      }
      case EV.BUILT: {
        const [, code] = d;
        if (quiet) return;
        audio.play('complete');
        game.notify(`${BUILDINGS[typeFromCode(code)].name} complete`, 'good');
        break;
      }
      case EV.READY: {
        const [code] = d;
        audio.play('ready');
        game.notify(`${BUILDINGS[typeFromCode(code)].name} ready — click its icon, then place it`, 'good');
        break;
      }
      case EV.UNIT:
        if (!quiet) audio.play('unit');
        break;
      case EV.DEPOSIT: {
        const [refineryId, amount] = d;
        const refinery = world.buildings.get(refineryId);
        if (!refinery || quiet) return;
        effects.floatingText(refinery.x, refinery.y - 30, `+$${Math.round(amount)}`, '#ffd65a');
        audio.play('deposit', { x: refinery.x, y: refinery.y });
        break;
      }
      case EV.ALERT: {
        const [x, y, kind] = d;
        game.lastAlert = [x, y];
        game.notify(ALERTS[kind] || 'Alert!', 'alert');
        audio.play('alert');
        game.minimap.ping(x, y);
        break;
      }
      case EV.NOTICE: {
        const [key, text] = d;
        if (key === 'error') {
          game.notify(text, 'alert');
          audio.play('error');
        } else {
          game.notify(NOTICES[key] || key, 'alert');
          audio.play(key === 'lowPower' ? 'lowpower' : 'error');
        }
        break;
      }
      case EV.NUKE_READY: {
        const [owner] = d;
        const player = world.players[owner];
        if (owner === you) game.notify('Nuclear missile ready. Press N to choose a target.', 'good');
        else if (player.team !== world.team) game.notify(`Warning: ${player.name} has a nuclear missile ready!`, 'alert');
        else game.notify(`${player.name}'s nuclear missile is ready`, 'good');
        audio.play('nukeReady');
        break;
      }
      case EV.NUKE_LAUNCH: {
        const [owner, x, y, seconds, siloX, siloY] = d;
        const player = world.players[owner];
        game.lastAlert = [x, y];
        game.minimap.ping(x, y, '#ffd23c');
        game.notify(owner === you ? 'Nuclear missile launched' : `NUCLEAR LAUNCH DETECTED — ${player.name}`, player.team === world.team ? 'good' : 'alert');
        if (quiet) return;
        effects.launchNuke(siloX, siloY, x, y, seconds);
        audio.play('launch', { volume: 0.7 });
        audio.siren(seconds);
        break;
      }
      case EV.NUKE_IMPACT: {
        const [x, y] = d;
        if (quiet) return;
        const distance = Math.hypot(x - game.camera.x, y - game.camera.y);
        effects.nukeImpact(x, y, Math.max(0.2, Math.min(1, 1.3 - distance / 1400)));
        audio.play('nuke');
        break;
      }
      case EV.CAPTURED: {
        const [, newOwner] = d;
        if (newOwner === you) {
          game.notify('Enemy building captured', 'good');
          audio.play('capture');
        }
        break;
      }
      case EV.LEVELUP: {
        const [level] = d;
        if (!quiet) {
          game.notify(`Level ${level} reached! Choose a skill promotion.`, 'good');
          audio.play('levelup');
        }
        break;
      }
      case EV.SKILL: {
        const [skillId] = d;
        if (!quiet) {
          game.notify(`Promotion selected: ${skillId.replaceAll('_', ' ')}`, 'good');
          audio.play('skill');
        }
        break;
      }
      case EV.GIFT: {
        const [from, , amount] = d;
        if (!quiet) {
          game.notify(`${world.players[from]?.name || 'An ally'} sent you $${amount}`, 'good');
          audio.play('gift');
        }
        break;
      }
      case EV.RESEARCH: {
        const [upgradeId] = d;
        if (!quiet) {
          game.notify(`Research complete: ${upgradeId.replaceAll('_', ' ')}`, 'good');
          audio.play('research');
        }
        break;
      }
      case EV.SCAN: {
        const [x, y, r] = d;
        game.minimap.ping(x, y, '#7dff8a');
        if (!quiet) audio.play('scan');
        void r;
        break;
      }
      case EV.ABILITY: {
        const [skillId] = d;
        if (!quiet && skillId) audio.play('ability');
        break;
      }
      case EV.ELIMINATED: {
        const [team] = d;
        game.notify(team === world.team ? 'Your team has been eliminated' : `Team ${team} has been eliminated`, team === world.team ? 'alert' : 'good');
        break;
      }
      default:
        break;
    }
  };
}
