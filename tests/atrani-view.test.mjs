import test from 'node:test';
import assert from 'node:assert/strict';
import { VIEW, VARIANTS, THEMES, HOME_FRAME, frameAzimuth, frameAzimuths, cameraPosition, variantFor, clampFrame } from '../src/lib/atrani/view.mjs';

test('the camera stands low over the sea, south-east of the town', () => {
  const [x, y, z] = cameraPosition(VIEW.azimuthDeg, 'wide');
  const c = VIEW.wide.center;
  assert.ok(x > c[0] && z > c[2], 'east and south of the centre');
  assert.ok(VIEW.elevationDeg >= 10 && VIEW.elevationDeg <= 18, `elevation ${VIEW.elevationDeg}`);
  assert.ok(Math.abs(Math.hypot(x - c[0], y - c[1], z - c[2]) - VIEW.wide.distance) < 1e-6);
  assert.ok(Math.abs(y - (c[1] + VIEW.wide.distance * Math.sin(VIEW.elevationDeg * Math.PI / 180))) < 1e-6);
  assert.ok(VIEW.vfovDeg <= 14, 'a long lens');
});

test('positive azimuth moves the camera east; azimuth 0 looks due north', () => {
  const south = cameraPosition(0, 'wide');
  assert.ok(Math.abs(south[0] - VIEW.wide.center[0]) < 1e-9 && south[2] > VIEW.wide.center[2]);
  assert.ok(cameraPosition(60, 'wide')[0] > cameraPosition(20, 'wide')[0]);
});

test('eleven frames fan ±15° around the default view, home in the middle', () => {
  const az = frameAzimuths();
  assert.equal(az.length, 11);
  assert.equal(VIEW.frames, 11);
  assert.equal(HOME_FRAME, 5);
  assert.equal(az[HOME_FRAME], VIEW.azimuthDeg);
  assert.equal(az[0], VIEW.azimuthDeg - 15);
  assert.equal(az.at(-1), VIEW.azimuthDeg + 15);
  for (let i = 1; i < az.length; i++) assert.ok(Math.abs(az[i] - az[i - 1] - 3) < 1e-9);
  assert.equal(frameAzimuth(2), VIEW.azimuthDeg - 9);
});

test('delivery sizes match the layout: 1.85 on wide screens, 0.95 up to 600 px', () => {
  assert.deepEqual([...VIEW.wide.poster], [2200, 1190]);
  assert.deepEqual([...VIEW.wide.frame], [1480, 800]);
  assert.deepEqual([...VIEW.narrow.poster], [1200, 1264]);
  assert.deepEqual([...VIEW.narrow.frame], [900, 948]);
  for (const v of VARIANTS) for (const kind of ['poster', 'frame']) {
    const [w, h] = VIEW[v][kind];
    assert.ok(Math.abs(w / h - VIEW[v].aspect) < 0.01, `${v} ${kind}`);
  }
  assert.equal(variantFor(390), 'narrow'); assert.equal(variantFor(600), 'narrow'); assert.equal(variantFor(601), 'wide'); assert.equal(variantFor(1440), 'wide');
  assert.deepEqual([...THEMES], ['day', 'night']);
});

test('narrow screens look closer at the Collegiata', () => {
  assert.ok(VIEW.narrow.center[0] > VIEW.wide.center[0]);
  assert.ok(Object.isFrozen(VIEW) && Object.isFrozen(VIEW.wide));
  assert.equal(clampFrame(-3), 0); assert.equal(clampFrame(99), 10); assert.equal(clampFrame(4.5), 4.5);
});
