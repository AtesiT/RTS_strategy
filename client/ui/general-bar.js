// General bar (above the command bar): general identity, level/XP, pending
// skill choice, active ability buttons with cooldowns and research status.
// The allies panel (right column) shows allied credits and gifting.

import { TILE, XP_LEVELS, PLAYER_COLORS } from '../../shared/constants.js';
import { GENERALS, UPGRADES, skillById } from '../../shared/data/index.js';
import { CMD } from '../../shared/protocol.js';
import { el, setText } from './dom.js';

const TARGETED = new Set(['scan', 'barrage', 'emp', 'snipe', 'paradrop', 'landing']);

export class GeneralBar {
  constructor(container, game) {
    this.game = game;
    this.container = container;
    this.key = '';
    this.modal = null;
    container.appendChild(el('div', { class: 'genbar-inner' },
      this.identity = el('div', { class: 'gen-id' }),
      this.xpWrap = el('div', { class: 'gen-xp' },
        el('span', { class: 'gen-xp-label' }, 'XP'),
        el('div', { class: 'gen-xp-track' }, this.xpFill = el('i'))),
      this.chooseBtn = el('button', { class: 'btn small gen-choose hidden', onclick: () => this.openChooser() }, 'Choose promotion'),
      this.abilities = el('div', { class: 'gen-abilities' }),
      this.research = el('div', { class: 'gen-research muted' })));
    container.classList.add('generalbar');
  }

  update() {
    const { world } = this.game;
    const me = world.me;
    const myPlayer = world.myPlayer;
    const general = GENERALS[myPlayer.general] || GENERALS.tank;
    setText(this.identity, `${general.name} · Lv ${me.lvl || 1}`);
    const lvl = me.lvl || 1;
    const cur = XP_LEVELS[lvl - 1] || 0;
    const next = XP_LEVELS[lvl];
    const pct = next ? Math.min(100, Math.max(0, ((me.xp || 0) - cur) / (next - cur) * 100)) : 100;
    this.xpFill.style.width = `${pct}%`;
    this.xpWrap.title = next ? `Experience: ${Math.floor(me.xp || 0)} / ${next} to level ${lvl + 1}` : 'Maximum level';
    const pending = (me.pend || []).length;
    this.chooseBtn.classList.toggle('hidden', !pending);
    if (pending) setText(this.chooseBtn, `Choose promotion (${pending})`);

    // Research in progress.
    if (me.uq) {
      const up = UPGRADES[me.uq[0]];
      setText(this.research, `Researching: ${up?.name || me.uq[0]} ${me.uq[1]}%`);
    } else setText(this.research, '');

    // Rebuild ability buttons only when the owned set or cooldown second changes.
    const cds = Object.entries(me.cd || {}).map(([k, v]) => `${k}:${Math.ceil(v)}`).join(',');
    const key = `${(me.sk || []).join(',')}|${cds}`;
    if (key !== this.key) {
      this.key = key;
      this.rebuildAbilities();
    }
  }

  rebuildAbilities() {
    const { world, game } = this.game;
    const me = world.me;
    const myPlayer = world.myPlayer;
    this.abilities.textContent = '';
    for (const skillId of me.sk || []) {
      const skill = skillById(myPlayer.general, skillId);
      if (!skill?.ability) continue;
      const left = me.cd?.[skillId] || 0;
      const btn = el('button', {
        class: `btn small gen-ability${left > 0 ? ' cooling' : ''}`,
        title: `${skill.name} — ${skill.desc} (cooldown ${skill.ability.cooldown}s)`,
        disabled: left > 0,
        onclick: () => this.useAbility(skillId, skill),
      }, left > 0 ? `${skill.name} ${Math.ceil(left)}s` : skill.name);
      this.abilities.appendChild(btn);
    }
    void game;
  }

  useAbility(skillId, skill) {
    const { game, world } = this.game;
    game.audio.play('click');
    if (TARGETED.has(skill.ability.kind)) {
      game.input.setMode({ type: 'ability', skill: skillId });
      game.notify(`${skill.name}: choose a target (right-click to cancel)`, 'good');
      return;
    }
    if (skill.ability.kind === 'spawn_uav') {
      const cy = world.ownBuildings('cyard')[0] || world.ownBuildings()[0];
      if (cy) {
        game.command({ c: CMD.ABILITY, skill: skillId, x: cy.x / TILE, y: cy.y / TILE });
        return;
      }
    }
    game.command({ c: CMD.ABILITY, skill: skillId });
  }

  openChooser() {
    const { game, world } = this.game;
    const me = world.me;
    const group = me.pend?.[0];
    if (!group) return;
    const myPlayer = world.myPlayer;
    const level = me.lvl;
    const cards = group.map((skillId) => {
      const skill = skillById(myPlayer.general, skillId);
      if (!skill) return null;
      return el('button', {
        class: 'skill-card panel',
        onclick: () => {
          game.command({ c: CMD.CHOOSE_SKILL, skill: skillId });
          game.audio.play('skill');
          this.closeChooser();
        },
      },
        el('div', { class: 'skill-card-name', text: skill.name }),
        el('div', { class: 'skill-card-desc', text: skill.desc }),
        skill.ability ? el('div', { class: 'muted', text: `Active ability · ${skill.ability.cooldown}s cooldown` }) : null,
        skill.requiresBuilding ? el('div', { class: 'muted', text: `Requires a ${skill.requiresBuilding}` }) : null);
    }).filter(Boolean);
    this.modal = el('div', { class: 'modal-backdrop' },
      el('div', { class: 'modal panel skill-modal' },
        el('h2', {}, `Promotion — Level ${level}`),
        el('div', { class: 'muted', text: `Choose one ${level >= 5 ? 'ultimate' : 'enhancement'} for your ${GENERALS[myPlayer.general]?.name || 'general'}.` }),
        el('div', { class: 'skill-cards' }, cards),
        el('button', { class: 'btn small', onclick: () => this.closeChooser() }, 'Decide later')));
    game.element.appendChild(this.modal);
  }

  closeChooser() {
    this.modal?.remove();
    this.modal = null;
  }
}

/** Allied commanders with their credit balances and a gift form. */
export class AlliesPanel {
  constructor(container, game) {
    this.game = game;
    this.container = container;
    this.key = '';
    this.openFor = null;
    this.refreshers = [];
    container.appendChild(el('h2', {}, 'Allies'));
    this.rows = el('div', { class: 'ally-rows' });
    container.appendChild(this.rows);
  }

  update() {
    const { world } = this.game;
    const allies = world.me.ally || [];
    const key = allies.map((a) => a[0]).join(',') + `|${this.openFor}`;
    for (const refresh of this.refreshers) refresh();
    if (key === this.key) return;
    this.key = key;
    this.refreshers = [];
    this.rows.textContent = '';
    if (!allies.length) {
      this.rows.appendChild(el('div', { class: 'muted', text: 'No allies in this match.' }));
      return;
    }
    for (const [index] of allies) {
      const player = world.players[index];
      const credits = el('span', { class: 'ally-credits mono' });
      const row = el('div', { class: 'ally-row' },
        el('span', { class: 'swatch', style: `background:${PLAYER_COLORS[player.color].hex}` }),
        el('span', { class: 'ally-name', text: player.name }),
        credits,
        el('button', {
          class: 'btn small',
          onclick: () => {
            this.openFor = this.openFor === index ? null : index;
            this.key = '';
            this.game.audio.play('click');
          },
        }, 'Gift'));
      this.refreshers.push(() => {
        const a = (world.me.ally || []).find((x) => x[0] === index);
        setText(credits, a ? `$${a[1]}` : '');
      });
      this.rows.appendChild(row);
      if (this.openFor === index) this.rows.appendChild(this.giftForm(index));
    }
  }

  giftForm(index) {
    const { game } = this.game;
    const quick = (amount) => el('button', {
      class: 'btn small',
      onclick: () => {
        game.command({ c: CMD.GIFT, to: index, amount });
        game.audio.play('gift');
        this.openFor = null;
        this.key = '';
      },
    }, `$${amount}`);
    const input = el('input', { class: 'field ally-amount', placeholder: 'Custom', inputmode: 'numeric' });
    const send = el('button', {
      class: 'btn small primary',
      onclick: () => {
        const amount = Math.floor(Number(input.value));
        if (amount > 0) {
          game.command({ c: CMD.GIFT, to: index, amount });
          game.audio.play('gift');
          this.openFor = null;
          this.key = '';
        }
      },
    }, 'Send');
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send.click(); });
    return el('div', { class: 'gift-form' },
      el('span', { class: 'muted', text: 'Send:' }),
      quick(250), quick(500), quick(1000), input, send);
  }
}
