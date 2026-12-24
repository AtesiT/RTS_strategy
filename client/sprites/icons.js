// Command-bar and portrait icons composed from the game sprites.

import { makeCanvas } from './atlas.js';
import { isVehicle, vehicleModel, turretOffset, facingAngle } from './vehicles.js';
import { buildingModel } from './buildings.js';
import { BUILDINGS } from '../../shared/data/buildings.js';
import { UNITS } from '../../shared/data/units.js';
import * as fx from './fx.js';

const cache = new Map();

function layers(atlas, type, color) {
  if (type === 'nuke') return [{ sprite: atlas.effect('nuke:icon', () => fx.nukeMissile(true, false)), x: 0, y: 0 }];
  if (BUILDINGS[type]) {
    const list = [{ sprite: atlas.building(type, color, 0, 0), x: 0, y: 0 }];
    if (buildingModel(type).head) list.push({ sprite: atlas.turretHead(type, color, 2), x: 0, y: 0 });
    return list;
  }
  if (isVehicle(type)) {
    const list = [{ sprite: atlas.hull(type, color, 2, 0, type === 'harvester' ? 2 : 0), x: 0, y: 0 }];
    if (vehicleModel(type).turret) {
      const [dx, dy] = turretOffset(type, facingAngle(2));
      list.push({ sprite: atlas.turret(type, color, 2, 0), x: Math.round(dx), y: Math.round(dy) });
    }
    return list;
  }
  return [{ sprite: atlas.infantry(type, color, 1, 'idle', 0), x: 0, y: 0 }];
}

/** A canvas of the given size showing a unit, building or the missile. */
export function renderIcon(atlas, type, color, width, height) {
  const key = `${type}:${color}:${width}x${height}`;
  let source = cache.get(key);
  if (!source) {
    source = makeCanvas(width, height);
    const ctx = source.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, '#4a4136');
    gradient.addColorStop(0.55, '#8a6f4a');
    gradient.addColorStop(1, '#b8935e');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    const parts = layers(atlas, type, color);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const { sprite, x, y } of parts) {
      x0 = Math.min(x0, x - sprite.ox);
      y0 = Math.min(y0, y - sprite.oy);
      x1 = Math.max(x1, x - sprite.ox + sprite.w);
      y1 = Math.max(y1, y - sprite.oy + sprite.h);
    }
    const maxScale = UNITS[type]?.kind === 'infantry' ? 3 : type === 'nuke' ? 1.4 : 2;
    let scale = Math.min(maxScale, (width - 4) / (x1 - x0), (height - 4) / (y1 - y0));
    // Never shrink pixel art: large buildings are cropped at the bottom instead.
    if (BUILDINGS[type]) scale = Math.max(1, scale);
    const ox = width / 2 - ((x0 + x1) / 2) * scale;
    const oy = (y1 - y0) * scale > height ? 1 - y0 * scale : height / 2 - ((y0 + y1) / 2) * scale;
    ctx.imageSmoothingEnabled = false;
    for (const { sprite, x, y } of parts) {
      ctx.drawImage(sprite.img, Math.round(ox + (x - sprite.ox) * scale), Math.round(oy + (y - sprite.oy) * scale), Math.round(sprite.w * scale), Math.round(sprite.h * scale));
    }
    cache.set(key, source);
  }
  const copy = makeCanvas(width, height);
  copy.getContext('2d').drawImage(source, 0, 0);
  return copy;
}
