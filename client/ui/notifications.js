// Toast messages and the in-game chat overlay.

import { C2S } from '../../shared/protocol.js';
import { el } from './dom.js';

const TOAST_TIME = 3600;

export class Notifications {
  constructor(viewport, game) {
    this.game = game;
    this.toasts = el('div', { class: 'toasts' });
    this.log = el('div');
    this.input = el('input', { class: 'field hidden', maxlength: '140', placeholder: 'Message (Enter to send, Esc to close)' });
    this.chat = el('div', { class: 'chat-overlay' }, this.log, this.input);
    viewport.append(this.toasts, this.chat);
    this.recent = new Map();
    this.timers = new Set();
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = this.input.value.trim();
        if (text) this.game.app.net.send({ t: C2S.CHAT, text });
        this.closeChat();
      } else if (e.key === 'Escape') this.closeChat();
    });
  }

  toast(text, kind = '') {
    const now = performance.now();
    if (now - (this.recent.get(text) || 0) < 2500) return;
    this.recent.set(text, now);
    const node = el('div', { class: `toast ${kind}`, text });
    this.toasts.append(node);
    while (this.toasts.children.length > 4) this.toasts.firstChild.remove();
    this.later(TOAST_TIME, () => node.remove());
  }

  chatLine(from, text) {
    const line = el('div', { class: 'line' }, el('b', { text: `${from}: ` }), text);
    this.log.append(line);
    while (this.log.children.length > 6) this.log.firstChild.remove();
    this.later(12000, () => line.remove());
  }

  openChat() {
    this.input.classList.remove('hidden');
    this.input.focus();
  }

  closeChat() {
    this.input.value = '';
    this.input.classList.add('hidden');
    this.input.blur();
  }

  later(ms, fn) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
  }

  destroy() {
    for (const id of this.timers) clearTimeout(id);
  }
}
