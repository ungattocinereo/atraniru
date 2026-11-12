import test from 'node:test';
import assert from 'node:assert/strict';
import { VIEW, REVIEW_SHOTS, cameraPosition, clampAzimuth, stepAzimuth, atLimit, viewFor, orbitFor } from '../src/lib/atrani/view.mjs';

test('camera orbits the centre with a fixed tilt; positive azimuth moves east', () => {
  const [x, y, z] = cameraPosition(0);
  const el = VIEW.elevationDeg * Math.PI / 180;
  assert.ok(Math.abs(x - VIEW.center[0]) < 1e-9);
  assert.ok(Math.abs(y - (VIEW.center[1] + VIEW.distance * Math.sin(el))) < 0.1);
  assert.ok(Math.abs(z - (VIEW.center[2] + VIEW.distance * Math.cos(el))) < 0.1);
  assert.ok(cameraPosition(30)[0] > VIEW.center[0]);
  const custom = cameraPosition(0, { ...VIEW, center: [62, 16, 8], distance: 520, elevationDeg: 22 });
  assert.ok(Math.abs(custom[1] - 210.8) < 0.1 && Math.abs(custom[2] - 490.1) < 0.1);
});

test('turn limits and steps', () => {
  assert.equal(clampAzimuth(170), 50); assert.equal(clampAzimuth(-51), -50);
  assert.equal(stepAzimuth(8, 1), 28); assert.equal(stepAzimuth(40, 1), 50); assert.equal(stepAzimuth(-45, -1), -50);
  assert.equal(atLimit(50), 1); assert.equal(atLimit(-50), -1); assert.equal(atLimit(8), 0);
  assert.equal(atLimit(49.9999), 1);
});

test('lens and frame per viewport width', () => {
  assert.deepEqual(viewFor(390), { vfov: 15, aspect: 0.95, variant: 'narrow' });
  assert.deepEqual(viewFor(600), { vfov: 15, aspect: 0.95, variant: 'narrow' });
  assert.deepEqual(viewFor(1440), { vfov: 20, aspect: 1.85, variant: 'wide' });
});

test('review shots exist only as a fixed debug list', () => {
  assert.deepEqual(REVIEW_SHOTS.map(s => s.id), ['front', 'left', 'right', 'collegiata', 'arcade']);
  assert.equal(REVIEW_SHOTS[0].azimuthDeg, VIEW.azimuthDefaultDeg);
  assert.ok(Object.isFrozen(VIEW));
});

test('narrow screens orbit a centre closer to the Collegiata', () => {
  const narrow = orbitFor('narrow');
  assert.ok(narrow.center[0] > VIEW.center[0]);
  assert.equal(orbitFor('wide'), VIEW);
  assert.deepEqual(VIEW.center, [56, 41, 10]);
  assert.equal(VIEW.distance, 342);
  assert.equal(VIEW.azimuthDefaultDeg, 8);
});
