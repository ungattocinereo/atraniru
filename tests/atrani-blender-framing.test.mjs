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

// ROUND 3 (client: "bring the town closer", "the camera must not move away when the scene turns"): the scene no
// longer uses fitTown / fitFraming (they enlarged the distance at other angles to keep a box in frame). It uses
// fitStart (one distance from the width the town should span) and rigPlacement; their tests are at the end of
// this file and in atrani-blender-camrig.test.mjs. The tests below pin the old far-view functions, which are kept
// (unused by the scene) so that the old numbers stay reproducible; they are not the rule of the page any more.
// Task 10: the scene frames the town by its support points (fitTown), not by the box above.
// Style C retune: the start frame also keeps the sea band down to the rock breakwater (FRAME_POINTS =
// town points + two points just beyond the breakwater's ends), so on a wide stage the height binds and
// the town is about 56 % of the width; on the phone the width binds (the town spans 90 % of it).
import { fitTown, projectPoints, FRAME_POINTS, SEA_POINTS, TOWN_FILL, TOWN_POINTS } from '../src/scripts/atrani-blender/framing.ts';

const DEG = Math.PI / 180;
const heroC = heroPose([16.916, 20, 34.639], [88, 96, 303]); // the manifest's focus and hero camera
const focusC = [16.916, 20, 34.639];
const ndc = (fit, a, aspect, pts) => projectPoints(fit.pivot, a, heroC.polar, fit.distance, 25.5, aspect, pts);
for (const [aspect, fill] of [[1440 / 720, TOWN_FILL.wide], [1440 / 640, TOWN_FILL.wide], [390 / 429, TOWN_FILL.phone], [780 / 1100, TOWN_FILL.phone]]) {
  test(`hero view: town + sea band fit the fill limits at aspect ${aspect.toFixed(2)}`, () => {
    const fit = fitTown({ focus: focusC, azimuth: heroC.azimuth, polar: heroC.polar, fovDeg: 25.5, aspect });
    const b = ndc(fit, heroC.azimuth, aspect, FRAME_POINTS);
    // Whichever limit binds (width or height), the frame points touch it and nothing passes it.
    const halfY = (fill.top + fill.bottom) / 2;
    const wBind = (b.maxX - b.minX) / 2, hBind = (b.maxY - b.minY) / 2;
    assert.ok(wBind <= fill.x + 2e-3 && hBind <= halfY + 2e-3, `half extents ${wBind} ${hBind}`);
    assert.ok(Math.abs(wBind - fill.x) < 2e-3 || Math.abs(hBind - halfY) < 2e-3, 'one limit binds');
    assert.ok(Math.abs(b.maxX + b.minX) < 2e-3, `centre ${(b.maxX + b.minX) / 2}`);
  });
}
test('wide stage (1440 x 640 canvas): the town is 55-60 % of the width and the sea band is in frame', () => {
  const aspect = 1440 / 640;
  const fit = fitTown({ focus: focusC, azimuth: heroC.azimuth, polar: heroC.polar, fovDeg: 25.5, aspect });
  const t = ndc(fit, heroC.azimuth, aspect, TOWN_POINTS);
  const share = (t.maxX - t.minX) / 2;
  assert.ok(share >= 0.55 && share <= 0.6, `town width share ${share}`);
  const sea = ndc(fit, heroC.azimuth, aspect, SEA_POINTS);
  assert.ok(sea.minY >= -0.97, `breakwater margin point at ndc y ${sea.minY} (the breakwater itself ends just above it)`);
  // The sea (below the beach front, scene (-5, 0, 85)) is the lower quarter to third of the canvas.
  const front = ndc(fit, heroC.azimuth, aspect, [[-5, 0, 85]]);
  const seaShare = (front.minY + 1) / 2;
  assert.ok(seaShare >= 0.25 && seaShare <= 0.36, `sea share ${seaShare}`);
});
test('phone stage: the town spans 90 % of the width and the breakwater is in frame', () => {
  const aspect = 390 / 429;
  const fit = fitTown({ focus: focusC, azimuth: heroC.azimuth, polar: heroC.polar, fovDeg: 25.5, aspect });
  const t = ndc(fit, heroC.azimuth, aspect, TOWN_POINTS);
  assert.ok((t.maxX - t.minX) / 2 >= 0.88, `town width share ${(t.maxX - t.minX) / 2}`);
  const sea = ndc(fit, heroC.azimuth, aspect, SEA_POINTS);
  assert.ok(sea.minY >= -0.95 && sea.maxX <= 0.95 && sea.minX >= -1, `breakwater ${sea.minX}..${sea.maxX}, y ${sea.minY}`);
});
test('fill limits (style C): wide x 0.62 / top 0.98, phone x 0.94', () => {
  assert.equal(TOWN_FILL.wide.x, 0.62);
  assert.equal(TOWN_FILL.wide.top, 0.98);
  assert.equal(TOWN_FILL.phone.x, 0.94);
});
test('every view inside the limits keeps the town in the frame and never zooms in', () => {
  for (const aspect of [1440 / 720, 390 / 429]) {
    const h = fitTown({ focus: focusC, azimuth: heroC.azimuth, polar: heroC.polar, fovDeg: 25.5, aspect });
    for (const az of [-45, -20, 0, 30, 65]) for (const pol of [8, 13.4, 35, 60]) {
      const a = heroC.azimuth + az * DEG, p = pol * DEG;
      const fit = fitTown({ focus: focusC, azimuth: a, polar: p, fovDeg: 25.5, aspect, minDistance: h.distance });
      const b = projectPoints(fit.pivot, a, p, fit.distance, 25.5, aspect, FRAME_POINTS);
      const fill = aspect >= 1.3 ? TOWN_FILL.wide : TOWN_FILL.phone;
      const halfY = (fill.top + fill.bottom) / 2;
      assert.ok(fit.distance >= h.distance - 1e-6, `${az},${pol}: ${fit.distance} < ${h.distance}`);
      assert.ok((b.maxY - b.minY) / 2 <= halfY + 2e-3, `${az},${pol}: y ${b.minY}..${b.maxY}`);
      assert.ok((b.maxX - b.minX) / 2 <= fill.x + 2e-3, `${az},${pol}: x ${b.minX}..${b.maxX}`);
    }
  }
});

// ---- round 3: the closer start view ----
import { fitStart, START_VIEW, TOWN_CORE_POINTS, TOWER_TOP, VIEW_LIMITS } from '../src/scripts/atrani-blender/framing.ts';
test('round 3 start view: long lens, three-quarter elevated angle, closer than the old far view', () => {
  assert.ok(START_VIEW.fovDeg < 25.5, 'narrower field of view than the old 25.5 deg');
  assert.ok(START_VIEW.polarDeg > 17 && START_VIEW.polarDeg <= 35, `elevation ${START_VIEW.polarDeg}`);
  assert.ok(START_VIEW.azimuthDeg !== 0, 'a small azimuth offset, not a flat frontal view');
  assert.equal(START_VIEW.wide.share, 0.8);
  assert.ok(START_VIEW.phone.share >= 1, 'on a phone the town fills the width and the sides may be cropped');
});
test('round 3: at the wide aspect the town core spans 75-85 % of the width (old rule: about 50-56 %), at the phone aspect 100 %+', () => {
  for (const [aspect, lo, hi] of [[1440 / 641, 0.75, 0.85], [1440 / 720, 0.75, 0.85], [390 / 429, 1.0, 1.1]]) {
    const s = aspect >= 1.3 ? START_VIEW.wide : START_VIEW.phone;
    const az = START_VIEW.azimuthDeg * DEG, pol = START_VIEW.polarDeg * DEG;
    const f = fitStart({ azimuth: az, polar: pol, fovDeg: START_VIEW.fovDeg, aspect, ...s });
    const b = projectPoints(f.pivot, az, pol, f.distance, START_VIEW.fovDeg, aspect, TOWN_CORE_POINTS);
    const share = (b.maxX - b.minX) / 2;
    assert.ok(share >= lo && share <= hi, `aspect ${aspect.toFixed(2)}: share ${share}`);
  }
});
test('round 3: the bell tower stays in the frame at the wide start view, the limits are the close-view ones', () => {
  const aspect = 1440 / 641, az = START_VIEW.azimuthDeg * DEG, pol = START_VIEW.polarDeg * DEG;
  const f = fitStart({ azimuth: az, polar: pol, fovDeg: START_VIEW.fovDeg, aspect, ...START_VIEW.wide });
  const t = projectPoints(f.pivot, az, pol, f.distance, START_VIEW.fovDeg, aspect, [TOWER_TOP]);
  assert.ok(t.maxY <= 0.91 && t.maxY > 0.88, `tower top at ${t.maxY} (fix round 1: air above the cross)`);
  assert.deepEqual(VIEW_LIMITS.azimuthDeg, [-40, 55]);
  assert.deepEqual(VIEW_LIMITS.polarDeg, [12, 55]);
});
