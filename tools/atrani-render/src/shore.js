// Everything in front of the arcade: the dark sand beach, umbrellas and boats, the breakwater rocks under the church,
// the seabed and the sea patch whose outer edge dissolves into transparency (the fade lives in the `fade` attribute
// and is applied by the alpha pass only).
import * as THREE from 'three/webgpu';
import { hash, hex, noise2, smoothLine, pointInRing } from './kit.js';
import { waveAt } from '../../../src/lib/atrani/sea.mjs';
import { LEVEL, FRONT, SOUTH_CUT } from './town.js';

/**
 * Water line, south-west → north-east. The real beach is a diagonal band between the quay under the west arm and the
 * arcade; the open sea lies to the south-east. From the promontory on, the line follows the foot of the road wall.
 */
const SHORE_POINTS = [[-11, 103.5], [0, 106.5], [14, 104.5], [28, 97.5], [41, 87], [54, 76], [67, 65.5], [80, 56.5], [91, 49.5], [98.5, 44.5], [104, 41.5]];
/** The paved quay: this far from the wall face along the arcade and the west arm … */
const QUAY = 7.5;
/** … widening into the small square in the corner where the road down from the SS163 arrives. */
const SQUARE = [[-4, 44], [12, 38], [31, 41.5], [35.5, 54], [12, 64.5], [-6, 66]];
const SEA_REACH = 38, SEA_FADE = 22;
export const WAVE_TIME = 3.2; // frozen instant of the swell

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function buildShore(B, frame, viaduct) {
  // The shore starts at the cut end of the west arm and continues east along the promontory wall, a little off its face.
  const east = [];
  for (let s = 0; s <= frame.length; s += 2) { const p = frame.world(s, 0, FRONT + 1.6); if (p[0] > 106.5) east.push([p[0], p[2]]); }
  const start = frame.world(0, 0, FRONT + 1);
  const shore = smoothLine([[start[0] - 6, SOUTH_CUT + 1.5], [start[0], SOUTH_CUT + 2.5], ...SHORE_POINTS, ...east], 1);
  /** Signed distance to the water line: positive on land. */
  const shoreDist = (x, z) => {
    let best = Infinity, sign = 1;
    for (let i = 0; i < shore.length - 1; i++) {
      const a = shore[i], b = shore[i + 1], dx = b[0] - a[0], dz = b[1] - a[1];
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
      const px = a[0] + dx * t - x, pz = a[1] + dz * t - z, d = px * px + pz * pz;
      if (d < best) { best = d; sign = dx * (z - a[1]) - dz * (x - a[0]) < 0 ? 1 : -1; }
    }
    return Math.sqrt(best) * sign;
  };
  const beachHeight = d => (d >= 0 ? Math.min(LEVEL.beach - 0.06, 2.9 * (1 - Math.exp(-d / 7.5))) : Math.max(-3.6, d * 0.16));
  const fadeAt = (x, z, d) => {
    let f = smooth(-SEA_REACH, -SEA_REACH + SEA_FADE, d);
    // The sea stays in front: it dies out behind the cut of the west arm and behind the bastion.
    if (x < -8) f *= 1 - smooth(-8, -26, x) * (1 - smooth(SOUTH_CUT + 4, SOUTH_CUT + 16, z));
    if (x > 132) f *= 1 - smooth(132, 144, x) * (1 - smooth(14, 30, z));
    f *= smooth(-52, -30, x) * (1 - smooth(140, 156, x));
    return f;
  };
  // ---- Ground and seabed on one grid.
  const X0 = -50, X1 = 162, Z0 = 0, Z1 = 150, STEP = 1;
  const nx = Math.round((X1 - X0) / STEP), nz = Math.round((Z1 - Z0) / STEP);
  const D = new Float32Array((nx + 1) * (nz + 1)), OFF = new Float32Array((nx + 1) * (nz + 1));
  // Offset from the road axis tells land under the wall from open ground.
  const axisPts = []; for (let s = 0; s <= frame.length; s += 1) { const p = frame.point(s), n = frame.south(s); axisPts.push([p[0], p[1], n[0], n[1]]); }
  const offsetAt = (x, z) => { let best = Infinity, off = 0; for (const [ax, az, sx, sz] of axisPts) { const d = (x - ax) ** 2 + (z - az) ** 2; if (d < best) { best = d; off = (x - ax) * sx + (z - az) * sz; } } return off; };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = X0 + i * STEP, z = Z0 + j * STEP; D[j * (nx + 1) + i] = shoreDist(x, z); OFF[j * (nx + 1) + i] = offsetAt(x, z); }
  const SAND = hex('#5f5d5a'), WET = hex('#3a3938'), BED = hex('#d8d3bd');
  const waterP = [], waterN = [], waterF = [];
  const wave = (x, z, d) => waveAt(x * 1.9, z * 1.9, WAVE_TIME).height * 0.22 * smooth(0.2, -5, d);
  const mixTint = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const PAVED = hex('#b9b2a4');
  /** 1 on the quay, 0 on the sand, a soft metre in between. */
  const quayAt = (x, z, off) => Math.max(1 - smooth(QUAY - 0.6, QUAY + 0.6, off - FRONT), pointInRing([x, z], SQUARE) ? 1 : 0);
  // Dry sand darkens to wet sand at the water line and pales into the seabed below it; the quay is paved.
  const groundTint = (d, q) => (d > 0 ? mixTint(mixTint(WET, SAND, smooth(0.6, 3.2, d)), PAVED, q) : mixTint(WET, BED, smooth(-0.1, -2.2, d)));
  const height = (d, q = 0) => (d > 0 ? beachHeight(d) + q * (LEVEL.beach + 0.25 - beachHeight(d)) : beachHeight(d));
  // Land exists only in front of the wall, between the two ends of the picture.
  const landD = (x, z, d, off) => (z > SOUTH_CUT || x > 106 || off < FRONT - 1.7 ? Math.min(d, -1.2) : d);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const idx = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
    const c = idx.map(([a, b]) => { const x = X0 + a * STEP, z = Z0 + b * STEP, off = OFF[b * (nx + 1) + a]; const d = landD(x, z, D[b * (nx + 1) + a], off); return { x, z, d, off, q: d > 0 ? quayAt(x, z, off) : 0 }; });
    const dAvg = (c[0].d + c[1].d + c[2].d + c[3].d) / 4;
    // Under the wall and the town there is no ground to draw.
    const hidden = c.every(p => p.off < FRONT - 1.7) && c.every(p => p.z < SOUTH_CUT && p.x < 106);
    if (!hidden && c.every(p => p.d > -SEA_REACH - 1)) {
      const P = c.map(p => [p.x, height(p.d, p.q) + (p.d > 1 && p.q < 0.5 ? (hash(p.x, p.z, 2) - 0.5) * 0.05 : 0), p.z]);
      const order = [0, 3, 2, 1];
      B.quadT(dAvg > -0.4 ? 'sand' : 'seabed', order.map(k => P[k]), order.map(k => groundTint(c[k].d, c[k].q)));
    }
    // Water over everything below the line, a little under the sand at the edge.
    if (c.some(p => p.d < 0.5) && c.every(p => p.d > -SEA_REACH) && c.some(p => fadeAt(p.x, p.z, p.d) > 0.004)) {
      const P = c.map(p => [p.x, wave(p.x, p.z, p.d), p.z]);
      for (const k of [0, 3, 2, 0, 2, 1]) { waterP.push(...P[k]); waterF.push(fadeAt(c[k].x, c[k].z, c[k].d)); }
    }
  }
  // Smooth normals from the analytic swell.
  for (let i = 0; i < waterP.length; i += 3) {
    const x = waterP[i], z = waterP[i + 2], e = 0.3, d = shoreDist(x, z);
    const hx = wave(x + e, z, d) - wave(x - e, z, d), hz = wave(x, z + e, d) - wave(x, z - e, d);
    const n = new THREE.Vector3(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
    waterN.push(n.x, n.y, n.z);
  }
  const waterGeometry = new THREE.BufferGeometry();
  waterGeometry.setAttribute('position', new THREE.Float32BufferAttribute(waterP, 3));
  waterGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(waterN, 3));
  waterGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(waterP.filter((_, i) => i % 3 !== 1).map(v => v / 6), 2));
  waterGeometry.setAttribute('fade', new THREE.Float32BufferAttribute(waterF, 1));

  // Foam: a thin white lace on the wet sand at the water line, swelling and thinning along the shore.
  for (let i = 0; i < shore.length - 1; i++) {
    const a = shore[i], b = shore[i + 1];
    if (a[0] < -12 || a[0] > 103) continue;
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), n = [dz / l, -dx / l];
    const w = k => Math.max(0, 0.16 + 0.34 * noise2(k * 0.21, 3.7) + 0.2 * noise2(k * 0.9, 9.1)), o = k => 0.25 * noise2(k * 0.13, 5.5);
    const w0 = w(i), w1 = w(i + 1), o0 = o(i), o1 = o(i + 1);
    if (w0 + w1 < 0.06) continue;
    const y = 0.035;
    B.quad('paint', [a[0] + n[0] * (o0 - w0), y, a[1] + n[1] * (o0 - w0)], [b[0] + n[0] * (o1 - w1), y, b[1] + n[1] * (o1 - w1)], [b[0] + n[0] * (o1 + w1), y + 0.03, b[1] + n[1] * (o1 + w1)], [a[0] + n[0] * (o0 + w0), y + 0.03, a[1] + n[1] * (o0 + w0)], hex('#f4f6f4'));
    // A second, fainter line a little way out, where the last wave is breaking.
    const v0 = Math.max(0, 0.5 * noise2(i * 0.17, 21.3)) * 0.35, v1 = Math.max(0, 0.5 * noise2((i + 1) * 0.17, 21.3)) * 0.35, off = -2.6 + 0.5 * noise2(i * 0.08, 13);
    if (v0 + v1 > 0.05) B.quad('paint', [a[0] + n[0] * (off - v0), 0.07, a[1] + n[1] * (off - v0)], [b[0] + n[0] * (off - v1), 0.07, b[1] + n[1] * (off - v1)], [b[0] + n[0] * (off + v1), 0.07, b[1] + n[1] * (off + v1)], [a[0] + n[0] * (off + v0), 0.07, a[1] + n[1] * (off + v0)], hex('#eef3f2'));
  }

  // ---- Umbrellas and loungers in rows parallel to the arcade.
  const WHITE = hex('#f4f1e9'), BLUE = hex('#2d6cab'), POLE = hex('#e9e6dd');
  const umbrellas = [];
  const sFrom = viaduct.numbered(2).s, sTo = viaduct.numbered(8).s + 6;
  for (let row = 0; row < 4; row++) for (let s = sFrom; s < sTo; s += 4.3) {
    const [x, , z] = frame.world(s + (row % 2) * 2.15, 0, FRONT + QUAY + 4 + row * 4.6), d = shoreDist(x, z);
    if (d < 5 || pointInRing([x, z], SQUARE)) continue;
    const y = beachHeight(d), t = frame.tangent(s), yaw = -Math.atan2(t[1], t[0]) * 180 / Math.PI;
    const open = hash(row, s, 7) < 0.72;
    B.cyl('paint', x, y + 1.15, z, 0.025, 0.025, 2.3, 6, POLE);
    if (open) {
      const R = 1.3, top = y + 2.42, rim = y + 2.02;
      for (let k = 0; k < 8; k++) {
        const a0 = k / 8 * Math.PI * 2, a1 = (k + 1) / 8 * Math.PI * 2, tint = k % 2 ? BLUE : WHITE;
        const p0 = [x + Math.cos(a0) * R, rim, z + Math.sin(a0) * R], p1 = [x + Math.cos(a1) * R, rim, z + Math.sin(a1) * R];
        B.tri('fabric', [x, top, z], p1, p0, tint); B.tri('fabric', [x, top, z], p0, p1, tint);
        // Valance.
        B.quad('fabric', [p0[0], rim - 0.16, p0[2]], [p1[0], rim - 0.16, p1[2]], p1, p0, tint);
      }
    } else {
      B.cyl('fabric', x, y + 1.75, z, 0.03, 0.14, 1.25, 8, hash(row, s, 8) < 0.5 ? WHITE : BLUE);
    }
    for (const side of [-0.62, 0.62]) {
      const lx = x + t[0] * side, lz = z + t[1] * side, n = frame.south(s);
      const cx = lx + n[0] * 0.75, cz = lz + n[1] * 0.75, fab = hash(row, s, side, 9) < 0.6 ? BLUE : WHITE;
      B.box('paint', cx, y + 0.3, cz, 0.6, 0.05, 1.85, yaw, WHITE);
      B.box('fabric', cx + n[0] * 0.15, y + 0.345, cz + n[1] * 0.15, 0.52, 0.04, 1.3, yaw, fab);
      const m = new THREE.Matrix4().makeRotationY(yaw * Math.PI / 180).multiply(new THREE.Matrix4().makeRotationX(0.75)).setPosition(cx - n[0] * 0.72, y + 0.52, cz - n[1] * 0.72);
      B.geo('fabric', new THREE.BoxGeometry(0.56, 0.04, 0.62), m, fab);
      for (const [a, b] of [[-0.27, -0.8], [0.27, -0.8], [-0.27, 0.8], [0.27, 0.8]]) B.box('paint', cx + t[0] * a + n[0] * b, y + 0.15, cz + t[1] * a + n[1] * b, 0.04, 0.3, 0.04, yaw, WHITE);
    }
    umbrellas.push([x, y, z]);
  }

  // ---- Boats pulled up on the sand at the west end, one at anchor.
  const boat = (x, y, z, yawDeg, len, hullTint, trimTint, tilt = 0) => {
    const hull = new THREE.Shape(), h = len / 2, bw = len * 0.17;
    hull.moveTo(-h, 0); hull.quadraticCurveTo(-h * 0.6, bw, 0, bw * 1.02); hull.quadraticCurveTo(h * 0.65, bw, h * 1.05, 0);
    hull.quadraticCurveTo(h * 0.65, -bw, 0, -bw * 1.02); hull.quadraticCurveTo(-h * 0.6, -bw, -h, 0);
    const g = new THREE.ExtrudeGeometry(hull, { depth: len * 0.1, bevelEnabled: true, bevelThickness: len * 0.045, bevelSize: len * 0.035, bevelSegments: 3, curveSegments: 10 });
    g.rotateX(-Math.PI / 2);
    // Taper the hull towards the keel.
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const k = 0.55 + 0.45 * smooth(-len * 0.05, len * 0.13, p.getY(i)); p.setZ(i, p.getZ(i) * k); p.setX(i, p.getX(i) * (0.9 + 0.1 * k)); }
    g.computeVertexNormals();
    const m = new THREE.Matrix4().makeRotationY(yawDeg * Math.PI / 180).multiply(new THREE.Matrix4().makeRotationX(tilt)).setPosition(x, y + len * 0.06, z);
    B.geo('paint', g, m, hullTint);
    const rim = new THREE.ExtrudeGeometry(hull, { depth: len * 0.02, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(0, len * 0.135, 0).scale(1.03, 1, 1.06);
    B.geo('paint', rim, m, trimTint);
    const inner = new THREE.ShapeGeometry(hull, 10).rotateX(-Math.PI / 2).translate(0, len * 0.158, 0).scale(0.9, 1, 0.82);
    B.geo('paint', inner, m, hex('#cdb994'));
    for (const dx of [-0.18, 0.2]) B.geo('paint', new THREE.BoxGeometry(len * 0.05, len * 0.012, bw * 1.7).translate(dx * len, len * 0.165, 0), m, hex('#e8e0cf'));
  };
  const boats = [[23, 70, 22, 4.6, '#f3f1ea', '#2d6cab', 0.12], [16, 73.5, 61, 4.2, '#f3f1ea', '#b9434a', -0.1], [30.5, 65.5, 48, 5.0, '#dfe9ee', '#2a4f6e', 0.1], [8, 82, 35, 4.4, '#f3f1ea', '#3f6a52', 0.14], [2, 78.5, 78, 4.0, '#f3f1ea', '#d49a3a', -0.08], [-4.5, 88.5, 55, 4.4, '#f3f1ea', '#2d6cab', 0.1]];
  for (const [x, z, yawDeg, len, h, t, tilt] of boats) boat(x, beachHeight(shoreDist(x, z)) - 0.05, z, yawDeg, len, hex(h), hex(t), tilt);
  boat(84, wave(84, 66, -12) - 0.22, 66, 50, 5.6, hex('#f3f1ea'), hex('#2d6cab'));
  boat(62, wave(62, 84, -12) - 0.2, 84, 15, 4.6, hex('#f6efe2'), hex('#b9434a'));

  // ---- Rocks: the cliff the bastion stands on and the white breakwater boulders.
  const boulder = (x, y, z, r, tint, squash = 0.75, seed = 1) => {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
      const k = 0.78 + 0.36 * hash(Math.round(v.x * 5), Math.round(v.y * 5), Math.round(v.z * 5), seed) + 0.12 * Math.sin(v.x * 4 + seed) * Math.cos(v.z * 3 - seed);
      p.setXYZ(i, v.x * k, v.y * k * squash, v.z * k);
    }
    g.computeVertexNormals();
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(hash(seed, 1) * 0.8, hash(seed, 2) * 6.3, hash(seed, 3) * 0.8)).scale(new THREE.Vector3(r * (0.85 + hash(seed, 4) * 0.4), r, r * (0.85 + hash(seed, 5) * 0.4))).setPosition(x, y, z);
    B.geo('rock', g, m, tint);
  };
  const CLIFF = hex('#c2b8a5'), PALE = hex('#e3ded2');
  const a9 = viaduct.numbered(9), a10 = viaduct.numbered(10);
  // Cliff under the promontory arches and along the wall foot.
  [[a9.center[0] - 1, 2.2, a9.center[2] + 1.5, 4.6], [a9.center[0] + 3.5, 1.2, a9.center[2] + 5.5, 3.8], [a9.center[0] - 4.5, 0.8, a9.center[2] + 5, 3.0],
    [a10.center[0], 1.6, a10.center[2] + 1, 3.9], [a10.center[0] - 5, 0.6, a10.center[2] + 3.5, 3.0], [105, 1.2, 37.5, 4.2], [101.5, 0.6, 43, 2.6], [119.5, 0.4, 42.5, 2.8], [126.5, 0.3, 41, 2.4]]
    .forEach(([x, y, z, r], i) => boulder(x, y, z, r, CLIFF, 0.85, 20 + i));
  // Breakwater: an arc of pale boulders off the point.
  for (let i = 0; i < 46; i++) {
    const t = i / 45, x = 96.5 + t * 31 + (hash(i, 31) - 0.5) * 2.4, z = 46.2 + Math.sin(t * Math.PI) * 6.5 + (hash(i, 32) - 0.5) * 3.2 - t * 2.5;
    boulder(x, -0.35 + hash(i, 33) * 0.9, z, 0.85 + hash(i, 34) * 1.15, PALE, 0.72, 100 + i);
  }
  // Rocks at the cut end of the west arm, and a low line of them along the edge of the square.
  for (let i = 0; i < 22; i++) boulder(start[0] - 5 + hash(i, 41) * 11, -0.3 + hash(i, 42) * 1.3, SOUTH_CUT - 1 + hash(i, 43) * 7, 0.9 + hash(i, 44) * 1.2, i % 3 ? PALE : CLIFF, 0.75, 200 + i);
  // The cut end of the west flank is dressed as cliff: large rocks stepping down to the water.
  for (let i = 0; i < 26; i++) {
    const x = -22 - hash(i, 51) * 19, up = hash(i, 52);
    boulder(x, 1 + up * 12, SOUTH_CUT + 0.3 + (1 - up) * 3.5 + hash(i, 53) * 1.2, 2.4 + hash(i, 54) * 2.0, CLIFF, 0.9, 400 + i);
  }
  for (let i = 0; i < SQUARE.length - 3; i++) {
    const p = SQUARE[i + 2], q = SQUARE[i + 3], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 1.3);
    for (let k = 0; k < n; k++) { const t = (k + hash(i, k, 45) * 0.6) / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t; boulder(x + (hash(i, k, 46) - 0.5), LEVEL.beach - 0.25, z + (hash(i, k, 47) - 0.5), 0.5 + hash(i, k, 48) * 0.45, PALE, 0.7, 300 + i * 40 + k); }
  }

  return { waterGeometry, shoreDist, height: beachHeight, shore, umbrellas };
}
