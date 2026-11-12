// Arc-length frame along a polyline (the road axis): local X = distance along, Y = up, Z = offset to the south side.
import * as THREE from 'three/webgpu';
import type { XZ } from '../data';

export interface AxisFrame {
  length: number;
  point(s: number): XZ;
  tangent(s: number): XZ;
  /** Unit normal pointing to the sea side (right of a west→east axis, roughly +z). */
  south(s: number): XZ;
  world(x: number, y: number, z: number): [number, number, number];
  bend(geometry: THREE.BufferGeometry): THREE.BufferGeometry;
}

export function axisFrame(axis: XZ[]): AxisFrame {
  const cum = [0];
  for (let i = 1; i < axis.length; i++) cum.push(cum[i - 1] + Math.hypot(axis[i][0] - axis[i - 1][0], axis[i][1] - axis[i - 1][1]));
  const length = cum.at(-1)!;
  const locate = (s: number) => {
    const c = Math.min(Math.max(s, 0), length);
    let i = 0;
    while (i < axis.length - 2 && cum[i + 1] < c) i++;
    return { i, t: (c - cum[i]) / Math.max(cum[i + 1] - cum[i], 1e-9), over: s - c };
  };
  const segTangent = (i: number): XZ => {
    const a = axis[i], b = axis[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  // Tangents blended between neighbouring segments keep bent geometry smooth at polyline joints.
  function tangent(s: number): XZ {
    const { i, t } = locate(s);
    const here = segTangent(i);
    const other = t < 0.5 ? (i > 0 ? segTangent(i - 1) : here) : (i < axis.length - 2 ? segTangent(i + 1) : here);
    const w = t < 0.5 ? 0.5 - t : t - 0.5;
    const x = here[0] * (1 - w) + other[0] * w, z = here[1] * (1 - w) + other[1] * w, l = Math.hypot(x, z);
    return [x / l, z / l];
  }
  function point(s: number): XZ {
    const { i, t, over } = locate(s);
    const a = axis[i], b = axis[i + 1];
    const p: XZ = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (over) { const tg = segTangent(i); p[0] += tg[0] * over; p[1] += tg[1] * over; }
    return p;
  }
  const south = (s: number): XZ => { const [tx, tz] = tangent(s); return [-tz, tx]; };
  function world(x: number, y: number, z: number): [number, number, number] {
    const p = point(x), n = south(x);
    return [p[0] + n[0] * z, y, p[1] + n[1] * z];
  }
  function bend(geometry: THREE.BufferGeometry) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const [wx, wy, wz] = world(x, y, z);
      pos.setXYZ(i, wx, wy, wz);
      if (nor) {
        const t = tangent(x), n = south(x);
        const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
        nor.setXYZ(i, t[0] * nx + n[0] * nz, ny, t[1] * nx + n[1] * nz);
      }
    }
    pos.needsUpdate = true;
    if (nor) nor.needsUpdate = true;
    return g;
  }
  return { length, point, tangent, south, world, bend };
}
