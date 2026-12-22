// Full-screen progress bar while sprites and terrain are generated.

import { el, setText } from './dom.js';

export class LoadingScreen {
  constructor(root) {
    this.fill = el('div', { class: 'loading-fill' });
    this.text = el('div', { class: 'muted' }, 'Deploying…');
    this.element = el('div', { class: 'loading' },
      el('div', { class: 'title' }, 'DUSTFRONT'),
      el('div', { class: 'loading-track' }, this.fill),
      this.text);
    root.appendChild(this.element);
  }

  progress(value, text) {
    this.fill.style.width = `${Math.round(value * 100)}%`;
    if (text) setText(this.text, text);
  }

  remove() {
    this.element.remove();
  }
}
