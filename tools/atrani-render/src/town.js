// The hero composition: Atrani as a clean advertising object. Plan positions come from OpenStreetMap
// (src/data/atrani/footprints.json); levels are set explicitly from the photographs — there is no terrain surface.
import * as THREE from 'three/webgpu';
import footprints from '../../../src/data/atrani/footprints.json';
import { Builder, hash, hex, axisFrame, smoothLine, clipRing, signedArea, pointInRing, rectRing, ringBounds } from './kit.js';
import { house, wall, TINTS } from './house.js';
import { buildCollegiata } from './collegiata.js';
import { buildShore } from './shore.js';

/** Explicit levels, metres above the sea. */
export const LEVEL = { beach: 2.6, deck: 11.5, crown: 10.25, churchFloor: 30.5 };
export const FRONT = 4.6;          // arcade face, metres seaward of the road axis
const VAULT = 5.6;                 // depth of the vaults behind the arches

// Road axis: the SS163 as surveyed — the west arm that comes down along the houses, the viaduct over the beach, and
// the curve around the church bastion. Its right-hand side (travelling west → east) is the sea side everywhere.
const WEST = [[-19.5, 97.5], [-16.4, 84], [-13, 67], [-9.2, 55], [-5.8, 48.5], [0.8, 40.2], [6.5, 35]];
const EAST = [[110.5, 34.6], [117.5, 36.6], [124.5, 36.2], [131, 33.2], [136.8, 27.6], [140.2, 19], [141.4, 9]];
export const AXIS = smoothLine([...WEST, ...footprints.viaduct.filter((_, i) => i % 3 === 0), footprints.viaduct.at(-1), ...EAST], 1.5);
/** The picture ends here: south of this line the road runs into its tunnel. */
export const SOUTH_CUT = 97.5, WEST_CUT = -44, NORTH_CUT = -62;

/**
 * Arches. `w` ones carry the west arm above the quay (placed by z); 0–8 are the row over the beach (placed by x);
 * 9–10 stand on the promontory. Only the numbered ones are landmarks of the photo solver.
 */
const ARCHES = [
  { z: 88.5, r: 3.0, west: true }, { z: 79.3, r: 3.0, west: true }, { z: 70, r: 3.0, west: true }, { z: 60.6, r: 3.0, west: true }, { z: 51.4, r: 2.9, west: true },
  { n: 0, x: 15.5, r: 3.25 }, { n: 1, x: 23.7, r: 3.15, passage: true }, { n: 2, x: 31.8, r: 3.1 }, { n: 3, x: 39.8, r: 3.05 }, { n: 4, x: 47.7, r: 3.0 },
  { n: 5, x: 55.5, r: 3.0 }, { n: 6, x: 63.2, r: 2.95 }, { n: 7, x: 70.8, r: 2.95 }, { n: 8, x: 78.6, r: 3.2 },
  { n: 9, x: 103.6, r: 3.9, rocky: true }, { n: 10, x: 113.6, r: 3.2, rocky: true },
];

/**
 * The houses. Keys are OSM way ids; `units` cut one outline into separate houses along x (`to`) or z (`toZ`).
 * base = first floor with windows, top = roof terrace, foot = how far the walls run down. Ground levels follow the
 * valley: low along Via dei Dogi behind the piazza, climbing on both flanks.
 */
const HOUSES = {
  // Front row, between the viaduct and Piazza Umberto I.
  1062078332: { units: [
    { to: 9, base: 11.8, top: 20.4, tint: 'cream', shutters: 'green', balconies: 0.45 },
    { base: 11.8, top: 22.8, tint: 'white', shutters: 'brown', loggia: true, cornice: true },
  ] },
  1443108083: { units: [
    { to: 33, base: 11.8, top: 18.6, tint: 'white', shutters: 'blue', awning: '#e9e3d2', roofItems: ['pergola', 'pots', 'line'] },
    { to: 44, base: 11.8, top: 22.2, tint: 'yellow', shutters: 'green', balconyRows: [1], cornice: true, strings: true, trim: 'white' },
    { to: 57, base: 11.8, top: 18.0, tint: 'chalk', shutters: 'darkgreen', arched: true, roofItems: ['vault', 'pots', 'tank'] },
    { base: 11.8, top: 20.6, tint: 'rose', shutters: 'green', balconies: 0.5, attic: { frac: [0.3, 1, 0, 0.6], h: 3 } },
  ] },
  121670828: { base: 12.4, top: 24.6, tint: 'straw', shutters: 'green', balconies: 0.55, cornice: true, strings: true },
  1062666858: { units: [
    { to: 83, base: 16, top: 27, tint: 'white', shutters: 'green', balconies: 0.4, attic: { frac: [0, 0.7, 0, 0.55], h: 3.1 } },
    { base: 16, top: 29.6, tint: 'cream', shutters: 'brown', loggia: true, cornice: true },
  ] },
  1062628914: { base: 19, top: 31.2, tint: 'white', shutters: 'green', balconies: 0.35, attic: { frac: [0, 1, 0, 0.5], h: 3 } },
  // The valley behind the piazza: low ground along Via dei Dogi.
  1062078325: { units: [
    { to: 6, base: 12.5, top: 25.2, tint: 'white', shutters: 'darkgreen', attic: { frac: [0, 0.6, 0, 0.6], h: 3.2 } },
    { base: 12.5, top: 27, tint: 'pink', shutters: 'green', balconies: 0.5, cornice: true },
  ] },
  121672066: { base: 12.5, top: 26.4, tint: 'yellow', shutters: 'green', balconyRows: [2], cornice: true, strings: true, trim: 'white', attic: { frac: [0.15, 0.85, 0, 0.5], h: 3.2 } },
  904159108: { base: 13, top: 26, tint: 'cream', shutters: 'blue', balconies: 0.5 },
  1062693781: { units: [
    { to: -2, base: 14, top: 27, tint: 'lime', shutters: 'brown' },
    { base: 14, top: 29.6, tint: 'white', shutters: 'green', loggia: true, attic: { frac: [0.2, 1, 0, 0.5], h: 3 } },
  ] },
  1366632348: { base: 13, top: 20, tint: 'grey', shutters: 'grey', gaps: 0.55, noDoors: true, roof: 'screed', roofItems: ['pots'] },
  121671232: { base: 15.5, top: 29.4, tint: 'white', shutters: 'green', balconies: 0.4, attic: { frac: [0, 0.7, 0, 0.6], h: 3.1 } },
  904159112: { base: 19, top: 33, tint: 'cream', shutters: 'brown', balconies: 0.3, roofItems: ['vault', 'pots', 'antenna'] },
  1062711691: { base: 20, top: 34.6, tint: 'ochre', shutters: 'green', loggia: true, cornice: true },
  1062711692: { base: 21.5, top: 33.2, tint: 'white', shutters: 'blue', balconies: 0.4, roofItems: ['vault', 'pots'] },
  1062711690: { base: 23, top: 38, tint: 'white', shutters: 'green', balconies: 0.3, attic: { frac: [0.1, 0.8, 0, 0.6], h: 3 } },
  // East flank: the ground climbs towards Via Monastero.
  1062711693: { palazzo: true, base: 25.3, top: 35.2, floors: 3, tint: 'salmon', shutters: 'green', bays: 7, balconyRows: [1], cornice: true, strings: true, trim: 'white', gaps: 0, noDoors: true, balconies: 0, attic: { frac: [0.08, 0.92, 0, 0.62], h: 3.3, cornice: true }, roofItems: ['pots'] },
  904563317: { base: 30, top: 43, tint: 'chalk', shutters: 'brown', balconies: 0.3, attic: { frac: [0.2, 0.8, 0, 0.55], h: 3 } },
  1062666860: { wing: true, base: 25.3, top: 35.2, cornice: true, strings: true, trim: 'white', tint: 'salmon', shutters: 'green', balconies: 0.3, attic: { frac: [0, 0.75, 0, 0.6], h: 3.1 } },
  121672064: { units: [
    { toZ: -30, foot: 15, base: 28, top: 41.2, tint: 'white', shutters: 'green', balconies: 0.4, attic: { frac: [0.1, 0.9, 0, 0.55], h: 3.2 } },
    { foot: 15, base: 27, top: 39.4, tint: 'cream', shutters: 'darkgreen', cornice: true, loggia: true },
  ] },
  // West flank: the houses along the west arm of the road and the rows above them.
  1062062549: { units: [
    { toZ: 32, base: 12.5, top: 23.4, tint: 'white', shutters: 'green', balconies: 0.4, attic: { frac: [0, 0.7, 0, 0.6], h: 3 } },
    { toZ: 48, base: 12.5, top: 21, tint: 'pink', shutters: 'darkgreen', balconyRows: [1], cornice: true },
    { base: 12.5, top: 24.6, tint: 'cream', shutters: 'brown', balconies: 0.45, loggia: true },
  ] },
  1062078324: { base: 15.5, top: 27, tint: 'white', shutters: 'blue', balconies: 0.4, roofItems: ['vault', 'pots', 'line'] },
  1062063358: { foot: 14, base: 20, top: 31, tint: 'straw', shutters: 'green', balconies: 0.4 },
  1062063357: { foot: 14, base: 22, top: 32.6, tint: 'white', shutters: 'brown', attic: { frac: [0, 0.8, 0, 0.6], h: 3 } },
  1062699191: { base: 15, top: 26.4, tint: 'rose', shutters: 'green', balconies: 0.5, cornice: true },
  1062699192: { base: 13.5, top: 24.4, tint: 'white', shutters: 'blue', balconies: 0.4, roofItems: ['pergola', 'pots', 'line'] },
  1062699194: { foot: 14, base: 19, top: 30, tint: 'yellow', shutters: 'green', balconies: 0.4, cornice: true },
};

/** No invented houses: every outline is surveyed. */
const INFILL = [];

/**
 * Terraces under and between the houses — streets, steps and small squares — standing in for the valley floor and
 * its two flanks. Each is a prism from below the sea to `top`.
 */
const TERRACES = [
  { top: 11.5, ring: 'road' },
  // Valley.
  { top: 13, ring: [[-6, -21], [56, -24], [56, NORTH_CUT], [-6, NORTH_CUT]] },
  { top: 19, ring: [[-6, -41], [56, -44], [56, NORTH_CUT], [-6, NORTH_CUT]] },
  // East flank.
  { top: 16, ring: [[66, 8], [103, 3], [103, NORTH_CUT], [62, NORTH_CUT]] },
  { top: 24, ring: [[52, -11], [100, -14], [100, NORTH_CUT], [56, NORTH_CUT]] },
  { top: 29.5, ring: [[52, -36], [96, -33], [96, NORTH_CUT], [56, NORTH_CUT]] },
  // West flank.
  { top: 15, ring: [[-33, 26], [-8, 24], [-3, -8], [-10, -40], [WEST_CUT, -40], [WEST_CUT, 26]] },
  { top: 17, ring: [[WEST_CUT, SOUTH_CUT], [-31, SOUTH_CUT], [-27, 62], [-28, 30], [-22, -6], [-24, -40], [WEST_CUT, -40]] },
];

function ringOf(id) {
  const f = footprints.footprints.find(f => f.id === Number(id));
  if (!f) throw new Error(`town: footprint ${id} is missing from footprints.json`);
  return f.ring;
}

/** Arc length of the axis point nearest to a coordinate (x or z), searched between two arc lengths. */
function sAt(frame, coord, value, from, to) {
  let best = from, d = Infinity;
  for (let s = from; s <= to; s += 0.1) { const dd = Math.abs(frame.point(s)[coord] - value); if (dd < d) { d = dd; best = s; } }
  return best;
}

function archPath(path, cx, bottom, spring, r, reverse = false) {
  const pts = [new THREE.Vector2(cx - r, bottom), new THREE.Vector2(cx - r, spring)];
  for (let i = 1; i < 28; i++) { const a = Math.PI - (i / 28) * Math.PI; pts.push(new THREE.Vector2(cx + Math.cos(a) * r, spring + Math.sin(a) * r)); }
  pts.push(new THREE.Vector2(cx + r, spring), new THREE.Vector2(cx + r, bottom));
  const list = reverse ? pts.reverse() : pts;
  path.moveTo(list[0].x, list[0].y); list.slice(1).forEach(p => path.lineTo(p.x, p.y)); path.closePath();
  return path;
}

function archBand(cx, bottom, spring, r, width) {
  const shape = new THREE.Shape(), R = r + width;
  shape.moveTo(cx - R, bottom); shape.lineTo(cx - R, spring);
  for (let i = 1; i < 28; i++) { const a = Math.PI - (i / 28) * Math.PI; shape.lineTo(cx + Math.cos(a) * R, spring + Math.sin(a) * R); }
  shape.lineTo(cx + R, spring); shape.lineTo(cx + R, bottom); shape.lineTo(cx + r, bottom); shape.lineTo(cx + r, spring);
  for (let i = 1; i < 28; i++) { const a = (i / 28) * Math.PI; shape.lineTo(cx + Math.cos(a) * r, spring + Math.sin(a) * r); }
  shape.lineTo(cx - r, spring); shape.lineTo(cx - r, bottom); shape.closePath();
  return shape;
}

function splitGroups(g) {
  const src = g.index ? g.toNonIndexed() : g;
  return src.groups.map(group => {
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) {
      const a = src.getAttribute(name);
      out.setAttribute(name, new THREE.BufferAttribute(a.array.slice(group.start * a.itemSize, (group.start + group.count) * a.itemSize), a.itemSize));
    }
    return out;
  });
}

function buildViaduct(B, frame, anchors, night) {
  const L = frame.length, deck = LEVEL.deck;
  const STONE = hex('#a89c88'), VAULTC = hex('#ece7dc'), BRICK = hex('#c4ada0');
  // The corner where the west arm turns onto the viaduct, and the end of the surveyed bridge.
  const sCorner = sAt(frame, 0, 8, 0, L), sBridge = sAt(frame, 0, 104, sCorner, L);
  const arches = ARCHES.map((a, index) => {
    const s = a.west ? sAt(frame, 1, a.z, 0, sCorner) : a.n >= 9 ? sAt(frame, 0, a.x, sBridge - 12, L - 30) : sAt(frame, 0, a.x, sCorner, sBridge);
    const ground = a.rocky ? 1.2 : LEVEL.beach;
    const crown = a.rocky ? deck - 1.5 : LEVEL.crown;
    return { ...a, index, s, ground, crown, spring: crown - a.r };
  });
  const edges = [0, ...arches.slice(0, -1).map((a, i) => (a.s + arches[i + 1].s) / 2), L];
  arches.forEach((arch, i) => {
    const x0 = edges[i], x1 = edges[i + 1], bottom = -2.5;
    const shape = new THREE.Shape();
    shape.moveTo(x0, bottom);
    for (let x = x0 + 1; x < x1; x += 1) shape.lineTo(x, bottom);
    shape.lineTo(x1, bottom); shape.lineTo(x1, deck);
    for (let x = x1 - 1; x > x0; x -= 1) shape.lineTo(x, deck);
    shape.lineTo(x0, deck); shape.closePath();
    shape.holes.push(archPath(new THREE.Path(), arch.s, arch.ground - 0.3, arch.spring, arch.r, true));
    const depth = arch.rocky ? 7 : VAULT;
    const ext = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1, steps: 1 });
    ext.translate(0, 0, FRONT - depth);
    const [caps, sides] = splitGroups(ext);
    B.geo('stone', frame.bend(caps), null, STONE);
    B.geo(arch.rocky ? 'stone' : 'vault', frame.bend(sides), null, arch.rocky ? STONE.map(v => v * 0.9) : VAULTC);
    // The cut ends of the wall are masonry, not the plaster of the vaults.
    if (i === 0) { const [x, , z] = frame.world(0.02, 0, FRONT - depth / 2), t = frame.tangent(0); B.box('stone', x - t[0] * 0.06, (deck + bottom) / 2, z - t[1] * 0.06, 0.1, deck - bottom, depth + 0.1, -Math.atan2(t[1], t[0]) * 180 / Math.PI, STONE); }
    // Brick voussoirs standing proud of the rubble face.
    const band = new THREE.ExtrudeGeometry(archBand(arch.s, arch.ground - 0.3, arch.spring, arch.r, 0.45), { depth: 0.09, bevelEnabled: false, curveSegments: 1 });
    band.translate(0, 0, FRONT);
    B.geo('brick', frame.bend(band), null, BRICK);
    if (!arch.rocky) {
      // White back wall of the vault with a door or a shuttered opening, and the paved floor.
      const a = frame.world(arch.s - arch.r, 0, FRONT - VAULT + 0.02), b = frame.world(arch.s + arch.r, 0, FRONT - VAULT + 0.02);
      const t = [(b[0] - a[0]) / (arch.r * 2), (b[2] - a[2]) / (arch.r * 2)], n = [-t[1], t[0]];
      const kind = hash(i, 3) < 0.55 ? 'door' : 'arch';
      const openings = arch.passage ? [{ s0: arch.r - 1.9, s1: arch.r + 1.9, y0: arch.ground, y1: arch.ground + 5.4, kind: 'blind', recess: 6 }]
        : [{ s0: arch.r - 0.65, s1: arch.r + 0.65, y0: arch.ground + (kind === 'door' ? 0 : 0.0), y1: arch.ground + (kind === 'door' ? 2.4 : 2.9), kind, doorTint: hex(['#3f6a52', '#5b7286', '#6b4a34'][i % 3]) },
          ...(hash(i, 4) < 0.6 ? [{ s0: arch.r + 1.3, s1: arch.r + 2.2, y0: arch.ground + 1.2, y1: arch.ground + 2.3, kind: 'win' }] : [])];
      wall(B, { a: [a[0], a[2]], t, n, L: arch.r * 2, y0: arch.ground - 0.3, y1: arch.crown + 0.05, mat: 'vault', tint: VAULTC, openings, shutter: hex('#3f6a52'), lit: night ? 1 : 0, seed: 900 + i });
      const f0 = frame.world(arch.s - arch.r, arch.ground, FRONT - VAULT), f1 = frame.world(arch.s + arch.r, arch.ground, FRONT - VAULT), f2 = frame.world(arch.s + arch.r, arch.ground, FRONT + 0.3), f3 = frame.world(arch.s - arch.r, arch.ground, FRONT + 0.3);
      B.quad('paving', f3, f2, f1, f0, hex('#cfc8b9'));
    }
    if (arch.n !== undefined) anchors[`viaduct.arch.${arch.n}.crown`] = frame.world(arch.s, arch.crown, FRONT);
    arch.center = frame.world(arch.s, arch.spring, FRONT - 1.2);
    arch.normal = frame.south(arch.s);
  });

  // Deck: road, stone kerb with a string course, iron fence on the sea side, a low wall on the land side.
  const strip = (mat, z0, z1, y0, y1, tint, s0 = 0, s1 = L) => {
    const g = new THREE.BoxGeometry(s1 - s0, y1 - y0, z1 - z0, Math.ceil((s1 - s0) / 1.5), 1, 1).translate((s0 + s1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    B.geo(mat, frame.bend(g.toNonIndexed()), null, tint);
  };
  strip('asphalt', -4.2, FRONT - 0.55, deck - 0.5, deck, hex('#8f9092'));
  strip('paving', FRONT - 1.9, FRONT - 0.55, deck, deck + 0.14, hex('#d5cfc2'));
  strip('stone', FRONT - 0.55, FRONT + 0.22, deck - 0.35, deck + 0.42, hex('#d9d2c2'));
  strip('stone', FRONT - 0.1, FRONT + 0.3, deck - 0.6, deck - 0.35, hex('#cbc3b0'));
  const fenceZ = FRONT - 0.18, fenceY = deck + 0.42;
  for (let s = 0; s < L; s += 1.5) {
    const len = Math.min(1.5, L - s);
    for (const [y, r] of [[fenceY + 0.95, 0.028], [fenceY + 0.1, 0.018]]) {
      const g = new THREE.BoxGeometry(len + 0.02, r * 2, r * 2).translate(s + len / 2, y, fenceZ);
      B.geo('iron', frame.bend(g.toNonIndexed()), null, hex('#2f3130'));
    }
  }
  for (let s = 0.1; s < L; s += 0.14) { const [x, , z] = frame.world(s, 0, fenceZ); B.box('iron', x, fenceY + 0.5, z, 0.018, 0.9, 0.018, 0, hex('#2f3130')); }
  for (let s = 0; s <= L; s += 3) { const [x, , z] = frame.world(s, 0, fenceZ); B.box('iron', x, fenceY + 0.55, z, 0.06, 1.1, 0.06, 0, hex('#2f3130')); }

  // Three-armed lanterns along the sea side.
  const lamps = [];
  for (let s = 9; s < L - 4; s += 16.5) {
    const [x, , z] = frame.world(s, 0, FRONT - 1.2), t = frame.tangent(s), yaw = -Math.atan2(t[1], t[0]) * 180 / Math.PI;
    const IR = hex('#27302c');
    B.box('iron', x, deck + 0.3, z, 0.34, 0.32, 0.34, yaw, IR);
    B.cyl('iron', x, deck + 2.2, z, 0.05, 0.1, 3.6, 10, IR);
    B.cyl('iron', x, deck + 0.75, z, 0.11, 0.15, 0.5, 10, IR);
    B.box('iron', x, deck + 3.55, z, 1.3, 0.06, 0.06, yaw, IR);
    for (const dx of [-0.65, 0, 0.65]) {
      const lx = x + t[0] * dx, lz = z + t[1] * dx, ly = deck + (dx === 0 ? 4.35 : 3.95);
      B.cyl('iron', lx, ly - 0.32, lz, 0.03, 0.03, 0.3, 6, IR);
      B.cyl('lamp', lx, ly, lz, 0.17, 0.11, 0.36, 6, hex('#fff6e2'));
      B.cyl('iron', lx, ly + 0.25, lz, 0.02, 0.2, 0.14, 6, IR);
      if (dx === 0) lamps.push([lx, ly, lz]);
    }
  }
  const numbered = n => arches.find(a => a.n === n);
  anchors['viaduct.deck.w'] = frame.world(numbered(0).s - 6, deck, FRONT);
  anchors['viaduct.deck.e'] = frame.world(numbered(10).s + 0.5, deck, FRONT);
  return { arches, lamps, numbered, sCorner };
}

function buildTerraces(B, frame) {
  const STONE = hex('#cfc7b6');
  for (const [i, t] of TERRACES.entries()) {
    let ring = t.ring;
    if (ring === 'road') {
      // Everything landward of the vaults, up to road level.
      ring = [];
      for (let s = 0; s <= frame.length; s += 3) { const p = frame.world(s, 0, FRONT - VAULT - 0.05); if (p[0] < 106) ring.push([p[0], p[2]]); }
      ring.push([104, 6], [100, NORTH_CUT], [WEST_CUT, NORTH_CUT], [WEST_CUT, SOUTH_CUT]);
    }
    // The road slab stands on rubble masonry; the terraces above it are plastered retaining walls.
    B.walls(i ? 'plaster2' : 'stone', ring, -2, t.top, i ? hex('#d8d0be') : STONE);
    B.cap('paving', ring, t.top, hex('#cfc8ba'));
  }
}

function buildHouses(B, anchors, night) {
  const specs = [];
  for (const [id, def] of Object.entries(HOUSES)) {
    const ring = ringOf(id);
    const units = def.units ?? [def];
    const axis = units.some(u => u.toZ !== undefined) ? 1 : 0;
    let from = -Infinity;
    units.forEach((u, k) => {
      const hi = u.to ?? u.toZ ?? Infinity, lo = from;
      let r = clipRing(ring, p => p[axis] - lo);
      r = clipRing(r, p => hi - p[axis]);
      r = clipRing(r, p => p[0] - WEST_CUT); r = clipRing(r, p => SOUTH_CUT - 0.3 - p[1]); r = clipRing(r, p => p[1] - NORTH_CUT);
      from = hi;
      if (r.length < 3 || Math.abs(signedArea(r)) < 8) return;
      specs.push({ ...u, id: Number(id), unit: k, ring: r, foot: u.foot ?? 10.5, seed: Number(id) % 9973 + k * 37, lit: night ? 0.5 : 0 });
    });
  }
  INFILL.forEach((u, k) => specs.push({ ...u, id: 9000 + k, unit: 0, ring: rectRing(...u.rect), foot: u.foot ?? 10.5, seed: 5000 + k * 41, lit: night ? 0.5 : 0 }));
  for (const spec of specs) house(B, spec, specs);
  // Landmarks for the photo solver: eaves of every unit and of the palazzo's main front.
  for (const spec of specs) {
    const b = ringBounds(spec.ring);
    const west = spec.ring.reduce((m, p) => (p[0] < m[0] ? p : m)), east = spec.ring.reduce((m, p) => (p[0] > m[0] ? p : m));
    const key = spec.palazzo ? 'palazzo' : `b${spec.id}${spec.unit ? '.' + spec.unit : ''}`;
    anchors[`${key}.eave.w`] = [west[0], spec.top, west[1]]; anchors[`${key}.eave.e`] = [east[0], spec.top, east[1]];
    anchors[`${key}.base.w`] = [west[0], spec.base, west[1]]; anchors[`${key}.base.e`] = [east[0], spec.base, east[1]];
    void b;
    // The palazzo's long front continues east over the neighbouring outline.
    if (spec.wing) { const se = spec.ring.reduce((m, p) => (p[0] + p[1] > m[0] + m[1] ? p : m)); anchors['palazzo.eave.e'] = [se[0], spec.top, se[1]]; }
  }
  return specs;
}

export function buildTown({ night = false } = {}) {
  const B = new Builder();
  const anchors = {};
  const frame = axisFrame(AXIS);
  const viaduct = buildViaduct(B, frame, anchors, night);
  buildTerraces(B, frame);
  const houses = buildHouses(B, anchors, night);
  const church = buildCollegiata(B, ringOf(121670306), anchors, { night });
  const shore = buildShore(B, frame, viaduct);
  return { B, anchors, frame, viaduct, houses, church, shore };
}

export { pointInRing, rectRing };
