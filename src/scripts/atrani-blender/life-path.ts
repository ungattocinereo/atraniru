// Spatial path samples and deterministic random numbers shared by the two traffic layers.
export type P2 = [number, number];
export type Rng = () => number;

export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return function next(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const toScene = (p: [number, number]): P2 => [p[0], -p[1]];

// ---------------------------------------------------------------------------------------------
// Paths

// Centripetal Catmull-Rom through the points (ends duplicated), `per` samples per segment.
export function catmullRom(points: P2[], per = 10, closed = false): P2[] {
  const n = points.length;
  if (n < 3) return points.slice();
  const at = (i: number): P2 => closed ? points[((i % n) + n) % n] : points[Math.max(0, Math.min(n - 1, i))];
  const out: P2[] = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const d1 = Math.max(Math.pow(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), 0.5), 1e-4);
    const d2 = Math.max(Math.pow(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), 0.5), 1e-4);
    const d3 = Math.max(Math.pow(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]), 0.5), 1e-4);
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const res: P2 = [0, 0];
      for (let c = 0; c < 2; c++) {
        const a = p0[c], b = p1[c], cc = p2[c], d = p3[c];
        let t1 = (b - a) / d1 - (cc - a) / (d1 + d2) + (cc - b) / d2;
        let t2 = (cc - b) / d2 - (d - b) / (d2 + d3) + (d - cc) / d3;
        t1 *= d2; t2 *= d2;
        const c2 = -3 * b + 3 * cc - 2 * t1 - t2;
        const c3 = 2 * b - 2 * cc + t1 + t2;
        res[c] = b + t1 * t + c2 * t * t + c3 * t * t * t;
      }
      out.push(res);
    }
  }
  if (!closed) out.push(points[n - 1].slice() as P2);
  return out;
}

export type Path = { step: number; n: number; x: Float32Array; z: Float32Array; length: number };
export type Sample = { x: number; z: number; tx: number; tz: number };

// Smooth polyline resampled at an equal arc-length step.
// A copy of a path shifted sideways by d metres to the right of its direction of travel
// (scene x east, z toward the sea: from above the right-hand side of heading (tx, tz) is (-tz, tx)).
export function offsetPath(path: Path, d: number): Path {
  const pts: P2[] = [];
  for (let i = 0; i < path.n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(path.n - 1, i + 1);
    const dx = path.x[b] - path.x[a], dz = path.z[b] - path.z[a];
    const l = Math.hypot(dx, dz) || 1;
    pts.push([path.x[i] - (dz / l) * d, path.z[i] + (dx / l) * d]);
  }
  return buildPath(pts, 1, false);
}

export function buildPath(points: P2[], step = 1, smooth = true): Path {
  const pts = smooth ? catmullRom(points, 12) : points;
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1];
  const n = Math.max(2, Math.ceil(total / step) + 1);
  const d = total / (n - 1);
  const x = new Float32Array(n), z = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = i * d;
    while (j < cum.length - 2 && cum[j + 1] < s) j++;
    const seg = cum[j + 1] - cum[j] || 1;
    const f = Math.min(1, Math.max(0, (s - cum[j]) / seg));
    x[i] = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f;
    z[i] = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f;
  }
  return { step: d, n, x, z, length: total };
}

export function sampleAt(path: Path, s: number, out: Sample): Sample {
  const f = Math.min(path.n - 1.0001, Math.max(0, s / path.step));
  const i = Math.floor(f), t = f - i;
  out.x = path.x[i] + (path.x[i + 1] - path.x[i]) * t;
  out.z = path.z[i] + (path.z[i + 1] - path.z[i]) * t;
  const dx = path.x[i + 1] - path.x[i], dz = path.z[i + 1] - path.z[i];
  const l = Math.hypot(dx, dz) || 1;
  out.tx = dx / l; out.tz = dz / l;
  return out;
}

// Fill gaps (NaN), median over 5 samples, then a light box blur: a ride-height profile from ray hits.
export function smoothProfile(raw: ArrayLike<number>, blur = 2): Float32Array {
  const n = raw.length;
  const a = new Float32Array(n);
  let first = -1, last = -1;
  for (let i = 0; i < n; i++) if (Number.isFinite(raw[i])) { if (first < 0) first = i; last = i; }
  if (first < 0) return a;
  let prev = first;
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(raw[i])) { a[i] = raw[i]; prev = i; continue; }
    if (i < first) { a[i] = raw[first]; continue; }
    if (i > last) { a[i] = raw[last]; continue; }
    let nx = i; while (!Number.isFinite(raw[nx])) nx++;
    const f = (i - prev) / (nx - prev);
    a[i] = raw[prev] + (raw[nx] - raw[prev]) * f;
  }
  const m = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const w: number[] = [];
    for (let k = -2; k <= 2; k++) w.push(a[Math.max(0, Math.min(n - 1, i + k))]);
    w.sort((p, q) => p - q);
    m[i] = w[2];
  }
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let k = -blur; k <= blur; k++) { s += m[Math.max(0, Math.min(n - 1, i + k))]; c++; }
    out[i] = s / c;
  }
  return out;
}

export function profileAt(profile: Float32Array, step: number, s: number): number {
  const f = Math.min(profile.length - 1.0001, Math.max(0, s / step));
  const i = Math.floor(f), t = f - i;
  return profile[i] + (profile[i + 1] - profile[i]) * t;
}

// Radius of curvature (m) at every sample, from the heading change over +-5 m.
export function radii(path: Path): Float32Array {
  const out = new Float32Array(path.n);
  const k = Math.max(1, Math.round(5 / path.step));
  for (let i = 0; i < path.n; i++) {
    const a = Math.max(0, i - k), b = Math.min(path.n - 1, i + k);
    const m = Math.max(a + 1, Math.min(b - 1, i));
    const h1 = Math.atan2(path.z[m] - path.z[a], path.x[m] - path.x[a]);
    const h2 = Math.atan2(path.z[b] - path.z[m], path.x[b] - path.x[m]);
    let dh = Math.abs(h2 - h1);
    if (dh > Math.PI) dh = 2 * Math.PI - dh;
    const len = (b - a) * path.step;
    out[i] = dh < 1e-3 ? 1e4 : len / dh;
  }
  return out;
}
