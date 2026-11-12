// Houses of Atrani: plastered volumes over real plan outlines, with recessed windows, louvred shutters, balconies,
// arched loggias, parapeted roof terraces and the usual rooftop life (vaults, pergolas, pots, laundry, tanks).
import * as THREE from 'three/webgpu';
import { hash, hex, noise2, signedArea, pointInRing, clipRing, simplifyRing, insetRing, centroid } from './kit.js';

export const TINTS = {
  white: '#f1ece1', chalk: '#e9e6de', cream: '#ecdfc4', yellow: '#ead59c', straw: '#e6d9ae', pink: '#e9bfae',
  salmon: '#e3a48f', rose: '#eed3c8', ochre: '#d8b36f', lime: '#e4e6cf', grey: '#d5d2c8', stone: '#cfc6b4',
};
const SHUTTERS = { green: '#3f6a52', darkgreen: '#2d4f41', brown: '#6b4a34', blue: '#5b7286', grey: '#8a8c84', white: '#e6e3d8' };
/** Unit vector from the town towards the default camera, in plan. */
export const SEA = [Math.sin(40 * Math.PI / 180), Math.cos(40 * Math.PI / 180)];
const STONE = hex('#f0eadc'), IRON = hex('#2f3130'), TIMBER = hex('#ded6c4'), DOOR = hex('#5e4632'), GLASS = hex('#ffffff');

const tintOf = t => hex(TINTS[t] ?? t);

/** Minimum-area oriented rectangle of a ring: centre, unit long axis u, short axis v, half sizes. */
export function orientedBox(ring) {
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], v = [-u[1], u[0]];
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of ring) { const du = p[0] * u[0] + p[1] * u[1], dv = p[0] * v[0] + p[1] * v[1]; u0 = Math.min(u0, du); u1 = Math.max(u1, du); v0 = Math.min(v0, dv); v1 = Math.max(v1, dv); }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) {
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, c = [u[0] * cu + v[0] * cv, u[1] * cu + v[1] * cv];
      best = u1 - u0 >= v1 - v0 ? { area, c, u, v, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2 } : { area, c, u: v, v: [-u[0], -u[1]], hu: (v1 - v0) / 2, hv: (u1 - u0) / 2 };
    }
  }
  // Long axis points east, short axis south: `v` > 0 is the sea side.
  if (best.u[0] < 0) best.u = [-best.u[0], -best.u[1]];
  best.v = [-best.u[1], best.u[0]];
  if (best.v[1] < 0) best.v = [-best.v[0], -best.v[1]];
  return best;
}

function louvre(B, P, s0, s1, y0, y1, d, tint) {
  // A shutter leaf: frame and slats, lying in the facade plane at depth d (outer face).
  const th = 0.04, bar = 0.05;
  const box = (a0, a1, b0, b1, z0, z1, mat = 'paint') => {
    B.quad(mat, P(a0, b0, z1), P(a1, b0, z1), P(a1, b1, z1), P(a0, b1, z1), tint);
    B.quad(mat, P(a0, b1, z1), P(a1, b1, z1), P(a1, b1, z0), P(a0, b1, z0), tint);
    B.quad(mat, P(a0, b0, z0), P(a1, b0, z0), P(a1, b0, z1), P(a0, b0, z1), tint);
    B.quad(mat, P(a0, b0, z0), P(a0, b0, z1), P(a0, b1, z1), P(a0, b1, z0), tint);
    B.quad(mat, P(a1, b0, z1), P(a1, b0, z0), P(a1, b1, z0), P(a1, b1, z1), tint);
  };
  box(s0, s0 + bar, y0, y1, d - th, d); box(s1 - bar, s1, y0, y1, d - th, d);
  box(s0 + bar, s1 - bar, y0, y0 + bar, d - th, d); box(s0 + bar, s1 - bar, y1 - bar, y1, d - th, d);
  const mid = (y0 + y1) / 2;
  box(s0 + bar, s1 - bar, mid - bar / 2, mid + bar / 2, d - th, d);
  // Slats: tilted faces catch the low sun as fine stripes.
  for (let y = y0 + bar + 0.012; y < y1 - bar - 0.04; y += 0.055) {
    if (Math.abs(y + 0.02 - mid) < bar / 2 + 0.02) continue;
    B.quad('paint', P(s0 + bar, y, d - 0.008), P(s1 - bar, y, d - 0.008), P(s1 - bar, y + 0.045, d - th + 0.006), P(s0 + bar, y + 0.045, d - th + 0.006), tint);
  }
}

function railing(B, P, s0, s1, y, d, h = 1.0, returns = true) {
  const rail = (a, b, yy, r = 0.022, dd0 = d, dd1 = d) => {
    B.quad('iron', P(a, yy - r, dd0 + r), P(b, yy - r, dd1 + r), P(b, yy + r, dd1 + r), P(a, yy + r, dd0 + r), IRON);
    B.quad('iron', P(a, yy + r, dd0 + r), P(b, yy + r, dd1 + r), P(b, yy + r, dd1 - r), P(a, yy + r, dd0 - r), IRON);
    B.quad('iron', P(b, yy - r, dd1 - r), P(a, yy - r, dd0 - r), P(a, yy + r, dd0 - r), P(b, yy + r, dd1 - r), IRON);
  };
  rail(s0, s1, y + h); rail(s0, s1, y + 0.1, 0.014);
  const n = Math.max(2, Math.round((s1 - s0) / 0.13));
  for (let i = 0; i <= n; i++) {
    const s = s0 + (s1 - s0) * i / n, r = i === 0 || i === n ? 0.02 : 0.009;
    B.quad('iron', P(s - r, y, d + r), P(s + r, y, d + r), P(s + r, y + h, d + r), P(s - r, y + h, d + r), IRON);
    B.quad('iron', P(s + r, y, d - r), P(s - r, y, d - r), P(s - r, y + h, d - r), P(s + r, y + h, d - r), IRON);
    B.quad('iron', P(s - r, y, d - r), P(s - r, y, d + r), P(s - r, y + h, d + r), P(s - r, y + h, d - r), IRON);
    B.quad('iron', P(s + r, y, d + r), P(s + r, y, d - r), P(s + r, y + h, d - r), P(s + r, y + h, d + r), IRON);
  }
  if (returns) for (const s of [s0, s1]) {
    // Side returns back to the wall.
    for (const yy of [y + h, y + 0.1]) {
      B.quad('iron', P(s - 0.02, yy - 0.02, 0), P(s - 0.02, yy - 0.02, d), P(s - 0.02, yy + 0.02, d), P(s - 0.02, yy + 0.02, 0), IRON);
      B.quad('iron', P(s + 0.02, yy - 0.02, d), P(s + 0.02, yy - 0.02, 0), P(s + 0.02, yy + 0.02, 0), P(s + 0.02, yy + 0.02, d), IRON);
      B.quad('iron', P(s - 0.02, yy + 0.02, d), P(s + 0.02, yy + 0.02, d), P(s + 0.02, yy + 0.02, 0), P(s - 0.02, yy + 0.02, 0), IRON);
    }
    for (let dd = 0.13; dd < d - 0.05; dd += 0.13) B.quad('iron', P(s - 0.009, y, dd), P(s + 0.009, y, dd), P(s + 0.009, y + h, dd), P(s - 0.009, y + h, dd), IRON);
  }
}

function slabBox(B, mat, P, s0, s1, y0, y1, d0, d1, tint) {
  B.quad(mat, P(s0, y0, d1), P(s1, y0, d1), P(s1, y1, d1), P(s0, y1, d1), tint);
  B.quad(mat, P(s0, y1, d1), P(s1, y1, d1), P(s1, y1, d0), P(s0, y1, d0), tint);
  B.quad(mat, P(s0, y0, d0), P(s1, y0, d0), P(s1, y0, d1), P(s0, y0, d1), tint);
  B.quad(mat, P(s0, y0, d0), P(s0, y0, d1), P(s0, y1, d1), P(s0, y1, d0), tint);
  B.quad(mat, P(s1, y0, d1), P(s1, y0, d0), P(s1, y1, d0), P(s1, y1, d1), tint);
}

/**
 * One wall with openings. `o`: { s0, s1, y0, y1, kind: 'win' | 'french' | 'door' | 'arch' | 'loggia' | 'blind', … }.
 * For arches y1 is the crown; the springing sits half a width below.
 */
export function wall(B, opt) {
  const { a, t, n, L, y0: bottom, y1: top, mat, tint, openings = [], shutter, lit = 0, seed = 1, trim = null } = opt;
  const P = (s, y, d = 0) => [a[0] + t[0] * s + n[0] * d, y, a[1] + t[1] * s + n[1] * d];
  // Weathering in the vertex colour: slow mottling over the wall, damp and darker towards its foot.
  const grime = opt.grime ?? 1, footY = opt.footY ?? bottom;
  const shade = (s, y) => {
    const p = P(s, y), m = noise2((p[0] + p[2]) * 0.16, y * 0.13, seed % 97) * 0.045 + noise2((p[0] - p[2]) * 0.5, y * 0.45, 7) * 0.02;
    const damp = Math.max(0, 1 - (y - footY) / 3.2) ** 1.5 * 0.16 * grime;
    const k = 1 + m * grime - damp;
    return [tint[0] * k, tint[1] * (k - damp * 0.06), tint[2] * (k - damp * 0.16)];
  };
  // Panels are cut to at most 3 m so the mottling has vertices to live on.
  const panel = (s0, s1, y0, y1) => {
    const ns = Math.max(1, Math.ceil((s1 - s0) / 3)), ny = Math.max(1, Math.ceil((y1 - y0) / 3));
    for (let i = 0; i < ns; i++) for (let j = 0; j < ny; j++) {
      const a0 = s0 + (s1 - s0) * i / ns, a1 = s0 + (s1 - s0) * (i + 1) / ns, c0 = y0 + (y1 - y0) * j / ny, c1 = y0 + (y1 - y0) * (j + 1) / ny;
      B.quadV(mat, [P(a0, c0), P(a1, c0), P(a1, c1), P(a0, c1)], [shade(a0, c0), shade(a1, c0), shade(a1, c1), shade(a0, c1)]);
    }
  };
  const ys = new Set([bottom, top]);
  for (const o of openings) { ys.add(Math.max(bottom, o.y0)); ys.add(Math.min(top, o.y1)); }
  const levels = [...ys].sort((p, q) => p - q);
  for (let i = 0; i < levels.length - 1; i++) {
    const b0 = levels[i], b1 = levels[i + 1];
    if (b1 - b0 < 1e-4) continue;
    const cuts = openings.filter(o => o.y0 <= b0 + 1e-6 && o.y1 >= b1 - 1e-6).sort((p, q) => p.s0 - q.s0);
    let s = 0;
    for (const o of cuts) { if (o.s0 - s > 1e-4) panel(s, o.s0, b0, b1); s = o.s1; }
    if (L - s > 1e-4) panel(s, L, b0, b1);
  }
  for (const o of openings) {
    const w = o.s1 - o.s0, arched = o.kind === 'arch' || o.kind === 'loggia', r = o.recess ?? (o.kind === 'loggia' ? 0.9 : 0.22);
    const cx = (o.s0 + o.s1) / 2, spring = arched ? o.y1 - w / 2 : o.y1, SEG = 10;
    const curve = arched ? Array.from({ length: SEG + 1 }, (_, i) => { const ang = Math.PI * (1 - i / SEG); return [cx + Math.cos(ang) * w / 2, spring + Math.sin(ang) * w / 2]; }) : null;
    // Jambs and sill.
    B.quad(mat, P(o.s0, o.y0, 0), P(o.s0, o.y0, -r), P(o.s0, spring, -r), P(o.s0, spring, 0), tint);
    B.quad(mat, P(o.s1, o.y0, -r), P(o.s1, o.y0, 0), P(o.s1, spring, 0), P(o.s1, spring, -r), tint);
    B.quad(mat, P(o.s0, o.y0, -r), P(o.s0, o.y0, 0), P(o.s1, o.y0, 0), P(o.s1, o.y0, -r), tint);
    const back = o.kind === 'door' ? 'paint' : o.kind === 'loggia' ? mat : o.kind === 'blind' ? mat : (hash(seed, o.s0, o.y0, 77) < lit ? 'glassLit' : 'glass');
    const backTint = o.kind === 'door' ? (o.doorTint ?? DOOR) : o.kind === 'loggia' || o.kind === 'blind' ? tint.map(v => v * 0.92) : GLASS;
    if (arched) {
      for (let i = 0; i < SEG; i++) {
        const [x0, yA] = curve[i], [x1, yB] = curve[i + 1];
        // Spandrel between the arch and the top of its bounding rectangle; intrados; back of the recess.
        B.quad(mat, P(x0, yA), P(x1, yB), P(x1, o.y1), P(x0, o.y1), tint);
        B.quad(mat, P(x0, yA, 0), P(x0, yA, -r), P(x1, yB, -r), P(x1, yB, 0), tint);
        B.tri(back, P(cx, spring, -r), P(x1, yB, -r), P(x0, yA, -r), backTint);
      }
    } else {
      B.quad(mat, P(o.s0, o.y1, 0), P(o.s0, o.y1, -r), P(o.s1, o.y1, -r), P(o.s1, o.y1, 0), tint);
    }
    B.quad(back, P(o.s0, o.y0, -r), P(o.s1, o.y0, -r), P(o.s1, spring, -r), P(o.s0, spring, -r), backTint);
    if (o.kind === 'loggia') {
      // A door and a window deep inside, and a low parapet at the front.
      const dw = Math.min(0.9, w * 0.4);
      B.quad('glass', P(cx - dw / 2, o.y0, -r + 0.02), P(cx + dw / 2, o.y0, -r + 0.02), P(cx + dw / 2, o.y0 + 2.1, -r + 0.02), P(cx - dw / 2, o.y0 + 2.1, -r + 0.02), GLASS);
      railing(B, P, o.s0, o.s1, o.y0, -0.06, 0.95, false);
      continue;
    }
    if (o.kind === 'blind') continue;
    if (o.kind === 'door') {
      // Panelled leaf: two raised fields.
      for (const [f0, f1] of [[0.12, 0.45], [0.55, 0.88]]) slabBox(B, 'paint', P, o.s0 + 0.12, o.s1 - 0.12, o.y0 + (spring - o.y0) * f0, o.y0 + (spring - o.y0) * f1, -r, -r + 0.03, backTint.map(v => v * 1.15));
      slabBox(B, 'stone', P, o.s0 - 0.1, o.s1 + 0.1, o.y0 - 0.02, o.y0 + 0.1, 0, 0.3, STONE);
      continue;
    }
    // Timber frame with a mullion and a transom.
    const f = 0.055, fz = -r + 0.05;
    slabBox(B, 'paint', P, o.s0, o.s0 + f, o.y0, spring, -r, fz, TIMBER); slabBox(B, 'paint', P, o.s1 - f, o.s1, o.y0, spring, -r, fz, TIMBER);
    slabBox(B, 'paint', P, o.s0 + f, o.s1 - f, o.y0, o.y0 + f, -r, fz, TIMBER); slabBox(B, 'paint', P, o.s0 + f, o.s1 - f, spring - f, spring, -r, fz, TIMBER);
    slabBox(B, 'paint', P, cx - 0.025, cx + 0.025, o.y0 + f, spring - f, -r, fz, TIMBER);
    if (o.kind === 'french' || arched) slabBox(B, 'paint', P, o.s0 + f, o.s1 - f, o.y0 + (spring - o.y0) * 0.68, o.y0 + (spring - o.y0) * 0.68 + 0.04, -r, fz, TIMBER);
    // Shutters: open flat against the wall, closed in the reveal, or one of each.
    if (shutter && !arched && !o.noShutter) {
      const state = hash(seed, o.s0, o.y0, 3), half = w / 2;
      const open = state < 0.56, mixed = state >= 0.56 && state < 0.72;
      if (open || mixed) louvre(B, P, o.s0 - half - 0.02, o.s0 - 0.02, o.y0, o.y1, 0.06, shutter); else louvre(B, P, o.s0, cx - 0.005, o.y0, o.y1, -0.07, shutter);
      if (open) louvre(B, P, o.s1 + 0.02, o.s1 + half + 0.02, o.y0, o.y1, 0.06, shutter); else louvre(B, P, cx + 0.005, o.s1, o.y0, o.y1, -0.07, shutter);
    }
    if (o.kind === 'win' || arched) {
      slabBox(B, 'stone', P, o.s0 - 0.12, o.s1 + 0.12, o.y0 - 0.07, o.y0, -0.02, 0.09, STONE);
      // Rain streaks under some sills.
      if (grime > 0 && hash(seed, o.s0, o.y0, 55) < 0.45) {
        const len = 0.7 + hash(seed, o.s0, o.y0, 56) * 1.3, y1 = o.y0 - 0.07, y0 = Math.max(bottom, y1 - len), top0 = shade(o.s0, y1).map(v => v * 0.86), top1 = shade(o.s1, y1).map(v => v * 0.84);
        B.quadV(mat, [P(o.s0 - 0.05, y0, 0.012), P(o.s1 + 0.05, y0, 0.012), P(o.s1 + 0.05, y1, 0.012), P(o.s0 - 0.05, y1, 0.012)], [shade(o.s0, y0), shade(o.s1, y0), top1, top0]);
      }
    }
    if (trim) {
      // Raised plaster surround (palazzo, church): jamb strips and a small cornice over the head.
      slabBox(B, mat, P, o.s0 - 0.16, o.s0 - 0.01, o.y0, o.y1 + 0.14, 0, 0.045, trim); slabBox(B, mat, P, o.s1 + 0.01, o.s1 + 0.16, o.y0, o.y1 + 0.14, 0, 0.045, trim);
      slabBox(B, mat, P, o.s0 - 0.22, o.s1 + 0.22, o.y1 + 0.14, o.y1 + 0.26, 0, 0.11, trim);
      if (!arched) slabBox(B, mat, P, o.s0 - 0.01, o.s1 + 0.01, o.y1, o.y1 + 0.14, 0, 0.045, trim);
    }
    if (o.balcony) {
      const b0 = o.balcony.s0 ?? o.s0 - 0.35, b1 = o.balcony.s1 ?? o.s1 + 0.35, depth = o.balcony.depth ?? 0.8;
      if (!o.balcony.shared) {
        slabBox(B, 'stone', P, b0, b1, o.y0 - 0.14, o.y0 - 0.02, 0, depth, STONE);
        for (const s of [b0 + 0.15, b1 - 0.25]) slabBox(B, 'stone', P, s, s + 0.1, o.y0 - 0.38, o.y0 - 0.14, 0, depth * 0.6, STONE);
        railing(B, P, b0 + 0.03, b1 - 0.03, o.y0 - 0.02, depth - 0.04);
      }
    } else if (o.kind === 'french') {
      railing(B, P, o.s0, o.s1, o.y0, 0.03, 0.95, false);
    }
  }
  return P;
}

/**
 * A house over a plan ring. Walls run from `foot` (the terrace in front) to `top` plus a parapet; windows start at `base`.
 */
export function house(B, spec, others = []) {
  const ring0 = simplifyRing(spec.ring, spec.simplify ?? 0.7);
  const ring = signedArea(ring0) > 0 ? ring0 : ring0.slice().reverse();
  const { base, top } = spec, foot = spec.foot ?? base, seed = spec.seed ?? Math.round(ring[0][0] * 31 + ring[0][1] * 17);
  const tint = tintOf(spec.tint ?? 'white'), mat = `plaster${Math.floor(hash(seed, 5) * 3)}`;
  const shutter = spec.shutters === null ? null : hex(SHUTTERS[spec.shutters ?? ['green', 'darkgreen', 'brown', 'green', 'blue', 'grey'][Math.floor(hash(seed, 6) * 6)]]);
  const floors = spec.floors ?? Math.max(1, Math.round((top - base) / 3.15)), fh = (top - base) / floors;
  const parapet = spec.parapet ?? (0.75 + hash(seed, 8) * 0.5);
  const wallTop = top + parapet;
  const balconyP = spec.balconies ?? 0.3, lit = spec.lit ?? 0.35;
  const blocked = (x, z, y) => others.some(o => o !== spec && o.top > y && pointInRing([x, z], o.ring));

  for (let e = 0; e < ring.length; e++) {
    // Walk each wall so that t × up is the outward normal.
    const a = ring[(e + 1) % ring.length], b = ring[e], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.05) continue;
    const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-t[1], t[0]];
    const openings = [];
    // How squarely the wall looks at the camera side of the bay (the south-east); walls turned away stay plain.
    const toSea = n[0] * SEA[0] + n[1] * SEA[1];
    const facing = toSea > -0.3 || spec.allSides;
    const main = toSea > 0.55 && L > 6;
    if (facing && L >= 2.3 && !spec.blank) {
      const bayW = spec.bayWidth ?? (2.5 + hash(seed, e, 9) * 0.5);
      const bays = spec.bays && main ? spec.bays : Math.max(1, Math.floor((L - 0.7) / bayW));
      const step = L / bays;
      const sharedBalcony = new Map();
      // Where the terrace in front lies well below the first floor, the wall carries more storeys down to it.
      const lower = spec.noLower ? 0 : Math.max(0, Math.floor((base - foot - 1.2) / fh));
      for (let k = -lower; k < floors; k++) {
        const y = base + k * fh;
        const rowBalcony = spec.balconyRows?.includes(k) && main;
        for (let i = 0; i < bays; i++) {
          const s = (i + 0.5) * step, h1 = hash(seed, e, i, k), h2 = hash(seed, e, i, 40);
          const [wx, , wz] = [a[0] + t[0] * s + n[0] * 0.8, 0, a[1] + t[1] * s + n[1] * 0.8];
          if (blocked(wx, wz, y + 1.6)) continue;
          if (h1 < (spec.gaps ?? 0.1) && !rowBalcony) continue;
          const top1 = k === floors - 1;
          if (top1 && spec.loggia && main) {
            const w = Math.min(step - 0.7, 2.0);
            openings.push({ s0: s - w / 2, s1: s + w / 2, y0: y + 0.05, y1: y + Math.min(fh - 0.35, 2.75), kind: 'loggia' });
          } else if (k < 0) {
            if (h1 < 0.45) continue;
            openings.push({ s0: s - 0.46, s1: s + 0.46, y0: y + 0.95, y1: y + 2.4, kind: 'win' });
          } else if (k === 0 && !spec.noDoors && h2 < 0.3) {
            openings.push({ s0: s - 0.55, s1: s + 0.55, y0: y + 0.05, y1: y + 2.3, kind: 'door', doorTint: hash(seed, e, i, 12) < 0.5 ? shutter ?? DOOR : DOOR });
          } else if (k === 0 && !spec.noDoors) {
            openings.push({ s0: s - 0.45, s1: s + 0.45, y0: y + 1.15, y1: y + 2.35, kind: 'win' });
          } else if (rowBalcony || (k > 0 && h2 < balconyP && toSea > 0.2 && !blocked(a[0] + t[0] * s + n[0] * 1.3, a[1] + t[1] * s + n[1] * 1.3, y))) {
            const o = { s0: s - 0.5, s1: s + 0.5, y0: y + 0.06, y1: y + Math.min(2.45, fh - 0.5), kind: 'french', balcony: rowBalcony ? { shared: true } : {} };
            openings.push(o);
            if (rowBalcony) sharedBalcony.set(k, y);
          } else if (spec.arched && h2 > 0.75) {
            openings.push({ s0: s - 0.5, s1: s + 0.5, y0: y + 0.95, y1: y + 0.95 + 1.75, kind: 'arch' });
          } else {
            const tall = hash(seed, e, 21) < 0.5 ? 1.55 : 1.4;
            openings.push({ s0: s - 0.46, s1: s + 0.46, y0: y + 0.95, y1: y + 0.95 + tall, kind: 'win' });
          }
        }
      }
      const P = wall(B, { a, t, n, L, y0: foot, y1: wallTop, mat, tint, openings, shutter, lit, seed: seed + e * 13, trim: spec.trim ? tintOf(spec.trim) : null, grime: spec.grime ?? 1 });
      for (const [, y] of sharedBalcony) {
        slabBox(B, 'stone', P, 0.25, L - 0.25, y - 0.16, y - 0.02, 0, 0.95, STONE);
        for (let s = 0.6; s < L - 0.6; s += step) slabBox(B, 'stone', P, s, s + 0.14, y - 0.45, y - 0.16, 0, 0.6, STONE);
        railing(B, P, 0.3, L - 0.3, y - 0.02, 0.9);
      }
      if (spec.cornice) {
        const ct = tintOf(spec.trim ?? 'white');
        slabBox(B, mat, P, -0.12, L + 0.12, top - 0.28, top + 0.02, 0, 0.2, ct);
        slabBox(B, mat, P, -0.18, L + 0.18, top + 0.02, top + 0.12, 0, 0.3, ct);
        if (spec.strings) for (let k = 1; k < floors; k++) slabBox(B, mat, P, 0, L, base + k * fh - 0.2, base + k * fh - 0.08, 0, 0.07, ct);
      }
      if (spec.awning && main) {
        // Striped canvas over the ground floor.
        const y = base + 2.7, w = Math.min(L - 1, 5), s0 = (L - w) / 2;
        B.quad('fabric', P(s0, y - 0.9, 1.9), P(s0 + w, y - 0.9, 1.9), P(s0 + w, y, 0.05), P(s0, y, 0.05), hex(spec.awning));
        B.quad('fabric', P(s0 + w, y - 0.9, 1.9), P(s0, y - 0.9, 1.9), P(s0, y, 0.05), P(s0 + w, y, 0.05), hex(spec.awning));
      }
    } else {
      wall(B, { a, t, n, L, y0: foot, y1: wallTop, mat, tint });
    }
    // Downpipe at some corners.
    if (hash(seed, e, 30) < 0.25 && toSea > 0) B.cyl('paint', a[0] + n[0] * 0.07 + t[0] * 0.3, (foot + top) / 2, a[1] + n[1] * 0.07 + t[1] * 0.3, 0.05, 0.05, top - foot, 6, hex('#b9b4a6'));
  }

  // Roof terrace inside the parapet.
  const inner = insetRing(ring, 0.28);
  const roofKind = spec.roof ?? (hash(seed, 14) < 0.35 ? 'tile' : 'screed');
  B.cap(roofKind === 'tile' ? 'terrace' : 'roof', inner, top, roofKind === 'tile' ? hex('#ffffff') : hex(hash(seed, 15) < 0.5 ? '#d9d5ca' : '#cfc8b8'));
  for (let i = 0; i < ring.length; i++) {
    const o0 = ring[i], o1 = ring[(i + 1) % ring.length], i0 = inner[i], i1 = inner[(i + 1) % ring.length];
    B.quad(mat, [i0[0], top, i0[1]], [i1[0], top, i1[1]], [i1[0], wallTop, i1[1]], [i0[0], wallTop, i0[1]], tint);
    B.quad(mat, [o0[0], wallTop, o0[1]], [i0[0], wallTop, i0[1]], [i1[0], wallTop, i1[1]], [o1[0], wallTop, o1[1]], tint.map(v => Math.min(1, v * 1.04)));
  }
  if (!spec.bare) roofLife(B, spec, inner, top, seed, mat, tint, shutter);

  // Set-back upper volume: Atrani houses climb in steps.
  for (const attic of spec.attics ?? (spec.attic ? [spec.attic] : [])) {
    const box = orientedBox(inner);
    let sub = inner;
    const [u0, u1, v0, v1] = attic.frac ?? [0, 1, 0, 0.55];
    const du = p => (p[0] - box.c[0]) * box.u[0] + (p[1] - box.c[1]) * box.u[1], dv = p => (p[0] - box.c[0]) * box.v[0] + (p[1] - box.c[1]) * box.v[1];
    sub = clipRing(sub, p => du(p) - (-box.hu + u0 * 2 * box.hu));
    sub = clipRing(sub, p => (-box.hu + u1 * 2 * box.hu) - du(p));
    sub = clipRing(sub, p => dv(p) - (-box.hv + v0 * 2 * box.hv));
    sub = clipRing(sub, p => (-box.hv + v1 * 2 * box.hv) - dv(p));
    if (sub.length >= 3 && Math.abs(signedArea(sub)) > 12) {
      house(B, { ...spec, ...attic, ring: sub, base: top, foot: top, top: top + (attic.h ?? 3.1), attic: null, attics: null, seed: seed + 101 + (attic.seed ?? 0), floors: attic.floors ?? Math.max(1, Math.round((attic.h ?? 3.1) / 3.1)), noDoors: false, balconyRows: null, simplify: 0.3, cornice: attic.cornice ?? false }, others);
    }
  }
}

function roofLife(B, spec, inner, y, seed, mat, tint, shutter) {
  const box = orientedBox(inner), c = centroid(inner);
  const at = (du, dv) => [box.c[0] + box.u[0] * du + box.v[0] * dv, box.c[1] + box.u[1] * du + box.v[1] * dv];
  const yaw = Math.atan2(-box.u[1], box.u[0]) * 180 / Math.PI;
  const inside = (du, dv, m = 0.5) => [[-m, -m], [m, -m], [m, m], [-m, m]].every(([a, b]) => pointInRing(at(du + a, dv + b), inner));
  const free = [];
  const claim = (du, dv, r) => { if (free.some(f => Math.hypot(f[0] - du, f[1] - dv) < f[2] + r)) return false; free.push([du, dv, r]); return true; };
  // The upper volumes own part of the roof.
  for (const attic of spec.attics ?? (spec.attic ? [spec.attic] : [])) {
    const [u0, u1, v0, v1] = attic.frac ?? [0, 1, 0, 0.55];
    for (let u = u0; u <= u1 + 1e-6; u += 0.1) for (let v = v0; v <= v1 + 1e-6; v += 0.1) free.push([-box.hu + u * 2 * box.hu, -box.hv + v * 2 * box.hv, 1.6]);
  }
  const area = Math.abs(signedArea(inner));
  const pick = hash(seed, 50);
  const want = spec.roofItems ?? (area > 70 ? (pick < 0.3 ? ['vault', 'pots', 'tank'] : pick < 0.6 ? ['stair', 'pergola', 'pots', 'line'] : pick < 0.8 ? ['stair', 'line', 'pots', 'antenna'] : ['pergola', 'pots', 'tank', 'antenna']) : (pick < 0.5 ? ['stair', 'pots', 'antenna'] : ['pots', 'line', 'tank']));
  for (const item of want) {
    for (let attempt = 0; attempt < 14; attempt++) {
      const du = (hash(seed, 60, attempt, item.length) - 0.5) * 2 * (box.hu - 1.2), dv = (hash(seed, 61, attempt, item.length) - 0.5) * 2 * (box.hv - 1.2);
      if (item === 'stair') {
        if (!inside(du, dv, 1.9) || !claim(du, dv, 2.2)) continue;
        const [x, z] = at(du, dv), h = 2.5;
        B.box(mat, x, y + h / 2, z, 2.6, h, 3.2, yaw, tint);
        B.box(mat, x, y + h + 0.06, z, 2.8, 0.12, 3.4, yaw, tint.map(v => Math.min(1, v * 1.03)));
        const [dx, dz] = at(du, dv + 1.62);
        B.box('paint', dx, y + 1.0, dz, 0.85, 2.0, 0.06, yaw, shutter ?? DOOR);
        break;
      }
      if (item === 'vault') {
        // Whitewashed barrel vault, the signature roof of the coast.
        const len = Math.min(box.hu * 1.1, 7), r = Math.min(box.hv * 0.55, 2.4);
        if (!inside(du, dv, Math.max(len / 2, r) * 0.9) || !claim(du, dv, Math.max(len / 2, r))) continue;
        const [x, z] = at(du, dv);
        const g = new THREE.CylinderGeometry(r, r, len, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2);
        const m = new THREE.Matrix4().makeRotationY(yaw * Math.PI / 180).setPosition(x, y + 0.5, z);
        B.geo('plaster0', g, m, hex('#f3f0e8'));
        B.box('plaster0', x, y + 0.25, z, len, 0.5, r * 2, yaw, hex('#f3f0e8'));
        break;
      }
      if (item === 'pergola') {
        const pu = Math.min(box.hu - 1, 2.6), pv = Math.min(box.hv - 1, 1.9);
        if (pu < 1.2 || pv < 1 || !inside(du, dv, Math.max(pu, pv)) || !claim(du, dv, Math.max(pu, pv) + 0.3)) continue;
        const wood = hex(hash(seed, 70) < 0.5 ? '#f2efe6' : '#7a5a40');
        for (const [a, b] of [[-pu, -pv], [pu, -pv], [pu, pv], [-pu, pv]]) { const [x, z] = at(du + a, dv + b); B.box('paint', x, y + 1.2, z, 0.12, 2.4, 0.12, yaw, wood); }
        for (const b of [-pv, pv]) { const [x, z] = at(du, dv + b); B.box('paint', x, y + 2.45, z, pu * 2 + 0.5, 0.12, 0.1, yaw, wood); }
        for (let k = -pu; k <= pu + 0.01; k += 0.45) { const [x, z] = at(du + k, dv); B.box('paint', x, y + 2.56, z, 0.06, 0.1, pv * 2 + 0.5, yaw, wood); }
        if (hash(seed, 71) < 0.6) { const [x, z] = at(du, dv); B.box('reed', x, y + 2.64, z, pu * 2 + 0.2, 0.04, pv * 2 + 0.2, yaw, hex('#c9b78a')); }
        else for (let k = 0; k < 9; k++) { const [x, z] = at(du + (hash(seed, 72, k) - 0.5) * pu * 2, dv + (hash(seed, 73, k) - 0.5) * pv * 2); B.geo('foliage', new THREE.IcosahedronGeometry(0.5 + hash(seed, 74, k) * 0.4, 1), new THREE.Matrix4().makeScale(1, 0.45, 1).setPosition(x, y + 2.7, z), hex('#6f8f4e')); }
        // A table underneath.
        { const [x, z] = at(du, dv); B.cyl('paint', x, y + 0.72, z, 0.55, 0.55, 0.04, 14, hex('#efece4')); B.cyl('iron', x, y + 0.36, z, 0.04, 0.04, 0.72, 6, IRON); }
        break;
      }
      if (item === 'tank') {
        if (!inside(du, dv, 0.8) || !claim(du, dv, 0.9)) continue;
        const [x, z] = at(du, dv);
        B.cyl('paint', x, y + 0.85, z, 0.55, 0.55, 1.3, 14, hex(hash(seed, 75) < 0.5 ? '#9fb3bd' : '#d8d6cf'));
        B.cyl('paint', x, y + 1.55, z, 0.2, 0.55, 0.12, 14, hex('#8d9da6'));
        B.box('stone', x, y + 0.1, z, 1.2, 0.2, 1.2, yaw, STONE);
        break;
      }
      if (item === 'antenna') {
        if (!inside(du, dv, 0.4)) continue;
        const [x, z] = at(du, dv), h = 2.6 + hash(seed, 76) * 1.2;
        B.cyl('iron', x, y + h / 2, z, 0.02, 0.02, h, 5, IRON);
        for (let k = 0; k < 5; k++) B.box('iron', x, y + h - 0.15 - k * 0.14, z, 0.5 - k * 0.05, 0.015, 0.015, yaw + 30, IRON);
        B.box('iron', x, y + h - 0.45, z, 0.02, 0.02, 0.8, yaw + 30, IRON);
        break;
      }
      if (item === 'line') {
        const len = Math.min(box.hu * 1.2, 4.5);
        if (!inside(du, dv, len / 2) || !claim(du, dv, 0.6)) continue;
        for (const s of [-len / 2, len / 2]) { const [x, z] = at(du + s, dv); B.cyl('iron', x, y + 0.95, z, 0.02, 0.02, 1.9, 5, IRON); }
        const [x, z] = at(du, dv);
        B.box('iron', x, y + 1.85, z, len, 0.012, 0.012, yaw, IRON);
        const n = 3 + Math.floor(hash(seed, 77) * 4);
        const cloths = ['#f4f1ea', '#e9eef2', '#f4f1ea', '#c9d8e6', '#f0d9c8', '#f4f1ea', '#b9434a'];
        for (let k = 0; k < n; k++) {
          const s = (k / (n - 1 || 1) - 0.5) * len * 0.82, w = 0.45 + hash(seed, 78, k) * 0.5, hgt = 0.5 + hash(seed, 79, k) * 0.6;
          const [cx, cz] = at(du + s, dv);
          B.box('fabric', cx, y + 1.85 - hgt / 2, cz, w, hgt, 0.012, yaw, hex(cloths[Math.floor(hash(seed, 80, k) * cloths.length)]));
        }
        break;
      }
      if (item === 'pots') {
        // Pots line the parapet on the sea side.
        const n = 3 + Math.floor(hash(seed, 81) * 5);
        for (let k = 0; k < n; k++) {
          const pu = (hash(seed, 82, k) - 0.5) * 2 * (box.hu - 0.7), pv = (hash(seed, 83, k) < 0.75 ? 1 : -1) * (box.hv - 0.55);
          if (!inside(pu, pv, 0.3)) continue;
          const [x, z] = at(pu, pv), s = 0.7 + hash(seed, 84, k) * 0.7;
          B.cyl('terracottaPlain', x, y + 0.2 * s, z, 0.24 * s, 0.17 * s, 0.4 * s, 10, hex('#b5653f'));
          const kind = hash(seed, 85, k);
          if (kind < 0.25) { B.cyl('foliage', x, y + 0.4 * s + 0.5, z, 0.04, 0.05, 1.0, 5, hex('#5d4b35')); B.geo('foliage', new THREE.IcosahedronGeometry(0.42 * s, 1), new THREE.Matrix4().makeTranslation(x, y + 0.4 * s + 1.1, z), hex('#5f8246')); }
          else if (kind < 0.4) B.geo('foliage', new THREE.IcosahedronGeometry(0.34 * s, 1), new THREE.Matrix4().makeScale(1, 1.2, 1).setPosition(x, y + 0.62 * s, z), hex('#c94f6d'));
          else B.geo('foliage', new THREE.IcosahedronGeometry(0.36 * s, 1), new THREE.Matrix4().makeScale(1, 1.25, 1).setPosition(x, y + 0.66 * s, z), hex(kind < 0.7 ? '#6b8f4a' : '#4f7a45'));
        }
        break;
      }
    }
  }
  void c;
}
