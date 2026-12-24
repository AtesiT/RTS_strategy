// In-game menu: controls help, sound and surrender. The match keeps running.

import { el } from './dom.js';
import { controlsTable } from './help.js';
import { audioControls } from './audio-controls.js';

export class GameMenu {
  constructor(viewport, game) {
    this.game = game;
    this.open = false;
    this.backdrop = el('div', { class: 'modal-backdrop hidden' });
    this.backdrop.addEventListener('mousedown', (e) => {
      if (e.target === this.backdrop) this.hide();
    });
    viewport.appendChild(this.backdrop);
  }

  show(help = false) {
    this.open = true;
    this.render(help, false);
    this.backdrop.classList.remove('hidden');
  }

  hide() {
    this.open = false;
    this.backdrop.classList.add('hidden');
  }

  render(help, confirm) {
    const audio = audioControls(this.game.audio, () => this.game.hud.syncAudio());
    const surrender = confirm
      ? el('button', { class: 'btn', onclick: () => this.game.surrender() }, 'Really surrender? Your base will be destroyed')
      : el('button', { class: 'btn', onclick: () => this.render(help, true) }, 'Surrender');
    this.backdrop.textContent = '';
    this.backdrop.appendChild(el('div', { class: 'panel modal' },
      el('h2', { text: 'Menu' }),
      el('div', { class: 'menu-list' },
        el('button', { class: 'btn primary', onclick: () => this.hide() }, 'Resume'),
        el('button', { class: 'btn', onclick: () => this.game.toLobby() }, 'Return to Lobby (host ends match)'),
        el('button', { class: 'btn', onclick: () => this.render(!help, false) }, help ? 'Hide controls' : 'Controls'),
        audio,
        surrender),
      help ? controlsTable() : null));
  }
}
