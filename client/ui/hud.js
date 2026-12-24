// Top bar: credits, power, superweapon clocks (visible to everyone), match
// timer, latency and sound/menu buttons.

import { PLAYER_COLORS, TICK_RATE } from '../../shared/constants.js';
import { el, formatTime, setText } from './dom.js';
import { audioControls } from './audio-controls.js';

export class Hud {
  constructor(viewport, game) {
    this.game = game;
    this.shownCredits = game.world.me.c;
    this.credits = el('span', { class: 'credits', title: 'Credits' });
    this.powerFill = el('div', { class: 'power-fill' });
    this.powerUse = el('div', { class: 'power-use' });
    this.powerText = el('span', { class: 'power-text mono' });
    this.power = el('div', { class: 'power', title: 'Power: supply / demand' },
      el('span', { class: 'muted', text: 'Power' }),
      el('div', { class: 'power-track' }, this.powerFill, this.powerUse),
      this.powerText);
    this.sw = el('div', { class: 'sw-timers' });
    this.timer = el('span', { class: 'timer', title: 'Match time' });
    this.ping = el('span', { class: 'muted mono' });
    this.audio = audioControls(game.audio);
    this.element = el('div', { class: 'topbar' },
      el('div', { class: 'panel stat-block' }, this.credits, this.power),
      this.sw,
      el('div', { class: 'panel top-buttons' },
        this.timer, this.ping, this.audio,
        el('button', { class: 'btn small', onclick: () => game.openMenu() }, 'Menu')));
    viewport.appendChild(this.element);
    this.swKey = '';
  }

  syncAudio() {
    this.audio.sync();
  }

  update() {
    const { world, app } = this.game;
    const target = world.me.c;
    this.shownCredits += (target - this.shownCredits) * 0.5;
    if (Math.abs(target - this.shownCredits) < 8) this.shownCredits = target;
    setText(this.credits, `$${Math.round(this.shownCredits)}`);

    const [produced, consumed] = world.me.p;
    const max = Math.max(100, produced, consumed);
    this.powerFill.style.width = `${(produced / max) * 100}%`;
    this.powerUse.style.left = `calc(${(consumed / max) * 100}% - 1px)`;
    this.power.classList.toggle('low', consumed > produced);
    setText(this.powerText, `${produced}/${consumed}`);

    setText(this.timer, formatTime(world.tick / TICK_RATE));
    setText(this.ping, app.net.latency === null ? '' : `${app.net.latency} ms`);
    this.updateSuperweapons();
  }

  updateSuperweapons() {
    const { world } = this.game;
    const { sw, st } = world.global;
    const key = JSON.stringify([sw, st.map(([o, , , s]) => [o, s])]);
    if (key === this.swKey) return;
    this.swKey = key;
    this.sw.textContent = '';
    for (const [owner, , , seconds] of st) {
      const player = world.players[owner];
      this.sw.appendChild(el('div', { class: 'panel sw-chip incoming' },
        `☢ NUCLEAR STRIKE INCOMING — ${player.name} — ${seconds}s`));
    }
    for (const [owner, left, ready, unpowered] of sw) {
      const player = world.players[owner];
      const name = owner === world.you ? 'Your missile' : `${player.name}${player.team === world.team ? ' (ally)' : ''}`;
      this.sw.appendChild(el('div', { class: `panel sw-chip${ready ? ' ready' : ''}` },
        el('span', { class: 'swatch', style: `background:${PLAYER_COLORS[player.color].hex}` }),
        el('span', { text: `☢ ${name}` }),
        el('span', { class: 'time', text: ready ? 'READY' : unpowered ? `${formatTime(left)} (no power)` : formatTime(left) })));
    }
  }
}
