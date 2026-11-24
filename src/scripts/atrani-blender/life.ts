import * as THREE from 'three';
import type { Layer, SceneContext } from './scene';
import type { Manifest } from './load';
import { mulberry32 } from './volley';
import { gullModel } from './gull-model';
import { toyChunk } from './meshkit';
import type { Perch } from './lifesim';
import type { Surface } from './surface';
import { sampleSwell } from './surf';

type Boat = { node: THREE.Object3D; y: number; quat: THREE.Quaternion; phase: number; ax: number; az: number; swing: number };

export type BoatGround = { height(x: number, z: number): number };

// Moorings: just shoreward of the rock breakwater that stands in the water off the beach (the glb's own
// three boats already lie here; scene x, z). The runtime hiding of surplus boats is a no-op now.
export const MOORINGS: Array<[number, number]> = [[14, 146.5], [-6, 152.5], [-28, 160]];

const MOORED_SCALE = 1.5;

// Boats: exactly three of the boats afloat stay (moored in the bay, swinging slowly about their anchor
// and following the rendered swell); the others afloat are hidden. Boats on the sand stay put.
// The moored hulls sit in the water up to about a third of their height.
export function createBoats(town: THREE.Group, reducedMotion: boolean, ground?: BoatGround, seaLevel = 0, moored?: THREE.Object3D[]): Layer {
  const group = town.getObjectByName('boats');
  const boats: Boat[] = [];
  const box = new THREE.Box3();
  const centre = new THREE.Vector3();
  let beached = 0, hidden = 0;
  const afloat: Array<{ node: THREE.Object3D; i: number }> = [];
  group?.updateMatrixWorld(true);
  group?.children.forEach((node, i) => {
    box.setFromObject(node);
    box.getCenter(centre);
    const under = ground ? ground.height(centre.x, centre.z) : -Infinity;
    // Afloat = the ground under the hull is clearly below the water.
    if (under > seaLevel - 0.35) { beached++; return; }
    afloat.push({ node, i });
  });
  // The three nearest to the moorings stay, one each.
  const taken = new Set<number>();
  const keep = new Map<number, [number, number]>();
  for (const m of MOORINGS) {
    let best = -1, bd = Infinity;
    afloat.forEach((a, k) => {
      if (taken.has(k)) return;
      const d = Math.hypot(a.node.position.x - m[0], a.node.position.z - m[1]);
      if (d < bd) { bd = d; best = k; }
    });
    if (best >= 0) { taken.add(best); keep.set(best, m); }
  }
  afloat.forEach(({ node, i }, k) => {
    const m = keep.get(k);
    if (!m) { node.visible = false; hidden++; return; }
    // The three moored boats read as specks from the start view: drawn 1.5 times larger (the town is a toy).
    node.scale.multiplyScalar(MOORED_SCALE);
    node.updateMatrixWorld(true);
    box.setFromObject(node);
    const hull = box.max.y - box.min.y;
    // Waterline about 35 % up the hull (the group carries no rotation or scale).
    const sink = box.min.y - (seaLevel - 0.35 * hull);
    node.position.y -= sink;
    node.position.x = m[0]; node.position.z = m[1];
    boats.push({
      node, y: node.position.y, quat: node.quaternion.clone(),
      phase: i * 1.7, ax: m[0], az: m[1], swing: 0.36 + 0.08 * (k % 3),
    });
    moored?.push(node);
  });
  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  if (debug) debug.boats = { afloat: boats.length, hidden, beached, moored: boats.map(b => [b.ax, b.az]) };

  const roll = new THREE.Quaternion();
  const pitch = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1), xAxis = new THREE.Vector3(1, 0, 0), yAxis = new THREE.Vector3(0, 1, 0);
  const forward = new THREE.Vector3();
  const pose = (b: Boat, time: number) => {
    // Keep enough slack to swing without putting the fixed buoy under the gunwale.
    const w = (2 * Math.PI * time) / (26 + b.phase * 3) + b.phase;
    const x = b.ax + 0.9 * Math.cos(w);
    const z = b.az + 0.65 * Math.sin(w);
    b.node.position.set(x, b.y + 0.58 * sampleSwell(x, z, time), z);
    turn.setFromAxisAngle(yAxis, b.swing * Math.sin(w * 0.8 + 1));
    b.node.quaternion.copy(turn).multiply(b.quat);
    forward.copy(zAxis).applyQuaternion(b.node.quaternion);
    const dx = forward.x, dz = forward.z;
    const port = sampleSwell(x + dz, z - dx, time);
    const starboard = sampleSwell(x - dz, z + dx, time);
    const fore = sampleSwell(x + dx * 2, z + dz * 2, time);
    const aft = sampleSwell(x - dx * 2, z - dz * 2, time);
    roll.setFromAxisAngle(zAxis, Math.atan2(port - starboard, 2));
    pitch.setFromAxisAngle(xAxis, Math.atan2(aft - fore, 4));
    b.node.quaternion.multiply(roll).multiply(pitch);
  };
  return {
    update(_dt, time) {
      if (reducedMotion) return;
      for (const b of boats) pose(b, time);
    },
    setReducedMotion(value) { reducedMotion = value; },
    active() { return !reducedMotion && boats.length > 0 ? 'low' : false; },
    dispose() {
      for (const b of boats) b.node.quaternion.copy(b.quat);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Gulls

export const GULLS_FLYING = true;
export const GULL_PERCH_KINDS = ['groyne', 'rock', 'beach', 'boat', 'lamp', 'roof'] as const;
export const GULL_PERCHED_MAX = 8;
// Horizontal ellipses in world metres. The first follows the beach, the second crosses
// the open bay, and the third follows the outside of the breakwater.
const GULL_CIRCUITS = [
  { x: 4, z: 58, rx: 26, rz: 9, y: 11, speed: 0.20, phase: 0.8, scale: 0.65 },
  { x: 16, z: 96, rx: 35, rz: 14, y: 15, speed: -0.17, phase: 2.1, scale: 0.61 },
  { x: -12, z: 130, rx: 24, rz: 17, y: 9, speed: 0.18, phase: 4.4, scale: 0.56 },
];
const FLIGHT_START = 23;
const FLIGHT_SECONDS = 4.8;
const FLIGHT_GAP = 39;
const mixValue = (a: number, b: number, t: number) => a + (b - a) * t;

const gullVertex = /* glsl */ `
  attribute vec3 aColour;
  attribute float aWing;
  uniform float uMix, uFlap;
  varying vec3 vCol;
  ${toyChunk}
  void main() {
    vec3 p = position;
    vec3 n = normal;
    if (abs(aWing) > 0.5) {
      float phase = float(gl_InstanceID) * 2.4;
      float glide = smoothstep(-0.2, 0.8, sin(uFlap * 0.9 + phase));
      float beat = 0.12 + 0.75 * glide * sin(uFlap * 7.5 + phase);
      float angle = beat * aWing * (0.65 + 0.25 * smoothstep(0.5, 1.6, abs(p.x)));
      mat2 bend = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
      vec2 shoulder = vec2(0.13 * aWing, 0.25);
      p.xy = shoulder + bend * (p.xy - shoulder);
      n.xy = bend * n.xy;
    }
    n = normalize(mat3(instanceMatrix) * n);
    vCol = mix(aColour * toyShade(n), aColour * vec3(0.16, 0.18, 0.24), uMix);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
  }
`;
const gullFragment = /* glsl */ `
  varying vec3 vCol;
  void main() {
    gl_FragColor = vec4(vCol, 1.0);
    #include <colorspace_fragment>
  }
`;

// Perch candidates from the dossier (Blender x, y), the kind says how the surface is found.
// 'ground': the top surface under the point; 'high': the highest surface within a few metres
// (a lamp head, a roof ridge, a gunwale).
const PERCH_SPOTS: Array<[number, number, 'ground' | 'high', string]> = [
  // wet dark sand at the waterline of the lido beach and the free sand to the east
  [11.1, -50.9, 'ground', 'beach'], [18.4, -43.1, 'ground', 'beach'], [25.7, -35.8, 'ground', 'beach'], [31, -31, 'ground', 'beach'],
  [8, -57, 'ground', 'beach'], [14, -50, 'ground', 'beach'], [22, -40, 'ground', 'beach'], [28, -33.5, 'ground', 'beach'], [34, -29, 'ground', 'beach'],
  [-2, -58, 'ground', 'beach'], [6, -56, 'ground', 'beach'],
  // the west beach (dark sand, hauled boats)
  [-30, -62, 'ground', 'beach'], [-27, -52, 'ground', 'beach'], [-16, -84, 'ground', 'beach'], [-24, -92, 'ground', 'beach'], [-33, -80, 'ground', 'beach'],
  // dark rocks at the foot of the church promontory
  [60, -27, 'high', 'rock'], [68, -26, 'high', 'rock'], [64, -31, 'high', 'rock'], [56, -36, 'high', 'rock'], [72, -22, 'high', 'rock'],
  [-10.6, -44.6, 'high', 'groyne'], [-19, -49.3, 'high', 'groyne'], [-14.6, -66.5, 'high', 'groyne'],
  [-4, -44, 'high', 'boat'], [-39, -57, 'high', 'boat'], [-42, -70, 'high', 'boat'],
  [87.55, 48.35, 'ground', 'lamp'], [87.55, 54.25, 'ground', 'lamp'], [70, 2, 'high', 'roof'],
];

// Where birds can stand: every spot above is checked against the model that is loaded now.
export function findPerches(surface: Surface): Perch[] {
  const out: Perch[] = [];
  for (const [bx, by, mode, kind] of PERCH_SPOTS) {
    const x = bx, z = -by;
    let best: { x: number; y: number; z: number } | undefined;
    const tries: Array<[number, number]> = [[0, 0]];
    if (mode === 'high') {
      const r = kind === 'roof' ? 1.4 : 2.2;
      for (let k = 0; k < 8; k++) tries.push([Math.cos(k * 0.785) * r, Math.sin(k * 0.785) * r]);
    }
    for (const [dx, dz] of tries) {
      const h = surface.top(x + dx, z + dz);
      if (h === undefined) continue;
      if (!best || h > best.y) best = { x: x + dx, y: h, z: z + dz };
    }
    if (!best || best.y < 0.15 || best.y > 70) continue;
    const minHeight = kind === 'lamp' ? 32 : kind === 'roof' ? 39 : 0.3;
    const maxHeight = kind === 'lamp' ? 35 : kind === 'roof' ? 49 : 10;
    if (best.y < minHeight || best.y > maxHeight) continue;
    const support = kind === 'boat' ? 'props' : kind === 'lamp' || kind === 'roof' ? 'landmarks' : 'shore';
    if (Math.abs((surface.top(best.x, best.z, [support]) ?? -1) - best.y) > 0.05) continue;
    if (out.some(p => Math.hypot(p.x - best!.x, p.z - best!.z) < 2.5)) continue;
    out.push({ x: best.x, y: best.y, z: best.z, kind });
  }
  return out;
}

export function createGullLayer(ctx: SceneContext): Layer {
  const source = ctx.town.getObjectByName('gull');
  if (source) source.visible = false;
  const candidates = findPerches(ctx.surface);
  const perches: Perch[] = [];
  const limit = ctx.small ? 6 : GULL_PERCHED_MAX;
  // Take one support of each kind first so a bank of rock candidates cannot consume the flock.
  for (let rank = 0; perches.length < limit; rank++) {
    const oldCount = perches.length;
    for (const kind of GULL_PERCH_KINDS) {
      const candidate = candidates.filter(p => p.kind === kind)[rank];
      if (candidate && perches.length < limit) perches.push(candidate);
    }
    if (perches.length === oldCount) break;
  }

  // One bird travels between neighboring promontory rocks. These sites are high and close
  // to the town, well behind the foreground water and away from the road and roofs.
  const sourceIndex = perches.findIndex(p => p.kind === 'rock');
  const home = perches[sourceIndex];
  const neighbor = home && candidates.find(p => p.kind === 'rock' && !perches.includes(p)
    && p.z < 45 && Math.hypot(p.x - home.x, p.z - home.z) < 18);
  const canFly = GULLS_FLYING && !!neighbor && home.z < 45;

  const uniforms = { uMix: ctx.materials.shared.uMix, uFlap: { value: 0 } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: gullVertex, fragmentShader: gullFragment, side: THREE.DoubleSide });
  const sitting = new THREE.InstancedMesh(gullModel(false), material, perches.length);
  const circuits = GULLS_FLYING ? GULL_CIRCUITS.slice(0, ctx.small ? 2 : 3) : [];
  const flying = new THREE.InstancedMesh(gullModel(true), material, 1 + circuits.length);
  sitting.name = 'gulls-perched';
  flying.name = 'gulls';
  sitting.frustumCulled = flying.frustumCulled = false;
  ctx.scene.add(sitting, flying);

  const pose = new THREE.Object3D();
  const poses: Array<Perch & { mode: 'flying' | 'perched'; ground: number }> = [];
  function place(time: number) {
    const sinceStart = time - FLIGHT_START;
    const period = sinceStart < 0 ? -1 : Math.floor(sinceStart / FLIGHT_GAP);
    const u = (sinceStart - period * FLIGHT_GAP) / FLIGHT_SECONDS;
    const airborne = canFly && period >= 0 && u < 1;
    let count = 0, flyingCount = 0;
    pose.scale.setScalar(1);
    uniforms.uFlap.value = time;
    for (let i = 0; i < perches.length; i++) {
      const commuting = canFly && sourceIndex === i && period >= 0;
      const from = commuting && neighbor && period % 2 !== 0 ? neighbor : perches[i];
      const to = from === neighbor ? home : neighbor;
      if (commuting && airborne && to) {
        const lift = Math.sin(Math.PI * u);
        const x = mixValue(from.x, to.x, u);
        const y = mixValue(from.y, to.y, u) + 3.8 * lift;
        const z = mixValue(from.z, to.z, u);
        pose.position.set(x, y, z);
        pose.rotation.set(-0.28 * Math.cos(Math.PI * u), Math.atan2(to.x - from.x, to.z - from.z), 0, 'YXZ');
        pose.updateMatrix();
        flying.setMatrixAt(flyingCount++, pose.matrix);
        poses[i] = { x, y, z, kind: 'air', mode: 'flying', ground: 0 };
      } else {
        const p = commuting && to ? to : from;
        pose.position.set(p.x, p.y + 0.015, p.z);
        const turn = ctx.motion.reduced ? 0 : Math.sin(i * 4.1 + time * 0.39) * 0.12;
        pose.rotation.set(0, i * 2.4 + turn, 0);
        pose.updateMatrix();
        sitting.setMatrixAt(count++, pose.matrix);
        poses[i] = { ...p, mode: 'perched', ground: p.y };
      }
    }
    if (!ctx.motion.reduced) {
      for (const [i, route] of circuits.entries()) {
        const t = time * route.speed + route.phase, c = Math.cos(t), s = Math.sin(t);
        const x = route.x + route.rx * c, z = route.z + route.rz * s;
        const y = route.y + 1.6 * Math.sin(2 * t);
        pose.position.set(x, y, z);
        pose.rotation.set(-0.08 * Math.cos(2 * t), Math.atan2(-route.rx * s * route.speed, route.rz * c * route.speed),
          Math.sign(route.speed) * (0.12 + 0.28 * c * c), 'YXZ');
        pose.scale.setScalar(route.scale);
        pose.updateMatrix();
        flying.setMatrixAt(flyingCount++, pose.matrix);
        poses[perches.length + i] = { x, y, z, kind: i === 0 ? 'beach' : 'bay', mode: 'flying', ground: 0 };
      }
    }
    flying.count = flyingCount;
    flying.visible = flyingCount > 0;
    sitting.count = count;
    flying.instanceMatrix.needsUpdate = sitting.instanceMatrix.needsUpdate = true;
  }
  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  if (debug) {
    debug.gulls = () => poses.map(p => ({ ...p }));
    debug.gullFlight = { home, neighbor, start: FLIGHT_START, interval: FLIGHT_GAP };
  }
  place(0);
  return {
    update(_dt, time) { if (!ctx.motion.reduced) place(time); },
    active: () => ctx.motion.reduced ? false : 'low',
    dispose() {
      ctx.scene.remove(sitting, flying);
      sitting.geometry.dispose();
      flying.geometry.dispose();
      sitting.dispose();
      flying.dispose();
      material.dispose();
      if (source) source.visible = true;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Clouds

const cloudVertex = /* glsl */ `
  attribute vec4 aCloud; // centre xyz at time 0, drift speed (m/s along x)
  attribute vec2 aShape; // scale, seed
  uniform float uTime, uRange;
  varying vec3 vN;
  varying vec3 vViewN;
  varying float vEdge;
  varying float vH;
  void main() {
    float hr = uRange * 0.5;
    float x = mod(aCloud.x + aCloud.w * uTime + hr, uRange) - hr;
    // Dissolve toward the ends of the track, where the scene fades out too.
    vEdge = 1.0 - smoothstep(hr * 0.72, hr * 0.98, abs(x));
    vec3 world = vec3(x, aCloud.y, aCloud.z) + position * aShape.x;
    vN = normal;
    vViewN = normalMatrix * normal;
    vH = position.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;
const cloudFragment = /* glsl */ `
  uniform float uMix, uOpacity;
  varying vec3 vN;
  varying vec3 vViewN;
  varying float vEdge;
  varying float vH;
  void main() {
    vec3 n = normalize(vN);
    // View-independent shading: lighter on top, bluish and cool underneath, one soft key from the upper left.
    float up = smoothstep(-0.7, 0.8, n.y + vH * 0.25);
    // Golden hour: a warm cream top (the low sun from the west-south-west) and a soft lilac underside.
    vec3 col = mix(vec3(0.76, 0.70, 0.86), vec3(1.0, 0.94, 0.84), up);
    col *= 0.93 + 0.07 * dot(n, normalize(vec3(-0.8, 0.5, 0.35)));
    col = mix(col, vec3(0.012, 0.03, 0.1), uMix);
    // The rim melts away: soft edges on low-poly puffs.
    float rim = smoothstep(0.0, 0.12, abs(normalize(vViewN).z));
    float alpha = mix(uOpacity, 0.15, uMix) * vEdge * rim;
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

// Cloud tracks: x at time 0, y, z, scale. Placed by eye against the start view: above and beside the
// town, in front of the far hills, never over the church or the centre of the town.
const CLOUDS: Array<[number, number, number, number]> = [
  [-300, 136, -60, 0.9], [-175, 111, -60, 0.8], [-45, 146, -60, 0.7], [85, 121, -60, 0.9], [215, 136, -60, 0.8], [335, 111, -60, 0.7],
];
// The phone frame is taller and the camera farther: the same sky sits higher.
const SMALL_LIFT = 60;
const CLOUD_RANGE = 760;

export function createClouds(
  _manifest: Manifest, reducedMotion: boolean,
): Layer & { setMix(m: number): void; object: THREE.Object3D } {
  const small = innerWidth < 768;
  const list = small ? CLOUDS.slice(0, 4) : CLOUDS;
  const rnd = mulberry32(77);
  const pos: number[] = [], nor: number[] = [], cloud: number[] = [], shape: number[] = [];
  const proto = new THREE.IcosahedronGeometry(1, 2);
  const pp = proto.getAttribute('position');
  list.forEach(([cx, y0, cz, sc], ci) => {
    const cy = y0 + (small ? SMALL_LIFT : 0);
    const puffs = 5 + Math.floor(rnd() * 3);
    for (let k = 0; k < puffs; k++) {
      const t = puffs === 1 ? 0 : k / (puffs - 1) - 0.5;
      const r = (11 + rnd() * 7) * (1 - 0.55 * Math.abs(t));
      const ox = t * 52 + (rnd() - 0.5) * 6, oy = (rnd() - 0.2) * 6 + (1 - Math.abs(t) * 2) * 4, oz = (rnd() - 0.5) * 14;
      for (let v = 0; v < pp.count; v++) {
        const x = pp.getX(v), y = pp.getY(v), z = pp.getZ(v);
        nor.push(x, y, z);
        // Flat bottom: puffs are squashed below their centre.
        pos.push(ox + x * r, oy + (y < 0 ? y * 0.55 : y) * r * 0.85, oz + z * r * 0.9);
        cloud.push(cx, cy, cz, (2 + ((ci * 0.37 + 0.2) % 1) * 2));
        shape.push(sc, rnd());
      }
    }
  });
  proto.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geometry.setAttribute('aCloud', new THREE.Float32BufferAttribute(cloud, 4));
  geometry.setAttribute('aShape', new THREE.Float32BufferAttribute(shape, 2));
  const uniforms = { uTime: { value: 0 }, uRange: { value: CLOUD_RANGE }, uMix: { value: 0 }, uOpacity: { value: 0.93 } };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: cloudVertex, fragmentShader: cloudFragment,
    transparent: true, depthWrite: false, side: THREE.FrontSide,
  });
  // A depth-only pass first: each pixel of the merged puffs blends once, so overlapping puffs make one
  // clean shape instead of lens-shaped seams (and no seams show at night, where they are nearly clear).
  const depthMaterial = new THREE.ShaderMaterial({
    uniforms, vertexShader: cloudVertex, fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
    colorWrite: false, depthWrite: true, transparent: true, side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'clouds';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  material.depthFunc = THREE.LessEqualDepth;
  const pre = new THREE.Mesh(geometry, depthMaterial);
  pre.frustumCulled = false;
  pre.renderOrder = 4;
  mesh.add(pre);
  return {
    object: mesh,
    setMix(m) { uniforms.uMix.value = m; },
    update(_dt, time) { if (!reducedMotion) uniforms.uTime.value = time; },
    setReducedMotion(value) { reducedMotion = value; },
    active() { return reducedMotion ? false : 'low'; },
    dispose() { geometry.dispose(); material.dispose(); depthMaterial.dispose(); },
  };
}

export function createCloudLayer(ctx: SceneContext): Layer {
  const reduced = ctx.motion.reduced;
  const clouds = createClouds(ctx.manifest, reduced);
  ctx.scene.add(clouds.object);
  const update = clouds.update;
  clouds.update = (dt, time) => { clouds.setMix(ctx.materials.shared.uMix.value); update(dt, time); };
  const dispose = clouds.dispose;
  clouds.dispose = () => { ctx.scene.remove(clouds.object); dispose(); };
  return clouds;
}
