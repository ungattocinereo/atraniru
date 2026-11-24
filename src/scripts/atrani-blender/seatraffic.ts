import * as THREE from 'three';
import type { Layer, SceneContext } from './scene';
import { Kit, PART, toyChunk } from './meshkit';
import { ferryGeometry, motorGeometry, smallBoatDetails } from './vessel-model';
import { sampleSwell } from './surf';
import { buildPath, createShuttle, sampleAt, shuttleAt, type P2, type Path, type Sample, type Shuttle } from './lifesim';

// The cast of the bay besides the moored boats (those are the glb's own, see life.ts): 2-3 motor boats on
// gentle curves with a soft foam wake, one ferry far offshore that crosses and, after a pause, comes
// back, and the fireworks barge. All built in code (toy shapes, flat soft shading, clay colours), one
// instanced draw call each, plus one wake ribbon mesh and one light-sprite pool (night only).

const hex = (h: string) => new THREE.Color(h);

// The barge model and the fireworks use the same water-side anchor for each stage profile.
const BARGE_WIDE = { x: 49, z: 138 };
const BARGE_PHONE = { x: 18, z: 133 };
export const BEACH_LAUNCH = { x: -5, z: 60 };

export function bargeLocation(viewport: HTMLElement) {
  return viewport.clientWidth < 1.3 * viewport.clientHeight ? BARGE_PHONE : BARGE_WIDE;
}

// Outer lanes run along the seaward side of the headland. Each track keeps its own
// corridor and continues out of view before the vessel reverses direction.
const FERRY_ROUTE: P2[] = [[290, -80], [245, -42], [213, -2], [176, 42], [150, 88], [144, 130], [148, 205], [154, 295]];
const MOTOR_ROUTES = [
  { pts: [[174, -15], [131, 13], [106, 31], [88, 45], [80, 60], [76, 124], [60, 207], [58, 291]] as P2[],
    speed: 5.5, dwell: 15, start: 0.29, hull: '#E8DFCD', trim: '#BB6554' },
  { pts: [[195, -14], [157, 17], [125, 36], [108, 60], [96, 98], [95, 148], [92, 218], [93, 300]] as P2[],
    speed: 3.5, dwell: 18, start: 0.25, hull: '#D7BB92', trim: '#5D897D' },
  { pts: [[142, -17], [111, 8], [86, 31], [67, 46], [49, 67], [46, 92], [40, 112], [25, 119], [2, 114], [-23, 121], [-40, 145], [-63, 159], [-75, 178], [-75, 213], [-67, 279]] as P2[],
    speed: 5.9, dwell: 17, start: 0.21, hull: '#D7A48A', trim: '#B44C43' },
];

function bargeGeometry() {
  const k = new Kit();
  k.box(0, 0.55, 0, 5.2, 1.3, 13, { side: PART.hull, top: PART.hull, front: PART.hull, rear: PART.hull }, 0.15, 0.8);
  k.box(0, 1.25, 0, 4.8, 0.14, 12.2, PART.deck, 0, 0.7);
  for (let i = 0; i < 3; i++) {
    const z = -3.75 + i * 2.3;
    k.box(0, 1.43, z, 3.15, 0.23, 1.06, PART.trim);
    for (const x of [-1.08, -0.36, 0.36, 1.08]) {
      k.post(x, 1.52, z, 0.155, 0.75, PART.dark, 7);
      k.post(x, 2.24, z, 0.16, 0.06, PART.hull, 7);
    }
  }
  k.box(0, 1.9, 4.2, 2.4, 1.5, 2.0, PART.tint, 0.1, 0.1);
  k.post(1.9, 1.3, 5.2, 0.08, 3.0, PART.dark, 5);
  return k.geometry();
}

const shipVertex = /* glsl */ `
  attribute float aPart;
  attribute vec3 aTint;
  attribute vec3 aTint2;
  #ifdef MOTOR_VARIANTS
  attribute float aVariant, aMotor;
  #endif
  uniform float uMix;
  varying vec3 vCol;
  ${toyChunk}
  void main() {
    #ifdef MOTOR_VARIANTS
    if (abs(aVariant - aMotor) > 0.5) {
      vCol = vec3(0.0);
      gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      return;
    }
    #endif
    vec3 n = normalize(mat3(instanceMatrix) * normal);
    vec3 base = toyColour(aPart, aTint, aTint2, uMix);
    float emissive = (aPart > 9.5 && aPart < 10.5) ? uMix : 0.0;
    vec3 lit = toyNight(base * toyShade(n), uMix);
    vCol = mix(lit, base, emissive);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const shipFragment = /* glsl */ `
  varying vec3 vCol;
  void main() {
    gl_FragColor = vec4(vCol, 1.0);
    #include <colorspace_fragment>
  }
`;

const wakeVertex = /* glsl */ `
  attribute vec3 aWake; // across (0..1), strength, wake age
  uniform float uMix;
  varying vec3 vW;
  void main() {
    vW = aWake;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;
const wakeFragment = /* glsl */ `
  uniform float uMix;
  varying vec3 vW;
  void main() {
    // Soft foam: strongest on the axis, melting toward the edges; no sparkle.
    float across = 1.0 - abs(vW.x * 2.0 - 1.0);
    float scallops = 0.74 + 0.26 * sin(11.0 * vW.z + 5.0 * across);
    float a = smoothstep(0.0, 0.85, across) * vW.y * scallops;
    vec3 col = mix(vec3(0.97, 0.97, 0.94), vec3(0.42, 0.52, 0.62), uMix);
    a *= mix(1.0, 0.55, uMix);
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

const lightVertex = /* glsl */ `
  attribute vec2 corner;
  attribute vec4 aCol; // rgb, size (m)
  uniform float uMix;
  varying vec2 vC;
  varying vec3 vRGB;
  void main() {
    vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mv.xy += corner * aCol.w;
    vC = corner;
    vRGB = aCol.rgb;
    gl_Position = projectionMatrix * mv;
  }
`;
const lightFragment = /* glsl */ `
  uniform float uMix;
  varying vec2 vC;
  varying vec3 vRGB;
  void main() {
    float r = length(vC);
    float g = exp(-r * r * 5.0) * (1.0 - smoothstep(0.85, 1.0, r));
    float a = g * uMix;
    gl_FragColor = vec4(vRGB * a, a);
    #include <colorspace_fragment>
  }
`;

type Vessel = { path: Path; shuttle: Shuttle; t0: number };

const WAKE_N = 29, WAKE_LIFE = 5.2, STERN = 4.14;
const STRIPS = 3;

export function createSeaTrafficLayer(ctx: SceneContext): Layer {
  const barge = bargeLocation(ctx.viewport);
  const mix = ctx.materials.shared.uMix;
  const sea = ctx.manifest.seaLevel;
  const small = ctx.small;
  const motorCount = small ? 2 : 3;

  const ferryPath = buildPath(FERRY_ROUTE, 1);
  const ferry: Vessel = { path: ferryPath, shuttle: createShuttle(ferryPath.length, 2.8, 18), t0: 18 + 110 / 2.8 };
  const motors: Vessel[] = MOTOR_ROUTES.slice(0, motorCount).map(r => {
    const path = buildPath(r.pts, 1);
    return { path, shuttle: createShuttle(path.length, r.speed, r.dwell), t0: r.dwell + r.start * path.length / r.speed };
  });
  const colours = MOTOR_ROUTES.map(r => [hex(r.hull), hex(r.trim)] as const);

  const mk = (geometry: THREE.BufferGeometry, cap: number, name: string, variants = false) => {
    const tint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    const tint2 = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    geometry.setAttribute('aTint', tint);
    geometry.setAttribute('aTint2', tint2);
    const variant = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
    if (variants) geometry.setAttribute('aMotor', variant);
    const material = new THREE.ShaderMaterial({
      defines: variants ? { MOTOR_VARIANTS: 1 } : {}, uniforms: { uMix: mix }, vertexShader: shipVertex, fragmentShader: shipFragment,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, cap);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.count = 0;
    ctx.scene.add(mesh);
    return { mesh, tint, tint2, variant };
  };
  const motorMesh = mk(motorGeometry(), motors.length, 'sea-motorboats', true);
  const ferryMesh = mk(ferryGeometry(), 1, 'sea-ferry');
  const bargeMesh = mk(bargeGeometry(), 1, 'sea-barge');
  { const a = hex('#F1F0E5'), b = hex('#4E8199'), c = hex('#B9A089'), d = hex('#8D6F63');
    ferryMesh.tint.setXYZ(0, a.r, a.g, a.b); ferryMesh.tint2.setXYZ(0, b.r, b.g, b.b);
    bargeMesh.tint.setXYZ(0, c.r, c.g, c.b); bargeMesh.tint2.setXYZ(0, d.r, d.g, d.b); }
  ferryMesh.tint.needsUpdate = ferryMesh.tint2.needsUpdate = true;
  bargeMesh.tint.needsUpdate = bargeMesh.tint2.needsUpdate = true;

  // The barge stays put (a slow roll), dark and low so that it does not draw the eye by day.
  const bargeYaw = 0.35;

  // ---- wake: per boat a V of two diverging soft bands plus a short churned patch behind the stern
  const wakeVerts = motors.length * STRIPS * WAKE_N * 2;
  const wakePos = new Float32Array(wakeVerts * 3);
  const wakeAttr = new Float32Array(wakeVerts * 3);
  const wakeIdx: number[] = [];
  for (let b = 0; b < motors.length * STRIPS; b++) for (let i = 0; i < WAKE_N - 1; i++) {
    const o = (b * WAKE_N + i) * 2;
    wakeIdx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  const wakeGeo = new THREE.BufferGeometry();
  const wakePosAttr = new THREE.BufferAttribute(wakePos, 3); wakePosAttr.setUsage(THREE.DynamicDrawUsage);
  const wakeAAttr = new THREE.BufferAttribute(wakeAttr, 3); wakeAAttr.setUsage(THREE.DynamicDrawUsage);
  wakeGeo.setAttribute('position', wakePosAttr);
  wakeGeo.setAttribute('aWake', wakeAAttr);
  wakeGeo.setIndex(wakeIdx);
  const wakeMat = new THREE.ShaderMaterial({ uniforms: { uMix: mix }, vertexShader: wakeVertex, fragmentShader: wakeFragment, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
  wakeMesh.name = 'sea-wakes';
  wakeMesh.frustumCulled = false;
  wakeMesh.renderOrder = 2;
  ctx.scene.add(wakeMesh);

  // Preserve the original baked hulls and place detail with each hull's own transform.
  const moored = (ctx.moored ?? []).filter((boat): boat is THREE.Mesh => (boat as THREE.Mesh).isMesh);
  const boatGroup = ctx.town.getObjectByName('boats');
  const boats = (boatGroup?.children ?? []).filter((boat): boat is THREE.Mesh =>
    (boat as THREE.Mesh).isMesh === true && boat.visible);
  const deck = mk(smallBoatDetails(), boats.length, 'sea-small-boat-details');
  const deckLocal = boats.map((boat, i) => {
    boat.geometry.computeBoundingBox();
    const bounds = boat.geometry.boundingBox!;
    const lengthwiseZ = bounds.max.z - bounds.min.z >= bounds.max.x - bounds.min.x;
    const size = bounds.getSize(new THREE.Vector3());
    const at = bounds.getCenter(new THREE.Vector3());
    at.y = bounds.max.y - size.y * 0.15;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), lengthwiseZ ? 0 : Math.PI / 2);
    const scale = new THREE.Vector3(lengthwiseZ ? size.x : size.z, size.y, (lengthwiseZ ? size.z : size.x) * 0.93);
    const tint = hex(['#AC6654', '#6C9690', '#BBC2A7'][i % 3]);
    deck.tint2.setXYZ(i, tint.r, tint.g, tint.b);
    return new THREE.Matrix4().compose(at, q, scale);
  });
  deck.mesh.count = boats.length;
  deck.tint2.needsUpdate = true;

  // A tiny warm marker and slack shackle line follow the actual turning bow.
  const mooringPositions = new Float32Array(moored.length * 18);
  const mooringGeometry = new THREE.BufferGeometry();
  const cables = new THREE.BufferAttribute(mooringPositions, 3);
  cables.setUsage(THREE.DynamicDrawUsage);
  mooringGeometry.setAttribute('position', cables);
  const cable = new THREE.LineSegments(mooringGeometry, new THREE.LineBasicMaterial({ color: '#96918B' }));
  cable.name = 'sea-mooring-lines';
  cable.frustumCulled = false;
  ctx.scene.add(cable);
  const buoyKit = new Kit();
  buoyKit.post(0, -0.16, 0, 0.27, 0.42, PART.tint, 8, 0.20);
  const buoys = mk(buoyKit.geometry(), moored.length, 'sea-mooring-buoys');
  const boatBow = new THREE.Vector3();
  const buoyPositions = moored.map((boat, i) => {
    boat.updateWorldMatrix(true, false);
    const bow = deckLocal[boats.indexOf(boat)];
    const p = new THREE.Vector3(0, 0, 0.93).applyMatrix4(bow).applyMatrix4(boat.matrixWorld);
    p.y = sea;
    const red = hex('#B77755');
    buoys.tint.setXYZ(i, red.r, red.g, red.b);
    buoys.mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z));
    return p;
  });
  buoys.mesh.count = moored.length;
  buoys.tint.needsUpdate = buoys.mesh.instanceMatrix.needsUpdate = true;
  const deckWorld = new THREE.Matrix4();
  const floatBuoy = new THREE.Matrix4();
  function updateSmallBoats(time: number) {
    const night = mix.value > 0.5;
    cable.visible = !night;
    boats.forEach((boat, i) => {
      boat.updateWorldMatrix(true, false);
      deckWorld.multiplyMatrices(boat.matrixWorld, deckLocal[i]);
      deck.mesh.setMatrixAt(i, deckWorld);
      const buoyIndex = moored.indexOf(boat);
      if (buoyIndex < 0) return;
      boatBow.set(0, 0.07, 0.49).applyMatrix4(deckWorld);
      const end = buoyPositions[buoyIndex];
      end.y = sea + 0.58 * sampleSwell(end.x, end.z, time);
      buoys.mesh.setMatrixAt(buoyIndex, floatBuoy.makeTranslation(end.x, end.y, end.z));
      for (let segment = 0; segment < 3; segment++) for (let side = 0; side < 2; side++) {
        const t = (segment + side) / 3;
        const index = buoyIndex * 6 + segment * 2 + side;
        cables.setXYZ(index, THREE.MathUtils.lerp(boatBow.x, end.x, t),
          Math.max(sea + 0.02, THREE.MathUtils.lerp(boatBow.y, end.y + 0.22, t) - 0.15 * Math.sin(t * Math.PI)),
          THREE.MathUtils.lerp(boatBow.z, end.z, t));
      }
    });
    deck.mesh.instanceMatrix.needsUpdate = buoys.mesh.instanceMatrix.needsUpdate = cables.needsUpdate = true;
  }

  // ---- lights (night): lanterns on the moored boats, nav lights, ferry and barge lamps
  type L = { c: [number, number, number]; size: number; follow: () => THREE.Vector3 | null; on?: () => boolean };
  const lights: L[] = [];
  const tmp = new THREE.Vector3();
  const warm: [number, number, number] = [1.0, 0.72, 0.38];
  const red: [number, number, number] = [1.0, 0.18, 0.12], green: [number, number, number] = [0.2, 1.0, 0.4], white: [number, number, number] = [1.0, 0.95, 0.82];
  const motorMats: THREE.Matrix4[] = [];
  const shown = { motors: [] as boolean[], ferry: false };
  const ferryM = new THREE.Matrix4(), bargeM = new THREE.Matrix4();
  const local = (m: THREE.Matrix4, x: number, y: number, z: number) => () => tmp.set(x, y, z).applyMatrix4(m);
  const box = new THREE.Box3();
  for (const node of moored) {
    box.setFromObject(node);
    const up = box.max.y - node.position.y + 0.9;
    lights.push({ c: warm, size: 1.8, follow: () => tmp.set(node.position.x, node.position.y + up, node.position.z) });
  }
  motors.forEach((_, i) => {
    const m = new THREE.Matrix4();
    motorMats.push(m);
    const on = () => shown.motors[i] === true;
    lights.push({ c: red, size: 0.95, follow: local(m, 0.95, 0.95, 1.55), on });
    lights.push({ c: green, size: 0.95, follow: local(m, -0.95, 0.95, 1.55), on });
    lights.push({ c: white, size: 1.1, follow: local(m, 0, 1.65, -3.77), on });
  });
  const fon = () => shown.ferry;
  lights.push({ c: white, size: 1.7, follow: local(ferryM, 0, 9.99, 4.1), on: fon });
  lights.push({ c: red, size: 1.45, follow: local(ferryM, 3.21, 7.58, 5.2), on: fon });
  lights.push({ c: green, size: 1.45, follow: local(ferryM, -3.21, 7.58, 5.2), on: fon });
  lights.push({ c: warm, size: 2.4, follow: local(bargeM, 1.9, 4.2, 5.2) });
  lights.push({ c: warm, size: 1.8, follow: local(bargeM, 0, 3.0, 4.2) });
  const lightGeo = new THREE.BufferGeometry();
  lightGeo.setAttribute('corner', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
  lightGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  lightGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const colData = new Float32Array(lights.length * 4);
  lights.forEach((l, i) => colData.set([...l.c, l.size], i * 4));
  lightGeo.setAttribute('aCol', new THREE.InstancedBufferAttribute(colData, 4));
  const lightMat = new THREE.ShaderMaterial({
    uniforms: { uMix: mix }, vertexShader: lightVertex, fragmentShader: lightFragment,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const lightMesh = new THREE.InstancedMesh(lightGeo, lightMat, lights.length);
  lightMesh.name = 'sea-lights';
  lightMesh.frustumCulled = false;
  lightMesh.renderOrder = 4;
  lightMesh.count = lights.length;
  ctx.scene.add(lightMesh);

  // ---- placement
  const q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s3 = new THREE.Vector3();
  const sa: Sample = { x: 0, z: 0, tx: 0, tz: 0 }, sb: Sample = { x: 0, z: 0, tx: 0, tz: 0 };
  const info = { ferry: { x: 0, z: 0, visible: false, dir: 1 }, motors: [] as Array<{ x: number; z: number; visible: boolean }>, barge: { x: barge.x, z: barge.z } };
  motors.forEach(() => info.motors.push({ x: 0, z: 0, visible: false }));

  function pose(v: Vessel, time: number, phase: number, into: THREE.Matrix4, k: number, trim: number, span: number) {
    const st = shuttleAt(v.shuttle, time + v.t0);
    if (!st.visible) return null;
    sampleAt(v.path, st.s, sa);
    sampleAt(v.path, st.s + st.dir * 5, sb);
    const hx = sa.tx * st.dir, hz = sa.tz * st.dir;
    const yaw0 = Math.atan2(hx, hz);
    const yaw1 = Math.atan2(sb.x - sa.x, sb.z - sa.z);
    const turn = Math.atan2(Math.sin(yaw1 - yaw0), Math.cos(yaw1 - yaw0));
    const wave = sampleSwell(sa.x, sa.z, phase);
    const fore = sampleSwell(sa.x + hx * span, sa.z + hz * span, phase);
    const aft = sampleSwell(sa.x - hx * span, sa.z - hz * span, phase);
    const port = sampleSwell(sa.x - hz * 2, sa.z + hx * 2, phase);
    const starboard = sampleSwell(sa.x + hz * 2, sa.z - hx * 2, phase);
    const pitch = Math.atan2(aft - fore, 2 * span) - trim;
    const roll = Math.atan2(port - starboard, 4) - Math.max(-0.14, Math.min(0.14, turn * 0.8));
    p.set(sa.x, sea + wave * 0.43, sa.z);
    e.set(pitch, yaw0 + turn * 0.5, roll);
    q.setFromEuler(e);
    s3.setScalar(k);
    into.compose(p, q, s3);
    return { st, x: sa.x, z: sa.z };
  }

  const m4 = new THREE.Matrix4();
  function place(time: number, phase: number) {
    let n = 0;
    motors.forEach((v, i) => {
      const r = pose(v, time, phase, m4, 1.08, 0.064, 3.8);
      shown.motors[i] = !!r;
      if (!r) {
        info.motors[i] = { x: 0, z: 0, visible: false };
        return;
      }
      motorMesh.mesh.setMatrixAt(n, m4);
      motorMats[i].copy(m4);
      info.motors[i] = { x: r.x, z: r.z, visible: true };
      const [a, b] = colours[i];
      motorMesh.tint.setXYZ(n, a.r, a.g, a.b);
      motorMesh.tint2.setXYZ(n, b.r, b.g, b.b);
      motorMesh.variant.setX(n, i);
      n++;
    });
    motorMesh.mesh.count = n;
    motorMesh.mesh.instanceMatrix.needsUpdate = true;
    motorMesh.tint.needsUpdate = motorMesh.tint2.needsUpdate = motorMesh.variant.needsUpdate = true;
    const f = pose(ferry, time, phase, ferryM, 1, 0.008, 15);
    shown.ferry = !!f;
    ferryMesh.mesh.count = f ? 1 : 0;
    if (f) {
      ferryMesh.mesh.setMatrixAt(0, ferryM);
      ferryMesh.mesh.instanceMatrix.needsUpdate = true;
      info.ferry = { x: f.x, z: f.z, visible: true, dir: f.st.dir };
    } else info.ferry.visible = false;
    updateWakes(time);
  }

  function updateWakes(time: number) {
    // Evaluate each age on the actual route. A fresh set of strips can be produced at
    // any time, including a still frame or a seek, without connecting separate trips.
    motors.forEach((v, bi) => {
      const now = shuttleAt(v.shuttle, time + v.t0);
      for (let k = 0; k < WAKE_N; k++) {
        const age = k * WAKE_LIFE / (WAKE_N - 1);
        const then = shuttleAt(v.shuttle, time + v.t0 - age);
        sampleAt(v.path, then.s, sa);
        const hx = sa.tx * then.dir, hz = sa.tz * then.dir;
        const x = sa.x - hx * STERN, z = sa.z - hz * STERN;
        const connected = now.visible && then.visible && then.moving && then.dir === now.dir;
        const fade = connected ? Math.pow(1 - age / WAKE_LIFE, 1.48) : 0;
        for (let strip = 0; strip < STRIPS; strip++) {
          const o = ((bi * STRIPS + strip) * WAKE_N + k) * 2;
          const arm = strip === 0 ? -1 : strip === 1 ? 1 : 0;
          const center = arm * (0.48 + 1.36 * age);
          const half = arm ? 0.48 + 0.54 * age : 0.69 + 0.57 * age;
          const innerX = x + hz * (center - half), innerZ = z - hx * (center - half);
          const outerX = x + hz * (center + half), outerZ = z - hx * (center + half);
          const shore = ctx.shore;
          const clearance = shore ? Math.min(shore.distance(innerX, innerZ), shore.distance(outerX, outerZ)) : 4;
          const openWater = THREE.MathUtils.smoothstep(clearance, 0.5, 2.4);
          const alpha = openWater * (arm ? 0.72 * fade : 0.88 * fade * Math.max(0, 1 - age / 2.6));
          wakePos.set([innerX, sea + 0.09, innerZ], o * 3);
          wakePos.set([outerX, sea + 0.09, outerZ], (o + 1) * 3);
          wakeAttr.set([0, alpha, age], o * 3);
          wakeAttr.set([1, alpha, age], (o + 1) * 3);
        }
      }
    });
    wakePosAttr.needsUpdate = wakeAAttr.needsUpdate = true;
  }

  // Barge
  p.set(barge.x, sea - 0.25, barge.z);
  q.setFromEuler(new THREE.Euler(0, bargeYaw, 0));
  s3.set(1.15, 1.15, 1.15);
  bargeM.compose(p, q, s3);
  bargeMesh.mesh.setMatrixAt(0, bargeM); bargeMesh.mesh.count = 1; bargeMesh.mesh.instanceMatrix.needsUpdate = true;

  place(0, 0);
  updateSmallBoats(0);

  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  if (debug) {
    debug.sea = {
      get motors() { return info.motors.filter(m => m.visible).length; },
      get ferries() { return ferryMesh.mesh.count; },
      get ferry() { return info.ferry; },
      get motorPositions() { return info.motors.slice(); },
      barge: info.barge,
      moored: moored.length,
      routes: { ferry: FERRY_ROUTE, motors: MOTOR_ROUTES.map(r => r.pts) },
    };
  }

  const lm = new THREE.Matrix4();
  let skip = 0;
  // Check scripts: jump the schedule forward (seconds).
  if (debug && debug.sea) (debug.sea as Record<string, unknown>).skip = (sec: number) => { skip += sec; };
  return {
    update(_dt, time) {
      lightMesh.visible = mix.value > 0.02;
      if (!ctx.motion.reduced) {
        place(time + skip, time);
        updateSmallBoats(time);
      }
      if (lightMesh.visible) {
        lights.forEach((l, i) => {
          const v = !l.on || l.on() ? l.follow() : null;
          if (v) lm.makeTranslation(v.x, v.y, v.z); else lm.makeScale(0, 0, 0);
          lightMesh.setMatrixAt(i, lm);
        });
        lightMesh.instanceMatrix.needsUpdate = true;
      }
    },
    active: () => (ctx.motion.reduced ? false : 'low'),
    dispose() {
      for (const o of [motorMesh.mesh, ferryMesh.mesh, bargeMesh.mesh, deck.mesh, buoys.mesh, cable, wakeMesh, lightMesh]) {
        ctx.scene.remove(o);
        o.geometry.dispose();
        o.material.dispose();
        if (o instanceof THREE.InstancedMesh) o.dispose();
      }
    },
  };
}
