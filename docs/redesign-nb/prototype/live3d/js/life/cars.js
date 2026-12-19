// Vehicles on SS163: slow cars, two scooters and a SITA bus in both directions, billboard sprites that follow the road
// centre line (anchored at the road surface), faded at the path ends and in the tunnel. Same speed inside a lane group =
// no overtaking, no collisions.
import { Path, smooth, clamp, lerp } from './util.js';

const KINDS = {
  carCream: { w: 5.5, h: 2.45, ax: 0.5, ay: 0.08 }, carCobalt: { w: 5.5, h: 2.45, ax: 0.5, ay: 0.08 }, carRose: { w: 5.5, h: 2.45, ax: 0.5, ay: 0.08 },
  carLemon: { w: 5.5, h: 2.45, ax: 0.5, ay: 0.08 }, carMint: { w: 5.5, h: 2.45, ax: 0.5, ay: 0.08 },
  bus: { w: 13, h: 4.1, ax: 0.5, ay: 0.08 }, scooter: { w: 3.1, h: 2.7, ax: 0.5, ay: 0.08 },
};
// order matters: the first three are kept on the phone. [kind, direction, route]
const FLEET = [
  ['carCream', 1, 0], ['carCobalt', -1, 0], ['bus', 1, 0], ['carRose', -1, 0], ['scooter', 1, 0], ['carLemon', 1, 1], ['carMint', -1, 0], ['scooter', -1, 1], ['carCobalt', 1, 0],
];

// resample [x,y,z,covered] to ~4 m spacing, blur the "covered" flag so cars fade in/out of tunnels over ~10 m
function buildRoute(raw, step = 4) {
  const pts = [], cov = [];
  for (let i = 0; i < raw.length - 1; i++) {
    const a = raw[i], b = raw[i + 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) { const t = k / n; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); cov.push(k === 0 ? a[3] : Math.max(a[3], b[3]) && t > 0.5 ? b[3] : a[3]); }
  }
  const l = raw[raw.length - 1]; pts.push([l[0], l[1], l[2]]); cov.push(l[3]);
  const out = new Float32Array(cov.length);
  for (let i = 0; i < cov.length; i++) { let s = 0, n = 0; for (let k = -2; k <= 2; k++) { const j = i + k; if (j >= 0 && j < cov.length) { s += cov[j]; n++; } } out[i] = s / n; }
  const path = new Path(pts); path.cov = out;
  return path;
}

export class Cars {
  constructor(pool, cells, data) {
    this.pool = pool; this.cells = cells;
    this.routes = [buildRoute(data.road.pts), buildRoute(data.ramp.pts)];
    this.tmp = new Float32Array(6);
    this.list = [];
    const cnt = [[0, 0], [0, 0]]; // per route: east count, west count
    FLEET.forEach(f => { cnt[f[2]][f[1] > 0 ? 0 : 1]++; });
    const seen = [[0, 0], [0, 0]];
    FLEET.forEach((f, k) => {
      const dir = f[1], rt = f[2], di = dir > 0 ? 0 : 1;
      const slot = seen[rt][di]++, n = cnt[rt][di], R = this.routes[rt];
      const Lc = R.L + 70;
      this.list.push({
        i: pool.alloc(), kind: f[0], dir, route: rt, R, Lc, speed: rt ? 3.6 : (dir > 0 ? 4.9 : 5.3),
        s0: ((slot + (dir > 0 ? 0.15 : 0.62)) / n) * Lc, flip: 1, active: 1,
        lane: (f[0] === 'scooter' ? 1.2 : 1.75),
      });
    });
  }
  setCount(n) { this.list.forEach((v, i) => { v.active = i < n ? 1 : 0; }); }
  update(t, cam) {
    const P = this.pool, o = this.tmp;
    for (let k = 0; k < this.list.length; k++) {
      const v = this.list[k], p = v.R, L = p.L;
      if (!v.active) { P.hide(v.i); continue; }
      let s = (v.s0 + v.speed * t) % v.Lc; if (s < 0) s += v.Lc;
      if (s > L) { P.hide(v.i); continue; }
      const ss = v.dir > 0 ? s : L - s;
      p.at(ss, o);
      const dx = o[3] * v.dir, dy = o[4] * v.dir, dz = o[5] * v.dir;
      // right-hand lane
      const nx = dy, ny = -dx, nl = Math.hypot(nx, ny) || 1;
      const x = o[0] + nx / nl * v.lane, y = o[1] + ny / nl * v.lane, z = o[2];
      const fe = smooth(0, 16, s) * smooth(0, 16, L - s);
      const a = fe * (1 - smooth(0.15, 0.85, p.covAt(ss)));
      const K = KINDS[v.kind];
      const side = dx * cam.rx + dy * cam.ry + dz * cam.rz;
      if (Math.abs(side) > 0.12) v.flip = side >= 0 ? 1 : -1;
      const wscale = lerp(0.5, 1, clamp(Math.abs(side) / 0.7, 0, 1));
      const bob = 0.03 * Math.sin(t * 5 + k * 2);
      P.set(v.i, this.cells[v.kind], x, y, z + 0.1 + bob, 0, K.w * wscale, K.h, K.ax, K.ay, v.flip, a, 2.2);
    }
  }
}
