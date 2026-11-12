import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sampleWaterMotion } from '../src/scripts/atrani-3d/water.ts';
import { SWELL_SCALE, waveAt, buildSeaGrid, seaEdgeFade } from '../src/lib/atrani/sea.mjs';

test('waves are the miniature swells scaled five times up', () => {
  assert.equal(SWELL_SCALE, 5);
  const v = new THREE.Vector3();
  for (const [x, z, t] of [[0, 0, 0], [12.5, -40, 3.2], [-60, 75, 17.9]]) {
    sampleWaterMotion(x / 5, z / 5, t, v);
    const w = waveAt(x, z, t);
    assert.ok(Math.abs(w.height - v.y * 5) < 1e-9, 'height ×5');
    assert.ok(Math.abs(w.dx - v.x) < 1e-9 && Math.abs(w.dz - v.z) < 1e-9, 'slopes keep their value in metres');
  }
});

test('swell heights stay a gentle sea', () => {
  let max = 0;
  for (let i = 0; i < 400; i++) max = Math.max(max, Math.abs(waveAt(i * 1.7, i * -2.3, i * 0.37).height));
  assert.ok(max > 0.1 && max < 0.45, `max ${max}`);
});

test('the sea grid is 1 m near the shore and 4 m at the far edges', () => {
  const g = buildSeaGrid({ plateMinX: -50, plateMaxX: 150, shoreMinZ: 40, shoreMaxZ: 70 });
  assert.deepEqual([g.bounds.minX, g.bounds.maxX], [-80, 180]);
  assert.ok(g.bounds.minZ <= 40 - 2 && g.bounds.maxZ >= 70 + 90 - 1e-9);
  const xs = [...new Set(Array.from({ length: g.positions.length / 3 }, (_, i) => g.positions[i * 3]))].sort((a, b) => a - b);
  const zs = [...new Set(Array.from({ length: g.positions.length / 3 }, (_, i) => g.positions[i * 3 + 2]))].sort((a, b) => a - b);
  const step = (list, at) => { const i = list.findIndex(v => v >= at); return list[i + 1] - list[i]; };
  assert.ok(step(xs, 50) <= 1.0001 && step(zs, 50) <= 1.0001, 'fine near the shore');
  assert.ok(xs[1] - xs[0] >= 3.9 && zs.at(-1) - zs.at(-2) >= 3.9, 'coarse at the outer edges');
  for (let i = 0; i < g.positions.length; i += 3) assert.equal(g.positions[i + 1], 0);
  assert.equal(g.index.length % 3, 0);
  assert.ok(Math.max(...g.index) < g.positions.length / 3);
});

test('the sea fades to nothing over the last 35 m of each outer edge', () => {
  const b = { minX: -80, maxX: 180, minZ: 38, maxZ: 160 };
  assert.equal(seaEdgeFade(50, 80, b), 1);
  assert.equal(seaEdgeFade(-80, 80, b), 0);
  assert.equal(seaEdgeFade(180, 80, b), 0);
  assert.equal(seaEdgeFade(50, 160, b), 0);
  assert.equal(seaEdgeFade(50, 38, b), 1, 'the shore side is cut by the land, not faded');
  const mid = seaEdgeFade(-80 + 17.5, 80, b);
  assert.ok(mid > 0.3 && mid < 0.7, `mid ${mid}`);
});
