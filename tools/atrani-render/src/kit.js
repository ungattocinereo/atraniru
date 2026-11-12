// Geometry kit of the render scene: triangles are collected per material name, with world-metre UVs and a tint in the
// vertex colour, and come out as one mesh per material. Offline only — nothing here is tuned for real time.
import * as THREE from 'three/webgpu';

export const UV = 4; // metres per texture tile
const RAD = Math.PI / 180;

/** Deterministic pseudo-random in [0, 1) from numbers. */
export function hash(...values) {
  let h = 2166136261;
  for (const v of values) { h ^= Math.floor(v * 16) + 0x9e3779b9 + (h << 6) + (h >>> 2); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [−1, 1]. */
export function noise2(x, y, seed = 0) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const h = (i, j) => hash(i + 1000, j + 1000, seed) * 2 - 1;
  return (h(x0, y0) * (1 - sx) + h(x0 + 1, y0) * sx) * (1 - sy) + (h(x0, y0 + 1) * (1 - sx) + h(x0 + 1, y0 + 1) * sx) * sy;
}

export function hex(color) {
  const c = new THREE.Color(color);
  return [c.r, c.g, c.b];
}

const WHITE = [1, 1, 1];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();

export class Builder {
  constructor() { this.buckets = new Map(); }
  bucket(name) {
    let b = this.buckets.get(name);
    if (!b) { b = { p: [], n: [], uv: [], c: [] }; this.buckets.set(name, b); }
    return b;
  }
  /** Box-projected UV in world metres from the dominant axis of the normal. */
  static uvFor(p, n) {
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    if (ay >= ax && ay >= az) return [p[0] / UV, p[2] / UV];
    // Walls: run along the horizontal direction of the face so oblique walls do not stretch.
    return [(p[0] * (-n[2]) + p[2] * n[0]) / Math.hypot(n[0], n[2]) / UV, p[1] / UV];
  }
  tri(name, a, b, c, tint = WHITE, uvs = null) {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _n.crossVectors(_a, _b);
    if (_n.lengthSq() < 1e-12) return;
    _n.normalize();
    const n = [_n.x, _n.y, _n.z], k = this.bucket(name), pts = [a, b, c];
    for (let i = 0; i < 3; i++) {
      k.p.push(pts[i][0], pts[i][1], pts[i][2]); k.n.push(n[0], n[1], n[2]); k.c.push(tint[0], tint[1], tint[2]);
      const uv = uvs ? uvs[i] : Builder.uvFor(pts[i], n);
      k.uv.push(uv[0], uv[1]);
    }
  }
  /** Quad a-b-c-d counter-clockwise seen from the front. */
  quad(name, a, b, c, d, tint = WHITE, uvs = null) {
    this.tri(name, a, b, c, tint, uvs && [uvs[0], uvs[1], uvs[2]]);
    this.tri(name, a, c, d, tint, uvs && [uvs[0], uvs[2], uvs[3]]);
  }
  /** Quad with a tint per corner (smooth colour transitions on ground). Normals stay flat per triangle. */
  quadT(name, pts, tints) {
    const k = this.bucket(name);
    for (const [i, j, l] of [[0, 1, 2], [0, 2, 3]]) {
      const a = pts[i], b = pts[j], c = pts[l];
      _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _n.crossVectors(_a, _b).normalize();
      for (const v of [i, j, l]) { k.p.push(...pts[v]); k.n.push(_n.x, _n.y, _n.z); k.c.push(...tints[v]); k.uv.push(pts[v][0] / UV, pts[v][2] / UV); }
    }
  }
  /** Wall quad with a tint per corner and box-projected UVs. */
  quadV(name, pts, tints) {
    const k = this.bucket(name);
    for (const [i, j, l] of [[0, 1, 2], [0, 2, 3]]) {
      const a = pts[i], b = pts[j], c = pts[l];
      _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _n.crossVectors(_a, _b);
      if (_n.lengthSq() < 1e-12) continue;
      _n.normalize();
      const n = [_n.x, _n.y, _n.z];
      for (const v of [i, j, l]) { k.p.push(...pts[v]); k.n.push(...n); k.c.push(...tints[v]); const uv = Builder.uvFor(pts[v], n); k.uv.push(uv[0], uv[1]); }
    }
  }
  /** Quad whose front is whichever side faces up (roofs). */
  quadUp(name, a, b, c, d, tint = WHITE) {
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    if (ny >= 0) this.quad(name, a, b, c, d, tint); else this.quad(name, d, c, b, a, tint);
  }
  /** Flat polygon (ring of 3D points, convex or not, roughly planar), triangulated in its dominant plane. */
  poly(name, pts, tint = WHITE, flip = false) {
    if (pts.length < 3) return;
    // Newell normal picks the projection plane.
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]);
    }
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const proj = ay >= ax && ay >= az ? p => new THREE.Vector2(p[0], p[2]) : ax >= az ? p => new THREE.Vector2(p[1], p[2]) : p => new THREE.Vector2(p[0], p[1]);
    const tris = THREE.ShapeUtils.triangulateShape(pts.map(proj), []);
    for (const [i, j, k] of tris) {
      // Keep the winding of the input ring.
      const a = pts[i], b = pts[j], c = pts[k];
      _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _n.crossVectors(_a, _b);
      const same = _n.x * nx + _n.y * ny + _n.z * nz > 0;
      if (same !== flip) this.tri(name, a, b, c, tint); else this.tri(name, a, c, b, tint);
    }
  }
  /** Any THREE geometry, keeping its own (smooth) normals. UVs are box-projected unless `keepUV`. */
  geo(name, geometry, matrix = null, tint = WHITE, keepUV = false) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    const k = this.bucket(name), p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i += 3) {
      // Face normal for the projection keeps one triangle on one side of the box mapping.
      const A = [p.getX(i), p.getY(i), p.getZ(i)], B = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)], C = [p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)];
      _a.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); _b.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]); _n.crossVectors(_a, _b).normalize();
      const fn = [_n.x, _n.y, _n.z];
      [A, B, C].forEach((P, j) => {
        k.p.push(P[0], P[1], P[2]);
        k.n.push(n.getX(i + j), n.getY(i + j), n.getZ(i + j));
        k.c.push(tint[0], tint[1], tint[2]);
        const t = keepUV && uv ? [uv.getX(i + j), uv.getY(i + j)] : Builder.uvFor(P, fn);
        k.uv.push(t[0], t[1]);
      });
    }
    g.dispose(); if (g !== geometry) geometry.dispose();
  }
  /** Box centred at (cx, cy, cz), turned by yaw (degrees, about +y). */
  box(name, cx, cy, cz, sx, sy, sz, yawDeg = 0, tint = WHITE) {
    const m = new THREE.Matrix4().makeRotationY(yawDeg * RAD).setPosition(cx, cy, cz);
    this.geo(name, new THREE.BoxGeometry(sx, sy, sz), m, tint);
  }
  /** Vertical cylinder / cone / prism; smooth unless `flat`. */
  cyl(name, cx, cy, cz, rTop, rBottom, h, seg = 16, tint = WHITE, yawDeg = 0, open = false) {
    const m = new THREE.Matrix4().makeRotationY(yawDeg * RAD).setPosition(cx, cy, cz);
    this.geo(name, new THREE.CylinderGeometry(rTop, rBottom, h, seg, 1, open), m, tint);
  }
  /** Walls of a prism over an (x, z) ring between two heights, facing outwards whatever the ring's winding. */
  walls(name, ring, y0, y1, tint = WHITE) {
    const ccw = signedArea(ring) > 0;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      const [a, b] = ccw ? [q, p] : [p, q];
      this.quad(name, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], tint);
    }
  }
  /** Horizontal cap over an (x, z) ring. */
  cap(name, ring, y, tint = WHITE, down = false) {
    const pts = ring.map(p => [p[0], y, p[1]]);
    // (x, z) rings with positive shoelace area have a downward Newell normal in (x, y, z).
    this.poly(name, pts, tint, (signedArea(ring) > 0) !== down);
  }
  prism(wall, top, ring, y0, y1, tint = WHITE, topTint = tint) {
    this.walls(wall, ring, y0, y1, tint);
    this.cap(top, ring, y1, topTint);
  }
  /** One mesh per material name. */
  meshes(materials) {
    const out = [];
    for (const [name, b] of this.buckets) {
      if (!b.p.length) continue;
      const material = materials[name];
      if (!material) throw new Error(`kit: unknown material ${name}`);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
      const mesh = new THREE.Mesh(g, material);
      mesh.name = name;
      out.push(mesh);
    }
    return out;
  }
  triangles() { let n = 0; for (const b of this.buckets.values()) n += b.p.length / 9; return n; }
}

export function signedArea(ring) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) { const [x1, z1] = ring[i], [x2, z2] = ring[(i + 1) % ring.length]; s += x1 * z2 - x2 * z1; }
  return s / 2;
}

export function pointInRing([x, z], ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** Sutherland–Hodgman clip of a ring by the half-plane f(p) >= 0. */
export function clipRing(ring, f) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], fp = f(p), fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}

/** Drops vertices closer than `tol` to the line through their neighbours, and near-duplicates. */
export function simplifyRing(ring, tol = 0.6) {
  let r = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
  for (let pass = 0; pass < 4; pass++) {
    const out = [];
    for (let i = 0; i < r.length; i++) {
      const a = r[(i - 1 + r.length) % r.length], p = r[i], b = r[(i + 1) % r.length];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      const d = Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / l;
      if (d > tol || r.length - (i - out.length) <= 4) out.push(p);
    }
    if (out.length === r.length || out.length < 4) break;
    r = out;
  }
  return r;
}

/** Inward offset along vertex bisectors (small distances). */
export function insetRing(ring, d) {
  const sign = signedArea(ring) > 0 ? 1 : -1;
  return ring.map((p, i) => {
    const prev = ring[(i - 1 + ring.length) % ring.length], next = ring[(i + 1) % ring.length];
    const e1 = [p[0] - prev[0], p[1] - prev[1]], e2 = [next[0] - p[0], next[1] - p[1]];
    const l1 = Math.hypot(e1[0], e1[1]) || 1, l2 = Math.hypot(e2[0], e2[1]) || 1;
    const n1 = [-e1[1] / l1 * sign, e1[0] / l1 * sign], n2 = [-e2[1] / l2 * sign, e2[0] / l2 * sign];
    const bis = [n1[0] + n2[0], n1[1] + n2[1]], bl = Math.hypot(bis[0], bis[1]) || 1;
    const cos = Math.max(0.4, (bis[0] * n1[0] + bis[1] * n1[1]) / bl);
    return [p[0] + bis[0] / bl * d / cos, p[1] + bis[1] / bl * d / cos];
  });
}

export function rectRing(cx, cz, w, d, yawDeg = 0) {
  const c = Math.cos(yawDeg * RAD), s = Math.sin(yawDeg * RAD);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, z]) => [cx + x * c + z * s, cz - x * s + z * c]);
}

export function ringBounds(ring) {
  const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

export function centroid(ring) {
  return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
}

/** Arc-length frame along a polyline: x along, z to the right of travel (south for a west → east line). */
export function axisFrame(axis) {
  const cum = [0];
  for (let i = 1; i < axis.length; i++) cum.push(cum[i - 1] + Math.hypot(axis[i][0] - axis[i - 1][0], axis[i][1] - axis[i - 1][1]));
  const length = cum.at(-1);
  const locate = s => {
    const c = Math.min(Math.max(s, 0), length);
    let i = 0;
    while (i < axis.length - 2 && cum[i + 1] < c) i++;
    return { i, t: (c - cum[i]) / Math.max(cum[i + 1] - cum[i], 1e-9), over: s - c };
  };
  const seg = i => { const a = axis[i], b = axis[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  function tangent(s) {
    const { i, t } = locate(s), here = seg(i);
    const other = t < 0.5 ? (i > 0 ? seg(i - 1) : here) : (i < axis.length - 2 ? seg(i + 1) : here);
    const w = t < 0.5 ? 0.5 - t : t - 0.5;
    const x = here[0] * (1 - w) + other[0] * w, z = here[1] * (1 - w) + other[1] * w, l = Math.hypot(x, z);
    return [x / l, z / l];
  }
  function point(s) {
    const { i, t, over } = locate(s), a = axis[i], b = axis[i + 1];
    const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (over) { const tg = seg(i); p[0] += tg[0] * over; p[1] += tg[1] * over; }
    return p;
  }
  const south = s => { const [tx, tz] = tangent(s); return [-tz, tx]; };
  const world = (x, y, z) => { const p = point(x), n = south(x); return [p[0] + n[0] * z, y, p[1] + n[1] * z]; };
  /** Bends a geometry authored in (along, up, across) into the world; normals follow. */
  function bend(geometry) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const [wx, wy, wz] = world(x, y, z);
      pos.setXYZ(i, wx, wy, wz);
      if (nor) {
        const t = tangent(x), n = south(x), nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
        nor.setXYZ(i, t[0] * nx + n[0] * nz, ny, t[1] * nx + n[1] * nz);
      }
    }
    return g;
  }
  return { length, point, tangent, south, world, bend };
}

/** Catmull-Rom resample of a polyline to roughly `step` metres. */
export function smoothLine(points, step = 2) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal');
  const n = Math.max(8, Math.ceil(curve.getLength() / step));
  return curve.getSpacedPoints(n).map(v => [v.x, v.z]);
}
