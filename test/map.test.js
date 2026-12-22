// Map generation: symmetry, ore fields and reachability.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, START_POSITIONS } from '../shared/mapgen.js';
import { isPassableTerrain } from '../shared/constants.js';

const map = generateMap(7);
const N = map.size;
const at = (x, y) => map.tiles[y * N + x];
const oreAt = (x, y) => map.ore[y * N + x];

test('map is 128x128 with 8 starts and rich centre fields', () => {
  assert.equal(N, 128);
  assert.equal(map.starts.length, 8);
  assert.ok(map.fields.length >= 24, `expected many fields, got ${map.fields.length}`);
  assert.equal(map.fields.filter((f) => f.rich).length, 4);
});

test('terrain and ore are symmetric under all 8 D4 transforms', () => {
  const transforms = [
    (x, y) => [x, y],
    (x, y) => [N - 1 - x, y],
    (x, y) => [x, N - 1 - y],
    (x, y) => [N - 1 - x, N - 1 - y],
    (x, y) => [y, x],
    (x, y) => [N - 1 - y, x],
    (x, y) => [y, N - 1 - x],
    (x, y) => [N - 1 - y, N - 1 - x],
  ];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      for (const t of transforms) {
        const [tx, ty] = t(x, y);
        assert.equal(at(tx, ty), at(x, y), `terrain mismatch (${x},${y}) -> (${tx},${ty})`);
        assert.equal(oreAt(tx, ty), oreAt(x, y), `ore mismatch (${x},${y}) -> (${tx},${ty})`);
      }
    }
  }
});

test('every start can reach the centre and another start', () => {
  const passable = (x, y) => x >= 0 && y >= 0 && x < N && y < N && isPassableTerrain(at(x, y));
  const reach = (sx, sy) => {
    const seen = new Uint8Array(N * N);
    const stack = [[sx, sy]];
    seen[sy * N + sx] = 1;
    while (stack.length) {
      const [x, y] = stack.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (passable(nx, ny) && !seen[ny * N + nx]) {
          seen[ny * N + nx] = 1;
          stack.push([nx, ny]);
        }
      }
    }
    return seen;
  };
  for (const s of START_POSITIONS) {
    const seen = reach(s.x, s.y);
    assert.equal(seen[63 * N + 63], 1, `start (${s.x},${s.y}) cannot reach the centre`);
    let ore = 0;
    for (let i = 0; i < seen.length; i++) if (seen[i] && map.ore[i] > 0) ore++;
    assert.ok(ore > 500, `start (${s.x},${s.y}) reaches only ${ore} ore tiles`);
  }
});
