import * as THREE from 'three';
import type { Layer, SceneContext } from './scene';
import { Kit, PART, toyChunk } from './meshkit';
import {
  FWD_BLENDER, REV_BLENDER, MIDIBUS_LEN, VSPEC, addVehicle, buildPath, count, createTraffic, drawnLen, edgeFade, offsetPath, profileAt,
  sampleAt, smoothProfile, stepTraffic, toScene, type Sample, type Traffic, type VType,
} from './lifesim';

// Traffic on the coastal road (SS163): cars, coaches, SITA Sud midibuses and Vespas, both directions, driving on the
// right. One InstancedMesh per silhouette (up to four draw calls) plus a night-only additive pool for the light on the road.
// Meshes are unlit shaders with a fake soft shading; day/night is the shared uMix.

const hex = (h: string) => new THREE.Color(h); // sRGB hex in, linear out
// Clay palette "Creta": cream, terracotta, dusty rose, sage, muted teal, dusty blue, ochre, warm grey.
export const CLAY = ['#F6E9D6', '#D9775A', '#E9A99A', '#8DB38F', '#6FA9A0', '#6C8FA6', '#E9B85A', '#B9A089'].map(hex);
const MIDIBUS_BODY = hex('#CFD2D0');
const MIDIBUS_STRIPE = hex('#B84443');
const COACH_BODY = ['#A9BDCB', '#F2E4CE'].map(hex);
const COACH_STRIPE = ['#D9775A', '#6FA9A0'].map(hex);

function carGeometry() {
  const k = new Kit();
  // Soft, chunky body with rounded ends and a glasshouse with a coloured roof.
  k.box(0, 0.62, 0, 1.7, 0.74, 4.0, { side: PART.tint, top: PART.tint }, 0.14, 0.45);
  k.box(0, 1.2, -0.1, 1.5, 0.5, 2.0, { side: PART.glass, top: PART.glass, front: PART.glass, rear: PART.glass }, 0.1, 0.3);
  k.box(0, 1.5, -0.1, 1.3, 0.12, 1.8, PART.tint, 0.1, 0.25);
  k.box(0, 0.38, 1.98, 1.5, 0.2, 0.12, PART.trim);
  k.box(0, 0.38, -1.98, 1.5, 0.2, 0.12, PART.trim);
  for (const x of [-0.55, 0.55]) { k.box(x, 0.68, 2.0, 0.3, 0.16, 0.06, PART.head); k.box(x, 0.68, -2.0, 0.3, 0.16, 0.06, PART.tail); }
  for (const x of [-0.72, 0.72]) for (const z of [-1.2, 1.25]) k.wheel(x, 0.33, z, 0.33, 0.22);
  return k.geometry();
}

function busGeometry() {
  const k = new Kit();
  // A long box with a big band of windows, a contrasting roof and a low stripe: reads as a bus from afar.
  k.box(0, 1.7, 0, 2.5, 2.6, 11.0, { side: PART.tint, top: PART.tint }, 0.1, 0.6);
  k.box(0, 2.15, -0.2, 2.56, 1.2, 10.2, { side: PART.window, top: PART.window, front: PART.window, rear: PART.window });
  k.box(0, 2.2, 5.5, 2.2, 1.3, 0.1, PART.window);
  k.box(0, 0.98, 0, 2.54, 0.4, 10.8, { side: PART.tint2, top: PART.tint2, front: PART.tint2, rear: PART.tint2 });
  k.box(0, 3.2, 0, 2.4, 0.34, 10.6, PART.tint2, 0.1, 0.5);
  k.box(0, 0.5, 0, 2.2, 0.3, 10.6, PART.dark);
  for (const x of [-0.6, 0.6]) { k.box(x, 0.75, 5.52, 0.4, 0.26, 0.06, PART.head); k.box(x, 0.75, -5.52, 0.4, 0.26, 0.06, PART.tail); }
  // Wheels inside the body width (half width 1.25 m): outer face at 1.23 m, so nothing sticks out at the base.
  for (const x of [-1.08, 1.08]) for (const z of [-3.5, 3.4]) k.wheel(x, 0.55, z, 0.55, 0.3);
  return k.geometry();
}

function midibusGeometry() {
  const k = new Kit();
  // The 7.8 m SITA Sud Novociti Life has a silver lower body and a black-glass upper band.
  const end = MIDIBUS_LEN / 2;
  k.box(0, 1.16, 0, 2.44, 1.62, MIDIBUS_LEN, PART.tint, 0.10, 0.32);
  k.box(0, 2.31, 0, 2.40, 0.94, 7.7, PART.glass, 0.10, 0.26);
  k.box(0, 2.88, -0.04, 2.36, 0.25, 7.50, PART.tint, 0.12, 0.27);
  k.box(0, 1.91, -0.04, 2.46, 0.11, 7.48, PART.tint2, 0.03, 0.21);
  // Passenger doors and red front wordmark reduced to their silhouettes at scene scale.
  for (const z of [-0.76, 2.46]) k.box(1.224, 1.54, z, 0.02, 0.83, 0.77, PART.glass, 0.05, 0.05);
  k.box(0, 1.44, end - 0.035, 0.62, 0.18, 0.07, PART.tint2);
  k.box(0, 0.58, 0, 2.28, 0.35, 7.55, PART.dark);
  for (const x of [-0.78, 0.78]) {
    k.box(x, 0.91, end - 0.04, 0.43, 0.24, 0.08, PART.head);
    k.box(x, 1.09, -end + 0.04, 0.27, 0.42, 0.08, PART.tail);
  }
  for (const x of [-1.05, 1.05]) for (const z of [-2.29, 2.52]) k.wheel(x, 0.46, z, 0.46, 0.28);
  return k.geometry();
}

function scooterGeometry() {
  const k = new Kit();
  k.box(0, 0.32, -0.05, 0.42, 0.12, 1.0, PART.tint, 0.04, 0.15);       // floor board
  k.box(0, 0.62, -0.6, 0.5, 0.52, 0.66, PART.tint, 0.1, 0.18);          // rear cowl
  k.box(0, 0.72, 0.5, 0.4, 0.82, 0.12, PART.tint, 0.06, 0.04);          // leg shield
  k.box(0, 1.14, 0.46, 0.8, 0.07, 0.08, PART.dark);                      // handlebar
  k.box(0, 1.0, 0.58, 0.18, 0.16, 0.1, PART.head);
  k.box(0, 0.92, -0.45, 0.3, 0.09, 0.6, PART.dark);                      // seat
  k.box(0, 0.7, -0.95, 0.2, 0.1, 0.05, PART.tail);
  k.wheel(0, 0.24, 0.8, 0.24, 0.14); k.wheel(0, 0.24, -0.8, 0.24, 0.16);
  // Rider: jacket, cream helmet, trousers, arms to the bars.
  k.box(0, 1.34, -0.34, 0.5, 0.62, 0.32, PART.tint2, 0.08, 0.06);
  k.box(0, 1.85, -0.28, 0.34, 0.34, 0.34, PART.helmet, 0.06, 0.08);
  for (const x of [-0.2, 0.2]) { k.box(x, 0.92, 0.0, 0.17, 0.2, 0.62, PART.dark); k.box(x, 1.3, 0.1, 0.13, 0.12, 0.7, PART.tint2); }
  return k.geometry();
}

const vehicleVertex = /* glsl */ `
  attribute float aPart;
  attribute vec3 aTint;
  attribute vec3 aTint2;
  uniform float uMix;
  varying vec3 vCol;
  ${toyChunk}
  void main() {
    vec3 n = normalize(mat3(instanceMatrix) * normal);
    vec3 base = toyColour(aPart, aTint, aTint2, uMix);
    float emissive = ((aPart > 3.5 && aPart < 5.5) ? 1.0 : ((aPart > 9.5 && aPart < 10.5) ? 0.22 : 0.0)) * uMix;
    vec3 lit = toyNight(base * toyShade(n), uMix);
    vCol = mix(lit, base, emissive);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const vehicleFragment = /* glsl */ `
  varying vec3 vCol;
  void main() {
    gl_FragColor = vec4(vCol, 1.0);
    #include <colorspace_fragment>
  }
`;

const glowVertex = /* glsl */ `
  attribute vec2 corner;
  attribute vec4 aGlow; // z start, length, half width, kind (0 warm white head, 1 red tail)
  uniform float uMix;
  varying float vA;
  varying vec3 vC;
  void main() {
    float u = corner.x;
    vec3 p = vec3(corner.y * aGlow.z * (0.55 + 0.6 * u), 0.1, aGlow.x + aGlow.y * u);
    vA = pow(1.0 - u, 1.6) * (aGlow.w < 0.5 ? 0.34 : 0.28) * uMix;
    vC = aGlow.w < 0.5 ? vec3(1.0, 0.8, 0.5) : vec3(1.0, 0.2, 0.12);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
  }
`;
const glowFragment = /* glsl */ `
  varying float vA;
  varying vec3 vC;
  void main() {
    gl_FragColor = vec4(vC * vA, vA);
    #include <colorspace_fragment>
  }
`;

type Pool = { type: VType | 'midibus'; mesh: THREE.InstancedMesh; tint: THREE.InstancedBufferAttribute; tint2: THREE.InstancedBufferAttribute };

export type TrafficDebug = {
  vehicles(): Array<{ id: number; type: VType; lane: number; s: number; x: number; y: number; z: number; v: number; midibus: boolean; len: number }>;
  count(): number;
  lanes: Array<{ length: number; profile: Float32Array; step: number }>;
};

export function createTrafficLayer(ctx: SceneContext): Layer {
  const small = ctx.small;
  const max = small ? 6 : 9;
  const mix = ctx.materials.shared.uMix;
  // Lanes pushed 0.6 m further apart than the dossier's 1.8 m: the vehicles are exaggerated, the road is not.
  const paths = [FWD_BLENDER, REV_BLENDER].map(l => offsetPath(buildPath(l.map(toScene), 1), 0.6));
  // Ride height: the highest `shore` surface under every metre of every lane (the road deck), gaps filled.
  const profiles = paths.map(p => {
    const raw = new Float32Array(p.n);
    for (let i = 0; i < p.n; i++) {
      const hits = ctx.surface.hits(p.x[i], p.z[i], ['shore']).filter(h => h < 60);
      raw[i] = hits.length ? hits[0] : NaN;
    }
    return smoothProfile(raw, 2);
  });
  const sim: Traffic = createTraffic(paths, { max, seed: 163, maxBuses: 2, stop: [0.5, -2.9], midibuses: true });
  // Opening scene (also the still picture for reduced motion): lane 0 runs west to east, lane 1 east to west.
  const cast: Array<[number, VType, number]> = small
    ? [[0, 'bus', 160], [0, 'car', 72], [1, 'car', 200], [1, 'scooter', 128], [0, 'scooter', 240]]
    : [[0, 'bus', 158], [0, 'car', 66], [0, 'scooter', 112], [0, 'car', 236], [1, 'bus', 186], [1, 'car', 128], [1, 'scooter', 96], [1, 'car', 262]];
  cast.forEach(([lane, type, s], i) => addVehicle(sim, lane, type, s, i % 8, lane === 1 && type === 'bus'));

  // The scooter and its rider read small at the start view (the town is a bit smaller since the sea band was
  // added to the frame): drawn 1.3 times larger than the simulation's length (a little grotesque, like the rest).
  const scooter = scooterGeometry();
  scooter.scale(1.3, 1.3, 1.3);
  const geoms = { car: carGeometry(), bus: busGeometry(), midibus: midibusGeometry(), scooter };
  type PoolType = keyof typeof geoms;
  const poolTypes = Object.keys(geoms) as PoolType[];
  const pools = {} as Record<PoolType, Pool>;
  const cap = (t: PoolType) => (t === 'bus' || t === 'midibus' ? sim.maxBuses : max);
  for (const type of poolTypes) {
    const geometry = geoms[type];
    const tint = new THREE.InstancedBufferAttribute(new Float32Array(cap(type) * 3), 3);
    const tint2 = new THREE.InstancedBufferAttribute(new Float32Array(cap(type) * 3), 3);
    geometry.setAttribute('aTint', tint);
    geometry.setAttribute('aTint2', tint2);
    const material = new THREE.ShaderMaterial({ uniforms: { uMix: mix }, vertexShader: vehicleVertex, fragmentShader: vehicleFragment });
    const mesh = new THREE.InstancedMesh(geometry, material, cap(type));
    mesh.name = `traffic-${type}`;
    mesh.frustumCulled = false;
    mesh.count = 0;
    ctx.scene.add(mesh);
    pools[type] = { type, mesh, tint, tint2 };
  }

  // Light on the road, two quads per vehicle (head light ahead, red glow behind), night only.
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('corner', new THREE.BufferAttribute(new Float32Array([0, -1, 1, -1, 1, 1, 0, 1]), 2));
  glowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  glowGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const glowData = new Float32Array(max * 2 * 4);
  const glowAttr = new THREE.InstancedBufferAttribute(glowData, 4);
  glowGeo.setAttribute('aGlow', glowAttr);
  const glowMat = new THREE.ShaderMaterial({
    uniforms: { uMix: mix }, vertexShader: glowVertex, fragmentShader: glowFragment,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  // InstancedMesh wants an instanceMatrix per glow: it shares the vehicle's, so the pool has its own.
  const glow = new THREE.InstancedMesh(glowGeo, glowMat, max * 2);
  glow.name = 'traffic-glow';
  glow.frustumCulled = false;
  glow.renderOrder = 3;
  glow.count = 0;
  ctx.scene.add(glow);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const pos = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const sA: Sample = { x: 0, z: 0, tx: 0, tz: 0 }, sB: Sample = { x: 0, z: 0, tx: 0, tz: 0 };
  let current: Array<{ id: number; type: VType; lane: number; s: number; x: number; y: number; z: number; v: number; midibus: boolean; len: number }> = [];

  function place() {
    const n = { car: 0, bus: 0, midibus: 0, scooter: 0 };
    let g = 0;
    current = [];
    sim.lanes.forEach((L, li) => {
      for (const v of L.vehicles) {
        const type = v.midibus ? 'midibus' : v.type;
        const pool = pools[type];
        const i = n[type]++;
        if (i >= pool.mesh.instanceMatrix.count) continue;
        const half = v.len / 2;
        const sa = Math.max(0, Math.min(L.path.length, v.s + half * 0.8)), sb = Math.max(0, Math.min(L.path.length, v.s - half * 0.8));
        sampleAt(L.path, sa, sA); sampleAt(L.path, sb, sB);
        const ha = profileAt(profiles[li], L.path.step, sa), hb = profileAt(profiles[li], L.path.step, sb);
        const dx = sA.x - sB.x, dz = sA.z - sB.z, dh = ha - hb;
        const run = Math.hypot(dx, dz) || 1;
        pos.set((sA.x + sB.x) / 2, (ha + hb) / 2 + 0.04, (sA.z + sB.z) / 2);
        e.set(-Math.atan2(dh, run), Math.atan2(dx, dz), 0);
        q.setFromEuler(e);
        const scale = v.midibus ? 1 : VSPEC[v.type].scale;
        const k = scale * edgeFade(L, v);
        sc.set(k, k, k);
        m4.compose(pos, q, sc);
        pool.mesh.setMatrixAt(i, m4);
        if (v.type === 'bus') {
          const body = v.midibus ? MIDIBUS_BODY : COACH_BODY[v.tint % 2];
          const stripe = v.midibus ? MIDIBUS_STRIPE : COACH_STRIPE[v.tint % 2];
          pool.tint.setXYZ(i, body.r, body.g, body.b);
          pool.tint2.setXYZ(i, stripe.r, stripe.g, stripe.b);
        } else {
          const c = CLAY[v.tint % CLAY.length], c2 = CLAY[(v.tint2 + 3) % CLAY.length];
          pool.tint.setXYZ(i, c.r, c.g, c.b);
          pool.tint2.setXYZ(i, c2.r, c2.g, c2.b);
        }
        // Glow quads share the vehicle matrix (and its scale), lengths in vehicle units.
        const lh = v.type === 'bus' ? 14 : v.type === 'car' ? 9 : 6;
        if (g + 2 <= glow.instanceMatrix.count) {
          const front = v.len / scale / 2;
          glow.setMatrixAt(g, m4);
          glowData.set([front, lh, v.type === 'bus' ? 1.7 : v.type === 'car' ? 1.3 : 0.7, 0], g * 4);
          glow.setMatrixAt(g + 1, m4);
          glowData.set([-front, -2.6, v.type === 'bus' ? 1.3 : 0.9, 1], (g + 1) * 4);
          g += 2;
        }
        current.push({ id: v.id, type: v.type, lane: li, s: v.s, x: pos.x, y: pos.y, z: pos.z, v: v.v, midibus: v.midibus, len: v.len });
      }
    });
    for (const t of poolTypes) {
      const p = pools[t];
      p.mesh.count = n[t];
      p.mesh.instanceMatrix.needsUpdate = true;
      p.tint.needsUpdate = true; p.tint2.needsUpdate = true;
    }
    glow.count = g;
    glow.instanceMatrix.needsUpdate = true;
    glowAttr.needsUpdate = true;
  }
  place();

  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  if (debug) {
    const info: TrafficDebug = {
      vehicles: () => current.slice(), count: () => count(sim),
      lanes: paths.map((p, i) => ({ length: p.length, profile: profiles[i], step: p.step })),
    };
    debug.traffic = info;
  }

  let acc = 0;
  return {
    update(dt) {
      glow.visible = mix.value > 0.02;
      if (ctx.motion.reduced) return;
      // Fixed 1/30 s sub-steps keep the model stable at any frame rate.
      acc += Math.min(dt, 0.1);
      while (acc >= 1 / 30) { stepTraffic(sim, 1 / 30); acc -= 1 / 30; }
      place();
    },
    active: () => (ctx.motion.reduced ? false : 'low'),
    dispose() {
      for (const p of Object.values(pools)) { ctx.scene.remove(p.mesh); p.mesh.geometry.dispose(); (p.mesh.material as THREE.Material).dispose(); p.mesh.dispose(); }
      ctx.scene.remove(glow); glowGeo.dispose(); glowMat.dispose(); glow.dispose();
    },
  };
}
void drawnLen;
