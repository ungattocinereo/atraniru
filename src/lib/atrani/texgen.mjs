// Deterministic, tileable texture sets for the Atrani figure: { map (sRGB RGBA), roughness (G channel), normal (tangent RGBA) }.
// One tile covers 4 × 4 m of world UV. Every pattern is periodic over the tile, so any size tiles without a seam.
// Pure JS (no DOM): runs in a worker in the browser and under node:test.

export const TEXTURE_KINDS = ['plaster0', 'plaster1', 'plaster2', 'masonry', 'brick', 'limestone', 'coppi', 'majolica', 'asphalt', 'pebble', 'fabric'];
/** Mean sRGB value of the neutral plaster maps; tint vertex colours compensate for it. */
export const PLASTER_MEAN = 0.92;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const fade = t => t * t * (3 - 2 * t);
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const hash2 = (i, j, seed) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Periodic value noise in [0, 1] with `period` lattice cells across the tile. */
function valueNoise(size, period, seed) {
  const rnd = mulberry32(seed);
  const lattice = new Float32Array(period * period);
  for (let k = 0; k < lattice.length; k++) lattice[k] = rnd();
  const out = new Float32Array(size * size);
  const ix0 = new Int32Array(size), ix1 = new Int32Array(size), tx = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const f = x * period / size, i = Math.floor(f);
    ix0[x] = i % period; ix1[x] = (i + 1) % period; tx[x] = fade(f - i);
  }
  for (let y = 0; y < size; y++) {
    const j0 = ix0[y] * period, j1 = ix1[y] * period, ty = tx[y];
    for (let x = 0; x < size; x++) {
      const a = lattice[j0 + ix0[x]], b = lattice[j0 + ix1[x]], c = lattice[j1 + ix0[x]], d = lattice[j1 + ix1[x]];
      const top = a + (b - a) * tx[x], bottom = c + (d - c) * tx[x];
      out[y * size + x] = top + (bottom - top) * ty;
    }
  }
  return out;
}

/** Fractal sum of value noise, normalised back to [0, 1]. */
function fbm(size, period, octaves, seed, gain = 0.5) {
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const p = Math.min(period << o, size);
    const n = valueNoise(size, p, seed * 31 + o * 7919);
    for (let k = 0; k < out.length; k++) out[k] += n[k] * amp;
    total += amp; amp *= gain;
  }
  for (let k = 0; k < out.length; k++) out[k] /= total;
  return out;
}

/** Periodic Worley noise over a cellsX × cellsY jittered grid: F1, F2 (in cell units) and the nearest cell id. */
function worley(size, cellsX, cellsY, seed, jitter = 0.85) {
  const f1 = new Float32Array(size * size), f2 = new Float32Array(size * size), id = new Uint32Array(size * size);
  const cw = size / cellsX, ch = size / cellsY;
  const px = new Float32Array(cellsX * cellsY), py = new Float32Array(cellsX * cellsY);
  for (let j = 0; j < cellsY; j++) for (let i = 0; i < cellsX; i++) {
    const k = j * cellsX + i;
    px[k] = (i + 0.5 + (hash2(i, j, seed) - 0.5) * jitter) * cw;
    py[k] = (j + 0.5 + (hash2(i, j, seed + 1) - 0.5) * jitter) * ch;
  }
  const scale = 1 / Math.min(cw, ch);
  for (let y = 0; y < size; y++) {
    const cj = Math.floor(y / ch);
    for (let x = 0; x < size; x++) {
      const ci = Math.floor(x / cw);
      let d1 = Infinity, d2 = Infinity, best = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        let i = ci + di, j = cj + dj, ox = 0, oy = 0;
        if (i < 0) { i += cellsX; ox = -size; } else if (i >= cellsX) { i -= cellsX; ox = size; }
        if (j < 0) { j += cellsY; oy = -size; } else if (j >= cellsY) { j -= cellsY; oy = size; }
        const k = j * cellsX + i;
        const dx = px[k] + ox - x, dy = py[k] + oy - y, d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; d1 = d; best = k; } else if (d < d2) d2 = d;
      }
      const o = y * size + x;
      f1[o] = Math.sqrt(d1) * scale; f2[o] = Math.sqrt(d2) * scale; id[o] = best;
    }
  }
  return { f1, f2, id };
}

// --- Kinds: each returns { albedo: Float32Array RGB (sRGB 0..1), height: Float32Array, rough: Float32Array, strength } ---

function plaster(size, variant) {
  const seed = 101 + variant * 17;
  const lo = fbm(size, 3, 3, seed), mid = fbm(size, 24, 3, seed + 1), grain = valueNoise(size, Math.min(256, size), seed + 2);
  const streak = new Float32Array(size * size);
  const rnd = mulberry32(seed + 3);
  const scale = size / 1024;
  // Damp streaks: below sills they run down a metre or so and fade (one tile = 4 m, so a sill row ≈ every 0.8 of the tile).
  for (let s = 0; s < 7 + variant * 2; s++) {
    const cx = rnd() * size, cy = rnd() * size, width = (5 + rnd() * 14) * scale, length = (0.12 + rnd() * 0.25) * size, depth = 0.035 + rnd() * 0.03;
    for (let dy = 0; dy < length; dy++) {
      const y = Math.floor(cy + dy) % size, along = 1 - dy / length;
      for (let dx = -Math.ceil(width * 2); dx <= Math.ceil(width * 2); dx++) {
        const x = ((Math.floor(cx + dx) % size) + size) % size;
        const across = Math.exp(-(dx * dx) / (width * width));
        streak[y * size + x] = Math.max(streak[y * size + x], depth * across * along * (0.6 + 0.4 * mid[y * size + x]));
      }
    }
  }
  const chips = worley(size, 40, 40, seed + 4);
  const albedo = new Float32Array(size * size * 3), height = new Float32Array(size * size), rough = new Float32Array(size * size);
  for (let k = 0; k < size * size; k++) {
    const chipCell = hash2(chips.id[k], 0, seed + 5) < 0.06;
    const chip = chipCell ? clamp01((0.32 + mid[k] * 0.2 - chips.f1[k]) * 12) : 0;
    let v = PLASTER_MEAN * (1 + (lo[k] - 0.5) * 0.1 + (mid[k] - 0.5) * 0.06 + (grain[k] - 0.5) * 0.03 - streak[k]);
    const base = 3 * k;
    // Chips show the warm rubble under the plaster.
    albedo[base] = v * (1 - chip * 0.12) + chip * 0.02; albedo[base + 1] = v * (1 - chip * 0.16); albedo[base + 2] = v * (1 - chip * 0.24);
    height[k] = mid[k] * 0.6 + grain[k] * 0.5 - chip * 1.6;
    rough[k] = 0.95 + (grain[k] - 0.5) * 0.08 - streak[k] * 0.8 + chip * 0.05;
  }
  return { albedo, height, rough, strength: 2.2 };
}

function masonry(size) {
  const seed = 211;
  const cells = worley(size, 12, 16, seed, 0.9), n = fbm(size, 16, 4, seed + 1), fine = valueNoise(size, Math.min(256, size), seed + 2);
  const albedo = new Float32Array(size * size * 3), height = new Float32Array(size * size), rough = new Float32Array(size * size);
  for (let k = 0; k < size * size; k++) {
    const edge = cells.f2[k] - cells.f1[k];
    const stone = clamp01((edge - 0.05) * 9);
    const tone = 0.72 + hash2(cells.id[k], 3, seed) * 0.26, warm = (hash2(cells.id[k], 4, seed) - 0.5) * 0.08;
    const mortar = 0.92 + (n[k] - 0.5) * 0.08;
    const s = tone * (0.92 + n[k] * 0.12 + (fine[k] - 0.5) * 0.06);
    const v = mortar * (1 - stone) + s * stone;
    const base = 3 * k;
    albedo[base] = clamp01(v * (1 + warm)); albedo[base + 1] = clamp01(v); albedo[base + 2] = clamp01(v * (1 - warm * 1.2));
    height[k] = Math.sqrt(stone) * (0.8 + n[k] * 0.4) + fine[k] * 0.15;
    rough[k] = 1 - stone * 0.08 + (fine[k] - 0.5) * 0.06;
  }
  return { albedo, height, rough, strength: 3.2 };
}

function brick(size) {
  const seed = 307, cols = 16, rows = 52;
  const n = fbm(size, 32, 3, seed), fine = valueNoise(size, Math.min(256, size), seed + 1);
  const albedo = new Float32Array(size * size * 3), height = new Float32Array(size * size), rough = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = y * rows / size, row = Math.floor(fy), ty = fy - row;
    for (let x = 0; x < size; x++) {
      const fx = x * cols / size + (row % 2) * 0.5, col = Math.floor(fx) % cols, tx = fx - Math.floor(fx);
      const k = y * size + x;
      const mortarX = Math.min(tx, 1 - tx) * 4, mortarY = Math.min(ty, 1 - ty);
      const brickMask = clamp01((Math.min(mortarX, mortarY) - 0.07) * 14);
      const h = hash2(col, row, seed), h2 = hash2(col, row, seed + 9);
      const r = 0.70 + (h - 0.5) * 0.16 - (h2 < 0.12 ? 0.18 : 0), g = 0.40 + (h - 0.5) * 0.1 - (h2 < 0.12 ? 0.1 : 0), b = 0.28 + (h2 - 0.5) * 0.06;
      const vary = 0.93 + n[k] * 0.1 + (fine[k] - 0.5) * 0.06;
      const base = 3 * k;
      albedo[base] = clamp01((r * brickMask + 0.80 * (1 - brickMask)) * vary);
      albedo[base + 1] = clamp01((g * brickMask + 0.75 * (1 - brickMask)) * vary);
      albedo[base + 2] = clamp01((b * brickMask + 0.67 * (1 - brickMask)) * vary);
      height[k] = brickMask * (0.9 + fine[k] * 0.1);
      rough[k] = 0.9 + (1 - brickMask) * 0.1 + (fine[k] - 0.5) * 0.06;
    }
  }
  return { albedo, height, rough, strength: 2.6 };
}

function limestone(size) {
  const seed = 401;
  const big = fbm(size, 4, 5, seed), ridge = fbm(size, 8, 3, seed + 1), fine = valueNoise(size, Math.min(512, size), seed + 2), spots = fbm(size, 48, 2, seed + 3);
  const albedo = new Float32Array(size * size * 3), height = new Float32Array(size * size), rough = new Float32Array(size * size);
  for (let k = 0; k < size * size; k++) {
    const crack = clamp01(1 - Math.abs(ridge[k] - 0.5) * 30);
    const lichen = clamp01((spots[k] - 0.62) * 8);
    const v = (0.86 + (big[k] - 0.5) * 0.22 + (fine[k] - 0.5) * 0.06) * (1 - crack * 0.25);
    const base = 3 * k;
    albedo[base] = clamp01(v * (1 - lichen * 0.08)); albedo[base + 1] = clamp01(v * (1 - lichen * 0.02)); albedo[base + 2] = clamp01(v * (1 - lichen * 0.14));
    height[k] = big[k] * 1.2 + fine[k] * 0.2 - crack * 0.4;
    rough[k] = 0.96 + (fine[k] - 0.5) * 0.08 - lichen * 0.04;
  }
  return { albedo, height, rough, strength: 2.4 };
}

function coppi(size) {
  const seed = 503, cols = 20, rows = 10;
  const lichen = fbm(size, 6, 4, seed), fine = valueNoise(size, Math.min(256, size), seed + 1);
  const albedo = new Float32Array(size * size * 3), height = new Float32Array(size * size), rough = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fv = y * rows / size, row = Math.floor(fv), tv = fv - row;
    for (let x = 0; x < size; x++) {
      const fu = x * cols / size, col = Math.floor(fu), tu = fu - col;
      const k = y * size + x;
      const cover = col % 2 === 0, arch = Math.sin(Math.PI * tu);
      // Cover tiles bulge over the channel tiles; each course starts under the one above it.
      const h = (cover ? 0.55 + 0.45 * arch : 0.3 * (1 - arch)) + tv * 0.18;
      const lip = clamp01((0.06 - tv) * 25);
      const t = hash2(col, row, seed), dark = hash2(col, row, seed + 3) < 0.15;
      let r = 0.74 + (t - 0.5) * 0.14, g = 0.40 + (t - 0.5) * 0.09, b = 0.26 + (t - 0.5) * 0.05;
      if (dark) { r *= 0.78; g *= 0.8; b *= 0.85; }
      const shade = (cover ? 1 : 0.84) * (1 - lip * 0.35) * (0.94 + (fine[k] - 0.5) * 0.08);
      const moss = clamp01((lichen[k] - 0.6) * 5) * 0.5;
      const base = 3 * k;
      albedo[base] = clamp01((r * (1 - moss) + 0.58 * moss) * shade);
      albedo[base + 1] = clamp01((g * (1 - moss) + 0.55 * moss) * shade);
      albedo[base + 2] = clamp01((b * (1 - moss) + 0.46 * moss) * shade);
      height[k] = h;
      rough[k] = 0.88 + moss * 0.12 + (fine[k] - 0.5) * 0.08;
    }
  }
  return { albedo, height, rough, strength: 4.5 };
}

function majolica(size) {
  const seed = 601, N = 5;
  const fine = valueNoise(size, Math.min(256, size), seed);
  const albedo = new Float32Array(size * size * 3), height = new Float32Array(size * size), rough = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, a = (u + v) * N, b = (u - v) * N;
    const ia = Math.floor(a), ib = Math.floor(b), fa = a - ia, fb = b - ib;
    const edge = Math.min(fa, 1 - fa, fb, 1 - fb);
    const tile = clamp01((edge - 0.035) * 30);
    const yellow = ((ia + ib) % 2 + 2) % 2 === 0;
    const wrap = v => ((v % (2 * N)) + 2 * N) % (2 * N); // (ia ± ib) mod 2N is invariant under both tile wraps
    const vary = 1 + (hash2(wrap(ia + ib), wrap(ia - ib), seed) - 0.5) * 0.08 + (fine[y * size + x] - 0.5) * 0.04;
    const [r, g, bl] = yellow ? [0.86, 0.78, 0.36] : [0.30, 0.52, 0.30];
    const k = y * size + x, base = 3 * k;
    albedo[base] = clamp01((r * tile + 0.36 * (1 - tile)) * vary);
    albedo[base + 1] = clamp01((g * tile + 0.40 * (1 - tile)) * vary);
    albedo[base + 2] = clamp01((bl * tile + 0.34 * (1 - tile)) * vary);
    height[k] = tile * (0.95 + Math.min(edge * 4, 0.05));
    rough[k] = 0.85 + (1 - tile) * 0.15 + (fine[k] - 0.5) * 0.05;
  }
  return { albedo, height, rough, strength: 2.0 };
}

function asphalt(size) {
  const seed = 701;
  const grain = valueNoise(size, Math.min(512, size), seed), mid = fbm(size, 32, 3, seed + 1), patch = fbm(size, 3, 3, seed + 2);
  const albedo = new Float32Array(size * size * 3), height = new Float32Array(size * size), rough = new Float32Array(size * size);
  for (let k = 0; k < size * size; k++) {
    const stone = grain[k] > 0.86 ? 0.12 : 0;
    const repair = clamp01((patch[k] - 0.62) * 10) * 0.08;
    const v = 0.9 * (1 + (mid[k] - 0.5) * 0.1 + (grain[k] - 0.5) * 0.08 + stone - repair);
    const base = 3 * k;
    albedo[base] = albedo[base + 1] = clamp01(v); albedo[base + 2] = clamp01(v * 1.02);
    height[k] = grain[k] * 0.6 + mid[k] * 0.3;
    rough[k] = 0.95 + (grain[k] - 0.5) * 0.08 - repair * 0.4;
  }
  return { albedo, height, rough, strength: 1.6 };
}

function pebble(size) {
  const seed = 809;
  const cells = worley(size, 48, 48, seed, 0.8), fine = valueNoise(size, Math.min(512, size), seed + 1), wet = fbm(size, 4, 3, seed + 2);
  const albedo = new Float32Array(size * size * 3), height = new Float32Array(size * size), rough = new Float32Array(size * size);
  for (let k = 0; k < size * size; k++) {
    const dome = clamp01(1 - cells.f1[k] / 0.6);
    const gap = clamp01((cells.f2[k] - cells.f1[k]) * 6);
    const tone = 0.78 + hash2(cells.id[k], 1, seed) * 0.22, warm = (hash2(cells.id[k], 2, seed) - 0.5) * 0.12;
    const v = tone * (0.7 + 0.3 * gap) * (0.96 + (fine[k] - 0.5) * 0.06) * (1 - (wet[k] - 0.5) * 0.06);
    const base = 3 * k;
    albedo[base] = clamp01(v * (1 + warm)); albedo[base + 1] = clamp01(v); albedo[base + 2] = clamp01(v * (1 - warm));
    height[k] = Math.sqrt(dome) * gap;
    rough[k] = 0.9 + (1 - gap) * 0.1 - hash2(cells.id[k], 3, seed) * 0.1;
  }
  return { albedo, height, rough, strength: 3.0 };
}

function fabric(size) {
  const seed = 907, threads = 96;
  const wrinkle = fbm(size, 4, 3, seed), fine = valueNoise(size, Math.min(256, size), seed + 1);
  const albedo = new Float32Array(size * size * 3), height = new Float32Array(size * size), rough = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fu = x * threads / size, fv = y * threads / size, iu = Math.floor(fu), iv = Math.floor(fv);
    const warp = (iu + iv) % 2 === 0;
    const across = Math.sin(Math.PI * (warp ? fu - iu : fv - iv));
    const k = y * size + x;
    const v = 0.93 * (0.95 + across * 0.05) * (1 + (wrinkle[k] - 0.5) * 0.08) * (1 + (fine[k] - 0.5) * 0.03);
    const base = 3 * k;
    albedo[base] = albedo[base + 1] = albedo[base + 2] = clamp01(v);
    height[k] = across * 0.3 + wrinkle[k] * 1.5;
    rough[k] = 0.92 + across * 0.06 + (fine[k] - 0.5) * 0.04;
  }
  return { albedo, height, rough, strength: 1.2 };
}

const KINDS = {
  plaster0: s => plaster(s, 0), plaster1: s => plaster(s, 1), plaster2: s => plaster(s, 2),
  masonry, brick, limestone, coppi, majolica, asphalt, pebble, fabric,
};

const toLinear = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** One tileable set. `size` is a power of two; heights are turned into a tangent-space normal map with wrap-around. */
export function generateTexture(kind, size = 1024) {
  const make = KINDS[kind];
  if (!make) throw new Error(`texgen: unknown kind ${kind}`);
  const { albedo, height, rough, strength } = make(size);
  const n = size * size;
  const map = new Uint8Array(n * 4), roughness = new Uint8Array(n * 4), normal = new Uint8Array(n * 4);
  const s = strength * size / 1024;
  let lumLinear = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x, o = k * 4, a = k * 3;
    map[o] = Math.round(albedo[a] * 255); map[o + 1] = Math.round(albedo[a + 1] * 255); map[o + 2] = Math.round(albedo[a + 2] * 255); map[o + 3] = 255;
    lumLinear += 0.2126 * toLinear(albedo[a]) + 0.7152 * toLinear(albedo[a + 1]) + 0.0722 * toLinear(albedo[a + 2]);
    const r = Math.round(clamp01(rough[k]) * 255);
    roughness[o] = r; roughness[o + 1] = r; roughness[o + 2] = r; roughness[o + 3] = 255;
    const dx = height[y * size + ((x + 1) % size)] - height[y * size + ((x - 1 + size) % size)];
    const dy = height[((y + 1) % size) * size + x] - height[((y - 1 + size) % size) * size + x];
    let nx = -dx * s, ny = -dy * s, nz = 1;
    const len = Math.hypot(nx, ny, nz);
    nx /= len; ny /= len; nz /= len;
    normal[o] = Math.round((nx + 1) * 127.5); normal[o + 1] = Math.round((ny + 1) * 127.5); normal[o + 2] = Math.round((nz + 1) * 127.5); normal[o + 3] = 255;
  }
  return { kind, size, map, roughness, normal, meanLinear: lumLinear / n };
}

/**
 * Tileable capillary-ripple normal map for the sea (not one of the material sets): a sum of sines whose wave vectors are
 * whole numbers of periods across the tile, so it wraps exactly. Returned as { size, normal } (tangent RGBA).
 */
export function generateRipples(size = 512, seed = 1201) {
  const rnd = mulberry32(seed);
  const waves = [];
  for (let i = 0; i < 24; i++) {
    const k = 3 + Math.floor(rnd() * 22), angle = rnd() * Math.PI * 2;
    // Round to integer periods along x and y to stay periodic.
    const kx = Math.round(Math.cos(angle) * k), ky = Math.round(Math.sin(angle) * k);
    if (!kx && !ky) continue;
    waves.push({ kx, ky, amp: 1 / Math.hypot(kx, ky), phase: rnd() * Math.PI * 2 });
  }
  const normal = new Uint8Array(size * size * 4);
  const tau = Math.PI * 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let dx = 0, dy = 0;
    for (const w of waves) {
      const c = Math.cos(tau * (w.kx * x + w.ky * y) / size + w.phase) * w.amp;
      dx += c * w.kx; dy += c * w.ky;
    }
    // Slopes scaled to a gentle ±0.25 range.
    let nx = -dx * 0.045, ny = -dy * 0.045, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const o = (y * size + x) * 4;
    normal[o] = Math.round((nx + 1) * 127.5); normal[o + 1] = Math.round((ny + 1) * 127.5); normal[o + 2] = Math.round((nz + 1) * 127.5); normal[o + 3] = 255;
  }
  return { size, normal };
}
