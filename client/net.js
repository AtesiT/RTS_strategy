// WebSocket connection with automatic reconnect and latency probing. The
// session token lets a reloaded page reclaim its seat in a running match.

import { C2S, S2C } from '../shared/protocol.js';

const TOKEN_KEY = 'dustfront.token';

export class Net {
  constructor() {
    this.handlers = new Map();
    this.ws = null;
    this.latency = null;
    this.retries = 0;
    this.name = '';
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, []);
    this.handlers.get(type).push(fn);
  }

  emit(type, payload) {
    for (const fn of this.handlers.get(type) || []) fn(payload);
  }

  connect() {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${scheme}://${location.host}/ws`);
    this.ws = ws;
    ws.addEventListener('open', () => {
      this.retries = 0;
      this.emit('status', true);
    });
    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.t === S2C.WELCOME) this.hello(msg.token);
      if (msg.t === S2C.PONG) {
        this.latency = Math.max(0, Math.round(performance.now() - msg.ts));
        return;
      }
      this.emit(msg.t, msg);
    });
    ws.addEventListener('close', () => {
      this.latency = null;
      this.emit('status', false);
      setTimeout(() => this.connect(), Math.min(4000, 400 * 2 ** this.retries++));
    });
  }

  hello(freshToken) {
    let token = freshToken;
    try {
      token = sessionStorage.getItem(TOKEN_KEY) || freshToken;
      sessionStorage.setItem(TOKEN_KEY, token);
    } catch { /* storage disabled */ }
    this.send({ t: C2S.HELLO, name: this.name, token });
  }

  send(msg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  ping() {
    this.send({ t: C2S.PING, ts: performance.now() });
  }
}
