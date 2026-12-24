// Corner minimap: terrain, ore, fog, team-coloured units and buildings, the
// camera rectangle and alert pings.

import { TILE, TERRAIN, PLAYER_COLORS } from '../../shared/constants.js';
import { makeCanvas } from '../sprites/atlas.js';
import { hexToRgb } from '../sprites/palette.js';

const TERRAIN_RGB = {
  [TERRAIN.SAND]: [199, 163, 108],
  [TERRAIN.DUNE]: [214, 180, 120],
  [TERRAIN.CRACKED]: [172, 137, 98],
  [TERRAIN.GRAVEL]: [160, 136, 98],
  [TERRAIN.RIDGE]: [105, 76, 56],
  [TERRAIN.ROCK]: [128, 100, 76],
  [TERRAIN.CACTUS]: [106, 128, 60],
  [TERRAIN.MINE]: [236, 168, 32],
  [TERRAIN.WATER]: [40, 110, 180],
  [TERRAIN.SNOW]: [232, 240, 248],
  [TERRAIN.HILL]: [150, 160, 170],
  [TERRAIN.GRASS]: [110, 145, 70],
  [TERRAIN.FOREST]: [45, 85, 35],
};
const ORE_RGB = [null, [190, 140, 40], [215, 160, 30], [238, 184, 34], [255, 208, 50]];
const UPDATE_INTERVAL = 0.1;

export class Minimap {
  constructor(canvas, world, camera) {
    this.canvas = canvas;
    this.world = world;
    this.camera = camera;
    this.ctx = canvas.getContext('2d');
    this.layer = makeCanvas(world.n, world.n);
    this.layerCtx = this.layer.getContext('2d');
    this.image = this.layerCtx.createImageData(world.n, world.n);
    this.timer = 0;
    this.time = 0;
    this.pings = [];
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = canvas.clientWidth || 186;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
  }

  ping(wx, wy, color = '#ff4a3a') {
    this.pings.push({ x: wx, y: wy, color, at: this.time });
  }

  updateLayer() {
    const { world } = this;
    const data = this.image.data;
    const tiles = world.map.tiles;
    for (let i = 0; i < tiles.length; i++) {
      let rgb = TERRAIN_RGB[tiles[i]];
      if (world.ore[i]) rgb = world.res?.[i] === 2 ? [80, 200, 255] : world.res?.[i] === 1 ? [90, 230, 90] : ORE_RGB[world.ore[i]];
      const k = world.visible[i] ? 1 : world.explored[i] ? 0.5 : 0;
      data[i * 4] = rgb[0] * k;
      data[i * 4 + 1] = rgb[1] * k;
      data[i * 4 + 2] = rgb[2] * k;
      data[i * 4 + 3] = 255;
    }
    this.layerCtx.putImageData(this.image, 0, 0);
    const ctx = this.layerCtx;
    for (const list of [world.ghosts, world.buildings]) {
      for (const b of list.values()) {
        ctx.fillStyle = PLAYER_COLORS[world.players[b.owner].color].hex;
        ctx.fillRect(b.tx, b.ty, b.w, b.h);
      }
    }
    for (const u of world.units.values()) {
      ctx.fillStyle = u.team === world.team ? PLAYER_COLORS[world.players[u.owner].color].hex : '#ff2e2e';
      const x = Math.floor(u.rx / TILE);
      const y = Math.floor(u.ry / TILE);
      const size = u.def.kind === 'infantry' ? 1 : 2;
      ctx.fillRect(x, y, size, size);
    }
  }

  update(dt) {
    this.time += dt;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = UPDATE_INTERVAL;
      this.updateLayer();
    }
    this.render();
  }

  render() {
    const { ctx, canvas, world, camera } = this;
    const w = canvas.width;
    const k = w / world.size;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.layer, 0, 0, w, w);

    for (const [, x, y] of world.global.st) {
      const r = (6.5 * TILE * k) * (1 + 0.15 * Math.sin(this.time * 9));
      ctx.strokeStyle = Math.floor(this.time * 6) % 2 ? '#ff2a1a' : '#ffd23c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x * k, y * k, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    this.pings = this.pings.filter((p) => this.time - p.at < 4);
    for (const p of this.pings) {
      const age = (this.time - p.at) % 1;
      const size = (14 - age * 11) * (w / 186);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.strokeRect(p.x * k - size / 2, p.y * k - size / 2, size, size);
    }
    const view = camera.view(0);
    ctx.strokeStyle = '#fff4d8';
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(view.x0 * k) + 0.5, Math.round(view.y0 * k) + 0.5, Math.round((view.x1 - view.x0) * k), Math.round((view.y1 - view.y0) * k));
  }

  /** World pixel under a mouse event. */
  toWorld(event) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * this.world.size;
    const y = ((event.clientY - rect.top) / rect.height) * this.world.size;
    return [Math.max(0, Math.min(this.world.size - 1, x)), Math.max(0, Math.min(this.world.size - 1, y))];
  }
}
