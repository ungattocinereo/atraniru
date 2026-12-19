// Beach life: walkers (head dot, swimsuit body, two walking frames), a child who runs now and then, swimmers' heads with
// a small ring ripple. Everything moves along fixed world paths, ping-pong with pauses, deterministic in time.
import { Path, smooth, clamp, fract, TAU } from './util.js';

const SZ = 3.1; // sand level
// [points, z]: sand level 3.1; the sun platform 2.7. Nothing under the east bastion, nothing on the boulders of the spit.
const WALK = [
  [[[-40, -46], [-30, -52], [-14, -58]], SZ],
  [[[22, -47], [28, -45], [34, -43]], SZ],            // shoreline path ends at x = 34, before the spit
  [[[68, -24], [76, -21], [83, -17]], 2.7],           // on the sun platform
  [[[2, -12.5], [20, -12.5], [36, -12.5]], SZ],       // aisle between umbrella rows
  [[[21, -41], [21, -28], [21, -15]], SZ],            // aisle (north-south)
  [[[-55, -44], [-48, -36], [-42, -28]], SZ],
  [[[2, -43.5], [14, -43.5], [26, -43.5]], SZ],       // aisle by the shore side of the umbrellas
];
const CHILD = [[2, -44], [14, -46], [24, -44]];
// path index, speed m/s, phase 0..1, lateral offset (m), colour
const PEOPLE = [
  [0, 0.9, 0.00, 0, 'coral'], [0, 0.9, 0.00, 1.6, 'cobalt'], [1, 0.7, 0.40, 0, 'lemon'], [1, 0.7, 0.40, 1.5, 'teal'],
  [2, 0.6, 0.15, 0, 'cobalt'], [2, 0.6, 0.15, 1.7, 'coral'], [3, 0.7, 0.60, 0, 'teal'], [3, 0.7, 0.60, 1.4, 'lemon'],
  [4, 0.85, 0.30, 0, 'coral'], [4, 0.6, 0.80, 0, 'cobalt'], [5, 0.75, 0.50, 0, 'lemon'], [6, 0.8, 0.20, 0, 'teal'],
  [3, 0.55, 0.05, 0, 'cobalt'], [6, 0.65, 0.85, 0, 'coral'],
];

const ease = (x) => { const m = x % 1; return Math.floor(x) + smooth(0.0, 1.0, clamp((m - 0.08) / 0.84, 0, 1)); };
export class Beach {
  constructor(pool, cells, data) {
    this.pool = pool; this.cells = cells;
    const mk = (pts, z) => new Path(pts.map(p => [p[0], p[1], z]));
    this.paths = WALK.map(w => mk(w[0], w[1])); this.childPath = mk(CHILD, SZ);
    this.tmp = new Float32Array(6);
    this.people = PEOPLE.map((d, k) => ({ i: pool.alloc(), path: this.paths[d[0]], v: d[1], ph: d[2], off: d[3], col: d[4], k, flip: 1, active: 1 }));
    this.child = { i: pool.alloc(), active: 1, flip: 1, col: 'lemon' };
    this.sw = data.swimmers.map((p, k) => ({ x: p[0], y: p[1], i: pool.alloc(), r: pool.alloc(), k, active: 1 }));
  }
  setCount(nWalk, nSwim, child) {
    this.people.forEach((p, i) => { p.active = i < nWalk ? 1 : 0; });
    this.sw.forEach((s, i) => { s.active = i < nSwim ? 1 : 0; });
    this.child.active = child ? 1 : 0;
  }
  // position along a ping-pong path with pauses at both ends
  pp(path, dist, out) {
    const L = path.L, cyc = 2 * L;
    let d = ((dist % cyc) + cyc) % cyc;
    const fwd = d < L; if (!fwd) d = cyc - d;
    path.at(d, out);
    return fwd;
  }
  update(t, cam) {
    const P = this.pool, o = this.tmp, cells = this.cells;
    for (let k = 0; k < this.people.length; k++) {
      const p = this.people[k];
      if (!p.active) { P.hide(p.i); continue; }
      const L = p.path.L, cyc = 2 * L;
      // pauses: walk for the cycle, stand a while at the ends (stretch time with plateau)
      const u = fract(t * p.v / cyc + p.ph) * 2;               // 0..2
      const e = ease(u) * L, moving = fract(u) > 0.08 && fract(u) < 0.92;
      const fwd = this.pp(p.path, e, o);
      let dx = o[3] * (fwd ? 1 : -1), dy = o[4] * (fwd ? 1 : -1);
      const side = dx * cam.rx + dy * cam.ry;
      if (Math.abs(side) > 0.1) p.flip = side >= 0 ? 1 : -1;
      const fr = moving ? (Math.floor(t * 3.4 + k) & 1) : 0;
      const bob = moving ? 0.05 * Math.abs(Math.sin(t * 3.4 * Math.PI + k)) : 0;
      const x = o[0] + (-dy - dx) * p.off * 0.5, y = o[1] + (dx - dy) * p.off * 0.5;
      P.set(p.i, cells['p_' + p.col + fr], x, y, o[2] + 0.05 + bob, 0, 0.9, 1.9, 0.5, 0.02, p.flip, 1, 1.2);
    }
    // the child runs for ~7 s every ~46 s
    const c = this.child, cyc = 46, ct = (t % cyc);
    if (c.active && ct < 7) {
      const f = ct / 7, L = this.childPath.L;
      this.childPath.at(f * L, o);
      const side = o[3] * cam.rx + o[4] * cam.ry; if (Math.abs(side) > 0.1) c.flip = side >= 0 ? 1 : -1;
      const a = smooth(0, 0.08, f) * (1 - smooth(0.92, 1, f));
      P.set(c.i, cells['p_lemon' + (Math.floor(t * 7) & 1)], o[0], o[1], SZ + 0.05 + 0.1 * Math.abs(Math.sin(t * 7 * Math.PI)), 0, 0.6, 1.3, 0.5, 0.02, c.flip, a, 1.4);
    } else P.hide(c.i);
    for (let k = 0; k < this.sw.length; k++) {
      const s = this.sw[k];
      if (!s.active) { P.hide(s.i); P.hide(s.r); continue; }
      const a = t * 0.18 + k * 1.9, x = s.x + 3.2 * Math.cos(a), y = s.y + 1.6 * Math.sin(a * 1.3);
      const bob = 0.12 * Math.sin(t * 1.3 + k * 2) - 0.2;
      P.set(s.i, cells.swimmer, x, y, bob + 0.55, 0, 1.5, 1.0, 0.5, 0.1, Math.cos(a) > 0 ? 1 : -1, 1, 1.0);
      const ph = fract(t / 3.2 + k * 0.27);
      P.set(s.r, cells.ripple, x, y, 0.12, 0, 1.6 + 3.4 * ph, 0.7 + 1.4 * ph, 0.5, 0.5, 1, 0.8 * (1 - ph) * smooth(0, 0.1, ph), 0.3);
    }
  }
}
