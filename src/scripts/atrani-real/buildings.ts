// Houses of the hero composition, generated from real OSM footprints: walls with recessed openings, shutters, sills,
// balconies, parapets, pitched roofs and small rooftop irregularities. Collegiata and palazzo are built by landmarks/.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { resolveHeights, facadeEdges, bayPositions } from '../../lib/atrani/footprints.mjs';
import type { Footprint, Heightfield, Tint, XZ } from './data';

export const FLOOR_HEIGHT = 3.2;
export const PARAPET = 1.0;
const UV_METRES = 4;
const WINDOW = { width: 0.9, height: 1.5, sill: 0.9, recess: 0.18 };
const DOOR = { width: 1.0, height: 2.2 };
const ROOF_PITCH = Math.tan(22 * Math.PI / 180);

export interface BuildingMaterials {
  plaster: Record<Tint, THREE.Material[]>;
  plinth: THREE.Material; glass: THREE.Material; glassLit: THREE.Material; shutter: THREE.Material; iron: THREE.Material;
  timber: THREE.Material; terracotta: THREE.Material; paving: THREE.Material; masonry: THREE.Material;
  fabricWhite: THREE.Material; foliage: THREE.Material;
}

/** Deterministic pseudo-random in [0, 1) from integers. */
export function hash(...values: number[]): number {
  let h = 2166136261;
  for (const v of values) { h ^= Math.floor(v) + 0x9e3779b9 + (h << 6) + (h >>> 2); h = Math.imul(h, 16777619) >>> 0; }
  return (h >>> 0) / 4294967296;
}

/** Collects plain triangles per material and merges them into one mesh per material. */
export class MeshBuilder {
  private buckets = new Map<THREE.Material, { p: number[]; n: number[]; uv: number[]; c: number[] }>();
  /** Tint proxies (plaster) are filed under their shared base material, their tint going into the vertex colour. */
  bucket(material: THREE.Material) {
    const base: THREE.Material = material.userData.base ?? material;
    let b = this.buckets.get(base);
    if (!b) { b = { p: [], n: [], uv: [], c: [] }; this.buckets.set(base, b); }
    return { ...b, tint: (material.userData.tint as number[] | undefined) ?? [1, 1, 1] };
  }
  /** Quad a-b-c-d counter-clockwise seen from the front; uvs per corner. */
  quad(material: THREE.Material, a: number[], b: number[], c: number[], d: number[], uv: number[][]) {
    // Diagonal cross product: robust when one corner collapses (gable infill triangles).
    const n = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]).cross(new THREE.Vector3(d[0] - b[0], d[1] - b[1], d[2] - b[2])).normalize();
    this.tri(material, [a, b, c], [uv[0], uv[1], uv[2]], n);
    this.tri(material, [a, c, d], [uv[0], uv[2], uv[3]], n);
  }
  tri(material: THREE.Material, pts: number[][], uvs: number[][], n?: THREE.Vector3) {
    const normal = n ?? new THREE.Vector3(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2])
      .cross(new THREE.Vector3(pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2])).normalize();
    const b = this.bucket(material);
    for (let i = 0; i < 3; i++) { b.p.push(...pts[i]); b.n.push(normal.x, normal.y, normal.z); b.uv.push(...uvs[i]); b.c.push(...b.tint); }
  }
  geometry(geometry: THREE.BufferGeometry, material: THREE.Material, matrix?: THREE.Matrix4) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    const b = this.bucket(material);
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      b.p.push(p.getX(i), p.getY(i), p.getZ(i));
      b.n.push(n.getX(i), n.getY(i), n.getZ(i));
      b.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      b.c.push(...b.tint);
    }
    g.dispose();
  }
  build(group: THREE.Group, name: string) {
    for (const [material, b] of this.buckets) {
      if (!b.p.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
      const mesh = new THREE.Mesh(g, material);
      mesh.name = `${name}:${material.name || material.uuid.slice(0, 6)}`;
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.buckets.clear();
  }
}

/** Instances of one detail geometry, grouped per material. */
export class InstanceBuilder {
  private items = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[] }>();
  add(key: string, geometry: THREE.BufferGeometry, material: THREE.Material, matrix: THREE.Matrix4) {
    let item = this.items.get(key);
    if (!item) { item = { geometry, material, matrices: [] }; this.items.set(key, item); }
    item.matrices.push(matrix);
  }
  build(group: THREE.Group, name: string) {
    for (const [key, item] of this.items) {
      const mesh = new THREE.InstancedMesh(item.geometry, item.material, item.matrices.length);
      item.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.name = `${name}:${key}`;
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.items.clear();
  }
  count(key: string) { return this.items.get(key)?.matrices.length ?? 0; }
}

function boxGeometry(w: number, h: number, d: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  // World-metre UVs on every face (approximate: by face size).
  const uv = g.getAttribute('uv');
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let face = 0; face < 6; face++) for (let k = 0; k < 4; k++) {
    const i = face * 4 + k;
    uv.setXY(i, uv.getX(i) * sizes[face][0] / UV_METRES, uv.getY(i) * sizes[face][1] / UV_METRES);
  }
  return g;
}

/** Window frame: front ring, inner returns and a mullion in one light geometry, centred, facing +z. */
function frameGeometry(w: number, h: number, bar = 0.07, depth = 0.05) {
  const p: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => p.push(...a, ...b, ...c, ...a, ...c, ...d);
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2, z = depth / 2, zb = -depth / 2;
  const ix0 = x0 + bar, ix1 = x1 - bar, iy0 = y0 + bar, iy1 = y1 - bar;
  quad([x0, y0, z], [x1, y0, z], [ix1, iy0, z], [ix0, iy0, z]);
  quad([ix1, iy0, z], [x1, y0, z], [x1, y1, z], [ix1, iy1, z]);
  quad([ix0, iy1, z], [ix1, iy1, z], [x1, y1, z], [x0, y1, z]);
  quad([x0, y0, z], [ix0, iy0, z], [ix0, iy1, z], [x0, y1, z]);
  quad([ix0, iy0, zb], [ix1, iy0, zb], [ix1, iy0, z], [ix0, iy0, z]);
  quad([ix0, iy1, z], [ix1, iy1, z], [ix1, iy1, zb], [ix0, iy1, zb]);
  quad([ix0, iy0, z], [ix0, iy1, z], [ix0, iy1, zb], [ix0, iy0, zb]);
  quad([ix1, iy0, zb], [ix1, iy1, zb], [ix1, iy1, z], [ix1, iy0, z]);
  const m = bar * 0.35;
  quad([-m, iy0, z], [m, iy0, z], [m, iy1, z], [-m, iy1, z]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((p.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

function railingGeometry(w: number, h = 1.0) {
  const parts = [new THREE.BoxGeometry(w, 0.05, 0.05).translate(0, h, 0), new THREE.BoxGeometry(w, 0.03, 0.03).translate(0, 0.12, 0)];
  const n = Math.max(3, Math.round(w / 0.3));
  for (let i = 0; i <= n; i++) parts.push(new THREE.BoxGeometry(0.03, h, 0.03).translate(-w / 2 + (i / n) * w, h / 2, 0));
  return mergeGeometries(parts)!;
}

const GEOMETRY = {
  frame: frameGeometry(WINDOW.width, WINDOW.height),
  frenchFrame: frameGeometry(WINDOW.width, 2.3),
  sill: boxGeometry(WINDOW.width + 0.2, 0.06, 0.26),
  shutter: boxGeometry(0.46, WINDOW.height, 0.04),
  frenchShutter: boxGeometry(0.46, 2.3, 0.04),
  slab: boxGeometry(1.5, 0.12, 0.75),
  railing: railingGeometry(1.5),
  pot: new THREE.CylinderGeometry(0.22, 0.16, 0.38, 8),
  shrub: new THREE.IcosahedronGeometry(0.42, 0),
  post: boxGeometry(0.12, 2.3, 0.12),
  beam: boxGeometry(0.1, 0.1, 1),
  cloth: boxGeometry(0.6, 0.7, 0.01),
  line: boxGeometry(1, 0.015, 0.015),
};

/** Minimum-area oriented rectangle of a ring: centre, unit long axis u, short axis v, half sizes. */
export function orientedBox(ring: XZ[]) {
  let best = { area: Infinity, c: [0, 0] as XZ, u: [1, 0] as XZ, v: [0, 1] as XZ, hu: 0, hv: 0 };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const u: XZ = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], v: XZ = [-u[1], u[0]];
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of ring) { const du = p[0] * u[0] + p[1] * u[1], dv = p[0] * v[0] + p[1] * v[1]; u0 = Math.min(u0, du); u1 = Math.max(u1, du); v0 = Math.min(v0, dv); v1 = Math.max(v1, dv); }
    const area = (u1 - u0) * (v1 - v0);
    if (area < best.area) {
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      const long = u1 - u0 >= v1 - v0;
      best = long
        ? { area, c: [u[0] * cu + v[0] * cv, u[1] * cu + v[1] * cv], u, v, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2 }
        : { area, c: [u[0] * cu + v[0] * cv, u[1] * cu + v[1] * cv], u: v, v: [-u[0], -u[1]], hu: (v1 - v0) / 2, hv: (u1 - u0) / 2 };
    }
  }
  return best;
}

function clipHalfPlane(poly: XZ[], f: (p: XZ) => number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], fp = f(p), fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}

function pointInRing([x, z]: XZ, ring: XZ[]) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** Inward offset of a ring along vertex bisectors (small distances only). */
function insetRing(ring: XZ[], d: number): XZ[] {
  return ring.map((p, i) => {
    const prev = ring[(i - 1 + ring.length) % ring.length], next = ring[(i + 1) % ring.length];
    const e1 = [p[0] - prev[0], p[1] - prev[1]], e2 = [next[0] - p[0], next[1] - p[1]];
    const l1 = Math.hypot(e1[0], e1[1]) || 1, l2 = Math.hypot(e2[0], e2[1]) || 1;
    // Inward normals of a positive ring are (−dz, dx).
    const n1 = [-e1[1] / l1, e1[0] / l1], n2 = [-e2[1] / l2, e2[0] / l2];
    const bis = [n1[0] + n2[0], n1[1] + n2[1]], bl = Math.hypot(bis[0], bis[1]) || 1;
    const cos = Math.max(0.35, (bis[0] * n1[0] + bis[1] * n1[1]) / bl);
    return [p[0] + bis[0] / bl * d / cos, p[1] + bis[1] / bl * d / cos] as XZ;
  });
}

function triangulate(ring: XZ[]): number[][] {
  const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
  return THREE.ShapeUtils.triangulateShape(contour, []);
}

/** Longest-edge bisection until every edge is under `maxEdge` m: per-vertex AO needs vertices inside large roofs. */
function subdivide(pts: number[][], uvs: number[][], maxEdge: number, emit: (p: number[][], uv: number[][]) => void, depth = 0) {
  const len = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const edges = [len(pts[0], pts[1]), len(pts[1], pts[2]), len(pts[2], pts[0])];
  const k = edges.indexOf(Math.max(...edges));
  if (edges[k] <= maxEdge || depth > 12) { emit(pts, uvs); return; }
  const a = k, b = (k + 1) % 3, c = (k + 2) % 3;
  const mid = pts[a].map((v, i) => (v + pts[b][i]) / 2), muv = uvs[a].map((v, i) => (v + uvs[b][i]) / 2);
  subdivide([pts[a], mid, pts[c]], [uvs[a], muv, uvs[c]], maxEdge, emit, depth + 1);
  subdivide([mid, pts[b], pts[c]], [muv, uvs[b], uvs[c]], maxEdge, emit, depth + 1);
}

/** Horizontal polygon at height y; faces up (or down with `down`). */
function horizontal(mb: MeshBuilder, material: THREE.Material, ring: XZ[], y: number | ((p: XZ) => number), down = false) {
  const height = typeof y === 'number' ? () => y : y;
  for (const [i, j, k] of triangulate(ring)) {
    const pts = [ring[i], ring[j], ring[k]].map(p => [p[0], height(p), p[1]]);
    const uvs = [ring[i], ring[j], ring[k]].map(p => [p[0] / UV_METRES, -p[1] / UV_METRES]);
    const n = new THREE.Vector3(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]).cross(new THREE.Vector3(pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]));
    if ((n.y < 0) !== down) { pts.reverse(); uvs.reverse(); }
    subdivide(pts, uvs, 2.2, (p, uv) => mb.tri(material, p, uv));
  }
}

interface Opening { s0: number; s1: number; y0: number; y1: number; kind: 'window' | 'french' | 'door'; centre: number; floor: number }

function placeOn(a: XZ, t: XZ, n: XZ, s: number, y: number, d: number) {
  return [a[0] + t[0] * s + n[0] * d, y, a[1] + t[1] * s + n[1] * d];
}

function facadeMatrix(a: XZ, t: XZ, n: XZ, s: number, y: number, d: number, scale = 1) {
  // Local +z points out of the wall, +y up, +x along the facade direction t (t × up = n).
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(t[0], 0, t[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1]));
  const [x, yy, z] = placeOn(a, t, n, s, y, d);
  return basis.setPosition(x, yy, z).scale(new THREE.Vector3(scale, scale, scale));
}

export interface BuildingsResult {
  group: THREE.Group;
  anchors: Record<string, [number, number, number]>;
  bounds: Record<number, { baseY: number; eaveY: number }>;
  windows: { glass: THREE.InstancedMesh | null; count: number };
}

export function createBuildings(footprints: Footprint[], heightfield: Heightfield, materials: BuildingMaterials, options: { detail?: 'full' | 'low'; palazzo?: boolean } = {}): BuildingsResult {
  const detail = options.detail ?? 'full';
  const group = new THREE.Group();
  group.name = 'buildings';
  const mb = new MeshBuilder();
  const ib = new InstanceBuilder();
  const anchors: Record<string, [number, number, number]> = {};
  const bounds: Record<number, { baseY: number; eaveY: number }> = {};
  const others = footprints.map(f => ({ id: f.id, edges: facadeEdges(f) }));

  const isParty = (id: number, a: XZ, b: XZ) => {
    const mid: XZ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return others.some(o => o.id !== id && o.edges.some(e => {
      const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], len2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((mid[0] - e.a[0]) * dx + (mid[1] - e.a[1]) * dz) / len2));
      return Math.hypot(mid[0] - e.a[0] - t * dx, mid[1] - e.a[1] - t * dz) < 0.8;
    }));
  };

  for (const fp of footprints) {
    const { baseY, eaveY } = resolveHeights(fp, heightfield, { floorHeight: FLOOR_HEIGHT });
    bounds[fp.id] = { baseY, eaveY };
    const west = fp.ring.reduce((m, p) => (p[0] < m[0] ? p : m)), east = fp.ring.reduce((m, p) => (p[0] > m[0] ? p : m));
    anchors[`b${fp.id}.eave.w`] = [west[0], eaveY, west[1]];
    anchors[`b${fp.id}.eave.e`] = [east[0], eaveY, east[1]];
    anchors[`b${fp.id}.base.w`] = [west[0], baseY, west[1]];
    anchors[`b${fp.id}.base.e`] = [east[0], baseY, east[1]];
    if (fp.role === 'collegiata') continue;
    if ((fp.role === 'palazzo') !== !!options.palazzo) continue;
    const palazzo = fp.role === 'palazzo';

    const variants = materials.plaster[fp.tint] ?? materials.plaster.white;
    const plaster = variants[fp.id % variants.length];
    const uvShift = hash(fp.id, 1) * 40;
    const flatTop = fp.roof === 'flat' || fp.roof === 'terrace';
    const parapet = flatTop ? PARAPET + (hash(fp.id, 2) - 0.5) * 0.6 : 0;
    const wallTop = eaveY + parapet;
    const bottom = baseY - 1;
    const floors = Math.max(1, Math.round((eaveY - baseY) / FLOOR_HEIGHT));
    const floorH = (eaveY - baseY) / floors;
    let perimeter = 0;

    for (const edge of facadeEdges(fp)) {
      // Walk each wall from its far end so that t × up is the outward normal and quads face out.
      const a = edge.b as XZ, b = edge.a as XZ, L = edge.length;
      const t: XZ = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = edge.normal as XZ;
      const u0 = perimeter + uvShift; perimeter += L;
      const P = (s: number, y: number, d = 0) => placeOn(a, t, n, s, y, d);
      const UV = (s: number, y: number) => [(u0 + s) / UV_METRES, y / UV_METRES];
      const wallQuad = (s0: number, s1: number, y0: number, y1: number, mat = plaster) => {
        if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
        mb.quad(mat, P(s0, y0), P(s1, y0), P(s1, y1), P(s0, y1), [UV(s0, y0), UV(s1, y0), UV(s1, y1), UV(s0, y1)]);
      };

      // Openings on sea- and side-facing walls; none on rear or party walls.
      const openings: Opening[] = [];
      const windowed = !edge.rear && L >= 3 && !isParty(fp.id, a, b);
      if (windowed) {
        // Fixed bay counts describe the main facade only; other walls get the default rhythm.
        const main = L > 12 && n[1] > 0.2;
        const bays = bayPositions(L, main ? fp.bays ?? null : null);
        const balconyFloor = (k: number) => palazzo ? main && (k === 1 || k === 2) : fp.balconies && k >= 1 && n[1] > 0.2 && (k + fp.id) % 2 === 1;
        if (palazzo && main && floors > 1 && detail !== 'low') {
          // Continuous balcony along the first main floor, with a cornice band under the parapet.
          const y = baseY + floorH;
          const slab = new THREE.BoxGeometry(L - 0.6, 0.16, 0.95).translate(0, 0, 0);
          ib.add(`palazzoSlab${fp.id}-${perimeter}`, boxGeometry(L - 0.6, 0.16, 0.95), materials.masonry, facadeMatrix(a, t, n, L / 2, y - 0.08, 0.47));
          slab.dispose();
          for (let s = 1.0; s < L - 0.9; s += 1.5) ib.add('railing', GEOMETRY.railing, materials.iron, facadeMatrix(a, t, n, s + 0.75, y, 0.9));
          ib.add(`palazzoCornice${fp.id}-${perimeter}`, boxGeometry(L, 0.35, 0.3), materials.plinth, facadeMatrix(a, t, n, L / 2, eaveY - 0.2, 0.12));
        }
        for (let k = 0; k < floors; k++) {
          const y = baseY + k * floorH;
          bays.forEach((s, i) => {
            if (s - 0.6 < 0.3 || s + 0.6 > L - 0.3) return;
            if (k === 0 && i % 3 === 1) openings.push({ s0: s - DOOR.width / 2, s1: s + DOOR.width / 2, y0: y, y1: y + DOOR.height, kind: 'door', centre: s, floor: k });
            else if (k === 0) openings.push({ s0: s - WINDOW.width / 2, s1: s + WINDOW.width / 2, y0: y + 1.1, y1: y + 2.3, kind: 'window', centre: s, floor: k });
            else if (balconyFloor(k) && !(palazzo && k === 1)) openings.push({ s0: s - WINDOW.width / 2, s1: s + WINDOW.width / 2, y0: y + 0.05, y1: y + 2.35, kind: 'french', centre: s, floor: k });
            else if (palazzo && k === 1 && main) openings.push({ s0: s - WINDOW.width / 2, s1: s + WINDOW.width / 2, y0: y + 0.05, y1: y + 2.35, kind: 'french', centre: s, floor: k });
            else openings.push({ s0: s - WINDOW.width / 2, s1: s + WINDOW.width / 2, y0: y + WINDOW.sill, y1: y + WINDOW.sill + WINDOW.height, kind: 'window', centre: s, floor: k });
          });
        }
      }
      // Wall surface split into horizontal bands at opening edges, with gaps where openings are.
      const ys = new Set<number>([bottom, wallTop]);
      openings.forEach(o => { ys.add(o.y0); ys.add(o.y1); });
      const levels = [...ys].sort((p, q) => p - q);
      for (let i = 0; i < levels.length - 1; i++) {
        const y0 = levels[i], y1 = levels[i + 1];
        const cuts = openings.filter(o => o.y0 <= y0 + 1e-6 && o.y1 >= y1 - 1e-6).sort((p, q) => p.s0 - q.s0);
        let s = 0;
        for (const o of cuts) { wallQuad(s, o.s0, y0, y1); s = o.s1; }
        wallQuad(s, L, y0, y1);
      }
      // Plinth band: slightly proud, interrupted by doors.
      const doors = openings.filter(o => o.kind === 'door').sort((p, q) => p.s0 - q.s0);
      let ps = 0;
      const plinthTop = baseY + 0.8;
      const plinthQuad = (s0: number, s1: number) => {
        if (s1 - s0 < 1e-3) return;
        mb.quad(materials.plinth, P(s0, bottom, 0.03), P(s1, bottom, 0.03), P(s1, plinthTop, 0.03), P(s0, plinthTop, 0.03), [UV(s0, bottom), UV(s1, bottom), UV(s1, plinthTop), UV(s0, plinthTop)]);
        mb.quad(materials.plinth, P(s0, plinthTop, 0.03), P(s1, plinthTop, 0.03), P(s1, plinthTop, 0), P(s0, plinthTop, 0), [UV(s0, 0), UV(s1, 0), UV(s1, 0.03), UV(s0, 0.03)]);
      };
      for (const d of doors) { plinthQuad(ps, d.s0); ps = d.s1; }
      plinthQuad(ps, L);

      for (const o of openings) {
        const r = WINDOW.recess;
        // Reveals (jambs, head, sill) and the glass or door leaf at the back of the recess.
        mb.quad(plaster, P(o.s0, o.y0, 0), P(o.s0, o.y0, -r), P(o.s0, o.y1, -r), P(o.s0, o.y1, 0), [UV(o.s0, o.y0), UV(o.s0 + r, o.y0), UV(o.s0 + r, o.y1), UV(o.s0, o.y1)]);
        mb.quad(plaster, P(o.s1, o.y0, -r), P(o.s1, o.y0, 0), P(o.s1, o.y1, 0), P(o.s1, o.y1, -r), [UV(o.s1 - r, o.y0), UV(o.s1, o.y0), UV(o.s1, o.y1), UV(o.s1 - r, o.y1)]);
        mb.quad(plaster, P(o.s0, o.y1, 0), P(o.s0, o.y1, -r), P(o.s1, o.y1, -r), P(o.s1, o.y1, 0), [UV(o.s0, o.y1), UV(o.s0, o.y1 + r), UV(o.s1, o.y1 + r), UV(o.s1, o.y1)]);
        mb.quad(plaster, P(o.s0, o.y0, -r), P(o.s0, o.y0, 0), P(o.s1, o.y0, 0), P(o.s1, o.y0, -r), [UV(o.s0, o.y0 - r), UV(o.s0, o.y0), UV(o.s1, o.y0), UV(o.s1, o.y0 - r)]);
        const back = (o.kind === 'door' ? materials.timber : materials.glass);
        const leaf = (mat: THREE.Material) => mb.quad(mat, P(o.s0, o.y0, -r), P(o.s1, o.y0, -r), P(o.s1, o.y1, -r), P(o.s0, o.y1, -r), [[0, 0], [1, 0], [1, 1], [0, 1]]);
        leaf(back);
        if (detail === 'low') continue;
        const midY = (o.y0 + o.y1) / 2;
        if (o.kind !== 'door') {
          ib.add(o.kind === 'french' ? 'frenchFrame' : 'frame', o.kind === 'french' ? GEOMETRY.frenchFrame : GEOMETRY.frame, materials.timber, facadeMatrix(a, t, n, o.centre, midY, -r + 0.06));
          const open = hash(fp.id, o.centre * 10, o.floor) > 0.25;
          const shutterGeo = o.kind === 'french' ? GEOMETRY.frenchShutter : GEOMETRY.shutter;
          if (open) for (const side of [-1, 1]) ib.add(o.kind === 'french' ? 'frenchShutter' : 'shutter', shutterGeo, materials.shutter, facadeMatrix(a, t, n, o.centre + side * (WINDOW.width / 2 + 0.25), midY, 0.03));
          else ib.add('shutterClosed', GEOMETRY.shutter, materials.shutter, facadeMatrix(a, t, n, o.centre - 0.23, midY, -0.04).multiply(new THREE.Matrix4().makeScale(1, (o.y1 - o.y0) / WINDOW.height, 1)));
          if (!open) ib.add('shutterClosed', GEOMETRY.shutter, materials.shutter, facadeMatrix(a, t, n, o.centre + 0.23, midY, -0.04).multiply(new THREE.Matrix4().makeScale(1, (o.y1 - o.y0) / WINDOW.height, 1)));
        }
        if (o.kind === 'window') ib.add('sill', GEOMETRY.sill, materials.masonry, facadeMatrix(a, t, n, o.centre, o.y0 - 0.03, 0.04));
        if (o.kind === 'french' && !(palazzo && o.floor === 1)) {
          ib.add('slab', GEOMETRY.slab, materials.masonry, facadeMatrix(a, t, n, o.centre, o.y0 - 0.06, 0.37));
          ib.add('railing', GEOMETRY.railing, materials.iron, facadeMatrix(a, t, n, o.centre, o.y0, 0.7));
        }
      }
    }

    // Roof.
    if (flatTop) {
      const inner = insetRing(fp.ring, 0.25);
      horizontal(mb, fp.roof === 'terrace' ? materials.terracotta : materials.paving, inner, eaveY);
      // Inner parapet faces and cap.
      for (let i = 0; i < fp.ring.length; i++) {
        const o0 = fp.ring[i], o1 = fp.ring[(i + 1) % fp.ring.length], i0 = inner[i], i1 = inner[(i + 1) % inner.length];
        const len = Math.hypot(i1[0] - i0[0], i1[1] - i0[1]);
        mb.quad(plaster, [i0[0], eaveY, i0[1]], [i1[0], eaveY, i1[1]], [i1[0], wallTop, i1[1]], [i0[0], wallTop, i0[1]], [[0, eaveY / UV_METRES], [len / UV_METRES, eaveY / UV_METRES], [len / UV_METRES, wallTop / UV_METRES], [0, wallTop / UV_METRES]]);
        mb.quad(materials.paving, [o0[0], wallTop, o0[1]], [i0[0], wallTop, i0[1]], [i1[0], wallTop, i1[1]], [o1[0], wallTop, o1[1]], [[0, 0], [0, 0.06], [len / UV_METRES, 0.06], [len / UV_METRES, 0]]);
      }
      decorateRoof(fp, inner, eaveY, materials, mb, ib, plaster, detail);
    } else {
      pitchedRoof(fp, eaveY, materials, mb, plaster, perimeter, uvShift);
    }
  }

  mb.build(group, 'buildings');
  ib.build(group, 'buildings');
  const glass = null;
  return { group, anchors, bounds, windows: { glass, count: 0 } };
}

function decorateRoof(fp: Footprint, inner: XZ[], y: number, m: BuildingMaterials, mb: MeshBuilder, ib: InstanceBuilder, plaster: THREE.Material, detail: string) {
  const c = fp.centroid as XZ;
  const box = orientedBox(inner);
  // Stair-head on every third roof.
  if (fp.id % 3 === 0 && fp.area > 60 && pointInRing(c, inner)) {
    const w = 2.6, d = 3.2, h = 2.6;
    const at = (du: number, dv: number): XZ => [c[0] + box.u[0] * du + box.v[0] * dv, c[1] + box.u[1] * du + box.v[1] * dv];
    const ring: XZ[] = [at(-d / 2, -w / 2), at(d / 2, -w / 2), at(d / 2, w / 2), at(-d / 2, w / 2)];
    const ordered = signed(ring) > 0 ? ring : ring.slice().reverse();
    for (let i = 0; i < 4; i++) {
      const p = ordered[i], q = ordered[(i + 1) % 4], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      mb.quad(plaster, [q[0], y, q[1]], [p[0], y, p[1]], [p[0], y + h, p[1]], [q[0], y + h, q[1]], [[0, y / UV_METRES], [len / UV_METRES, y / UV_METRES], [len / UV_METRES, (y + h) / UV_METRES], [0, (y + h) / UV_METRES]]);
    }
    horizontal(mb, m.paving, ordered, y + h);
  }
  if (detail === 'low' || fp.roof !== 'terrace') return;
  // Pergola on big terraces, pots and a washing line elsewhere.
  const at = (du: number, dv: number): XZ => [box.c[0] + box.u[0] * du + box.v[0] * dv, box.c[1] + box.u[1] * du + box.v[1] * dv];
  const yaw = Math.atan2(box.u[0], box.u[1]);
  const rot = new THREE.Matrix4().makeRotationY(yaw);
  if (fp.area > 90 && box.hu > 4 && box.hv > 3) {
    const pu = Math.min(box.hu - 1.2, 3), pv = Math.min(box.hv - 1.2, 2.2);
    for (const [du, dv] of [[-pu, -pv], [pu, -pv], [pu, pv], [-pu, pv]] as const) {
      const [x, z] = at(du, dv);
      if (!pointInRing([x, z], inner)) return;
    }
    for (const [du, dv] of [[-pu, -pv], [pu, -pv], [pu, pv], [-pu, pv]] as const) {
      const [x, z] = at(du, dv);
      ib.add('post', GEOMETRY.post, m.timber, new THREE.Matrix4().makeTranslation(x, y + 1.15, z));
    }
    for (let k = -2; k <= 2; k++) {
      const [x, z] = at(k * pu / 2, 0);
      ib.add('beam', GEOMETRY.beam, m.timber, new THREE.Matrix4().makeTranslation(x, y + 2.35, z).multiply(rot.clone().multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2))).multiply(new THREE.Matrix4().makeScale(1, 1, pv * 2 + 0.4)));
    }
  }
  const pots = 2 + Math.floor(hash(fp.id, 7) * 3);
  for (let i = 0; i < pots; i++) {
    const du = (hash(fp.id, 8, i) - 0.5) * (box.hu * 2 - 1.2), dv = (box.hv - 0.7) * (i % 2 ? 1 : -1);
    const [x, z] = at(du, dv);
    if (!pointInRing([x, z], inner)) continue;
    ib.add('pot', GEOMETRY.pot, m.terracotta, new THREE.Matrix4().makeTranslation(x, y + 0.19, z));
    const s = 0.8 + hash(fp.id, 9, i) * 0.6;
    ib.add('shrub', GEOMETRY.shrub, m.foliage, new THREE.Matrix4().makeTranslation(x, y + 0.55 + s * 0.3, z).multiply(new THREE.Matrix4().makeScale(s, s * 1.1, s)));
  }
  if (hash(fp.id, 11) > 0.45 && box.hu > 2.5) {
    const len = Math.min(box.hu * 1.4, 5);
    const [x, z] = at(0, -box.hv * 0.3);
    if (!pointInRing([x, z], inner)) return;
    ib.add('line', GEOMETRY.line, m.iron, new THREE.Matrix4().makeTranslation(x, y + 1.7, z).multiply(rot.clone().multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2))).multiply(new THREE.Matrix4().makeScale(len, 1, 1)));
    const cloths = 2 + Math.floor(hash(fp.id, 12) * 3);
    for (let i = 0; i < cloths; i++) {
      const [cx, cz] = at((i / (cloths - 1 || 1) - 0.5) * len * 0.8, -box.hv * 0.3);
      ib.add('cloth', GEOMETRY.cloth, m.fabricWhite, new THREE.Matrix4().makeTranslation(cx, y + 1.33, cz).multiply(rot.clone().multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2))));
    }
  }
}

function signed(ring: XZ[]) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) { const [x1, z1] = ring[i], [x2, z2] = ring[(i + 1) % ring.length]; s += x1 * z2 - x2 * z1; }
  return s / 2;
}

/** Gable or hip roof over the oriented rectangle, clipped to the real footprint, with gable infill walls. */
function pitchedRoof(fp: Footprint, eaveY: number, m: BuildingMaterials, mb: MeshBuilder, plaster: THREE.Material, perimeter: number, uvShift: number) {
  const box = orientedBox(fp.ring);
  const du = (p: XZ) => (p[0] - box.c[0]) * box.u[0] + (p[1] - box.c[1]) * box.u[1];
  const dv = (p: XZ) => (p[0] - box.c[0]) * box.v[0] + (p[1] - box.c[1]) * box.v[1];
  const hip = fp.roof === 'hip';
  const height = (p: XZ) => eaveY + ROOF_PITCH * Math.max(0, hip ? Math.min(box.hv - Math.abs(dv(p)), box.hu - Math.abs(du(p))) : box.hv - Math.abs(dv(p)));
  const regions: ((p: XZ) => number)[][] = hip
    ? [
      [p => dv(p), p => (box.hu - Math.abs(du(p))) - (box.hv - dv(p))],
      [p => -dv(p), p => (box.hu - Math.abs(du(p))) - (box.hv + dv(p))],
      [p => du(p), p => (box.hv - Math.abs(dv(p))) - (box.hu - du(p))],
      [p => -du(p), p => (box.hv - Math.abs(dv(p))) - (box.hu + du(p))],
    ]
    : [[p => dv(p)], [p => -dv(p)]];
  for (const planes of regions) {
    let poly: XZ[] = fp.ring.slice();
    for (const f of planes) poly = clipHalfPlane(poly, f);
    if (poly.length < 3 || Math.abs(signed(poly)) < 0.01) continue;
    horizontal(mb, m.terracotta, signed(poly) > 0 ? poly : poly.slice().reverse(), height);
  }
  // Infill between the eave line and the roof along every wall, split where it crosses the ridge.
  let u = uvShift;
  for (const edge of facadeEdges(fp)) {
    const a = edge.a as XZ, b = edge.b as XZ;
    const cuts = [0, 1];
    const fa = dv(a), fb = dv(b);
    if ((fa > 0) !== (fb > 0)) cuts.splice(1, 0, fa / (fa - fb));
    for (let i = 0; i < cuts.length - 1; i++) {
      const p: XZ = [a[0] + (b[0] - a[0]) * cuts[i], a[1] + (b[1] - a[1]) * cuts[i]];
      const q: XZ = [a[0] + (b[0] - a[0]) * cuts[i + 1], a[1] + (b[1] - a[1]) * cuts[i + 1]];
      const hp = height(p), hq = height(q), len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (hp - eaveY < 0.02 && hq - eaveY < 0.02) { u += len; continue; }
      mb.quad(plaster, [q[0], eaveY, q[1]], [p[0], eaveY, p[1]], [p[0], hp, p[1]], [q[0], hq, q[1]], [[(u + len) / UV_METRES, eaveY / UV_METRES], [u / UV_METRES, eaveY / UV_METRES], [u / UV_METRES, hp / UV_METRES], [(u + len) / UV_METRES, hq / UV_METRES]]);
      u += len;
    }
  }
  void perimeter;
}
