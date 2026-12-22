// Lobby screen: seats, host settings, map preview, invite links and chat.

import { C2S } from '../../shared/protocol.js';
import { MAX_BOTS, CREDIT_OPTIONS, SUPERWEAPON, PLAYER_COLORS, TERRAIN } from '../../shared/constants.js';
import { TEAM_PRESETS, BOT_NAMES, buildSeats, assignStarts } from '../../shared/teams.js';
import { generateMap } from '../../shared/mapgen.js';
import { encodeRoomCode, addressToUrl } from '../../shared/roomcode.js';
import { el, copyText, setText } from './dom.js';
import { audioControls } from './audio-controls.js';

const NAME_KEY = 'dustfront.name';
const DIFFICULTIES = [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']];
const PREVIEW_RGB = {
  [TERRAIN.SAND]: '#c7a36c', [TERRAIN.DUNE]: '#d6b478', [TERRAIN.CRACKED]: '#ac8962', [TERRAIN.GRAVEL]: '#a08862',
  [TERRAIN.RIDGE]: '#69482f', [TERRAIN.ROCK]: '#80644c', [TERRAIN.CACTUS]: '#6a803c', [TERRAIN.MINE]: '#eca820',
};

const swatch = (color) => el('span', { class: 'swatch', style: `background:${PLAYER_COLORS[color].hex}` });

function loadName() {
  try {
    return localStorage.getItem(NAME_KEY) || '';
  } catch {
    return '';
  }
}

export class LobbyScreen {
  constructor(root, app) {
    this.app = app;
    this.msg = null;
    this.server = null;
    this.previewKey = '';
    this.build();
    root.appendChild(this.element);
  }

  playerName() {
    return this.nameInput.value.trim();
  }

  build() {
    this.nameInput = el('input', { class: 'field', maxlength: '16', placeholder: 'Your name', value: loadName() });
    this.nameInput.addEventListener('change', () => {
      const name = this.nameInput.value.trim();
      try {
        localStorage.setItem(NAME_KEY, name);
      } catch { /* storage disabled */ }
      this.app.net.name = name;
      this.send({ t: C2S.NAME, name });
    });
    this.dot = el('span', { class: 'dot' });
    this.connText = el('span', { class: 'muted' }, 'Connecting…');
    this.banner = el('div', { class: 'notice' });
    this.seats = el('div');
    this.settings = el('div');
    this.preview = el('canvas', { width: '256', height: '256' });
    this.reroll = el('button', { class: 'btn small', onclick: () => this.configure({ reseed: true }) }, 'New map');
    this.invite = el('div', { class: 'panel invite' });
    this.chatLog = el('div', { class: 'chat-log' });
    this.chatInput = el('input', { class: 'field', maxlength: '140', placeholder: 'Say something and press Enter…' });
    this.chatInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const text = this.chatInput.value.trim();
      if (text) this.send({ t: C2S.CHAT, text });
      this.chatInput.value = '';
    });
    this.hint = el('span', { class: 'muted' });
    this.readyButton = el('button', { class: 'btn primary', onclick: () => this.toggleReady() }, 'Ready');
    this.startButton = el('button', { class: 'btn primary', onclick: () => this.start() }, 'Start Match');

    this.element = el('div', { class: 'lobby hidden' },
      el('div', { class: 'lobby-inner' },
        el('div', { class: 'title-row' },
          el('div', {},
            el('div', { class: 'title' }, 'DUSTFRONT'),
            el('div', { class: 'subtitle' }, 'Desert real-time strategy · LAN co-op vs bots')),
          el('div', { class: 'row' },
            el('div', { class: 'conn' }, this.dot, this.connText),
            audioControls(this.app.audio))),
        this.banner,
        el('div', { class: 'lobby-grid' },
          el('div', { class: 'panel' },
            el('h2', {}, 'Commanders'),
            el('div', { class: 'row', style: 'margin-bottom:10px' }, el('span', { class: 'muted' }, 'Name'), this.nameInput),
            this.seats),
          el('div', { class: 'panel' }, el('h2', {}, 'Match settings'), this.settings),
          el('div', { class: 'panel' },
            el('div', { class: 'row spread' }, el('h2', {}, 'Battlefield'), this.reroll),
            el('div', { class: 'map-preview' }, this.preview))),
        el('div', { class: 'lobby-row' },
          this.invite,
          el('div', { class: 'panel chat-panel' }, el('h2', {}, 'Comms'), this.chatLog, this.chatInput)),
        el('div', { class: 'lobby-actions' }, this.hint, this.readyButton, this.startButton)));
    this.renderInvite();
  }

  send(msg) {
    this.app.net.send(msg);
  }

  configure(patch) {
    this.app.audio.play('click');
    this.send({ t: C2S.CONFIG, patch });
  }

  toggleReady() {
    this.app.audio.unlock();
    this.app.audio.play('click');
    const me = this.msg?.players.find((p) => p.id === this.msg.you.id);
    this.send({ t: C2S.READY, ready: !me?.ready });
  }

  start() {
    this.app.audio.unlock();
    this.app.audio.play('complete');
    this.send({ t: C2S.START });
  }

  show() {
    this.element.classList.remove('hidden');
  }

  hide() {
    this.element.classList.add('hidden');
  }

  setStatus(online) {
    this.dot.classList.toggle('online', online);
    setText(this.connText, online ? 'Connected to server' : 'Disconnected — retrying…');
    this.startButton.disabled = !online;
  }

  setLatency(ms) {
    if (this.dot.classList.contains('online')) setText(this.connText, ms === null ? 'Connected to server' : `Connected · ${ms} ms`);
  }

  setServer(server) {
    this.server = server;
    this.renderInvite();
  }

  addChat(from, text) {
    this.chatLog.appendChild(el('div', {}, el('b', { text: `${from}: ` }), text));
    while (this.chatLog.children.length > 40) this.chatLog.firstChild.remove();
    this.chatLog.scrollTop = this.chatLog.scrollHeight;
  }

  showError(text) {
    setText(this.banner, text);
  }

  // ----------------------------------------------------------------- render

  update(msg) {
    this.msg = msg;
    const me = msg.players.find((p) => p.id === msg.you.id);
    if (me && document.activeElement !== this.nameInput) this.nameInput.value = me.name;
    this.renderSeats(msg);
    this.renderSettings(msg);
    this.renderPreview(msg);
    this.renderActions(msg);
  }

  renderActions(msg) {
    const host = msg.you.host;
    const seated = msg.you.seat !== null;
    const playing = msg.state === 'playing';
    const me = msg.players.find((p) => p.id === msg.you.id);
    const waitingFor = msg.players.filter((p) => !p.host && !p.ready);
    this.readyButton.classList.toggle('hidden', host || !seated);
    this.readyButton.textContent = me?.ready ? 'Not ready' : 'Ready';
    this.startButton.classList.toggle('hidden', !host);
    this.startButton.disabled = playing || waitingFor.length > 0;
    this.reroll.disabled = !host || playing;
    const seats = buildSeats(msg.config, msg.players.length ? msg.players : [{ name: '' }]);
    const oneSided = new Set(seats.map((s) => s.team)).size < 2;
    if (oneSided && seats.length > 1) this.startButton.disabled = true;
    let hint = '';
    if (playing) hint = 'A match is in progress.';
    else if (oneSided && seats.length > 1) hint = 'Everyone is on the same team: pick at least two teams.';
    else if (oneSided) hint = 'No opponents: this will be a sandbox game.';
    else if (host) hint = waitingFor.length ? `Waiting for ${waitingFor[0].name} to be ready…` : msg.players.length < 2 ? 'You can start alone, or invite a second commander.' : 'Everyone is ready.';
    else if (seated) hint = me?.ready ? 'Waiting for the host to start…' : 'Press Ready when you are set.';
    setText(this.hint, hint);
    let banner = '';
    if (!seated) banner = 'Both command seats are taken. You will get one when a commander leaves.';
    else if (playing) banner = 'A match is being played on this server. You can join the next one.';
    setText(this.banner, banner);
  }

  renderSeats(msg) {
    const { config } = msg;
    const host = msg.you.host;
    this.seats.textContent = '';
    for (let seat = 0; seat < 2; seat++) {
      const player = msg.players.find((p) => p.seat === seat);
      if (!player) {
        this.seats.appendChild(el('div', { class: 'seat' }, swatch(seat),
          el('span', { class: 'who muted' }, 'Open — a second commander can join by address')));
        continue;
      }
      this.seats.appendChild(el('div', { class: 'seat' }, swatch(seat),
        el('span', { class: 'who', text: player.id === msg.you.id ? `${player.name} (you)` : player.name }),
        player.host ? el('span', { class: 'tag host' }, 'Host') : el('span', { class: player.ready ? 'tag ready' : 'tag' }, player.ready ? 'Ready' : 'Not ready'),
        this.teamSelect('humans', seat, config, host)));
    }
    for (let i = 0; i < config.bots; i++) {
      this.seats.appendChild(el('div', { class: 'seat' }, swatch(2 + i),
        el('span', { class: 'who', text: BOT_NAMES[i] }),
        el('span', { class: 'tag' }, 'AI'),
        this.teamSelect('bots', i, config, host)));
    }
  }

  teamSelect(kind, index, config, host) {
    const select = el('select', { class: 'field', disabled: !host, title: 'Team' },
      [1, 2, 3, 4].map((t) => el('option', { value: String(t) }, `Team ${t}`)));
    select.value = String(config.teams[kind][index]);
    select.addEventListener('change', () => this.configure({ team: { kind, index, team: Number(select.value) } }));
    return select;
  }

  renderSettings(msg) {
    const { config } = msg;
    const host = msg.you.host && msg.state !== 'playing';
    const row = (label, options, current, patch) => el('div', { class: 'setting' },
      el('label', {}, label),
      el('div', { class: 'segmented' }, options.map(([value, text]) => el('button', {
        class: `btn${value === current ? ' active' : ''}`,
        disabled: !host,
        onclick: () => this.configure(patch(value)),
      }, text))));
    this.settings.textContent = '';
    this.settings.append(
      row('AI bots', Array.from({ length: MAX_BOTS + 1 }, (_, i) => [i, String(i)]), config.bots, (v) => ({ bots: v })),
      row('Difficulty', DIFFICULTIES, config.difficulty, (v) => ({ difficulty: v })),
      row('Teams', TEAM_PRESETS.filter((p) => p.id !== 'custom').map((p) => [p.id, { hvb: 'Humans vs bots', ffa: 'Free-for-all', coop: 'Co-op + wingman' }[p.id]]), config.preset, (v) => ({ preset: v })),
      row('Credits', CREDIT_OPTIONS.map((v) => [v, `$${v}`]), config.startCredits, (v) => ({ startCredits: v })),
      row('Nuke charge', SUPERWEAPON.chargeOptions.map((v) => [v, `${v / 60} min`]), config.superweaponTime, (v) => ({ superweaponTime: v })),
      el('div', { class: 'muted', style: 'font-size:12px;line-height:1.5' },
        config.preset === 'custom' ? 'Custom teams: players with the same team number are allies.'
          : config.preset === 'ffa' ? 'Each commander fights alone; the bots stay allied.'
            : config.preset === 'coop' ? 'You (and your friend) get one AI wingman.'
              : 'All humans against all bots.',
        ' Allies share vision.'));
  }

  renderPreview(msg) {
    const { config } = msg;
    const humans = msg.players.length ? msg.players : [{ name: 'You' }];
    const seats = buildSeats(config, humans);
    const key = `${config.seed}|${seats.map((s) => s.team).join('')}`;
    if (key === this.previewKey) return;
    this.previewKey = key;
    const map = generateMap(config.seed);
    const ctx = this.preview.getContext('2d');
    const k = this.preview.width / map.size;
    for (let y = 0; y < map.size; y++) {
      for (let x = 0; x < map.size; x++) {
        const i = y * map.size + x;
        ctx.fillStyle = map.ore[i] ? '#f2bb2c' : PREVIEW_RGB[map.tiles[i]];
        ctx.fillRect(x * k, y * k, k, k);
      }
    }
    const starts = assignStarts(seats.map((s) => s.team), config.seed);
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    seats.forEach((seat, i) => {
      const p = map.starts[starts[i]];
      const x = (p.x + 0.5) * k;
      const y = (p.y + 0.5) * k;
      ctx.fillStyle = '#120c08';
      ctx.fillRect(x - 10, y - 10, 20, 20);
      ctx.fillStyle = PLAYER_COLORS[seat.color].hex;
      ctx.fillRect(x - 8, y - 8, 16, 16);
      ctx.fillStyle = '#fff';
      ctx.fillText(String(seat.team), x, y + 1);
    });
  }

  renderInvite() {
    const box = this.invite;
    box.textContent = '';
    box.appendChild(el('h2', {}, 'Play together on your LAN'));
    const port = this.server?.port || Number(location.port) || 3000;
    const addresses = this.server?.addresses || [];
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    const urls = addresses.slice(0, 3).map((ip) => `http://${ip}:${port}`);
    if (!local && !urls.includes(location.origin)) urls.unshift(location.origin);
    if (!urls.length) box.appendChild(el('div', { class: 'muted' }, 'No network interface found: only this computer can join.'));
    for (const url of urls) box.appendChild(this.copyLine('Invite link', url));
    const code = addresses.length ? encodeRoomCode(addresses[0], port) : null;
    if (code) box.appendChild(this.copyLine('Room code', code));

    const input = el('input', { class: 'field', placeholder: 'Address or room code', style: 'width:220px' });
    const join = () => {
      const url = addressToUrl(input.value, port);
      if (url) window.location.href = url;
      else input.classList.add('notice');
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && join());
    box.appendChild(el('div', { class: 'invite-line' },
      el('span', { class: 'muted' }, 'Join a friend’s game'), input, el('button', { class: 'btn small', onclick: join }, 'Join')));
  }

  copyLine(label, value) {
    const button = el('button', { class: 'btn small' }, 'Copy');
    button.addEventListener('click', async () => {
      const ok = await copyText(value);
      button.textContent = ok ? 'Copied!' : 'Select and copy';
      setTimeout(() => (button.textContent = 'Copy'), 1500);
    });
    return el('div', { class: 'invite-line' }, el('span', { class: 'muted' }, label), el('code', { text: value }), button);
  }
}
