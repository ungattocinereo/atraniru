// Clouds: soft cumulus (procedural texture, fixed seed) hanging in the WORLD between the camera and the upper slope, high above the
// sea, so that at azimuth 0 / zoom 1 they project into the top band of the hero behind the menu. Each cloud drifts along a straight
// world path (the screen-right horizontal, 0.964, 0.265, 0) and wraps with a fade; the parallax when the town turns comes from the
// depth (about 1450 m from the eye, 200 m in front of the pivot axis: a swing of about +-9 % of the frame width over +-8 deg).
// The texture is three overlapping layers of the same lobes: a cobalt-lilac underside, a warm cream middle, a lit top, a peach kiss on
// the sunny (left) side; every lobe is a solid fill, the soft wet-wash edge and the soft value steps come from one blur, so there
// are no rings and no hard arcs. A few wisps trail on the lee (right) side.
// The cloud also drives a faint cool shadow glaze on the hill (ctx.setCloudShadow) along the sun ray.
import { rng, smooth, fract } from './util.js';
import { SpritePool } from './sprites.js';

// lobes: [x (fraction of width), y (fraction of height), r (fraction of height)]
const MAIN = {
  heads: [[0.22, 0.50, 0.28], [0.40, 0.36, 0.36], [0.58, 0.45, 0.31], [0.76, 0.56, 0.24]],
  puffs: [[0.10, 0.68, 0.15], [0.05, 0.74, 0.10], [0.88, 0.68, 0.17], [0.95, 0.74, 0.10]],
  fill: [[0.31, 0.58, 0.24], [0.49, 0.56, 0.27], [0.67, 0.62, 0.21]],
};
const SMALL = {
  heads: [[0.30, 0.52, 0.30], [0.52, 0.40, 0.38], [0.72, 0.56, 0.27]],
  puffs: [[0.14, 0.70, 0.14], [0.88, 0.72, 0.15]],
  fill: [[0.42, 0.60, 0.25], [0.62, 0.62, 0.22]],
};

function paintCloud(out, w, h, set, blur) {
  const t = document.createElement('canvas'); t.width = w; t.height = h;
  const c = t.getContext('2d');
  const disc = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x * w, y * h, r * h, 0, 7); c.fill(); };
  const base = (dy, k, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(0.5 * w, (0.70 + dy) * h, 0.43 * w * k, 0.13 * h * k, 0, 0, 7); c.fill(); };
  const all = set.heads.concat(set.puffs, set.fill);
  // 1. underside: cobalt-lilac, shifted down
  base(0.04, 1, '#B9C6EC'); all.forEach(l => disc(l[0] + 0.006, l[1] + 0.06, l[2], '#B9C6EC'));
  // 2. warm cream middle
  base(0.0, 0.92, '#F6EFE6'); all.forEach(l => disc(l[0], l[1], l[2] * 0.97, '#F6EFE6'));
  // 3. lit top: only the heads and fillers, shifted up-left (the sun is on the left)
  set.heads.concat(set.fill).forEach(l => disc(l[0] - 0.015, l[1] - 0.07, l[2] * 0.72, '#FFFDF6'));
  // peach kiss on the sunny side
  c.globalCompositeOperation = 'source-atop';
  const pg = c.createRadialGradient(0.22 * w, 0.42 * h, 0, 0.22 * w, 0.42 * h, 0.3 * w);
  pg.addColorStop(0, 'rgba(255,226,196,0.55)'); pg.addColorStop(1, 'rgba(255,226,196,0)');
  c.fillStyle = pg; c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'source-over';
  // wisps on the lee side (right): thin pale ellipses
  c.globalAlpha = 0.5;
  [[0.955, 0.80, 0.055, 0.022], [0.985, 0.64, 0.03, 0.05], [0.90, 0.86, 0.07, 0.02]].forEach(q => { c.fillStyle = '#F1ECEA'; c.beginPath(); c.ellipse(q[0] * w, q[1] * h, q[2] * w, q[3] * h, 0, 0, 7); c.fill(); });
  c.globalAlpha = 1;
  const soft = 'filter' in out;
  if (soft) out.filter = `blur(${blur}px)`;
  out.drawImage(t, out.__ox || 0, out.__oy || 0);
  if (soft) out.filter = 'none';
}

const R0 = [0.9643, 0.2649];             // screen-right horizontal at azimuth 0 (also the drift direction)
// per tier: C = world centre at the middle of the path, W = world width (m, the cell is 3:1), S = half path length (m), T lap (s)
const CFG = {
  desktop: [
    { c: [31.3, -129.6, 184.0], W: 107, S: 212, T: 110, ph: 0.35, a: 0.92, cell: 0, sh: 0.12 },
    { c: [15.0, -65.8, 160.0], W: 62, S: 192, T: 150, ph: 0.80, a: 0.5, cell: 1, sh: 0.06 },
  ],
  tablet: [
    { c: [48.9, -125.9, 181.6], W: 86, S: 172, T: 105, ph: 0.35, a: 0.92, cell: 0, sh: 0.12 },
    { c: [48.9, -125.9, 181.6], W: 50, S: 160, T: 150, ph: 0.80, a: 0.5, cell: 1, sh: 0.06 },
  ],
  phone: [
    { c: [91.3, -113.7, 184.7], W: 64, S: 84, T: 100, ph: 0.30, a: 0.92, cell: 0, sh: 0.10 },
    { c: [91.3, -113.7, 184.7], W: 40, S: 80, T: 140, ph: 0.80, a: 0.5, cell: 1, sh: 0.05 },
  ],
};
// ground height under the cloud's shadow (m): a plane fitted to the hill above the town (sampled by ray casts), 0 on the sea
const ground = (y) => Math.min(170, Math.max(0, 25 + 0.8 * (y - 125)));

export class Cloud {
  constructor(THREE, cam, opts) {
    this.THREE = THREE; this.cam = cam; this.opts = opts || {};
    const tier = this.opts.tier === 'phone' || this.opts.tier === 'low' ? 'phone' : (this.opts.tier === 'tablet' ? 'tablet' : 'desktop');
    this.cfg = CFG[tier];
    const c = document.createElement('canvas'); c.width = 1024; c.height = 520;
    const x = c.getContext('2d');
    x.__ox = 0; x.__oy = 0; paintCloud(x, 1024, 340, MAIN, 8);
    x.__ox = 0; x.__oy = 345; paintCloud(x, 512, 170, SMALL, 5);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.NoColorSpace; tex.premultiplyAlpha = true; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    this.cells = [
      { u0: 0, v0: 1 - 340 / 520, u1: 1, v1: 1 },
      { u0: 0, v0: 1 - (345 + 170) / 520, u1: 0.5, v1: 1 - 345 / 520 },
    ];
    this.pool = new SpritePool(THREE, { tex }, 2, { depthTest: false, renderOrder: 20 });
    this.pool.mesh.name = 'life-cloud';
    this.on = [1, this.opts.second ? 1 : 0];
    this.vis = 1; this.tex = tex; this.shadowOn = [0, 0];
    const sun = (this.opts.sun && this.opts.sun.length >= 2) ? this.opts.sun : [215, 30];
    const az = sun[0] * Math.PI / 180, el = sun[1] * Math.PI / 180;
    this.sun = [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)];   // unit vector towards the sun
    this.shadow = typeof this.opts.setCloudShadow === 'function' ? this.opts.setCloudShadow : null;
  }
  setLayout() { /* the layout is fixed per tier in world space */ }
  update(t) {
    for (let i = 0; i < 2; i++) {
      const g = this.cfg[i];
      const f = fract(t / g.T + g.ph);
      const s = g.S * (1 - 2 * f);
      const x = g.c[0] + R0[0] * s, y = g.c[1] + R0[1] * s, z = g.c[2];
      const edge = smooth(0, 0.08, f) * (1 - smooth(0.92, 1, f));
      const a = g.a * edge * this.on[i];
      this.pool.set(i, this.cells[g.cell], x, y, z, 0, g.W, g.W / 3, 0.5, 0.5, 1, a, 0);
      if (this.shadow) {
        // the ray from the cloud away from the sun meets the hill plane; a few fixed-point steps
        let px = x, py = y, tt = 0;
        for (let k = 0; k < 4; k++) { tt = Math.max(0, (z - ground(py)) / this.sun[2]); px = x - tt * this.sun[0]; py = y - tt * this.sun[1]; }
        const st = a * g.sh / g.a * this.vis * (this.on[i] ? 1 : 0) * edge;
        if (st > 0.0005 || this.shadowOn[i]) { this.shadow(i, px, py, 0.62 * g.W, 0.40 * g.W, st); this.shadowOn[i] = st > 0.0005 ? 1 : 0; }
      }
    }
    this.pool.flush();
  }
  setVisible(k) { this.vis = k; this.pool.uniforms.uVis.value = k; }
  dispose() {
    if (this.shadow) { this.shadow(0, 0, 0, 1, 1, 0); this.shadow(1, 0, 0, 1, 1, 0); }
    this.pool.dispose(); this.tex.dispose();
  }
}
