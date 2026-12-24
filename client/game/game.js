// One match on the client: builds the DOM, owns the world, renderer, input and
// HUD, and runs the frame loop.

import { TILE, FLAG } from '../../shared/constants.js';
import { C2S, CMD } from '../../shared/protocol.js';
import { BUILDINGS } from '../../shared/data/buildings.js';
import { World } from './world.js';
import { createEventHandler } from './events.js';
import { Camera } from '../render/camera.js';
import { TerrainRenderer } from '../render/terrain.js';
import { FogLayer } from '../render/fog.js';
import { Effects } from '../render/effects.js';
import { Renderer } from '../render/renderer.js';
import { Minimap } from '../render/minimap.js';
import { Selection } from '../input/selection.js';
import { Input } from '../input/input.js';
import { Hud } from '../ui/hud.js';
import { CommandBar } from '../ui/command-bar.js';
import { GeneralBar, AlliesPanel } from '../ui/general-bar.js';
import { SelectionPanel } from '../ui/selection-panel.js';
import { Notifications } from '../ui/notifications.js';
import { GameMenu } from '../ui/menu.js';
import { el } from '../ui/dom.js';

export class Game {
  constructor(root, app, start) {
    this.app = app;
    this.audio = app.audio;
    this.atlas = app.atlas;
    this.world = new World(start);
    this.world.onEvent = createEventHandler(this);
    this.camera = new Camera(this.world.size);
    this.selection = new Selection(this.world);
    this.markers = [];
    this.lastAlert = null;
    this.uiTimer = 0;
    this.running = false;
    this.ready = false;
    this.ended = false;
    this.destroyed = false;
    this.buildDom(root);
  }

  buildDom(root) {
    this.canvas = el('canvas', { tabindex: '0' });
    this.viewport = el('div', { class: 'viewport' }, this.canvas);
    this.minimapCanvas = el('canvas');
    this.selectionBox = el('div', { class: 'panel selection-box' });
    this.buildBox = el('div', { class: 'panel build-box' });
    this.alliesBox = el('div', { class: 'panel allies-box' });
    this.generalBarBox = el('div', { class: 'generalbar panel' });
    this.element = el('div', { class: 'game' },
      this.viewport,
      this.generalBarBox,
      el('div', { class: 'commandbar' },
        el('div', { class: 'panel minimap-box' }, this.minimapCanvas),
        this.buildBox,
        el('div', { class: 'right-col' }, this.selectionBox, this.alliesBox)));
    // HUD buttons and sliders give up focus so hotkeys keep working.
    this.element.addEventListener('click', (e) => e.target.closest?.('button, input[type=range]')?.blur());
    root.appendChild(this.element);
  }

  async load(loading) {
    loading.progress(0.02, 'Forging steel and concrete…');
    await this.atlas.prepare((p) => loading.progress(0.02 + p * 0.5, 'Forging steel and concrete…'));
    if (this.destroyed) return;
    this.terrain = new TerrainRenderer(this.world, this.atlas);
    const home = this.homePosition();
    await this.terrain.prepare((p) => loading.progress(0.52 + p * 0.46, 'Painting the desert…'));
    if (this.destroyed) return;

    this.fog = new FogLayer(this.world.n);
    this.effects = new Effects(this.atlas, this.terrain, this.camera);
    this.renderer = new Renderer(this.canvas, {
      world: this.world, atlas: this.atlas, camera: this.camera, terrain: this.terrain, fog: this.fog, effects: this.effects,
    });
    this.notifications = new Notifications(this.viewport, this);
    this.minimap = new Minimap(this.minimapCanvas, this.world, this.camera);
    this.hud = new Hud(this.viewport, this);
    this.commandBar = new CommandBar(this.buildBox, this);
    this.selectionPanel = new SelectionPanel(this.selectionBox, this);
    this.generalBar = new GeneralBar(this.generalBarBox, this);
    this.alliesPanel = new AlliesPanel(this.alliesBox, this);
    this.menu = new GameMenu(this.viewport, this);
    this.input = new Input(this);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.viewport);
    this.resize();
    this.camera.centerOn(...home);
    this.ready = true;
    this.audio.startAmbient();
    this.running = true;
    this.lastFrame = performance.now();
    requestAnimationFrame(this.loop);
    this.notify('Destroy every enemy building to win. Press ? for controls.', 'good');
  }

  homePosition() {
    const start = this.world.map.starts[this.world.players[this.world.you].start];
    return [(start.x + 0.5) * TILE, (start.y + 0.5) * TILE];
  }

  resize() {
    if (!this.renderer) return;
    const rect = this.viewport.getBoundingClientRect();
    this.renderer.resize(rect.width, rect.height, Math.min(2, window.devicePixelRatio || 1));
  }

  loop = (now) => {
    if (!this.running) return;
    const dt = Math.min(0.1, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    try {
      this.frame(dt);
    } catch (error) {
      console.error(error);
    }
    requestAnimationFrame(this.loop);
  };

  frame(dt) {
    const { world } = this;
    world.update(dt);
    this.selection.prune();
    this.input.update(dt);
    this.camera.update(dt);
    if (world.oreChanged.length) {
      this.terrain.oreChanged(world.oreChanged);
      world.oreChanged.length = 0;
    }
    if (world.fogDirty) {
      this.fog.update(world.visible, world.explored);
      world.fogDirty = false;
    }
    const view = this.camera.view(0);
    this.audio.setListener(this.camera.x, this.camera.y, Math.max(500, view.x1 - view.x0));
    this.effects.emit(dt, world, view);
    this.effects.update(dt, world);
    this.markers = this.markers.filter((m) => this.renderer.time - m.at < 0.55);
    this.renderer.render(this.renderState(), dt);
    this.minimap.update(dt);
    this.uiTimer -= dt;
    if (this.uiTimer <= 0) {
      this.uiTimer = 0.1;
      this.hud.update();
      this.commandBar.update();
      this.selectionPanel.update();
      this.generalBar?.update();
      this.alliesPanel?.update();
    }
  }

  renderState() {
    return {
      selection: this.selection.ids,
      hover: this.input.hoverId,
      markers: this.markers,
      placement: this.input.placement(),
      targeting: this.input.targetingPosition(),
      drag: this.input.dragRect(),
      showAllHealth: this.input.altHeld,
    };
  }

  /** Topmost unit or building under a world point. */
  entityAt(wx, wy) {
    let best = null;
    let bestY = -Infinity;
    for (const u of this.world.units.values()) {
      const cy = u.ry - (u.def.kind === 'infantry' ? 4 : 6);
      const r = Math.max(9, u.def.radius * TILE + 3);
      if (Math.abs(wx - u.rx) <= r && Math.abs(wy - cy) <= r && u.ry > bestY) {
        best = u;
        bestY = u.ry;
      }
    }
    if (best) return best;
    for (const list of [this.world.buildings, this.world.ghosts]) {
      for (const b of list.values()) {
        const x0 = b.tx * TILE;
        const y0 = b.ty * TILE - (b.w > 1 ? 14 : 8);
        if (wx >= x0 && wx < x0 + b.w * TILE && wy >= y0 && wy < (b.ty + b.h) * TILE) return b;
      }
    }
    return null;
  }

  command(cmd) {
    if (!this.ended) this.app.net.send({ t: C2S.CMD, c: cmd });
  }

  marker(x, y, color) {
    if (color) this.markers.push({ x, y, color, at: this.renderer.time });
  }

  notify(text, kind) {
    this.notifications?.toast(text, kind);
  }

  centerHome() {
    const yard = this.world.ownBuildings('cyard')[0] || this.world.ownBuildings()[0];
    this.camera.centerOn(...(yard ? [yard.x, yard.y] : this.homePosition()));
  }

  centerAlert() {
    if (this.lastAlert) this.camera.centerOn(...this.lastAlert);
    else this.centerHome();
  }

  centerOnEntities(ids) {
    let x = 0;
    let y = 0;
    let n = 0;
    for (const id of ids) {
      const e = this.world.get(id);
      if (!e) continue;
      x += e.kind === 'unit' ? e.rx : e.x;
      y += e.kind === 'unit' ? e.ry : e.y;
      n++;
    }
    if (n) this.camera.centerOn(x / n, y / n);
  }

  /** Enter superweapon targeting if a charged silo is available. */
  targetNuke() {
    const silo = this.world.ownBuildings('silo').find((b) => b.flags & FLAG.READY);
    if (silo) {
      this.input.setMode({ type: 'nuke' });
      this.notify('Choose a target for the nuclear strike (right-click to cancel)', 'alert');
    } else {
      this.notify(this.world.ownBuildings('silo').length ? 'The missile is still charging' : 'Build a Nuclear Silo first', 'alert');
      this.audio.play('error');
    }
  }

  /** Structure icon clicked: build it, or place it once it is ready. */
  buildStructure(type) {
    const def = BUILDINGS[type];
    const queue = this.world.me[def.category === 'defense' ? 'd' : 's'];
    if (queue && queue[0] === this.commandBar.code(type) && queue[2]) {
      this.input.setMode({ type: 'place', building: type });
      return;
    }
    this.command({ c: CMD.BUILD, type });
  }

  toggleMute() {
    this.audio.setMuted(!this.audio.muted);
    this.hud.syncAudio();
  }

  get menuOpen() {
    return this.menu?.open;
  }

  openMenu(help) {
    this.menu.show(help);
  }

  closeMenu() {
    this.menu.hide();
  }

  /** Ask the server to end the match and return everyone to the lobby (host, or anyone after the match). */
  toLobby() {
    this.app.net.send({ t: C2S.TO_LOBBY });
    this.menu?.hide();
  }

  surrender() {
    this.command({ c: CMD.SURRENDER });
    this.closeMenu();
  }

  finish() {
    this.ended = true;
    this.input?.setMode(null);
    this.closeMenu();
  }

  receive(message) {
    this.world.receive(message);
  }

  destroy() {
    this.destroyed = true;
    this.running = false;
    this.ready = false;
    this.input?.destroy();
    this.commandBar?.destroy();
    this.notifications?.destroy();
    this.observer?.disconnect();
    this.audio.stopAmbient();
    this.element.remove();
  }
}
