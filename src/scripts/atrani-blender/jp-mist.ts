import * as THREE from 'three';
import type { SceneContext } from './scene';
import { JP, WASH_GLSL, display, instancedQuads, type JpShared } from './jp-wash';
import { mulberry32 } from './volley';

// Sumi-e mist: banks of thin ink wash that drift along the coast behind and above the town. They stand upright in the
// world at five depths, so houses and the hill pass in front of them and the banks slide past one another when the
// camera turns. A bank that reaches the end of its track thins out and comes back at the other end.

const RANGE = 640;      // metres of track along x
// The mountain climbs behind the town (97 m at z = -150, 180 m at z = -300), and each layer floats just above it.
// depth z, height y, width, height of the sheet, drift m/s, opacity, how much ink (0 paper white .. 1 grey-green), banks
const LAYERS: Array<[number, number, number, number, number, number, number, number]> = [
  [-100, 67, 150, 30, 2.1, 0.62, 0.30, 3],     // between the upper houses and the foot of the mountain
  [-128, 82, 220, 44, 1.6, 0.70, 0.52, 3],
  [-178, 132, 280, 60, 1.2, 0.62, 0.60, 3],    // these three lie on the slope and show when the camera steps back
  [-242, 170, 340, 76, 0.85, 0.60, 0.76, 3],
  [-330, 216, 420, 96, 0.6, 0.55, 0.9, 2],
];

const vertex = /* glsl */ `
  attribute vec4 aBank;   // x at time 0, y, z, seed
  attribute vec4 aSheet;  // width, height, drift, opacity
  attribute vec2 aLook;   // shape, ink
  uniform float uTime;
  varying vec2 vUv;
  varying vec4 vLook;     // shape, ink, opacity, seed
  void main() {
    float half_ = ${(RANGE / 2).toFixed(1)};
    float x = mod(aBank.x + aSheet.z * uTime + half_, ${RANGE.toFixed(1)}) - half_;
    float ends = 1.0 - smoothstep(half_ * 0.70, half_ * 0.98, abs(x));
    // The whole bank rises and sinks a little, like breath.
    float lift = 2.2 * sin(uTime * 0.09 + aBank.w * 6.283) + 1.1 * sin(uTime * 0.23 + aBank.w * 17.0);
    vec3 world = vec3(x, aBank.y + lift, aBank.z) + vec3(position.x * aSheet.x, position.y * aSheet.y, 0.0);
    vUv = position.xy + 0.5;
    vLook = vec4(aLook, aSheet.w * ends, aBank.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;
const fragment = /* glsl */ `
  uniform sampler2D tWash;
  uniform float uTime, uMix, uStrength;
  uniform vec3 uPaper, uInk, uNight;
  varying vec2 vUv;
  varying vec4 vLook;
  ${WASH_GLSL}
  void main() {
    vec4 wash = texture2D(tWash, washUv(vUv, vLook.x));
    // A second, slowly sliding look at the neighbouring shape: the inside of the bank never stands still.
    float slide = uTime * 0.006 + vLook.w;
    vec4 inner = texture2D(tWash, washUv(vec2(fract(vUv.x * 0.6 + slide), vUv.y), mod(vLook.x + 1.0, 4.0)));
    float field = wash.r + 0.30 * (inner.g - 0.5) + 0.10 * (wash.g - 0.5);
    float breath = 0.30 + 0.05 * sin(uTime * 0.13 + vLook.w * 31.0);
    // Wet in wet: a long soft edge above, a slightly firmer one below where the wash was left to settle.
    float edge = mix(0.26, 0.46, smoothstep(0.25, 0.8, vUv.y));
    float body = smoothstep(breath, breath + edge, field);
    float pool = smoothstep(0.55, 0.15, vUv.y) * (1.0 - smoothstep(breath + 0.05, breath + 0.5, field));
    float ink = clamp(vLook.y + 0.22 * pool + 0.10 * (inner.g - 0.5), 0.0, 1.0);
    vec3 colour = mix(mix(uPaper, uInk, ink), uNight, uMix);
    float alpha = body * vLook.z * uStrength * mix(1.0, 0.45, uMix);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(colour * colour, alpha);
    #include <colorspace_fragment>
  }
`;

export function createJpMist(ctx: SceneContext, shared: JpShared) {
  const rnd = mulberry32(431);
  const bank: number[] = [], sheet: number[] = [], look: number[] = [];
  let count = 0;
  for (const [z, y, w, h, drift, opacity, ink, banks] of ctx.small ? LAYERS.filter((_, i) => i !== 3) : LAYERS) {
    for (let k = 0; k < banks; k++) {
      const scale = 0.82 + 0.36 * rnd();
      bank.push((k + rnd() * 0.6) * RANGE / banks - RANGE / 2, y + (rnd() - 0.5) * 12 + (ctx.small ? 18 : 0), z + (rnd() - 0.5) * 10, rnd());
      sheet.push(w * scale, h * scale, drift * (0.85 + 0.3 * rnd()), opacity);
      look.push(Math.floor(rnd() * 4), ink);
      count++;
    }
  }
  const geometry = instancedQuads(count, { aBank: { size: 4, data: bank }, aSheet: { size: 4, data: sheet }, aLook: { size: 2, data: look } });
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime, uMix: shared.uMix, tWash: shared.tWash, uStrength: { value: 1 },
      uPaper: { value: new THREE.Vector3(...display(JP.paper)) }, uInk: { value: new THREE.Vector3(...display(JP.ink)) },
      uNight: { value: new THREE.Vector3(0.20, 0.26, 0.40) },
    },
    vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'jp-mist';
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  ctx.scene.add(mesh);
  return {
    count,
    dispose() { ctx.scene.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
