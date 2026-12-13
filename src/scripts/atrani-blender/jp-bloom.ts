import * as THREE from 'three';
import type { SceneContext } from './scene';
import { JP, WASH_GLSL, display, instancedQuads, type JpShared } from './jp-wash';
import { mulberry32 } from './volley';

// The paint cloud of the concept sheet, alive: behind and to the left of the bell tower drops of pigment fall on wet
// paper. Each one opens from a point, spreads with a ragged wet edge where the pigment gathers (a darker rim, grain
// inside), climbs slowly, and dries away in flecks; then the next one opens a little elsewhere. Small splatter dots go
// with every bloom. The quads stand upright in the world behind the church, so the tower and the roofs cover their feet.

// Middle of the cloud, world metres (the tower stands at 85.6, 45, -35.4).
export const BLOOM_CENTRE: [number, number, number] = [44, 58, -80];
// dx, dy, dz from the middle, size in metres, colour, seconds of one life, start of the life (0..1), metres it climbs,
// strength. The last three are the broad pale washes the cloud is made of; the others are the drops that fall into it.
const BLOOMS: Array<[number, number, number, number, string, number, number, number, number]> = [
  [0, 0, 0, 48, JP.coral, 26, 0.36, 8, 1],
  [-22, 6, -10, 40, JP.teal, 29, 0.02, 9, 1],
  [18, 9, -6, 40, JP.gold, 23, 0.55, 9, 1],
  [32, -4, 4, 32, JP.rose, 27, 0.78, 7, 1],
  [-12, -10, 6, 32, JP.coral, 21, 0.90, 6, 0.95],
  [-36, 2, -14, 34, JP.gold, 30, 0.22, 8, 0.95],
  [-30, -8, -4, 28, JP.sage, 24, 0.66, 7, 0.9],
  [24, 4, 8, 24, JP.teal, 22, 0.45, 7, 1],
  [-4, 8, 10, 22, JP.rose, 25, 0.12, 8, 1],
  [-8, 0, -16, 84, JP.gold, 38, 0.30, 5, 0.36],
  [14, 4, -18, 76, JP.rose, 44, 0.72, 5, 0.32],
  [-26, 2, -20, 70, JP.teal, 41, 0.05, 5, 0.32],
];
const DOTS = 108;

const LIFE_GLSL = /* glsl */ `
  // u = 0..1 through one life. Returns: how far the wash has spread (0..1), how much of it is there (0..1).
  vec2 jpLife(float u) {
    float open = 1.0 - pow(1.0 - clamp(u / 0.62, 0.0, 1.0), 3.0);
    float there = smoothstep(0.0, 0.05, u) * (1.0 - smoothstep(0.78, 1.0, u));
    return vec2(open, there);
  }
`;

const bloomVertex = /* glsl */ `
  attribute vec4 aPlace;   // x, y, z, size
  attribute vec4 aLife;    // seconds of one life, start, climb, seed
  attribute vec4 aPigment; // colour, strength
  uniform float uTime;
  varying vec2 vUv;
  varying vec4 vPigment;
  varying vec4 vLife;      // u, shape, seed, turn
  ${LIFE_GLSL}
  void main() {
    float t = uTime / aLife.x + aLife.y;
    float u = fract(t), turn = floor(t);
    // Every life opens at a slightly different place and with another shape.
    vec3 other = fract(sin((turn + 1.0) * vec3(12.9898, 78.233, 37.719) + aLife.w * 43.0) * 43758.5453) - 0.5;
    vec2 life = jpLife(u);
    float size = aPlace.w * mix(0.55, 1.0, life.x) * (0.9 + 0.25 * other.z);
    vec3 world = aPlace.xyz + vec3(other.x * 9.0, other.y * 7.0, 0.0);
    world.y += aLife.z * (u * (2.0 - u));
    world.x += 2.5 * sin(u * 3.1 + aLife.w * 20.0);
    world += vec3(position.xy * size, 0.0);
    vUv = position.xy + 0.5;
    vPigment = aPigment;
    vLife = vec4(u, floor(fract(aLife.w * 7.0 + turn * 0.37) * 4.0), aLife.w, turn);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;
const bloomFragment = /* glsl */ `
  uniform sampler2D tWash;
  // The paint cloud belongs to the day: it is gone before the town is dark (over the hill the night wash is not laid
  // on top of it, so what was left of it stood out as bright spots).
  uniform float uMix, uStrength;
  varying vec2 vUv;
  varying vec4 vPigment;
  varying vec4 vLife;
  ${WASH_GLSL}
  ${LIFE_GLSL}
  void main() {
    vec2 life = jpLife(vLife.x);
    vec4 wash = texture2D(tWash, washUv(vUv, vLife.y));
    vec2 at = vUv * 46.0 + vLife.z * 91.0;
    float grain = 0.6 * jpNoise(at) + 0.4 * jpNoise(at * 2.7 + 5.0);
    float field = wash.r + 0.16 * (wash.g - 0.5);
    // The border of the wash: far inside the shape at first, at its ragged outline when it has spread.
    float border = mix(0.97, 0.24, life.x);
    // Drying: the border eats into the wash again, unevenly, and leaves flecks.
    border += smoothstep(0.70, 1.0, vLife.x) * (0.25 + 0.75 * grain);
    float body = smoothstep(border, border + 0.045, field);
    float rim = body * (1.0 - smoothstep(border + 0.03, border + 0.19, field));
    // A back-run: where the paper was wettest the pigment was pushed away from the middle.
    float pale = smoothstep(border + 0.34, border + 0.62, field);
    float load = clamp(0.74 + 0.26 * rim - 0.26 * pale + 0.20 * (grain - 0.5) + 0.14 * (wash.g - 0.5), 0.0, 1.0);
    vec3 colour = vPigment.rgb * (1.0 - 0.20 * rim) * mix(1.0, 0.94, grain);
    // Outside the border the wet paper carried a little colour further: a faint halo with no edge.
    float bleed = 0.22 * smoothstep(border - 0.20, border, field) * (1.0 - body);
    float alpha = (body * load + bleed) * life.y * vPigment.a * uStrength * (1.0 - smoothstep(0.0, 0.55, uMix));
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(colour * colour, alpha);
    #include <colorspace_fragment>
  }
`;

const dotVertex = /* glsl */ `
  attribute vec4 aPlace;   // x, y, z, size
  attribute vec4 aLife;    // seconds of one life, start, delay, seed
  attribute vec3 aPigment;
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vPigment;
  varying vec2 vThere;     // how much of it is there, seed
  void main() {
    float t = uTime / aLife.x + aLife.y;
    float u = fract(t), turn = floor(t);
    vec3 other = fract(sin((turn + 1.0) * vec3(91.7, 13.37, 57.1) + aLife.w * 67.0) * 43758.5453) - 0.5;
    // A dot lands (a quick, soft swell), sits, and fades with its bloom.
    float land = smoothstep(aLife.z, aLife.z + 0.035, u);
    float size = aPlace.w * (0.35 + 0.65 * land) * (1.0 + 0.10 * sin(u * 40.0) * (1.0 - smoothstep(aLife.z, aLife.z + 0.12, u)));
    vec3 world = aPlace.xyz + vec3(other.xy * 6.0, 0.0);
    world.y += 3.0 * u;
    world += vec3(position.xy * size, 0.0);
    vUv = position.xy * 2.0;
    vPigment = aPigment;
    vThere = vec2(land * (1.0 - smoothstep(0.70, 0.96, u)), aLife.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;
const dotFragment = /* glsl */ `
  uniform float uMix, uStrength;
  varying vec2 vUv;
  varying vec3 vPigment;
  varying vec2 vThere;
  ${WASH_GLSL}
  void main() {
    float wobble = jpNoise(vUv * 2.2 + vThere.y * 50.0) - 0.5;
    float r = length(vUv) + 0.28 * wobble;
    float body = 1.0 - smoothstep(0.80, 0.92, r);
    float rim = smoothstep(0.50, 0.82, r) * body;
    float alpha = body * (0.55 + 0.35 * rim) * vThere.x * uStrength * (1.0 - smoothstep(0.0, 0.55, uMix));
    if (alpha < 0.004) discard;
    vec3 colour = vPigment * (1.0 - 0.18 * rim);
    gl_FragColor = vec4(colour * colour, alpha);
    #include <colorspace_fragment>
  }
`;

export function createJpBloom(ctx: SceneContext, shared: JpShared) {
  const rnd = mulberry32(977);
  const [cx, cy, cz] = BLOOM_CENTRE;
  const list = ctx.small ? BLOOMS.filter((_, i) => i < 5 || i > 8) : BLOOMS;
  const place: number[] = [], life: number[] = [], pigment: number[] = [];
  for (const [dx, dy, dz, size, colour, seconds, start, climb, strength] of list) {
    place.push(cx + dx, cy + dy, cz + dz, size);
    life.push(seconds, start, climb, rnd());
    pigment.push(...display(colour), strength);
  }
  const dPlace: number[] = [], dLife: number[] = [], dPigment: number[] = [];
  const dots = ctx.small ? DOTS / 2 : DOTS;
  for (let i = 0; i < dots; i++) {
    const [dx, dy, dz, size, colour, seconds, start] = list[i % Math.min(list.length, 9)];
    // Thrown out of the bloom, most of them up and to the sides; a few far away.
    const angle = rnd() * Math.PI * 2, far = size * (0.25 + 0.75 * Math.pow(rnd(), 0.7)) * (rnd() < 0.15 ? 1.7 : 1);
    dPlace.push(cx + dx + Math.cos(angle) * far, cy + dy + Math.sin(angle) * far * 0.8 + far * 0.25, cz + dz + 1 + rnd() * 3, 0.6 + 2.5 * rnd() * rnd());
    dLife.push(seconds, start, 0.06 + 0.42 * rnd(), rnd());
    dPigment.push(...display(rnd() < 0.7 ? colour : list[Math.floor(rnd() * list.length)][4]));
  }
  const uniforms = { uTime: shared.uTime, uMix: shared.uMix, tWash: shared.tWash, uStrength: { value: 1 } };
  const options = { transparent: true, depthWrite: false, side: THREE.DoubleSide } as const;
  const bloomGeometry = instancedQuads(list.length, { aPlace: { size: 4, data: place }, aLife: { size: 4, data: life }, aPigment: { size: 4, data: pigment } });
  const bloomMaterial = new THREE.ShaderMaterial({ uniforms, vertexShader: bloomVertex, fragmentShader: bloomFragment, ...options });
  const dotGeometry = instancedQuads(dots, { aPlace: { size: 4, data: dPlace }, aLife: { size: 4, data: dLife }, aPigment: { size: 3, data: dPigment } });
  const dotMaterial = new THREE.ShaderMaterial({ uniforms, vertexShader: dotVertex, fragmentShader: dotFragment, ...options });
  const bloom = new THREE.Mesh(bloomGeometry, bloomMaterial), spots = new THREE.Mesh(dotGeometry, dotMaterial);
  bloom.name = 'jp-bloom'; spots.name = 'jp-bloom-dots';
  bloom.frustumCulled = spots.frustumCulled = false;
  bloom.renderOrder = 7; spots.renderOrder = 8;
  ctx.scene.add(bloom, spots);
  return {
    uniforms,
    dispose() {
      ctx.scene.remove(bloom, spots);
      bloomGeometry.dispose(); dotGeometry.dispose(); bloomMaterial.dispose(); dotMaterial.dispose();
    },
  };
}
