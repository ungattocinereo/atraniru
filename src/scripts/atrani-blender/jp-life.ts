import * as THREE from 'three';
import type { SceneContext } from './scene';
import { JP, linear, type JpShared } from './jp-wash';
import { toyChunk } from './meshkit';
import { mulberry32 } from './volley';

// The life of the scene in the colours of the concept sheet: cars and motorboats smaller and pastel (blue, red, yellow,
// white, mint), gulls ink-grey, and a handful of little pastel rowing boats in the bay and on the west beach.
// Cars, boats and gulls keep their own layers and their motion; only their vertex shaders get a new first line.

const PALETTE = [JP.blue, JP.red, JP.yellow, JP.white, JP.mint];

const PASTEL_GLSL = /* glsl */ `
  uniform vec3 uJpPalette[${PALETTE.length}];
  // The same vehicle keeps its colour: the pastel is chosen by the colour its layer gave it.
  vec3 jpPastel(vec3 c) {
    float pick = fract(dot(c, vec3(3.17, 7.71, 13.37)) + c.r * c.b * 5.3) * ${PALETTE.length}.0;
    vec3 colour = uJpPalette[0];
    ${PALETTE.map((_, i) => i ? `if (pick > ${i}.0) colour = uJpPalette[${i}];` : '').join('\n    ')}
    return colour;
  }
`;

function repaint(mesh: THREE.Object3D | undefined, scale: number, uniforms: Record<string, THREE.IUniform>, both: boolean): boolean {
  const material = (mesh as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined;
  const from = 'vec3 base = toyColour(aPart, aTint, aTint2, uMix);', place = 'instanceMatrix * vec4(position, 1.0);';
  if (!material?.vertexShader?.includes(from) || !material.vertexShader.includes(place)) return false;
  material.vertexShader = material.vertexShader
    .replace('void main() {', `${PASTEL_GLSL}\n  void main() {\n    vec3 jpAt = position * ${scale.toFixed(2)};`)
    .replace(from, `vec3 base = toyColour(aPart, jpPastel(aTint), ${both ? 'jpPastel(aTint2.zxy)' : 'aTint2'}, uMix);`)
    .replace(place, 'instanceMatrix * vec4(jpAt, 1.0);');
  Object.assign(material.uniforms, uniforms);
  material.needsUpdate = true;
  return true;
}

function inkGull(mesh: THREE.Object3D | undefined, uniforms: Record<string, THREE.IUniform>): boolean {
  const material = (mesh as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined;
  const from = 'aColour * toyShade(n)';
  if (!material?.vertexShader?.includes(from) || material.vertexShader.includes('uJpGull')) return !!material;
  // Light parts stay a pale wash, dark wing tips become ink.
  material.vertexShader = material.vertexShader
    .replace('void main() {', 'uniform vec3 uJpGull;\n  void main() {')
    .replace(from, 'mix(uJpGull * 0.55, mix(uJpGull, vec3(0.80, 0.83, 0.85), 0.55), smoothstep(0.1, 0.7, dot(aColour, vec3(0.333)))) * toyShade(n)');
  Object.assign(material.uniforms, uniforms);
  material.needsUpdate = true;
  return true;
}

const boatVertex = /* glsl */ `
  attribute float aPart;      // 0 hull, 1 inside, 2 thwart and gunwale
  attribute vec3 aTint, aTint2;
  attribute float aFloat;     // 1 afloat, 0 on the sand
  uniform float uMix, uTime;
  varying vec3 vCol;
  ${toyChunk}
  void main() {
    vec3 at = instanceMatrix[3].xyz;
    float phase = at.x * 0.13 + at.z * 0.09;
    vec3 p = position;
    // Afloat: the boat swings about its mooring, rolls and rides the swell.
    float yaw = aFloat * 0.24 * sin(uTime * 0.11 + phase * 2.3);
    p.xz = mat2(cos(yaw), sin(yaw), -sin(yaw), cos(yaw)) * p.xz;
    p.y += aFloat * (p.x * 0.11 * sin(uTime * 1.05 + phase) + p.z * 0.05 * sin(uTime * 0.8 + phase * 1.7) + 0.10 * sin(uTime * 0.9 + phase));
    vec3 n = normalize(mat3(instanceMatrix) * normal);
    vec3 base = aPart < 0.5 ? aTint : aPart < 1.5 ? vec3(0.90, 0.89, 0.84) : aTint2;
    vCol = toyNight(base * toyShade(n), uMix);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
  }
`;
const boatFragment = /* glsl */ `
  varying vec3 vCol;
  void main() {
    gl_FragColor = vec4(vCol, 1.0);
    #include <colorspace_fragment>
  }
`;

function rowingBoat(): THREE.BufferGeometry {
  // Plan of the gunwale (x, z), bow at +z; the keel line is the same plan drawn in.
  const plan: Array<[number, number]> = [[0, 1.95], [0.5, 1.2], [0.72, 0.1], [0.66, -1.1], [0.4, -1.75], [-0.4, -1.75], [-0.66, -1.1], [-0.72, 0.1], [-0.5, 1.2]];
  const position: number[] = [], normal: number[] = [], part: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  const tri = (p: number, q: number[][], up = false) => {
    a.fromArray(q[0]); b.fromArray(q[1]); c.fromArray(q[2]);
    n.copy(b).sub(a).cross(m.copy(c).sub(a)).normalize();
    m.copy(a).add(b).add(c).divideScalar(3);
    // Outward: away from the middle of the boat (or up, for the inside).
    const out = up ? n.y : n.x * m.x + n.z * m.z + n.y * (m.y - 0.3) * 0.2;
    if (out < 0) { n.negate(); q = [q[0], q[2], q[1]]; }
    for (const v of q) { position.push(v[0], v[1], v[2]); normal.push(n.x, n.y, n.z); part.push(p); }
  };
  const top = 0.46, keel = -0.22, floor = 0.16;
  for (let i = 0; i < plan.length; i++) {
    const [x0, z0] = plan[i], [x1, z1] = plan[(i + 1) % plan.length];
    const low = (x: number, z: number) => [x * 0.5, keel, z * 0.86];
    tri(0, [[x0, top, z0], [x1, top, z1], low(x1, z1)]);
    tri(0, [[x0, top, z0], low(x1, z1), low(x0, z0)]);
    tri(1, [[0, floor, 0], [x0 * 0.82, floor, z0 * 0.9], [x1 * 0.82, floor, z1 * 0.9]], true);
    // The gunwale: a narrow band between the hull and the inside.
    tri(2, [[x0, top, z0], [x1, top, z1], [x1 * 0.82, top - 0.04, z1 * 0.9]], true);
    tri(2, [[x0, top, z0], [x1 * 0.82, top - 0.04, z1 * 0.9], [x0 * 0.82, top - 0.04, z0 * 0.9]], true);
  }
  for (const z of [-0.55, 0.6]) {
    tri(2, [[-0.66, top - 0.06, z - 0.13], [0.66, top - 0.06, z - 0.13], [0.66, top - 0.06, z + 0.13]], true);
    tri(2, [[-0.66, top - 0.06, z - 0.13], [0.66, top - 0.06, z + 0.13], [-0.66, top - 0.06, z + 0.13]], true);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return geometry;
}

// Where the little boats lie (world x, z): out in the bay, clear of the moorings and of the lanes of the motorboats
// as far as a still picture can tell; and hauled out on the west beach.
const AFLOAT: Array<[number, number]> = [[-20, 80], [4, 94], [27, 86], [47, 72], [64, 99], [-37, 106], [12, 121], [40, 114], [73, 66], [90, 88], [-9, 136], [58, 131], [-52, 126], [104, 112]];
const ASHORE: Array<[number, number]> = [[-38, 33], [-33, 39], [-40, 45], [-30, 29], [-36, 51], [-27, 44], [-42, 38]];

export function createJpLife(ctx: SceneContext, shared: JpShared) {
  const palette = { uJpPalette: { value: PALETTE.map(h => { const c = linear(h); return new THREE.Vector3(c.r, c.g, c.b); }) } };
  const gull = { uJpGull: { value: (c => new THREE.Vector3(c.r, c.g, c.b))(linear(JP.gull)) } };
  const done = {
    cars: repaint(ctx.scene.getObjectByName('traffic-car'), 0.84, palette, false),
    scooters: repaint(ctx.scene.getObjectByName('traffic-scooter'), 0.9, palette, false),
    motorboats: repaint(ctx.scene.getObjectByName('sea-motorboats'), 0.8, palette, true),
    details: repaint(ctx.scene.getObjectByName('sea-small-boat-details'), 1, palette, true),
    gulls: inkGull(ctx.scene.getObjectByName('gulls'), gull) && inkGull(ctx.scene.getObjectByName('gulls-perched'), gull),
  };

  const rnd = mulberry32(58);
  const sea = ctx.manifest.seaLevel;
  const places: Array<{ x: number; y: number; z: number; float: number; turn: number }> = [];
  for (const [x, z] of ctx.small ? AFLOAT.slice(0, 8) : AFLOAT) {
    if (ctx.shore && ctx.shore.distance(x, z) < 5) continue;
    places.push({ x, y: sea + 0.04, z, float: 1, turn: rnd() * Math.PI * 2 });
  }
  for (const [x, z] of ASHORE) {
    const y = ctx.surface.top(x, z, ['shore']);
    if (y === undefined || y < sea + 0.6 || y > sea + 4 || ctx.surface.top(x, z, ['props']) !== undefined) continue;
    if (ctx.shore && ctx.shore.distance(x, z) > -3) continue;
    places.push({ x, y: y + 0.2, z, float: 0, turn: 0.75 + (rnd() - 0.5) * 0.7 });
  }
  const geometry = rowingBoat();
  const tints = ['#5F9AD6', '#E5675A', '#EFC440', JP.white, '#5FBFA9', JP.white].map(linear);
  const tint = new Float32Array(places.length * 3), tint2 = new Float32Array(places.length * 3), afloat = new Float32Array(places.length);
  const material = new THREE.ShaderMaterial({ uniforms: { uMix: shared.uMix, uTime: shared.uTime }, vertexShader: boatVertex, fragmentShader: boatFragment });
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, places.length));
  const pose = new THREE.Object3D();
  places.forEach((p, i) => {
    pose.position.set(p.x, p.y, p.z);
    pose.rotation.set(0, p.turn, 0);
    pose.scale.setScalar(1.7 + 0.4 * rnd());
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    const c = tints[i % tints.length], d = tints[(i + 3) % tints.length];
    tint.set([c.r, c.g, c.b], i * 3);
    tint2.set([d.r, d.g, d.b], i * 3);
    afloat[i] = p.float;
  });
  geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
  geometry.setAttribute('aTint2', new THREE.InstancedBufferAttribute(tint2, 3));
  geometry.setAttribute('aFloat', new THREE.InstancedBufferAttribute(afloat, 1));
  mesh.count = places.length;
  mesh.name = 'jp-boats';
  mesh.frustumCulled = false;
  ctx.scene.add(mesh);
  return {
    done, boats: places.length,
    dispose() { ctx.scene.remove(mesh); geometry.dispose(); material.dispose(); mesh.dispose(); },
  };
}
