// Mouse and keyboard handling: camera control, selection, orders and the
// targeting modes (placement, attack-move, superweapon, sell, repair, rally).
// Keys are read by physical code so any keyboard layout works.

import { TILE, FLAG } from '../../shared/constants.js';
import { BUILDINGS } from '../../shared/data/buildings.js';
import { CMD } from '../../shared/protocol.js';
import { checkPlacement } from '../../shared/rules.js';
import { contextIntent, issueOrder } from '../game/orders.js';
import { cursorStyles } from '../sprites/cursors.js';

const PAN_SPEED = 950; // screen px per second
const EDGE = 6;
const BUILD_KEYS = ['KeyQ', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyG', 'KeyU', 'KeyI'];
const PAN_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const CURSOR_FOR = { attack: 'attack', amove: 'attack', capture: 'repair', repair: 'repair', harvest: 'harvest', return: 'harvest', move: 'move', rally: 'move' };

export class Input {
  constructor(game) {
    this.game = game;
    this.canvas = game.canvas;
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, clientX: 0, clientY: 0, onCanvas: false, inWindow: false };
    this.mode = null;
    this.drag = null;
    this.panning = null;
    this.minimapDrag = false;
    this.hoverId = 0;
    this.lastClick = { id: 0, at: 0 };
    this.lastGroup = { n: -1, at: 0 };
    this.placementCache = null;
    this.cursors = cursorStyles();
    this.listeners = [];
    this.bind();
  }

  on(target, type, fn, options) {
    target.addEventListener(type, fn, options);
    this.listeners.push(() => target.removeEventListener(type, fn, options));
  }

  bind() {
    const mini = this.game.minimapCanvas;
    this.on(this.canvas, 'mousedown', (e) => this.mouseDown(e));
    this.on(window, 'mousemove', (e) => this.mouseMove(e));
    this.on(window, 'mouseup', (e) => this.mouseUp(e));
    this.on(this.canvas, 'wheel', (e) => this.wheel(e), { passive: false });
    this.on(this.canvas, 'contextmenu', (e) => e.preventDefault());
    this.on(mini, 'contextmenu', (e) => e.preventDefault());
    this.on(mini, 'mousedown', (e) => this.minimapDown(e));
    this.on(window, 'keydown', (e) => this.keyDown(e));
    this.on(window, 'keyup', (e) => this.keys.delete(e.code));
    this.on(window, 'blur', () => this.keys.clear());
    this.on(document.documentElement, 'mouseleave', () => (this.mouse.inWindow = false));
    this.on(document.documentElement, 'mouseenter', () => (this.mouse.inWindow = true));
  }

  destroy() {
    for (const off of this.listeners) off();
  }

  get altHeld() {
    return this.keys.has('AltLeft') || this.keys.has('AltRight');
  }

  get world() {
    return this.game.world;
  }

  get selection() {
    return this.game.selection;
  }

  // ------------------------------------------------------------------ mouse

  updateMouse(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.mouse.x = e.clientX - rect.left;
    this.mouse.y = e.clientY - rect.top;
    this.mouse.clientX = e.clientX;
    this.mouse.clientY = e.clientY;
    this.mouse.onCanvas = e.target === this.canvas;
    this.mouse.inWindow = true;
  }

  worldPoint() {
    return this.game.camera.toWorld(this.mouse.x, this.mouse.y);
  }

  mouseDown(e) {
    this.updateMouse(e);
    e.preventDefault();
    this.canvas.focus?.();
    if (e.button === 1) {
      this.panning = { x: e.clientX, y: e.clientY };
      return;
    }
    const [wx, wy] = this.worldPoint();
    if (e.button === 2) {
      if (this.mode) this.setMode(null);
      else this.order(wx, wy, this.game.entityAt(wx, wy), e.shiftKey, e.ctrlKey || e.metaKey);
      return;
    }
    if (e.button !== 0) return;
    if (this.mode) {
      this.modeClick(wx, wy, e);
      return;
    }
    this.drag = { x0: this.mouse.x, y0: this.mouse.y, x1: this.mouse.x, y1: this.mouse.y };
  }

  mouseMove(e) {
    this.updateMouse(e);
    if (this.panning) {
      this.game.camera.pan(this.panning.x - e.clientX, this.panning.y - e.clientY);
      this.panning = { x: e.clientX, y: e.clientY };
    }
    if (this.drag) {
      this.drag.x1 = this.mouse.x;
      this.drag.y1 = this.mouse.y;
    }
    if (this.minimapDrag) this.game.camera.centerOn(...this.game.minimap.toWorld(e));
  }

  mouseUp(e) {
    if (e.button === 1) this.panning = null;
    if (e.button !== 0) return;
    this.minimapDrag = false;
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    if (Math.hypot(d.x1 - d.x0, d.y1 - d.y0) > 6) this.boxSelect(d, e.shiftKey);
    else this.clickSelect(e.shiftKey);
  }

  wheel(e) {
    e.preventDefault();
    this.updateMouse(e);
    const delta = e.deltaY * (e.deltaMode === 1 ? 30 : 1);
    this.game.camera.zoomAt(Math.exp(-delta * 0.0015), this.mouse.x, this.mouse.y);
  }

  minimapDown(e) {
    e.preventDefault();
    const [wx, wy] = this.game.minimap.toWorld(e);
    if (this.mode && e.button === 0) {
      this.modeClick(wx, wy, e);
      return;
    }
    if (e.button === 0) {
      this.minimapDrag = true;
      this.game.camera.centerOn(wx, wy);
    } else if (e.button === 2) {
      if (this.mode) this.setMode(null);
      else this.order(wx, wy, null, e.shiftKey, e.ctrlKey || e.metaKey);
    }
  }

  // ------------------------------------------------------------- selection

  clickSelect(additive) {
    const [wx, wy] = this.worldPoint();
    const e = this.game.entityAt(wx, wy);
    const now = performance.now();
    if (!e || e.ghost) {
      if (!additive) this.selection.clear();
      return;
    }
    const own = e.owner === this.world.you;
    const double = this.lastClick.id === e.id && now - this.lastClick.at < 350;
    this.lastClick = { id: e.id, at: now };
    if (double && own) {
      this.selectSameType(e);
      return;
    }
    if (additive && own && [...this.selection.ids].every((id) => this.world.get(id)?.owner === this.world.you)) this.selection.toggle(e.id);
    else this.selection.set([e.id]);
    if (own) this.game.audio.play(e.kind === 'unit' ? 'select' : 'click');
  }

  /** All own units of the clicked type that are on screen. */
  selectSameType(e) {
    const view = this.game.camera.view(0);
    const list = e.kind === 'unit' ? this.world.units.values() : this.world.buildings.values();
    const ids = [];
    for (const o of list) {
      if (o.owner !== this.world.you || o.type !== e.type) continue;
      const x = o.kind === 'unit' ? o.rx : o.x;
      const y = o.kind === 'unit' ? o.ry : o.y;
      if (x >= view.x0 && x <= view.x1 && y >= view.y0 && y <= view.y1) ids.push(o.id);
    }
    this.selection.set(ids);
    this.game.audio.play('select');
  }

  boxSelect(d, additive) {
    const cam = this.game.camera;
    const [ax, ay] = cam.toWorld(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1));
    const [bx, by] = cam.toWorld(Math.max(d.x0, d.x1), Math.max(d.y0, d.y1));
    let ids = [];
    for (const u of this.world.units.values()) {
      if (u.owner === this.world.you && u.rx >= ax - 6 && u.rx <= bx + 6 && u.ry - 4 >= ay - 6 && u.ry - 4 <= by + 6) ids.push(u.id);
    }
    if (!ids.length) {
      for (const b of this.world.buildings.values()) {
        const x0 = b.tx * TILE;
        const y0 = b.ty * TILE;
        if (b.owner === this.world.you && x0 < bx && x0 + b.w * TILE > ax && y0 < by && y0 + b.h * TILE > ay) ids.push(b.id);
      }
      ids = ids.slice(0, 1);
    }
    if (additive) this.selection.add(ids);
    else this.selection.set(ids);
    if (ids.length) this.game.audio.play('select');
  }

  // ----------------------------------------------------------------- orders

  order(wx, wy, target, queued, attackMove) {
    const intent = contextIntent(this.world, this.selection, target, wx, wy, attackMove);
    if (!intent) return;
    const color = issueOrder(this.game, intent, wx, wy, queued);
    this.game.marker(wx, wy, color);
    this.game.audio.play(intent.kind === 'rally' ? 'click' : 'ack');
  }

  setMode(mode) {
    this.mode = mode;
    this.placementCache = null;
    this.drag = null;
  }

  modeClick(wx, wy, e) {
    if (e.button !== 0) return;
    const { game, world } = this;
    switch (this.mode.type) {
      case 'place': {
        const p = this.placementAt(this.mode.building, wx, wy);
        if (!p.check.ok) {
          game.notify(p.check.reason || 'Cannot build there', 'alert');
          game.audio.play('error');
          return;
        }
        game.command({ c: CMD.PLACE, type: p.type, tx: p.tx, ty: p.ty });
        this.setMode(null);
        break;
      }
      case 'amove': {
        const units = this.selection.ownUnits();
        if (units.length) {
          game.marker(wx, wy, issueOrder(game, { kind: 'amove', units }, wx, wy, e.shiftKey));
          game.audio.play('ack');
        }
        this.setMode(null);
        break;
      }
      case 'nuke':
        game.command({ c: CMD.NUKE, x: wx / TILE, y: wy / TILE });
        game.audio.play('click');
        this.setMode(null);
        break;
      case 'ability':
        game.command({ c: CMD.ABILITY, skill: this.mode.skill, x: wx / TILE, y: wy / TILE });
        game.audio.play('click');
        this.setMode(null);
        break;
      case 'unload': {
        const carriers = this.selection.ownUnits().filter((u) => (u.def.transport || 0) > 0);
        if (carriers.length) {
          game.command({ c: CMD.UNLOAD, ids: carriers.map((u) => u.id), x: wx / TILE, y: wy / TILE });
          game.audio.play('ack');
        }
        this.setMode(null);
        break;
      }
      case 'garrison': {
        const target = game.entityAt(wx, wy);
        const infantry = this.selection.ownUnits().filter((u) => u.def.kind === 'infantry');
        if (target?.kind === 'building' && target.owner === world.you && (target.def.garrison || 0) > 0 && infantry.length) {
          game.command({ c: CMD.GARRISON, ids: infantry.map((u) => u.id), at: target.id });
          game.audio.play('ack');
        } else {
          game.notify('Click one of your Bunkers', 'alert');
          game.audio.play('error');
        }
        this.setMode(null);
        break;
      }
      case 'sell':
      case 'repair': {
        const target = game.entityAt(wx, wy);
        if (target?.kind === 'building' && target.owner === world.you) {
          game.command({ c: this.mode.type === 'sell' ? CMD.SELL : CMD.REPAIR, id: target.id });
          game.audio.play('click');
        }
        if (!e.shiftKey) this.setMode(null);
        break;
      }
      case 'rally': {
        const buildings = this.selection.ownBuildings();
        if (buildings.length) game.marker(wx, wy, issueOrder(game, { kind: 'rally', buildings }, wx, wy, false));
        this.setMode(null);
        break;
      }
      default:
        this.setMode(null);
    }
  }

  placementAt(type, wx, wy) {
    const [w, h] = BUILDINGS[type].size;
    const tx = Math.round(wx / TILE - w / 2);
    const ty = Math.round(wy / TILE - h / 2);
    const c = this.placementCache;
    if (c && c.type === type && c.tx === tx && c.ty === ty && c.tick === this.world.tick) return c;
    this.placementCache = { type, tx, ty, tick: this.world.tick, check: checkPlacement(type, tx, ty, this.world.placementWorld()) };
    return this.placementCache;
  }

  placement() {
    if (this.mode?.type !== 'place' || !this.mouse.onCanvas) return null;
    return this.placementAt(this.mode.building, ...this.worldPoint());
  }

  targetingPosition() {
    if (this.mode?.type !== 'nuke' || !this.mouse.onCanvas) return null;
    const [x, y] = this.worldPoint();
    return { x, y };
  }

  dragRect() {
    const d = this.drag;
    return d && Math.hypot(d.x1 - d.x0, d.y1 - d.y0) > 6 ? d : null;
  }

  // --------------------------------------------------------------- keyboard

  keyDown(e) {
    // Only text fields (chat) swallow keys; sliders and buttons do not.
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    const { code } = e;
    if (PAN_KEYS[code]) {
      this.keys.add(code);
      e.preventDefault();
      return;
    }
    this.keys.add(code);
    if (this.game.menuOpen) {
      if (code === 'Escape') this.game.closeMenu();
      return;
    }
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (digit) {
      e.preventDefault();
      this.controlGroup(Number(digit[1]), e);
      return;
    }
    if (e.ctrlKey || e.metaKey) return;
    if (code === 'Tab' || code === 'Space' || code === 'AltLeft' || code === 'AltRight') e.preventDefault();
    if (e.repeat) return;
    const buildSlot = BUILD_KEYS.indexOf(code);
    if (buildSlot >= 0) {
      this.game.commandBar.hotkey(buildSlot, e.shiftKey);
      return;
    }
    switch (code) {
      case 'Escape':
        if (this.mode) this.setMode(null);
        else if (this.selection.ids.size) this.selection.clear();
        else this.game.openMenu();
        break;
      case 'Enter':
        e.preventDefault();
        this.game.notifications.openChat();
        break;
      case 'Tab':
        this.game.commandBar.cycleTab(e.shiftKey ? -1 : 1);
        break;
      case 'KeyF':
        if (this.selection.ownUnits().length) this.setMode({ type: 'amove' });
        break;
      case 'KeyX':
        this.stop();
        break;
      case 'KeyU':
        this.deploy();
        break;
      case 'KeyZ':
        this.returnCargo();
        break;
      case 'KeyC':
        if (this.selection.ownBuildings().length) this.setMode({ type: 'rally' });
        break;
      case 'KeyV':
        this.sell();
        break;
      case 'KeyB':
        this.repair();
        break;
      case 'KeyN':
        this.game.targetNuke();
        break;
      case 'KeyH':
        this.game.centerHome();
        break;
      case 'Space':
        this.game.centerAlert();
        break;
      case 'KeyM':
        this.game.toggleMute();
        break;
      case 'F1':
      case 'Slash':
        e.preventDefault();
        this.game.openMenu(true);
        break;
      default:
        break;
    }
  }

  controlGroup(n, e) {
    const sel = this.selection;
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if (sel.assignGroup(n)) this.game.notify(`Group ${n} assigned`);
      return;
    }
    const ids = sel.group(n);
    if (!ids.length) return;
    if (e.shiftKey) {
      sel.add(ids);
      return;
    }
    const now = performance.now();
    const again = this.lastGroup.n === n && now - this.lastGroup.at < 450;
    this.lastGroup = { n, at: now };
    sel.set(ids);
    this.game.audio.play('select');
    if (again) this.game.centerOnEntities(ids);
  }

  stop() {
    const ids = this.selection.ownUnits().map((u) => u.id);
    if (ids.length) this.game.command({ c: CMD.STOP, ids });
  }

  deploy() {
    const mcv = this.selection.ownUnits().find((u) => u.def.deploysTo);
    if (mcv) this.game.command({ c: CMD.DEPLOY, id: mcv.id });
  }

  returnCargo() {
    const ids = this.selection.ownUnits().filter((u) => u.type === 'harvester').map((u) => u.id);
    if (ids.length) {
      this.game.command({ c: CMD.RETURN, ids });
      this.game.audio.play('ack');
    }
  }

  sell() {
    const buildings = this.selection.ownBuildings();
    if (!buildings.length) {
      this.setMode({ type: 'sell' });
      return;
    }
    for (const b of buildings) this.game.command({ c: CMD.SELL, id: b.id });
    this.selection.clear();
  }

  repair() {
    const buildings = this.selection.ownBuildings().filter((b) => b.hp < b.maxHp || b.flags & FLAG.REPAIRING);
    if (!buildings.length) {
      this.setMode({ type: 'repair' });
      return;
    }
    for (const b of buildings) this.game.command({ c: CMD.REPAIR, id: b.id });
  }

  // --------------------------------------------------------------- per frame

  update(dt) {
    let dx = 0;
    let dy = 0;
    for (const code of this.keys) {
      const dir = PAN_KEYS[code];
      if (dir) {
        dx += dir[0];
        dy += dir[1];
      }
    }
    const m = this.mouse;
    if (m.inWindow && !this.panning && !this.drag && !this.game.menuOpen && document.hasFocus()) {
      if (m.clientX <= EDGE) dx -= 1;
      if (m.clientX >= window.innerWidth - 1 - EDGE) dx += 1;
      if (m.clientY <= EDGE) dy -= 1;
      if (m.clientY >= window.innerHeight - 1 - EDGE) dy += 1;
    }
    if (dx || dy) {
      const speed = PAN_SPEED * (this.keys.has('ShiftLeft') ? 1.8 : 1) * dt;
      this.game.camera.pan(Math.sign(dx) * speed, Math.sign(dy) * speed);
    }
    this.updateHover();
  }

  updateHover() {
    let cursor = 'arrow';
    this.hoverId = 0;
    if (this.mouse.onCanvas) {
      const [wx, wy] = this.worldPoint();
      const target = this.game.entityAt(wx, wy);
      this.hoverId = target?.id || 0;
      if (this.mode) {
        cursor = { amove: 'attack', nuke: 'target', sell: 'sell', repair: 'repair', rally: 'move', place: 'arrow' }[this.mode.type];
        if (this.mode.type === 'place' && !this.world.me[BUILDINGS[this.mode.building].category === 'defense' ? 'd' : 's']?.[2]) this.setMode(null);
      } else {
        const intent = contextIntent(this.world, this.selection, target, wx, wy, this.keys.has('ControlLeft') || this.keys.has('ControlRight'));
        const own = target && !target.ghost && target.owner === this.world.you;
        if (own && !(intent && (intent.kind === 'return' || intent.kind === 'repair'))) cursor = 'select';
        else if (intent) {
          cursor = CURSOR_FOR[intent.kind] || 'arrow';
          if (intent.kind === 'move' && !this.world.passable(Math.floor(wx / TILE), Math.floor(wy / TILE)) && !target) cursor = 'invalid';
        } else if (target) cursor = 'select';
      }
    }
    const style = this.cursors[cursor];
    if (this.canvas.dataset.cursor !== cursor) {
      this.canvas.dataset.cursor = cursor;
      this.canvas.style.cursor = style;
    }
  }
}
