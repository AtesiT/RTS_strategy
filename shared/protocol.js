// Network protocol: message types, command names, event names and the compact
// entity encoding. Both sides import this file so they cannot drift apart.

export const C2S = Object.freeze({
  HELLO: 'hello',
  NAME: 'name',
  READY: 'ready',
  CONFIG: 'config',
  START: 'start',
  CMD: 'cmd',
  CHAT: 'chat',
  PING: 'ping',
  AGAIN: 'again',
  TO_LOBBY: 'tolobby',
  GENERAL: 'general',
  SPAWN: 'spawn',
  TEAM: 'team',
});

export const S2C = Object.freeze({
  WELCOME: 'welcome',
  LOBBY: 'lobby',
  START: 'start',
  SNAPSHOT: 's',
  END: 'end',
  CHAT: 'chat',
  PONG: 'pong',
  ERROR: 'err',
});

export const CMD = Object.freeze({
  MOVE: 'move',
  AMOVE: 'amove',
  ATTACK: 'attack',
  STOP: 'stop',
  HARVEST: 'harvest',
  RETURN: 'return',
  CAPTURE: 'capture',
  DEPLOY: 'deploy',
  BUILD: 'build', // start producing a structure
  PLACE: 'place', // place a finished structure
  TRAIN: 'train',
  CANCEL: 'cancel',
  RALLY: 'rally',
  SELL: 'sell',
  REPAIR: 'repair',
  NUKE: 'nuke',
  SURRENDER: 'surrender',
  // v2
  CHOOSE_SKILL: 'chooseskill',
  ABILITY: 'ability',
  GIFT: 'gift',
  LOAD: 'load',
  UNLOAD: 'unload',
  GARRISON: 'garrison',
  UNGARRISON: 'ungarrison',
  RESEARCH: 'research',
});

export const EV = Object.freeze({
  SHOT: 'shot', // [ev, shooterId, weapon, sx, sy, tx, ty, targetId, flightSeconds]
  BOOM: 'boom', // [ev, x, y, size, kind]
  DEATH: 'death', // [ev, id, code, x, y, owner]
  PLACED: 'placed', // [ev, id, code, x, y, owner]
  BUILT: 'built', // [ev, id, code] (owner only)
  READY: 'ready', // [ev, code] structure ready to place (owner only)
  UNIT: 'unit', // [ev, id, code] unit trained (owner only)
  DEPOSIT: 'deposit', // [ev, refineryId, amount] (owner only)
  ALERT: 'alert', // [ev, x, y, kind]
  NOTICE: 'notice', // [ev, key] (owner only)
  NUKE_READY: 'nready', // [ev, owner]
  NUKE_LAUNCH: 'nlaunch', // [ev, owner, x, y, seconds, siloX, siloY]
  NUKE_IMPACT: 'nimpact', // [ev, x, y]
  CAPTURED: 'captured', // [ev, id, newOwner, oldOwner]
  ELIMINATED: 'elim', // [ev, team]
  GIFT: 'gift', // [ev, from, to, amount] (both players)
  LEVELUP: 'levelup', // [ev, level] (owner only)
  SKILL: 'skill', // [ev, skillId] chosen (owner only)
  SCAN: 'scan', // [ev, x, y, radius] visual ping near the scan
  RESEARCH: 'research', // [ev, upgradeId] (owner only)
  ABILITY: 'ability', // [ev, skillId, x, y] (owner's team)
});

// ---------------------------------------------------------------------------
// Entity records
// unit:     [id, code, owner, x, y, hp, facing, turretFacing, flags, aux, order]
// building: [id, code, owner, tx, ty, hp, progress, flags, turretFacing, aux]
// x/y are art pixels, facing is 0..15 (0 = east, clockwise), aux is the cargo
// percentage for harvesters.

export const UNIT_FIELDS = 11;

export function decodeEntity(rec) {
  if (rec[1] >= 100) {
    return {
      id: rec[0], code: rec[1], owner: rec[2], tx: rec[3], ty: rec[4], hp: rec[5],
      progress: rec[6], flags: rec[7], turret: rec[8], aux: rec[9],
    };
  }
  return {
    id: rec[0], code: rec[1], owner: rec[2], x: rec[3], y: rec[4], hp: rec[5],
    facing: rec[6], turret: rec[7], flags: rec[8], aux: rec[9], order: rec[10],
  };
}

// ---------------------------------------------------------------------------
// Binary helpers (map transfer and fog state).

export function bytesToBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

export function base64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Run-length encodes a 0/1 array as run lengths, starting with a run of 0s. */
export function encodeRLE(bits) {
  const runs = [];
  let current = 0;
  let len = 0;
  for (let i = 0; i < bits.length; i++) {
    const v = bits[i] ? 1 : 0;
    if (v !== current) {
      runs.push(len);
      current = v;
      len = 0;
    }
    len++;
  }
  runs.push(len);
  return runs;
}

export function decodeRLE(runs, size) {
  const out = new Uint8Array(size);
  let i = 0;
  let v = 0;
  for (const len of runs) {
    if (v) out.fill(1, i, i + len);
    i += len;
    v ^= 1;
  }
  return out;
}
