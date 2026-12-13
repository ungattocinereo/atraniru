import * as THREE from 'three';
import { LANDMARK_STRINGS, STRINGS } from './christmas-strings.ts';

// The Christmas lights of the painted night: garlands along the eaves, the outline of the bell tower and the ribs of
// the dome, after the illumination "Atrani è Luce" of winter 2026. They are not part of the model: every bulb is one point
// in a layer of its own that the sheet (watercolor-a.ts) draws as light on top of the dry wash and lets bleed.

const BULB_STEP = 0.8;          // metres between bulbs
const HOOK_STEP = 3.4;          // and between the hooks the cord hangs from
const WARM: RGB = [1.0, 0.70, 0.30], GOLD: RGB = [1.0, 0.56, 0.16], ICE: RGB = [0.62, 0.84, 1.0];
const PARTY: RGB[] = [[1.0, 0.16, 0.12], [0.18, 0.95, 0.36], [1.0, 0.66, 0.16], [0.22, 0.52, 1.0], [1.0, 0.24, 0.66]];
// The outer edge of the road on its arches, measured on the model.
const ROAD: P3[] = [
  [-60, 15.8, 46.1], [-56, 15.7, 32.9], [-52, 15.6, 24.8], [-44, 15.1, 15.2], [-36, 14.9, 10.1], [-24, 14.9, 6.5], [-8, 14.9, 2.6], [4, 14.9, -0.1], [20, 14.9, -3.7], [34, 14.9, -5.5],
  [40, 14.9, -2.2], [44, 15.1, 1.4], [52, 15.3, 8.9], [60, 15.4, 13.4], [68, 15.6, 14.9], [76, 15.6, 13.7], [84, 15.7, 11], [92, 15.9, 7.4], [97.9, 16, 4.2], [102.1, 16.2, -4],
  [104, 16.4, -12], [105.5, 16.6, -20], [106.1, 16.8, -32], [105.8, 17.1, -44], [104.6, 17.3, -56], [103.4, 17.6, -68], [101, 17.8, -80],
];
type RGB = [number, number, number];
type P3 = [number, number, number];
export type Bulb = { at: P3; colour: RGB; size: number; phase: number };

const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

export function readStrings(): [P3, P3][] {
  const raw = Uint8Array.from(atob(STRINGS), c => c.charCodeAt(0)), view = new DataView(raw.buffer), out: [P3, P3][] = [];
  const at = (i: number): P3 => [0, 1, 2].map(k => view.getInt16((i + k) * 2, true) / 100) as P3;
  for (let i = 0; i * 12 < raw.byteLength; i++) out.push([at(i * 6), at(i * 6 + 3)]);
  return out;
}

/** Every bulb of the illumination, in metres of the model. Pure. */
export function bulbs(): Bulb[] {
  const out: Bulb[] = [];
  const string = (a: P3, b: P3, pick: (i: number) => RGB, size: number, sag = 0) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(2, Math.round(length / BULB_STEP)), hooks = Math.max(1, Math.round(length / HOOK_STEP));
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = (t * hooks) % 1;
      out.push({
        at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * u * (1 - u), a[2] + (b[2] - a[2]) * t],
        colour: pick(i), size, phase: hash(out.length),
      });
    }
  };
  readStrings().forEach(([a, b], i) => {
    const dice = hash(i + 0.5);
    if (i < LANDMARK_STRINGS) return string(a, b, () => WARM, 1.15);
    if (dice < 0.12) return;                                            // a few houses stay dark
    if (dice < 0.66) return string(a, b, () => (dice < 0.4 ? WARM : GOLD), 1, 0.34);
    if (dice < 0.80) return string(a, b, () => ICE, 1, 0.3);
    const from = Math.floor(dice * 997);
    string(a, b, k => PARTY[(from + k) % PARTY.length], 1.1, 0.34);
  });
  // The railing of the coast road, from the first arch round the church.
  for (let i = 1; i < ROAD.length; i++) string(ROAD[i - 1], ROAD[i], () => WARM, 1.05, 0.3);
  // The corners of the bell tower, storey by storey.
  for (const [x0, x1, z0, z1, y0, y1] of [[79.7, 89.7, -35.3, -45.4, 44, 57.6], [80.5, 88.7, -36.3, -44.5, 58.6, 65.2], [81.3, 87.9, -37.1, -43.7, 66, 71.2]]) {
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1]]) string([x, y0, z], [x, y1, z], () => WARM, 1.1);
  }
  // Eight ribs of the dome and its foot.
  const rib = (turn: number, k: number, n: number, r: number): P3 => {
    const up = (k / n) * 1.28;
    return [70 + Math.sin(turn) * Math.cos(up) * r, 53.6 + Math.sin(up) * r, -13.5 + Math.cos(turn) * Math.cos(up) * r];
  };
  for (let j = 0; j < 8; j++) {
    const turn = (j / 8) * Math.PI * 2 + 0.2, n = 13;
    for (let k = 1; k <= n; k++) out.push({ at: rib(turn, k, n, 8.35), colour: GOLD, size: 1, phase: hash(out.length) });
  }
  return out;
}

const vertex = /* glsl */ `
  attribute vec4 aColour;                     // rgb, phase
  attribute float aSize;
  uniform float uTime, uBlink, uHeight, uPixel, uOn;
  varying vec3 vColour;
  void main() {
    vec4 mv = viewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float metres = uHeight * projectionMatrix[1][1] * 0.5 / max(-mv.z, 1.0);
    float px = 0.62 * aSize * metres;         // a bulb with its own little halo
    gl_PointSize = max(px, uPixel);
    // every bulb breathes on its own, one in six winks
    float p = aColour.a, slow = 0.5 + 0.5 * sin(uTime * (0.7 + 1.3 * p) + p * 60.0);
    float wink = p > 0.83 ? smoothstep(0.1, 0.5, 0.5 + 0.5 * sin(uTime * (1.6 + 2.0 * p) + p * 90.0)) : 1.0;
    float level = mix(1.0, (0.74 + 0.26 * slow) * wink, uBlink);
    // the garlands come on one after another while the night falls
    // the bulbs come on one by one, garland after garland up the town (uOn is the lamps' part of the evening)
    float turn = 0.34 * clamp((position.y - 2.0) / 78.0, 0.0, 1.0) + 0.14 * (0.5 + 0.5 * sin(position.x * 0.047 + position.z * 0.029 + 1.7));
    level *= smoothstep(0.0, 0.06, uOn - 0.04 - turn - 0.34 * fract(p * 37.0));
    vColour = aColour.rgb * level * min(1.0, px / uPixel + 0.35);
  }
`;
const fragment = /* glsl */ `
  uniform sampler2D tDepth;
  uniform vec2 uWetTexel;
  varying vec3 vColour;
  void main() {
    if (gl_FragCoord.z - 0.00006 > texture2D(tDepth, gl_FragCoord.xy * uWetTexel).x) discard;
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = 1.0 - smoothstep(0.25, 1.0, r);
    gl_FragColor = vec4(vColour * a, a);
  }
`;

export type ChristmasLights = { object: THREE.Points; uniforms: Record<string, THREE.IUniform>; dispose(): void };

export function createChristmasLights(): ChristmasLights {
  const all = bulbs(), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(all.flatMap(b => b.at), 3));
  geometry.setAttribute('aColour', new THREE.Float32BufferAttribute(all.flatMap(b => [...b.colour, b.phase]), 4));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(all.map(b => b.size), 1));
  const uniforms: Record<string, THREE.IUniform> = {
    uTime: { value: 0 }, uBlink: { value: 1 }, uHeight: { value: 1 }, uPixel: { value: 1.7 }, uOn: { value: 0 },
    tDepth: { value: null }, uWetTexel: { value: new THREE.Vector2(1, 1) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  const object = new THREE.Points(geometry, material);
  object.name = 'christmas';
  object.frustumCulled = false;
  return { object, uniforms, dispose() { geometry.dispose(); material.dispose(); } };
}
