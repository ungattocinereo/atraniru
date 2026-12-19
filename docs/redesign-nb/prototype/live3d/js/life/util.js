// Shared helpers for the life layer: seeded random, easing, arc-length polylines. No allocation in the hot calls.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
export const fract = x => x - Math.floor(x);
export const TAU = Math.PI * 2;

// Catmull-Rom resampling of [[x,y,z],...]; `closed` wraps. Returns a new array of points (init only).
export function smoothPts(pts, per = 6, closed = false) {
  const n = pts.length, out = [];
  const g = i => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t, p = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        p[c] = 0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3);
      }
      out.push(p);
    }
  }
  if (!closed) out.push(pts[n - 1].slice());
  return out;
}

export class Path {
  constructor(pts) {
    const n = this.n = pts.length;
    this.x = new Float32Array(n); this.y = new Float32Array(n); this.z = new Float32Array(n); this.s = new Float32Array(n);
    let L = 0;
    for (let i = 0; i < n; i++) {
      this.x[i] = pts[i][0]; this.y[i] = pts[i][1]; this.z[i] = pts[i][2] || 0;
      if (i) L += Math.hypot(this.x[i] - this.x[i - 1], this.y[i] - this.y[i - 1], this.z[i] - this.z[i - 1]);
      this.s[i] = L;
    }
    this.L = L;
  }
  // out: Float32Array(6) x,y,z, dx,dy,dz (unit direction of growing s)
  at(s, out) {
    const { s: S, n } = this;
    s = s < 0 ? 0 : s > this.L ? this.L : s;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const seg = S[hi] - S[lo] || 1, t = (s - S[lo]) / seg;
    const dx = this.x[hi] - this.x[lo], dy = this.y[hi] - this.y[lo], dz = this.z[hi] - this.z[lo];
    const dl = Math.hypot(dx, dy, dz) || 1;
    out[0] = this.x[lo] + dx * t; out[1] = this.y[lo] + dy * t; out[2] = this.z[lo] + dz * t;
    out[3] = dx / dl; out[4] = dy / dl; out[5] = dz / dl;
  }
  // blurred covered-flag (0..1) at arc length s, needs this.cov (one value per vertex)
  covAt(s) {
    const { s: S, n } = this; s = s < 0 ? 0 : s > this.L ? this.L : s;
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const t = (s - S[lo]) / ((S[hi] - S[lo]) || 1); return this.cov[lo] + (this.cov[hi] - this.cov[lo]) * t;
  }
  // arc length of the vertex nearest to (x,y)
  sNear(x, y) {
    let b = 0, bd = 1e18;
    for (let i = 0; i < this.n; i++) { const d = (this.x[i] - x) ** 2 + (this.y[i] - y) ** 2; if (d < bd) { bd = d; b = i; } }
    return this.s[b];
  }
}
