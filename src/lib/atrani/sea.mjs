// The sea patch in front of Atrani: swells (shared by the GPU displacement, the boat and the path-trace freeze),
// the graded grid and the soft outer fade. Local metres: +x east, +z south (out to sea), y up.

/** The miniature's sea lived at 1/5 scale; its three swells are reused at real size. */
export const SWELL_SCALE = 5;
// Copied from src/scripts/atrani-3d/water.ts (not exported there), converted to metres: wave vectors ÷5, amplitude ×5.
const MINI_SWELLS = [
  { x: 0.54, z: 1.05, amplitude: 0.043, speed: -0.68, phase: 0 },
  { x: -1.20, z: 0.72, amplitude: 0.024, speed: -0.83, phase: 1.7 },
  { x: 0.45, z: 2.40, amplitude: 0.012, speed: -1.01, phase: 0.3 },
];
export const SWELLS = Object.freeze(MINI_SWELLS.map(w => Object.freeze({
  kx: w.x / SWELL_SCALE, kz: w.z / SWELL_SCALE, amplitude: w.amplitude * SWELL_SCALE, speed: w.speed, phase: w.phase,
})));

/** Height and surface slopes (dh/dx, dh/dz) of the swells at (x, z) and time t in seconds. */
export function waveAt(x, z, t) {
  let height = 0, dx = 0, dz = 0;
  for (const w of SWELLS) {
    const phase = x * w.kx + z * w.kz + t * w.speed + w.phase;
    height += Math.sin(phase) * w.amplitude;
    const g = Math.cos(phase) * w.amplitude;
    dx += g * w.kx; dz += g * w.kz;
  }
  return { height, dx, dz };
}

/** Coordinates from `from` outwards over `span` m: steps grow 1 → `far` m, rescaled to land exactly on `span`. */
function graded(span, near, far) {
  const steps = [];
  let sum = 0;
  for (let k = 1; ; k++) {
    const s = Math.min(far, near + 0.5 * k);
    if (sum + s > span && steps.length) {
      // Keep whichever count lands closer, then stretch or squeeze to fit.
      if (sum + s - span < span - sum) { steps.push(s); sum += s; }
      break;
    }
    steps.push(s); sum += s;
  }
  const scale = span / sum;
  return steps.map(s => s * scale);
}

/**
 * Grid from just behind the shoreline to 90 m beyond its southernmost point, 30 m wider than the plate on each side.
 * 1 m cells over the plate width and within 10 m of the shore band, growing to 4 m at the outer edges.
 */
export function buildSeaGrid({ plateMinX, plateMaxX, shoreMinZ, shoreMaxZ, depth = 90, sideMargin = 30, near = 1, far = 4 }) {
  const fine = (a, b) => { const n = Math.ceil(b - a - 1e-9); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); };
  const xsMid = fine(plateMinX, plateMaxX);
  let x = plateMinX; const west = graded(sideMargin, near, far).map(s => (x -= s));
  x = plateMaxX; const east = graded(sideMargin, near, far).map(s => (x += s));
  const xs = [...west.reverse(), ...xsMid, ...east];
  xs[0] = plateMinX - sideMargin; xs[xs.length - 1] = plateMaxX + sideMargin; // no float drift at the edges
  const minZ = shoreMinZ - 2, fineEnd = shoreMaxZ + 10, maxZ = shoreMaxZ + depth;
  let z = fineEnd; const zs = [...fine(minZ, fineEnd), ...graded(maxZ - fineEnd, near, far).map(s => (z += s))];
  zs[zs.length - 1] = maxZ;
  const positions = new Float32Array(xs.length * zs.length * 3);
  zs.forEach((zv, j) => xs.forEach((xv, i) => { const o = (j * xs.length + i) * 3; positions[o] = xv; positions[o + 1] = 0; positions[o + 2] = zv; }));
  const index = new Uint32Array((xs.length - 1) * (zs.length - 1) * 6);
  let k = 0;
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    const a = j * xs.length + i, b = a + 1, c = a + xs.length, d = c + 1;
    // Counter-clockwise seen from +y (x east, z south).
    index.set([a, c, b, b, c, d], k); k += 6;
  }
  return { positions, index, bounds: { minX: xs[0], maxX: xs.at(-1), minZ, maxZ: zs.at(-1) } };
}

const smooth = (e0, e1, v) => { const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
/** 1 inside, 0 at the west, east and seaward edges over `width` m; the shore side is cut by the land instead. */
export function seaEdgeFade(x, z, bounds, width = 35) {
  return smooth(bounds.minX, bounds.minX + width, x) * smooth(bounds.maxX, bounds.maxX - width, x) * smooth(bounds.maxZ, bounds.maxZ - width, z);
}
