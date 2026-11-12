// The model plate: terrain clipped to the convex plate outline, with smooth vertical cuts like an architectural model.
import * as THREE from 'three/webgpu';
import type { Heightfield, XZ } from './data';

const STEP = 2;          // grid step of the cap, metres
const UV_METRES = 4;     // 1 UV unit = 4 m
const SKIRT_BOTTOM = -3;

/** Sutherland–Hodgman clip of a polygon against a convex, positively oriented (x, z) polygon. */
function clipConvex(poly: XZ[], clip: XZ[]): XZ[] {
  let out = poly;
  for (let e = 0; e < clip.length && out.length; e++) {
    const a = clip[e], b = clip[(e + 1) % clip.length];
    // Positive shoelace in (x, z) keeps the interior where the cross product is positive.
    const side = (p: XZ) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const input = out; out = [];
    for (let i = 0; i < input.length; i++) {
      const p = input[i], q = input[(i + 1) % input.length];
      const sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
  }
  return out;
}

function onBoundary(p: XZ, plate: XZ[]): number {
  for (let e = 0; e < plate.length; e++) {
    const a = plate[e], b = plate[(e + 1) % plate.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    const dist = Math.abs(dx * (p[1] - a[1]) - dz * (p[0] - a[0])) / len;
    const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (len * len);
    if (dist < 1e-4 && t > -1e-4 && t < 1 + 1e-4) return e;
  }
  return -1;
}

export function buildTerrainGeometry(heightfield: Heightfield, plate: XZ[]) {
  const xs = plate.map(p => p[0]), zs = plate.map(p => p[1]);
  const x0 = Math.floor(Math.min(...xs) / STEP) * STEP, x1 = Math.ceil(Math.max(...xs) / STEP) * STEP;
  const z0 = Math.floor(Math.min(...zs) / STEP) * STEP, z1 = Math.ceil(Math.max(...zs) / STEP) * STEP;
  const positions: number[] = [], uvs: number[] = [], normals: number[] = [], index: number[] = [];
  const keys = new Map<string, number>();
  const vertex = (p: XZ) => {
    const key = `${p[0].toFixed(4)},${p[1].toFixed(4)}`;
    let i = keys.get(key);
    if (i === undefined) {
      i = positions.length / 3; keys.set(key, i);
      positions.push(p[0], heightfield.sample(p[0], p[1]), p[1]);
      normals.push(...heightfield.normal(p[0], p[1]));
      uvs.push(p[0] / UV_METRES, -p[1] / UV_METRES);
    }
    return i;
  };
  const edgeUse = new Map<string, number>();
  for (let x = x0; x < x1; x += STEP) for (let z = z0; z < z1; z += STEP) {
    for (const tri of [[[x, z], [x, z + STEP], [x + STEP, z + STEP]], [[x, z], [x + STEP, z + STEP], [x + STEP, z]]] as XZ[][]) {
      const poly = clipConvex(tri, plate);
      if (poly.length < 3) continue;
      const ids = poly.map(vertex);
      for (let k = 1; k < ids.length - 1; k++) {
        // (x, z) clockwise on the map is counter-clockwise seen from +y: keep faces pointing up.
        index.push(ids[0], ids[k], ids[k + 1]);
      }
    }
  }
  const cap = new THREE.BufferGeometry();
  cap.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  cap.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  cap.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  cap.setIndex(index);
  ensureUpward(cap);

  // Boundary edges: used by exactly one triangle and lying on one plate edge.
  for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = index[t + k], b = index[t + (k + 1) % 3];
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    edgeUse.set(key, (edgeUse.get(key) ?? 0) + 1);
  }
  const sp: number[] = [], suv: number[] = [];
  const pos = (i: number): [number, number, number] => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  for (const [key, count] of edgeUse) {
    if (count !== 1) continue;
    let [a, b] = key.split('-').map(Number);
    const pa = pos(a), pb = pos(b);
    const ea = onBoundary([pa[0], pa[2]], plate), eb = onBoundary([pb[0], pb[2]], plate);
    if (ea < 0 || eb < 0) continue;
    // Order along the outline so the wall faces outwards.
    const e = plate[ea], f = plate[(ea + 1) % plate.length];
    const dirOk = (pb[0] - pa[0]) * (f[0] - e[0]) + (pb[2] - pa[2]) * (f[1] - e[1]) >= 0;
    const [p, q] = dirOk ? [pa, pb] : [pb, pa];
    const bp = Math.min(SKIRT_BOTTOM, p[1] - 1), bq = Math.min(SKIRT_BOTTOM, q[1] - 1);
    const sa = Math.hypot(p[0], p[2]) / UV_METRES, sb = sa + Math.hypot(q[0] - p[0], q[2] - p[2]) / UV_METRES;
    sp.push(p[0], p[1], p[2], q[0], bq, q[2], q[0], q[1], q[2], p[0], p[1], p[2], p[0], bp, p[2], q[0], bq, q[2]);
    suv.push(sa, p[1] / UV_METRES, sb, bq / UV_METRES, sb, q[1] / UV_METRES, sa, p[1] / UV_METRES, sa, bp / UV_METRES, sb, bq / UV_METRES);
  }
  const skirt = new THREE.BufferGeometry();
  skirt.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  skirt.setAttribute('uv', new THREE.Float32BufferAttribute(suv, 2));
  skirt.computeVertexNormals();
  ensureOutward(skirt, plate);
  return { cap, skirt };
}

function ensureUpward(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position'), idx = geometry.getIndex()!;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  a.fromBufferAttribute(p, idx.getX(0)); b.fromBufferAttribute(p, idx.getX(1)); c.fromBufferAttribute(p, idx.getX(2));
  const n = b.sub(a).cross(c.sub(a));
  if (n.y < 0) { const arr = idx.array as Uint32Array | Uint16Array; for (let i = 0; i < arr.length; i += 3) { const t = arr[i + 1]; arr[i + 1] = arr[i + 2]; arr[i + 2] = t; } idx.needsUpdate = true; }
}

function ensureOutward(geometry: THREE.BufferGeometry, plate: XZ[]) {
  const p = geometry.getAttribute('position');
  if (p.count < 3) return;
  const cx = plate.reduce((s, q) => s + q[0], 0) / plate.length, cz = plate.reduce((s, q) => s + q[1], 0) / plate.length;
  const a = new THREE.Vector3().fromBufferAttribute(p, 0), b = new THREE.Vector3().fromBufferAttribute(p, 1), c = new THREE.Vector3().fromBufferAttribute(p, 2);
  const n = b.clone().sub(a).cross(c.clone().sub(a));
  if (n.x * (a.x - cx) + n.z * (a.z - cz) < 0) {
    const arr = p.array as Float32Array;
    for (let i = 0; i < arr.length; i += 9) for (let k = 0; k < 3; k++) { const t = arr[i + 3 + k]; arr[i + 3 + k] = arr[i + 6 + k]; arr[i + 6 + k] = t; }
    p.needsUpdate = true;
    geometry.computeVertexNormals();
  }
}

export type TerrainZone = 'ground' | 'sand' | 'sandWet';
export interface TerrainBand { key: TerrainZone; maxY: number }

type V = { p: number[]; n: number[]; uv: number[] };
const lerpV = (a: V, b: V, t: number): V => ({
  p: a.p.map((v, i) => v + (b.p[i] - v) * t), n: a.n.map((v, i) => v + (b.n[i] - v) * t), uv: a.uv.map((v, i) => v + (b.uv[i] - v) * t),
});
/** Splits a convex polygon by the plane y = h into the part below and the part above. */
function splitPolygon(poly: V[], h: number): [V[], V[]] {
  const below: V[] = [], above: V[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = a.p[1] - h, db = b.p[1] - h;
    (da < 0 ? below : above).push(a);
    if ((da < 0) !== (db < 0)) { const m = lerpV(a, b, da / (da - db)); below.push(m); above.push(m); }
  }
  return [below, above];
}

/**
 * The plate as meshes: the cap cut exactly along height contours into bands (e.g. wet sand under 0.15 m, beach sand
 * under 3.8 m, ground above), so material boundaries follow the terrain instead of the 2 m grid; and the smooth plinth.
 */
export function createTerrain(
  heightfield: Heightfield, plate: XZ[],
  materials: { ground: THREE.Material; plinth: THREE.Material; sand?: THREE.Material; sandWet?: THREE.Material },
  bands: TerrainBand[] = [],
) {
  const { cap, skirt } = buildTerrainGeometry(heightfield, plate);
  const group = new THREE.Group();
  group.name = 'terrain';
  const order = [...bands].filter(b => materials[b.key]).sort((a, b) => a.maxY - b.maxY);
  const pos = cap.getAttribute('position'), nor = cap.getAttribute('normal'), uv = cap.getAttribute('uv'), idx = cap.getIndex()!;
  const vertex = (i: number): V => ({ p: [pos.getX(i), pos.getY(i), pos.getZ(i)], n: [nor.getX(i), nor.getY(i), nor.getZ(i)], uv: [uv.getX(i), uv.getY(i)] });
  const out = new Map<TerrainZone, { p: number[]; n: number[]; uv: number[] }>();
  const emit = (key: TerrainZone, poly: V[]) => {
    if (poly.length < 3) return;
    let o = out.get(key);
    if (!o) { o = { p: [], n: [], uv: [] }; out.set(key, o); }
    for (let k = 1; k < poly.length - 1; k++) for (const v of [poly[0], poly[k], poly[k + 1]]) {
      const l = Math.hypot(v.n[0], v.n[1], v.n[2]) || 1;
      o.p.push(...v.p); o.n.push(v.n[0] / l, v.n[1] / l, v.n[2] / l); o.uv.push(...v.uv);
    }
  };
  for (let t = 0; t < idx.count; t += 3) {
    let rest: V[] = [vertex(idx.getX(t)), vertex(idx.getX(t + 1)), vertex(idx.getX(t + 2))];
    for (const band of order) {
      if (rest.length < 3) break;
      const [below, above] = splitPolygon(rest, band.maxY);
      emit(band.key, below);
      rest = above;
    }
    emit('ground', rest);
  }
  for (const [key, o] of out) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
    const mesh = new THREE.Mesh(g, materials[key]!);
    mesh.name = `terrain:${key}`;
    mesh.receiveShadow = true; mesh.castShadow = key === 'ground';
    group.add(mesh);
  }
  cap.dispose();
  const cut = new THREE.Mesh(skirt, materials.plinth);
  cut.name = 'terrain:plinth';
  cut.receiveShadow = true;
  group.add(cut);
  return { group };
}
