import test from 'node:test';
import assert from 'node:assert/strict';
import { createClock } from '../src/scripts/atrani-blender/clock.ts';
test('clock clamps long gaps and resumes without a jump', () => {
  const c = createClock();
  c.tick(0); assert.equal(c.tick(16), 0.016);
  assert.equal(c.tick(5016), 0.1);
  c.pause(); c.resume(60_000); assert.equal(c.tick(60_000), 0);
  assert.ok(Math.abs(c.tick(60_016) - 0.016) < 1e-9);
});
import { createOrbit, drag, step, position, classifyGesture } from '../src/scripts/atrani-blender/orbit.ts';
const rad = d => d * Math.PI / 180;
const L = { azimuth: [rad(-65), rad(65)], polar: [rad(8), rad(60)] };
test('drag past a limit stretches at most 6 degrees', () => {
  const o = createOrbit({ azimuth: 0, polar: rad(17) });
  for (let i = 0; i < 400; i++) drag(o, rad(2), 0, L);
  assert.ok(o.azimuth > rad(65) && o.azimuth <= rad(71) + 1e-9);
});
test('release springs back inside the limits and comes to rest', () => {
  const o = createOrbit({ azimuth: rad(70), polar: rad(64) });
  let moving = true, t = 0;
  while (moving && t < 5) { moving = step(o, 1 / 60, L, false); t += 1 / 60; }
  assert.ok(t < 1.5, `settled in ${t}s`);
  assert.ok(o.azimuth <= rad(65) + 1e-4 && o.polar <= rad(60) + 1e-4);
});
test('an orbit at rest reports no motion', () => {
  assert.equal(step(createOrbit({ azimuth: 0, polar: rad(17) }), 1 / 60, L, false), false);
});
test('camera keeps its distance from the focus', () => {
  const p = position(createOrbit({ azimuth: rad(30), polar: rad(40) }), [0, 20, 0], 300);
  assert.ok(Math.abs(Math.hypot(p[0], p[1] - 20, p[2]) - 300) < 1e-6);
});
test('vertical swipes scroll the page, horizontal ones orbit', () => {
  assert.equal(classifyGesture(3, 4), 'undecided');
  assert.equal(classifyGesture(4, 30), 'scroll');
  assert.equal(classifyGesture(30, 6), 'orbit');
  assert.equal(classifyGesture(20, 20), 'orbit');
});
import { createTheme, setTarget, stepTheme, lampGlow } from '../src/scripts/atrani-blender/theme.ts';
test('night waits for its atlas and is requested once', () => {
  const s = createTheme(0); setTarget(s, 1);
  assert.deepEqual(stepTheme(s, 0.5), { changed: false, needNight: true });
  assert.equal(stepTheme(s, 0.5).needNight, false);
  assert.equal(s.mix, 0);
  s.nightReady = true;
  for (let i = 0; i < 300; i++) stepTheme(s, 1 / 60);
  assert.equal(s.mix, 1);
});
test('rapid toggling reverses smoothly and never leaves 0..1', () => {
  const s = createTheme(0); s.nightReady = true;
  for (let i = 0; i < 40; i++) { setTarget(s, i % 2 ? 0 : 1); stepTheme(s, 0.2); assert.ok(s.mix >= 0 && s.mix <= 1); }
});
test('lamps light from the waterfront upward', () => {
  assert.equal(lampGlow(0, 0.5, 0.5), 0);
  assert.ok(lampGlow(0.4, 0, 0) > lampGlow(0.4, 0, 1));
  assert.equal(lampGlow(1, 0.9, 1), 1);
});
import { glintPosition, glintStrength, GLINT_WIDTH } from '../src/scripts/atrani-blender/glint.ts';
test('the band sweeps once per 16 seconds and follows the turn', () => {
  assert.ok(Math.abs(glintPosition(0, 0, false) - glintPosition(16, 0, false)) < 1e-9);
  assert.notEqual(glintPosition(4, 0, false), glintPosition(8, 0, false));
  assert.notEqual(glintPosition(0, 0.5, false), glintPosition(0, 0, false));
  assert.equal(glintPosition(3, 0.2, true), glintPosition(11, 0.2, true));
});
test('the sun band is gone at night and stays broad', () => {
  assert.equal(glintStrength(0), 1); assert.equal(glintStrength(0.5), 0); assert.equal(glintStrength(1), 0);
  assert.ok(GLINT_WIDTH >= 0.15);
});
import { planVolley, SMOKE_PIGMENTS } from '../src/scripts/atrani-blender/volley.ts';
test('a volley is deterministic, bounded and has staggered launches', () => {
  for (const mode of ['day', 'night']) {
    const a = planVolley(mode, 7), b = planVolley(mode, 7);
    assert.deepEqual(a, b);
    assert.ok(a.length >= 5 && a.length <= 9);
    for (const s of a) {
      assert.ok(s.delay >= 0 && s.delay <= 4);
      assert.ok(s.x >= 0.2 && s.x <= 0.8 && s.z >= 0.1 && s.z <= 0.6);
      assert.ok(s.y >= 90 && s.y <= 220);
      assert.ok(s.count <= 400);
    }
    assert.ok(a.reduce((n, s) => n + s.count, 0) <= 2400);
  }
});
test('every day volley includes all five smoke pigments and night sparks span the palette', () => {
  for (const seed of [0, 1, 7, 514, 999999]) {
    const hues = planVolley('day', seed).map(s => SMOKE_PIGMENTS[Math.floor(s.hue * SMOKE_PIGMENTS.length)]);
    assert.deepEqual(new Set(hues), new Set(SMOKE_PIGMENTS));
  }
  assert.ok(new Set(planVolley('night', 1).map(s => Math.round(s.hue * 6))).size >= 3);
});
