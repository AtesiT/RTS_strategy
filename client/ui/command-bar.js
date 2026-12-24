// Bottom-right build menu: category tabs, icon buttons with cost, progress,
// queue counts and prerequisites, plus hotkeys and tooltips.

import { BUILDINGS } from '../../shared/data/buildings.js';
import { UNITS } from '../../shared/data/units.js';
import { typeCode, GENERALS } from '../../shared/data/index.js';
import { missingRequirements } from '../../shared/rules.js';
import { CMD } from '../../shared/protocol.js';
import { renderIcon } from '../sprites/icons.js';
import { el, formatTime, setText } from './dom.js';

export const TABS = [
  { id: 'structures', label: 'Build', items: ['power', 'refinery', 'barracks', 'factory', 'tech', 'lab', 'airfield', 'port'] },
  { id: 'defense', label: 'Defense', items: ['turret', 'missile', 'bunker'] },
  { id: 'infantry', label: 'Infantry', items: ['rifle', 'rocket', 'engineer', 'sniper', 'guardsman', 'ghost'] },
  { id: 'vehicles', label: 'Vehicles', items: ['harvester', 'apc', 'buggy', 'tank', 'panther', 'artillery', 'heavy', 'mcv'] },
  { id: 'air', label: 'Air', items: ['heli', 'jet', 'bomber', 'uav'] },
  { id: 'naval', label: 'Naval', items: ['gunboat', 'destroyer', 'amphib'] },
  { id: 'special', label: 'Nuke', items: ['nuke'] },
];
export const BUILD_KEY_LABELS = ['Q', 'E', 'R', 'T', 'Y', 'G', 'U', 'I'];
const PRODUCER_TAB = {
  cyard: 'structures', lab: 'structures', barracks: 'infantry', specbarracks: 'infantry', muster: 'infantry',
  blacksite: 'infantry', factory: 'vehicles', refinery: 'vehicles', foundry: 'vehicles',
  airfield: 'air', port: 'naval', fleetcommand: 'naval', bunker: 'defense', silo: 'special',
};
const NUKE = { name: 'Nuclear Strike', desc: 'Launch the missile at any point on the map. Everyone is warned 10 s before impact.' };

const defFor = (type) => (type === 'nuke' ? NUKE : BUILDINGS[type] || UNITS[type]);
const names = (types) => types.map((t) => BUILDINGS[t].name).join(', ');

export class CommandBar {
  constructor(container, game) {
    this.game = game;
    this.tab = 'structures';
    this.selectionVersion = -1;
    this.tabs = TABS.map((tab) => el('button', {
      class: 'btn small', title: `${tab.label} (Tab cycles)`,
      onclick: () => {
        this.game.audio.play('click');
        this.setTab(tab.id);
      },
    }, tab.label));
    this.grid = el('div', { class: 'build-grid' });
    this.tooltip = el('div', { class: 'panel tooltip hidden' });
    document.body.appendChild(this.tooltip);
    container.append(el('div', { class: 'tabs' }, this.tabs), this.grid);
    this.buttons = [];
    this.hovered = null;
    this.setTab('structures');
  }

  code(type) {
    return typeCode(type);
  }

  setTab(id) {
    this.tab = id;
    this.tabs.forEach((b, i) => b.classList.toggle('active', TABS[i].id === id));
    this.grid.textContent = '';
    this.hideTooltip();
    const color = this.game.world.myPlayer.color;
    this.buttons = TABS.find((t) => t.id === id).items.map((type, slot) => {
      const def = defFor(type);
      const canvas = renderIcon(this.game.atlas, type, color, 124, 72);
      const progress = el('div', { class: 'progress' });
      const status = el('div', { class: 'status' });
      const count = el('div', { class: 'count' });
      const button = el('div', { class: 'build-btn', 'data-type': type },
        canvas, progress,
        el('span', { class: 'key' }, BUILD_KEY_LABELS[slot]),
        def.cost ? el('span', { class: 'cost' }, `$${def.cost}`) : null,
        el('span', { class: 'label' }, def.name),
        count, status);
      button.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (e.button === 0) this.activate(type, e.shiftKey);
        else if (e.button === 2) this.cancel(type);
      });
      button.addEventListener('contextmenu', (e) => e.preventDefault());
      button.addEventListener('mouseenter', () => this.showTooltip(type, slot, button));
      button.addEventListener('mouseleave', () => this.hideTooltip());
      this.grid.appendChild(button);
      return { type, button, progress, status, count, last: '' };
    });
    this.update();
  }

  cycleTab(step) {
    const i = TABS.findIndex((t) => t.id === this.tab);
    this.setTab(TABS[(i + step + TABS.length) % TABS.length].id);
  }

  hotkey(slot, shift) {
    const item = this.buttons[slot];
    if (item) this.activate(item.type, shift);
  }

  /** Everything needed to draw one button. */
  stateOf(type) {
    const { world } = this.game;
    const owned = world.ownedTypes();
    const me = world.me;
    const state = { locked: '', progress: null, ready: false, count: 0, text: '', poor: false };
    if (type === 'nuke') {
      const mine = world.global.sw.filter(([owner]) => owner === world.you);
      if (!mine.length) state.locked = 'Requires a Nuclear Silo';
      else if (mine.some((s) => s[2])) {
        state.ready = true;
        state.text = 'LAUNCH';
      } else {
        const best = mine.reduce((a, b) => (b[1] < a[1] ? b : a));
        state.progress = 100 - (best[1] / world.config.superweaponTime) * 100;
        state.text = best[3] ? 'NO POWER' : formatTime(best[1]);
      }
      return state;
    }
    const code = typeCode(type);
    const myGeneral = world.myPlayer.general;
    if (BUILDINGS[type]) {
      const def = BUILDINGS[type];
      if (def.general && def.general !== myGeneral) state.locked = `${GENERALS[def.general].name} only`;
      const queue = def.category === 'defense' ? me.d : me.s;
      const missing = missingRequirements(def, owned);
      if (!owned.has('cyard')) state.locked = 'Requires a Construction Yard';
      else if (missing.length) state.locked = `Requires ${names(missing)}`;
      if (queue && queue[0] === code) {
        state.progress = queue[1];
        state.ready = queue[2] === 1;
        state.text = state.ready ? 'READY' : me.st ? 'ON HOLD' : '';
      }
      state.poor = me.c < def.cost;
      return state;
    }
    const def = UNITS[type];
    if (def.general && def.general !== myGeneral) state.locked = `${GENERALS[def.general].name} only`;
    const missing = missingRequirements(def, owned).filter((r) => !(def.altProducer && r === def.producer));
    const hasProducer = owned.has(def.producer) || (def.altProducer && owned.has(def.altProducer));
    if (!state.locked && !hasProducer) state.locked = `Requires ${names([def.producer, ...missing.filter((r) => r !== def.producer)])}`;
    else if (!state.locked && missing.length) state.locked = `Requires ${names(missing)}`;
    // Bug fix: with a producer selected, show ITS queue and progress only —
    // never an aggregate across buildings. Without a selection, counts are
    // totalled across producers but progress follows the default producer.
    const selected = this.game.selection.ownBuildings()
      .find((b) => b.type === def.producer || b.type === def.altProducer);
    for (const [bid, progress, ...queue] of me.q) {
      if (selected && bid !== selected.id) continue;
      state.count += queue.filter((c) => c === code).length;
      if (queue[0] === code) state.progress = Math.max(state.progress ?? 0, progress);
    }
    state.poor = me.c < def.cost;
    return state;
  }

  activate(type, shift) {
    const { game } = this;
    const state = this.stateOf(type);
    if (state.locked && !(state.progress !== null || state.ready)) {
      game.notify(state.locked, 'alert');
      game.audio.play('error');
      return;
    }
    game.audio.play('click');
    if (type === 'nuke') {
      game.targetNuke();
      return;
    }
    if (BUILDINGS[type]) {
      const queue = BUILDINGS[type].category === 'defense' ? game.world.me.d : game.world.me.s;
      if (queue && queue[0] !== typeCode(type)) {
        game.notify('Finish or cancel the current construction first', 'alert');
        return;
      }
      game.buildStructure(type);
      return;
    }
    const times = shift ? 5 : 1;
    const selected = game.selection.ownBuildings().find((b) => b.type === UNITS[type].producer || b.type === UNITS[type].altProducer);
    for (let i = 0; i < times; i++) game.command({ c: CMD.TRAIN, type, at: selected?.id });
  }

  cancel(type) {
    if (type === 'nuke') return;
    this.game.audio.play('click');
    this.game.command({ c: CMD.CANCEL, type });
  }

  update() {
    const { selection } = this.game;
    if (selection.version !== this.selectionVersion) {
      this.selectionVersion = selection.version;
      const buildings = selection.ownBuildings();
      const tab = buildings.length === 1 && !selection.ownUnits().length && PRODUCER_TAB[buildings[0].type];
      if (tab && tab !== this.tab) {
        this.setTab(tab);
        return;
      }
    }
    for (const item of this.buttons) {
      const state = this.stateOf(item.type);
      const signature = JSON.stringify(state);
      if (signature === item.last) continue;
      item.last = signature;
      const { button, progress, status, count } = item;
      button.classList.toggle('locked', !!state.locked && state.progress === null);
      button.classList.toggle('ready', state.ready);
      button.classList.toggle('poor', state.poor);
      progress.style.background = state.progress === null || state.ready
        ? 'none'
        : `conic-gradient(transparent ${state.progress}%, rgba(10,6,3,0.68) ${state.progress}%)`;
      setText(status, state.text || (state.progress !== null ? `${Math.floor(state.progress)}%` : ''));
      setText(count, state.count > 1 ? String(state.count) : state.count === 1 && state.progress === null ? '1' : '');
      if (this.hovered?.type === item.type) this.fillTooltip(item.type, this.hovered.slot);
    }
    // Highlight tabs holding a finished structure or a charged missile.
    this.tabs.forEach((button, i) => {
      const ready = TABS[i].items.some((type) => this.stateOf(type).ready);
      const label = ready ? `${TABS[i].label} ●` : TABS[i].label;
      setText(button, label);
    });
  }

  fillTooltip(type, slot) {
    const def = defFor(type);
    const state = this.stateOf(type);
    this.tooltip.textContent = '';
    const lines = [el('div', {}, el('b', { text: def.name }), ` [${BUILD_KEY_LABELS[slot]}]`)];
    if (def.cost) lines.push(el('div', { class: 'muted', text: `Cost $${def.cost} · Build time ${def.time}s` }));
    lines.push(el('div', { text: def.desc }));
    if (def.power) lines.push(el('div', { class: 'muted', text: def.power > 0 ? `Power +${def.power}` : `Power ${def.power}` }));
    if (state.locked) lines.push(el('div', { class: 'req', text: state.locked }));
    if (BUILDINGS[type]) lines.push(el('div', { class: 'muted', text: 'Right-click cancels (full refund)' }));
    else if (type !== 'nuke') lines.push(el('div', { class: 'muted', text: 'Shift: queue 5 · Right-click: cancel' }));
    this.tooltip.append(...lines);
  }

  showTooltip(type, slot, button) {
    this.hovered = { type, slot };
    this.fillTooltip(type, slot);
    this.tooltip.classList.remove('hidden');
    const rect = button.getBoundingClientRect();
    const box = this.tooltip.getBoundingClientRect();
    this.tooltip.style.left = `${Math.max(4, Math.min(window.innerWidth - box.width - 4, rect.left + rect.width / 2 - box.width / 2))}px`;
    this.tooltip.style.top = `${Math.max(4, rect.top - box.height - 8)}px`;
  }

  hideTooltip() {
    this.hovered = null;
    this.tooltip.classList.add('hidden');
  }

  destroy() {
    this.tooltip.remove();
  }
}
