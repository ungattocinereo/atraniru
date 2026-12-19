// Cloud: a soft fluffy cloud (procedural texture, fixed seed) drifting right-to-left through the TOP band of the hero,
// behind the menu. Placed in screen terms every frame (lower edge never below `low` of the hero height at any zoom or
// azimuth) and drawn as a camera-facing billboard at ~1480 m; a small parallax (<= 8 % of the frame width over the
// whole orbit) comes from the azimuth. One colour per lobe with monotonic alpha (no rings); colour by height over the
// whole cloud: top #FFFDF6, middle #F6EFE6, peach touch on the sunny left third, underside #B9C6EC.
import { rng, smooth, fract, lerp } from './util.js';
import { SpritePool } from './sprites.js';

function paintCloud(ctx, x0, y0, w, h, seed, lobes) {
  const R = rng(seed);
  const L = [];
  const yb = y0 + h * 0.78;
  for (let i = 0; i < lobes; i++) {
    const cxu = 0.13 + 0.74 * ((i + 0.15 + R() * 0.7) / lobes);
    const arch = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, (cxu - 0.05) / 0.9))), 0.75);
    const r = h * (0.17 + 0.3 * arch * (0.35 + 0.65 * R())) * (0.8 + 0.4 * R());     // mixed radii
    const lift = R() * arch * h * 0.22 * (i % 3 ? 1 : 0.4);
    L.push({ x: x0 + cxu * w, y: yb - r * 0.6 - lift, r, sx: 1.1 + 0.35 * R(), sy: 0.75 + 0.2 * R() });
  }
  // lobes: white, monotonic alpha falloff, no intermediate colour stop
  for (const b of L) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.scale(b.sx, b.sy);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, b.r);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.6, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, b.r, 0, 7); ctx.fill(); ctx.restore();
  }
  // flat-ish soft base
  ctx.save(); ctx.translate(x0 + w / 2, yb); ctx.scale(1, 0.14);
  const gb = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.36); gb.addColorStop(0, 'rgba(255,255,255,0.7)'); gb.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gb; ctx.beginPath(); ctx.arc(0, 0, w * 0.36, 0, 7); ctx.fill(); ctx.restore();
  // colour by height over the whole cloud (keeps the alpha)
  ctx.save(); ctx.globalCompositeOperation = 'source-in';
  const vg = ctx.createLinearGradient(0, y0, 0, y0 + h * 0.86);
  vg.addColorStop(0, '#FFFDF6'); vg.addColorStop(0.45, '#F6EFE6'); vg.addColorStop(0.7, '#F1ECEA'); vg.addColorStop(0.9, '#B9C6EC'); vg.addColorStop(1, '#B9C6EC');
  ctx.fillStyle = vg; ctx.fillRect(x0, y0, w, h); ctx.restore();
  // peach touch on the sunny left third (35 % height)
  ctx.save(); ctx.globalCompositeOperation = 'source-atop';
  const pg = ctx.createRadialGradient(x0 + w * 0.2, y0 + h * 0.35, 0, x0 + w * 0.2, y0 + h * 0.35, w * 0.2);
  pg.addColorStop(0, 'rgba(255,226,196,0.75)'); pg.addColorStop(1, 'rgba(255,226,196,0)');
  ctx.fillStyle = pg; ctx.fillRect(x0, y0, w, h); ctx.restore();
}

export class Cloud {
  constructor(THREE, cam, opts) {
    this.THREE = THREE; this.cam = cam; this.opts = opts;
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
    const x = c.getContext('2d');
    const a = document.createElement('canvas'); a.width = 1024; a.height = 320; paintCloud(a.getContext('2d'), 0, 0, 1024, 320, 4242, 17);
    const b = document.createElement('canvas'); b.width = 512; b.height = 160; paintCloud(b.getContext('2d'), 0, 0, 512, 160, 977, 14);
    const soft = 'filter' in x;
    if (soft) x.filter = 'blur(12px)';
    x.drawImage(a, 0, 0);
    if (soft) x.filter = 'blur(7px)';
    x.drawImage(b, 0, 352); if (soft) x.filter = 'none';
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.NoColorSpace; tex.premultiplyAlpha = true; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    this.cells = [
      { u0: 0, v0: 1 - 320 / 512, u1: 1, v1: 1 },
      { u0: 0, v0: 1 - (352 + 160) / 512, u1: 0.5, v1: 1 - 352 / 512 },
    ];
    this.pool = new SpritePool(THREE, { tex }, 2, { depthTest: false, renderOrder: 20 });
    this.pool.mesh.name = 'life-cloud';
    this.on = [1, opts.second ? 1 : 0];
    this.low = opts.low ?? 0.16;       // lowest edge, fraction of the hero height from the top
    this.width = opts.width ?? 0.46;   // fraction of the frame width
    this.tex = tex; this.v = new THREE.Vector3();
  }
  setLayout(low, width) { this.low = low; this.width = width; }
  place(i, D, widthFrac, alpha, T, phase, t, az, ndcDy) {
    const cam = this.cam, e = cam.projectionMatrix.elements, e0 = e[0], aspect = e[5] / e0;
    const wN = widthFrac * 2;                          // width in NDC
    const hN = wN / (i ? 3.2 : 3.2) * aspect;          // height in NDC (3.2 : 1 on screen)
    // the texture's visible base sits at ~0.84 of the cell: put the lower edge of the visible cloud at `low`
    const cy = 1 - 2 * this.low + hN * 0.5 * (1 - 0.0) - hN * 0.16 + ndcDy;
    const f = fract(t / T + phase);
    const cx = lerp(1 + wN * 0.55, -1 - wN * 0.55, f) - az * 0.01;      // +-8 deg => +-0.08 NDC = 8 % of the frame in total
    const edge = smooth(0, 0.06, f) * (1 - smooth(0.94, 1, f));
    const v = this.v.set(cx, cy, 0.5).applyMatrix4(cam.projectionMatrixInverse);
    const s = D / -v.z; v.multiplyScalar(s).applyMatrix4(cam.matrixWorld);
    const W = wN * D / e0;                             // NDC width -> metres at depth D
    this.pool.set(i, this.cells[i], v.x, v.y, v.z, 0, W, W / 3.2, 0.5, 0.5, 1, alpha * edge * this.on[i], 0);
  }
  update(t, ctx) {
    const az = ctx.getAz ? ctx.getAz() : 0;
    this.place(0, 1480, this.width, 0.92, 105, 0.35, t, az, 0);
    this.place(1, 1560, this.width * 0.55, 0.5, 150, 0.8, t, az, 0.0);
    this.pool.flush();
  }
  setVisible(k) { this.pool.uniforms.uVis.value = k; }
  dispose() { this.pool.dispose(); this.tex.dispose(); }
}
