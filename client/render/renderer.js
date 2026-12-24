// Draws a frame: terrain, ground markers, a y-sorted pass (props, ridges,
// buildings, units), air effects, fog and finally overlays.

import { TILE, FLAG, SUPERWEAPON } from '../../shared/constants.js';
import { BUILDINGS } from '../../shared/data/buildings.js';
import { vehicleModel, turretOffset, facingAngle } from '../sprites/vehicles.js';
import { buildingModel } from '../sprites/buildings.js';
import * as fx from '../sprites/fx.js';

const RING_COLORS = { own: '#7dff6e', ally: '#6cc4ff', enemy: '#ff5d4d', hover: '#f4ead2' };

export class Renderer {
  constructor(canvas, { world, atlas, camera, terrain, fog, effects }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.world = world;
    this.atlas = atlas;
    this.camera = camera;
    this.terrain = terrain;
    this.fog = fog;
    this.effects = effects;
    this.dpr = 1;
    this.s = 1;
    this.offX = 0;
    this.offY = 0;
    this.items = [];
    this.count = 0;
    this.time = 0;
    this.add = (y, kind, ref) => {
      const item = this.items[this.count] || (this.items[this.count] = {});
      item.y = y;
      item.kind = kind;
      item.ref = ref;
      this.count++;
    };
    this.draw = { point: (x, y) => this.point(x, y), sprite: (s, x, y) => this.sprite(s, x, y) };
  }

  resize(cssW, cssH, dpr) {
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(cssW * dpr));
    this.canvas.height = Math.max(1, Math.round(cssH * dpr));
    this.camera.resize(cssW, cssH);
  }

  /** World art pixel -> device pixel, plus the scale. */
  point(x, y) {
    return [Math.round(x * this.s + this.offX), Math.round(y * this.s + this.offY), this.s];
  }

  /** Draws a sprite with its anchor at world pixel (x, y). */
  sprite(sprite, x, y) {
    const s = this.s;
    const left = x - sprite.ox;
    const top = y - sprite.oy;
    const dx = Math.round(left * s + this.offX);
    const dy = Math.round(top * s + this.offY);
    this.ctx.drawImage(sprite.img, dx, dy, Math.round((left + sprite.w) * s + this.offX) - dx, Math.round((top + sprite.h) * s + this.offY) - dy);
  }

  color(owner) {
    return this.world.players[owner].color;
  }

  relation(e) {
    if (e.owner === this.world.you) return 'own';
    return e.team === this.world.team ? 'ally' : 'enemy';
  }

  render(state, dt) {
    this.time += dt;
    const { ctx, camera: cam, world } = this;
    this.s = cam.zoom * this.dpr;
    this.offX = Math.round(this.canvas.width / 2 - cam.x * this.s + cam.shakeX * this.dpr);
    this.offY = Math.round(this.canvas.height / 2 - cam.y * this.s + cam.shakeY * this.dpr);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#090705';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const view = cam.view(48);

    this.terrain.draw(ctx, view, this.s, this.offX, this.offY);
    this.effects.drawGround(ctx, this.draw);
    this.drawMarkers(state);
    this.drawRings(state);
    this.drawRally(state);

    this.count = 0;
    this.terrain.collect(view, this.add);
    for (const b of world.buildings.values()) {
      if (b.x + 60 > view.x0 && b.x - 60 < view.x1 && b.y + 80 > view.y0 && b.y - 80 < view.y1) this.add(b.y + (b.h * TILE) / 2 - 4, 'building', b);
    }
    for (const b of world.ghosts.values()) {
      if (b.x + 60 > view.x0 && b.x - 60 < view.x1 && b.y + 80 > view.y0 && b.y - 80 < view.y1) this.add(b.y + (b.h * TILE) / 2 - 4, 'building', b);
    }
    for (const u of world.units.values()) {
      if (u.rx + 40 > view.x0 && u.rx - 40 < view.x1 && u.ry + 40 > view.y0 && u.ry - 40 < view.y1) this.add(u.ry + 4, 'unit', u);
    }
    this.items.length = this.count;
    this.items.sort((a, b) => a.y - b.y);
    for (const item of this.items) {
      if (item.kind === 'unit') this.drawUnit(item.ref);
      else if (item.kind === 'building') this.drawBuilding(item.ref);
      else if (item.kind === 'strip') this.sprite(item.ref.sprite, item.ref.x, item.ref.y);
      else this.drawProp(item.ref);
    }

    this.effects.drawAir(ctx, this.draw);
    this.fog.draw(ctx, view, this.s, this.offX, this.offY);

    this.drawStatus(state);
    this.drawPlacement(state);
    this.drawStrikes();
    this.drawTargeting(state);
    this.effects.drawTexts(ctx, this.draw);
    this.drawScreen(state);
  }

  drawProp(p) {
    if (p.kind === 'rock') this.sprite(this.atlas.rock(p.variant), p.x, p.y);
    else if (p.kind === 'cactus') this.sprite(this.atlas.cactus(p.variant), p.x, p.y);
    else if (p.kind === 'tree') this.sprite(this.atlas.tree(p.variant), p.x, p.y);
    else this.sprite(this.atlas.mine(Math.floor(this.time * 4)), p.x, p.y);
  }

  drawBuilding(b) {
    const color = this.color(b.owner);
    const ratio = b.hp / b.maxHp;
    const constructing = b.flags & FLAG.CONSTRUCTING;
    const damage = constructing ? 0 : ratio < 0.33 ? 2 : ratio < 0.66 ? 1 : 0;
    const model = buildingModel(b.type);
    const animate = !b.ghost && !constructing && !(b.flags & FLAG.UNPOWERED);
    const frame = animate ? Math.floor(this.time * model.fps + b.id * 3) : 0;
    const sprite = this.atlas.building(b.type, color, frame, damage, !b.ghost && (b.flags & FLAG.READY) !== 0);
    if (constructing) {
      // The building rises out of the ground inside its scaffolding.
      const shown = Math.max(1, Math.round(sprite.h * (0.2 + 0.8 * b.progress)));
      const s = this.s;
      const left = b.x - sprite.ox;
      const top = b.y - sprite.oy + sprite.h - shown;
      const dx = Math.round(left * s + this.offX);
      const dy = Math.round(top * s + this.offY);
      this.ctx.drawImage(sprite.img, 0, sprite.h - shown, sprite.w, shown, dx, dy, Math.round(sprite.w * s), Math.round(shown * s));
      this.sprite(this.atlas.scaffold(b.w, b.h), b.x, b.y);
      return;
    }
    this.sprite(sprite, b.x, b.y);
    if (model.head) {
      const recoil = this.effects.time - b.fireTime < 0.12 ? 1 : 0;
      this.sprite(this.atlas.turretHead(b.type, color, b.ghost ? 4 : b.turret, recoil), b.x, b.y);
    }
  }

  drawUnit(u) {
    const color = this.color(u.owner);
    const now = this.effects.time;
    const moving = u.flags & FLAG.MOVING;
    if (u.def.kind === 'infantry') {
      const facing = Math.round(u.facing / 2) % 8;
      const firing = now - u.fireTime < 0.2;
      const anim = firing ? 'fire' : moving ? 'walk' : 'idle';
      const frame = anim === 'walk' ? Math.floor((this.time + u.animTime) * 8) : anim === 'fire' ? Math.floor((now - u.fireTime) * 12) : Math.floor((this.time + u.animTime) * 1.5);
      this.sprite(this.atlas.infantry(u.type, color, facing, anim, frame), u.rx, u.ry + 4);
      return;
    }
    const model = vehicleModel(u.type);
    let frame = moving ? Math.floor((this.time + u.animTime) * 14) : 0;
    let cargo = 0;
    if (u.type === 'harvester') {
      if (u.flags & FLAG.HARVESTING) frame = Math.floor((this.time + u.animTime) * 10);
      cargo = u.cargo > 66 ? 2 : u.cargo > 4 ? 1 : 0;
    }
    const recoil = !model.turret && now - u.fireTime < 0.18 ? 2 : 0;
    this.sprite(this.atlas.hull(u.type, color, u.facing, frame, cargo, recoil), u.rx, u.ry);
    if (model.turret) {
      const [dx, dy] = turretOffset(u.type, facingAngle(u.facing));
      this.sprite(this.atlas.turret(u.type, color, u.turret, now - u.fireTime < 0.14 ? 2 : 0), Math.round(u.rx + dx), Math.round(u.ry + dy));
    }
  }

  ring(radius, color) {
    return this.atlas.effect(`ring:${radius}:${color}`, () => fx.selectionRing(radius, color));
  }

  drawRings(state) {
    const ring = (u, color) => {
      const radius = Math.round(u.def.radius * TILE) + 3;
      this.sprite(this.ring(radius, color), u.rx, u.ry + (u.def.kind === 'infantry' ? 4 : 2));
    };
    for (const id of state.selection) {
      const u = this.world.units.get(id);
      if (u) ring(u, RING_COLORS[this.relation(u)]);
    }
    const hover = state.hover && this.world.units.get(state.hover);
    if (hover && !state.selection.has(hover.id)) ring(hover, this.relation(hover) === 'enemy' ? RING_COLORS.enemy : RING_COLORS.hover);
  }

  drawMarkers(state) {
    for (const m of state.markers) {
      const frames = this.atlas.effect(`marker:${m.color}`, () => fx.orderMarker(m.color));
      const k = (this.time - m.at) / 0.55;
      if (k >= 1) continue;
      this.sprite(frames[Math.min(frames.length - 1, Math.floor(k * frames.length))], m.x, m.y);
    }
  }

  drawRally(state) {
    const flags = this.world.me.y || [];
    for (const [id, x, y] of flags) {
      if (!state.selection.has(id)) continue;
      const b = this.world.buildings.get(id);
      if (!b) continue;
      const { ctx } = this;
      const dist = Math.hypot(x - b.x, y - b.y);
      for (let d = (this.time * 20) % 10; d < dist; d += 10) {
        const [px, py, s] = this.point(b.x + ((x - b.x) * d) / dist, b.y + ((y - b.y) * d) / dist);
        ctx.fillStyle = '#10240c';
        ctx.fillRect(px - s, py - s, Math.ceil(3 * s), Math.ceil(3 * s));
        ctx.fillStyle = '#9dff8a';
        ctx.fillRect(px - s, py - s, Math.ceil(2 * s), Math.ceil(2 * s));
      }
      this.sprite(this.atlas.effect(`flag:${Math.floor(this.time * 6) % 4}`, () => fx.rallyFlag(Math.floor(this.time * 6) % 4)), x, y);
    }
  }

  healthBar(x, y, width, fraction) {
    const { ctx } = this;
    const [sx, sy, s] = this.point(x, y);
    const w = Math.round(width * s);
    const h = Math.max(2, Math.round(2.2 * s));
    ctx.fillStyle = '#140d08';
    ctx.fillRect(sx - w / 2 - 1, sy - 1, w + 2, h + 2);
    ctx.fillStyle = fraction > 0.66 ? '#62d66c' : fraction > 0.33 ? '#eac43e' : '#ea5548';
    ctx.fillRect(Math.round(sx - w / 2), sy, Math.max(1, Math.round(w * fraction)), h);
    ctx.fillStyle = 'rgba(20,13,8,0.6)';
    const notch = Math.max(3, Math.round(4 * s));
    for (let nx = notch; nx < w; nx += notch) ctx.fillRect(Math.round(sx - w / 2) + nx, sy, 1, h);
  }

  drawStatus(state) {
    const { world } = this;
    const show = (e) => state.selection.has(e.id) || state.hover === e.id || state.showAllHealth;
    for (const u of world.units.values()) {
      const selected = show(u);
      if (!selected && u.hp >= u.maxHp) continue;
      const top = u.def.kind === 'infantry' ? 14 : u.type === 'mcv' || u.type === 'heavy' ? 30 : 22;
      this.healthBar(u.rx, u.ry - top, Math.round(u.def.radius * TILE * 1.7), u.hp / u.maxHp);
      if (selected && u.type === 'harvester' && u.owner === world.you) {
        const [sx, sy, s] = this.point(u.rx, u.ry - top + 4);
        for (let i = 0; i < 5; i++) {
          this.ctx.fillStyle = u.cargo >= (i + 1) * 20 - 1 ? '#ffcb33' : '#3a2c10';
          this.ctx.fillRect(Math.round(sx + (i - 2.5) * 4 * s), sy, Math.round(3 * s), Math.round(2 * s));
        }
      }
    }
    for (const b of world.buildings.values()) {
      const height = b.type === 'turret' || b.type === 'missile' ? 24 : (b.h * TILE) / 2 + 22;
      if (state.selection.has(b.id)) {
        const w = b.w * TILE;
        const h = b.h * TILE;
        const brackets = this.atlas.effect(`brackets:${w}x${h}:${this.relation(b)}`, () => fx.selectionBrackets(w, h, RING_COLORS[this.relation(b)]));
        this.sprite(brackets, b.x - w / 2, b.y - h / 2);
      }
      if (show(b) || b.hp < b.maxHp) this.healthBar(b.x, b.y - height, Math.max(18, b.w * TILE * 0.75), b.hp / b.maxHp);
      if (b.flags & FLAG.UNPOWERED && Math.floor(this.time * 2) % 2 === 0) this.sprite(this.icon('bolt'), b.x, b.y - 8);
      if (b.flags & FLAG.REPAIRING && Math.floor(this.time * 3) % 3 !== 0) this.sprite(this.icon('wrench'), b.x + 12, b.y - 8);
      if (b.owner === world.you && state.selection.has(b.id) && b.aux > 0) {
        const [sx, sy, s] = this.point(b.x, b.y - height + 5);
        const w = Math.round(b.w * TILE * 0.75 * s);
        this.ctx.fillStyle = '#140d08';
        this.ctx.fillRect(sx - w / 2 - 1, sy - 1, w + 2, Math.round(2 * s) + 2);
        this.ctx.fillStyle = '#5cb8ff';
        this.ctx.fillRect(sx - w / 2, sy, Math.round((w * b.aux) / 100), Math.round(2 * s));
      }
    }
  }

  icon(kind) {
    const art = {
      bolt: ['...oooo.', '..oyyo..', '.oyyo...', '.oyyyyo.', '..ooyyo.', '...oyo..', '..oyo...', '..oo....'],
      wrench: ['.ww..ww.', 'wo....ow', 'wwo..oww', '.wwwwww.', '...ww...', '...ww...', '...ww...', '...oo...'],
    }[kind];
    return this.atlas.effect(`icon:${kind}`, () => fx.frame(8, 8, 4, 4, (dx, dy, x, y) => {
      const ch = art[y][x];
      return ch === 'y' ? 0xff33d6ff : ch === 'w' ? 0xffe8e2da : ch === 'o' ? 0xff0a1420 : 0;
    }));
  }

  drawPlacement(state) {
    const p = state.placement;
    if (!p) return;
    const [w, h] = BUILDINGS[p.type].size;
    const x = (p.tx + w / 2) * TILE;
    const y = (p.ty + h / 2) * TILE;
    this.ctx.globalAlpha = p.check.ok ? 0.75 : 0.5;
    this.sprite(this.atlas.building(p.type, this.color(this.world.you), 0, 0), x, y);
    if (buildingModel(p.type).head) this.sprite(this.atlas.turretHead(p.type, this.color(this.world.you), 4), x, y);
    this.ctx.globalAlpha = 1;
    // Footprint validity on top of the ghost so it is never hidden.
    const okTile = this.atlas.effect('tile:ok', () => fx.placementTile(true, false));
    const badTile = this.atlas.effect('tile:bad', () => fx.placementTile(false, false));
    const dockTile = this.atlas.effect('tile:dock', () => fx.placementTile(true, true));
    for (const cell of p.check.cells) this.sprite(cell.ok ? (cell.dock ? dockTile : okTile) : badTile, cell.x * TILE, cell.y * TILE);
  }

  reticle(color) {
    return this.atlas.effect(`reticle:${color}`, () => fx.reticle(Math.round(SUPERWEAPON.radius * TILE), color));
  }

  drawStrikes() {
    for (const [owner, x, y, seconds] of this.world.global.st) {
      const frames = this.reticle('#ff3b2f');
      const enemy = this.world.players[owner].team !== this.world.team;
      this.ctx.globalAlpha = 0.6 + 0.4 * Math.abs(Math.sin(this.time * 7));
      this.sprite(frames[Math.floor(this.time * 10) % frames.length], x, y);
      this.ctx.globalAlpha = 1;
      const [sx, sy] = this.point(x, y);
      const { ctx } = this;
      ctx.font = `bold ${Math.round(22 * this.dpr)}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000';
      ctx.fillText(`${seconds}`, sx + 2, sy + 2);
      ctx.fillStyle = enemy ? '#ff6e5e' : '#ffd36b';
      ctx.fillText(`${seconds}`, sx, sy);
      ctx.textBaseline = 'alphabetic';
    }
  }

  drawTargeting(state) {
    if (!state.targeting) return;
    const frames = this.reticle('#ffb52e');
    this.sprite(frames[Math.floor(this.time * 10) % frames.length], state.targeting.x, state.targeting.y);
  }

  drawScreen(state) {
    const { ctx } = this;
    if (state.drag) {
      const d = this.dpr;
      const x = Math.round(Math.min(state.drag.x0, state.drag.x1) * d) + 0.5;
      const y = Math.round(Math.min(state.drag.y0, state.drag.y1) * d) + 0.5;
      const w = Math.round(Math.abs(state.drag.x1 - state.drag.x0) * d);
      const h = Math.round(Math.abs(state.drag.y1 - state.drag.y0) * d);
      ctx.fillStyle = 'rgba(125,255,110,0.08)';
      ctx.fillRect(x, y, w, h);
      ctx.lineWidth = d;
      ctx.strokeStyle = '#0c1a0c';
      ctx.strokeRect(x + d, y + d, w - 2 * d, h - 2 * d);
      ctx.strokeStyle = '#7dff6e';
      ctx.strokeRect(x, y, w, h);
    }
    if (this.effects.flash > 0.01) {
      ctx.fillStyle = `rgba(255,248,225,${Math.min(0.92, this.effects.flash)})`;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }
}
