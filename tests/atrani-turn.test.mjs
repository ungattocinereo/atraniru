import test from 'node:test';
import assert from 'node:assert/strict';
import { frameName, clampPosition, layers, stepTarget, atEnd, dragPosition, approach } from '../src/lib/atrani/turn.mjs';

test('file stems: theme, variant, two-digit frame or poster', () => {
  assert.equal(frameName('day', 'wide', 0), 'day-wide-00');
  assert.equal(frameName('night', 'narrow', 10), 'night-narrow-10');
  assert.equal(frameName('day', 'narrow'), 'day-narrow-poster');
  assert.equal(frameName('night', 'wide', null), 'night-wide-poster');
});

test('a fractional position blends two neighbouring frames', () => {
  assert.deepEqual(layers(5, 11), { base: 5, top: 5, mix: 0 });
  const l = layers(5.25, 11);
  assert.equal(l.base, 5); assert.equal(l.top, 6); assert.ok(Math.abs(l.mix - 0.25) < 1e-9);
  assert.deepEqual(layers(10, 11), { base: 10, top: 10, mix: 0 });
  assert.deepEqual(layers(14, 11), { base: 10, top: 10, mix: 0 });
  assert.deepEqual(layers(-2, 11), { base: 0, top: 0, mix: 0 });
  assert.equal(layers(9.5, 11).top, 10);
});

test('a press turns three frames and stops at the ends', () => {
  assert.equal(stepTarget(5, 1, 11), 8);
  assert.equal(stepTarget(8, 1, 11), 10);
  assert.equal(stepTarget(5, -1, 11), 2);
  assert.equal(stepTarget(2, -1, 11), 0);
  assert.equal(stepTarget(5.4, 1, 11), 8, 'from the nearest whole frame');
  assert.equal(stepTarget(0, -1, 11), 0);
});

test('the button on the side of an end is switched off', () => {
  assert.equal(atEnd(0, 11), -1); assert.equal(atEnd(10, 11), 1); assert.equal(atEnd(5, 11), 0); assert.equal(atEnd(9.9995, 11), 1);
});

test('dragging right moves towards lower frames; a full-width drag passes nine', () => {
  assert.equal(dragPosition(5, 0, 1000, 11), 5);
  assert.ok(Math.abs(dragPosition(5, 100, 1000, 11) - 4.1) < 1e-9);
  assert.ok(Math.abs(dragPosition(5, -100, 1000, 11) - 5.9) < 1e-9);
  assert.equal(dragPosition(5, 5000, 1000, 11), 0);
  assert.equal(dragPosition(5, -5000, 1000, 11), 10);
  assert.equal(dragPosition(5, 10, 0, 11), 0, 'zero width does not divide by zero');
  assert.equal(clampPosition(3.3, 11), 3.3);
});

test('the turn eases at a fixed speed and lands exactly', () => {
  assert.equal(approach(5, 8, 0.1, 10), 6);
  assert.equal(approach(7.9, 8, 0.1, 10), 8);
  assert.equal(approach(5, 2, 0.1, 10), 4);
  assert.equal(approach(5, 5, 0.1), 5);
});
