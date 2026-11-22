import test from 'node:test';
import assert from 'node:assert/strict';
import { fitFraming, heroPose, projectBox } from '../src/scripts/atrani-blender/framing.ts';

const focus = [16.916, 20, -8.578];
const hero = heroPose(focus, [88, 96, 303]);

for (const aspect of [1440 / 820, 390 / 320, 0.6]) {
  test(`the whole town fits with 8% margin at aspect ${aspect.toFixed(2)}`, () => {
    const fit = fitFraming({ focus, azimuth: hero.azimuth, polar: hero.polar, fovDeg: 25.5, aspect, centerY: aspect > 1.3 ? -0.04 : 0 });
    const b = projectBox(fit.pivot, hero.azimuth, hero.polar, fit.distance, 25.5, aspect);
    const worst = Math.max(b.maxX, -b.minX, b.maxY, -b.minY);
    assert.ok(worst <= 0.92 + 1e-6 && worst > 0.9, `worst extent ${worst}`);
  });
}
test('hero pose is a point on the hero camera ray', () => {
  assert.ok(Math.abs(hero.polar * 180 / Math.PI - 14) < 1.5);
});

// Task 10: the scene frames the town by its support points (fitTown), not by the box above.
import { fitTown, projectPoints, TOWN_FILL } from '../src/scripts/atrani-blender/framing.ts';

const DEG = Math.PI / 180;
for (const [aspect, fill] of [[1440 / 720, TOWN_FILL.wide], [1440 / 820, TOWN_FILL.wide], [390 / 429, TOWN_FILL.phone], [780 / 1100, TOWN_FILL.phone]]) {
  test(`hero view: the town spans ${Math.round(fill.x * 100)}% of the half-width at aspect ${aspect.toFixed(2)}, centred, inside the height`, () => {
    const fit = fitTown({ focus, azimuth: hero.azimuth, polar: hero.polar, fovDeg: 25.5, aspect });
    const b = projectPoints(fit.pivot, hero.azimuth, hero.polar, fit.distance, 25.5, aspect);
    assert.ok(Math.abs((b.maxX - b.minX) / 2 - fill.x) < 2e-3, `half-width ${(b.maxX - b.minX) / 2}`);
    assert.ok(Math.abs(b.maxX + b.minX) < 2e-3, `centre ${(b.maxX + b.minX) / 2}`);
    assert.ok(b.maxY <= fill.top + 1e-3 && b.minY >= -fill.bottom - 1e-3, `y ${b.minY}..${b.maxY}`);
  });
}
test('wide stage: the town fills 60-65 % of the width (TOWN_FILL.wide.x = 0.66 on the extreme points)', () => {
  assert.equal(TOWN_FILL.wide.x, 0.66);
  assert.equal(TOWN_FILL.phone.x, 0.94);
});
test('every view inside the limits keeps the town in the frame and never zooms in', () => {
  for (const aspect of [1440 / 720, 390 / 429]) {
    const h = fitTown({ focus, azimuth: hero.azimuth, polar: hero.polar, fovDeg: 25.5, aspect });
    for (const az of [-45, -20, 0, 30, 65]) for (const pol of [8, 13.4, 35, 60]) {
      const a = hero.azimuth + az * DEG, p = pol * DEG;
      const fit = fitTown({ focus, azimuth: a, polar: p, fovDeg: 25.5, aspect, minDistance: h.distance });
      const b = projectPoints(fit.pivot, a, p, fit.distance, 25.5, aspect);
      const fill = aspect >= 1.3 ? TOWN_FILL.wide : TOWN_FILL.phone;
      assert.ok(fit.distance >= h.distance - 1e-6, `${az},${pol}: ${fit.distance} < ${h.distance}`);
      assert.ok(b.maxY <= fill.top + 2e-3 && b.minY >= -fill.bottom - 2e-3, `${az},${pol}: y ${b.minY}..${b.maxY}`);
      assert.ok((b.maxX - b.minX) / 2 <= fill.x + 2e-3, `${az},${pol}: x ${b.minX}..${b.maxX}`);
    }
  }
});
