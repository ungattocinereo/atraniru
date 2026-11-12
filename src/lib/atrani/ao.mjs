// Baked ambient occlusion for the raster pass: per-vertex hemisphere rays against a BVH of the static scene.
// Pure (three core + three-mesh-bvh, no DOM) so it runs in a worker and under node:test.
import { BufferGeometry, BufferAttribute, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

/** `n` cosine-weighted directions over the +z hemisphere (Hammersley points), deterministic. */
export function aoDirections(n = 16) {
  const dirs = [];
  for (let i = 0; i < n; i++) {
    let bits = i, inv = 0, f = 0.5;
    while (bits) { if (bits & 1) inv += f; bits >>= 1; f /= 2; }
    const u = (i + 0.5) / n, v = inv;
    const r = Math.sqrt(u), phi = 2 * Math.PI * v;
    dirs.push([r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(Math.max(0, 1 - u))]);
  }
  return dirs;
}

/**
 * A baker over one set of occluders (non-indexed triangle positions, xyz × 3 per triangle).
 *  - vertices(points, normals): AO in [minAO, 1] per sample; 1 = open sky, each hit weighted by (1 − distance / maxDistance).
 *  - probes(points): AO of the nearest occluder surface, sampled just off it — for small details that sit on a wall or floor.
 */
export function createAOBaker(occluders, { rays = 16, maxDistance = 8, minAO = 0.2, bias = 0.03 } = {}) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(occluders, 3));
  const bvh = new MeshBVH(geometry, { targetLeafSize: 8 });
  const dirs = aoDirections(rays);
  const ray = new Ray(), n = new Vector3(), t = new Vector3(), b = new Vector3(), d = new Vector3();

  function sample(px, py, pz, nx, ny, nz, seed) {
    n.set(nx, ny, nz);
    if (n.lengthSq() < 1e-8) n.set(0, 1, 0);
    n.normalize();
    // Tangent frame with a per-sample rotation so neighbouring vertices do not share the same ray pattern.
    t.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize();
    b.crossVectors(n, t);
    const spin = ((Math.imul(seed + 1, 2654435761) >>> 0) / 4294967296) * Math.PI * 2, cs = Math.cos(spin), sn = Math.sin(spin);
    ray.origin.set(px + n.x * bias, py + n.y * bias, pz + n.z * bias);
    let occlusion = 0;
    for (const [lx, ly, lz] of dirs) {
      const x = lx * cs - ly * sn, y = lx * sn + ly * cs;
      d.set(t.x * x + b.x * y + n.x * lz, t.y * x + b.y * y + n.y * lz, t.z * x + b.z * y + n.z * lz);
      ray.direction.copy(d);
      const hit = bvh.raycastFirst(ray, DoubleSide, 0, maxDistance);
      if (hit) occlusion += 1 - hit.distance / maxDistance;
    }
    return Math.max(minAO, 1 - occlusion / dirs.length);
  }

  function vertices(points, normals) {
    const count = points.length / 3, out = new Float32Array(count), cache = new Map();
    for (let i = 0; i < count; i++) {
      const px = points[i * 3], py = points[i * 3 + 1], pz = points[i * 3 + 2];
      const nx = normals[i * 3], ny = normals[i * 3 + 1], nz = normals[i * 3 + 2];
      const key = `${Math.round(px * 50)},${Math.round(py * 50)},${Math.round(pz * 50)},${Math.round(nx * 20)},${Math.round(ny * 20)},${Math.round(nz * 20)}`;
      let ao = cache.get(key);
      if (ao === undefined) { ao = sample(px, py, pz, nx, ny, nz, i); cache.set(key, ao); }
      out[i] = ao;
    }
    return out;
  }

  const target = {}, probe = new Vector3(), tri = [new Vector3(), new Vector3(), new Vector3()], e1 = new Vector3(), e2 = new Vector3();
  function probes(points) {
    const count = points.length / 3, out = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      probe.set(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
      const hit = bvh.closestPointToPoint(probe, target, 0, maxDistance);
      if (!hit) { out[i] = 1; continue; }
      const p = target.point;
      let nx = probe.x - p.x, ny = probe.y - p.y, nz = probe.z - p.z;
      if (Math.hypot(nx, ny, nz) < 1e-4) {
        for (let k = 0; k < 3; k++) tri[k].fromArray(occluders, (target.faceIndex * 3 + k) * 3);
        e1.subVectors(tri[1], tri[0]); e2.subVectors(tri[2], tri[0]); e1.cross(e2);
        nx = e1.x; ny = e1.y; nz = e1.z;
      }
      out[i] = sample(p.x, p.y, p.z, nx, ny, nz, i);
    }
    return out;
  }

  return { vertices, probes, dispose: () => geometry.dispose() };
}

/** One-shot per-vertex AO (see createAOBaker). */
export function bakeAO(occluders, points, normals, options) {
  const baker = createAOBaker(occluders, options);
  const out = baker.vertices(points, normals);
  baker.dispose();
  return out;
}
