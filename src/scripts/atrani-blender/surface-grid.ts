// ---------------------------------------------------------------------------------------------
// Vertical-ray triangle grid: top surfaces under a point, for road heights and gull perches.

export type TriGrid = { x0: number; z0: number; cell: number; nx: number; nz: number; cells: Array<number[] | undefined>; tri: Float32Array };

// pos: world-space xyz, index: optional triangle index list.
export function buildTriGrid(pos: ArrayLike<number>, index: ArrayLike<number> | null, bounds: [number, number, number, number], cell = 6): TriGrid {
  const [x0, z0, x1, z1] = bounds;
  const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell);
  const cells: Array<number[] | undefined> = new Array(nx * nz);
  const triCount = index ? Math.floor(index.length / 3) : Math.floor(pos.length / 9);
  const keep: number[] = [];
  for (let t = 0; t < triCount; t++) {
    const a = index ? index[t * 3] : t * 3, b = index ? index[t * 3 + 1] : t * 3 + 1, c = index ? index[t * 3 + 2] : t * 3 + 2;
    const ax = pos[a * 3], az = pos[a * 3 + 2], bx = pos[b * 3], bz = pos[b * 3 + 2], cx = pos[c * 3], cz = pos[c * 3 + 2];
    const minx = Math.min(ax, bx, cx), maxx = Math.max(ax, bx, cx), minz = Math.min(az, bz, cz), maxz = Math.max(az, bz, cz);
    if (maxx < x0 || minx > x1 || maxz < z0 || minz > z1) continue;
    const id = keep.length / 9;
    keep.push(ax, pos[a * 3 + 1], az, bx, pos[b * 3 + 1], bz, cx, pos[c * 3 + 1], cz);
    const i0 = Math.max(0, Math.floor((minx - x0) / cell)), i1 = Math.min(nx - 1, Math.floor((maxx - x0) / cell));
    const j0 = Math.max(0, Math.floor((minz - z0) / cell)), j1 = Math.min(nz - 1, Math.floor((maxz - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) (cells[j * nx + i] ??= []).push(id);
  }
  return { x0, z0, cell, nx, nz, cells, tri: Float32Array.from(keep) };
}

// Heights of every triangle above (x, z), highest first.
export function hitsDown(g: TriGrid, x: number, z: number): number[] {
  const i = Math.floor((x - g.x0) / g.cell), j = Math.floor((z - g.z0) / g.cell);
  if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return [];
  const list = g.cells[j * g.nx + i];
  if (!list) return [];
  const out: number[] = [];
  const T = g.tri;
  for (const id of list) {
    const o = id * 9;
    const ax = T[o], ay = T[o + 1], az = T[o + 2], bx = T[o + 3], by = T[o + 4], bz = T[o + 5], cx = T[o + 6], cy = T[o + 7], cz = T[o + 8];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-9) continue;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    const l3 = 1 - l1 - l2;
    if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
    out.push(l1 * ay + l2 * by + l3 * cy);
  }
  return out.sort((p, q) => q - p);
}
