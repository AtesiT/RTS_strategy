#!/usr/bin/env node
// Entry point: serves the web client and hosts the match on one port.
//   npm start                 (port 3000)
//   PORT=8080 npm start       or  npm start -- --port=8080

import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { WebSocketServer } from 'ws';
import { encodeRoomCode } from '../shared/roomcode.js';
import { createStaticHandler } from './static.js';
import { createHub } from './hub.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const portArg = process.argv.find((a) => a.startsWith('--port='))?.slice(7);
const port = Number(portArg || process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';

/** IPv4 addresses other machines on the LAN can reach, private ranges first. */
export function lanAddresses() {
  const list = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) list.push(entry.address);
    }
  }
  // Link-local (169.254.x) addresses rarely work, so they come last.
  const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : ip.startsWith('169.254.') ? 4 : 3);
  return list.sort((a, b) => rank(a) - rank(b));
}

const server = createServer(createStaticHandler(root));
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024, perMessageDeflate: false });
createHub(wss, () => ({ addresses: lanAddresses(), port }), (line) => console.log(`[dustfront] ${line}`));

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. Start with another one: PORT=${port + 1} npm start`);
    process.exit(1);
  }
  throw error;
});
wss.on('error', () => {});

server.listen(port, host, () => {
  console.log('\n  DUSTFRONT server is running\n');
  console.log(`  Play on this computer:   http://localhost:${port}`);
  for (const ip of lanAddresses()) {
    console.log(`  Join from your LAN:      http://${ip}:${port}   (room code ${encodeRoomCode(ip, port)})`);
  }
  console.log('');
});
