// Room codes, RLE/base64 helpers and type codes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeRoomCode, decodeRoomCode, addressToUrl } from '../shared/roomcode.js';
import { encodeRLE, decodeRLE, bytesToBase64, base64ToBytes } from '../shared/protocol.js';
import { typeCode, typeFromCode } from '../shared/data/index.js';
import { UNIT_TYPES } from '../shared/data/units.js';
import { BUILDING_TYPES } from '../shared/data/buildings.js';

test('room code round-trips host and port', () => {
  for (const [ip, port] of [['192.168.1.5', 3000], ['10.0.0.2', 8080], ['172.16.9.9', 3999]]) {
    const code = encodeRoomCode(ip, port);
    assert.match(code, /^[0-9A-Z]{5}-[0-9A-Z]{5}$/);
    assert.deepEqual(decodeRoomCode(code), { host: ip, port });
  }
  assert.equal(encodeRoomCode('not-an-ip', 3000), null);
  assert.equal(decodeRoomCode('short'), null);
});

test('addressToUrl understands codes, host:port and URLs', () => {
  assert.equal(addressToUrl('59ZR0-1A3WZ'), 'http://169.254.0.21:3999/');
  assert.equal(addressToUrl('192.168.1.5', 3000), 'http://192.168.1.5:3000/');
  assert.equal(addressToUrl('192.168.1.5:8080'), 'http://192.168.1.5:8080/');
  assert.equal(addressToUrl('http://10.0.0.2:1234/game'), 'http://10.0.0.2:1234/');
  assert.equal(addressToUrl(''), null);
});

test('RLE and base64 round-trip', () => {
  const bits = new Uint8Array(16384);
  for (let i = 0; i < bits.length; i++) bits[i] = (i * 2654435761) % 7 < 3 ? 1 : 0;
  assert.deepEqual(decodeRLE(encodeRLE(bits), bits.length), bits);
  const bytes = new Uint8Array(5000);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + 7) & 255;
  assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes);
});

test('type codes round-trip for every unit and building', () => {
  for (const type of UNIT_TYPES) assert.equal(typeFromCode(typeCode(type)), type);
  for (const type of BUILDING_TYPES) assert.equal(typeFromCode(typeCode(type)), type);
  assert.ok(typeCode('rifle') < 100);
  assert.ok(typeCode('cyard') >= 100);
});
