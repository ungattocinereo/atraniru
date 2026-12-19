// Sprite atlas drawn with Canvas 2D at load time (no image files): soft washes with broken colour and a firm navy hand line.
// One 1024x1024 atlas, premultiplied. cell(name) -> {u0,v0,u1,v1,w,h} (pixel size of the cell).
import { rng } from './util.js';

const NAVY = '#14203A';
const C = {
  cream: '#F6EBD0', creamD: '#E3CFA6', cobalt: '#4E78C9', cobaltL: '#9DB6E6', lilac: '#C9CFEE', rose: '#DE8F80', roseL: '#F0B8AA',
  lemon: '#F2D55C', mint: '#8CCFB8', white: '#FBF7EC', turq: '#A5E3DA', skin: '#EDB596', amber: '#E8A247', terra: '#D9714A', sky: '#BFD5F2',
};

const PAD = 4;
export function buildAtlas(THREE) {
  const W = 1024, H = 1024;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const cells = {};
  let cx = PAD, cy = PAD, rowH = 0;
  const R = rng(20261219);

  function cell(name, w, h, draw) {
    if (cx + w + PAD > W) { cx = PAD; cy += rowH + PAD; rowH = 0; }
    rowH = Math.max(rowH, h);
    const x = cx, y = cy; cx += w + PAD;
    cells[name] = { u0: x / W, u1: (x + w) / W, v0: 1 - (y + h) / H, v1: 1 - y / H, w, h };
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    draw(g, w, h); g.restore();
  }

  // ---------- helpers ----------
  const wob = (a) => (R() - 0.5) * 2 * a;
  // smooth closed/open shape through points with small hand tremor
  function shape(ctx, pts, closed, tremor) {
    const p = pts.map(q => [q[0] + wob(tremor), q[1] + wob(tremor)]);
    ctx.beginPath();
    if (closed) {
      const n = p.length; ctx.moveTo((p[0][0] + p[n - 1][0]) / 2, (p[0][1] + p[n - 1][1]) / 2);
      for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
      ctx.closePath();
    } else {
      ctx.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
      const l = p[p.length - 1]; ctx.lineTo(l[0], l[1]);
    }
  }
  function ink(ctx, lw) { ctx.strokeStyle = NAVY; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.globalAlpha = 0.92; ctx.stroke(); ctx.globalAlpha = 1; }
  // broken-colour wash: base fill, then a few translucent dabs of neighbour tints clipped to the shape
  function wash(ctx, pts, base, tints, tremor = 0.8, w = 40, h = 20) {
    shape(ctx, pts, true, tremor); ctx.fillStyle = base; ctx.fill();
    ctx.save(); shape(ctx, pts, true, 0); ctx.clip();
    for (let i = 0; i < 6; i++) {
      const t = tints[i % tints.length];
      ctx.globalAlpha = 0.32; ctx.fillStyle = t;
      ctx.beginPath(); ctx.ellipse(R() * w, R() * h, (0.18 + R() * 0.25) * w, (0.2 + R() * 0.3) * h, R() * 3, 0, 7); ctx.fill();
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  const grad = (ctx, x0, y0, x1, y1, stops) => { const gr = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(s => gr.addColorStop(s[0], s[1])); return gr; };

  // ---------- gulls ----------
  // wing: root at the left edge (anchor), tip right. Width 256, height 96.
  cell('gullWing', 256, 96, (ctx, w, h) => {
    const top = [[4, 58], [50, 38], [108, 24], [160, 32], [214, 46], [252, 56]];
    const bot = [[252, 56], [222, 64], [192, 66], [172, 74], [140, 70], [112, 78], [74, 76], [34, 72], [4, 66]];
    const poly = top.concat(bot.slice(1));
    ctx.fillStyle = grad(ctx, 0, 20, 0, 80, [[0, C.white], [0.55, C.cream], [1, C.lilac]]);
    shape(ctx, poly, true, 0.7); ctx.fill();
    // cobalt wash under the trailing edge
    ctx.save(); shape(ctx, poly, true, 0); ctx.clip();
    ctx.fillStyle = 'rgba(120,150,215,0.55)'; ctx.beginPath(); ctx.ellipse(120, 92, 150, 26, -0.05, 0, 7); ctx.fill();
    // navy wing tip
    ctx.fillStyle = 'rgba(20,32,58,0.92)'; ctx.beginPath(); ctx.moveTo(196, 30); ctx.lineTo(256, 44); ctx.lineTo(256, 70); ctx.lineTo(206, 66); ctx.quadraticCurveTo(198, 50, 196, 30); ctx.fill();
    ctx.restore();
    shape(ctx, poly, true, 0.7); ink(ctx, 3.6);
    // two feather lines
    ctx.beginPath(); ctx.moveTo(150, 36); ctx.quadraticCurveTo(170, 50, 196, 56); ctx.moveTo(112, 38); ctx.quadraticCurveTo(140, 52, 168, 62); ink(ctx, 2.2);
  });
  cell('gullBody', 128, 72, (ctx) => {
    // tail
    shape(ctx, [[6, 36], [30, 30], [40, 42], [30, 50], [8, 46]], true, 0.6); ctx.fillStyle = C.cream; ctx.fill(); ink(ctx, 3);
    // body
    const body = [[22, 38], [48, 24], [82, 25], [100, 34], [88, 50], [56, 56], [30, 50]];
    ctx.fillStyle = grad(ctx, 0, 22, 0, 58, [[0, C.white], [0.6, C.cream], [1, C.lilac]]);
    shape(ctx, body, true, 0.7); ctx.fill();
    ctx.save(); shape(ctx, body, true, 0); ctx.clip(); ctx.fillStyle = 'rgba(130,155,215,0.5)'; ctx.beginPath(); ctx.ellipse(62, 58, 44, 12, 0, 0, 7); ctx.fill(); ctx.restore();
    shape(ctx, body, true, 0.7); ink(ctx, 3.4);
    // head
    ctx.beginPath(); ctx.arc(104, 31, 12, 0, 7); ctx.fillStyle = C.white; ctx.fill(); ink(ctx, 3.2);
    // beak
    ctx.beginPath(); ctx.moveTo(114, 28); ctx.lineTo(127, 33); ctx.lineTo(114, 38); ctx.closePath(); ctx.fillStyle = C.amber; ctx.fill(); ink(ctx, 2.4);
    ctx.beginPath(); ctx.arc(106, 28, 1.8, 0, 7); ctx.fillStyle = NAVY; ctx.fill();
  });
  cell('gullPerch', 100, 112, (ctx) => {
    // legs
    ctx.beginPath(); ctx.moveTo(44, 78); ctx.lineTo(42, 104); ctx.moveTo(56, 78); ctx.lineTo(58, 104); ink(ctx, 3);
    ctx.beginPath(); ctx.moveTo(38, 104); ctx.lineTo(46, 104); ctx.moveTo(54, 104); ctx.lineTo(62, 104); ink(ctx, 2.6);
    // standing body, head right
    const body = [[22, 66], [28, 44], [48, 34], [70, 38], [78, 56], [66, 78], [44, 84], [26, 78]];
    ctx.fillStyle = grad(ctx, 0, 34, 0, 84, [[0, C.white], [0.6, C.cream], [1, C.lilac]]);
    shape(ctx, body, true, 0.6); ctx.fill();
    ctx.save(); shape(ctx, body, true, 0); ctx.clip(); ctx.fillStyle = 'rgba(130,155,215,0.5)'; ctx.beginPath(); ctx.ellipse(46, 88, 36, 12, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(20,32,58,0.85)'; ctx.beginPath(); ctx.moveTo(14, 70); ctx.lineTo(40, 62); ctx.lineTo(30, 80); ctx.fill(); ctx.restore();
    shape(ctx, body, true, 0.6); ink(ctx, 3.2);
    // folded wing line
    ctx.beginPath(); ctx.moveTo(30, 52); ctx.quadraticCurveTo(52, 56, 66, 70); ink(ctx, 2.2);
    // head
    ctx.beginPath(); ctx.arc(72, 32, 11, 0, 7); ctx.fillStyle = C.white; ctx.fill(); ink(ctx, 3);
    ctx.beginPath(); ctx.moveTo(81, 28); ctx.lineTo(95, 33); ctx.lineTo(81, 38); ctx.closePath(); ctx.fillStyle = C.amber; ctx.fill(); ink(ctx, 2.2);
    ctx.beginPath(); ctx.arc(74, 29, 1.7, 0, 7); ctx.fillStyle = NAVY; ctx.fill();
  });

  // ---------- vehicles (side view, facing right) ----------
  function wheel(ctx, x, y, r) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = 'rgba(20,32,58,0.88)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r * 0.42, 0, 7); ctx.fillStyle = C.cream; ctx.fill();
  }
  function car(name, col, colL, colD, sprite) {
    cell(name, 128, 56, (ctx, w, h) => {
      // soft ground shadow
      ctx.fillStyle = 'rgba(70,90,150,0.28)'; ctx.beginPath(); ctx.ellipse(64, 51, 54, 4.5, 0, 0, 7); ctx.fill();
      const lower = [[6, 40], [8, 28], [26, 24], [102, 24], [122, 30], [124, 42], [110, 46], [18, 46]];
      const cab = [[28, 25], [38, 8], [86, 8], [102, 25]];
      wash(ctx, cab, col, [colL, colD], 0.5, 128, 56); shape(ctx, cab, true, 0.5); ink(ctx, 3.2);
      // windows
      shape(ctx, [[40, 22], [47, 12], [62, 12], [62, 22]], true, 0.3); ctx.fillStyle = C.sky; ctx.fill(); ink(ctx, 2);
      shape(ctx, [[67, 22], [67, 12], [83, 12], [94, 22]], true, 0.3); ctx.fillStyle = C.sky; ctx.fill(); ink(ctx, 2);
      wash(ctx, lower, col, [colL, colD, C.cream], 0.6, 128, 56); shape(ctx, lower, true, 0.6); ink(ctx, 3.4);
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(12, 29, 100, 3);
      wheel(ctx, 32, 46, 9); wheel(ctx, 98, 46, 9);
      ctx.beginPath(); ctx.arc(32, 46, 9, 0, 7); ink(ctx, 2.2); ctx.beginPath(); ctx.arc(98, 46, 9, 0, 7); ink(ctx, 2.2);
    });
  }
  car('carCream', C.cream, C.white, C.creamD);
  car('carCobalt', C.cobalt, C.cobaltL, '#3358A8');
  car('carRose', C.rose, C.roseL, '#C06A63');
  car('carLemon', C.lemon, '#F8E79A', '#D9B43C');
  car('carMint', C.mint, '#BFE8D8', '#5FAF98');

  cell('bus', 256, 80, (ctx) => {
    ctx.fillStyle = 'rgba(70,90,150,0.28)'; ctx.beginPath(); ctx.ellipse(128, 74, 116, 5, 0, 0, 7); ctx.fill();
    const body = [[6, 62], [6, 14], [14, 6], [238, 6], [250, 14], [252, 62], [240, 68], [16, 68]];
    wash(ctx, body, C.cobalt, [C.cobaltL, '#3358A8', C.lilac], 0.8, 256, 80); shape(ctx, body, true, 0.8); ink(ctx, 3.6);
    ctx.fillStyle = C.cream; ctx.fillRect(8, 46, 242, 7); // cream stripe
    for (let i = 0; i < 7; i++) { shape(ctx, [[20 + i * 31, 16], [46 + i * 31, 16], [46 + i * 31, 38], [20 + i * 31, 38]], true, 0.3); ctx.fillStyle = C.sky; ctx.fill(); ink(ctx, 2.2); }
    shape(ctx, [[222, 16], [246, 16], [248, 38], [222, 38]], true, 0.3); ctx.fillStyle = C.sky; ctx.fill(); ink(ctx, 2.2);
    wheel(ctx, 54, 68, 10); wheel(ctx, 200, 68, 10);
  });
  cell('scooter', 64, 56, (ctx) => {
    ctx.fillStyle = 'rgba(70,90,150,0.28)'; ctx.beginPath(); ctx.ellipse(32, 52, 24, 3.5, 0, 0, 7); ctx.fill();
    wheel(ctx, 14, 46, 7); wheel(ctx, 50, 46, 7);
    shape(ctx, [[10, 40], [18, 30], [44, 32], [52, 40], [46, 44], [16, 44]], true, 0.4); ctx.fillStyle = C.terra; ctx.fill(); ink(ctx, 2.8);
    ctx.beginPath(); ctx.moveTo(46, 32); ctx.lineTo(48, 18); ctx.lineTo(54, 18); ink(ctx, 2.6);
    shape(ctx, [[26, 30], [30, 14], [38, 12], [40, 30]], true, 0.3); ctx.fillStyle = C.rose; ctx.fill(); ink(ctx, 2.4);
    ctx.beginPath(); ctx.arc(34, 8, 5.5, 0, 7); ctx.fillStyle = C.skin; ctx.fill(); ink(ctx, 2.2);
  });

  // ---------- people ----------
  const suits = { terra: C.terra, cobalt: C.cobalt, lemon: C.lemon, rose: C.rose };
  for (const k in suits) {
    for (let f = 0; f < 2; f++) {
      cell('p_' + k + f, 32, 72, (ctx) => {
        ctx.fillStyle = 'rgba(70,90,150,0.25)'; ctx.beginPath(); ctx.ellipse(16, 68, 11, 3, 0, 0, 7); ctx.fill();
        // legs
        const a = f ? [11, 22] : [14, 18];
        ctx.lineCap = 'round'; ctx.lineWidth = 4.2; ctx.strokeStyle = C.skin;
        ctx.beginPath(); ctx.moveTo(14, 42); ctx.lineTo(a[0], 66); ctx.moveTo(18, 42); ctx.lineTo(a[1], 66); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(14, 42); ctx.lineTo(a[0], 66); ctx.moveTo(18, 42); ctx.lineTo(a[1], 66); ctx.lineWidth = 1.4; ctx.strokeStyle = NAVY; ctx.stroke();
        // body in swimsuit colour
        shape(ctx, [[10, 20], [22, 20], [23, 44], [9, 44]], true, 0.2); ctx.fillStyle = suits[k]; ctx.fill(); ink(ctx, 2.4);
        // arms
        ctx.beginPath(); ctx.moveTo(10, 22); ctx.lineTo(f ? 6 : 8, 38); ctx.moveTo(22, 22); ctx.lineTo(f ? 24 : 26, 38); ctx.lineWidth = 3; ctx.strokeStyle = C.skin; ctx.stroke();
        // head
        ctx.beginPath(); ctx.arc(16, 11, 7, 0, 7); ctx.fillStyle = C.skin; ctx.fill(); ink(ctx, 2.4);
        ctx.beginPath(); ctx.arc(16, 8, 6, Math.PI, 0); ctx.fillStyle = '#7B5A4A'; ctx.globalAlpha = 0.0; ctx.fill(); ctx.globalAlpha = 1;
      });
    }
  }
  cell('swimmer', 48, 30, (ctx) => {
    ctx.fillStyle = 'rgba(210,245,240,0.8)'; ctx.beginPath(); ctx.ellipse(24, 22, 20, 5, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(24, 14, 8, 0, 7); ctx.fillStyle = C.skin; ctx.fill(); ink(ctx, 2.6);
    ctx.beginPath(); ctx.arc(24, 11, 8, Math.PI * 1.05, Math.PI * 1.95); ctx.fillStyle = C.white; ctx.fill(); ink(ctx, 2);
    ctx.beginPath(); ctx.moveTo(6, 22); ctx.quadraticCurveTo(12, 16, 16, 20); ctx.moveTo(42, 22); ctx.quadraticCurveTo(36, 16, 32, 20); ctx.lineWidth = 3; ctx.strokeStyle = C.skin; ctx.stroke();
  });
  cell('ripple', 96, 40, (ctx) => {
    ctx.lineWidth = 3.2; ctx.strokeStyle = 'rgba(245,252,250,0.95)'; ctx.beginPath(); ctx.ellipse(48, 20, 40, 12, 0, 0, 7); ctx.stroke();
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(165,227,218,0.35)'; ctx.beginPath(); ctx.ellipse(48, 20, 40, 12, 0, 0, 7); ctx.stroke();
  });

  // ---------- boats ----------
  function boat(name, stripe, cabin) {
    cell(name, 160, 76, (ctx) => {
      ctx.fillStyle = 'rgba(40,110,170,0.35)'; ctx.beginPath(); ctx.ellipse(80, 62, 66, 7, 0, 0, 7); ctx.fill();
      if (cabin) {
        shape(ctx, [[64, 34], [72, 14], [106, 14], [116, 34]], true, 0.4); ctx.fillStyle = C.white; ctx.fill(); ink(ctx, 2.8);
        shape(ctx, [[74, 30], [78, 19], [100, 19], [106, 30]], true, 0.3); ctx.fillStyle = C.sky; ctx.fill(); ink(ctx, 1.8);
      }
      const hull = [[8, 34], [60, 31], [120, 31], [152, 28], [138, 54], [112, 62], [40, 62], [20, 52]];
      ctx.fillStyle = grad(ctx, 0, 30, 0, 62, [[0, C.white], [0.7, C.cream], [1, C.lilac]]);
      shape(ctx, hull, true, 0.6); ctx.fill();
      ctx.save(); shape(ctx, hull, true, 0); ctx.clip();
      ctx.fillStyle = stripe; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.moveTo(0, 41); ctx.lineTo(160, 37); ctx.lineTo(160, 46); ctx.lineTo(0, 50); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(110,140,205,0.45)'; ctx.fillRect(0, 54, 160, 12);
      ctx.restore();
      shape(ctx, hull, true, 0.6); ink(ctx, 3.4);
    });
  }
  boat('boatTerra', C.terra, false); boat('boatCobalt', C.cobalt, true); boat('boatLemon', C.lemon, false);
  cell('wake', 256, 40, (ctx) => {
    const gr = ctx.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(250,253,250,0.85)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(254, 20); ctx.lineTo(8, 6); ctx.lineTo(8, 34); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = gr; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(254, 20); ctx.lineTo(20, 5); ctx.moveTo(254, 20); ctx.lineTo(20, 35); ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace; tex.premultiplyAlpha = true; tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4;
  return { tex, cells, canvas: cv };
}
