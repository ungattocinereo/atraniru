import { Buf, Builder, rgb, mul, mix, rng, type RGB, PX, NX, PY, NY, PZ, NZ, SIDES, ALL } from './build';
import * as T from 'three';
import { OSM } from './osm';
import { BIRECTO, birecto, busStop, piazza, squareGround } from './piazza';
import { piazzaStair, stairHeightAtWall } from './piazza-stair';
import { beachBar } from './beach-bar';
import { collectClothesline } from './waterfront-life';
import { M, UNIT, LANE, PIAZZA, ROAD, BASTION, FLOOR, ROAD_HALF, BRIDGE, LOWER, road, roadEnd, roadAt, roadY, nearRoad, lower, lowerAt, lowerY, shoreEdge, townY, inside, inFrame } from './plan';

export type CityPieceRange = {
  plaster?: [number, number]; ground?: [number, number]; glass?: [number, number];
  base?: number; yaw?: number;
};
export type HouseRange = { base: number; plaster: [number, number]; glass: [number, number] };
export type Bufs = { plaster: Buf; stone: Buf; ground: Buf; rock: Buf; glaze: Buf; glass: Buf };
/** Evening light baked into vertex data. */
export type GlowLight = { x: number; y: number; z: number; color: RGB; range: number; power: number };
export type Lamp = { x: number; y: number; z: number; color: RGB; twinkle?: boolean; size?: number };

/** Phones get the same town without the parts too small to see on them. */
export const detail = { lite: false };

const TRIM = rgb('#f1ece2');
const IRON = rgb('#2c3136');
const TILE = rgb('#b4603f');
const LEAF = [rgb('#5d7b45'), rgb('#476a3b'), rgb('#6f8a4c')];
const BLOOM = rgb('#b3457e');
const POT = rgb('#b06a45');
const WARM: RGB[] = [[1, 0.72, 0.38], [1, 0.8, 0.52], [0.98, 0.62, 0.3], [1, 0.86, 0.66]];
const DARK: RGB = [0, 0, 0];

const WHITE = ['#efe8da', '#f3eee4', '#e9e0cf', '#f0e9dc'];
const CREAM = '#ead9b6', OCHRE = '#e0c184', PINK = '#dfa597', ROSE = '#d59086', PEACH = '#ecc9b0';
const GREEN = '#3d6a4c', DEEP = '#2f5546', BLUE = '#4f7391', BROWN = '#74482f', SLATE = '#75878f';

export type House = {
  x: number; z: number; w: number; d: number; base: number; fl: number; col: string; sh: string;
  rot?: number; roof?: 'flat' | 'tile'; palazzo?: boolean; shop?: boolean; attic?: boolean;
};

/** A window with frame, sill and shutters, in facade coordinates. */
export function windowAt(B: Builder, b: Bufs, rand: () => number, u: number, v: number, w: number, h: number, shutter: RGB, trim: RGB) {
  B.box(b.plaster, u, v + h / 2, 0.02, w + 0.14, h + 0.14, 0.04, trim, PX | NX | PY | NY | PZ);
  if (!detail.lite) B.box(b.plaster, u, v - 0.1, 0.05, w + 0.22, 0.06, 0.1, trim, PX | NX | PY | NY | PZ);
  if (rand() < 0.1) {
    B.box(b.plaster, u, v + h / 2, 0.055, w, h, 0.03, shutter, PX | NX | PY | PZ);
    return;
  }
  const lamp = rand() < 0.52 ? mul(WARM[Math.floor(rand() * WARM.length)], 0.55 + rand() * 0.45) : DARK;
  B.quad(b.glass, [u - w / 2, v, 0.046], [u + w / 2, v, 0.046], [u + w / 2, v + h, 0.046], [u - w / 2, v + h, 0.046], lamp);
  if (!detail.lite) B.box(b.plaster, u, v + h / 2, 0.05, 0.035, h, 0.012, trim, PX | NX | PZ);
  const leaf = 0.2;
  for (const side of [-1, 1]) B.box(b.plaster, u + side * (w / 2 + 0.07 + leaf / 2), v + h / 2, 0.03, leaf, h, 0.035, shutter, PX | NX | PY | PZ);
}

export function balcony(B: Builder, b: Bufs, u: number, v: number, width: number) {
  const depth = 0.4;
  B.box(b.plaster, u, v - 0.03, depth / 2, width, 0.06, depth, mul(TRIM, 0.9));
  B.box(b.plaster, u, v + 0.44, depth - 0.02, width, 0.035, 0.03, IRON);
  const count = Math.max(3, Math.round(width / (detail.lite ? 0.34 : 0.16)));
  for (let i = 0; i <= count; i++) B.box(b.plaster, u - width / 2 + (i / count) * width, v + 0.22, depth - 0.02, 0.03, 0.42, 0.03, IRON, SIDES);
  for (const side of [-1, 1]) {
    B.box(b.plaster, u + side * (width / 2 - 0.015), v + 0.44, depth / 2, 0.03, 0.035, depth, IRON);
    B.box(b.plaster, u + side * (width / 2 - 0.015), v + 0.22, depth / 2, 0.03, 0.42, 0.03, IRON, SIDES);
  }
}

function awning(B: Builder, b: Bufs, u: number, v: number, width: number, a: RGB, c: RGB) {
  const strips = 6;
  for (let i = 0; i < strips; i++) {
    const x0 = u - width / 2 + (i / strips) * width, x1 = x0 + width / strips, col = i % 2 ? a : c;
    B.quad(b.plaster, [x0, v - 0.24, 0.62], [x1, v - 0.24, 0.62], [x1, v, 0.03], [x0, v, 0.03], col);
    B.quad(b.plaster, [x0, v - 0.34, 0.62], [x1, v - 0.34, 0.62], [x1, v - 0.24, 0.62], [x0, v - 0.24, 0.62], col);
  }
}

/** One facade of a house: `W` wide, frame origin at its lower left corner. */
function facade(B: Builder, b: Bufs, rand: () => number, W: number, h: House, front: boolean, wall: RGB, clotheslines: T.Matrix4[]) {
  const shutter = rgb(h.sh), trim = h.palazzo ? TRIM : mix(wall, TRIM, 0.7);
  const margin = 0.52, bays = W < 1.9 ? 1 : Math.max(1, Math.floor((W - 0.7) / 1.3)), pitch = (W - margin * 2) / bays;
  if (h.palazzo) {
    for (let f = 1; f <= h.fl; f++) B.box(b.plaster, W / 2, f * FLOOR + 0.02, 0.03, W + 0.06, 0.08, 0.06, trim, PX | NX | PY | NY | PZ);
    for (const u of [0.14, W - 0.14]) B.box(b.plaster, u, (h.fl * FLOOR) / 2, 0.025, 0.28, h.fl * FLOOR, 0.05, trim, PX | NX | PZ);
  }
  const longBalcony = h.palazzo && front ? 1 : -1;
  if (longBalcony > 0 && h.fl > 1) balcony(B, b, W / 2, longBalcony * FLOOR + 0.1, W - 0.9);
  for (let f = 0; f < h.fl; f++) for (let i = 0; i < bays; i++) {
    const u = margin + (i + 0.5) * pitch, v = f * FLOOR + 0.42;
    if (h.shop && front && f === 0) {
      const open = rand() < 0.78;
      B.box(b.plaster, u, 0.56, 0.02, 0.74, 1.12, 0.04, trim, PX | NX | PY | PZ);
      B.quad(b.glass, [u - 0.3, 0.02, 0.046], [u + 0.3, 0.02, 0.046], [u + 0.3, 1.04, 0.046], [u - 0.3, 1.04, 0.046], open ? mul(WARM[1], 0.9) : DARK);
      if (rand() < 0.55) {
        const pick = rand();
        awning(B, b, u, 1.3, 0.98, pick < 0.4 ? rgb('#f2ede2') : pick < 0.7 ? rgb('#3f7257') : rgb('#c9623f'), rgb('#f2ede2'));
      }
      continue;
    }
    if (!h.palazzo && rand() < 0.06) continue;
    const tall = front && f >= 1 && (h.palazzo ? f === longBalcony || f === 2 : rand() < 0.3);
    if (front && f === 1 && i === 0 && W > 2.15) collectClothesline(clotheslines, B, u, v + .46);
    if (tall) {
      windowAt(B, b, rand, u, v - 0.3, 0.46, 1.04, shutter, trim);
      if (f !== longBalcony) {
        const sill = new T.Vector3(u,v-.32,0).applyMatrix4(B.m);
        if (sill.y > stairHeightAtWall(sill.x,sill.z)+.80) balcony(B,b,u,v-.32,.98);
      }
    } else {
      windowAt(B, b, rand, u, v, 0.44, f === h.fl - 1 && !h.palazzo ? 0.62 : 0.74, shutter, trim);
    }
  }
}

function plant(B: Builder, b: Bufs, rand: () => number, x: number, y: number, z: number, size = 1) {
  const leaf = rand() < 0.16 ? BLOOM : LEAF[Math.floor(rand() * LEAF.length)];
  B.cyl(b.plaster, x, y, y + 0.16 * size, z, 0.09 * size, 0.12 * size, 6, POT, false);
  B.dome(b.plaster, x, y + 0.14 * size, z, 0.21 * size, (0.26 + rand() * 0.16) * size, 7, 3, () => mul(leaf, 0.85 + rand() * 0.3));
}

export function tree(B: Builder, b: Bufs, rand: () => number, x: number, y: number, z: number, size = 1, cypress = false) {
  B.cyl(b.plaster, x, y, y + 0.55 * size, z, 0.06 * size, 0.045 * size, 5, rgb('#5a4636'), false);
  if (cypress) {
    B.cyl(b.plaster, x, y + 0.35 * size, y + 2.3 * size, z, 0.3 * size, 0.02, 7, rgb('#3d5a3a'), false, 0.25);
    return;
  }
  for (let i = 0; i < 3; i++) {
    const leaf = LEAF[Math.floor(rand() * LEAF.length)], r = (0.42 - i * 0.07) * size;
    const ox = (rand() - 0.5) * 0.3 * size, oz = (rand() - 0.5) * 0.3 * size, oy = y + (0.5 + i * 0.26) * size;
    B.dome(b.plaster, x + ox, oy, z + oz, r, r * 0.95, 8, 3, () => mul(leaf, 0.82 + rand() * 0.3));
    B.cyl(b.plaster, x + ox, oy - r * 0.45, oy, z + oz, r * 0.55, r, 8, mul(leaf, 0.62), false);
  }
}

/** Arched bay of the viaduct in facade coordinates; the opening spans the whole segment. */
function archBay(B: Builder, b: Bufs, rand: () => number, L: number, floor: number, depth: number, stone: RGB, kind: 'niche' | 'front' | 'footway' | 'passage' | 'rock', top = ROAD) {
  const r = L / 2, spring = top - 0.46 - r, cx = L / 2, steps = 14;
  const lime = kind === 'rock' ? mul(stone, 0.76) : rgb('#e7ddca');
  const arc = (i: number): [number, number] => {
    const a = Math.PI - (i / steps) * Math.PI;
    return [cx + Math.cos(a) * r, spring + Math.sin(a) * r];
  };
  for (let i = 0; i < steps; i++) {
    const [x0, y0] = arc(i), [x1, y1] = arc(i + 1);
    // Spandrel above the arch and the ring of dressed stone around it.
    B.quad(b.stone, [x0, y0, 0], [x1, y1, 0], [x1, top, 0], [x0, top, 0], stone);
    const k = 1 + 0.14 / r, ring = kind === 'rock' ? rgb('#b97e63') : mul(lime, .9 + .12 * rand());
    B.quad(b.stone, [x0, y0, 0.035], [x1, y1, 0.035], [cx + (x1 - cx) * k, spring + (y1 - spring) * k, 0.035], [cx + (x0 - cx) * k, spring + (y0 - spring) * k, 0.035], ring);
    // Vault and back wall.
    B.quad(b.plaster, [x0, y0, 0], [x0, y0, -depth], [x1, y1, -depth], [x1, y1, 0], mul(lime, 0.86));
    if (kind !== 'passage' && kind !== 'footway') B.tri(b.plaster, [cx, spring, -depth], [x1, y1, -depth], [x0, y0, -depth], lime);
  }
  B.quad(b.plaster, [0, floor - 1.5, 0], [0, floor - 1.5, -depth], [0, spring, -depth], [0, spring, 0], mul(lime, 0.8));
  B.quad(b.plaster, [L, floor - 1.5, -depth], [L, floor - 1.5, 0], [L, spring, 0], [L, spring, -depth], mul(lime, 0.8));
  if (kind === 'passage' || kind === 'footway') {
    // The smaller pedestrian entrance sits inside the tall arcade.
    if (kind === 'footway') {
      const opening = L * .48, sill = floor + 1.7;
      for (const sign of [-1, 1]) B.box(b.plaster, cx + sign * (L + opening) / 4, (top + floor) / 2, -2.4, (L - opening) / 2, top - floor, .24, lime);
      for (let i = 0; i < 10; i++) {
        const a = Math.PI * (1 - i/10), b1 = a - Math.PI/10;
        const x0 = cx + Math.cos(a)*opening/2, x1 = cx + Math.cos(b1)*opening/2;
        const y0 = sill - .4 + .4*Math.sin(a), y1 = sill - .4 + .4*Math.sin(b1);
        B.quad(b.plaster, [x0,y0,-2.28], [x1,y1,-2.28], [x1,top,-2.28], [x0,top,-2.28], lime);
        B.quad(b.plaster, [x0,y0,-2.28], [x0,y0,-2.7], [x1,y1,-2.7], [x1,y1,-2.28], mul(lime,.85));
      }
    }
    B.quad(b.ground, [-.04,floor,.12], [L+.04,floor,.12], [L+.04,PIAZZA+.008,-depth-.25], [-.04,PIAZZA+.008,-depth-.25], rgb('#a89e8e'));
    return;
  }
  // The beach mesh ends at the centreline of the bridge. Carry a paved floor
  // into every dry recess so the joint with its back wall remains closed.
  if (kind !== 'rock') {
    B.quad(b.ground,[-.035,floor-.008,.15],[L+.035,floor-.008,.15],
      [L+.035,floor+.025,-depth-.04],[-.035,floor+.025,-depth-.04],rgb('#a49a89'));
  }
  // Back wall below the springing, split so that the evening uplight has a gradient to follow.
  const cols = 4, rows = 3, y0 = floor - 1.5;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const xa = (i / cols) * L, xb = ((i + 1) / cols) * L, ya = y0 + (j / rows) * (spring - y0), yb = y0 + ((j + 1) / rows) * (spring - y0);
    B.quad(b.plaster, [xa, ya, -depth], [xb, ya, -depth], [xb, yb, -depth], [xa, yb, -depth], lime);
  }
  if (kind === 'front') {
    B.at(0, floor, -depth, 0);
    const u = L * .42;
    windowAt(B, b, rand, u, .9, .54, .82, rgb(DEEP), lime);
    windowAt(B, b, rand, u, 2.05, .46, .62, rgb(DEEP), lime);
    balcony(B, b, u, .88, L * .65);
    B.pop();
  }
}

const PALETTE = ['#f4efe4', '#f6f2ea', '#f1eadc', '#f5f0e6', '#f6f2ea', '#f3ecdf', '#f4efe4', '#f6f2ea', '#efe3c6', '#e6cf9c', '#e6b3a5', '#f0d2bd', '#dc8f84', '#f1eadc', '#f5f0e6', '#f4efe4'];
const SHUTTERS = ['#3d6a4c', '#2f5546', '#4f7391', '#74482f', '#75878f', '#3d6a4c'];

/**
 * A house drawn from its surveyed outline: plain walls, a parapet or a tiled cap, windows on the sides
 * that can be seen. The town is deliberately schematic; its truth is in where the houses stand.
 */
type Frontage = { floors: number; colour: string; shutter?: string; palazzo?: boolean };
// Roof steps and colours estimated from IMG_0074 and 123; positions keyed to surveyed footprints.
const frontage: Record<number, Frontage> = {
  121670828: { floors: 2, colour: '#eacbc0' },
  121672066: { floors: 3, colour: '#eee2cb' },
  1062666858: { floors: 3, colour: '#f2ebdd', shutter: '#3f5e51' },
  1062628914: { floors: 3, colour: '#e9ddc8' },
  1062666860: { floors: 4, colour: '#e3afa3', palazzo: true },
  1062711693: { floors: 3, colour: '#e6ce9f', palazzo: true },
  14214043: { floors: 2, colour: '#f3ecdc' },
};
function block(B: Builder, b: Bufs, rand: () => number, outline: [number, number][], base: number, levels: number, toCamera: [number, number], clotheslines: T.Matrix4[], profile?: Frontage) {
  let ring = outline;
  let area = 0;
  for (let i = 0; i < ring.length; i++) { const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length]; area += x0 * z1 - x1 * z0; }
  // Walls face to the right of travel, so the outline has to run with the house on its left.
  if (area > 0) ring = [...ring].reverse();
  const footprint = Math.abs(area) / 2;
  const wall = mul(rgb(profile?.colour ?? PALETTE[Math.floor(rand() * PALETTE.length)]), 0.95 + rand() * 0.09);
  const sampledShutter = SHUTTERS[Math.floor(rand() * SHUTTERS.length)];
  const shutter = profile?.shutter ?? sampledShutter;
  const top = base + levels * FLOOR + 0.3 + rand() * 0.25, tiled = !profile && footprint < 70 && ring.length <= 8 && rand() < 0.45;
  const roofCol = tiled ? mul(TILE, 0.9 + rand() * 0.2) : [rgb('#c9bfae'), rgb('#d6cdbd'), rgb('#c9a78e'), rgb('#bcb3a3'), rgb('#ddd4c4')][Math.floor(rand() * 5)];
  const lip = tiled ? 0 : 0.26;
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const spec: House = { x: 0, z: 0, w: 0, d: 0, base, fl: levels, col: '', sh: shutter };
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length], length = Math.hypot(x1 - x0, z1 - z0);
    if (length < 0.05) continue;
    B.wall(b.plaster, x0, z0, x1, z1, 0, top + lip, wall, 0.2);
    if (lip) B.wall(b.plaster, x1, z1, x0, z0, top, top + lip, mul(wall, 0.9));
    const nx = -(z1 - z0) / length, nz = (x1 - x0) / length;
    const facing = nx * toCamera[0] + nz * toCamera[1];
    if (length > 1.7 && facing > (detail.lite ? 0.1 : -0.3)) {
      B.wallFrame(x0, z0, x1, z1, base);
      // Long fronts that look at the sea are dressed as palazzi: string courses, pilasters, a long balcony.
      const grand = facing > 0.5 && length > 5.5 && (profile ? !!profile.palazzo : rand() < 0.4);
      facade(B, b, rand, length, { ...spec, palazzo: grand }, facing > 0.35, wall, clotheslines);
      // Cornice under the parapet and a darker plinth at the foot of the wall.
      B.box(b.plaster, length / 2, top - base - 0.05, 0.035, length + 0.07, 0.1, 0.07, mix(wall, TRIM, 0.7), PX | NX | PY | NY | PZ);
      B.box(b.plaster, length / 2, 0.16, 0.02, length, 0.32, 0.04, mul(wall, 0.8), PX | NX | PY | PZ);
      B.pop();
    }
  }
  const faces = T.ShapeUtils.triangulateShape(ring.map(([x, z]) => new T.Vector2(x, z)), []);
  for (const [i, j, k] of faces) {
    const a = ring[i], c = ring[j], d = ring[k];
    const up = (c[1] - a[1]) * (d[0] - a[0]) - (c[0] - a[0]) * (d[1] - a[1]) > 0;
    const [p, q] = up ? [c, d] : [d, c];
    if (tiled) {
      // A low tiled cap: every roof triangle leans up towards the middle of the house.
      const rise = (v: [number, number]) => top + 0.55 * (1 - Math.min(1, Math.hypot(v[0] - cx, v[1] - cz) / (Math.sqrt(footprint) * 0.62)));
      B.tri(b.plaster, [a[0], rise(a), a[1]], [p[0], rise(p), p[1]], [q[0], rise(q), q[1]], roofCol);
    } else B.tri(b.plaster, [a[0], top, a[1]], [p[0], top, p[1]], [q[0], top, q[1]], roofCol);
  }
  if (!tiled && footprint > 14) {
    const spot = (k: number): [number, number] => { const v = ring[Math.floor(rand() * ring.length)]; return [v[0] + (cx - v[0]) * k, v[1] + (cz - v[1]) * k]; };
    for (let i = 0, n = 2 + Math.floor(rand() * 4); i < n; i++) { const [x, z] = spot(0.12 + rand() * 0.1); if (inside(ring, x, z)) plant(B, b, rand, x, top, z, 0.8 + rand() * 0.5); }
    // Lime-washed vaults, the old Amalfi roof.
    if (rand() < 0.45) for (let i = 0, n = 1 + Math.floor(rand() * 3); i < n; i++) {
      const [x, z] = spot(0.45 + rand() * 0.35), r = 0.75 + rand() * 0.45;
      if (inside(ring, x + r, z) && inside(ring, x - r, z) && inside(ring, x, z + r) && inside(ring, x, z - r)) B.dome(b.plaster, x, top, z, r, r * 0.42, 10, 3, () => rgb('#eee8dc'));
    }
    for (let i = 0, n = Math.floor(rand() * 3); i < n; i++) {
      const [x, z] = spot(0.2 + rand() * 0.5);
      if (!inside(ring, x, z)) continue;
      B.box(b.plaster, x, top + 0.3, z, 0.28, 0.6, 0.28, mul(wall, 0.96), SIDES);
      B.box(b.plaster, x, top + 0.63, z, 0.38, 0.07, 0.38, TILE);
    }
    if (rand() < 0.5 && footprint > 30) {
      const [x, z] = spot(0.55), turn = rand() * 3;
      B.at(x, top, z, turn);
      B.box(b.plaster, 0, 0.5, 0, 1.3, 1.0, 1.0, mul(wall, 0.97), SIDES | PY, 0.1, rgb('#b9b0a2'));
      B.pop();
    }
    if (rand() < 0.3 && footprint > 40) {
      const [x, z] = spot(0.4), cloth = [rgb('#f1ece1'), rgb('#c7603f'), rgb('#e9d7a8'), rgb('#3f7257')][Math.floor(rand() * 4)];
      B.cyl(b.plaster, x, top, top + 0.92, z, 0.025, 0.025, 5, IRON, false);
      B.cyl(b.plaster, x, top + 0.78, top + 0.98, z, 0.58, 0.03, 8, cloth, false, 0.12, false);
    }
  }
  return top;
}

export function town(B: Builder, b: Bufs, toCamera: [number, number]) {
  const rand = rng(1708);
  const clotheslines: T.Matrix4[] = [];
  const lights: GlowLight[] = [], lamps: Lamp[] = [], garlands: [number, number, number][][] = [];
  const stone = rgb('#978c7b'), asphalt = rgb('#6d6c70'), paving = rgb('#b3ab9d');
  const OFF = ROAD_HALF + 0.15;

  // The model begins at the western abutment of the bridge.
  const FROM = BRIDGE.from - 0.6;

  // --- Coast road: deck, kerbs, parapet on the sea side ---------------------------------------
  for (let i = 0; i < road.length - 1; i++) {
    const s0 = road[i].s, s1 = road[i + 1].s, y0 = roadY(s0), y1 = roadY(s1);
    if (s1 < FROM) continue;
    const strip = (o0: number, o1: number, lift: number, col: RGB) => {
      const a = roadAt(s0, o0), c = roadAt(s0, o1), d = roadAt(s1, o1), e = roadAt(s1, o0);
      B.quad(b.ground, [a.x, y0 + lift, a.z], [c.x, y0 + lift, c.z], [d.x, y1 + lift, d.z], [e.x, y1 + lift, e.z], col);
    };
    strip(-OFF, -1.05, 0.06, paving);
    strip(-1.05, 1.05, 0, asphalt);
    strip(1.05, OFF - 0.14, 0.06, paving);
    const o0 = roadAt(s0, OFF), o1 = roadAt(s1, OFF), n0 = roadAt(s0, OFF - 0.14), n1 = roadAt(s1, OFF - 0.14);
    const railing = s1 <= BRIDGE.to + 16, curb = railing ? .14 : .42;
    B.quad(b.stone, [o0.x, y0, o0.z], [o1.x, y1, o1.z], [o1.x, y1 + curb, o1.z], [o0.x, y0 + curb, o0.z], mul(stone, 1.08));
    B.quad(b.stone, [n1.x, y1, n1.z], [n0.x, y0, n0.z], [n0.x, y0 + curb, n0.z], [n1.x, y1 + curb, n1.z], stone);
    B.quad(b.stone, [n0.x, y0 + curb, n0.z], [o0.x, y0 + curb, o0.z], [o1.x, y1 + curb, o1.z], [n1.x, y1 + curb, n1.z], mul(stone, 1.25));
    if (railing) {
      const length = B.wallFrame(o0.x, o0.z, o1.x, o1.z, y0);
      B.box(b.plaster, length/2, .50, -.05, length+.015, .035, .035, IRON);
      B.box(b.plaster, length/2, .25, -.05, length, .022, .025, IRON);
      for (const fraction of [0,.5]) B.box(b.plaster, length*fraction, .32, -.05, .025, .36, .025, IRON);
      B.pop();
    }
    // Away from the bridge the road is carried by a plain retaining wall on both sides.
    const l0 = roadAt(s0, -OFF), l1 = roadAt(s1, -OFF);
    if (s1 <= BRIDGE.from + 0.01 || s0 >= BRIDGE.to - 0.01) B.quad(b.stone, [l1.x, 0, l1.z], [l0.x, 0, l0.z], [l0.x, y0 + 0.06, l0.z], [l1.x, y1 + 0.06, l1.z], mul(stone, 0.95));
  }

  // The two zebra crossings bracket the bus terrace in IMG_0064.
  const roadPaint = rgb('#e5dfce');
  for (const station of [nearRoad(...M(-14,-5)).s,nearRoad(...M(36,6)).s]) {
    for (let i=0; i<6; i++) {
      const offset=-.98+i*.34;
      const a=roadAt(station-.37,offset), c=roadAt(station-.37,offset+.20);
      const d=roadAt(station+.37,offset+.20), e=roadAt(station+.37,offset);
      const y=roadY(station)+.012;
      B.quad(b.ground,[a.x,y,a.z],[c.x,y,c.z],[d.x,y,d.z],[e.x,y,e.z],roadPaint);
    }
  }

  // --- The bridge: nine arches over the lane, then the three great arches under the church ------
  const span = BRIDGE.to - BRIDGE.from, pier = 0.75, bay = (span - pier * 10) / 9;
  type Segment = { kind: 'wall' | 'pier' | 'niche' | 'front' | 'footway' | 'passage' | 'rock'; length: number; bar?: boolean };
  const segments: Segment[] = [{ kind: 'pier', length: pier + 0.6 }];
  const crossing = nearRoad(...M(-20, -9.8)).s;
  const bayAt = (station: number) => Math.max(0, Math.min(8, Math.floor((station - BRIDGE.from - pier) / (bay + pier))));
  const carBay = bayAt(crossing);
  const footBay = bayAt(nearRoad(...M(-1, -6)).s); // OSM way 904159113.
  const passages: {from: number; to: number}[] = [];
  for (let i = 0; i < 9; i++) {
    const kind = i === carBay ? 'passage' : i === footBay ? 'footway' : i >= 2 && i <= 5 ? 'front' : 'niche';
    segments.push({ kind, length: bay }, { kind: 'pier', length: pier });
    if (kind === 'passage' || kind === 'footway') {
      const start = BRIDGE.from + pier + i * (bay + pier);
      passages.push({from: start, to: start + bay});
    }
  }
  segments.push({ kind: 'wall', length: 1.4 }, { kind: 'rock', length: 4.3, bar: true }, { kind: 'pier', length: 1.2 }, { kind: 'rock', length: 4.3 }, { kind: 'pier', length: 1.2 }, { kind: 'rock', length: 4.3 }, { kind: 'wall', length: 1e3 });
  const archColors = ['#d7c6ac', '#f7d4a5', '#f1c894', '#e1b28b', '#f3d9b5', '#d4a88b',
    '#eec9a1', '#f7d4a5', '#f1c894', '#d0c4a5', '#c7c4ab', '#c7c4ab'].map((tone) => rgb(tone));
  const arches: { x: number; z: number; color: RGB }[] = [];
  let s = FROM, arch = 0;
  for (const segment of segments) {
    const end = Math.min(roadEnd, s + segment.length);
    if (end - s < 0.05) break;
    if (segment.kind === 'wall' || segment.kind === 'pier') {
      const parts = Math.max(1, Math.round((end - s) / 1.4));
      for (let i = 0; i < parts; i++) {
        const sa = s + ((end - s) * i) / parts, sc = s + ((end - s) * (i + 1)) / parts, a = roadAt(sa, OFF), c = roadAt(sc, OFF);
        B.quad(b.stone, [a.x, -1.2, a.z], [c.x, -1.2, c.z], [c.x, roadY(sc), c.z], [a.x, roadY(sa), a.z], mul(stone, 0.82), mul(stone, 0.82), stone, stone);
      }
    } else {
      const a = roadAt(s, OFF), c = roadAt(end, OFF), deep = segment.kind === 'passage' || segment.kind === 'footway' ? 9.2 : segment.kind === 'front' ? 3.8 : segment.kind === 'rock' ? 2.2 : 1.7;
      const L = B.wallFrame(a.x, a.z, c.x, c.z);
      archBay(B, b, rand, L, LANE, deep, stone, segment.kind, roadY((s + end) / 2));
      if (segment.bar) beachBar(B, b, L, LANE, lamps, lights);
      B.pop();
      const mid = roadAt((s + end) / 2, OFF - 1.0), color = archColors[arch++ % archColors.length];
      arches.push({ x: mid.x, z: mid.z, color });
      lights.push({ x: mid.x, y: LANE + 0.6, z: mid.z, color, range: 5.4, power: segment.kind === 'passage' ? 1.3 : 2.4 });
      const out = roadAt((s + end) / 2, OFF + 1.3);
      lights.push({ x: out.x, y: LANE - 0.4, z: out.z, color, range: 4.2, power: 0.9 });
    }
    s = end;
  }

  // --- Lamps and a string of bulbs along the parapet ------------------------------------------
  let previous: [number, number, number] | undefined;
  for (let at = FROM + 0.4; at < BRIDGE.to + 26; at += 3.7) {
    const p = roadAt(at, OFF - 0.07), top = roadY(at) + 0.42;
    B.cyl(b.plaster, p.x, top, top + 1.25, p.z, 0.04, 0.03, 6, IRON, false);
    B.box(b.plaster, p.x, top + 1.3, p.z, 0.16, 0.14, 0.16, IRON);
    lamps.push({ x: p.x, y: top + 1.3, z: p.z, color: WARM[1], size: 1.7 });
    lights.push({ x: p.x - p.nx * 0.5, y: top + 1.1, z: p.z - p.nz * 0.5, color: WARM[1], range: 3.6, power: 1.1 });
    const head: [number, number, number] = [p.x, top + 1.12, p.z];
    if (previous && at > BRIDGE.from - 2 && at < BRIDGE.to + 3) garlands.push([previous, head]);
    previous = head;
  }

  // Give the asphalt its wearing course above the parking apron. Both slabs
  // otherwise reach exactly LANE on the flat stretch beneath the western arches.
  const asphaltThickness = .025; // ~6 cm at the miniature's scale.
  // --- The lower road: down from the tunnel mouth to the lane and under the bridge ------------
  for (let i = 0; i < lower.length - 1; i++) {
    const s0 = lower[i].s, s1 = lower[i + 1].s;
    if (s1 > LOWER.under + 1.2) break;
    if (!inFrame(lower[i].x, lower[i].z) || !inFrame(lower[i + 1].x, lower[i + 1].z)) continue;
    const y0 = lowerY(s0) + asphaltThickness, y1 = lowerY(s1) + asphaltThickness, a = lowerAt(s0, -1.05), c = lowerAt(s0, 1.05), d = lowerAt(s1, 1.05), e = lowerAt(s1, -1.05);
    if (s0 >= LOWER.flat) {
      const corners = [a,c,d,e];
      if (corners.every(p => p.x < shoreEdge(p.z))) continue;
      for (const p of corners) p.x = Math.max(p.x, shoreEdge(p.z));
    }
    B.quad(b.ground, [a.x, y0, a.z], [c.x, y0, c.z], [d.x, y1, d.z], [e.x, y1, e.z], mul(asphalt, 1.08));
    if (y0 > LANE + asphaltThickness + 0.05) {
      B.quad(b.stone, [c.x, 0, c.z], [d.x, 0, d.z], [d.x, y1 + 0.3, d.z], [c.x, y0 + 0.3, c.z], mul(stone, 0.85), mul(stone, 0.85), stone, stone);
      B.quad(b.stone, [d.x, y1, d.z], [c.x, y0, c.z], [c.x, y0 + 0.3, c.z], [d.x, y1 + 0.3, d.z], stone);
    }
  }

  // --- The platform above the square: level with the road, the town drops away behind it ------
  const PLAT = { from: nearRoad(...M(-20.5,-4.6)).s, to: nearRoad(...M(27.9,6.7)).s, depth: 3.12 }, deck = ROAD + 0.06;
  const onPlatform = (at: number, back: number) => roadAt(at, -OFF - back);
  const onDeck = (at: number, back: number, y: number): [number, number, number] => {
    const p = onPlatform(at, back);
    return [p.x, y, p.z];
  };
  const strip = (a: number, c: number, front: number, rear: number, y: number, col: RGB) => {
    B.quad(b.ground,onDeck(a,rear,y),onDeck(a,front,y),onDeck(c,front,y),onDeck(c,rear,y),col);
  };
  const parapet = (left: ReturnType<typeof onPlatform>, right: ReturnType<typeof onPlatform>, height: number) => {
    const len = B.wallFrame(left.x,left.z,right.x,right.z,deck);
    B.box(b.plaster,len/2,.07,0,len,.14,.14,TRIM);
    for (const y of [.19,height-.02]) B.box(b.plaster,len/2,y,0,len,.035,.04,IRON);
    const bars = Math.ceil(len/.18);
    for (let j=0; j<bars; j++) B.box(b.plaster,j*len/bars,height/2,0,.019,height,.019,IRON);
    B.box(b.stone,0,height/2,0,.13,height,.13,stone);
    B.pop();
  };
  const stations = [PLAT.from,PLAT.to];
  for (let at = PLAT.from+1.12; at < PLAT.to; at += 1.12) stations.push(at);
  stations.push(...passages.flatMap(p => [p.from,p.to]).filter(at => at>PLAT.from && at<PLAT.to));
  stations.sort((x,y) => x-y);
  const platform: [number, number][] = [...stations.map(at => onPlatform(at,0)), ...stations.slice().reverse().map(at => onPlatform(at,PLAT.depth))].map(p=>[p.x,p.z]);
  const masonry = rgb('#ded2b9'), slab = rgb('#d9cebc'), grout = rgb('#bdb3a5');
  for (let i=1; i<stations.length; i++) {
    const a=stations[i-1], c=stations[i], mid=(a+c)/2;
    strip(a,c,0,PLAT.depth,deck,slab);
    strip(a,Math.min(c,a+.013),0,PLAT.depth,deck+.004,grout);
    const opening=passages.some(p=>mid>p.from && mid<p.to);
    const left=onPlatform(a,PLAT.depth), right=onPlatform(c,PLAT.depth);
    B.wall(b.plaster,right.x,right.z,left.x,left.z,opening ? deck-.28 : 0,deck,masonry,.2);
    parapet(left,right,.48);
  }
  piazzaStair(B,b,lights,lamps);
  for (const at of [PLAT.from,PLAT.to]) {
    const left=onPlatform(at,0), right=onPlatform(at,PLAT.depth);
    if (at === PLAT.to) parapet(left,right,.48);
    B.wall(b.plaster,left.x,left.z,right.x,right.z,0,deck,masonry,.2);
    B.wall(b.plaster,right.x,right.z,left.x,left.z,0,deck,masonry,.2);
  }
  // Painted ceramic benches and the branching street lanterns visible in IMG_4270 / IMG_9572.
  const maiolica = ['#e8c85d','#5d96af','#c57966','#eae3cc'].map(c=>rgb(c));
  for (let at=PLAT.from+1.7; at<PLAT.to-1; at+=4.4) {
    const p=onPlatform(at,.29);
    B.at(p.x,deck,p.z,Math.atan2(-p.tz,p.tx));
    B.cyl(b.plaster,0,0,.16,0,.11,.075,8,IRON);
    B.cyl(b.plaster,0,.15,1.42,0,.048,.026,8,IRON);
    for (const side of [-1,0,1]) {
      const top=side ? 1.40 : 1.67, dx=side*.22;
      if (side) B.box(b.plaster,dx/2,top-.22,0,.22,.032,.045,IRON);
      B.cyl(b.plaster,dx,top-.22,top-.03,0,.025,.071,6,IRON);
      B.cyl(b.plaster,dx,top-.02,top+.12,0,.064,.085,6,rgb('#f7e8b9'));
      B.cyl(b.plaster,dx,top+.12,top+.19,0,.096,.020,6,IRON);
    }
    B.pop();
    lamps.push({x:p.x,y:deck+1.67,z:p.z,color:WARM[3],size:1.8});
    lights.push({x:p.x,y:deck+1.3,z:p.z,color:WARM[1],range:4.2,power:1.2});
    const bench=onPlatform(at+.8,.76);
    B.at(bench.x,deck,bench.z,Math.atan2(-p.tz,p.tx));
    for (const side of [-1,1]) B.box(b.plaster,side*.28,.09,0,.07,.18,.24,IRON);
    B.box(b.plaster,0,.19,0,.77,.06,.23,TRIM);
    for (let j=0; j<8; j++) B.box(b.plaster,(j-3.5)*.095,.31,.125,.095,.20,.055,maiolica[(j*j+Math.floor(j/2))%4]);
    B.pop();
  }
  busStop(B, b);
  const g0 = onPlatform(PLAT.from + 1, 2.7), g1 = onPlatform(PLAT.to - 1, 2.7), gm = onPlatform((PLAT.from + PLAT.to) / 2, 2.7);
  garlands.push([[g0.x, deck + 1.9, g0.z], [gm.x, deck + 1.9, gm.z]], [[gm.x, deck + 1.9, gm.z], [g1.x, deck + 1.9, g1.z]]);

  // --- Promontory bastion under the church ----------------------------------------------------
  const ring: [number, number][] = [];
  const bastionTo = nearRoad(...M(110, 36)).s;
  for (let at = BRIDGE.to + 1.5; at <= bastionTo; at += 1.4) { const p = roadAt(at, -OFF - 0.1); ring.push([p.x, p.z]); }
  const curved = ring.length;
  ring.push(M(98, 46), M(57, 46), M(51, 16));
  const lip = BASTION + 0.36, plasterWall = rgb('#f0eadc');
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    const rough = i < 2 || i >= curved - 1;
    if (rough) {
      B.wall(b.stone, x0, z0, x1, z1, 0, lip, mul(stone, 1.12), 0.2);
    } else {
      B.wall(b.stone, x0, z0, x1, z1, 0, ROAD + 0.2, mul(stone, 1.1), 0.1);
      B.wall(b.plaster, x0, z0, x1, z1, ROAD + 0.2, lip, plasterWall, 0.2);
      const L = B.wallFrame(x0, z0, x1, z1, ROAD);
      B.box(b.plaster, L / 2, BASTION - ROAD + 0.02, 0.04, L, 0.12, 0.08, TRIM, PY | NY | PZ);
      B.pop();
    }
  }
  const centre = M(79, 16), floorCol = rgb('#c3baa9');
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    B.tri(b.ground, [centre[0], BASTION, centre[1]], [x0, BASTION, z0], [x1, BASTION, z1], floorCol);
    const inset = (x: number, z: number): [number, number] => [x + (centre[0] - x) * 0.012, z + (centre[1] - z) * 0.012];
    const [ix0, iz0] = inset(x0, z0), [ix1, iz1] = inset(x1, z1);
    B.wall(b.plaster, ix1, iz1, ix0, iz0, BASTION, lip, plasterWall);
    B.quad(b.plaster, [ix0, lip, iz0], [x0, lip, z0], [x1, lip, z1], [ix1, lip, iz1], mul(plasterWall, 1.05));
  }

  // The SS163 continues behind the bell tower on the flank of the promontory.
  // Follow its inside kerb all the way to the crop, joining the houses to the
  // road with low dry-stone garden terraces as seen in IMG_2178.
  const gardenRand = rng(2187);
  const gardenColours = ['#858457','#8a8d62','#798459'].map(tone=>rgb(tone));
  const cliffStone = rgb('#a69982');
  const rows = 28;
  const headland = (row: number, band: number) => {
    const t=row/rows, station=bastionTo-.9+t*(roadEnd-bastionTo+.9);
    const edge=roadAt(station,-OFF+.055);
    const [inlandX,inlandZ]=M(70+5*Math.sin(t*Math.PI),35+75*t);
    const f=band/4;
    return { x:edge.x+(inlandX-edge.x)*f, z:edge.z+(inlandZ-edge.z)*f,
      y:roadY(station)-.06 + f*(2.1+2.2*Math.sin(t*Math.PI)) };
  };
  for (let i=0; i<rows; i++) for (let j=0; j<4; j++) {
    const a=headland(i,j), c=headland(i+1,j), d=headland(i+1,j+1), e=headland(i,j+1);
    const stoneHeight=j === 0 ? .15 : .44;
    B.quad(b.ground,[a.x,a.y,a.z],[c.x,c.y,c.z],[d.x,d.y-stoneHeight,d.z],[e.x,e.y-stoneHeight,e.z],gardenColours[(i>>2)%3]);
    B.quad(b.stone,[e.x,e.y-stoneHeight,e.z],[d.x,d.y-stoneHeight,d.z],[d.x,d.y,d.z],[e.x,e.y,e.z],cliffStone);
    if (i===rows-1) B.wall(b.stone,c.x,c.z,d.x,d.z,-.2,Math.max(c.y,d.y),cliffStone,.2);
    if (j>0 && i>2 && gardenRand() < (detail.lite ? .13 : .29))
      tree(B,b,gardenRand,(a.x+d.x)/2,(a.y+d.y-stoneHeight)/2,(a.z+d.z)/2,.69+gardenRand()*.37,gardenRand()<.16);
  }

  // --- Ground under the town -------------------------------------------------------------------
  const outlines = OSM.buildings.map((poly) => poly.map(([x, y]) => M(x, y)));
  // The footprint next to the church includes an uncovered stair. Remove that
  // narrow strip from the residential volume so the steps are open to the sky.
  const adjacent = OSM.buildingIds.indexOf(121672066);
  const neighbour = outlines[adjacent];
  for (const [i, x, y] of [[0,-10.5,25.5],[1,-10.3,25.6],[15,-12.1,35.4],[16,-12.2,35.3]]) neighbour[i] = M(x,y);
  const centres = outlines.map((ring2) => [ring2.reduce((t, p) => t + p[0], 0) / ring2.length, ring2.reduce((t, p) => t + p[1], 0) / ring2.length] as [number, number]);
  const landSide = (x: number, z: number) => { const r = nearRoad(x, z); return r.side < -OFF + 0.2 || (r.s < 1 && x < road[0].x + 2); };
  // No houses on the western headland: that is left as bare hill over the tunnel.
  const keep = centres.map(([cx, cz]) => {
    if (inside(platform, cx, cz) || inside(ring, cx, cz)) return false;
    const r = nearRoad(cx, cz), behind = (cx - road[0].x) * road[0].tx + (cz - road[0].z) * road[0].tz;
    return behind > 1.5 && r.side <= -OFF && inFrame(cx, cz);
  });
  const inland: [number,number][] = [[-24,5],[27,3],[50,10],[61,33],[95,37],[77,111],[24,112],[-21,116]].map(([x,z])=>M(x,z));
  const onLand = (x: number, z: number) => landSide(x, z) && !inside(platform, x, z) && !inside(ring, x, z)
    && inFrame(x, z) && (inside(inland,x,z) || centres.some(([cx, cz], i) => keep[i] && Math.hypot(cx - x, cz - z) < 7));
  const gardens: CityPieceRange[] = [];
  const cell = 1.5, garden = [rgb('#5d7b45'), rgb('#6f8a4c'), rgb('#476a3b')];
  for (let x = -16; x < 44; x += cell) for (let z = -50; z < 12; z += cell) {
    if (!onLand(x + cell / 2, z + cell / 2)) continue;
    // Open ground between the houses is terraced garden: lemons, vines, the odd cypress.
    const open = outlines.every((o) => !inside(o, x + cell / 2, z + cell / 2)) && centres.every(([cx, cz]) => Math.hypot(cx - x, cz - z) > 2.2);
    const back = nearRoad(x + cell / 2, z + cell / 2);
    const square = back.s > BRIDGE.from && back.s < BRIDGE.to && back.side > -12;
    const treeStart = b.plaster.len;
    if (open && !square && rand() < (detail.lite ? 0.18 : 0.6) && squareGround(x, z) > PIAZZA + 0.6) {
      const tx=x+rand()*cell, tz=z+rand()*cell;
      tree(B,b,rand,tx,squareGround(tx,tz),tz,.8+rand()*.6,rand()<.12);
    }
    const corners: [number, number][] = [[x, z + cell], [x + cell, z + cell], [x + cell, z], [x, z]];
    const p = corners.map(([px, pz]) => [px, squareGround(px,pz), pz] as [number, number, number]);
    const soil = open && !square ? mul(garden[Math.floor(rand() * 3)], 0.9) : mul(paving, 0.92);
    const tileStart = b.ground.len;
    B.tri(b.ground, p[0], p[1], p[2], soil);
    B.tri(b.ground, p[0], p[2], p[3], soil);
    if (b.plaster.len > treeStart) gardens.push({ plaster: [treeStart, b.plaster.len], ground: [tileStart, b.ground.len] });
  }

  // --- Houses on their real outlines -----------------------------------------------------------
  piazza(B, b);
  let houses = 0;
  const houseRanges: HouseRange[] = [];
  outlines.forEach((outline, i) => {
    const [cx, cz] = centres[i];
    if (!keep[i]) return;
    if (OSM.buildingIds[i] === BIRECTO) {
      birecto(B, b, outline);
      houses++;
      return;
    }
    const plasterStart = b.plaster.len, glassStart = b.glass.len;
    const base = squareGround(cx, cz), low = base < ROAD - 0.5;
    const profile = frontage[OSM.buildingIds[i]];
    const levels = profile?.floors ?? (low ? 4 + Math.floor(rand() * 2) : 2 + Math.floor(rand() * 2.4));
    const top = block(B, b, rand, outline, base, levels, toCamera, clotheslines, profile);
    // Big blocks are several houses in truth: give them a second, smaller mass on top.
    let size = 0;
    for (let k = 0; k < outline.length; k++) { const [x0, z0] = outline[k], [x1, z1] = outline[(k + 1) % outline.length]; size += x0 * z1 - x1 * z0; }
    if (!profile && Math.abs(size) / 2 > 36 && rand() < 0.75) {
      const v = outline[Math.floor(rand() * outline.length)], px = cx + (v[0] - cx) * 0.35, pz = cz + (v[1] - cz) * 0.35, k = 0.42 + rand() * 0.18;
      block(B, b, rand, outline.map(([x, z]) => [px + (x - px) * k, pz + (z - pz) * k] as [number, number]), top - 0.3, 1 + Math.floor(rand() * 1.6), toCamera, clotheslines);
    }
    houseRanges.push({ base, plaster: [plasterStart, b.plaster.len], glass: [glassStart, b.glass.len] });
    houses++;
  });

  // Evening washes on the fronts nearest the square, with warm lamps around the cafés and porticoes.
  const wash = (mx: number, my: number, lift: number, hex: string, range = 8, power = 1.5) => { const [x, z] = M(mx, my); lights.push({ x, y: townY(x, z) + lift, z, color: rgb(hex), range, power }); };
  wash(-17, 32, 5.4, '#ffd49e', 7, 1.4);
  wash(-18, 30, 1.5, '#e9b898', 9, 1.6); wash(-2, 34, 1.5, '#cbc8ac', 9, 1.5); wash(22, 26, 1.5, '#ffe2b8', 8, 1.2);
  wash(34, 52, 1.2, '#e9b898', 9, 1.4); wash(10, 60, 1.2, '#ffb060', 8, 1.2); wash(-10, 70, 1.2, '#cbc8ac', 9, 1.3);
  wash(40, 85, 1.2, '#ffe2b8', 9, 1.2); wash(10, 95, 1.2, '#e9b898', 9, 1.3);

  return { lights, lamps, garlands, arches, houses, houseRanges, gardens, clotheslines, unit: UNIT, piazza: PIAZZA };
}
