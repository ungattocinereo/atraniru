// Collegiata di Santa Maria Maddalena: nave, faceted apse, two majolica domes, campanile and the podium, with the
// miniature's proportions (src/scripts/atrani-3d/architecture.ts) mapped onto the OSM outline. As in atrani-01,
// IMG_0408 and IMG_6050: entrance west, apse and main dome east, small dome on the sea side, campanile north-west.
import * as THREE from 'three/webgpu';
import type { Footprint, Heightfield, XZ } from '../data';
import type { Materials } from '../materials';
import { MeshBuilder, InstanceBuilder, FLOOR_HEIGHT } from '../buildings';
import { facadeEdges } from '../../../lib/atrani/footprints.mjs';

const MINI_BASE = 6.25;      // podium top in miniature units
const MINI_XC = -0.035;      // centre of the miniature church along the nave

export const CHURCH = {
  axisDeg: 17,               // nave direction, degrees clockwise from east (miniature: atan(0.31))
  scale: 0.944,              // horizontal scale on top of the outline fit (photo solve)
  podiumTop: 33.5,           // church floor, metres above the sea (photo solve, see docs/concepts/atrani-real.md)
  verticalScale: 0.9,        // vertical / horizontal scale (photo solve)
  sideShift: -4.0,            // shift of the church across the nave (metres, + = towards the sea)
  alongShift: -7.5,           // shift along the nave (metres, + = east)
};

/** Box-projected world-metre UVs (4 m per unit) for an already placed geometry. */
export function worldUV(g: THREE.BufferGeometry) {
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const [u, v] = ay > ax && ay > az ? [x, z] : ax > az ? [z, y] : [x, y];
    uv[i * 2] = u / 4; uv[i * 2 + 1] = v / 4;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function createCollegiata(footprint: Footprint, heightfield: Heightfield, materials: Materials) {
  // The miniature's own church frame: nave west → east-south-east, front (+z) towards the sea, campanile north-west.
  const u: XZ = [Math.cos(CHURCH.axisDeg * Math.PI / 180), Math.sin(CHURCH.axisDeg * Math.PI / 180)];
  const w: XZ = [-u[1], u[0]];
  const along = (footprint.ring as XZ[]).map(([x, z]) => x * u[0] + z * u[1]);
  const S = (Math.max(...along) - Math.min(...along)) / 6.5 * CHURCH.scale;
  const centroid = footprint.centroid as XZ;
  const box = { c: centroid };
  const Sv = S * CHURCH.verticalScale;
  const base = CHURCH.podiumTop;
  const c: XZ = [box.c[0] + u[0] * CHURCH.alongShift + w[0] * CHURCH.sideShift, box.c[1] + u[1] * CHURCH.alongShift + w[1] * CHURCH.sideShift];
  const at = (mx: number, mz: number): XZ => [c[0] + u[0] * (mx - MINI_XC) * S + w[0] * mz * S, c[1] + u[1] * (mx - MINI_XC) * S + w[1] * mz * S];
  const Y = (my: number) => base + (my - MINI_BASE) * Sv;
  const rot = new THREE.Matrix4().makeBasis(new THREE.Vector3(u[0], 0, u[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(w[0], 0, w[1]));
  const mb = new MeshBuilder();
  const ib = new InstanceBuilder();
  const anchors: Record<string, [number, number, number]> = {};
  const salmon = materials.plaster.salmon[0], cream = materials.plaster.cream[1], chalk = materials.plaster.white[2];
  const ochre = materials.plaster.ochre[0];

  const place = (g: THREE.BufferGeometry, material: THREE.Material, mx: number, myWorld: number, mz: number, extra?: THREE.Matrix4, keepUV = false) => {
    const [x, z] = at(mx, mz);
    const m = new THREE.Matrix4().makeTranslation(x, myWorld, z).multiply(rot);
    if (extra) m.multiply(extra);
    const placed = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m);
    if (!keepUV) worldUV(placed);
    mb.geometry(placed, material);
    g.dispose();
  };
  /** Box in miniature units: centre (mx, my, mz), sizes along the nave, up and across. */
  const mbox = (material: THREE.Material, mx: number, my: number, mz: number, sx: number, sy: number, sz: number) =>
    place(new THREE.BoxGeometry(sx * S, sy * Sv, sz * S), material, mx, Y(my), mz);
  const cyl = (material: THREE.Material, mx: number, my: number, mz: number, r: number, h: number, seg = 16) =>
    place(new THREE.CylinderGeometry(r * S, r * S, h * Sv, seg), material, mx, Y(my), mz);
  /** Prism over a plan polygon in miniature (x, z) units, from my0 to my1. */
  const prism = (material: THREE.Material, plan: [number, number][], my0: number, my1: number) => {
    const shape = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    // Shape (x, y) = mini (x, −z); extrude along +z → up. Proper rotation (det > 0) keeps faces outward.
    g.applyMatrix4(new THREE.Matrix4().set(S, 0, 0, -MINI_XC * S, 0, 0, (Y(my1) - Y(my0)), 0, 0, -S, 0, 0, 0, 0, 0, 1));
    g.computeVertexNormals();
    const [x, z] = [c[0], c[1]];
    const placed = (g.index ? g.toNonIndexed() : g).applyMatrix4(new THREE.Matrix4().makeTranslation(x, Y(my0), z).multiply(rot));
    placed.computeVertexNormals();
    mb.geometry(worldUV(placed), material);
  };

  // Podium: the whole outline rises from the rock to the church floor; stone below, plaster above.
  const ring = footprint.ring as XZ[];
  const ground = Math.min(...ring.map(([x, z]) => heightfield.sample(x, z)));
  const stoneTop = base - 7;
  for (const edge of facadeEdges(footprint)) {
    const a = edge.b as XZ, b = edge.a as XZ, L = edge.length;
    const quad = (y0: number, y1: number, material: THREE.Material) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y0, a[1], b[0], y1, b[1], a[0], y1, a[1]], 3));
      g.computeVertexNormals();
      mb.geometry(worldUV(g), material);
    };
    quad(ground - 2, stoneTop, materials.masonry);
    quad(stoneTop, base, cream);
    // A row of windows in the plastered part of sea- and west-facing walls.
    if (!edge.rear && L > 4) {
      const n = Math.floor(L / 3.4);
      for (let i = 0; i < n; i++) for (const y of [stoneTop + 1.6, stoneTop + 4.4]) {
        const s = (i + 0.5) * L / n;
        const p: XZ = [a[0] + (b[0] - a[0]) * s / L + edge.normal[0] * 0.02, a[1] + (b[1] - a[1]) * s / L + edge.normal[1] * 0.02];
        const m = new THREE.Matrix4().makeBasis(new THREE.Vector3((b[0] - a[0]) / L, 0, (b[1] - a[1]) / L), new THREE.Vector3(0, 1, 0), new THREE.Vector3(edge.normal[0], 0, edge.normal[1])).setPosition(p[0], y, p[1]);
        ib.add('podiumWindow', new THREE.BoxGeometry(0.85, 1.4, 0.06), materials.glass, m);
      }
    }
  }
  // Podium terrace.
  const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  const terrace = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, base, 0);
  mb.geometry(worldUV(terrace.toNonIndexed()), materials.paving);

  // Nave with clerestory and the lower aisle on the west side.
  mbox(salmon, -0.73, MINI_BASE + 0.91, -0.12, 4.76, 1.82, 1.95);
  mbox(chalk, -0.73, MINI_BASE + 1.84, -0.12, 4.9, 0.12, 2.13);
  mbox(salmon, -0.76, MINI_BASE + 0.54, 1.0, 4.8, 1.08, 0.58);
  mbox(chalk, -0.76, MINI_BASE + 1.08, 1.02, 4.94, 0.12, 0.69);
  // Gable roof of the nave.
  {
    const half = 1.12 * S, rise = 0.37 * Sv, len = 4.72 * S;
    const tri = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(0, rise)]);
    const g = new THREE.ExtrudeGeometry(tri, { depth: len, bevelEnabled: false });
    g.translate(0, 0, -len / 2);
    // Shape x across the nave, extrude along the nave.
    place(g, materials.terracotta, (-3.17 + 1.55) / 2, Y(MINI_BASE + 1.91), -0.12, new THREE.Matrix4().makeRotationY(Math.PI / 2));
  }
  // Lean-to roof of the aisle.
  {
    const g = new THREE.BoxGeometry(4.86 * S, 0.065 * Sv, 0.8 * S);
    place(g, materials.terracotta, -0.76, Y(MINI_BASE + 1.24), 1.02, new THREE.Matrix4().makeRotationX(-0.33));
  }
  // Clerestory and aisle windows on the west side.
  for (let i = 0; i < 4; i++) {
    const mx = -2.63 + i * 1.08;
    mbox(materials.glass, mx, MINI_BASE + 1.42, 0.86, 0.36, 0.3, 0.04);
    mbox(materials.glass, mx, MINI_BASE + 0.8, 1.3, 0.3, 0.3, 0.04);
  }
  // West entrance front at the north end with its crest.
  mbox(cream, -3.2, MINI_BASE + 1.12, -0.12, 0.13, 2.24, 2.06);
  mbox(chalk, -3.25, MINI_BASE + 2.3, -0.12, 0.13, 0.25, 1.2);
  const front = at(-3.25, -0.12), ridgeN = at(-3.17, -0.12);
  anchors['collegiata.front.top'] = [front[0], Y(MINI_BASE + 2.425), front[1]];
  anchors['collegiata.roof.n'] = [ridgeN[0], Y(MINI_BASE + 1.91) + 0.37 * Sv, ridgeN[1]];

  // Faceted salmon apse towards the sea, cream cornice, hipped roof.
  const apse: [number, number][] = [[1.18, -1.13], [1.93, -1.13], [2.52, -0.98], [2.94, -0.57], [3.09, 0], [2.94, 0.57], [2.52, 0.98], [1.93, 1.13], [1.18, 1.13]];
  prism(salmon, apse, MINI_BASE, MINI_BASE + 2.06);
  prism(chalk, apse.map(([x, z]) => [x * 1.02, z * 1.03] as [number, number]), MINI_BASE + 2.04, MINI_BASE + 2.15);
  {
    const roofPts: number[] = [];
    const rp = apse.map(([x, z]) => at(x * 1.04, z * 1.06));
    const apex = at(1.65, -0.1);
    for (let i = 0; i < rp.length - 1; i++) roofPts.push(rp[i][0], Y(MINI_BASE + 2.15), rp[i][1], apex[0], Y(MINI_BASE + 2.58), apex[1], rp[i + 1][0], Y(MINI_BASE + 2.15), rp[i + 1][1]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(roofPts, 3));
    g.computeVertexNormals();
    // Make sure the roof faces up.
    const n = g.getAttribute('normal');
    if (n.getY(0) < 0) { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i += 3) { const x = p.getX(i + 1), y = p.getY(i + 1), z = p.getZ(i + 1); p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, x, y, z); } g.computeVertexNormals(); }
    mb.geometry(worldUV(g), materials.terracotta);
  }
  const apseTip = at(3.09 * 1.02, 0);
  anchors['collegiata.apse.eave'] = [apseTip[0], Y(MINI_BASE + 2.15), apseTip[1]];

  // Domes: lathe profile, majolica, cream lantern and iron tip.
  const dome = (mx: number, mz: number, my: number, radius: number, height: number, lanternHeight: number, key: string) => {
    const pts: THREE.Vector2[] = [];
    for (let j = 0; j <= 18; j++) { const t = j / 18 * 0.94; pts.push(new THREE.Vector2(radius * S * Math.pow(Math.cos(t * Math.PI / 2), 0.72), height * Sv * t)); }
    const lathe = new THREE.LatheGeometry(pts, 32);
    // Majolica UVs: around × up, with diamonds about 0.8 m.
    const uvA = lathe.getAttribute('uv');
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * radius * S * 2 * Math.PI / 4, uvA.getY(i) * height * Sv / 4);
    place(lathe, materials.majolica, mx, Y(my), mz, undefined, true);
    cyl(chalk, mx, my + 0.025, mz, radius + 0.035, 0.06, 32);
    const ly = my + height * 0.94, lr = radius * 0.19;
    cyl(chalk, mx, ly + lanternHeight * 0.45, mz, lr, lanternHeight * 0.9, 8);
    const cap = new THREE.ConeGeometry(lr * 1.3 * S, lanternHeight * 0.5 * Sv, 12);
    place(cap, materials.majolica, mx, Y(ly + lanternHeight * 1.15), mz);
    const tip = at(mx, mz);
    anchors[key] = [tip[0], Y(ly + lanternHeight * 1.4), tip[1]];
  };
  // Main dome on an octagonal salmon drum.
  cyl(salmon, 1.63, MINI_BASE + 2.39, -0.1, 0.65, 0.4, 8);
  cyl(chalk, 1.63, MINI_BASE + 2.6, -0.1, 0.74, 0.07, 32);
  dome(1.63, -0.1, MINI_BASE + 2.61, 0.735, 0.69, 0.36, 'dome.main.top');
  const domeFoot = at(1.63, -0.1);
  anchors['dome.main.base'] = [domeFoot[0], Y(MINI_BASE + 2.61), domeFoot[1]];
  // Front turret with the smaller dome on the sea side of the west front.
  cyl(salmon, 1.66, MINI_BASE + 0.66, 1.12, 0.4, 1.32, 8);
  cyl(chalk, 1.66, MINI_BASE + 1.365, 1.12, 0.49, 0.09, 8);
  cyl(salmon, 1.66, MINI_BASE + 1.75, 1.12, 0.415, 0.72, 8);
  cyl(chalk, 1.66, MINI_BASE + 2.13, 1.12, 0.51, 0.09, 16);
  dome(1.66, 1.12, MINI_BASE + 2.19, 0.48, 0.43, 0.25, 'dome.small.top');
  for (let j = 0; j < 8; j++) {
    const a = j * Math.PI / 4;
    mbox(materials.glass, 1.66 + Math.sin(a) * 0.41, MINI_BASE + 1.75, 1.12 + Math.cos(a) * 0.41, 0.12, 0.45, 0.12);
  }

  // Campanile: ochre shaft from the podium, square bell stage, octagonal arched stage, oculus stage, cornices.
  const tx = -1.88, tz = -0.92, lowerY = MINI_BASE + 1.65;
  const shaftBottom = (ground - base) / Sv + MINI_BASE;
  mbox(ochre, tx, (shaftBottom + lowerY) / 2, tz, 1.02, lowerY - shaftBottom, 1.02);
  const towerFoot = at(tx, tz);
  anchors['campanile.base'] = [towerFoot[0], Y(MINI_BASE), towerFoot[1]];
  mbox(ochre, tx, lowerY + 0.715, tz, 1.02, 1.43, 1.02);
  for (let side = 0; side < 4; side++) {
    const a = side * Math.PI / 2;
    mbox(materials.timber, tx + Math.cos(a) * 0.52, lowerY + 0.75, tz + Math.sin(a) * 0.52, side % 2 ? 0.42 : 0.04, 0.95, side % 2 ? 0.04 : 0.42);
  }
  mbox(chalk, tx, lowerY + 1.48, tz, 1.18, 0.12, 1.18);
  const cornice = at(tx, tz);
  anchors['campanile.cornice'] = [cornice[0], Y(lowerY + 1.54), cornice[1]];
  const midY = lowerY + 1.67;
  cyl(ochre, tx, midY + 0.53, tz, 0.535, 1.06, 8);
  for (let side = 0; side < 8; side++) {
    const a = side * Math.PI / 4 + Math.PI / 8;
    mbox(materials.timber, tx + Math.cos(a) * 0.5, midY + 0.55, tz + Math.sin(a) * 0.5, 0.1, 0.7, 0.1);
  }
  cyl(chalk, tx, midY + 1.1, tz, 0.6, 0.1, 8);
  const topY = midY + 1.26;
  cyl(ochre, tx, topY + 0.31, tz, 0.5, 0.62, 8);
  cyl(chalk, tx, topY + 0.66, tz, 0.58, 0.09, 8);
  cyl(materials.brickTrim, tx, topY + 0.86, tz, 0.5, 0.25, 8);
  const towerTop = at(tx, tz);
  anchors['campanile.top'] = [towerTop[0], Y(topY + 0.98), towerTop[1]];

  const group = new THREE.Group();
  group.name = 'collegiata';
  mb.build(group, 'collegiata');
  ib.build(group, 'collegiata');
  return { group, anchors, floorY: base, eaveY: Y(MINI_BASE + 1.91), floorHeight: FLOOR_HEIGHT };
}
