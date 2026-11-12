import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bakeAO, aoDirections, createAOBaker } from '../src/lib/atrani/ao.mjs';

// A 20 × 20 m floor with a 6 m wall standing on it along x = 0.
function scene() {
  const floor = new THREE.PlaneGeometry(20, 20, 20, 20).rotateX(-Math.PI / 2);
  const wall = new THREE.BoxGeometry(0.4, 6, 20).translate(0, 3, 0);
  return [floor, wall].map(g => g.toNonIndexed());
}
const positionsOf = geometries => {
  const out = [];
  for (const g of geometries) out.push(...g.getAttribute('position').array);
  return new Float32Array(out);
};

test('16 cosine-weighted directions cover the hemisphere deterministically', () => {
  const dirs = aoDirections(16);
  assert.equal(dirs.length, 16);
  for (const [x, y, z] of dirs) { assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-6); assert.ok(z > 0); }
  assert.deepEqual(aoDirections(16), dirs);
});

test('a vertex at the foot of a wall is darker than one in the open', () => {
  const occluders = positionsOf(scene());
  const points = new Float32Array([0.4, 0.01, 0, 9, 0.01, 9, 0.4, 5.9, 0]);
  const normals = new Float32Array([0, 1, 0, 0, 1, 0, 1, 0, 0]);
  const ao = bakeAO(occluders, points, normals, { rays: 16, maxDistance: 8 });
  assert.equal(ao.length, 3);
  assert.ok(ao[1] > 0.95, `open floor ${ao[1]}`);
  assert.ok(ao[0] < 0.8, `wall foot ${ao[0]}`);
  assert.ok(ao[0] >= 0.2, `floor is clamped ${ao[0]}`);
  assert.ok(ao[2] > ao[0], `top of the wall face ${ao[2]} vs foot ${ao[0]}`);
});

test('bakeAO is deterministic', () => {
  const occluders = positionsOf(scene());
  const points = new Float32Array([1, 0.01, 2, 3, 0.01, -4]);
  const normals = new Float32Array([0, 1, 0, 0, 1, 0]);
  assert.deepEqual(bakeAO(occluders, points, normals), bakeAO(occluders, points, normals));
});

test('probes take the occlusion of the surface they sit on', () => {
  const baker = createAOBaker(positionsOf(scene()));
  // A shutter 0.15 m in front of the wall foot, and a sun lounger out on the open floor.
  const [foot, open] = baker.probes(new Float32Array([0.35, 0.3, 0, 7, 0.3, -7]));
  assert.ok(open > 0.95, `open ${open}`);
  assert.ok(foot < 0.85, `foot ${foot}`);
});
