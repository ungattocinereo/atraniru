import test from 'node:test';
import assert from 'node:assert/strict';
import { bulbs, readStrings } from '../src/scripts/atrani-blender/christmas.ts';
import { createPace } from '../src/scripts/atrani-blender/pace.ts';

test('every garland of the town hangs in the town', () => {
  const strings = readStrings();
  assert.ok(strings.length > 300);
  for (const [a, b] of strings) for (const p of [a, b]) {
    assert.ok(p.every(Number.isFinite));
    assert.ok(Math.abs(p[0]) < 250 && p[1] > 0 && p[1] < 200 && Math.abs(p[2]) < 400, p.join());
  }
});

test('the bulbs stay within what a phone can draw', () => {
  const all = bulbs();
  assert.ok(all.length > 2000 && all.length < 20_000, String(all.length));
  assert.ok(all.every((b) => b.at.every(Number.isFinite) && b.size > 0));
});

test('a fast screen draws every second refresh, a usual one draws all', () => {
  for (const [gap, fast] of [[1000 / 120, true], [1000 / 60, false]]) {
    const pace = createPace();
    for (let i = 1; i < 100; i++) pace.refresh(i * gap);
    assert.equal(pace.fast, fast);
  }
});

test('the picture loses pixels only when frames keep coming late, and at most twice', () => {
  const pace = createPace();
  for (let i = 0; i < 600; i++) pace.drawn(i % 20 ? 16.7 : 33);
  assert.equal(pace.quality, 1);
  pace.drawn(5000);
  assert.equal(pace.quality, 1);
  let changes = 0;
  for (let i = 0; i < 2000; i++) if (pace.drawn(33)) changes++;
  assert.equal(changes, 2);
  assert.equal(pace.quality, 0.5);
});
