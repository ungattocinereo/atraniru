import * as THREE from 'three';
import type { Layer, SceneContext } from './scene';
import type { Manifest } from './load';
import { mulberry32 } from './volley';

const DEG = Math.PI / 180;
const BOB = 0.3; // metres (Task 10: 0.12 m was below a pixel at the hero distance)
const ROLL = 5 * DEG;

type Boat = { node: THREE.Object3D; y: number; quat: THREE.Quaternion; period: number; phase: number };

export type BoatGround = { height(x: number, z: number): number };

// Boats: the ones afloat bob (±0.3 m, roll ±5°, period 3-5 s, phase by index) and sit in the
// water up to about a third of the hull; boats on the sand stay put. Reduced motion: all still.
export function createBoats(town: THREE.Group, reducedMotion: boolean, ground?: BoatGround, seaLevel = 0): Layer {
  const group = town.getObjectByName('boats');
  const boats: Boat[] = [];
  const box = new THREE.Box3();
  const centre = new THREE.Vector3();
  let beached = 0;
  group?.updateMatrixWorld(true);
  group?.children.forEach((node, i) => {
    box.setFromObject(node);
    box.getCenter(centre);
    const under = ground ? ground.height(centre.x, centre.z) : -Infinity;
    // Afloat = the ground under the hull is clearly below the water.
    if (under > seaLevel - 0.35) { beached++; return; }
    const hull = box.max.y - box.min.y;
    // Waterline about 35 % up the hull (the group carries no rotation or scale).
    const sink = box.min.y - (seaLevel - 0.35 * hull);
    node.position.y -= sink;
    boats.push({
      node, y: node.position.y, quat: node.quaternion.clone(),
      period: 3 + 2 * ((i * 0.618034) % 1), phase: i * 1.7,
    });
  });
  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  if (debug) debug.boats = { afloat: boats.length, beached };

  const roll = new THREE.Quaternion();
  const pitch = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1), xAxis = new THREE.Vector3(1, 0, 0);
  return {
    update(_dt, time) {
      if (reducedMotion) return;
      for (const b of boats) {
        const a = (2 * Math.PI * time) / b.period + b.phase;
        b.node.position.y = b.y + BOB * Math.sin(a);
        // Roll about the long (local z) axis, a smaller pitch a quarter period later.
        roll.setFromAxisAngle(zAxis, ROLL * Math.sin(a + 0.9));
        pitch.setFromAxisAngle(xAxis, ROLL * 0.4 * Math.sin(a * 0.8 + 2.1));
        b.node.quaternion.copy(b.quat).multiply(roll).multiply(pitch);
      }
    },
    active() { return !reducedMotion && boats.length > 0 ? 'low' : false; },
    dispose() {
      for (const b of boats) b.node.quaternion.copy(b.quat);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Gulls

const GULL_SPAN = 11; // metres, wingtip to wingtip (a little grotesque, as the town is)

const gullVertex = /* glsl */ `
  attribute vec4 aGull; // flap phase, flap frequency (Hz), glide phase, glide rate
  uniform float uTime;
  varying vec3 vColor;
  varying float vShade;
  void main() {
    vec3 p = position;
    float ax = abs(p.x);
    // Flaps come in bursts between glides.
    float glide = 0.35 + 0.65 * smoothstep(-0.35, 0.55, sin(uTime * aGull.w + aGull.z));
    float flap = sin(uTime * aGull.y * 6.2831853 + aGull.x);
    float w = smoothstep(0.12, 0.6, ax);
    // The wing bends from the shoulder and the tip trails the arm.
    float a = (0.62 * flap * glide + 0.1) * (0.55 + 0.75 * smoothstep(0.35, 1.1, ax));
    float arm = max(ax - 0.12, 0.0);
    p.y += w * arm * sin(a) * 1.1;
    p.x = sign(p.x) * (ax - w * arm * (1.0 - cos(a)));
    vColor = vec3(1.0 - smoothstep(0.72, 1.0, ax));
    vShade = 0.8 + 0.2 * smoothstep(-0.2, 0.2, position.y);
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
  }
`;
const gullFragment = /* glsl */ `
  uniform float uMix;
  varying vec3 vColor;
  varying float vShade;
  void main() {
    // White body, slate wingtips (the model has no normals: a little belly shade from height).
    float t = smoothstep(0.1, 0.8, vColor.r);
    vec3 col = mix(vec3(0.17, 0.19, 0.26), vec3(1.0, 0.99, 0.96), t) * vShade;
    col *= mix(0.97, 0.3, uMix);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

type Gull = {
  cx: number; cy: number; cz: number; rx: number; rz: number; ay: number; omega: number; phase: number; dir: number; tilt: number;
};

// Loops over the bay and around the bell tower (closed, slightly tilted ellipses with a height wave).
const LOOPS: Array<[number, number, number, number, number, number]> = [
  // cx, cy, cz, rx, rz, ay
  [130, 52, 50, 55, 35, 8], [95, 82, -10, 30, 24, 7], [20, 62, 40, 60, 30, 6], [175, 44, 80, 40, 30, 6],
  [-40, 48, 55, 50, 30, 6], [62, 56, 82, 45, 30, 7], [112, 92, 40, 35, 25, 7],
];

export function createGulls(
  gull: THREE.Mesh, _manifest: Manifest, reducedMotion: boolean, mix?: { value: number },
): Layer & { object: THREE.Object3D } {
  const small = innerWidth < 768;
  const count = small ? 8 : 14;
  const src = gull.geometry as THREE.BufferGeometry;
  const pos = src.getAttribute('position');
  const col = src.getAttribute('color');
  // The wing axis: the line through the two dark wingtip vertices, projected to the ground plane.
  let lo = -1, hi = -1;
  for (let i = 0; i < col.count; i++) {
    if (lo < 0 || col.getX(i) < col.getX(lo)) lo = i;
  }
  for (let i = 0; i < col.count; i++) {
    if (i !== lo && col.getX(i) < 0.3 && Math.hypot(pos.getX(i) - pos.getX(lo), pos.getZ(i) - pos.getZ(lo)) > 0.5) { hi = i; break; }
  }
  let ax = 1, az = 0;
  if (hi >= 0) {
    ax = pos.getX(hi) - pos.getX(lo); az = pos.getZ(hi) - pos.getZ(lo);
    const l = Math.hypot(ax, az); ax /= l; az /= l;
  }
  // Re-express the bird in its own frame: x along the wings, z toward the beak.
  const geometry = new THREE.BufferGeometry();
  const out = new Float32Array(pos.count * 3);
  // Model units are kept (the flap shader works in them); the instance matrix scales to GULL_SPAN.
  const scale = (GULL_SPAN * (small ? 1.35 : 1)) / 2.16;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    out[i * 3] = x * ax + z * az;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = x * -az + z * ax;
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(out, 3));
  geometry.setAttribute('color', col.clone());
  const index = src.getIndex();
  if (index) geometry.setIndex(index.clone());

  const rnd = mulberry32(2024);
  const gulls: Gull[] = [];
  const params = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const [cx, cy, cz, rx, rz, ay] = LOOPS[i % LOOPS.length];
    const k = 0.85 + rnd() * 0.3;
    const speed = 9 + rnd() * 4; // m/s along the loop
    gulls.push({
      cx: cx + (rnd() - 0.5) * 20, cy: cy + (rnd() - 0.5) * 16, cz: cz + (rnd() - 0.5) * 16,
      rx: rx * k, rz: rz * k, ay,
      omega: speed / ((rx + rz) * 0.5 * k), phase: rnd() * Math.PI * 2, dir: i % 2 ? 1 : -1, tilt: (rnd() - 0.5) * 0.4,
    });
    params[i * 4] = rnd() * Math.PI * 2;
    params[i * 4 + 1] = 2.0 + rnd() * 0.9;
    params[i * 4 + 2] = rnd() * Math.PI * 2;
    params[i * 4 + 3] = 0.5 + rnd() * 0.4;
  }
  geometry.setAttribute('aGull', new THREE.InstancedBufferAttribute(params, 4));

  const uniforms = { uTime: { value: 0 }, uMix: mix ?? { value: 0 } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: gullVertex, fragmentShader: gullFragment, vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.name = 'gulls';
  mesh.frustumCulled = false;
  // The lone decorative gull of the model is replaced by the flock.
  gull.visible = false;

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(scale, scale * 1.25, scale * 1.55); // broader wings and body than the model
  // Check scripts can enlarge the flock to inspect the shape (k = 1 is normal).
  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  if (debug) debug.gullScale = (k: number) => { s.set(scale * k, scale * k * 1.25, scale * k * 1.55); place(lastTime); };
  const pointAt = (g: Gull, t: number, target: THREE.Vector3) => {
    const th = g.phase + g.dir * g.omega * t;
    return target.set(g.cx + g.rx * Math.cos(th), g.cy + g.ay * Math.sin(2 * th + g.phase) + g.tilt * g.rx * Math.sin(th), g.cz + g.rz * Math.sin(th));
  };
  const p2 = new THREE.Vector3();
  let lastTime = 0;
  function place(time: number) {
    lastTime = time;
    const h = 0.25;
    for (let i = 0; i < count; i++) {
      const g = gulls[i];
      pointAt(g, time, p);
      pointAt(g, time + h, p2);
      const vx = (p2.x - p.x) / h, vy = (p2.y - p.y) / h, vz = (p2.z - p.z) / h;
      const sp = Math.hypot(vx, vz);
      // Heading from the velocity; bank into the turn (about g * tan(bank) = speed x yaw rate).
      const yaw = Math.atan2(vx, vz);
      pointAt(g, time + 2 * h, p2);
      const yaw2 = Math.atan2(p2.x - (p.x + vx * h), p2.z - (p.z + vz * h));
      let rate = (yaw2 - yaw) / h;
      rate = Math.atan2(Math.sin(rate * h), Math.cos(rate * h)) / h;
      const bank = Math.max(-0.6, Math.min(0.6, Math.atan((sp * rate) / 9.8)));
      e.set(-Math.asin(Math.max(-1, Math.min(1, vy / Math.hypot(sp, vy)))), yaw, -bank);
      q.setFromEuler(e);
      m4.compose(p, q, s);
      mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  place(0);

  return {
    object: mesh,
    update(_dt, time) {
      if (reducedMotion) return;
      uniforms.uTime.value = time;
      place(time);
    },
    active() { return reducedMotion ? false : 'low'; },
    dispose() {
      gull.visible = true;
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}

export function createGullLayer(ctx: SceneContext): Layer {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const node = ctx.town.getObjectByName('gull') as THREE.Mesh | undefined;
  if (!node?.isMesh) return { update() {}, dispose() {}, active: () => false };
  const gulls = createGulls(node, ctx.manifest, reduced, ctx.materials.shared.uMix);
  ctx.scene.add(gulls.object);
  const dispose = gulls.dispose;
  gulls.dispose = () => { ctx.scene.remove(gulls.object); dispose(); };
  return gulls;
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
    vec3 col = mix(vec3(0.70, 0.75, 0.86), vec3(1.0, 0.995, 0.98), up);
    col *= 0.93 + 0.07 * dot(n, normalize(vec3(-0.5, 0.5, 0.4)));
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
  [-300, 150, -60, 0.9], [-175, 125, -60, 0.8], [-45, 160, -60, 0.7], [85, 135, -60, 0.9], [215, 150, -60, 0.8], [335, 125, -60, 0.7],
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
    active() { return reducedMotion ? false : 'low'; },
    dispose() { geometry.dispose(); material.dispose(); depthMaterial.dispose(); },
  };
}

export function createCloudLayer(ctx: SceneContext): Layer {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clouds = createClouds(ctx.manifest, reduced);
  ctx.scene.add(clouds.object);
  const update = clouds.update;
  clouds.update = (dt, time) => { clouds.setMix(ctx.materials.shared.uMix.value); update(dt, time); };
  const dispose = clouds.dispose;
  clouds.dispose = () => { ctx.scene.remove(clouds.object); dispose(); };
  return clouds;
}
