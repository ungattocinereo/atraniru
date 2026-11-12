// Finishing of a path-traced frame on the CPU: un-premultiply, soft bloom, ACES filmic tone curve, sRGB encoding and
// the alpha matte. Tone mapping runs on straight (not premultiplied) colour, so soft edges carry no dark or light rim.

/** ACES filmic fit used by three.js (ACESFilmicToneMapping), linear in → display-linear out. */
export function aces(r, g, b, exposure = 1) {
  const k = exposure / 0.6;
  r *= k; g *= k; b *= k;
  const ir = 0.59719 * r + 0.35458 * g + 0.04823 * b, ig = 0.07600 * r + 0.90834 * g + 0.01566 * b, ib = 0.02840 * r + 0.13383 * g + 0.83777 * b;
  const fit = v => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  const fr = fit(ir), fg = fit(ig), fb = fit(ib);
  const clamp = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  return [clamp(1.60475 * fr - 0.53108 * fg - 0.07367 * fb), clamp(-0.10208 * fr + 1.10813 * fg - 0.00605 * fb), clamp(-0.00327 * fr - 0.07276 * fg + 1.07602 * fb)];
}

export const srgbEncode = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function blur(src, w, h, radius) {
  // Three box passes approximate a Gaussian.
  const tmp = new Float32Array(src.length);
  let a = src, b = tmp;
  for (let pass = 0; pass < 3; pass++) {
    for (const horizontal of [true, false]) {
      const n = horizontal ? w : h, lines = horizontal ? h : w, stride = horizontal ? 1 : w, line = horizontal ? w : 1;
      for (let l = 0; l < lines; l++) for (let c = 0; c < 3; c++) {
        let sum = 0;
        const base = l * line * 3 + c;
        const at = i => a[base + Math.min(n - 1, Math.max(0, i)) * stride * 3];
        for (let i = -radius; i <= radius; i++) sum += at(i);
        for (let i = 0; i < n; i++) { b[base + i * stride * 3] = sum / (2 * radius + 1); sum += at(i + radius + 1) - at(i - radius); }
      }
      [a, b] = [b, a];
    }
  }
  return a;
}

/**
 * @param {{ width: number, height: number, color: Float32Array, coverage?: Float32Array | null, matte: Uint8Array,
 *   exposure?: number, bloom?: { threshold: number, strength: number, radius: number } | null }} frame
 *   `color` is linear RGBA premultiplied by `coverage` (or by its own alpha when `coverage` is null); `matte` is the
 *   final alpha, 0–255. All buffers are row-major from the top.
 * @returns {Uint8Array} straight-alpha sRGB RGBA
 */
export function finishFrame({ width, height, color, coverage = null, matte, exposure = 1, bloom = null }) {
  const n = width * height, lin = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = coverage ? coverage[i] : color[i * 4 + 3], k = a > 0.02 ? 1 / Math.min(1, a) : 0;
    lin[i * 3] = color[i * 4] * k; lin[i * 3 + 1] = color[i * 4 + 1] * k; lin[i * 3 + 2] = color[i * 4 + 2] * k;
  }
  // Pixels the tracer barely covered borrow the nearest covered colour, so the matte's soft edge has something to show.
  for (let pass = 0; pass < 2; pass++) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, a = coverage ? coverage[i] : color[i * 4 + 3];
    if (a > 0.02 || !matte[i]) continue;
    let r = 0, g = 0, b = 0, c = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
      const j = yy * width + xx, aj = coverage ? coverage[j] : color[j * 4 + 3];
      if (aj > 0.5) { r += lin[j * 3]; g += lin[j * 3 + 1]; b += lin[j * 3 + 2]; c++; }
    }
    if (c) { lin[i * 3] = r / c; lin[i * 3 + 1] = g / c; lin[i * 3 + 2] = b / c; }
  }
  let glow = null, gw = 0, gh = 0;
  const S = 4;
  if (bloom && bloom.strength > 0) {
    gw = Math.ceil(width / S); gh = Math.ceil(height / S);
    const bright = new Float32Array(gw * gh * 3), count = new Float32Array(gw * gh);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x, j = (y >> 2) * gw + (x >> 2), a = matte[i] / 255;
      const r = lin[i * 3], g = lin[i * 3 + 1], b = lin[i * 3 + 2], l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const over = Math.max(0, l - bloom.threshold) / Math.max(l, 1e-4) * a;
      bright[j * 3] += Math.min(r * over, 24); bright[j * 3 + 1] += Math.min(g * over, 24); bright[j * 3 + 2] += Math.min(b * over, 24); count[j]++;
    }
    for (let j = 0; j < gw * gh; j++) if (count[j]) { bright[j * 3] /= count[j]; bright[j * 3 + 1] /= count[j]; bright[j * 3 + 2] /= count[j]; }
    const r1 = Math.max(1, Math.round(bloom.radius * width / S));
    const near = blur(bright, gw, gh, r1), far = blur(bright.slice(), gw, gh, r1 * 3);
    glow = new Float32Array(gw * gh * 3);
    for (let j = 0; j < glow.length; j++) glow[j] = (near[j] * 0.65 + far[j] * 0.35) * bloom.strength;
  }
  const out = new Uint8Array(n * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    let r = lin[i * 3], g = lin[i * 3 + 1], b = lin[i * 3 + 2], a = matte[i] / 255;
    if (glow) {
      // Bilinear lookup in the quarter-size glow.
      const fx = Math.min(gw - 1.001, Math.max(0, (x + 0.5) / S - 0.5)), fy = Math.min(gh - 1.001, Math.max(0, (y + 0.5) / S - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const at = (c, xx, yy) => glow[(yy * gw + xx) * 3 + c];
      const gl = [0, 1, 2].map(c => (at(c, x0, y0) * (1 - tx) + at(c, x0 + 1, y0) * tx) * (1 - ty) + (at(c, x0, y0 + 1) * (1 - tx) + at(c, x0 + 1, y0 + 1) * tx) * ty);
      // Over the figure the glow adds; outside it the glow is the only colour and lifts the alpha by its own brightness.
      // Below one grey level the halo is dropped, so the far transparent field stays exactly empty.
      let ga = Math.min(1, Math.max(gl[0], gl[1], gl[2]) * 1.4);
      if (ga < 0.012) ga = 0;
      if (a < 1 && ga > 0) {
        const na = a + (1 - a) * ga, k = ga > 0 ? 1 / Math.max(ga, 1e-4) : 0;
        const wOld = a / Math.max(na, 1e-4), wNew = 1 - wOld;
        r = (r + gl[0]) * wOld + gl[0] * k * wNew; g = (g + gl[1]) * wOld + gl[1] * k * wNew; b = (b + gl[2]) * wOld + gl[2] * k * wNew;
        a = na;
      } else { r += gl[0]; g += gl[1]; b += gl[2]; }
    }
    const [tr, tg, tb] = aces(r, g, b, exposure);
    out[i * 4] = Math.round(srgbEncode(tr) * 255); out[i * 4 + 1] = Math.round(srgbEncode(tg) * 255); out[i * 4 + 2] = Math.round(srgbEncode(tb) * 255);
    out[i * 4 + 3] = Math.round(a * 255);
  }
  return out;
}
