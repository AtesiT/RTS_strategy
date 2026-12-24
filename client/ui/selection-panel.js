// Middle of the command bar: what is selected, its state, production queue and
// the commands that apply to it.

import { FLAG, ORDER_LABELS, PLAYER_COLORS } from '../../shared/constants.js';
import { UNITS } from '../../shared/data/units.js';
import { WEAPONS } from '../../shared/data/weapons.js';
import { typeFromCode, UPGRADES } from '../../shared/data/index.js';
import { CMD } from '../../shared/protocol.js';
import { renderIcon } from '../sprites/icons.js';
import { el, formatTime, setText } from './dom.js';

const MAX_CELLS = 48;
const WEAPON_NAMES = {
  rifle: 'Rifle (anti-infantry)', bazooka: 'Rockets (anti-armor)', mg: 'Machine gun', cannon: 'Tank cannon',
  howitzer: 'Siege howitzer', twinCannon: 'Twin cannons', turretGun: 'Heavy machine gun', turretMissile: 'Guided missiles',
};
const ARMOR = { infantry: 'Infantry', light: 'Light', heavy: 'Heavy', building: 'Structure' };
const PRODUCERS = new Set(['barracks', 'factory', 'refinery', 'airfield', 'port', 'specbarracks']);

const hpClass = (ratio) => (ratio > 0.66 ? 'hpbar' : ratio > 0.33 ? 'hpbar mid' : 'hpbar low');

function hpBar() {
  return el('div', { class: 'hpbar' }, el('i'));
}

function updateBar(bar, entity) {
  const ratio = Math.max(0, Math.min(1, entity.hp / entity.maxHp));
  const cls = hpClass(ratio);
  if (bar.dataset.cls !== cls) {
    bar.className = cls;
    bar.dataset.cls = cls;
  }
  const width = `${Math.round(ratio * 100)}%`;
  if (bar.firstChild.style.width !== width) bar.firstChild.style.width = width;
}

export class SelectionPanel {
  constructor(container, game) {
    this.container = container;
    this.game = game;
    this.signature = null;
    this.refreshers = [];
  }

  update() {
    const { selection, input } = this.game;
    const units = selection.units();
    const buildings = selection.buildings();
    const entities = [...units, ...buildings];
    const queues = this.game.world.me.q;
    const signature = `${entities.map((e) => `${e.id}${e.type}${e.owner}`).join(',')}|${input.mode?.type || ''}|${
      buildings.length === 1 ? (queues.find((q) => q[0] === buildings[0].id) || []).slice(2).join('.') : ''}|${
      buildings.some((b) => b.flags & FLAG.READY) ? 'ready' : ''}`;
    if (signature !== this.signature) {
      this.signature = signature;
      this.rebuild(entities);
    }
    for (const refresh of this.refreshers) refresh();
  }

  rebuild(entities) {
    this.refreshers = [];
    this.container.textContent = '';
    if (!entities.length) {
      this.container.append(el('div', { class: 'sel-info muted' },
        'Drag to select units. Right-click: move, attack, harvest or set a rally point. ',
        'Ctrl + right-click: attack-move. Ctrl + 1…9 saves a group. Press ? for all controls.'));
      return;
    }
    if (entities.length === 1) this.single(entities[0]);
    else this.group(entities);
    this.commands(entities);
  }

  color(e) {
    return this.game.world.players[e.owner].color;
  }

  single(entity) {
    const { world } = this.game;
    const id = entity.id;
    const get = () => world.units.get(id) || world.buildings.get(id);
    const icon = renderIcon(this.game.atlas, entity.type, this.color(entity), 72, 58);
    icon.className = 'sel-portrait';
    const player = world.players[entity.owner];
    const bar = hpBar();
    const hp = el('span', { class: 'mono' });
    const status = el('div');
    const info = el('div', { class: 'sel-info' },
      el('div', { class: 'sel-name' },
        el('span', { class: 'swatch', style: `background:${PLAYER_COLORS[player.color].hex}` }), ` ${entity.def.name}`),
      el('div', { class: 'muted', text: entity.owner === world.you ? 'Yours' : `${player.name} (${player.team === world.team ? 'ally' : 'enemy'})` }),
      bar,
      el('div', {}, hp),
      status);
    const weapon = WEAPONS[entity.def.weapon];
    const facts = [];
    if (weapon) facts.push(`${WEAPON_NAMES[entity.def.weapon]} · range ${weapon.range}`);
    if (entity.kind === 'unit') facts.push(`Armor: ${ARMOR[entity.def.armor]}`);
    else if (entity.def.power) facts.push(entity.def.power > 0 ? `Supplies ${entity.def.power} power` : `Uses ${-entity.def.power} power`);
    if (facts.length) info.append(el('div', { class: 'muted', text: facts.join(' · ') }));
    this.container.append(el('div', { class: 'sel-head' }, icon, info));

    const queueRow = el('div', { class: 'queue' });
    if (entity.kind === 'building' && entity.owner === world.you) {
      const queue = world.me.q.find((q) => q[0] === id);
      if (queue) {
        const [, , ...codes] = queue;
        codes.forEach((code, i) => {
          const type = typeFromCode(code);
          const cell = el('div', { class: 'sel-cell', title: `${UNITS[type].name} — click to cancel` },
            renderIcon(this.game.atlas, type, this.color(entity), 40, 34));
          if (i === 0) {
            const progress = el('div', { class: 'qprog' });
            cell.append(progress);
            this.refreshers.push(() => {
              const q = world.me.q.find((x) => x[0] === id);
              if (q) progress.style.width = `${q[1]}%`;
            });
          }
          cell.addEventListener('click', () => this.game.command({ c: CMD.CANCEL, type, at: id }));
          queueRow.append(cell);
        });
        this.container.append(queueRow);
      }
    }

    this.refreshers.push(() => {
      const e = get();
      if (!e) return;
      updateBar(bar, e);
      setText(hp, `${e.hp} / ${e.maxHp}`);
      setText(status, this.describe(e));
    });
  }

  describe(e) {
    const { world } = this.game;
    if (e.kind === 'unit') {
      if (e.team !== world.team) return '';
      let text = ORDER_LABELS[e.order] || 'Idle';
      if (e.type === 'harvester') text += ` · cargo ${e.cargo}%`;
      return text;
    }
    if (e.flags & FLAG.CONSTRUCTING) return `Under construction ${Math.round(e.progress * 100)}%`;
    if (e.type === 'silo') {
      const info = world.global.sw.find(([owner]) => owner === e.owner);
      if (e.flags & FLAG.READY) return 'Missile ready';
      if (info) return info[3] ? 'Charging paused: low power' : `Charging ${formatTime(info[1])}`;
    }
    if (e.flags & FLAG.UNPOWERED) return 'Low power';
    if (e.flags & FLAG.REPAIRING) return 'Repairing…';
    if (e.owner === world.you && PRODUCERS.has(e.type)) {
      return world.me.q.some((q) => q[0] === e.id) ? 'Training' : 'Right-click to set the rally point';
    }
    if (e.type === 'bunker') return `Garrison: ${e.aux || 0}/5 — infantry inside fire from cover`;
    if (e.type === 'lab' && e.owner === world.you) {
      return world.me.uq ? `Researching ${world.me.uq[0].replaceAll('_', ' ')}… ${world.me.uq[1]}%` : 'Research upgrades from the buttons below';
    }
    if (e.def.neutral) return e.owner === world.you ? 'Captured neutral site' : 'Neutral site — send an Engineer to capture';
    return 'Operational';
  }

  group(entities) {
    const { world, selection } = this.game;
    const header = el('div', { class: 'sel-name' });
    const grid = el('div', { class: 'sel-grid' });
    for (const entity of entities.slice(0, MAX_CELLS)) {
      const bar = hpBar();
      const cell = el('div', { class: 'sel-cell', title: entity.def.name },
        renderIcon(this.game.atlas, entity.type, this.color(entity), 40, 36), bar);
      cell.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (e.shiftKey) selection.toggle(entity.id);
        else if (e.ctrlKey) selection.set(entities.filter((x) => x.type === entity.type).map((x) => x.id));
        else selection.set([entity.id]);
      });
      grid.append(cell);
      this.refreshers.push(() => {
        const current = world.get(entity.id);
        if (current) updateBar(bar, current);
      });
    }
    if (entities.length > MAX_CELLS) grid.append(el('div', { class: 'muted', text: `+${entities.length - MAX_CELLS} more` }));
    header.textContent = `${entities.length} selected`;
    this.container.append(header, grid);
  }

  /** Research Lab: one-button upgrades with cost and progress (owner only). */
  researchButtons() {
    const { world, game } = this.game;
    const me = world.me;
    const general = world.myPlayer.general;
    const owned = new Set(me.up || []);
    const wrap = el('div', { class: 'research-row' });
    if (me.uq) {
      const up = UPGRADES[me.uq[0]];
      wrap.append(el('div', { class: 'muted', text: `Researching ${up?.name || me.uq[0]} — ${me.uq[1]}%` }));
      this.refreshers.push(() => {
        const q = world.me.uq;
        wrap.firstChild.textContent = q ? `Researching ${UPGRADES[q[0]]?.name || q[0]} — ${q[1]}%` : '';
      });
    }
    const options = Object.entries(UPGRADES)
      .map(([id, u]) => ({ id, ...u }))
      .filter((u) => !owned.has(u.id) && (!u.general || u.general === general))
      .sort((a, b) => a.cost - b.cost)
      .slice(0, 8);
    for (const up of options) {
      const busy = !!me.uq;
      const btn = el('button', {
        class: `btn small${busy ? '' : ''}`,
        disabled: busy || me.c < up.cost,
        title: `${up.desc || ''} Prerequisites: ${(up.requires || []).join(', ') || 'none'}`,
        onclick: () => {
          game.command({ c: CMD.RESEARCH, upgrade: up.id });
          game.audio.play('click');
        },
      }, `${up.name} $${up.cost}`);
      wrap.appendChild(btn);
    }
    this.container.append(wrap);
  }

  commands(entities) {
    const { world, input } = this.game;
    const own = entities.filter((e) => e.owner === world.you);
    if (!own.length) return;
    const units = own.filter((e) => e.kind === 'unit');
    const buildings = own.filter((e) => e.kind === 'building');
    const row = el('div', { class: 'commands' });
    const add = (key, label, fn, mode) => row.append(el('button', {
      class: `btn small${mode && input.mode?.type === mode ? ' active' : ''}`,
      onclick: () => {
        this.game.audio.play('click');
        fn();
      },
    }, el('kbd', { text: key }), label));
    const carriers = units.filter((u) => (u.def.transport || 0) > 0);
    const infantry = units.filter((u) => u.def.kind === 'infantry');
    if (units.length) {
      add('X', 'Stop', () => input.stop());
      add('F', 'Attack-move', () => input.setMode({ type: 'amove' }), 'amove');
      if (units.some((u) => u.def.deploysTo)) add('U', 'Deploy', () => input.deploy());
      if (units.some((u) => u.type === 'harvester')) add('Z', 'Return ore', () => input.returnCargo());
      if (carriers.length && infantry.length) {
        add('L', 'Load infantry', () => this.game.command({ c: CMD.LOAD, ids: infantry.map((u) => u.id), at: carriers[0].id }));
      }
      if (carriers.length) add('O', 'Unload', () => input.setMode({ type: 'unload' }), 'unload');
      if (infantry.length && !carriers.length) add('G', 'Garrison…', () => input.setMode({ type: 'garrison' }), 'garrison');
    }
    if (buildings.length) {
      const bunker = buildings.find((b) => (b.def.garrison || 0) > 0);
      if (bunker) add('K', 'Ungarrison', () => this.game.command({ c: CMD.UNGARRISON, at: bunker.id }));
      add('V', 'Sell', () => input.sell(), 'sell');
      add('B', 'Repair', () => input.repair(), 'repair');
      if (buildings.some((b) => PRODUCERS.has(b.type))) {
        add('C', 'Rally point', () => input.setMode({ type: 'rally' }), 'rally');
      }
      if (buildings.some((b) => b.type === 'silo' && b.flags & FLAG.READY)) add('N', 'Launch', () => this.game.targetNuke(), 'nuke');
    }
    this.container.append(row);
    if (buildings.some((b) => b.type === 'lab')) this.researchButtons();
  }
}
