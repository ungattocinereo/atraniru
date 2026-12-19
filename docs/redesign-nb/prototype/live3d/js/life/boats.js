// Boats: moored boats that bob and yaw slightly at open-water moorings, and one small boat crossing slowly with a pale wake.
import { Path, smooth, clamp, fract, TAU } from './util.js';
const KINDS = ['boatTerra', 'boatCobalt', 'boatLemon', 'boatCobalt', 'boatTerra'];
export class Boats {
  constructor(pool, cells, data) {
    this.pool = pool; this.cells = cells;
    this.moored = data.mooredBoats.map((p, k) => ({ x: p[0], y: p[1], k, kind: KINDS[k % KINDS.length], i: pool.alloc(), active: 1, face: k % 2 ? -1 : 1 }));
    this.cross = { path: new Path(data.boatCross.map(p => [p[0], p[1], 0])), i: pool.alloc(), w: pool.alloc(), active: 1 };
    this.tmp = new Float32Array(6);
  }
  setCount(nMoored, cross) {
    this.moored.forEach((b, i) => { b.active = i < nMoored ? 1 : 0; });
    this.cross.active = cross ? 1 : 0;
  }
  update(t, cam) {
    const P = this.pool, cells = this.cells;
    for (let k = 0; k < this.moored.length; k++) {
      const b = this.moored[k];
      if (!b.active) { P.hide(b.i); continue; }
      const rock = 0.035 * Math.sin(t * 1.15 + b.k * 1.7) + 0.015 * Math.sin(t * 2.3 + b.k);
      const bob = 0.12 * Math.sin(t * 1.15 + b.k * 1.7 + 1.0);
      const yaw = 1 + 0.04 * Math.sin(t * 0.31 + b.k * 2.1);
      P.set(b.i, cells[b.kind], b.x, b.y, 0.1 + bob, rock, 6.5 * yaw, 3.0, 0.5, 0.22, b.face, 1, 0.8);
    }
    const c = this.cross;
    if (c.active) {
      const o = this.tmp, T = 150, f = fract(t / T + 0.1), L = c.path.L;
      c.path.at(f * L, o);
      const a = smooth(0, 0.05, f) * (1 - smooth(0.95, 1, f));
      const dr = o[3] * cam.rx + o[4] * cam.ry; const flip = dr >= 0 ? 1 : -1;
      const bob = 0.1 * Math.sin(t * 1.5), rock = 0.03 * Math.sin(t * 1.9);
      P.set(c.i, cells.boatCobalt, o[0], o[1], 0.1 + bob, rock, 7.2, 3.4, 0.5, 0.22, flip, a, 0.8);
      // wake: behind the stern, a flat pale V (the cell's right end is the stern)
      P.set(c.w, cells.wake, o[0] - o[3] * 2.6, o[1] - o[4] * 2.6, 0.2, 0, 20, 3.2, 0.98, 0.5, flip, a * 0.8, 0.4);
    } else { P.hide(c.i); P.hide(c.w); }
  }
}
