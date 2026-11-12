import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENE_DATE, DAY_HOUR, dateForHour, sunAt } from '../src/lib/atrani/sun.mjs';

test('scene date and hour are Rome summer time in early October', () => {
  assert.equal(SCENE_DATE, '2026-10-10');
  assert.ok(DAY_HOUR >= 7 && DAY_HOUR <= 9);
  assert.equal(dateForHour(13.5).toISOString(), '2026-10-10T11:30:00.000Z');
});

test('solar noon stands high in the south', () => {
  const noon = sunAt(12.8); // 10:48 UTC — solar noon on 10 October (equation of time +13 min)
  assert.ok(Math.abs(noon.elevationDeg - 42.7) < 0.4, `elevation ${noon.elevationDeg}`);
  assert.ok(Math.abs(noon.dir[0]) < 0.03 && noon.dir[2] > 0);
});

test('the morning sun is low in the east', () => {
  const day = sunAt(DAY_HOUR);
  assert.ok(day.dir[0] > 0 && day.elevationDeg > 5 && day.elevationDeg < 20, JSON.stringify(day));
});

test('the morning sun reaches the sea-facing facades (outward azimuth ≈ 183°)', () => {
  const day = sunAt(DAY_HOUR);
  const az = 183 * Math.PI / 180, facade = [Math.sin(az), 0, -Math.cos(az)];
  const lit = day.dir[0] * facade[0] + day.dir[2] * facade[2];
  assert.ok(lit > 0.2, `facade gets ${lit}`);
});

test('directions are unit vectors through the whole day', () => {
  for (let h = 5; h <= 21; h += 0.25) {
    const s = sunAt(h);
    assert.ok(s.dir.every(Number.isFinite) && Math.abs(Math.hypot(...s.dir) - 1) < 1e-6);
  }
});
