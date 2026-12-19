// Gulls: each is body + two hinged wing quads. Closed smooth looped paths (Fourier curves), glide with short bursts of
// 3-4 flaps, bank in turns. Positions are chosen so that on screen they sit over the beach / shore / breakwater but are
// nearer to the camera than the town, so they shift against it when the town turns.
import { clamp, lerp, smooth, TAU, fract } from './util.js';

const TOC = [0.2, -0.98]; // horizontal unit vector from the town towards the camera
// tx,ty,tz = ground spot the gull is "over" on screen; d = metres towards the camera; h = height above that spot
// rx,ry loop radii (m), tilt (rad), T lap time (s), ph phase 0..1, bt burst cycle (s)
const DEFS = [
  { tx: 22, ty: -26, tz: 3, d: 330, h: 120, rx: 55, ry: 26, tilt: 0.1, T: 38, ph: 0.05, bt: 8.5, bo: 0.0 },   // umbrella field, near the camera
  { tx: 40, ty: -58, tz: 0, d: 300, h: 98, rx: 150, ry: 30, tilt: -0.05, T: 58, ph: 0.30, bt: 10, bo: 3.1 },  // crossing the water in front (near)
  { tx: -52, ty: -164, tz: 1, d: 20, h: 14, rx: 36, ry: 15, tilt: 0.2, T: 33, ph: 0.55, bt: 7.2, bo: 1.7 },   // breakwater
  { tx: 50, ty: -52, tz: 1, d: 40, h: 16, rx: 52, ry: 11, tilt: 0.0, T: 46, ph: 0.78, bt: 9.3, bo: 5.0 },     // along the shoreline
  { tx: 40, ty: -58, tz: 0, d: 280, h: 91, rx: 145, ry: 28, tilt: -0.05, T: 58, ph: 0.345, bt: 10.5, bo: 3.6 }, // its partner (near)
  { tx: -28, ty: -56, tz: 3, d: 45, h: 20, rx: 28, ry: 12, tilt: -0.15, T: 29, ph: 0.15, bt: 6.8, bo: 2.4 },  // left beach, 10 m seaward
  { tx: 92, ty: -32, tz: 1, d: 40, h: 18, rx: 26, ry: 12, tilt: 0.25, T: 41, ph: 0.62, bt: 8.0, bo: 4.2 },    // east rocks, 12 m seaward
  { tx: 58, ty: -48, tz: 0, d: 14, h: 6, rx: 13, ry: 7, tilt: 0.3, T: 24, ph: 0.2, bt: 5.5, bo: 0.8 },        // low birds off the rock spit
  { tx: 70, ty: -40, tz: 0, d: 14, h: 7, rx: 11, ry: 6, tilt: -0.2, T: 27, ph: 0.65, bt: 6.1, bo: 2.9 },
  { tx: 46, ty: -54, tz: 0, d: 12, h: 5, rx: 12, ry: 6, tilt: 0.1, T: 31, ph: 0.9, bt: 5.9, bo: 4.4 },
];
const ORDER_PHONE = [0, 1, 2];

// FOREGROUND gulls: fixed closed loops in WORLD space, 130-300 m in front of the beach (about 1450 m from the eye), 30-62 m above
// the sea, so on screen they hover over the shore and the water in front of the beach. At that distance a real 1.5 m gull would
// be 7 px, so the span is 7.5 m (sc 1.56): about 35-45 px of quad width, 20-26 px of visible wings. The loop axes: u along the screen-right horizontal (tilt 0.268), v in depth.
// Centres were solved from the az 0 / zoom 1 desktop camera (screen targets nx,ny = -0.02,-0.50 / 0.20,-0.63 / 0.38,-0.74 / 0.62,-0.56).
// The last two are the phone loops. Nothing depends on the camera, lens or zoom.
const NEAR = [
  { cx: 42.7, cy: -183.1, cz: 62, rx: 30, ry: 12, tilt: 0.268, T: 43, ph: 0.10, bt: 8.0, bo: 0.5, ad: 10 },
  { cx: 70.0, cy: -156.9, cz: 42, rx: 28, ry: 10, tilt: 0.268, T: 37, ph: 0.80, bt: 7.1, bo: 4.0, ad: 8 },
  { cx: 95.6, cy: -147.5, cz: 30, rx: 32, ry: 9, tilt: 0.268, T: 55, ph: 0.55, bt: 9.2, bo: 2.2, ad: 8 },
  { cx: 131.7, cy: -147.8, cz: 52, rx: 22, ry: 10, tilt: 0.268, T: 49, ph: 0.30, bt: 6.6, bo: 1.3, ad: 9 },
  { cx: 83.6, cy: -133.5, cz: 45, rx: 14, ry: 6, tilt: 0.268, T: 45, ph: 0.20, bt: 8.5, bo: 1.0, ad: 8, phone: 1 },
  { cx: 110.4, cy: -136.2, cz: 32, rx: 12, ry: 5, tilt: 0.268, T: 51, ph: 0.65, bt: 7.7, bo: 3.1, ad: 8, phone: 1 },
];
const SPAN_NEAR = 7.5, SPAN_FLOCK = 6.5;

const V = new Float64Array(8); // x,y,z, dx,dy,dz, psi
function curve(g, th) {
  const A = g.rx, B = g.ry, c = Math.cos(g.tilt), s = Math.sin(g.tilt);
  const u = A * Math.cos(th) + 0.16 * A * Math.cos(2 * th + g.a1);
  const v = B * Math.sin(th) + 0.22 * B * Math.sin(3 * th + g.a2);
  const du = -A * Math.sin(th) - 0.32 * A * Math.sin(2 * th + g.a1);
  const dv = B * Math.cos(th) + 0.66 * B * Math.cos(3 * th + g.a2);
  V[0] = g.cx + u * c - v * s; V[1] = g.cy + u * s + v * c;
  V[2] = g.cz + 0.10 * g.hv * Math.sin(2 * th + g.a3) + 0.05 * g.hv * Math.sin(5 * th + g.a1);
  V[3] = du * c - dv * s; V[4] = du * s + dv * c;
  V[5] = 0.20 * g.hv * Math.cos(2 * th + g.a3) + 0.25 * g.hv * Math.cos(5 * th + g.a1);
  V[6] = Math.atan2(V[4], V[3]);
}

export class Gulls {
  constructor(pool, cells, data, nFly, nPerch, order) {
    this.pool = pool; this.cells = cells; this.list = []; this.near = [];
    NEAR.forEach((D, k) => {
      const g = Object.assign({}, D); g.near = 1; g.sc = SPAN_NEAR / 4.8; g.hv = Math.min(D.ad, 22) / 0.15 * 0.5;
      g.a1 = k * 1.3 + 0.7; g.a2 = k * 2.9 + 0.3; g.a3 = k * 1.1 + 1.6;
      g.iL = pool.alloc(); g.iR = pool.alloc(); g.iB = pool.alloc(); g.flip = 1; g.active = 0;
      this.near.push(g);
    });
    const idx = order || DEFS.map((_, i) => i);
    for (let k = 0; k < nFly; k++) {
      const D = DEFS[idx[k]];
      const g = Object.assign({}, D);
      g.cx = D.tx + TOC[0] * D.d; g.cy = D.ty + TOC[1] * D.d; g.cz = D.tz + D.h; g.hv = Math.min(D.h, 22); g.sc = SPAN_FLOCK / 4.8;
      g.a1 = k * 1.7 + 0.4; g.a2 = k * 2.3 + 1.1; g.a3 = k * 0.9 + 2.0;
      g.iL = pool.alloc(); g.iR = pool.alloc(); g.iB = pool.alloc(); g.flip = 1; g.active = 1;
      this.list.push(g);
    }
    this.perch = [];
    for (let k = 0; k < nPerch; k++) {
      const p = data.perch[k]; if (!p) break;
      this.perch.push({ x: p[0], y: p[1], z: p[2], i: pool.alloc(), face: k % 2 ? -1 : 1, ph: k * 13.7, active: 1 });
    }
    this.n = nFly;
  }
  setNear(n, phone) {
    let c = 0;
    this.near.forEach((g) => { g.active = (!!g.phone === !!phone && c < n) ? 1 : 0; if (g.active) c++; });
  }
  setCount(nFly, nPerch) {
    this.list.forEach((g, i) => { g.active = i < nFly ? 1 : 0; });
    this.perch.forEach((p, i) => { p.active = i < nPerch ? 1 : 0; });
  }
  update(t, cam) {
    const P = this.pool, cells = this.cells;
    const nF = this.list.length, nT = nF + this.near.length;
    for (let k = 0; k < nT; k++) {
      const g = k < nF ? this.list[k] : this.near[k - nF];
      if (!g.active) { P.hide(g.iL); P.hide(g.iR); P.hide(g.iB); continue; }
      const th = TAU * (t / g.T + g.ph);
      curve(g, th);
      const sc = g.sc || 1, near = g.near;
      const x = V[0], y = V[1], z = V[2];
      const hl = Math.hypot(V[3], V[4], V[5]) || 1;
      const hx = V[3] / hl, hy = V[4] / hl, hz = V[5] / hl, psi0 = V[6];
      curve(g, th + 0.03); const psi1 = V[6];
      let dpsi = psi1 - psi0; if (dpsi > Math.PI) dpsi -= TAU; else if (dpsi < -Math.PI) dpsi += TAU;
      const psiDot = dpsi / 0.03 * (TAU / g.T);
      const roll = clamp(psiDot * 2.6, -0.5, 0.5);
      // heading against the screen
      const dr = hx * cam.rx + hy * cam.ry + hz * cam.rz;           // + : moves to screen right
      const df = hx * cam.fx + hy * cam.fy + hz * cam.fz;           // + : moves away from the camera
      const side = clamp(Math.abs(dr) / 0.9, 0, 1);
      if (Math.abs(dr) > 0.08) g.flip = dr >= 0 ? 1 : -1;
      // flap: bursts of 3-4 beats inside a glide
      const bc = g.bt, q = fract((t + g.bo) / bc);
      const nBeats = 3 + ((Math.floor((t + g.bo) / bc) + k) & 1);
      const burstLen = nBeats / 2.5 / bc;                            // fraction of the cycle (2.5 Hz)
      let flap = 0.12 + 0.05 * Math.sin(t * 0.9 + k);                // glide: slight V
      if (q < burstLen) {
        const env = Math.sin(Math.PI * q / burstLen); const w = Math.sin(TAU * 2.5 * q * bc - 0.6);
        flap = 0.12 + Math.sqrt(env) * (0.62 * w + 0.1);
      }
      const bob = sc * (q < burstLen ? 0.35 * Math.sin(TAU * 2.5 * q * bc - 0.6 + 1.2) * Math.sqrt(Math.sin(Math.PI * q / burstLen)) : 0);
      const rollRot = roll * (1 - side) * (df < 0 ? -1 : 1);
      const sweep = -g.flip * 0.4 * side;
      const fl = lerp(1, near ? 0.74 : 0.7, side);
      const rotR = flap * (1 - 0.5 * side) + side * 1.0 + sweep + rollRot;
      const rotL = -(flap * (1 - 0.5 * side) + side * 1.0) + sweep + rollRot;
      const sh = 0.22 * sc * (1 - 0.75 * side);
      const cs = Math.cos(rollRot), sn = Math.sin(rollRot);
      // shoulders in the screen plane
      const bx = x, by = y, bz = z + bob; // body anchor: pure world position (flap bob is vertical in the world)
      const rX = cam.rx * cs + cam.ux * sn, rY = cam.ry * cs + cam.uy * sn, rZ = cam.rz * cs + cam.uz * sn;
      const cw = cells.gullWingN, cb = cells.gullBodyN, pu = 0;
      P.set(g.iR, cw, bx + rX * sh, by + rY * sh, bz + rZ * sh, rotR, 2.4 * sc * fl, 0.95 * sc, 0.016, 0.37, 1, 1, pu);
      P.set(g.iL, cw, bx - rX * sh, by - rY * sh, bz - rZ * sh, rotL, 2.4 * sc * fl, 0.95 * sc, 0.016, 0.37, -1, 1, pu);
      P.set(g.iB, cb, bx, by, bz, rollRot * 0.5, 1.5 * sc * lerp(0.5, 1, side), 0.8 * sc, 0.47, 0.5, g.flip, 1, 0);
    }
    for (let k = 0; k < this.perch.length; k++) {
      const p = this.perch[k];
      if (!p.active) { P.hide(p.i); continue; }
      const m = fract((t + p.ph) / 23);
      const look = m < 0.08 ? Math.sin(m / 0.08 * TAU) * 0.07 : 0;
      P.set(p.i, cells.gullPerch, p.x, p.y, p.z, look, 1.2, 1.3, 0.45, 0.04, p.face, 1, 1.6);
    }
  }
}
export { DEFS as GULL_DEFS, ORDER_PHONE };
