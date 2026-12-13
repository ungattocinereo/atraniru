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

// Feeds frames of one length and counts the changes of size.
function run(pace, frames, gap, state = { now: 0 }, quiet = true) {
  let changes = 0;
  for (let i = 0; i < frames; i++) { state.now += gap; if (pace.drawn(gap, state.now, quiet)) changes++; }
  return changes;
}

test('one slow burst does not cost pixels: the slowness has to last', () => {
  const pace = createPace(), state = { now: 0 };
  // The frames of an evening: a second of 58 to 91 ms frames between smooth ones.
  run(pace, 100, 16.7, state);
  for (const gap of [58, 91, 58, 91, 58, 91, 58, 91, 58, 91, 58, 91, 58, 91, 58, 91, 58, 91, 58, 91, 58, 91]) { state.now += gap; pace.drawn(gap, state.now); }
  run(pace, 600, 16.7, state);
  assert.equal(pace.quality, 1);
});

test('frames inside a grace window are not judged', () => {
  const pace = createPace(), state = { now: 0 };
  pace.hold(0, 9000);
  assert.equal(run(pace, 270, 33, state), 0);       // nine seconds of a theme switch
  assert.equal(pace.quality, 1);
  assert.equal(run(pace, 230, 33, state), 0);       // not yet two full windows after it
  assert.equal(run(pace, 20, 33, state), 1);
  assert.equal(pace.quality, 0.72);
});

test('the pixels come back after a long run of smooth frames, and only then', () => {
  const pace = createPace(), state = { now: 0 };
  assert.equal(run(pace, 300, 33, state), 1);
  assert.equal(pace.quality, 0.72);
  assert.equal(run(pace, 600, 16.7, state), 0);     // ten seconds are not enough
  assert.equal(pace.quality, 0.72);
  assert.equal(run(pace, 300, 16.7, state), 1);
  assert.equal(pace.quality, 1);
  assert.equal(run(pace, 3000, 16.7, state), 0);
  assert.equal(pace.quality, 1);
});

test('a step up that does not hold is taken back, and after two tries the size stays', () => {
  const pace = createPace(), state = { now: 0 };
  run(pace, 300, 33, state);
  assert.equal(pace.quality, 0.72);
  let ups = 0;
  for (let round = 0; round < 6; round++) {
    // Smooth while the picture is small, slow as soon as it is large again.
    for (let i = 0; i < 6000 && pace.quality < 1; i++) { state.now += 16.7; if (pace.drawn(16.7, state.now)) ups++; }
    for (let i = 0; i < 600 && pace.quality === 1; i++) { state.now += 33; pace.drawn(33, state.now); }
  }
  assert.equal(ups, 2);
  assert.equal(pace.quality, 0.72);
});

test('the size changes on a quiet frame only', () => {
  const pace = createPace(), state = { now: 0 };
  assert.equal(run(pace, 600, 33, state, false), 0);
  assert.equal(pace.quality, 1);
  assert.equal(run(pace, 1, 33, state, true), 1);
  assert.equal(pace.quality, 0.72);
});
