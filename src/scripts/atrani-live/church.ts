import * as T from 'three';
import { Buf, Builder, rgb, mul, rng, type RGB, PX, NX, PY, NY, PZ, SIDES, ALL } from './build';
import { M, ROAD, BASTION, TERRACE } from './plan';
import { windowAt, balcony, type Bufs, type GlowLight, type Lamp } from './town';
import { churchSteps } from './church-steps';

const PINK = rgb('#dfa697'), CREAM = rgb('#efe6d6'), TILE = rgb('#b9623f'), TUFF = rgb('#6b4b3b'), PALE = rgb('#eadfca');
const GREEN = rgb('#3f9a6a'), YELLOW = rgb('#d9c257'), VOID: RGB = [0.03, 0.028, 0.03];
const DARK: RGB = [0, 0, 0];

/** Round-headed opening in facade coordinates: a rectangle with a half disc on top. */
function arched(B: Builder, buf: Buf, u: number, v: number, w: number, h: number, out: number, col: RGB) {
  const r = w / 2, spring = v + h - r, steps = 8;
  B.quad(buf, [u - r, v, out], [u + r, v, out], [u + r, spring, out], [u - r, spring, out], col);
  for (let i = 0; i < steps; i++) {
    const a0 = Math.PI - (i / steps) * Math.PI, a1 = Math.PI - ((i + 1) / steps) * Math.PI;
    B.tri(buf, [u, spring, out], [u + Math.cos(a1) * r, spring + Math.sin(a1) * r, out], [u + Math.cos(a0) * r, spring + Math.sin(a0) * r, out], col);
  }
}

/** Half-round window with its white surround. */
function lunette(B: Builder, b: Bufs, u: number, v: number, r: number, lamp: RGB) {
  const steps = 8, k = 1.28;
  for (let i = 0; i < steps; i++) {
    const a0 = Math.PI - (i / steps) * Math.PI, a1 = Math.PI - ((i + 1) / steps) * Math.PI;
    const p0: [number, number] = [Math.cos(a0) * r, Math.sin(a0) * r], p1: [number, number] = [Math.cos(a1) * r, Math.sin(a1) * r];
    B.tri(b.glass, [u, v, 0.03], [u + p1[0], v + p1[1], 0.03], [u + p0[0], v + p0[1], 0.03], lamp);
    B.quad(b.plaster, [u + p0[0], v + p0[1], 0.035], [u + p1[0], v + p1[1], 0.035], [u + p1[0] * k, v + p1[1] * k, 0.035], [u + p0[0] * k, v + p0[1] * k, 0.035], CREAM);
  }
  B.box(b.plaster, u, v - 0.04, 0.03, r * 2 * k, 0.08, 0.06, CREAM, PX | NX | PY | NY | PZ);
}

/** Rusticated corner: a white pilaster with every other block standing proud. */
function quoin(B: Builder, b: Bufs, x: number, z: number, height: number) {
  B.box(b.plaster, x, height / 2, z, 0.36, height, 0.36, CREAM, SIDES);
  for (let y = 0.25; y < height - 0.2; y += 0.5) B.box(b.plaster, x, y, z, 0.46, 0.24, 0.46, mul(CREAM, 1.03), SIDES | PY | NY);
}

/**
 * Collegiata di Santa Maria Maddalena.
 * Local +x runs south along the nave to the domes at the tip of the promontory, local +z looks west
 * over the beach and the town. The bell tower stands at the north-east corner.
 */
export function church(B: Builder, b: Bufs) {
  const lights: GlowLight[] = [], lamps: Lamp[] = [];
  // A third larger than surveyed: the church is the face of the town and has to read from afar.
  const SCALE = 1.3, [ox, oz] = M(78, 21.5), rand = rng(404);
  B.at(ox, TERRACE, oz, -Math.PI / 2, SCALE);
  const world = (x: number, y: number, z: number) => new T.Vector3(x, y, z).applyMatrix4(B.m);
  const light = (x: number, y: number, z: number, hex: string, range: number, power: number) => {
    const p = world(x, y, z);
    lights.push({ x: p.x, y: p.y, z: p.z, color: rgb(hex), range: range * SCALE, power });
  };
  const lamp: RGB = [1, 0.78, 0.45];

  // --- What the church stands on: a plain podium, and under the apse a white house of two floors
  const podium = -(TERRACE - BASTION) / SCALE, white = rgb('#f1ebde');
  B.box(b.plaster, -0.9, podium / 2, 0, 12.2, -podium, 9.6, white, SIDES, 0.16);
  B.wallFrame(-7, 4.8, 5.2, 4.8, podium);
  for (const v of [0.7, 2.35]) for (let u = 1.2; u < 11.4; u += 1.9) windowAt(B, b, rand, u, v, 0.42, 0.84, rgb('#3d6a4c'), mul(CREAM, 0.97));
  B.pop();

  // --- Nave, aisles and the little tiled buttresses between the clerestory windows ------------
  const x0 = -6.5, x1 = 1.8, naveH = 4.2, half = 2.4, aisle = 4.3, aisleH = 2.5;
  B.box(b.plaster, (x0 + x1) / 2, naveH / 2, 0, x1 - x0, naveH, half * 2, PINK, SIDES, 0.1);
  B.gable(b.plaster, (x0 + x1) / 2, naveH, 0, x1 - x0 + 0.2, half * 2 + 0.3, 1.2, TILE, PINK, true);
  B.box(b.plaster, (x0 + x1) / 2, naveH - 0.05, 0, x1 - x0 + 0.1, 0.1, half * 2 + 0.12, CREAM, SIDES | NY);
  for (const side of [1, -1]) {
    const zc = side * (half + aisle) / 2;
    B.box(b.plaster, (x0 + x1) / 2, aisleH / 2, zc, x1 - x0, aisleH, aisle - half, PINK, SIDES, 0.12);
    // Lean-to roof of the aisle.
    const zi = side * half, zo = side * (aisle + 0.12), yi = 3.25, yo = aisleH;
    const a: [number, number, number] = [x0, yo, zo], c: [number, number, number] = [x1, yo, zo], d: [number, number, number] = [x1, yi, zi], e: [number, number, number] = [x0, yi, zi];
    if (side > 0) B.quad(b.plaster, a, c, d, e, mul(TILE, 0.88), mul(TILE, 0.88), TILE, TILE);
    else B.quad(b.plaster, c, a, e, d, mul(TILE, 0.88), mul(TILE, 0.88), TILE, TILE);
    B.box(b.plaster, (x0 + x1) / 2, aisleH - 0.05, side * aisle, x1 - x0, 0.1, 0.12, CREAM, ALL);
    for (let i = 0; i < 4; i++) {
      const bx = x0 + 0.2 + i * ((x1 - x0 - 0.4) / 3), w = 0.34, top = naveH - 0.15, low = aisleH + 0.2;
      const p0: [number, number, number] = [bx - w / 2, low, zo], p1: [number, number, number] = [bx + w / 2, low, zo];
      const p2: [number, number, number] = [bx + w / 2, top, zi], p3: [number, number, number] = [bx - w / 2, top, zi];
      if (side > 0) B.quad(b.plaster, p0, p1, p2, p3, TILE); else B.quad(b.plaster, p1, p0, p3, p2, TILE);
      for (const edge of [-1, 1]) {
        const ex = bx + (edge * w) / 2, q0: [number, number, number] = [ex, yo, zo], q1: [number, number, number] = [ex, low, zo], q2: [number, number, number] = [ex, top, zi], q3: [number, number, number] = [ex, yi, zi];
        if (edge * side > 0) B.quad(b.plaster, q0, q3, q2, q1, CREAM); else B.quad(b.plaster, q0, q1, q2, q3, CREAM);
      }
    }
    B.wallFrame(side > 0 ? x0 : x1, side * half, side > 0 ? x1 : x0, side * half);
    for (let i = 0; i < 3; i++) lunette(B, b, 1.55 + i * 2.6, 3.42, 0.34, i === 1 ? lamp : DARK);
    B.pop();
    B.wallFrame(side > 0 ? x0 : x1, side * aisle, side > 0 ? x1 : x0, side * aisle);
    for (let i = 0; i < 3; i++) lunette(B, b, 1.55 + i * 2.6, 1.55, 0.36, i === 0 ? lamp : DARK);
    B.pop();
  }

  // --- Crossing and the great majolica dome ---------------------------------------------------
  const cx = 3.4;
  B.box(b.plaster, cx, naveH / 2, 0, 3.2, naveH, aisle * 2, PINK, SIDES, 0.1);
  B.gable(b.plaster, cx, naveH, 0, 3.4, aisle * 2 + 0.3, 1.1, TILE, PINK, false);
  for (const side of [1, -1]) for (const dx of [-1.6, 1.6]) quoin(B, b, cx + dx, side * aisle, naveH);
  const drum = naveH + 0.55;
  B.cyl(b.plaster, cx, drum - 0.4, drum + 1.55, 0, 1.8, 1.8, 8, CREAM, false, 0.08, false);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2, r = 1.8 * Math.cos(Math.PI / 8) + 0.012;
    B.at(cx + Math.cos(a) * r, drum + 0.3, -Math.sin(a) * r, a + Math.PI / 2);
    arched(B, b.glass, 0, 0, 0.42, 0.85, 0, i === 2 ? lamp : DARK);
    B.pop();
  }
  B.cyl(b.plaster, cx, drum + 1.5, drum + 1.68, 0, 1.98, 1.98, 16, mul(CREAM, 1.03));
  B.dome(b.glaze, cx, drum + 1.68, 0, 1.8, 1.72, 20, 9, (i, j) => ((i + j) % 2 ? GREEN : j % 4 === 3 ? rgb('#2f7f6a') : YELLOW));
  B.cyl(b.plaster, cx, drum + 3.3, drum + 3.95, 0, 0.3, 0.3, 8, CREAM, false);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; B.box(b.plaster, cx + Math.cos(a) * 0.3, drum + 3.62, Math.sin(a) * 0.3, 0.09, 0.42, 0.09, VOID); }
  B.cyl(b.plaster, cx, drum + 3.95, drum + 4.03, 0, 0.38, 0.38, 10, CREAM);
  B.dome(b.glaze, cx, drum + 4.03, 0, 0.34, 0.4, 8, 3, (i) => (i % 2 ? YELLOW : GREEN));
  B.cyl(b.plaster, cx, drum + 4.4, drum + 4.85, 0, 0.05, 0.01, 5, VOID, false);
  B.box(b.plaster, cx, drum + 5.15, 0, 0.045, 0.62, 0.045, VOID);
  B.box(b.plaster, cx, drum + 5.26, 0, 0.045, 0.045, 0.3, VOID);

  // --- The smaller dome on its own turret, towards the town -----------------------------------
  const sx = 1.0, sz = aisle - 0.5;
  B.box(b.plaster, sx, 1.7, sz + 0.5, 1.9, 3.4, 1.9, PINK, SIDES | PY, 0.1, TILE);
  for (const dx of [-0.95, 0.95]) for (const dz of [-0.95, 0.95]) quoin(B, b, sx + dx, sz + 0.5 + dz, 3.4);
  B.wallFrame(sx - 0.95, sz + 1.45, sx + 0.95, sz + 1.45);
  lunette(B, b, 0.95, 1.35, 0.36, DARK);
  arched(B, b.glass, 0.95, 2.3, 0.36, 0.7, 0.03, lamp);
  B.pop();
  B.cyl(b.plaster, sx, 3.4, 3.95, sz + 0.5, 0.78, 0.78, 8, CREAM, false, 0, false);
  B.cyl(b.plaster, sx, 3.9, 4.02, sz + 0.5, 0.88, 0.88, 12, mul(CREAM, 1.03));
  B.dome(b.glaze, sx, 4.02, sz + 0.5, 0.78, 0.74, 14, 6, (i, j) => ((i + j) % 2 ? YELLOW : GREEN));
  B.cyl(b.plaster, sx, 4.7, 5.0, sz + 0.5, 0.14, 0.14, 6, CREAM, false);
  B.dome(b.glaze, sx, 5.0, sz + 0.5, 0.17, 0.2, 6, 2, () => YELLOW);
  B.box(b.plaster, sx, 5.4, sz + 0.5, 0.035, 0.42, 0.035, VOID);

  // --- The great pale apse at the tip, many-sided under a low tiled cone ---------------------
  const ax = 5.2, foot = -(TERRACE - ROAD) / SCALE;
  // Turned so that one flat face looks straight out to sea, as on the photographs.
  B.at(ax, 0, 0, Math.PI / 10);
  const ex = 0, eh = 3.5, er = 3.5, apse = rgb('#efe5d0');
  // The white house below: five tall windows to a floor, each with its little balcony.
  B.cyl(b.plaster, ex, foot, 0, 0, er + 0.28, er + 0.28, 10, white, false, 0.2, false);
  B.cyl(b.plaster, ex, -0.16, 0.05, 0, er + 0.46, er + 0.46, 10, mul(CREAM, 1.02), true, 0, false);
  B.cyl(b.plaster, ex, foot / 2 - 0.06, foot / 2 + 0.04, 0, er + 0.34, er + 0.34, 10, mul(CREAM, 0.99), false, 0, false);
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2, r = (er + 0.28) * Math.cos(Math.PI / 10) + 0.012;
    if (Math.cos(a + Math.PI / 10) < 0.25) continue;
    B.at(ex + Math.cos(a) * r, foot, -Math.sin(a) * r, a + Math.PI / 2);
    for (const v of [0.62, -foot / 2 + 0.42]) {
      windowAt(B, b, rand, 0, v, 0.5, 1.12, rgb('#3f7257'), mul(CREAM, 0.98));
      balcony(B, b, 0, v - 0.03, 0.95);
    }
    B.pop();
  }
  B.cyl(b.plaster, ex, 0, eh, 0, er, er, 10, apse, false, 0.1, false);
  B.cyl(b.plaster, ex, eh - 0.16, eh, 0, er + 0.14, er + 0.14, 10, CREAM, true, 0, false);
  B.cyl(b.plaster, ex, eh, eh + 1.25, 0, er + 0.2, 0.05, 10, TILE, false, 0.14, false);
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2, r = er * Math.cos(Math.PI / 10) + 0.012;
    if (Math.cos(a) < -0.45) continue;
    B.at(ex + Math.cos(a) * r, 0, -Math.sin(a) * r, a + Math.PI / 2);
    B.box(b.plaster, 0, eh / 2, 0.012, r * 0.5, eh - 0.5, 0.025, mul(apse, 1.04), PX | NX | PY | NY | PZ);
    B.pop();
  }
  for (let i = 0; i < 10; i += 2) {
    const a = ((i + 1) / 10) * Math.PI * 2, r = er * Math.cos(Math.PI / 10) + 0.012;
    if (Math.cos(a) < -0.3) continue;
    B.at(ex + Math.cos(a) * r, 0, -Math.sin(a) * r, a + Math.PI / 2);
    if (i % 4) { B.pop(); continue; }
    B.box(b.plaster, 0, 2.0, 0.03, 0.8, 1.4, 0.04, CREAM, PX | NX | PY | NY | PZ);
    arched(B, b.glass, 0, 1.4, 0.56, 1.2, 0.052, lamp);
    B.pop();
  }

  B.pop();

  // --- North front ------------------------------------------------------------------------------
  B.box(b.plaster, x0 - 0.2, 2.75, 0, 0.5, 5.5, 5.6, CREAM, ALL & ~NY, 0.1);
  B.gable(b.plaster, x0 - 0.2, 5.5, 0, 0.5, 5.6, 0.9, CREAM, CREAM, false);
  churchSteps(B, b, podium, lamps, lights);
  B.at(x0 - .46, 0, .27, -Math.PI/2);
  arched(B, b.plaster, 0, 0, .88, 1.64, .012, PALE);
  arched(B, b.plaster, 0, 0, .69, 1.49, .024, TUFF);
  B.pop();

  // --- Bell tower: three diminishing stages of dark tuff with pale panels ---------------------
  const tx = -4.9, tz = -4.5;
  // The shaft stands lower than drawn at first: the belfry begins just above the nave roof.
  B.at(0, -0.9, 0);
  const stage = (y: number, size: number, h: number, opening: 'tall' | 'belfry' | 'oculus') => {
    B.box(b.plaster, tx, y + h / 2, tz, size, h, size, TUFF, SIDES, 0.06);
    const hs = size / 2;
    const faces: [number, number, number, number][] = [[tx - hs, tz + hs, tx + hs, tz + hs], [tx + hs, tz + hs, tx + hs, tz - hs], [tx + hs, tz - hs, tx - hs, tz - hs], [tx - hs, tz - hs, tx - hs, tz + hs]];
    for (const [ax, az, bx, bz] of faces) {
      B.wallFrame(ax, az, bx, bz, y);
      // Corner pilasters and the pale inset panel.
      for (const u of [0.13, size - 0.13]) B.box(b.plaster, u, h / 2, 0.02, 0.26, h, 0.04, mul(TUFF, 1.12), PX | NX | PZ);
      const pw = size - 0.72, ph = h - 0.5;
      B.box(b.plaster, size / 2, h / 2, 0.015, pw, ph, 0.03, PALE, PX | NX | PY | NY | PZ);
      if (opening === 'oculus') {
        for (let i = 0; i < 10; i++) {
          const a0 = (i / 10) * Math.PI * 2, a1 = ((i + 1) / 10) * Math.PI * 2, r = Math.min(pw, ph) * 0.3;
          B.tri(b.plaster, [size / 2, h / 2, 0.034], [size / 2 + Math.cos(a0) * r, h / 2 + Math.sin(a0) * r, 0.034], [size / 2 + Math.cos(a1) * r, h / 2 + Math.sin(a1) * r, 0.034], VOID);
        }
      } else {
        const w = opening === 'tall' ? pw * 0.42 : pw * 0.5, oh = ph * (opening === 'tall' ? 0.74 : 0.8), v = (h - ph) / 2 + ph * 0.1;
        arched(B, b.plaster, size / 2, v, w + 0.14, oh + 0.07, 0.032, mul(TUFF, 0.9));
        arched(B, b.plaster, size / 2, v + 0.04, w, oh, 0.036, VOID);
        if (opening === 'belfry') {
          B.box(b.plaster, size / 2, v + 0.3, 0.06, w + 0.1, 0.05, 0.05, PALE);
          for (let i = 0; i < 5; i++) B.box(b.plaster, size / 2 - w / 2 + 0.05 + (i * (w - 0.1)) / 4, v + 0.16, 0.06, 0.04, 0.26, 0.04, PALE, SIDES);
        }
      }
      B.pop();
    }
  };
  const cornice = (y: number, size: number, proud: number, balustrade: boolean) => {
    B.box(b.plaster, tx, y + 0.06, tz, size + proud, 0.12, size + proud, mul(TUFF, 1.15));
    B.box(b.plaster, tx, y + 0.17, tz, size + proud * 1.7, 0.1, size + proud * 1.7, mul(TUFF, 1.05));
    if (!balustrade) return;
    const edge = (size + proud * 1.7) / 2 - 0.06, top = y + 0.22;
    for (const [dx, dz, lx, lz] of [[0, edge, edge * 2, 0.07], [0, -edge, edge * 2, 0.07], [edge, 0, 0.07, edge * 2], [-edge, 0, 0.07, edge * 2]] as const) {
      B.box(b.plaster, tx + dx, top + 0.36, tz + dz, lx || 0.07, 0.06, lz || 0.07, PALE);
      const n = 9;
      for (let i = 0; i <= n; i++) {
        const t = (i / n - 0.5) * (edge * 2 - 0.1);
        B.box(b.plaster, tx + dx + (lz === 0.07 ? t : 0), top + 0.17, tz + dz + (lx === 0.07 ? t : 0), 0.06, 0.34, 0.06, i % 3 === 0 ? mul(TUFF, 1.1) : PALE, SIDES);
      }
    }
  };
  B.box(b.plaster, tx, 2.5, tz, 2.4, 5.0, 2.4, mul(PALE, 0.97), SIDES, 0.14);
  cornice(5.0, 2.4, 0.12, false);
  stage(5.22, 2.3, 2.5, 'tall');
  cornice(7.72, 2.3, 0.3, true);
  stage(7.94, 1.86, 2.05, 'belfry');
  cornice(9.99, 1.86, 0.2, false);
  stage(10.21, 1.5, 1.25, 'oculus');
  cornice(11.46, 1.5, 0.16, false);
  const towerCrown = world(tx, 11.68, tz);
  // Crenellated crown, cap and the tall iron cross.
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; B.box(b.plaster, tx + Math.cos(a) * 0.62, 11.8, tz + Math.sin(a) * 0.62, 0.2, 0.24, 0.2, mul(TUFF, 1.08)); }
  B.cyl(b.plaster, tx, 11.68, 11.95, tz, 0.5, 0.42, 8, TUFF, true, 0, false);
  B.cyl(b.plaster, tx, 11.95, 12.2, tz, 0.2, 0.14, 6, mul(TUFF, 1.1));
  B.box(b.plaster, tx, 12.95, tz, 0.045, 1.5, 0.045, [0.25, 0.06, 0.05]);
  B.box(b.plaster, tx, 13.25, tz, 0.045, 0.045, 0.52, [0.25, 0.06, 0.05]);
  B.box(b.plaster, tx, 13.25, tz, 0.52, 0.045, 0.045, [0.25, 0.06, 0.05]);
  B.pop();

  // Warm floodlights wash the apse, majolica domes and bell tower from below.
  light(-2.5, 0.6, 6.6, '#f3caa1', 8.5, 2.1);
  light(3.4, 0.6, 6.8, '#f3caa1', 8.0, 2.1);
  light(10.4, -1.5, 2.0, '#f3caa1', 9.0, 2.3);
  light(10.4, -1.5, -2.5, '#f0b58d', 8.5, 1.9);
  light(6.5, 0.8, 5.6, '#f3caa1', 7.0, 2.0);
  light(cx + 1.4, naveH + 1.2, 2.6, '#e2d8c6', 5.4, 3.0);
  light(cx + 2.7, naveH + 1.6, -0.6, '#e2d8c6', 5.2, 2.8);
  light(sx + 0.8, 3.4, sz + 2.0, '#e2d8c6', 3.2, 2.4);
  for (const [dx, dz] of [[2.3, 2.3], [2.6, -1.6], [-1.6, 2.6]] as const) {
    light(tx + dx, 4.5, tz + dz, '#ffd9a0', 6.5, 2.0);
    light(tx + dx * 0.9, 7.9, tz + dz * 0.9, '#ffe6bf', 5.5, 2.4);
    light(tx + dx * 0.7, 10.5, tz + dz * 0.7, '#ffe6bf', 3.6, 2.2);
  }
  B.pop();
  return { lights, lamps, towerCrown };
}
