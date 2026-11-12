import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENE_DATE, UTC_OFFSET, DAY_HOUR, dateForHour, sunAt } from '../src/lib/atrani/sun.mjs';
import { VIEW } from '../src/lib/atrani/view.mjs';

test('scene date and hour are a Rome summer-time morning in early October', () => {
  assert.equal(SCENE_DATE, '2026-10-10');
  assert.equal(UTC_OFFSET, '+02:00');
  assert.ok(DAY_HOUR >= 7.5 && DAY_HOUR <= 9);
  assert.equal(dateForHour(13.5).toISOString(), '2026-10-10T11:30:00.000Z');
});

test('solar noon stands high in the south', () => {
  const noon = sunAt(12.8); // 10:48 UTC — solar noon on 10 October (equation of time +13 min)
  assert.ok(Math.abs(noon.elevationDeg - 42.7) < 0.4, `elevation ${noon.elevationDeg}`);
  assert.ok(Math.abs(noon.dir[0]) < 0.03 && noon.dir[2] > 0);
});

test('the morning sun is low: golden hour, long shadows', () => {
  const day = sunAt();
  assert.deepEqual(day, sunAt(DAY_HOUR));
  assert.ok(day.dir[0] > 0 && day.elevationDeg > 10 && day.elevationDeg < 20, JSON.stringify(day));
});

test('the sun stands to one side of the camera, so the houses model', () => {
  // Camera compass bearing as seen from the town: 180° − azimuth (azimuth 0 = due south of the centre).
  const camera = 180 - VIEW.azimuthDeg, off = camera - sunAt().azimuthDeg;
  assert.ok(off > 18 && off < 50, `sun ${off.toFixed(1)}° right of the camera`);
});

test('the sea fronts and the east walls both get direct light', () => {
  const day = sunAt();
  const lit = bearing => { const a = bearing * Math.PI / 180; return day.dir[0] * Math.sin(a) + day.dir[2] * -Math.cos(a); };
  assert.ok(lit(178) > 0.3, `sea fronts get ${lit(178).toFixed(2)}`);
  assert.ok(lit(90) > 0.8, `east walls get ${lit(90).toFixed(2)}`);
  assert.ok(lit(270) < 0, 'west walls are in shadow');
});

test('directions are unit vectors through the whole day', () => {
  for (let h = 5; h <= 21; h += 0.25) {
    const s = sunAt(h);
    assert.ok(s.dir.every(Number.isFinite) && Math.abs(Math.hypot(...s.dir) - 1) < 1e-6);
  }
});
