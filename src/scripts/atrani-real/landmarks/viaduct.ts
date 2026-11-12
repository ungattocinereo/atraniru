// The SS163 viaduct over the beach: the miniature's bays (src/scripts/atrani-3d/architecture.ts) moved onto the real
// OSM road axis. Rubble masonry face, brick arch reveals, white vaults, curb, iron fence and the east return arch.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Heightfield, XZ } from '../data';
import type { Materials } from '../materials';
import { axisFrame } from './axis';
import { InstanceBuilder } from '../buildings';

/** Bays of the miniature (scene units along a 21.6-unit arcade starting at x = −10.55). */
const MINI_BAYS = [
  { x: -9.55, r: 0.72 }, { x: -7.65, r: 0.91 }, { x: -5.62, r: 0.88 }, { x: -3.64, r: 0.84 }, { x: -1.76, r: 0.79 },
  { x: 0.04, r: 0.76 }, { x: 1.76, r: 0.72 }, { x: 3.45, r: 0.72 }, { x: 5.35, r: 0.96 }, { x: 9.05, r: 1.03 },
];
const MINI_START = -10.55, MINI_LENGTH = 21.6;
export const FRONT = 4.5;          // arcade face, metres south of the road axis
const VAULT_DEPTH = 3.5;
const TRIM = 0.5;
const UV = 4;

export interface Arch { index: number; center: [number, number, number]; radius: number; normal: [number, number] }

function archOutline(path: THREE.Path | THREE.Shape, cx: number, bottom: number, spring: number, r: number, reverse = false) {
  const pts: THREE.Vector2[] = [new THREE.Vector2(cx - r, bottom), new THREE.Vector2(cx - r, spring)];
  for (let i = 1; i < 24; i++) { const a = Math.PI - (i / 24) * Math.PI; pts.push(new THREE.Vector2(cx + Math.cos(a) * r, spring + Math.sin(a) * r)); }
  pts.push(new THREE.Vector2(cx + r, spring), new THREE.Vector2(cx + r, bottom));
  const list = reverse ? pts.reverse() : pts;
  path.moveTo(list[0].x, list[0].y);
  list.slice(1).forEach(p => path.lineTo(p.x, p.y));
  path.closePath();
  return path;
}

/** Horseshoe band around an arch: one closed outline, open at the bottom (holes may not touch the outline). */
function archBand(cx: number, bottom: number, spring: number, r: number, width: number) {
  const shape = new THREE.Shape();
  const R = r + width;
  shape.moveTo(cx - R, bottom); shape.lineTo(cx - R, spring);
  for (let i = 1; i < 24; i++) { const a = Math.PI - (i / 24) * Math.PI; shape.lineTo(cx + Math.cos(a) * R, spring + Math.sin(a) * R); }
  shape.lineTo(cx + R, spring); shape.lineTo(cx + R, bottom); shape.lineTo(cx + r, bottom); shape.lineTo(cx + r, spring);
  for (let i = 1; i < 24; i++) { const a = (i / 24) * Math.PI; shape.lineTo(cx + Math.cos(a) * r, spring + Math.sin(a) * r); }
  shape.lineTo(cx - r, spring); shape.lineTo(cx - r, bottom); shape.closePath();
  return shape;
}

const nonIndexed = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);

function planarUV(g: THREE.BufferGeometry) {
  // Faces facing ±Z get (x, y) UVs; side faces get (along, depth) — all in world metres / UV.
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nz = Math.abs(nor.getZ(i)), ny = Math.abs(nor.getY(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (nz > 0.7) { uv[i * 2] = x / UV; uv[i * 2 + 1] = y / UV; }
    else if (ny > 0.7) { uv[i * 2] = x / UV; uv[i * 2 + 1] = z / UV; }
    else { uv[i * 2] = (x + y) / UV; uv[i * 2 + 1] = z / UV; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function splitGroups(g: THREE.BufferGeometry): THREE.BufferGeometry[] {
  const src = g.index ? g.toNonIndexed() : g;
  return src.groups.map(group => {
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const a = src.getAttribute(name);
      if (!a) continue;
      out.setAttribute(name, new THREE.BufferAttribute((a.array as Float32Array).slice(group.start * a.itemSize, (group.start + group.count) * a.itemSize), a.itemSize));
    }
    return out;
  });
}

function withArchIndex(g: THREE.BufferGeometry, index: number) {
  g.setAttribute('archIndex', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(index), 1));
  return g;
}

export function createViaduct(axis: XZ[], heightfield: Heightfield, materials: Materials) {
  const frame = axisFrame(axis);
  const L = frame.length;
  const deck = heightfield.meta.deck ?? heightfield.sample(...frame.point(L / 2));
  const scale = L / MINI_LENGTH;
  const groundAt = (s: number) => heightfield.sample(...(frame.world(s, 0, FRONT + 1.5).filter((_, i) => i !== 1) as XZ));
  const masonry: THREE.BufferGeometry[] = [], vault: THREE.BufferGeometry[] = [], trim: THREE.BufferGeometry[] = [], vaultFloor: THREE.BufferGeometry[] = [];
  const anchors: Record<string, [number, number, number]> = {};
  const arches: Arch[] = [];

  const bays = MINI_BAYS.map((b, index) => {
    const s = (b.x - MINI_START) * scale;
    const ground = Math.min(groundAt(s - 2), groundAt(s), groundAt(s + 2));
    let r = b.r * scale * 0.8;
    const crownMax = deck - 1.1;
    r = Math.min(r, (crownMax - ground - 1.6));
    const spring = crownMax - r;
    return { index, s, r, spring, ground };
  });

  // One wall piece per bay (pier centre to pier centre) keeps triangles short so bending stays smooth.
  const edges = [0, ...bays.slice(0, -1).map((b, i) => (b.s + bays[i + 1].s) / 2), L];
  bays.forEach((bay, i) => {
    const x0 = edges[i], x1 = edges[i + 1];
    const bottom = Math.min(bay.ground, groundAt(x0), groundAt(x1)) - 1.5;
    const top = deck;
    const shape = new THREE.Shape();
    shape.moveTo(x0, bottom);
    for (let x = x0 + 1; x < x1; x += 1) shape.lineTo(x, bottom);
    shape.lineTo(x1, bottom); shape.lineTo(x1, top);
    for (let x = x1 - 1; x > x0; x -= 1) shape.lineTo(x, top);
    shape.lineTo(x0, top); shape.closePath();
    shape.holes.push(archOutline(new THREE.Path(), bay.s, bay.ground, bay.spring, bay.r, true) as THREE.Path);
    const extruded = new THREE.ExtrudeGeometry(shape, { depth: VAULT_DEPTH, bevelEnabled: false, curveSegments: 1, steps: 1 });
    extruded.translate(0, 0, FRONT - VAULT_DEPTH);
    const [caps, sides] = splitGroups(extruded);
    masonry.push(planarUV(caps));
    vault.push(withArchIndex(planarUV(sides), bay.index));
    // Back of the vault and its floor.
    const back = new THREE.ShapeGeometry(archOutline(new THREE.Shape(), bay.s, bay.ground, bay.spring, bay.r), 24);
    back.translate(0, 0, FRONT - VAULT_DEPTH + 0.01);
    vault.push(withArchIndex(planarUV(nonIndexed(back)), bay.index));
    const floor = new THREE.PlaneGeometry(bay.r * 2, VAULT_DEPTH, 4, 1).rotateX(-Math.PI / 2).translate(bay.s, bay.ground + 0.02, FRONT - VAULT_DEPTH / 2);
    vaultFloor.push(planarUV(nonIndexed(floor)));
    // Brick reveal around the opening, standing slightly proud of the rubble face.
    const t = new THREE.ExtrudeGeometry(archBand(bay.s, bay.ground, bay.spring, bay.r, TRIM), { depth: 0.08, bevelEnabled: false, curveSegments: 1 });
    t.translate(0, 0, FRONT);
    trim.push(planarUV(t));
    const crown = frame.world(bay.s, bay.spring + bay.r, FRONT);
    anchors[`viaduct.arch.${bay.index}.crown`] = crown;
    const [cx, , cz] = frame.world(bay.s, 0, FRONT);
    arches.push({ index: bay.index, center: [cx, bay.spring, cz], radius: bay.r, normal: frame.south(bay.s) });
  });

  // Return wall at the east end, facing the open sea, with the eleventh arch.
  const end = frame.point(L), sEnd = frame.south(L), tEnd = frame.tangent(L);
  const corner: XZ = [end[0] + sEnd[0] * FRONT, end[1] + sEnd[1] * FRONT];
  const returnLength = 12, rr = 3.0;
  const rGround = heightfield.sample(corner[0] - sEnd[0] * 6, corner[1] - sEnd[1] * 6);
  const rSpring = deck - 1.1 - rr;
  const wall = new THREE.Shape();
  wall.moveTo(0, rGround - 1.5); wall.lineTo(returnLength, rGround - 1.5); wall.lineTo(returnLength, deck); wall.lineTo(0, deck); wall.closePath();
  wall.holes.push(archOutline(new THREE.Path(), returnLength / 2, rGround, rSpring, rr, true) as THREE.Path);
  const rw = new THREE.ExtrudeGeometry(wall, { depth: 2.5, bevelEnabled: false, curveSegments: 1 });
  rw.translate(0, 0, -2.5);
  const returnMatrix = new THREE.Matrix4().makeBasis(new THREE.Vector3(-sEnd[0], 0, -sEnd[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(tEnd[0], 0, tEnd[1])).setPosition(corner[0], 0, corner[1]);
  const [rCaps, rSides] = splitGroups(rw);
  const returnIndex = bays.length;
  const rt = new THREE.ExtrudeGeometry(archBand(returnLength / 2, rGround, rSpring, rr, TRIM), { depth: 0.08, bevelEnabled: false, curveSegments: 1 });
  const rBack = new THREE.ShapeGeometry(archOutline(new THREE.Shape(), returnLength / 2, rGround, rSpring, rr), 24).translate(0, 0, -2.49);
  const placed = (g: THREE.BufferGeometry) => planarUV(g.index ? g.toNonIndexed() : g).applyMatrix4(returnMatrix);
  const rCrown = new THREE.Vector3(returnLength / 2, rSpring + rr, 0).applyMatrix4(returnMatrix);
  anchors[`viaduct.arch.${returnIndex}.crown`] = [rCrown.x, rCrown.y, rCrown.z];
  const rCenter = new THREE.Vector3(returnLength / 2, rSpring, 0).applyMatrix4(returnMatrix);
  arches.push({ index: returnIndex, center: [rCenter.x, rCenter.y, rCenter.z], radius: rr, normal: tEnd });

  // Curb, road surface and fence along the front edge.
  const strip = (z0: number, z1: number, y0: number, y1: number) => {
    const g = new THREE.BoxGeometry(L, y1 - y0, z1 - z0, Math.ceil(L / 2), 1, 1).translate(L / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return planarUV(nonIndexed(g));
  };
  masonry.push(strip(FRONT - 0.45, FRONT + 0.12, deck, deck + 0.28));
  const road = strip(-6, FRONT - 0.45, deck - 0.6, deck + 0.05);

  const group = new THREE.Group();
  group.name = 'viaduct';
  const add = (geos: THREE.BufferGeometry[], material: THREE.Material, bent = true, name = material.name) => {
    const merged = mergeGeometries(geos.map(g => (bent ? frame.bend(g) : g)), false);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = `viaduct:${name}`;
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
  };
  add(masonry, materials.masonry);
  add([placed(rCaps)], materials.masonry, false, 'return-masonry');
  add([...vault], materials.archVault, true, 'vault');
  add([withArchIndex(placed(rSides), returnIndex), withArchIndex(placed(rBack), returnIndex)], materials.archVault, false, 'return-vault');
  add([...trim], materials.brickTrim);
  add([placed(rt)], materials.brickTrim, false, 'return-trim');
  add(vaultFloor, materials.paving);
  add([road], materials.asphalt);

  // Iron fence: two rails and balusters every 0.4 m, posts every 2.4 m.
  const ib = new InstanceBuilder();
  const rail = new THREE.BoxGeometry(1, 0.05, 0.05);
  const baluster = new THREE.BoxGeometry(0.022, 0.95, 0.022);
  const post = new THREE.BoxGeometry(0.06, 1.05, 0.06);
  const fenceZ = FRONT - 0.15, fenceY = deck + 0.28;
  for (let s = 0.2; s < L; s += 0.4) {
    const [x, , z] = frame.world(s, 0, fenceZ);
    ib.add('baluster', baluster, materials.iron, new THREE.Matrix4().makeTranslation(x, fenceY + 0.475, z));
  }
  for (let s = 0; s <= L; s += 2.4) {
    const [x, , z] = frame.world(s, 0, fenceZ);
    ib.add('post', post, materials.iron, new THREE.Matrix4().makeTranslation(x, fenceY + 0.52, z));
  }
  for (let s = 0; s < L; s += 2) {
    const len = Math.min(2, L - s);
    const [x, , z] = frame.world(s + len / 2, 0, fenceZ), t = frame.tangent(s + len / 2);
    const m = new THREE.Matrix4().makeRotationY(-Math.atan2(t[1], t[0])).scale(new THREE.Vector3(len + 0.02, 1, 1));
    ib.add('rail', rail, materials.iron, new THREE.Matrix4().makeTranslation(x, fenceY + 0.96, z).multiply(m));
    ib.add('rail', rail, materials.iron, new THREE.Matrix4().makeTranslation(x, fenceY + 0.12, z).multiply(m));
  }
  ib.build(group, 'viaduct');

  anchors['viaduct.deck.w'] = frame.world(0, deck, FRONT);
  anchors['viaduct.deck.e'] = frame.world(L, deck, FRONT);
  return { group, anchors, arches, deck, frame };
}
