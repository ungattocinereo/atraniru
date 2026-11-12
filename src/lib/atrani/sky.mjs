// Analytic daylight sky (Preetham, Shirley & Smits 1999) for the environment map: CPU only, no sun disc
// (the sun is a DirectionalLight). Directions are unit vectors in local axes (+y up).

const PEREZ = {
  Y: T => [0.1787 * T - 1.4630, -0.3554 * T + 0.4275, -0.0227 * T + 5.3251, 0.1206 * T - 2.5771, -0.0670 * T + 0.3703],
  x: T => [-0.0193 * T - 0.2592, -0.0665 * T + 0.0008, -0.0004 * T + 0.2125, -0.0641 * T - 0.8989, -0.0033 * T + 0.0452],
  y: T => [-0.0167 * T - 0.2608, -0.0950 * T + 0.0092, -0.0079 * T + 0.2102, -0.0441 * T - 1.6537, -0.0109 * T + 0.0529],
};
const perez = ([A, B, C, D, E], cosTheta, gamma) =>
  (1 + A * Math.exp(B / Math.max(cosTheta, 0.01))) * (1 + C * Math.exp(D * gamma) + E * Math.cos(gamma) ** 2);

function zenith(T, ts) {
  const chi = (4 / 9 - T / 120) * (Math.PI - 2 * ts);
  const Y = (4.0453 * T - 4.9710) * Math.tan(chi) - 0.2155 * T + 2.4192;
  const t2 = ts * ts, t3 = t2 * ts;
  const x = T * T * (0.00166 * t3 - 0.00375 * t2 + 0.00209 * ts) + T * (-0.02903 * t3 + 0.06377 * t2 - 0.03202 * ts + 0.00394) + (0.11693 * t3 - 0.21196 * t2 + 0.06052 * ts + 0.25886);
  const y = T * T * (0.00275 * t3 - 0.00610 * t2 + 0.00317 * ts) + T * (-0.04214 * t3 + 0.08970 * t2 - 0.04153 * ts + 0.00516) + (0.15346 * t3 - 0.26756 * t2 + 0.06670 * ts + 0.26688);
  return { Y, x, y };
}

/** Linear-sRGB sky radiance (unnormalised, kcd/m²-ish) towards `dir` for a sun towards `sunDir`. Upper hemisphere only. */
export function skyRadiance(dir, sunDir, turbidity = 2.6) {
  const T = turbidity;
  const ts = Math.acos(Math.min(1, Math.max(-1, sunDir[1])));
  const cosTheta = Math.max(dir[1], 0.001);
  const cosGamma = Math.min(1, Math.max(-1, dir[0] * sunDir[0] + dir[1] * sunDir[1] + dir[2] * sunDir[2]));
  const gamma = Math.acos(cosGamma);
  const z = zenith(T, ts);
  const value = (key, zv) => zv * perez(PEREZ[key](T), cosTheta, gamma) / perez(PEREZ[key](T), 1, ts);
  const Y = Math.max(0, value('Y', z.Y)), x = value('x', z.x), y = Math.max(value('y', z.y), 1e-4);
  const X = (x / y) * Y, Z = ((1 - x - y) / y) * Y;
  return [
    Math.max(0, 3.2406 * X - 1.5372 * Y - 0.4986 * Z),
    Math.max(0, -0.9689 * X + 1.8758 * Y + 0.0415 * Z),
    Math.max(0, 0.0557 * X - 0.2040 * Y + 1.0570 * Z),
  ];
}

/**
 * Equirect RGBA float map (three.js layout: row 0 = straight down, u = atan2(z, x)/2π + 0.5) normalised so the upper
 * hemisphere averages `level` in luminance. Below the horizon: warm ground lit by sun and sky, blended at the horizon.
 */
export function skyEquirect(width, height, sunDir, { turbidity = 2.6, level = 0.6, groundAlbedo = [0.42, 0.37, 0.31] } = {}) {
  const out = new Float32Array(width * height * 4);
  const sky = new Float32Array(width * height * 3);
  let sum = 0, count = 0;
  for (let j = 0; j < height; j++) {
    const el = ((j + 0.5) / height - 0.5) * Math.PI;
    for (let i = 0; i < width; i++) {
      const phi = ((i + 0.5) / width - 0.5) * 2 * Math.PI;
      const dir = [Math.cos(el) * Math.cos(phi), Math.sin(el), Math.cos(el) * Math.sin(phi)];
      const rgb = skyRadiance([dir[0], Math.max(dir[1], 0.001), dir[2]], sunDir, turbidity);
      sky.set(rgb, (j * width + i) * 3);
      if (el > 0) { sum += (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) * Math.cos(el); count += Math.cos(el); }
    }
  }
  const scale = level / (sum / count);
  // Ground radiance: albedo × (sun on a flat ground + average sky) / π, in the same normalised units.
  const sunUp = Math.max(sunDir[1], 0);
  const ground = groundAlbedo.map(a => a * (level * 1.0 + sunUp * 4.0 * 0.6) / Math.PI);
  for (let j = 0; j < height; j++) {
    const el = ((j + 0.5) / height - 0.5) * Math.PI;
    const w = Math.min(1, Math.max(0, (el + 0.05) / 0.1)); // soft horizon over ±3°
    for (let i = 0; i < width; i++) {
      const k = j * width + i;
      for (let c = 0; c < 3; c++) out[k * 4 + c] = sky[k * 3 + c] * scale * w + ground[c] * (1 - w);
      out[k * 4 + 3] = 1;
    }
  }
  return out;
}
