import test from 'node:test';
import assert from 'node:assert/strict';
import { projectPoint, solvePhotoPose } from '../src/lib/atrani/photo-solve.mjs';

const truth = { position: [-8, 11, 133], yawDeg: 54, pitchDeg: 4, rollDeg: 0, vfovDeg: 46 };
const W = 4000, H = 3000;
const world = [
  [70, 12, 80], [90, 18, 60], [110, 25, 40], [130, 30, 30], [150, 40, 10],
  [60, 4, 100], [100, 11, 90], [130, 11, 70], [100, 35, 20], [140, 18, 60], [40, 30, 50],
];

test('projects the optical axis to the image centre and rejects points behind', () => {
  const pose = { position: [0, 0, 0], yawDeg: 90, pitchDeg: 0, rollDeg: 0, vfovDeg: 40 };
  const [u, v] = projectPoint(pose, [50, 0, 0], W, H);
  assert.ok(Math.abs(u - W / 2) < 1e-6 && Math.abs(v - H / 2) < 1e-6);
  assert.equal(projectPoint(pose, [-50, 0, 0], W, H), null);
  const [, vUp] = projectPoint(pose, [50, 5, 0], W, H); assert.ok(vUp < H / 2);   // higher → up in the image
  const [uRight] = projectPoint(pose, [50, 0, 5], W, H); assert.ok(uRight > W / 2); // facing east, south is on the right
  assert.equal(projectPoint(truth, [-8, 11, 200], W, H), null);
});

test('recovers the pose from 10 landmarks with a 15 m / 8° prior offset', () => {
  const landmarks = world.map(w => ({ world: w, pixel: projectPoint(truth, w, W, H) }));
  assert.ok(landmarks.every(l => l.pixel && l.pixel[0] > 0 && l.pixel[0] < W && l.pixel[1] > 0 && l.pixel[1] < H));
  const prior = { position: [-8 + 12, 11, 133 - 9], headingDeg: 62, focal35: 28 };
  const pose = solvePhotoPose({ landmarks, width: W, height: H, prior });
  assert.ok(pose.rmsPx < 2, `rms ${pose.rmsPx}`);
  const d = Math.hypot(...pose.position.map((v, i) => v - truth.position[i]));
  assert.ok(d < 3, `position error ${d}`);
  assert.ok(Math.abs(pose.rmsRatio - pose.rmsPx / Math.hypot(W, H)) < 1e-12);
});

test('needs at least 6 landmarks', () => {
  const landmarks = world.slice(0, 5).map(w => ({ world: w, pixel: projectPoint(truth, w, W, H) }));
  assert.throws(() => solvePhotoPose({ landmarks, width: W, height: H, prior: { position: [0, 0, 0], headingDeg: 0, focal35: 26 } }), /at least 6 landmarks/);
});
