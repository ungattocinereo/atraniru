// Round 3: the camera rig (zoom levels, pan path, default travel, pause/resume) and the closer start view.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JP_ZOOM_LEVELS, PAN_LIMITS, PAN_UNIT, TRAVEL, ZOOM_LEVELS, ZOOM_SECONDS, createTravel, createZoom, cycleAt, cycleTimeFor, interrupt,
  pathOffset, setTravelOn, tickTravel, travelPose, zoomStep, zoomTo, zoomValue,
} from '../src/scripts/atrani-blender/camrig.ts';
import { START_VIEW, TOWN_CORE_POINTS, TOWER_TOP, VIEW_LIMITS, fitStart, projectPoints, rigPlacement } from '../src/scripts/atrani-blender/framing.ts';

const DEG = Math.PI / 180;
const base = { q: START_VIEW.startQ, az: 0, pol: START_VIEW.polarDeg * DEG };
const dt = 1 / 60;

test('three zoom levels: default, closer (about 1.6x), close (about 2.4x)', () => {
  assert.deepEqual(ZOOM_LEVELS, [1, 1.6, 2.4]);
});

test('zoom steps ease between levels in 0.6 s and clamp at the ends', () => {
  const z = createZoom(0);
  assert.equal(zoomValue(z), 1);
  assert.equal(zoomTo(z, 1), true);
  assert.equal(zoomTo(z, -3), true); // clamps to level 0, still a change in flight
  const z2 = createZoom(0);
  zoomTo(z2, 1);
  let prev = zoomValue(z2), steps = 0;
  while (zoomStep(z2, dt)) { const v = zoomValue(z2); assert.ok(v >= prev - 1e-12 && v <= 1.6 + 1e-12); prev = v; steps++; }
  assert.ok(Math.abs(steps * dt - ZOOM_SECONDS) < 0.05, `${steps} steps`);
  assert.ok(Math.abs(zoomValue(z2) - 1.6) < 1e-9);
  assert.equal(zoomTo(z2, 1), false, 'no change at the same level');
  zoomTo(z2, 99);
  while (zoomStep(z2, dt));
  assert.equal(z2.index, 2);
  assert.ok(Math.abs(zoomValue(z2) - 2.4) < 1e-9);
});

test('a zoom started in flight continues from the current value (no jump)', () => {
  const z = createZoom(0);
  zoomTo(z, 2);
  for (let i = 0; i < 20; i++) zoomStep(z, dt);
  const mid = zoomValue(z);
  zoomTo(z, 0);
  assert.ok(Math.abs(zoomValue(z) - mid) < 1e-9);
});

test('the pan path runs along the waterfront, soft limits cover the travel', () => {
  assert.deepEqual(pathOffset(0).map(v => v + 0), [0, 0, 0]);
  assert.equal(pathOffset(1)[0], PAN_UNIT);
  const end = base.q + TRAVEL.dq;
  assert.ok(base.q > PAN_LIMITS[0] && end < PAN_LIMITS[1], `${base.q}..${end} in ${PAN_LIMITS}`);
});

test('one pass lasts 25-40 s, starts and ends at rest, and the cycle is a ping-pong', () => {
  assert.ok(TRAVEL.sweep >= 25 && TRAVEL.sweep <= 40);
  assert.equal(cycleAt(0).p, 0);
  assert.equal(cycleAt(TRAVEL.sweep).p, 1);
  assert.equal(cycleAt(TRAVEL.sweep + TRAVEL.pause / 2).resting, true);
  assert.equal(cycleAt(TRAVEL.sweep + TRAVEL.pause + TRAVEL.sweep / 2).dir, -1);
  assert.ok(Math.abs(cycleAt(TRAVEL.sweep + TRAVEL.pause + TRAVEL.sweep).p) < 1e-9);
  // velocity is zero at the ends of a pass (ease in and out)
  const v0 = (cycleAt(dt).p - cycleAt(0).p) / dt, v1 = (cycleAt(TRAVEL.sweep).p - cycleAt(TRAVEL.sweep - dt).p) / dt;
  assert.ok(v0 < 1e-3 && v1 < 1e-3, `${v0} ${v1}`);
});

test('the travel curve never jerks: pose steps at 60 fps stay tiny over two cycles', () => {
  let tau = 0, prev = travelPose(base, cycleAt(0).p), worstQ = 0, worstAz = 0, worstPol = 0, prevD = null, accel = 0;
  const total = 2 * 2 * (TRAVEL.sweep + TRAVEL.pause);
  for (let i = 1; i < total / dt; i++) {
    tau = i * dt;
    const c = travelPose(base, cycleAt(tau).p);
    const d = [c.q - prev.q, c.az - prev.az, c.pol - prev.pol];
    worstQ = Math.max(worstQ, Math.abs(d[0])); worstAz = Math.max(worstAz, Math.abs(d[1])); worstPol = Math.max(worstPol, Math.abs(d[2]));
    if (prevD) accel = Math.max(accel, Math.abs(d[0] - prevD[0]));
    prevD = d; prev = c;
  }
  assert.ok(worstQ * PAN_UNIT < 0.1, `max ${worstQ * PAN_UNIT} m per frame`); // 6 m/s at most
  assert.ok(worstAz < 0.06 * DEG, `${worstAz / DEG} deg per frame`);
  assert.ok(worstPol < 0.06 * DEG);
  assert.ok(accel * PAN_UNIT < 0.005, `acceleration ${accel * PAN_UNIT} m per frame^2`);
});

test('the curve travels west to east with a gentle azimuth drift and a slight crane arc', () => {
  const a = travelPose(base, 0), m = travelPose(base, 0.5), b = travelPose(base, 1);
  assert.deepEqual(a, base);
  assert.ok(b.q > a.q && b.az > a.az);
  assert.ok(b.q - a.q >= 0.5 && b.az - a.az <= 25 * DEG);
  assert.ok(m.pol - a.pol > 0 && m.pol - a.pol < 4 * DEG && b.pol - a.pol < 4 * DEG);
});

function run(tr, seconds, o = {}) {
  let pose = o.pose ?? { ...base }, last = null;
  for (let i = 0; i < seconds / dt; i++) {
    const r = tickTravel(tr, dt, pose, o.busy ?? false, o.zoomed ?? false);
    if (r) { pose = r; last = r; }
  }
  return { pose, last };
}

test('the travel rests for the first moment, then moves east', () => {
  const tr = createTravel(base, false);
  const r1 = run(tr, TRAVEL.delay * 0.9);
  assert.deepEqual(r1.pose, base);
  const r2 = run(tr, 10, { pose: r1.pose });
  assert.ok(r2.pose.q > base.q + 0.02 && r2.pose.az > 0);
});

test('reduced motion / hold: the travel never writes a pose', () => {
  const tr = createTravel(base, true);
  assert.equal(tickTravel(tr, 1, base, false, false), null);
  assert.equal(run(tr, 120).last, null);
});

test('any interaction pauses it at once; it resumes after 8 s of quiet, from where the camera is, without a jump', () => {
  const tr = createTravel(base, false);
  const running = run(tr, 12);
  const mid = running.pose;
  interrupt(tr);
  assert.equal(tickTravel(tr, dt, mid, false, false), null, 'paused immediately');
  // the visitor moved the camera elsewhere
  const moved = { q: mid.q - 0.4, az: mid.az + 20 * DEG, pol: mid.pol + 10 * DEG };
  const early = run(tr, TRAVEL.idle - 0.5, { pose: moved });
  assert.equal(early.last, null, 'still waiting before 8 s');
  let first = null;
  for (let i = 0; i < 2 / dt && !first; i++) first = tickTravel(tr, dt, moved, false, false);
  assert.ok(first, 'resumed after about 8 s');
  assert.ok(Math.abs(first.q - moved.q) < 0.02 && Math.abs(first.az - moved.az) < 1 * DEG && Math.abs(first.pol - moved.pol) < 1 * DEG, 'no jump on resume');
});

test('activity keeps resetting the idle clock; zoomed in the travel never resumes by itself', () => {
  const tr = createTravel(base, false);
  interrupt(tr);
  for (let i = 0; i < 20; i++) assert.equal(run(tr, 5, { busy: true }).last, null);
  const z = run(tr, 60, { zoomed: true });
  assert.equal(z.last, null);
  assert.ok(run(tr, TRAVEL.idle + 1).last, 'back at the default zoom it resumes after the idle time');
});

test('merging after a resume is smooth over TRAVEL.blend seconds and ends on the curve', () => {
  const tr = createTravel(base, false);
  interrupt(tr);
  const far = { q: base.q + 0.3, az: 40 * DEG, pol: 40 * DEG };
  run(tr, TRAVEL.idle + 0.1, { pose: far });
  assert.ok(tr.blendSeconds > TRAVEL.blend && tr.blendSeconds <= 8, `merge takes ${tr.blendSeconds} s`);
  let pose = far, worst = 0;
  for (let i = 0; i < (tr.blendSeconds + 1) / dt; i++) {
    const r = tickTravel(tr, dt, pose, false, false);
    worst = Math.max(worst, Math.abs(r.az - pose.az), Math.abs(r.pol - pose.pol));
    pose = r;
  }
  assert.ok(worst < 0.15 * DEG, `${worst / DEG} deg per frame`);
  assert.ok(pose.az < 25 * DEG && pose.pol < base.pol + 6 * DEG, 'ended on the curve');
});

test('the pause button stops the travel for good; pressing again resumes it', () => {
  const tr = createTravel(base, false);
  run(tr, 5);
  setTravelOn(tr, false);
  assert.equal(run(tr, 120).last, null);
  setTravelOn(tr, true);
  assert.ok(run(tr, 1).last, 'resumes at once');
});

test('cycleTimeFor inverts cycleAt', () => {
  for (const dir of [1, -1]) for (const p of [0.05, 0.3, 0.5, 0.8, 0.95]) {
    const c = cycleAt(cycleTimeFor(p, dir));
    assert.ok(Math.abs(c.p - p) < 1e-6 && c.dir === dir, `${p} ${dir}`);
  }
});

// ---- the start view ---------------------------------------------------------------------------

const fit = aspect => {
  const s = aspect >= 1.3 ? START_VIEW.wide : START_VIEW.phone;
  const az = START_VIEW.azimuthDeg * DEG, pol = START_VIEW.polarDeg * DEG;
  return { fit: fitStart({ azimuth: az, polar: pol, fovDeg: START_VIEW.fovDeg, aspect, ...s }), az, pol, s };
};

for (const aspect of [1440 / 641, 1440 / 720, 390 / 429]) {
  test(`start view at aspect ${aspect.toFixed(2)}: the town core spans its share of the width, centred`, () => {
    const { fit: f, az, pol, s } = fit(aspect);
    const b = projectPoints(f.pivot, az, pol, f.distance, START_VIEW.fovDeg, aspect, TOWN_CORE_POINTS);
    assert.ok(Math.abs((b.maxX - b.minX) / 2 - s.share) < 2e-3, `half width ${(b.maxX - b.minX) / 2}`);
    assert.ok(Math.abs(b.maxX + b.minX) < 2e-3);
    if (s.top !== undefined) {
      const t = projectPoints(f.pivot, az, pol, f.distance, START_VIEW.fovDeg, aspect, [TOWER_TOP]);
      assert.ok(Math.abs(t.maxY - s.top) < 2e-3, `tower top at ${t.maxY}`);
    }
  });
}
test('wide stage: the town core is 75-85 % of the canvas width (the share is a half width in NDC)', () => {
  assert.ok(START_VIEW.wide.share >= 0.75 && START_VIEW.wide.share <= 0.85);
});

test('the camera distance does not change when the town turns, tilts or travels, only with the zoom level', () => {
  const { fit: f } = fit(1440 / 641);
  const common = { pivot0: f.pivot, distance0: f.distance, baseAzimuth: START_VIEW.azimuthDeg * DEG, zoomMax: 2.4 };
  const ref = rigPlacement({ ...common, q: START_VIEW.startQ, az: 0, pol: START_VIEW.polarDeg * DEG, zoom: 1 });
  for (const az of [VIEW_LIMITS.azimuthDeg[0], -10, 0, 20, VIEW_LIMITS.azimuthDeg[1]]) for (const pol of [VIEW_LIMITS.polarDeg[0], 20, VIEW_LIMITS.polarDeg[1]]) {
    const p = rigPlacement({ ...common, q: START_VIEW.startQ, az: az * DEG, pol: pol * DEG, zoom: 1 });
    assert.ok(Math.abs(Math.hypot(p.eye[0] - p.pivot[0], p.eye[1] - p.pivot[1], p.eye[2] - p.pivot[2]) - f.distance) < 1e-6);
    assert.deepEqual(p.pivot, ref.pivot, 'the pivot, and so the town on screen, stays put while turning');
  }
  for (const q of [PAN_LIMITS[0], 0, PAN_LIMITS[1]]) {
    const p = rigPlacement({ ...common, q, az: 0.3, pol: 0.5, zoom: 1 });
    assert.ok(Math.abs(p.distance - f.distance) < 1e-9);
  }
  for (const [i, z] of ZOOM_LEVELS.entries()) {
    const p = rigPlacement({ ...common, q: 0, az: 0, pol: 0.4, zoom: z });
    assert.ok(Math.abs(p.distance - f.distance / z) < 1e-9, `level ${i}`);
  }
});

test('limits: azimuth and elevation windows are sane for the close view', () => {
  assert.ok(VIEW_LIMITS.azimuthDeg[0] < 0 && VIEW_LIMITS.azimuthDeg[1] > 0);
  assert.ok(START_VIEW.azimuthDeg + VIEW_LIMITS.azimuthDeg[1] < 80, 'the pan direction stays readable (cos of the azimuth well above 0)');
  assert.ok(START_VIEW.polarDeg > VIEW_LIMITS.polarDeg[0] && START_VIEW.polarDeg < VIEW_LIMITS.polarDeg[1]);
  const travelAz = TRAVEL.dazDeg;
  assert.ok(travelAz <= VIEW_LIMITS.azimuthDeg[1]);
  assert.ok(START_VIEW.polarDeg + TRAVEL.dpolDeg + TRAVEL.polEndDeg < VIEW_LIMITS.polarDeg[1]);
});

test('the ink sheet starts at the second level and goes three steps closer', () => {
  const zoom = createZoom(1, JP_ZOOM_LEVELS);
  let steps = 0;
  while (zoomTo(zoom, zoom.index + 1)) { zoom.t = 1; steps++; }
  assert.equal(steps, 3);
  assert.deepEqual(JP_ZOOM_LEVELS.slice(0, 3), ZOOM_LEVELS);
  assert.equal(createZoom(0).levels, ZOOM_LEVELS);
});
