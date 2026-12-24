// Lobby screen: seats, host settings, map preview, invite links and chat.

import { C2S } from '../../shared/protocol.js';
import { MAX_BOTS, CREDIT_OPTIONS, SUPERWEAPON, PLAYER_COLORS, TERRAIN } from '../../shared/constants.js';
import { GENERALS } from '../../shared/data/generals.js';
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
  [TERRAIN.WATER]: '#2b6ea8', [TERRAIN.SNOW]: '#e8eef4', [TERRAIN.HILL]: '#9aa4ae',
  [TERRAIN.GRASS]: '#6e9448', [TERRAIN.FOREST]: '#2e5426',
};
const GENERAL_LABELS = { tank: 'Tank', infantry: 'Infantry', air: 'Air', naval: 'Naval', specops: 'Spec-Ops' };
const MAP_KINDS = [['desert', 'Desert'], ['winter', 'Winter'], ['forest', 'Forest']];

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
    this.seats = el('div', { class: 'seats-scroll' });
    this.spawnHint = el('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' },
      'Click your marker, then a spawn point, to move your start. Host: click a bot marker first.');
    this.spawnPick = null;
    this.previewMap = null;
    this.previewSeats = null;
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
            el('div', { class: 'map-preview' }, this.preview),
            this.spawnHint)),
        el('div', { class: 'lobby-row' },
          this.invite,
          el('div', { class: 'panel chat-panel' }, el('h2', {}, 'Comms'), this.chatLog, this.chatInput)),
        el('div', { class: 'lobby-actions' }, this.hint, this.readyButton, this.startButton)));
    this.preview.addEventListener('click', (e) => this.onPreviewClick(e));
    this.renderInvite();
  }

  onPreviewClick(e) {
    const msg = this.msg;
    const map = this.previewMap;
    if (!msg || !map || msg.state === 'playing') return;
    const rect = this.preview.getBoundingClientRect();
    const tx = ((e.clientX - rect.left) / rect.width) * map.size;
    const ty = ((e.clientY - rect.top) / rect.height) * map.size;
    let best = -1;
    let bestD = 7;
    map.starts.forEach((s, i) => {
      const d = Math.hypot(s.x + 0.5 - tx, s.y + 0.5 - ty);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best < 0) return;
    const seats = this.previewSeats || [];
    const humans = msg.players;
    const atStart = seats.findIndex((s) => s.start === best);
    if (!this.spawnPick) {
      if (atStart >= 0 && atStart < humans.length && humans[atStart].id === msg.you.id && msg.you.seat !== null) {
        this.spawnPick = { kind: 'self' };
      } else if (msg.you.host && atStart >= humans.length) {
        this.spawnPick = { kind: 'bot', index: atStart - humans.length };
      } else {
        return;
      }
      this.app.audio.play('click');
      setText(this.spawnHint, this.spawnPick.kind === 'self'
        ? 'Now click a free spawn point to move your start.'
        : 'Now click a free spawn point for this bot.');
      return;
    }
    if (this.spawnPick.kind === 'self') this.send({ t: C2S.SPAWN, start: best });
    else this.configure({ bot: { index: this.spawnPick.index, start: best } });
    this.spawnPick = null;
    setText(this.spawnHint, 'Click your marker, then a spawn point, to move your start. Host: click a bot marker first.');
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
    else if (host) hint = waitingFor.length ? `Waiting for ${waitingFor[0].name} to be ready…` : msg.players.length < 2 ? 'You can start alone, or invite more commanders (up to 8).' : 'Everyone is ready. Click your marker on the map to move your start.';
    else if (seated) hint = me?.ready ? 'Waiting for the host to start…' : 'Press Ready when you are set.';
    setText(this.hint, hint);
    let banner = '';
    if (!seated) banner = msg.players.length >= 8 ? 'All 8 command seats are taken. You will get one when a commander leaves.' : 'Waiting for a free command seat…';
    else if (playing) banner = 'A match is being played on this server. You can join the next one.';
    setText(this.banner, banner);
  }

  renderSeats(msg) {
    const { config } = msg;
    const host = msg.you.host;
    this.seats.textContent = '';
    msg.players.forEach((player, order) => {
      const mine = player.id === msg.you.id;
      const row = el('div', { class: 'seat' }, swatch(player.seat),
        el('span', { class: 'who', text: mine ? `${player.name} (you)` : player.name }),
        player.host ? el('span', { class: 'tag host' }, 'Host') : el('span', { class: player.ready ? 'tag ready' : 'tag' }, player.ready ? 'Ready' : 'Not ready'),
        this.generalSelect(player.general || 'tank', mine, (v) => this.send({ t: C2S.GENERAL, general: v })),
        this.teamSelect('humans', order, config, host, player, mine));
      this.seats.appendChild(row);
    });
    const openSeats = 8 - msg.players.length;
    if (openSeats > 0) {
      this.seats.appendChild(el('div', { class: 'seat muted' },
        `${openSeats} open seat${openSeats === 1 ? '' : 's'} — invite commanders by address or room code`));
    }
    if (msg.waiting > 0) {
      this.seats.appendChild(el('div', { class: 'seat muted' }, `${msg.waiting} in line for a seat`));
    }
    for (let i = 0; i < config.bots; i++) {
      this.seats.appendChild(el('div', { class: 'seat' }, swatch((2 + i) % 8),
        el('span', { class: 'who', text: BOT_NAMES[i] || `Bot ${i + 1}` }),
        el('span', { class: 'tag' }, 'AI'),
        this.select(DIFFICULTIES, config.botDifficulties?.[i] || config.difficulty, host,
          (v) => this.configure({ bot: { index: i, difficulty: v } })),
        this.generalSelect(config.botGenerals?.[i] || 'tank', host,
          (v) => this.configure({ bot: { index: i, general: v } })),
        this.teamSelect('bots', i, config, host)));
    }
  }

  select(options, value, enabled, onChange) {
    const sel = el('select', { class: 'field', disabled: !enabled },
      options.map(([v, text]) => el('option', { value: String(v) }, text)));
    sel.value = String(value);
    sel.addEventListener('change', () => onChange(sel.value));
    return sel;
  }

  generalSelect(value, enabled, onChange) {
    const sel = this.select(Object.keys(GENERAL_LABELS).map((g) => [g, GENERAL_LABELS[g]]), value, enabled, onChange);
    sel.title = `General: ${GENERALS[value]?.name || value} — ${GENERALS[value]?.desc || ''}`;
    return sel;
  }

  teamSelect(kind, index, config, host, player = null, mine = false) {
    const current = player
      ? (player.team ?? config.teams.humans[index] ?? index + 1)
      : (config.teams.bots[index] ?? 2);
    const sel = el('select', { class: 'field', title: 'Team' },
      [1, 2, 3, 4, 5, 6].map((t) => el('option', { value: String(t) }, `Team ${t}`)));
    sel.value = String(current);
    if (mine) {
      sel.addEventListener('change', () => this.send({ t: C2S.TEAM, team: Number(sel.value) }));
    } else {
      sel.disabled = !host;
      sel.addEventListener('change', () => this.configure({ team: { kind, index, team: Number(sel.value) } }));
    }
    return sel;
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
      row('Map', MAP_KINDS, config.mapKind || 'desert', (v) => ({ mapKind: v })),
      row('AI bots', Array.from({ length: 8 }, (_, i) => [i, String(i)]), config.bots, (v) => ({ bots: v })),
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
    const humans = msg.players.length ? msg.players : [{ name: 'You', seat: 0 }];
    const seats = buildSeats(config, humans);
    this.previewSeats = seats;
    const key = `${config.seed}|${config.mapKind || 'desert'}|${seats.map((s) => s.start).join('')}`;
    if (key === this.previewKey) return;
    this.previewKey = key;
    const map = generateMap(config.seed, config.mapKind || 'desert');
    this.previewMap = map;
    const ctx = this.preview.getContext('2d');
    const k = this.preview.width / map.size;
    for (let y = 0; y < map.size; y++) {
      for (let x = 0; x < map.size; x++) {
        const i = y * map.size + x;
        let rgb = PREVIEW_RGB[map.tiles[i]] || '#c7a36c';
        if (map.ore[i]) rgb = map.res?.[i] === 2 ? '#5ec8ff' : map.res?.[i] === 1 ? '#7dff6e' : '#f2bb2c';
        ctx.fillStyle = rgb;
        ctx.fillRect(x * k, y * k, k, k);
      }
    }
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // All 8 fixed spawn points shown faintly; claimed ones get player colours.
    map.starts.forEach((p, i) => {
      const x = (p.x + 0.5) * k;
      const y = (p.y + 0.5) * k;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.strokeRect(x - 9, y - 9, 18, 18);
      void i;
    });
    seats.forEach((seat) => {
      const picked = this.spawnPick && (
        (this.spawnPick.kind === 'self' && !seat.isBot && msg.players[seats.indexOf(seat)]?.id === msg.you.id) ||
        (this.spawnPick.kind === 'bot' && seat.isBot && seats.indexOf(seat) - msg.players.length === this.spawnPick.index));
      const p = map.starts[seat.start];
      const x = (p.x + 0.5) * k;
      const y = (p.y + 0.5) * k;
      ctx.fillStyle = '#120c08';
      ctx.fillRect(x - 10, y - 10, 20, 20);
      ctx.fillStyle = PLAYER_COLORS[seat.color].hex;
      ctx.fillRect(x - 8, y - 8, 16, 16);
      if (picked) { ctx.strokeStyle = '#fff'; ctx.strokeRect(x - 11, y - 11, 22, 22); }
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
