import type { Buf } from './build';

// Sample the topmost ground triangle on a coarse grid, once. Its actual vertex colour
// distinguishes gardens, paving and sand without a second plan of the town.
export function groundBounce(ground: Buf) {
  const cell = 1.5;
  const key = (x: number, z: number) => x * 4096 + z;
  const grid = new Map<number, { height: number; colour: Float32Array }>();
  const { p, c } = ground;
  for (let i = 0; i < ground.len; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.subarray(i, i + 9);
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 0.0001) continue;
    for (let x = Math.ceil(Math.min(ax, bx, cx) / cell); x <= Math.max(ax, bx, cx) / cell; x++) {
      for (let z = Math.ceil(Math.min(az, bz, cz) / cell); z <= Math.max(az, bz, cz) / cell; z++) {
        const a = ((bz - cz) * (x * cell - cx) + (cx - bx) * (z * cell - cz)) / det;
        const b = ((cz - az) * (x * cell - cx) + (ax - cx) * (z * cell - cz)) / det;
        if (a < 0 || b < 0 || a + b > 1) continue;
        const height = a * ay + b * by + (1 - a - b) * cy;
        const k = key(x, z);
        if (height > (grid.get(k)?.height ?? -Infinity)) grid.set(k, { height, colour: c.subarray(i, i + 3) });
      }
    }
  }
  return (buf: Buf) => {
    const bounce = new Float32Array(buf.len);
    for (let i = 0; i < buf.len; i += 3) {
      const sample = grid.get(key(Math.round(buf.p[i] / cell), Math.round(buf.p[i + 2] / cell)));
      if (!sample) continue;
      const height = buf.p[i + 1] - sample.height;
      if (height < -0.25) continue;
      const factor = 0.85 * (1 - Math.max(0, buf.n[i + 1])) / (1 + Math.max(0, height) * 0.42);
      for (let channel = 0; channel < 3; channel++) bounce[i + channel] = sample.colour[channel] * factor;
    }
    return bounce;
  };
}

// Probe the cached orthographic comparison map at two distances towards the light.
// A blocker that still covers the displaced receiver casts a wider penumbra.
export const penumbra = /* glsl */ `
#if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF)
float sunlightShadow(sampler2DShadow map, vec2 size, float intensity, float bias, float radius, vec4 coord) {
  if (uSoftSun > .5) {
    vec3 p = coord.xyz / coord.w;
    float nearBlock = 0., farBlock = 0.;
    for (int i = 0; i < 4; i++) {
      vec2 uv = p.xy + vogelDiskSample(i, 4, 0.) * 4. / size;
      nearBlock += 1. - texture(map, vec3(uv, p.z + bias - .004));
      farBlock += 1. - texture(map, vec3(uv, p.z + bias - .02));
    }
    radius = .85 + nearBlock * .7 + farBlock * 1.2;
  }
  return getShadow(map, size, intensity, bias, radius, coord);
}
#endif
`;
