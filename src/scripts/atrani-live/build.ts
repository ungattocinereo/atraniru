import * as T from 'three';

/** Linear RGB triple. */
export type RGB = readonly [number, number, number];
export type P3 = readonly [number, number, number];

const scratch = new T.Color();
export function rgb(hex: string, k = 1): RGB {
  scratch.set(hex);
  return [scratch.r * k, scratch.g * k, scratch.b * k];
}
export const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Deterministic generator: the town is the same on every visit. */
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Growable triangle soup: position, normal, colour per vertex. */
export class Buf {
  p = new Float32Array(3 * 8192);
  n = new Float32Array(3 * 8192);
  c = new Float32Array(3 * 8192);
  len = 0;

  private grow() {
    const size = this.p.length * 2;
    for (const key of ['p', 'n', 'c'] as const) {
      const next = new Float32Array(size);
      next.set(this[key]);
      this[key] = next;
    }
  }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, col: RGB) {
    if (this.len + 3 > this.p.length) this.grow();
    const i = this.len;
    this.p[i] = x; this.p[i + 1] = y; this.p[i + 2] = z;
    this.n[i] = nx; this.n[i + 1] = ny; this.n[i + 2] = nz;
    this.c[i] = col[0]; this.c[i + 1] = col[1]; this.c[i + 2] = col[2];
    this.len += 3;
  }

  get triangles() { return this.len / 9; }

  geometry(extra?: Record<string, Float32Array>) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(this.p.slice(0, this.len), 3));
    g.setAttribute('normal', new T.BufferAttribute(this.n.slice(0, this.len), 3));
    g.setAttribute('color', new T.BufferAttribute(this.c.slice(0, this.len), 3));
    if (extra) for (const [name, array] of Object.entries(extra)) g.setAttribute(name, new T.BufferAttribute(array, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Box face mask bits. */
export const PX = 1, NX = 2, PY = 4, NY = 8, PZ = 16, NZ = 32, SIDES = PX | NX | PZ | NZ, ALL = 63;

/**
 * Writes primitives into buffers through a matrix stack.
 * Matrices are rotation, translation and uniform scale only, so normals transform with the same rotation.
 */
export class Builder {
  m = new T.Matrix4();
  private stack: T.Matrix4[] = [];

  push(m: T.Matrix4) { this.stack.push(this.m.clone()); this.m.multiply(m); }
  pop() { this.m = this.stack.pop()!; }

  /** Local frame at (x, y, z) turned by `rot` radians around the vertical axis. */
  at(x: number, y: number, z: number, rot = 0, scale = 1) {
    const m = new T.Matrix4().makeRotationY(rot);
    if (scale !== 1) m.scale(new T.Vector3(scale, scale, scale));
    this.push(m.setPosition(x, y, z));
  }

  /**
   * Facade frame along a plan segment: +x runs from (x0,z0) to (x1,z1), +y is up,
   * +z points out of the wall (to the right of the direction of travel). Returns the wall length.
   */
  wallFrame(x0: number, z0: number, x1: number, z1: number, y = 0) {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const ux = (x1 - x0) / length, uz = (z1 - z0) / length;
    const m = new T.Matrix4().set(
      ux, 0, -uz, x0,
      0, 1, 0, y,
      uz, 0, ux, z0,
      0, 0, 0, 1,
    );
    this.push(m);
    return length;
  }

  private tp(p: P3): [number, number, number] {
    const e = this.m.elements;
    return [
      e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12],
      e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13],
      e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14],
    ];
  }

  private tn(n: P3): [number, number, number] {
    const e = this.m.elements;
    const x = e[0] * n[0] + e[4] * n[1] + e[8] * n[2], y = e[1] * n[0] + e[5] * n[1] + e[9] * n[2], z = e[2] * n[0] + e[6] * n[1] + e[10] * n[2];
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  /** Flat triangle, counter-clockwise seen from outside. */
  tri(buf: Buf, a: P3, b: P3, c: P3, ca: RGB, cb: RGB = ca, cc: RGB = ca) {
    const A = this.tp(a), B = this.tp(b), C = this.tp(c);
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    buf.vert(A[0], A[1], A[2], nx, ny, nz, ca);
    buf.vert(B[0], B[1], B[2], nx, ny, nz, cb);
    buf.vert(C[0], C[1], C[2], nx, ny, nz, cc);
  }

  /** Smooth triangle with explicit normals. */
  triN(buf: Buf, a: P3, b: P3, c: P3, na: P3, nb: P3, nc: P3, ca: RGB, cb: RGB = ca, cc: RGB = ca) {
    const A = this.tp(a), B = this.tp(b), C = this.tp(c);
    const NA = this.tn(na), NB = this.tn(nb), NC = this.tn(nc);
    buf.vert(A[0], A[1], A[2], NA[0], NA[1], NA[2], ca);
    buf.vert(B[0], B[1], B[2], NB[0], NB[1], NB[2], cb);
    buf.vert(C[0], C[1], C[2], NC[0], NC[1], NC[2], cc);
  }

  quad(buf: Buf, a: P3, b: P3, c: P3, d: P3, ca: RGB, cb: RGB = ca, cc: RGB = ca, cd: RGB = ca) {
    this.tri(buf, a, b, c, ca, cb, cc);
    this.tri(buf, a, c, d, ca, cc, cd);
  }

  /**
   * Axis-aligned box in the current frame. `shade` darkens the bottom edge of the side faces,
   * which reads as grime and contact shadow on walls.
   */
  box(buf: Buf, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, col: RGB, faces = ALL, shade = 0, top: RGB = col) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    const lo = shade ? mul(col, 1 - shade) : col;
    if (faces & PX) this.quad(buf, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], lo, lo, col, col);
    if (faces & NX) this.quad(buf, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], lo, lo, col, col);
    if (faces & PY) this.quad(buf, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top);
    if (faces & NY) this.quad(buf, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], lo);
    if (faces & PZ) this.quad(buf, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], lo, lo, col, col);
    if (faces & NZ) this.quad(buf, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], lo, lo, col, col);
  }

  /** Vertical wall over a plan segment; faces to the right of the direction of travel. */
  wall(buf: Buf, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, col: RGB, shade = 0) {
    const lo = shade ? mul(col, 1 - shade) : col;
    this.quad(buf, [x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], lo, lo, col, col);
  }

  /** Cylinder or cone frustum around the vertical axis. */
  cyl(buf: Buf, cx: number, y0: number, y1: number, cz: number, r0: number, r1: number, seg: number, col: RGB, cap = true, shade = 0, smooth = true) {
    const lo = shade ? mul(col, 1 - shade) : col;
    const slope = (r0 - r1) / (y1 - y0 || 1);
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const A: P3 = [cx + c0 * r0, y0, cz - s0 * r0], B: P3 = [cx + c1 * r0, y0, cz - s1 * r0];
      const C: P3 = [cx + c1 * r1, y1, cz - s1 * r1], D: P3 = [cx + c0 * r1, y1, cz - s0 * r1];
      if (smooth) {
        const n0: P3 = [c0, slope, -s0], n1: P3 = [c1, slope, -s1];
        this.triN(buf, A, B, C, n0, n1, n1, lo, lo, col);
        if (r1 > 0) this.triN(buf, A, C, D, n0, n1, n0, lo, col, col);
      } else {
        this.tri(buf, A, B, C, lo, lo, col);
        if (r1 > 0) this.tri(buf, A, C, D, lo, col, col);
      }
      if (cap && r1 > 0) this.tri(buf, [cx, y1, cz], D, C, col);
    }
  }

  /** Dome: a vertically scaled sphere cap. `paint` picks the colour of each tile. */
  dome(buf: Buf, cx: number, cy: number, cz: number, r: number, height: number, seg: number, rings: number, paint: (i: number, j: number) => RGB) {
    const point = (i: number, j: number): [P3, P3] => {
      const a = (i / seg) * Math.PI * 2, b = (j / rings) * Math.PI * 0.5;
      const cr = Math.cos(b), sr = Math.sin(b);
      const pos: P3 = [cx + Math.cos(a) * cr * r, cy + sr * height, cz - Math.sin(a) * cr * r];
      const nor: P3 = [Math.cos(a) * cr * height, sr * r, -Math.sin(a) * cr * height];
      const l = Math.hypot(nor[0], nor[1], nor[2]) || 1;
      return [pos, [nor[0] / l, nor[1] / l, nor[2] / l]];
    };
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const [a, na] = point(i, j), [b, nb] = point(i + 1, j), [c, nc] = point(i + 1, j + 1), [d, nd] = point(i, j + 1);
      const col = paint(i, j);
      this.triN(buf, a, b, c, na, nb, nc, col);
      if (j < rings - 1) this.triN(buf, a, c, d, na, nc, nd, col);
    }
  }

  /** Gable roof over a rectangle centred at (cx, cz); the ridge runs along x when `alongX`. */
  gable(buf: Buf, cx: number, y: number, cz: number, sx: number, sz: number, rise: number, col: RGB, wallCol: RGB, alongX = true) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, z0 = cz - sz / 2, z1 = cz + sz / 2, lo = mul(col, 0.86);
    if (alongX) {
      this.quad(buf, [x0, y, z1], [x1, y, z1], [x1, y + rise, cz], [x0, y + rise, cz], lo, lo, col, col);
      this.quad(buf, [x1, y, z0], [x0, y, z0], [x0, y + rise, cz], [x1, y + rise, cz], lo, lo, col, col);
      this.tri(buf, [x1, y, z1], [x1, y, z0], [x1, y + rise, cz], wallCol);
      this.tri(buf, [x0, y, z0], [x0, y, z1], [x0, y + rise, cz], wallCol);
    } else {
      this.quad(buf, [x1, y, z1], [x1, y, z0], [cx, y + rise, z0], [cx, y + rise, z1], lo, lo, col, col);
      this.quad(buf, [x0, y, z0], [x0, y, z1], [cx, y + rise, z1], [cx, y + rise, z0], lo, lo, col, col);
      this.tri(buf, [x0, y, z1], [x1, y, z1], [cx, y + rise, z1], wallCol);
      this.tri(buf, [x1, y, z0], [x0, y, z0], [cx, y + rise, z0], wallCol);
    }
  }

  /** Four-sided hip (pyramid) roof. */
  hip(buf: Buf, cx: number, y: number, cz: number, sx: number, sz: number, rise: number, col: RGB) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, z0 = cz - sz / 2, z1 = cz + sz / 2, top: P3 = [cx, y + rise, cz], lo = mul(col, 0.86);
    this.tri(buf, [x0, y, z1], [x1, y, z1], top, lo, lo, col);
    this.tri(buf, [x1, y, z1], [x1, y, z0], top, lo, lo, col);
    this.tri(buf, [x1, y, z0], [x0, y, z0], top, lo, lo, col);
    this.tri(buf, [x0, y, z0], [x0, y, z1], top, lo, lo, col);
  }
}
