import * as THREE from 'three';
import { mulberry32 } from './volley';

// Shared by the `?wc=jp` atmosphere (mist, paint bloom, sea touches): one small texture of wash shapes made at start,
// the pastel palette, and the bits of GLSL the sprites share. Every sprite is a quad that stands at a fixed place and
// angle in the world, and its texture is fixed to the quad: nothing is looked up by screen position, so nothing swims
// when the camera turns.

// Pastels of the concept sheet (docs/concepts/hero-jp/concept-sumie.jpg), display colours. No brown.
export const JP = {
  paper: '#FBF8F1',
  ink: '#9FB0A6',        // grey-green wash of the far hills
  inkDeep: '#6F8580',
  blue: '#8FB8DE', red: '#E8867C', yellow: '#F3D67A', white: '#F8F4EA', mint: '#9ED3C5', pink: '#F2B3C6',
  coral: '#EF6F5E', teal: '#74C4BF', gold: '#F4C955', rose: '#F3A6BF', sage: '#A9C9A4',
  gull: '#5E666C',
} as const;

// Display colour as the shaders want it (they square it themselves): plain 0..1 numbers of the hex.
export function display(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}
// The toy shaders (cars, boats, umbrellas) work in linear light.
export const linear = (hex: string) => new THREE.Color(hex);

const CELL = 128, GRID = 2;

// Four wash shapes in one 256 px texture. R: a field that is 1 in the middle of the wash and falls to 0 at its ragged
// border (a threshold on it gives the outline, and a moving threshold makes the wash spread). G: broad streaks.
export function createWashTexture(): THREE.DataTexture {
  const size = CELL * GRID, data = new Uint8Array(size * size * 4);
  const rnd = mulberry32(2026);
  const lattice = new Float32Array(64 * 64);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rnd();
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const at = (a: number, b: number) => lattice[(b & 63) * 64 + (a & 63)];
    const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * fx, low = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * fx;
    return top + (low - top) * fy;
  };
  const fbm = (x: number, y: number) => 0.5 * noise(x, y) + 0.27 * noise(x * 2.1 + 9, y * 2.1 + 4) + 0.15 * noise(x * 4.3 + 2, y * 4.3 + 7) + 0.08 * noise(x * 8.9, y * 8.9 + 1);
  const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let cell = 0; cell < GRID * GRID; cell++) {
    const ox = (cell % GRID) * CELL, oy = Math.floor(cell / GRID) * CELL, seed = 11.3 * cell + 3;
    // Three lobes per wash, so that a shape is a cloud and not a disc.
    const lobes = [0, 1, 2].map(() => [(rnd() - 0.5) * 0.7, (rnd() - 0.5) * 0.5, 0.55 + rnd() * 0.3]);
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
      const x = (i + 0.5) / CELL * 2 - 1, y = (j + 0.5) / CELL * 2 - 1;
      let body = 0;
      for (const [lx, ly, lr] of lobes) body = Math.max(body, 1 - Math.hypot(x - lx, (y - ly) * 1.15) / lr);
      const ragged = body + 0.62 * (fbm(x * 2.6 + seed, y * 2.6 - seed) - 0.5);
      const frame = 1 - smooth(0.72, 0.98, Math.max(Math.abs(x), Math.abs(y)));
      const streak = fbm(x * 1.6 - seed, y * 5.2 + seed);
      const k = (oy + j) * size * 4 + (ox + i) * 4;
      data[k] = Math.round(255 * Math.min(1, Math.max(0, ragged)) * frame);
      data[k + 1] = Math.round(255 * Math.min(1, Math.max(0, streak)));
      data[k + 2] = 0; data[k + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// uv of the quad (0..1) and the number of the shape (0..3) to a place in the wash texture.
export const WASH_GLSL = /* glsl */ `
  vec2 washUv(vec2 uv, float shape) {
    return (vec2(mod(shape, 2.0), floor(shape * 0.5)) + clamp(uv, 0.012, 0.988)) * 0.5;
  }
  float jpHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float jpNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(jpHash(i), jpHash(i + vec2(1.0, 0.0)), f.x), mix(jpHash(i + vec2(0.0, 1.0)), jpHash(i + 1.0), f.x), f.y);
  }
`;

// A unit quad (x, y in -0.5..0.5) drawn `count` times; the per-instance attributes are given as plain arrays.
export function instancedQuads(count: number, attributes: Record<string, { size: number; data: number[] }>): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, a] of Object.entries(attributes)) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(a.data), a.size));
  geometry.instanceCount = count;
  return geometry;
}

// What every jp layer gets: the scene context, the shared clock and the shared texture.
export type JpShared = { uTime: THREE.IUniform<number>; uMix: THREE.IUniform<number>; tWash: THREE.IUniform<THREE.Texture> };
