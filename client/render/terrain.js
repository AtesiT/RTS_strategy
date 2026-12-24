// Terrain layers: painted ground chunks, chunk composites with ore and scorch
// marks, ridge strips, and the standing props (rocks, cacti, ore mines).

import { TILE, TERRAIN } from '../../shared/constants.js';
import { hash2 } from '../../shared/rng.js';
import { createGroundPainter } from '../sprites/ground.js';
import { makeCanvas, spriteFromPixels } from '../sprites/atlas.js';

const CHUNK = 8; // tiles
const CHUNK_PX = CHUNK * TILE;
const MAX_REBUILDS_PER_FRAME = 6;

export class TerrainRenderer {
  constructor(world, atlas) {
    this.world = world;
    this.atlas = atlas;
    this.painter = createGroundPainter(world.map);
    this.cols = Math.ceil(world.n / CHUNK);
    this.ground = new Array(this.cols * this.cols).fill(null);
    this.composite = new Array(this.cols * this.cols).fill(null);
    this.dirty = new Uint8Array(this.cols * this.cols).fill(1);
    this.decals = Array.from({ length: this.cols * this.cols }, () => []);
    this.stripRows = [];
    this.props = []; // indexed by tile row: standing sprites
  }

  /** Paints the whole map (ridges, props, ground) so play never has to. */
  async prepare(onProgress) {
    const strips = this.painter.ridgeStrips();
    for (const s of strips) {
      const row = Math.floor(s.sortY / TILE);
      (this.stripRows[row] ||= []).push({ ...s, pixels: null, sprite: spriteFromPixels({ w: s.w, h: s.h, ox: 0, oy: 0, pixels: s.pixels }) });
    }
    this.buildProps();
    let lastYield = performance.now();
    for (let i = 0; i < this.ground.length; i++) {
      this.paintGround(i);
      if (performance.now() - lastYield > 40) {
        onProgress?.((i + 1) / this.ground.length);
        await new Promise((r) => setTimeout(r, 0));
        lastYield = performance.now();
      }
    }
    onProgress?.(1);
  }

  buildProps() {
    const { n, map } = this.world;
    this.props = Array.from({ length: n }, () => []);
    for (let ty = 0; ty < n; ty++) {
      for (let tx = 0; tx < n; tx++) {
        const t = map.tiles[ty * n + tx];
        if (t === TERRAIN.FOREST) {
          const h = hash2(tx, ty, 9);
          if (h < 0.35) continue;
          const x = tx * TILE + 12 + Math.floor(hash2(tx, ty, 8) * 7) - 3;
          const y = ty * TILE + 20;
          this.props[ty].push({ kind: 'tree', variant: Math.floor(h * 4), x, y, sortY: y + 2 });
          continue;
        }
        if (t !== TERRAIN.ROCK && t !== TERRAIN.CACTUS) continue;
        const h = hash2(tx, ty, 7);
        const x = tx * TILE + 12 + Math.floor(hash2(tx, ty, 8) * 5) - 2;
        const y = ty * TILE + 16;
        const kind = t === TERRAIN.ROCK ? 'rock' : 'cactus';
        this.props[ty].push({ kind, variant: Math.floor(h * (kind === 'rock' ? 4 : 3)), x, y, sortY: y + 2 });
      }
    }
    for (const f of map.fields) {
      const x = (f.x + 0.5) * TILE;
      const y = (f.y + 0.5) * TILE + 6;
      this.props[Math.floor(y / TILE)].push({ kind: 'mine', x, y, sortY: y + 4 });
    }
  }

  paintGround(i) {
    if (this.ground[i]) return this.ground[i];
    const x0 = (i % this.cols) * CHUNK_PX;
    const y0 = Math.floor(i / this.cols) * CHUNK_PX;
    const w = Math.min(CHUNK_PX, this.world.size - x0);
    const h = Math.min(CHUNK_PX, this.world.size - y0);
    const canvas = makeCanvas(w, h);
    const image = new ImageData(w, h);
    this.painter.paint(new Uint32Array(image.data.buffer), x0, y0, w, h);
    canvas.getContext('2d').putImageData(image, 0, 0);
    this.ground[i] = canvas;
    return canvas;
  }

  chunksFor(tx, ty, margin = 0) {
    const out = [];
    for (let cy = Math.floor((ty - margin) / CHUNK); cy <= Math.floor((ty + margin) / CHUNK); cy++) {
      for (let cx = Math.floor((tx - margin) / CHUNK); cx <= Math.floor((tx + margin) / CHUNK); cx++) {
        if (cx >= 0 && cy >= 0 && cx < this.cols && cy < this.cols) out.push(cy * this.cols + cx);
      }
    }
    return out;
  }

  oreChanged(indices) {
    const { n } = this.world;
    for (const i of indices) for (const c of this.chunksFor(i % n, Math.floor(i / n), 1)) this.dirty[c] = 1;
  }

  /** Bakes a mark (scorch, crater) centred at world pixel (x, y). */
  addDecal(sprite, x, y) {
    const r = Math.max(sprite.w, sprite.h) / TILE;
    for (const c of this.chunksFor(Math.floor(x / TILE), Math.floor(y / TILE), Math.ceil(r / 2))) {
      const list = this.decals[c];
      list.push({ sprite, x, y });
      if (list.length > 60) list.shift();
      this.dirty[c] = 1;
    }
  }

  /** Ground plus decals and ore; chunks with neither just use the ground. */
  rebuild(i) {
    const ground = this.ground[i];
    this.dirty[i] = 0;
    const x0 = (i % this.cols) * CHUNK_PX;
    const y0 = Math.floor(i / this.cols) * CHUNK_PX;
    const { n, ore } = this.world;
    const tx0 = x0 / TILE;
    const ty0 = y0 / TILE;
    const tiles = [];
    for (let ty = Math.max(0, ty0 - 1); ty <= Math.min(n - 1, ty0 + CHUNK); ty++) {
      for (let tx = Math.max(0, tx0 - 1); tx <= Math.min(n - 1, tx0 + CHUNK); tx++) if (ore[ty * n + tx]) tiles.push(tx, ty);
    }
    if (!tiles.length && !this.decals[i].length) {
      this.composite[i] = ground;
      return;
    }
    let canvas = this.composite[i];
    if (!canvas || canvas === ground) canvas = this.composite[i] = makeCanvas(ground.width, ground.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(ground, 0, 0);
    for (const d of this.decals[i]) ctx.drawImage(d.sprite.img, Math.round(d.x - d.sprite.ox - x0), Math.round(d.y - d.sprite.oy - y0));
    for (let k = 0; k < tiles.length; k += 2) {
      const tx = tiles[k];
      const ty = tiles[k + 1];
      const s = this.atlas.ore(ore[ty * n + tx], Math.floor(hash2(tx, ty, 11) * 4), this.world.res ? this.world.res[ty * n + tx] : 0);
      ctx.drawImage(s.img, tx * TILE + 12 - s.ox - x0, ty * TILE + 12 - s.oy - y0);
    }
  }

  draw(ctx, view, scale, offX, offY) {
    let rebuilt = 0;
    const cx0 = Math.max(0, Math.floor(view.x0 / CHUNK_PX));
    const cy0 = Math.max(0, Math.floor(view.y0 / CHUNK_PX));
    const cx1 = Math.min(this.cols - 1, Math.floor(view.x1 / CHUNK_PX));
    const cy1 = Math.min(this.cols - 1, Math.floor(view.y1 / CHUNK_PX));
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const i = cy * this.cols + cx;
        if (!this.composite[i] || (this.dirty[i] && rebuilt < MAX_REBUILDS_PER_FRAME)) {
          this.rebuild(i);
          rebuilt++;
        }
        const img = this.composite[i];
        const x = cx * CHUNK_PX;
        const y = cy * CHUNK_PX;
        const dx = Math.round(x * scale + offX);
        const dy = Math.round(y * scale + offY);
        ctx.drawImage(img, dx, dy, Math.round((x + img.width) * scale + offX) - dx, Math.round((y + img.height) * scale + offY) - dy);
      }
    }
  }

  /** Sorted-pass items (ridge strips and props) inside the view. */
  collect(view, add) {
    const r0 = Math.max(0, Math.floor(view.y0 / TILE) - 1);
    const r1 = Math.min(this.world.n - 1, Math.floor(view.y1 / TILE) + 2);
    for (let r = r0; r <= r1; r++) {
      for (const s of this.stripRows[r] || []) {
        if (s.x + s.w >= view.x0 && s.x <= view.x1) add(s.sortY, 'strip', s);
      }
      for (const p of this.props[r]) {
        if (p.x >= view.x0 - 40 && p.x <= view.x1 + 40) add(p.sortY, 'prop', p);
      }
    }
  }
}
