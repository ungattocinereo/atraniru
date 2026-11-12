// Pinhole projection and camera-pose fitting against hand-marked photo landmarks (local metres, see frame.mjs).
const RAD = Math.PI / 180;

export function cameraBasis({ yawDeg, pitchDeg, rollDeg = 0 }) {
  const yaw = yawDeg * RAD, pitch = pitchDeg * RAD, roll = rollDeg * RAD;
  const forward = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const right0 = [Math.cos(yaw), 0, Math.sin(yaw)];
  const up0 = [
    right0[1] * forward[2] - right0[2] * forward[1],
    right0[2] * forward[0] - right0[0] * forward[2],
    right0[0] * forward[1] - right0[1] * forward[0],
  ];
  const c = Math.cos(roll), s = Math.sin(roll);
  const right = right0.map((v, i) => v * c + up0[i] * s);
  const up = up0.map((v, i) => v * c - right0[i] * s);
  return { forward, right, up };
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** @returns {[number, number] | null} pixel coordinates, or null for points behind the camera */
export function projectPoint(pose, world, width, height) {
  const { forward, right, up } = cameraBasis(pose);
  const d = [world[0] - pose.position[0], world[1] - pose.position[1], world[2] - pose.position[2]];
  const cz = dot(d, forward);
  if (cz <= 1e-6) return null;
  const f = (height / 2) / Math.tan(pose.vfovDeg * RAD / 2);
  return [width / 2 + f * dot(d, right) / cz, height / 2 - f * dot(d, up) / cz];
}

/** Vertical field of view of a frame from its 35 mm-equivalent focal length (43.27 mm diagonal). */
export function vfovFromFocal35(focal35, width, height) {
  const h = 43.27 * height / Math.hypot(width, height);
  return 2 * Math.atan(h / 2 / focal35) / RAD;
}

function nelderMead(fn, start, steps, iterations) {
  const n = start.length;
  let simplex = [start.slice(), ...steps.map((s, i) => start.map((v, j) => (j === i ? v + s : v)))];
  let values = simplex.map(fn);
  for (let it = 0; it < iterations; it++) {
    const order = values.map((v, i) => i).sort((a, b) => values[a] - values[b]);
    simplex = order.map(i => simplex[i]); values = order.map(i => values[i]);
    const centroid = Array.from({ length: n }, (_, j) => simplex.slice(0, n).reduce((s, p) => s + p[j], 0) / n);
    const along = (t) => centroid.map((c, j) => c + t * (simplex[n][j] - c));
    const reflected = along(-1), fr = fn(reflected);
    if (fr < values[0]) {
      const expanded = along(-2), fe = fn(expanded);
      if (fe < fr) { simplex[n] = expanded; values[n] = fe; } else { simplex[n] = reflected; values[n] = fr; }
    } else if (fr < values[n - 1]) {
      simplex[n] = reflected; values[n] = fr;
    } else {
      const contracted = fr < values[n] ? along(-0.5) : along(0.5), fc = fn(contracted);
      if (fc < Math.min(fr, values[n])) { simplex[n] = contracted; values[n] = fc; }
      else {
        for (let i = 1; i <= n; i++) { simplex[i] = simplex[i].map((v, j) => simplex[0][j] + 0.5 * (v - simplex[0][j])); values[i] = fn(simplex[i]); }
      }
    }
  }
  const best = values.indexOf(Math.min(...values));
  return { point: simplex[best], value: values[best] };
}

/**
 * Fits position, yaw, pitch, roll and vertical FOV to landmarks by Nelder–Mead, penalising positions more than
 * 40 m from the GPS prior. Restarts from the best point until the fit stops improving.
 */
export function solvePhotoPose({ landmarks, width, height, prior }) {
  if (!landmarks || landmarks.length < 6) throw new Error(`photo solve needs at least 6 landmarks, got ${landmarks?.length ?? 0}`);
  const toPose = p => ({ position: [p[0], p[1], p[2]], yawDeg: p[3], pitchDeg: p[4], rollDeg: p[5], vfovDeg: p[6] });
  const residuals = pose => landmarks.map(({ world, pixel }) => {
    const q = projectPoint(pose, world, width, height);
    return q ? (q[0] - pixel[0]) ** 2 + (q[1] - pixel[1]) ** 2 : (width + height) ** 2;
  });
  const cost = p => {
    if (p[6] < 5 || p[6] > 120) return 1e18;
    const mean = residuals(toPose(p)).reduce((s, r) => s + r, 0) / landmarks.length;
    const away = Math.hypot(p[0] - prior.position[0], p[1] - prior.position[1], p[2] - prior.position[2]);
    return mean + (away > 40 ? (away - 40) ** 2 * 100 : 0);
  };
  // Pitch from the mean landmark elevation gives Nelder–Mead a fair start.
  const meanUp = landmarks.reduce((s, l) => s + Math.atan2(l.world[1] - prior.position[1], Math.hypot(l.world[0] - prior.position[0], l.world[2] - prior.position[2])), 0) / landmarks.length / RAD;
  let start = [...prior.position, prior.headingDeg, meanUp, 0, vfovFromFocal35(prior.focal35, width, height)];
  let best = { point: start, value: cost(start) };
  for (let round = 0; round < 40; round++) {
    const scale = round < 4 ? 1 : 0.25;
    const result = nelderMead(cost, best.point, [6 * scale, 4 * scale, 6 * scale, 4 * scale, 3 * scale, 2 * scale, 4 * scale], 1500);
    const improved = best.value - result.value;
    if (result.value < best.value) best = result;
    if (round >= 4 && improved < 1e-6) break;
  }
  const pose = toPose(best.point);
  const rmsPx = Math.sqrt(residuals(pose).reduce((s, r) => s + r, 0) / landmarks.length);
  return { ...pose, rmsPx, rmsRatio: rmsPx / Math.hypot(width, height) };
}
