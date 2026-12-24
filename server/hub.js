// WebSocket connections: parsing, size limits, heartbeats and routing to the
// lobby.

import { randomUUID } from 'node:crypto';
import { S2C } from '../shared/protocol.js';
import { Lobby } from './lobby.js';

let nextClientId = 1;

class Client {
  constructor(ws) {
    this.ws = ws;
    this.id = nextClientId++;
    this.token = randomUUID();
    this.name = '';
    this.seat = null;
    this.ready = false;
    this.joined = false;
    this.alive = true;
  }

  get isOpen() {
    return this.ws.readyState === this.ws.OPEN;
  }

  get bufferedAmount() {
    return this.ws.bufferedAmount;
  }

  send(msg) {
    if (this.isOpen) this.ws.send(JSON.stringify(msg));
  }
}

export function createHub(wss, serverInfo, log = () => {}) {
  const lobby = new Lobby();
  const clients = new Set();

  wss.on('connection', (ws, request) => {
    const client = new Client(ws);
    clients.add(client);
    log(`client ${client.id} connected from ${request.socket.remoteAddress}`);
    client.send({ t: S2C.WELCOME, id: client.id, token: client.token, server: serverInfo() });

    ws.on('message', (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg.t !== 'string') return;
      try {
        lobby.handle(client, msg);
      } catch (error) {
        console.error('Error while handling message', msg.t, error);
      }
    });
    ws.on('pong', () => (client.alive = true));
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      clients.delete(client);
      lobby.leave(client);
      log(`client ${client.id} disconnected`);
    });
  });

  const heartbeat = setInterval(() => {
    for (const c of clients) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      c.ws.ping();
    }
  }, 10_000);
  wss.on('close', () => clearInterval(heartbeat));

  return lobby;
}
