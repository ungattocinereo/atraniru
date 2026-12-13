import * as THREE from 'three';
import type { SceneContext } from './scene';
import { JP, linear, type JpShared } from './jp-wash';
import { toyChunk } from './meshkit';
import { mulberry32 } from './volley';

// Rows of small white and pastel umbrellas on the sand in front of the viaduct, as on the concept sheet. The rows run
// along the waterline; a place is taken only where the loaded model has free dry sand (no lido furniture, no stream,
// no rocks), so the rows follow whatever beach the model has. Each umbrella leans a little in the breeze.

const ROW = 3.7, PITCH = 3.5;                 // metres between rows and between umbrellas of a row
const ALONG: [number, number] = [Math.SQRT1_2, -Math.SQRT1_2];   // the waterline of the beach runs north-east
const SEAWARD: [number, number] = [Math.SQRT1_2, Math.SQRT1_2];
const FIELD = { x: 2, z: 38, along: 34, across: 26 };            // middle of the beach and half its size, metres
const CANOPY = 8;                              // panels

const vertex = /* glsl */ `
  attribute float aPart;      // 0, 1 alternate panels, 2 pole
  attribute vec3 aTint, aTint2;
  attribute float aSeed;
  uniform float uMix, uTime;
  varying vec3 vCol;
  ${toyChunk}
  void main() {
    // The breeze comes in slow gusts that cross the beach; the pole bends from its foot.
    vec3 at = instanceMatrix[3].xyz;
    float gust = 0.5 + 0.5 * sin(uTime * 0.37 - at.x * 0.05 - at.z * 0.03);
    float lean = (0.020 + 0.045 * gust) * sin(uTime * 1.25 + aSeed * 6.283) + 0.018 * sin(uTime * 2.9 + aSeed * 40.0);
    float nod = 0.022 * sin(uTime * 0.83 + aSeed * 17.0);
    vec3 p = position;
    p.x += p.y * lean; p.z += p.y * nod;
    vec3 n = normalize(mat3(instanceMatrix) * normal);
    vec3 base = aPart < 0.5 ? aTint : aPart < 1.5 ? aTint2 : vec3(0.80, 0.82, 0.84);
    vCol = toyNight(base * toyShade(n), uMix);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
  }
`;
const fragment = /* glsl */ `
  varying vec3 vCol;
  void main() {
    gl_FragColor = vec4(vCol, 1.0);
    #include <colorspace_fragment>
  }
`;
// The shade under an umbrella: one soft cool touch on the sand, so that a white canopy reads on pale sand.
const shadeVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xz;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const shadeFragment = /* glsl */ `
  uniform float uMix;
  varying vec2 vUv;
  void main() {
    float body = 1.0 - smoothstep(0.55, 1.0, length(vUv));
    vec3 colour = vec3(0.55, 0.60, 0.72);
    gl_FragColor = vec4(colour * colour, body * mix(0.58, 0.18, uMix));
    #include <colorspace_fragment>
  }
`;

function umbrella(): THREE.BufferGeometry {
  const position: number[] = [], normal: number[] = [], part: number[] = [];
  const top = 2.55, rim = 2.05, radius = 1.3;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const tri = (p: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) => {
    a.set(ax, ay, az); b.set(bx, by, bz); c.set(cx, cy, cz);
    n.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
    position.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    for (let i = 0; i < 3; i++) { normal.push(n.x, n.y, n.z); part.push(p); }
  };
  for (let i = 0; i < CANOPY; i++) {
    const t0 = (i / CANOPY) * Math.PI * 2, t1 = ((i + 1) / CANOPY) * Math.PI * 2;
    tri(i % 2, 0, top, 0, Math.sin(t1) * radius, rim, Math.cos(t1) * radius, Math.sin(t0) * radius, rim, Math.cos(t0) * radius);
  }
  for (let i = 0; i < 3; i++) {
    const t0 = (i / 3) * Math.PI * 2, t1 = ((i + 1) / 3) * Math.PI * 2, r = 0.055;
    const x0 = Math.sin(t0) * r, z0 = Math.cos(t0) * r, x1 = Math.sin(t1) * r, z1 = Math.cos(t1) * r;
    tri(2, x0, 0, z0, x0, top - 0.1, z0, x1, top - 0.1, z1);
    tri(2, x0, 0, z0, x1, top - 0.1, z1, x1, 0, z1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return geometry;
}

export function createJpBeach(ctx: SceneContext, shared: JpShared) {
  const { surface, shore } = ctx;
  const rnd = mulberry32(1203);
  const sea = ctx.manifest.seaLevel;
  const spots: Array<[number, number, number]> = [];
  const free = (x: number, z: number) => {
    const y = surface.top(x, z, ['shore']);
    if (y === undefined || y < sea + 0.75 || y > sea + 3.4) return undefined;
    if ((surface.top(x, z, ['town', 'landmarks']) ?? -1) > y + 0.3) return undefined;
    // Dry sand at least five metres from the water, and level: no rocks, no bank of the stream.
    if (shore && shore.distance(x, z) > -5) return undefined;
    for (let k = 0; k < 6; k++) {
      const dx = Math.cos(k * 1.047) * 1.9, dz = Math.sin(k * 1.047) * 1.9;
      if (surface.top(x + dx, z + dz, ['props']) !== undefined) return undefined;
      const near = surface.top(x + dx, z + dz, ['shore']);
      if (near === undefined || Math.abs(near - y) > 0.45) return undefined;
    }
    return surface.top(x, z, ['props']) === undefined ? y : undefined;
  };
  const limit = ctx.small ? 60 : 130;
  for (let r = -FIELD.across; r <= FIELD.across && spots.length < limit; r += ROW) {
    for (let s = -FIELD.along; s <= FIELD.along && spots.length < limit; s += PITCH) {
      const x = FIELD.x + ALONG[0] * s + SEAWARD[0] * r, z = FIELD.z + ALONG[1] * s + SEAWARD[1] * r;
      const y = free(x, z);
      if (y !== undefined) spots.push([x, y, z]);
    }
  }

  const geometry = umbrella();
  // Deeper than the palette: the painted look thins the colour of everything that faces the sky.
  const tints = [JP.white, JP.white, '#5F9AD6', '#EFC440', '#EC86A8', '#5FBFA9', '#E5675A', '#5F9AD6'].map(linear);
  const white = linear(JP.white);
  const tint = new Float32Array(spots.length * 3), tint2 = new Float32Array(spots.length * 3), seed = new Float32Array(spots.length);
  const material = new THREE.ShaderMaterial({ uniforms: { uMix: shared.uMix, uTime: shared.uTime }, vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, spots.length));
  const shadeGeometry = new THREE.CircleGeometry(1, 12);
  shadeGeometry.rotateX(-Math.PI / 2);
  const shadeMaterial = new THREE.ShaderMaterial({ uniforms: { uMix: shared.uMix }, vertexShader: shadeVertex, fragmentShader: shadeFragment, transparent: true, depthWrite: false });
  const shade = new THREE.InstancedMesh(shadeGeometry, shadeMaterial, Math.max(1, spots.length));
  const pose = new THREE.Object3D();
  spots.forEach(([x, y, z], i) => {
    const size = 0.86 + 0.2 * rnd();
    pose.position.set(x + (rnd() - 0.5) * 0.5, y - 0.05, z + (rnd() - 0.5) * 0.5);
    pose.rotation.set(0, rnd() * Math.PI, 0);
    pose.scale.setScalar(size);
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    // The shade falls to the north-east of the pole (the sun of the sheet stands in the south-west).
    pose.position.set(pose.position.x + 0.8, y + 0.07, pose.position.z - 0.7);
    pose.rotation.set(0, 0.8, 0);
    pose.scale.set(1.75 * size, 1, 1.25 * size);
    pose.updateMatrix();
    shade.setMatrixAt(i, pose.matrix);
    // A whole row keeps one colour now and then, as a lido does; the rest are mixed, mostly white.
    const c = tints[Math.floor(rnd() * tints.length)], striped = rnd() < 0.35;
    tint.set([c.r, c.g, c.b], i * 3);
    tint2.set(striped ? [white.r, white.g, white.b] : [c.r, c.g, c.b], i * 3);
    seed[i] = rnd();
  });
  geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
  geometry.setAttribute('aTint2', new THREE.InstancedBufferAttribute(tint2, 3));
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
  mesh.count = shade.count = spots.length;
  mesh.name = 'jp-umbrellas'; shade.name = 'jp-umbrella-shade';
  mesh.frustumCulled = shade.frustumCulled = false;
  shade.renderOrder = 1;
  ctx.scene.add(shade, mesh);
  return {
    count: spots.length,
    dispose() {
      ctx.scene.remove(shade, mesh);
      geometry.dispose(); shadeGeometry.dispose(); material.dispose(); shadeMaterial.dispose();
      mesh.dispose(); shade.dispose();
    },
  };
}
