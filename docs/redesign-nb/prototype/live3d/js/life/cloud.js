// Cloud: a soft fluffy blurred cloud (procedural texture, fixed seed) drifting right-to-left across the top of the hero,
// where the menu sits. World-anchored billboard placed from the az=0 pose of the camera, so it shows parallax against
// the town when the town turns. Warm white, peach on the sunny (left) side, cobalt-lilac underside, feathered edges.
import { rng, smooth, fract, lerp } from './util.js';
import { SpritePool } from './sprites.js';

function paintCloud(ctx, x0, y0, w, h, seed, lobes) {
  const R = rng(seed);
  const L = [];
  const yb = y0 + h * 0.76;                               // flat-ish base
  for (let i = 0; i < lobes; i++) {
    const cxu = 0.14 + 0.72 * ((i + R() * 0.8) / lobes);
    const arch = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, (cxu - 0.06) / 0.88))), 0.8);
    const tall = R();
    const r = h * (0.13 + 0.2 * arch * (0.45 + 0.55 * tall)) * (0.85 + 0.3 * R());
    const lift = tall * arch * h * 0.2 * (i % 2 ? 1 : 0.35);
    L.push({ x: x0 + cxu * w, y: yb - r * 0.62 - lift, r });
  }
  L.sort((a, b) => a.y - b.y);                            // upper lobes first, lower ones overlap them
  // soft shadow under the base (cobalt-lilac)
  let g = ctx.createRadialGradient(x0 + w / 2, yb + h * 0.02, 0, x0 + w / 2, yb + h * 0.02, w * 0.4);
  g.addColorStop(0, 'rgba(172,186,230,0.5)'); g.addColorStop(0.7, 'rgba(172,186,230,0.22)'); g.addColorStop(1, 'rgba(172,186,230,0)');
  ctx.save(); ctx.translate(0, yb); ctx.scale(1, 0.2); ctx.translate(0, -yb); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x0 + w / 2, yb + h * 0.02, w * 0.4, 0, 7); ctx.fill(); ctx.restore();
  for (const b of L) {
    const fx = b.x - b.r * 0.32, fy = b.y - b.r * 0.38;
    g = ctx.createRadialGradient(fx, fy, b.r * 0.05, b.x, b.y, b.r);
    g.addColorStop(0, 'rgba(255,254,249,0.97)'); g.addColorStop(0.5, 'rgba(252,247,240,0.94)');
    g.addColorStop(0.8, 'rgba(218,224,246,0.68)'); g.addColorStop(0.93, 'rgba(188,200,236,0.4)'); g.addColorStop(1, 'rgba(188,200,236,0)');
    ctx.save(); ctx.translate(b.x, b.y); ctx.scale(1.08, 0.9); ctx.translate(-b.x, -b.y); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill(); ctx.restore();
    // peach on the sunny upper-left, a touch of lilac on the lower right (broken colour)
    g = ctx.createRadialGradient(fx, fy, 0, fx, fy, b.r * 0.62);
    g.addColorStop(0, 'rgba(255,226,196,0.5)'); g.addColorStop(1, 'rgba(255,226,196,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(fx, fy, b.r * 0.62, 0, 7); ctx.fill();
  }
}

export class Cloud {
  constructor(THREE, cam, opts) {
    this.THREE = THREE; this.cam = cam; this.opts = opts; this.ready = false;
    const c = document.createElement('canvas'); c.width = 1024; c.height = 768;
    const x = c.getContext('2d');
    // two cloud tiles: big one on top (1024x512), small below (512x256) so both fit one 1024x768 texture
    const sub = document.createElement('canvas'); sub.width = 1024; sub.height = 512;
    paintCloud(sub.getContext('2d'), 0, 0, 1024, 512, 4242, 34);
    const soft = 'filter' in x; if (soft) x.filter = 'blur(4px)';
    x.drawImage(sub, 0, 0);
    const sub2 = document.createElement('canvas'); sub2.width = 512; sub2.height = 256;
    paintCloud(sub2.getContext('2d'), 0, 0, 512, 256, 977, 22);
    if (soft) x.filter = 'blur(2.5px)';
    x.drawImage(sub2, 0, 512); if (soft) x.filter = 'none';
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.NoColorSpace; tex.premultiplyAlpha = true; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    this.cells = [
      { u0: 0, v0: 1 - 512 / 768, u1: 1, v1: 1, aspect: 2 },
      { u0: 0, v0: 0, u1: 0.5, v1: 256 / 768, aspect: 2 },
    ];
    this.pool = new SpritePool(THREE, { tex }, 2, { depthTest: false, renderOrder: 20 });
    this.pool.mesh.name = 'life-cloud';
    this.n = 2; this.on = [1, opts.second ? 1 : 0];
    this.tex = tex;
  }
  // computed once from the camera pose with the town turned back to az = 0
  init(THREE, pivot, az, camera) {
    const M0 = new THREE.Matrix4().makeTranslation(pivot.x, pivot.y, 0)
      .multiply(new THREE.Matrix4().makeRotationZ(-az * Math.PI / 180))
      .multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, 0)).multiply(camera.matrixWorld);
    const e = M0.elements;
    this.R0 = new THREE.Vector3(e[0], e[1], e[2]); this.U0 = new THREE.Vector3(e[4], e[5], e[6]); this.F0 = new THREE.Vector3(-e[8], -e[9], -e[10]);
    this.E0 = new THREE.Vector3(e[12], e[13], e[14]);
    this.e0 = camera.projectionMatrix.elements[0]; this.e5 = camera.projectionMatrix.elements[5];
    this.ready = true;
  }
  place(i, D, ndcY, widthFrac, alpha, T, phase, t) {
    const halfW = D / this.e0;                    // half frame width in metres at distance D
    const f = fract(t / T + phase);               // 0..1 across
    const ndcX = lerp(1.0 + widthFrac * 1.1, -1.0 - widthFrac * 1.1, f);
    const w = widthFrac * 2 * halfW, h = w / this.cells[i].aspect * 0.9;
    const yoff = ndcY * D / this.e5;
    const edge = smooth(0, 0.07, f) * (1 - smooth(0.93, 1, f));
    const x = this.E0.x + this.F0.x * D + this.R0.x * (ndcX * halfW) + this.U0.x * yoff;
    const y = this.E0.y + this.F0.y * D + this.R0.y * (ndcX * halfW) + this.U0.y * yoff;
    const z = this.E0.z + this.F0.z * D + this.R0.z * (ndcX * halfW) + this.U0.z * yoff;
    this.pool.set(i, this.cells[i], x, y, z, 0, w, h, 0.5, 0.5, 1, alpha * edge * this.on[i], 0);
  }
  update(t, ctx) {
    if (!this.ready) this.init(this.THREE, ctx.pivot, ctx.getAz(), this.cam);
    this.place(0, 1050, 0.74, this.opts.width || 0.38, 0.9, 105, 0.35, t);
    this.place(1, 1250, 0.52, (this.opts.width || 0.38) * 0.55, 0.6, 150, 0.8, t);
    this.pool.flush();
  }
  setVisible(k) { this.pool.uniforms.uVis.value = k; }
  dispose() { this.pool.dispose(); this.tex.dispose(); }
}
