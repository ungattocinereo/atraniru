import test from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, toLocal, toGeo } from '../src/lib/atrani/frame.mjs';

test('origin constant', () => assert.deepEqual(ORIGIN, { lat: 40.636, lon: 14.6085 }));
test('origin maps to zero', () => assert.deepEqual(toLocal(40.636, 14.6085), [0, 0]));
test('north is negative z, east is positive x', () => {
  const [x1, z1] = toLocal(40.637, 14.6085);
  assert.ok(Math.abs(x1) < 1e-9 && Math.abs(z1 + 110.574) < 0.01);
  assert.ok(Math.abs(toLocal(40.636, 14.6095)[0] - 84.48) < 0.1);
});
test('round trip', () => {
  const [lat, lon] = toGeo(...toLocal(40.6348, 14.6084));
  assert.ok(Math.abs(lat - 40.6348) < 1e-9 && Math.abs(lon - 14.6084) < 1e-9);
});
