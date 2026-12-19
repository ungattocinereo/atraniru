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
  // thin, broken navy hand line (dashes with small gaps), tapered look by lower alpha
  function inkB(ctx, lw) {
    ctx.strokeStyle = NAVY; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.globalAlpha = 0.8;
    ctx.setLineDash([lw * 9, lw * 0.9, lw * 5, lw * 0.7, lw * 12, lw * 1.2]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  const TIP = '#2B3A63', SHADE = '#C9D3EE';
  const drawWing = (ctx, k) => {
    const top = [[4, 58], [50, 38], [108, 24], [160, 32], [214, 46], [252, 56]];
    const bot = [[252, 56], [222, 64], [192, 66], [172, 74], [140, 70], [112, 78], [74, 76], [34, 72], [4, 66]];
    const poly = top.concat(bot.slice(1));
    ctx.fillStyle = grad(ctx, 0, 20, 0, 80, [[0, C.white], [0.55, C.cream], [1, SHADE]]);
    shape(ctx, poly, true, 0.7); ctx.fill();
    ctx.save(); shape(ctx, poly, true, 0); ctx.clip();
    ctx.fillStyle = 'rgba(120,150,215,0.5)'; ctx.beginPath(); ctx.ellipse(120, 92, 150, 26, -0.05, 0, 7); ctx.fill();
    ctx.fillStyle = TIP; ctx.globalAlpha = 0.92; ctx.beginPath(); ctx.moveTo(196, 30); ctx.lineTo(256, 44); ctx.lineTo(256, 70); ctx.lineTo(206, 66); ctx.quadraticCurveTo(198, 50, 196, 30); ctx.fill(); ctx.globalAlpha = 1;
    ctx.restore();
    shape(ctx, poly, true, 0.7); inkB(ctx, 6 * k);
  };
  cell('gullWing', 256, 96, (ctx) => drawWing(ctx, 1));
  const drawBody = (ctx, k) => {
    shape(ctx, [[6, 36], [30, 30], [40, 42], [30, 50], [8, 46]], true, 0.6); ctx.fillStyle = C.cream; ctx.fill(); inkB(ctx, 4 * k);
    const body = [[22, 38], [48, 24], [82, 25], [100, 34], [88, 50], [56, 56], [30, 50]];
    ctx.fillStyle = grad(ctx, 0, 22, 0, 58, [[0, C.white], [0.6, C.cream], [1, SHADE]]);
    shape(ctx, body, true, 0.7); ctx.fill();
    ctx.save(); shape(ctx, body, true, 0); ctx.clip(); ctx.fillStyle = 'rgba(130,155,215,0.45)'; ctx.beginPath(); ctx.ellipse(62, 58, 44, 12, 0, 0, 7); ctx.fill(); ctx.restore();
    shape(ctx, body, true, 0.7); inkB(ctx, 4.5 * k);
    ctx.beginPath(); ctx.arc(104, 31, 12, 0, 7); ctx.fillStyle = C.white; ctx.fill(); inkB(ctx, 4 * k);
    ctx.beginPath(); ctx.moveTo(114, 28); ctx.lineTo(127, 33); ctx.lineTo(114, 38); ctx.closePath(); ctx.fillStyle = C.amber; ctx.fill();
    ctx.beginPath(); ctx.arc(106, 28, 2.4, 0, 7); ctx.fillStyle = NAVY; ctx.fill();
  };
  cell('gullBody', 128, 72, (ctx) => drawBody(ctx, 1));
  cell('gullPerch', 100, 112, (ctx) => {
    ctx.beginPath(); ctx.moveTo(44, 78); ctx.lineTo(42, 104); ctx.moveTo(56, 78); ctx.lineTo(58, 104); inkB(ctx, 4);
    const body = [[22, 66], [28, 44], [48, 34], [70, 38], [78, 56], [66, 78], [44, 84], [26, 78]];
    ctx.fillStyle = grad(ctx, 0, 34, 0, 84, [[0, C.white], [0.6, C.cream], [1, SHADE]]);
    shape(ctx, body, true, 0.6); ctx.fill();
    ctx.save(); shape(ctx, body, true, 0); ctx.clip(); ctx.fillStyle = 'rgba(130,155,215,0.45)'; ctx.beginPath(); ctx.ellipse(46, 88, 36, 12, 0, 0, 7); ctx.fill();
    ctx.fillStyle = TIP; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(14, 70); ctx.lineTo(40, 62); ctx.lineTo(30, 80); ctx.fill(); ctx.restore(); ctx.globalAlpha = 1;
    shape(ctx, body, true, 0.6); inkB(ctx, 4);
    ctx.beginPath(); ctx.arc(72, 32, 11, 0, 7); ctx.fillStyle = C.white; ctx.fill(); inkB(ctx, 3.6);
    ctx.beginPath(); ctx.moveTo(81, 28); ctx.lineTo(95, 33); ctx.lineTo(81, 38); ctx.closePath(); ctx.fillStyle = C.amber; ctx.fill();
    ctx.beginPath(); ctx.arc(74, 29, 2.2, 0, 7); ctx.fillStyle = NAVY; ctx.fill();
  });

  // ---------- vehicles: three-quarter from above, soft wash blocks, no wheels, no full outline ----------
  const SHADOW = 'rgba(94,129,177,0.55)'; // #5E81B1 at 55 %: the cast shadow is a separate sprite (cell vShadow) offset along the sun
  function lighten(hex, k) { const n = parseInt(hex.slice(1), 16); const f = c => Math.round(c + (255 - c) * k); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
  function darken(hex, k) { const n = parseInt(hex.slice(1), 16); const f = c => Math.round(c * (1 - k)); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
  // cast shadow dab: soft cobalt ellipse, solid in the middle
  cell('vShadow', 128, 48, (ctx) => {
    ctx.save(); ctx.translate(64, 24); ctx.scale(1, 0.36);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 62); g.addColorStop(0, SHADOW); g.addColorStop(0.62, SHADOW); g.addColorStop(1, 'rgba(94,129,177,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 62, 0, 7); ctx.fill(); ctx.restore();
  });
  function car(name, col) {
    cell(name, 128, 64, (ctx) => {
      const side = [[6, 38], [10, 28], [24, 24], [104, 24], [122, 30], [124, 44], [112, 50], [14, 50]];
      wash(ctx, side, col, [lighten(col, 0.14), col, darken(col, 0.14)], 1.0, 128, 64);
      // roof: paper-white dab
      const roof = [[26, 24], [38, 8], [90, 8], [108, 24]];
      wash(ctx, roof, '#FBF8EE', ['#FFFFFF', '#EEF1F8'], 1.0, 128, 64);
      // glass: pale cobalt dab at the side of the cabin
      ctx.fillStyle = 'rgba(94,129,177,0.7)'; shape(ctx, [[40, 25], [46, 14], [88, 14], [100, 25]], true, 0.6); ctx.fill();
      // lower shade band
      ctx.save(); shape(ctx, side, true, 0); ctx.clip(); ctx.fillStyle = 'rgba(63,106,173,0.2)'; ctx.fillRect(0, 42, 128, 12); ctx.restore();
      // one broken navy stroke on the shadow side
      ctx.beginPath(); ctx.moveTo(14, 51); ctx.quadraticCurveTo(60, 56, 112, 51); ctx.strokeStyle = NAVY; ctx.globalAlpha = 0.7; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.setLineDash([46, 5, 20, 6]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    });
  }
  car('carRose', '#E27F78'); car('carMint', '#5FC2A6'); car('carCobalt', '#4F7FC2'); car('carCoral', '#E8674F'); car('carLemon', '#F0C93C');
  // SITA bus: rounded rectangle, white roof stripe, one dark-cobalt windscreen dab, a pale window band
  cell('bus', 256, 80, (ctx) => {
    const body = [[6, 56], [6, 26], [14, 16], [240, 16], [250, 26], [252, 56], [242, 64], [16, 64]];
    wash(ctx, body, '#4F7FC2', ['#6F96D2', '#3F6AAD'], 1.2, 256, 80);
    const roof = [[16, 16], [22, 6], [234, 6], [242, 16]];
    wash(ctx, roof, '#FBF8EE', ['#EEF1F8', '#FFFFFF'], 1.0, 256, 80);
    ctx.fillStyle = 'rgba(190,212,242,0.8)'; shape(ctx, [[22, 28], [196, 28], [196, 40], [22, 40]], true, 0.6); ctx.fill();
    ctx.fillStyle = '#2B4C8C'; shape(ctx, [[204, 26], [244, 28], [246, 44], [204, 44]], true, 0.6); ctx.fill();
    ctx.save(); shape(ctx, body, true, 0); ctx.clip(); ctx.fillStyle = 'rgba(43,76,140,0.28)'; ctx.fillRect(0, 54, 256, 14); ctx.restore();
    ctx.beginPath(); ctx.moveTo(16, 65); ctx.quadraticCurveTo(128, 70, 240, 65); ctx.strokeStyle = NAVY; ctx.globalAlpha = 0.7; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.setLineDash([90, 6, 50, 7]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  });
  cell('scooter', 64, 56, (ctx) => {
    wash(ctx, [[8, 42], [14, 32], [46, 32], [56, 40], [50, 46], [14, 46]], '#E8674F', ['#EE8A6E', '#C45F3C'], 0.6, 64, 56);
    wash(ctx, [[24, 32], [28, 14], [38, 12], [42, 32]], C.rose, [C.roseL, '#C06A63'], 0.5, 64, 56);
    ctx.beginPath(); ctx.arc(33, 8, 6, 0, 7); ctx.fillStyle = '#E9B79A'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(12, 47); ctx.lineTo(52, 47); ctx.strokeStyle = NAVY; ctx.globalAlpha = 0.6; ctx.lineWidth = 3; ctx.setLineDash([20, 4, 12]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  });

  // ---------- people: two dabs (skin dot + body dab), no outline, soft cobalt foot shadow ----------
  const suits = { coral: '#E8674F', cobalt: '#4F7FC2', lemon: '#F2D66B', teal: '#3FB5A8' };
  for (const k in suits) {
    for (let f = 0; f < 2; f++) {
      cell('p_' + k + f, 32, 72, (ctx) => {
        ctx.fillStyle = 'rgba(79,127,194,0.4)'; ctx.beginPath(); ctx.ellipse(16, 66, 12, 4, 0, 0, 7); ctx.fill();
        const lean = f ? 2.5 : -2.5;
        wash(ctx, [[9, 20], [23, 20], [24 + lean, 56], [8 + lean, 56]], suits[k], [lighten(suits[k], 0.3), suits[k]], 0.8, 32, 72);
        ctx.beginPath(); ctx.arc(16 + lean * 0.2, 10, 6.5, 0, 7); ctx.fillStyle = '#E9B79A'; ctx.fill();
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


  // ---------- boats: seen from above like the painted ones: white oval, one colour stripe, loose navy ellipse ----------
  function boat(name, stripe) {
    cell(name, 160, 76, (ctx) => {
      ctx.fillStyle = 'rgba(40,110,170,0.35)'; ctx.beginPath(); ctx.ellipse(82, 46, 70, 14, 0, 0, 7); ctx.fill();
      const hull = [[6, 38], [30, 22], [100, 17], [154, 38], [100, 59], [30, 54]];
      ctx.fillStyle = grad(ctx, 0, 17, 0, 59, [[0, C.white], [0.7, C.cream], [1, SHADE]]);
      shape(ctx, hull, true, 0.8); ctx.fill();
      ctx.save(); shape(ctx, hull, true, 0); ctx.clip();
      ctx.fillStyle = stripe; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.moveTo(0, 33); ctx.lineTo(160, 33); ctx.lineTo(160, 42); ctx.lineTo(0, 42); ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(110,140,205,0.4)'; ctx.fillRect(0, 50, 160, 12);
      ctx.restore();
      shape(ctx, hull, true, 1.4); ctx.strokeStyle = NAVY; ctx.globalAlpha = 0.8; ctx.lineWidth = 4.5; ctx.setLineDash([60, 5, 36, 6]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    });
  }
  boat('boatTerra', C.terra); boat('boatCobalt', C.cobalt); boat('boatLemon', C.lemon);
  cell('wake', 256, 40, (ctx) => {
    const gr = ctx.createLinearGradient(0, 0, 256, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(250,253,250,0.85)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(254, 20); ctx.lineTo(8, 6); ctx.lineTo(8, 34); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = gr; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(254, 20); ctx.lineTo(20, 5); ctx.moveTo(254, 20); ctx.lineTo(20, 35); ctx.stroke();
  });


  // foreground gulls (true size, ~25 px on screen): half-resolution cells with a heavier line so it still reads ~1.2 px after minification
  cell('gullWingN', 128, 48, (ctx) => { ctx.scale(0.5, 0.5); drawWing(ctx, 2.2); });
  cell('gullBodyN', 64, 36, (ctx) => { ctx.scale(0.5, 0.5); drawBody(ctx, 2.2); });

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace; tex.premultiplyAlpha = true; tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4;
  return { tex, cells, canvas: cv };
}
