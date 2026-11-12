// Decodes the packed terrain heightfield (Uint16 LE rows from the north-west corner) and samples it bilinearly.

/** @returns {{ meta: object, sample(x: number, z: number): number, normal(x: number, z: number): [number, number, number] }} */
export function decodeTerrain(meta, buffer) {
  const { width, height, cell, originX, originZ, minY, maxY } = meta;
  const expected = width * height * 2;
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < expected) {
    throw new Error(`terrain: expected ${expected} bytes for ${width}×${height}, got ${buffer?.byteLength ?? 0}`);
  }
  const view = new DataView(buffer);
  const heights = new Float32Array(width * height);
  const scale = (maxY - minY) / 65535;
  for (let k = 0; k < heights.length; k++) heights[k] = minY + view.getUint16(k * 2, true) * scale;

  const at = (i, j) => heights[j * width + i];
  function sample(x, z) {
    const fx = Math.min(Math.max((x - originX) / cell, 0), width - 1);
    const fz = Math.min(Math.max((z - originZ) / cell, 0), height - 1);
    const i = Math.min(Math.floor(fx), width - 2), j = Math.min(Math.floor(fz), height - 2);
    const tx = fx - i, tz = fz - j;
    const top = at(i, j) * (1 - tx) + at(i + 1, j) * tx;
    const bottom = at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx;
    return top * (1 - tz) + bottom * tz;
  }
  function normal(x, z) {
    const d = cell;
    const dx = (sample(x + d, z) - sample(x - d, z)) / (2 * d);
    const dz = (sample(x, z + d) - sample(x, z - d)) / (2 * d);
    const len = Math.hypot(dx, 1, dz);
    return [-dx / len, 1 / len, -dz / len];
  }
  return { meta, sample, normal };
}
