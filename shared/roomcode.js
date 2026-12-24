// A "room code" is just host:port packed into 10 base32 characters
// (Crockford alphabet, no ambiguous letters).

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function encodeRoomCode(ip, port) {
  const parts = String(ip).split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return null;
  let v = 0n;
  for (const b of [...parts, (port >> 8) & 255, port & 255]) v = (v << 8n) | BigInt(b);
  let s = '';
  for (let i = 0; i < 10; i++) {
    s = ALPHABET[Number(v & 31n)] + s;
    v >>= 5n;
  }
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}

export function decodeRoomCode(code) {
  const s = String(code).toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  if (s.length !== 10) return null;
  let v = 0n;
  for (const c of s) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) return null;
    v = (v << 5n) | BigInt(i);
  }
  const bytes = [];
  for (let i = 0; i < 6; i++) {
    bytes.unshift(Number(v & 255n));
    v >>= 8n;
  }
  return { host: bytes.slice(0, 4).join('.'), port: (bytes[4] << 8) | bytes[5] };
}

/** Accepts a room code, "host", "host:port" or an http(s) URL. Returns a URL or null. */
export function addressToUrl(input, defaultPort = 3000) {
  const text = String(input || '').trim();
  if (!text) return null;
  const room = /^[0-9A-Za-z]{5}[- ]?[0-9A-Za-z]{5}$/.test(text) && !text.includes('.') ? decodeRoomCode(text) : null;
  if (room) return `http://${room.host}:${room.port}/`;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `http://${text}`);
    if (!url.hostname) return null;
    if (!url.port && !/^https?:\/\//i.test(text)) url.port = String(defaultPort);
    return `${url.protocol}//${url.host}/`;
  } catch {
    return null;
  }
}
