// Victory/defeat summary with Play Again and Return to Lobby.

import { PLAYER_COLORS } from '../../shared/constants.js';
import { C2S } from '../../shared/protocol.js';
import { el, formatTime } from './dom.js';

const COLUMNS = [
  ['unitsBuilt', 'Units built'], ['unitsLost', 'Units lost'], ['kills', 'Kills'],
  ['buildingsDestroyed', 'Buildings razed'], ['buildingsLost', 'Buildings lost'], ['earned', 'Credits mined'], ['score', 'Score'],
];

export class EndScreen {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this.element = el('div', { class: 'modal-backdrop hidden' });
    this.visible = false;
  }

  show(result, you) {
    this.visible = true;
    this.root.appendChild(this.element);
    this.element.classList.remove('hidden');
    this.element.textContent = '';
    const myTeam = result.players[you]?.team;
    const won = result.winner === myTeam;
    const title = result.winner === 0 ? 'Draw' : won ? 'Victory' : 'Defeat';
    this.app.audio.play(won ? 'victory' : 'defeat');
    this.again = el('button', { class: 'btn primary', onclick: () => this.app.net.send({ t: C2S.AGAIN }) }, 'Play Again');
    this.back = el('button', { class: 'btn', onclick: () => this.app.net.send({ t: C2S.TO_LOBBY }) }, 'Return to Lobby');
    this.note = el('span', { class: 'muted' });
    const rows = result.players.map((p, i) => el('tr', { class: i === you ? 'me' : '' },
      el('td', {}, el('span', { class: 'swatch', style: `background:${PLAYER_COLORS[p.color].hex}` }), ` ${p.name}${p.isBot ? ' (AI)' : ''}`),
      el('td', { text: String(p.team) }),
      COLUMNS.map(([key]) => el('td', { text: String(p.stats[key]) }))));
    this.element.appendChild(el('div', { class: 'panel modal' },
      el('div', { class: `banner ${won ? 'victory' : 'defeat'}`, text: title }),
      el('div', { class: 'muted', style: 'text-align:center', text: `Match time ${formatTime(result.time)} · ${result.winner ? `Team ${result.winner} wins` : 'Nobody survived'}` }),
      el('table', { class: 'score-table' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Commander'), el('th', {}, 'Team'), COLUMNS.map(([, label]) => el('th', { text: label })))),
        el('tbody', {}, rows)),
      el('div', { class: 'lobby-actions' }, this.note, this.back, this.again)));
    this.update(this.app.lobbyState);
  }

  update(lobby) {
    if (!this.visible || !lobby) return;
    const host = lobby.you.host;
    this.again.disabled = !host || lobby.state !== 'ended';
    this.note.textContent = host ? '' : 'The host can start a rematch';
  }

  hide() {
    this.visible = false;
    this.element.classList.add('hidden');
  }
}
