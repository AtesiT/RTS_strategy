// Top-level screen flow: lobby -> match -> results -> lobby.

import { Net } from './net.js';
import { AudioEngine } from './audio/audio.js';
import { Atlas } from './sprites/atlas.js';
import { Game } from './game/game.js';
import { LobbyScreen } from './ui/lobby.js';
import { EndScreen } from './ui/end-screen.js';
import { LoadingScreen } from './ui/loading.js';
import { el } from './ui/dom.js';
import { S2C } from '../shared/protocol.js';

export class App {
  constructor(root) {
    this.root = root;
    this.net = new Net();
    this.audio = new AudioEngine();
    this.atlas = new Atlas(); // shared across matches
    this.lobby = new LobbyScreen(root, this);
    this.endScreen = new EndScreen(root, this);
    this.reconnect = el('div', { class: 'panel reconnect hidden' }, 'Connection lost — reconnecting…');
    this.game = null;
    this.loading = null;
    this.lobbyState = null;
  }

  start() {
    this.root.appendChild(this.reconnect);
    const { net } = this;
    net.name = this.lobby.playerName();
    net.on('status', (online) => {
      this.lobby.setStatus(online);
      this.reconnect.classList.toggle('hidden', online || !this.game);
    });
    net.on(S2C.WELCOME, (m) => this.lobby.setServer(m.server));
    net.on(S2C.LOBBY, (m) => this.onLobby(m));
    net.on(S2C.START, (m) => this.onStart(m));
    net.on(S2C.SNAPSHOT, (m) => this.game?.receive(m));
    net.on(S2C.END, (m) => this.onEnd(m));
    net.on(S2C.CHAT, (m) => this.onChat(m));
    net.on(S2C.ERROR, (m) => (this.game ? this.game.notify(m.text, 'alert') : this.lobby.showError(m.text)));
    net.connect();
    this.lobby.show();
    setInterval(() => {
      net.ping();
      this.lobby.setLatency(net.latency);
    }, 2000);
  }

  onLobby(msg) {
    this.lobbyState = msg;
    this.lobby.update(msg);
    if (msg.state === 'lobby') {
      this.closeGame();
      this.endScreen.hide();
      this.lobby.show();
    } else if (!this.game) this.lobby.show();
    this.endScreen.update(msg);
  }

  async onStart(msg) {
    this.closeGame();
    this.endScreen.hide();
    this.lobby.hide();
    const game = new Game(this.root, this, msg);
    this.game = game;
    this.loading = new LoadingScreen(this.root);
    const loading = this.loading;
    try {
      await game.load(loading);
    } catch (error) {
      console.error(error);
      this.lobby.showError(`Could not start the match: ${error.message}`);
    }
    loading.remove();
  }

  onEnd(msg) {
    if (!this.game) return;
    this.game.finish();
    this.endScreen.show(msg, this.game.world.you);
  }

  onChat(msg) {
    this.audio.play('chat');
    this.lobby.addChat(msg.from, msg.text);
    this.game?.notifications?.chatLine(msg.from, msg.text);
  }

  closeGame() {
    this.game?.destroy();
    this.game = null;
    this.loading?.remove();
    this.loading = null;
    this.reconnect.classList.add('hidden');
  }
}
