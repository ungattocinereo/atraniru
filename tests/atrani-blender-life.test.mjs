import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPath, sampleAt, smoothProfile, profileAt, createTraffic, addVehicle, stepTraffic, count, drawnLen,
  FWD_BLENDER, REV_BLENDER, toScene, createFlock, stepFlock, gullPose, airborne, createShuttle, shuttleAt,
  buildTriGrid, hitsDown, tightZones, edgeFade, offsetPath, VSPEC,
} from '../src/scripts/atrani-blender/lifesim.ts';

const fwd = () => buildPath(FWD_BLENDER.map(toScene), 1);
const rev = () => buildPath(REV_BLENDER.map(toScene), 1);

test('path: equal arc-length spacing and unit tangents', () => {
  const p = fwd();
  assert.ok(p.length > 330 && p.length < 420, `length ${p.length}`);
  const out = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let i = 1; i < p.n; i++) {
    const d = Math.hypot(p.x[i] - p.x[i - 1], p.z[i] - p.z[i - 1]);
    assert.ok(Math.abs(d - p.step) < p.step * 0.2, `step ${d} vs ${p.step} at ${i}`);
  }
  sampleAt(p, p.length / 2, out);
  assert.ok(Math.abs(Math.hypot(out.tx, out.tz) - 1) < 1e-6);
});

test('road: lanes are mirrored (keep right): forward lane lies on the sea side at the viaduct', () => {
  const f = fwd(), r = rev();
  // same x, forward lane has the larger scene z (toward the sea) on the straight arcade
  const s = { x: 0, z: 0, tx: 0, tz: 0 };
  sampleAt(f, 150, s);
  const fx = s.x, fz = s.z;
  let best = 1e9, rz = 0;
  for (let i = 0; i < r.n; i++) { const d = Math.abs(r.x[i] - fx); if (d < best) { best = d; rz = r.z[i]; } }
  assert.ok(fz > rz, `fwd z ${fz} vs rev z ${rz}`);
});

test('profile: gaps filled, spikes removed, ends held', () => {
  const raw = [NaN, NaN, 10, 10, 10, 40, 10, 10, NaN, NaN, 12, 12, 12, 12, NaN];
  const p = smoothProfile(raw, 1);
  assert.equal(p.length, raw.length);
  assert.ok(Math.max(...p) < 15 && Math.min(...p) > 9);
  assert.ok(Math.abs(profileAt(p, 2, 4) - (p[2] + p[3]) / 2) < 1e-6);
});

function run(seconds, seed, cast) {
  const sim = createTraffic([fwd(), rev()], { max: 12, seed });
  for (const c of cast) addVehicle(sim, ...c);
  const seen = { car: 0, bus: 0, scooter: 0 };
  let minGap = 1e9, maxCount = 0, busesMeet = 0;
  for (let t = 0; t < seconds; t += 1 / 30) {
    stepTraffic(sim, 1 / 30);
    maxCount = Math.max(maxCount, count(sim));
    for (const L of sim.lanes) {
      for (let i = 1; i < L.vehicles.length; i++) {
        const a = L.vehicles[i - 1], b = L.vehicles[i];
        minGap = Math.min(minGap, a.s - a.len / 2 - (b.s + b.len / 2));
        assert.ok(a.s >= b.s, 'order kept');
      }
      for (const v of L.vehicles) { seen[v.type]++; assert.ok(v.v <= v.vmax + 1e-6 && v.v >= 0); }
    }
    // two buses in the same tight corner
    const [A, B] = sim.lanes;
    A.zones.forEach(([a, b], k) => {
      const o = A.mirror[k];
      if (o < 0) return;
      const [c, d] = B.zones[o];
      const x = A.vehicles.some(v => v.type === 'bus' && v.s + v.len / 2 > a && v.s - v.len / 2 < b);
      const y = B.vehicles.some(v => v.type === 'bus' && v.s + v.len / 2 > c && v.s - v.len / 2 < d);
      if (x && y) busesMeet++;
    });
  }
  return { sim, seen, minGap, maxCount, busesMeet };
}

test('traffic: nobody overlaps, all three types appear, the cap holds', () => {
  const r = run(900, 7, [[0, 'car', 60], [0, 'bus', 140], [1, 'scooter', 120], [1, 'bus', 200], [0, 'scooter', 220]]);
  assert.ok(r.minGap > 0, `min gap ${r.minGap}`);
  assert.ok(r.seen.bus > 0 && r.seen.car > 0 && r.seen.scooter > 0);
  assert.ok(r.maxCount <= 12);
});

test('traffic: opposing buses never share a tight bend', () => {
  let meet = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) meet += run(600, seed, [[0, 'bus', 150], [1, 'bus', 150]]).busesMeet;
  assert.equal(meet, 0);
});

test('traffic: tight bends are found on the real road', () => {
  assert.ok(tightZones(fwd()).length >= 1);
});

test('traffic: vehicles grow in and out at the ends', () => {
  const sim = createTraffic([fwd()], { max: 5, seed: 1 });
  const v = addVehicle(sim, 0, 'car', 0);
  assert.ok(edgeFade(sim.lanes[0], v) < 0.5);
  v.s = 100; assert.equal(edgeFade(sim.lanes[0], v), 1);
  v.s = sim.lanes[0].path.length; assert.ok(edgeFade(sim.lanes[0], v) < 0.5);
  assert.ok(drawnLen('bus') > drawnLen('car') * 2);
});

const perches = Array.from({ length: 22 }, (_, i) => ({ x: i * 4, y: 2, z: 50 + (i % 5) * 6, kind: 'beach' }));

test('gulls: at most maxAir airborne, no shared perch, all land, count constant', () => {
  const f = createFlock(perches, 14, 3, 5, 2);
  let maxAir = 0, takeoffs = 0, was = airborne(f);
  for (let t = 0; t < 1500; t += 1 / 30) {
    stepFlock(f, 1 / 30);
    const air = airborne(f);
    if (air > was) takeoffs += air - was;
    was = air;
    maxAir = Math.max(maxAir, air);
    const used = new Set();
    f.gulls.forEach(g => { if (g.mode === 'perched') { assert.ok(!used.has(g.perch), 'perch shared'); used.add(g.perch); } });
  }
  assert.ok(maxAir <= 3 && maxAir >= 2, `max air ${maxAir}`);
  assert.ok(takeoffs > 20, `takeoffs ${takeoffs}`);
  assert.equal(f.gulls.length, 14);
  const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fold: 0, flap: 0 };
  f.gulls.forEach((g, i) => {
    gullPose(f, i, pose);
    if (g.mode === 'perched') { assert.equal(pose.y >= f.perches[g.perch].y - 1e-9, true); assert.equal(pose.fold >= 0.5, true); }
  });
});

test('gulls: flights stay over the beach and the bay, away from the camera side', () => {
  const f = createFlock(perches, 14, 3, 9, 3);
  const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fold: 0, flap: 0 };
  for (let t = 0; t < 600; t += 1 / 20) {
    stepFlock(f, 1 / 20);
    f.gulls.forEach((g, i) => {
      if (g.mode !== 'flying') return;
      gullPose(f, i, pose);
      assert.ok(pose.z < 140 && pose.z > 20, `z ${pose.z}`);
      assert.ok(pose.y < 30 && pose.y > 0, `y ${pose.y}`);
    });
  }
});

test('shuttle: crosses, dwells hidden at the ends, comes back, is continuous', () => {
  const sh = createShuttle(300, 2.5, 20);
  let t0 = shuttleAt(sh, 0);
  assert.equal(t0.visible, false);
  const mid = shuttleAt(sh, 20 + 60);
  assert.ok(mid.visible && mid.dir === 1 && Math.abs(mid.s - 150) < 1);
  assert.equal(shuttleAt(sh, 20 + 120 + 10).visible, false);
  const back = shuttleAt(sh, 20 + 120 + 20 + 60);
  assert.ok(back.visible && back.dir === -1 && Math.abs(back.s - 150) < 1);
  let prev = shuttleAt(sh, 0).s;
  for (let t = 0.1; t < sh.cycle * 2; t += 0.1) {
    const s = shuttleAt(sh, t);
    if (s.visible && shuttleAt(sh, t - 0.1).visible) assert.ok(Math.abs(s.s - prev) < 0.6, `jump at ${t}`);
    prev = s.s;
  }
  assert.ok(Math.abs(shuttleAt(sh, 1.3).s - shuttleAt(sh, 1.3 + sh.cycle).s) < 1e-6);
});

test('shuttle: a stop on the way holds still for its duration', () => {
  const sh = createShuttle(200, 5, 5, [{ s: 100, dur: 8 }]);
  const a = shuttleAt(sh, 5 + 100 / 5 * 1.25 + 2), b = shuttleAt(sh, 5 + 100 / 5 * 1.25 + 6);
  assert.equal(a.s, 100); assert.equal(b.s, 100);
  assert.ok(!a.moving && a.visible);
});

test('triangle grid: highest surface under a point, gaps are empty', () => {
  // a roof at y=10 over a floor at y=0 (two triangles each), x,z in 0..10
  const pos = [0,10,0, 10,10,0, 0,10,10,  10,10,0, 10,10,10, 0,10,10,  0,0,0, 10,0,0, 0,0,10,  10,0,0, 10,0,10, 0,0,10];
  const g = buildTriGrid(pos, null, [-5, -5, 20, 20], 4);
  const h = hitsDown(g, 3, 3);
  assert.deepEqual(h.map(v => Math.round(v)), [10, 0]);
  assert.deepEqual(hitsDown(g, 15, 15), []);
  const slope = buildTriGrid([0,0,0, 10,10,0, 0,0,10], null, [-5, -5, 20, 20], 4);
  assert.ok(Math.abs(hitsDown(slope, 5, 2)[0] - 5) < 1e-6);
});

test('lanes are pushed apart: offset paths keep right and stay 1.2 m further out', () => {
  const f = fwd(), g = offsetPath(f, 0.6);
  assert.ok(Math.abs(g.length - f.length) < 3);
  // forward lane is on the sea side (larger z) on the straight: the right-hand shift moves it further to +z
  const i = Math.round(150 / f.step), j = Math.round(150 / g.step);
  assert.ok(g.z[j] > f.z[i] + 0.3, `${g.z[j]} vs ${f.z[i]}`);
});

test('exaggeration: cars 1.6x, scooters 2x, buses 1.5x and still clearly the longest', () => {
  assert.equal(VSPEC.car.scale, 1.6); assert.equal(VSPEC.scooter.scale, 2); assert.equal(VSPEC.bus.scale, 1.5);
  assert.ok(drawnLen('bus') > 2.4 * drawnLen('car'));
});

test('bus stop: a bus pauses 3-4 s at the stop, then pulls away smoothly; others queue behind it', () => {
  const lane = fwd(), r = rev();
  const sim = createTraffic([lane, r], { max: 6, seed: 3, stop: [0.5, -2.9], maxBuses: 2 });
  const L = sim.lanes[0];
  assert.ok(L.stopS > 100 && L.stopS < 180, `stop at ${L.stopS}`);
  const bus = addVehicle(sim, 0, 'bus', L.stopS - 60);
  const car = addVehicle(sim, 0, 'car', L.stopS - 90);
  let still = 0, maxStill = 0, dv = 0, lastV = 0, stoppedAt = null, carClose = 1e9;
  for (let t = 0; t < 60; t += 1 / 30) {
    stepTraffic(sim, 1 / 30);
    if (bus.v < 0.05 && Math.abs(bus.s - L.stopS) < 4) { still += 1 / 30; stoppedAt ??= t; maxStill = Math.max(maxStill, still); } else if (still > 0) { still = 0; }
    if (stoppedAt !== null) dv = Math.max(dv, bus.v - lastV);
    lastV = bus.v;
    carClose = Math.min(carClose, bus.s - bus.len / 2 - (car.s + car.len / 2));
  }
  assert.ok(maxStill >= 3 && maxStill <= 4.6, `dwell ${maxStill}`);
  assert.ok(dv <= 2.3 / 30 + 1e-6, 'accelerates smoothly');
  assert.ok(bus.s > L.stopS + 10, 'pulled away');
  assert.ok(carClose > 0, `car never touched the bus (${carClose})`);
});

test('SITA Novociti uses its 7.8 m footprint to admit a safe gap', () => {
  const sim = createTraffic([fwd(), rev()], { max: 5, seed: 2 });
  const car = addVehicle(sim, 0, 'car', 150);
  assert.equal(addVehicle(sim, 0, 'bus', 136), undefined);
  const short = addVehicle(sim, 0, 'bus', 136, -1, true);
  assert.equal(short.type, 'bus');
  assert.equal(short.midibus, true);
  assert.equal(short.len, 7.8);
  assert.ok(car.s - short.s >= (car.len + short.len) / 2 + VSPEC.bus.gap);
});

test('both bus variants share the same spawn cap and normal traffic distances', () => {
  const sim = createTraffic([fwd(), rev()], { max: 8, seed: 163, maxBuses: 2, midibuses: true });
  const lengths = new Set();
  for (let i = 0; i < 600 * 30; i++) {
    stepTraffic(sim, 1 / 30);
    const buses = sim.lanes.flatMap(lane => lane.vehicles).filter(v => v.type === 'bus');
    assert.ok(buses.length <= 2);
    for (const bus of buses) lengths.add(bus.len);
    for (const { vehicles } of sim.lanes) {
      for (let j = 1; j < vehicles.length; j++) {
        const [ahead, behind] = [vehicles[j - 1], vehicles[j]];
        assert.ok(ahead.s - behind.s > (ahead.len + behind.len) / 2);
      }
    }
  }
  assert.deepEqual([...lengths].sort((a, b) => a - b), [7.8, 16.5]);
});
