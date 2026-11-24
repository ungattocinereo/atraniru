export type Shot = { delay: number; x: number; y: number; z: number; hue: number; count: number };

// Small seeded PRNG (mulberry32): same seed, same sequence.
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next(): number {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SMOKE_PIGMENTS = ['#54bf79', '#fff9e8', '#ef81ab', '#689ee7', '#b693d0'] as const;

// x and z are fractions of the bounds. Hue selects a pigment or a spark colour in [0, 1).
export function planVolley(mode: 'day' | 'night', seed: number): Shot[] {
  const rnd = mulberry32(seed);
  const n = 5 + Math.floor(rnd() * 5);
  const hueOffset = rnd();
  const shots: Shot[] = [];
  for (let i = 0; i < n; i++) {
    const delay = i * 0.4 + rnd() * 0.3;
    const x = 0.2 + rnd() * 0.6;
    const z = 0.1 + rnd() * 0.5;
    const y = 90 + rnd() * 130;
    const count = 120 + Math.floor(rnd() * 121);
    // Hues are spread evenly around the wheel with a little jitter per shot.
    const hue = mode === 'night'
      ? ((i + 0.25 + rnd() * 0.5) / n + hueOffset) % 1
      : (((seed >>> 0) + i) % SMOKE_PIGMENTS.length + 0.5) / SMOKE_PIGMENTS.length;
    shots.push({ delay, x, y, z, hue, count });
  }
  return shots;
}
