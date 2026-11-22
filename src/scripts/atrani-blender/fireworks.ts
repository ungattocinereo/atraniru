import * as THREE from 'three';
import type { Layer, SceneContext } from './scene';
import type { Manifest } from './load';
import { blenderCopy } from './copy';
import { mulberry32, planVolley as planVolleyPure } from './volley';

export { planVolley } from './volley';

// Fireworks by night, "fuochi" (smoke and confetti) by day.
//
// One instanced-quad pool (a single draw call). Every particle's motion is analytic and runs in
// the vertex shader from its birth time, so the CPU only writes a volley once, when it is launched.
// Time is the layer's own clock (the sum of the loop's dt, which the scene clock clamps), never
// performance.now(): coming back to a hidden tab cannot fast-forward the particles.

// planVolley() returns fractions; here they are mapped onto the sky as the camera sees it at launch
// (see createFireworksLayer): the burst centres land in a band between the town's skyline and the top
// of the canvas, at a depth in front of the hills, so they read as being in the air and not on the facades.
// Burst radius as a fraction of the canvas height (the brief asks for about 12-18 %).
export const RADIUS_FRAC = 0.13;
const LAUNCH_Y = 6;
const RISE = 0.8;
const CAPACITY = 2400;
const STATIC_SECONDS = 1.5;

export type Mode = 'day' | 'night';
export type View = { heightPx: number; fovDeg: number };
export type FireworksOptions = {
  manifest: Manifest;
  water: { flash(c: THREE.Color, s: number, x: number, z: number): void };
  reducedMotion: boolean;
  // Drawing-buffer height and vertical field of view: particle sizes follow them.
  view?: () => { heightPx: number; fovDeg: number };
  // Maps two 0..1 fractions to a burst centre in the sky and its radius in metres, from the current camera.
  place?: (a: number, b: number) => { x: number; y: number; z: number; R: number };
  wake?: () => void;
};
export type Fireworks = Layer & {
  launch(mode: Mode): void;
  // The callback lights the facades: colour, strength 0..1 and the burst position (optional extra).
  setFacadeFlash(cb: (color: THREE.Color, strength: number, at?: THREE.Vector3) => void): void;
  // Number of particles alive now. (Layer.active() is the method the loop asks, so the count has another name.)
  readonly alive: number;
  // Burst centres of the latest volley (world coordinates): check scripts project them onto the canvas.
  readonly bursts: ReadonlyArray<{ x: number; y: number; z: number }>;
  readonly object: THREE.Object3D;
};

const KIND = { trail: 0, head: 1, ember: 2, flash: 3, smoke: 4, confetti: 5 } as const;

const vertex = /* glsl */ `
  attribute vec2 corner;
  attribute vec4 aA;   // origin xyz, birth
  attribute vec4 aB;   // velocity xyz, life
  attribute vec4 aC;   // colour rgb (linear), size in metres
  attribute vec4 aD;   // kind, seed, drag, gravity
  uniform float uNow, uHide, uProj, uMinPx;
  uniform vec3 uWind;
  varying vec2 vUv;
  varying vec2 vUv0;
  varying vec4 vColor;
  varying float vKind;
  varying float vSeed;
  varying float vU;
  varying float vAge;

  void main() {
    float age = uNow - aA.w;
    float life = aB.w;
    if (uHide > 0.5 || age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float kind = aD.x;
    float seed = aD.y;
    float k = aD.z;
    float u = age / life;
    float slide = k > 0.001 ? (1.0 - exp(-k * age)) / k : age;
    vec3 pos = aA.xyz + aB.xyz * slide;
    pos.y -= aD.w * (k > 0.001 ? (age / k - (1.0 - exp(-k * age)) / (k * k)) : 0.5 * age * age);
    if (kind > 3.5 && kind < 4.5) pos += uWind * age;

    float size = aC.w;
    float alpha = 1.0;
    if (kind < 0.5) { size *= 1.0 - 0.6 * u; alpha = pow(1.0 - u, 1.6); }
    else if (kind < 1.5) { alpha = 1.0 - smoothstep(0.85, 1.0, u); }
    else if (kind < 2.5) {
      size *= 0.55 + 0.45 * (1.0 - u);
      alpha = pow(1.0 - u, 1.35) * (0.78 + 0.22 * sin(age * 24.0 + seed * 40.0)) * smoothstep(0.0, 0.04, u);
    }
    else if (kind < 3.5) { size *= 0.35 + 1.65 * sqrt(u); alpha = pow(1.0 - u, 2.0); }
    else if (kind < 4.5) { size *= 0.5 + 1.3 * sqrt(u); alpha = smoothstep(0.0, 0.07, u) * pow(1.0 - u, 1.25); }
    else { alpha = 1.0 - smoothstep(0.8, 1.0, u); }

    vec4 mv = viewMatrix * vec4(pos, 1.0);
    // On-screen size never drops under uMinPx pixels (that follows the canvas height and the pixel ratio).
    float px = size * uProj / max(-mv.z, 1.0);
    size *= max(1.0, uMinPx / max(px, 0.001));

    float ang = 0.0;
    if (kind > 3.5 && kind < 4.5) ang = seed * 6.2831853 + (seed - 0.5) * 0.5 * age;
    else if (kind > 4.5) ang = seed * 6.2831853 + age * (1.5 + seed * 2.5);
    float c = cos(ang), s = sin(ang);
    vec2 q = vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y);
    if (kind > 0.5 && kind < 2.5) {
      // Sparks are short streaks along their motion on screen, with the tail behind the head.
      float damp = exp(-k * age);
      vec3 vel = aB.xyz * damp - vec3(0.0, aD.w * (1.0 - damp) / max(k, 0.001), 0.0);
      vec2 dv = (viewMatrix * vec4(vel, 0.0)).xy;
      float len = min(length(dv) * 0.06, size * 7.0);
      vec2 dir = length(dv) > 1e-4 ? normalize(dv) : vec2(1.0, 0.0);
      vec2 perp = vec2(-dir.y, dir.x);
      mv.xy += -dir * len * 0.4;
      mv.xy += dir * corner.x * (size * 0.5 + len * 0.5) + perp * corner.y * size * 0.5;
      q = corner;
    } else {
      mv.xy += q * size * 0.5;
    }
    gl_Position = projectionMatrix * mv;
    vUv = q;
    vUv0 = corner;
    vColor = vec4(aC.rgb, alpha);
    vKind = kind;
    vSeed = seed;
    vU = u;
    vAge = age;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D uSmoke;
  uniform float uDay;
  varying vec2 vUv;
  varying vec2 vUv0;
  varying vec4 vColor;
  varying float vKind;
  varying float vSeed;
  varying float vU;
  varying float vAge;

  void main() {
    float kind = vKind;
    vec3 col = vColor.rgb;
    float a = vColor.a;
    float outAlpha;
    if (kind > 3.5 && kind < 4.5) {
      // Smoke: soft irregular puffs, warm grey underneath and light on top (reads on sky and on hills).
      float cellId = floor(vSeed * 4.0);
      vec2 off = vec2(mod(cellId, 2.0), floor(cellId / 2.0)) * 0.5;
      vec4 t = texture2D(uSmoke, (vUv * 0.5 + 0.5) * 0.48 + off + 0.01);
      vec3 shade = mix(vec3(0.62, 0.60, 0.60), vec3(1.0, 0.985, 0.955), smoothstep(-0.9, 0.7, vUv0.y));
      col = col * shade * (0.8 + 0.2 * t.r);
      a *= t.a * 2.2;
      outAlpha = a;
    } else if (kind > 4.5) {
      // Confetti: a small soft-edged fleck that tumbles (its width breathes with time).
      float h = 0.14 + 0.5 * abs(cos(vAge * (5.0 + vSeed * 4.0) + vSeed * 9.0));
      // An oval with a wide soft rim (Task 10: the box-shaped mask read as hard rectangles).
      float e = length(vec2(vUv.x / 0.95, vUv.y / h));
      float m = smoothstep(1.0, 0.3, e);
      col *= 0.75 + 0.45 * h;
      a *= m;
      outAlpha = a;
    } else {
      float r = length(vUv);
      float glow = exp(-r * r * (kind > 2.5 ? 2.6 : 5.0)) * (1.0 - smoothstep(0.8, 1.0, r));
      float core = exp(-r * r * 20.0);
      // Hot white heart; embers cool to a deeper orange as they die.
      vec3 hot = mix(col, vec3(1.0, 0.97, 0.9), (kind > 2.5 ? 0.85 : 0.55) * core);
      col = mix(hot, hot * vec3(1.0, 0.55, 0.3), kind > 1.5 && kind < 2.5 ? smoothstep(0.55, 1.0, vU) * 0.6 : 0.0);
      a *= glow;
      // Over a dark sky this behaves like additive light; the alpha keeps the page composite honest.
      outAlpha = a * 0.85;
    }
    vec3 rgb = linearToOutputTexel(vec4(col, 1.0)).rgb;
    gl_FragColor = vec4(rgb * a, outAlpha);
  }
`;

// Four irregular, soft puffs in a 2x2 atlas: many faint overlapping blobs, no hard rim.
function makeSmokeTexture(): THREE.Texture {
  const size = 512, cell = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  if (!g) return texture;
  const rnd = mulberry32(11);
  g.clearRect(0, 0, size, size);
  for (let c = 0; c < 4; c++) {
    const ox = (c % 2) * cell, oy = Math.floor(c / 2) * cell;
    const n = 16 + Math.floor(rnd() * 6);
    for (let i = 0; i < n; i++) {
      const ang = rnd() * Math.PI * 2, dist = Math.sqrt(rnd()) * 0.26;
      const bx = 0.5 + Math.cos(ang) * dist * (0.8 + 0.5 * rnd()), by = 0.5 + Math.sin(ang) * dist;
      const br = 0.1 + rnd() * 0.14;
      const grad = g.createRadialGradient(ox + bx * cell, oy + by * cell, 0, ox + bx * cell, oy + by * cell, br * cell);
      const light = 255 - Math.floor(dist * 120 * rnd());
      grad.addColorStop(0, `rgba(${light},${light},${light},0.32)`);
      grad.addColorStop(0.6, `rgba(${light - 14},${light - 14},${light - 12},0.16)`);
      grad.addColorStop(1, `rgba(${light - 30},${light - 30},${light - 28},0)`);
      g.fillStyle = grad;
      g.fillRect(ox + (bx - br) * cell, oy + (by - br) * cell, br * 2 * cell, br * 2 * cell);
    }
  }
  texture.needsUpdate = true;
  return texture;
}

type ShotRecord = { launchAt: number; burstAt: number; endAt: number; trail: number; count: number };

export function createFireworks(opts: FireworksOptions): Fireworks {
  const { water, reducedMotion } = opts;
  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('corner', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
  quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); // unused, keeps three happy
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const data = {
    a: new Float32Array(CAPACITY * 4), b: new Float32Array(CAPACITY * 4),
    c: new Float32Array(CAPACITY * 4), d: new Float32Array(CAPACITY * 4),
  };
  const attrs = (['aA', 'aB', 'aC', 'aD'] as const).map((name, i) => {
    const arr = [data.a, data.b, data.c, data.d][i];
    const attr = new THREE.InstancedBufferAttribute(arr, 4);
    attr.setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute(name, attr);
    return attr;
  });
  // Every slot starts "dead": birth far in the future.
  for (let i = 0; i < CAPACITY; i++) { data.a[i * 4 + 3] = 1e9; data.b[i * 4 + 3] = 1; }
  quad.instanceCount = CAPACITY;

  const smoke = makeSmokeTexture();
  const uniforms = {
    uNow: { value: 0 }, uHide: { value: 0 }, uProj: { value: 1500 }, uMinPx: { value: 3 },
    uWind: { value: new THREE.Vector3(3.2, 0.9, -0.6) },
    uSmoke: { value: smoke }, uDay: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: vertex, fragmentShader: fragment,
    transparent: true, depthWrite: false, depthTest: true,
    // Premultiplied "over": the shader writes colour x alpha, so glow (alpha below colour) is partly additive.
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(quad, material);
  mesh.name = 'fireworks';
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;

  let now = 0;
  let frozen = false;
  let staticLeft = 0;
  let cursor = 0;
  let dirty = false;
  let alive = 0;
  let facade: ((c: THREE.Color, s: number, at?: THREE.Vector3) => void) | undefined;
  let nextAuto = 40 + Math.random() * 30;
  let wasLit = false;
  const shots: ShotRecord[] = [];
  const bursts: Array<{ x: number; y: number; z: number }> = [];
  const pending: Array<{ at: number; color: THREE.Color; x: number; y: number; z: number; strength: number }> = [];
  const lit = { color: new THREE.Color(), strength: 0, at: new THREE.Vector3() };
  const statusEl = document.querySelector<HTMLElement>('[data-moment-status]');
  let statusTimer = 0;

  function put(
    ox: number, oy: number, oz: number, birth: number, vx: number, vy: number, vz: number, life: number,
    c: THREE.Color, size: number, kind: number, seed: number, drag: number, grav: number,
  ) {
    const i = cursor;
    cursor = (cursor + 1) % CAPACITY;
    const o = i * 4;
    data.a[o] = ox; data.a[o + 1] = oy; data.a[o + 2] = oz; data.a[o + 3] = birth;
    data.b[o] = vx; data.b[o + 1] = vy; data.b[o + 2] = vz; data.b[o + 3] = life;
    data.c[o] = c.r; data.c[o + 1] = c.g; data.c[o + 2] = c.b; data.c[o + 3] = size;
    data.d[o] = kind; data.d[o + 1] = seed; data.d[o + 2] = drag; data.d[o + 3] = grav;
  }

  const tmp = new THREE.Color();
  const WHITE = new THREE.Color(1, 1, 1);
  const SMOKE = new THREE.Color(0.93, 0.94, 0.97);
  const CONFETTI = [new THREE.Color('#2fa84f'), new THREE.Color('#fbfbf6'), new THREE.Color('#e0332d')];

  // Direction on a unit sphere (Fibonacci spiral with a little jitter) or a tilted ring.
  function direction(i: number, n: number, ring: boolean, tilt: number, rnd: () => number, out: THREE.Vector3) {
    if (ring) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.08;
      out.set(Math.cos(a), Math.sin(a) * Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
    } else {
      const y = 1 - (2 * (i + 0.5)) / n;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = i * 2.399963 + rnd() * 0.3;
      out.set(Math.cos(a) * r, y, Math.sin(a) * r);
    }
    return out;
  }
  const dir = new THREE.Vector3();

  const PALETTE = ['#ffc233', '#ff3a3a', '#34e08a', '#f2f4ff', '#a070ff', '#ff8a3c'].map(c => new THREE.Color(c));
  type Spot = { x: number; y: number; z: number; R: number };
  const spotOf = (a: number, b: number): Spot => {
    if (opts.place) return opts.place(a, b);
    return { x: -50 + a * 200, y: 80 + b * 40, z: 100 + b * 90, R: 30 };
  };

  function writeShot(
    mode: Mode, shot: ReturnType<typeof planVolleyPure>[number], index: number, t0: number, seed: number,
    still: boolean, spot: Spot, emberCap: number,
  ) {
    const rnd = mulberry32(seed * 131 + index * 977 + 5);
    const { x, y, z, R } = spot;
    const sc = R / 17; // sizes are tuned for a 17 m burst
    const launchAt = t0 + shot.delay;
    const burstAt = launchAt + RISE;
    const color = new THREE.Color();
    if (mode === 'night') color.copy(PALETTE[Math.floor(shot.hue * PALETTE.length * 0.999) % PALETTE.length]); else color.copy(WHITE);
    let trail = 0;
    let count = 0;
    let endAt = burstAt;

    // Rocket: from the sea in front, along a decelerating path (drag form, so the shader can follow it).
    const k = 2.2;
    const lx = x, ly = LAUNCH_Y, lz = Math.max(z, 130);
    const dx = x - lx, dy = y - ly, dz = z - lz;
    const norm = k / (1 - Math.exp(-k * RISE));
    const frac = (tau: number) => (1 - Math.exp(-k * tau)) / (1 - Math.exp(-k * RISE));
    if (!still) {
      const headColor = mode === 'night' ? tmp.copy(color).lerp(WHITE, 0.55) : SMOKE;
      put(lx, ly, lz, launchAt, dx * norm, dy * norm, dz * norm, RISE, headColor, (mode === 'night' ? 2.6 : 2.4) * sc, KIND.head, rnd(), k, 0);
      trail++;
      const n = mode === 'night' ? 10 : 8;
      for (let j = 0; j < n; j++) {
        const tau = (j / n) * RISE, f = frac(tau);
        const jitter = (rnd() - 0.5) * sc;
        if (mode === 'night') {
          put(lx + dx * f + jitter, ly + dy * f, lz + dz * f, launchAt + tau, 0, -2, 0, 0.55 + rnd() * 0.2,
            tmp.set(1.0, 0.7, 0.35), 1.7 * sc, KIND.trail, rnd(), 0, 4);
        } else {
          put(lx + dx * f + jitter, ly + dy * f, lz + dz * f, launchAt + tau, 0.5, 0.6, 0, 1.6 + rnd() * 0.5,
            SMOKE, (3 + rnd() * 1.6) * sc, KIND.smoke, rnd(), 0.6, 0);
        }
        trail++;
      }
    }

    const age0 = still ? (mode === 'night' ? 0.55 : 1.0) : 0;
    const bt = still ? t0 - age0 : burstAt;
    if (mode === 'night') {
      const n = Math.min(shot.count, emberCap);
      const second = new THREE.Color().copy(color).lerp(WHITE, 0.5);
      const life0 = 1.3 + rnd() * 0.3;
      const kk = 2.2;
      for (let j = 0; j < n; j++) {
        direction(j, n, false, 0, rnd, dir);
        const life = life0 * (0.85 + 0.3 * rnd());
        // Final reach about R: fast ones travel the full radius, slower ones fill the sphere.
        const sp = ((0.55 + 0.45 * rnd()) * R * kk) / (1 - Math.exp(-kk * life));
        const c = rnd() < 0.25 ? second : color;
        put(x, y, z, bt, dir.x * sp, dir.y * sp, dir.z * sp, life, c, (2.2 + rnd() * 1.8) * sc, KIND.ember, rnd(), kk, 10);
      }
      count = n;
      // A few shots get a second, slower "crackle" ring of white-gold sparks.
      if (index % 3 === 0) {
        const tilt = rnd() * 1.2, m = 44;
        for (let j = 0; j < m; j++) {
          direction(j, m, true, tilt, rnd, dir);
          const life = 1.1;
          const sp = (0.5 * R * kk) / (1 - Math.exp(-kk * life));
          put(x, y, z, bt + (still ? 0 : 0.3), dir.x * sp, dir.y * sp, dir.z * sp, life, second, 2.0 * sc, KIND.ember, rnd(), kk, 10);
        }
        count += m;
        endAt = burstAt + 2.2;
      } else endAt = burstAt + 2.0;
      if (!still) {
        put(x, y, z, burstAt, 0, 0, 0, 0.5, tmp.copy(color).lerp(WHITE, 0.5), R * 1.7, KIND.flash, rnd(), 0, 0);
        count++;
      }
    } else {
      const nSmoke = 16 + Math.floor(shot.count / 30);
      const nConf = Math.max(60, Math.min(100, Math.round(shot.count * 0.4)));
      if (!still) { put(x, y, z, burstAt, 0, 0, 0, 0.3, WHITE, R * 1.7, KIND.flash, rnd(), 0, 0); count++; }
      put(x, y, z, bt, 0, 0, 0, 3.4, SMOKE, R * 1.0, KIND.smoke, rnd(), 0, 0);
      for (let j = 0; j < nSmoke; j++) {
        direction(j, nSmoke, false, 0, rnd, dir);
        const life = 3.0 + rnd() * 0.9, kk = 1.5;
        const sp = ((0.25 + 0.6 * rnd()) * R * kk) / (1 - Math.exp(-kk * life));
        put(x, y, z, bt + rnd() * 0.15, dir.x * sp, dir.y * sp, dir.z * sp, life, SMOKE, R * (0.5 + 0.8 * rnd()), KIND.smoke, rnd(), kk, 0);
      }
      for (let j = 0; j < nConf; j++) {
        direction(j, nConf, false, 0, rnd, dir);
        const sp = ((0.4 + 0.6 * rnd()) * R * 1.5) / (1 - Math.exp(-1.5 * 2.6));
        put(x, y, z, bt, dir.x * sp, dir.y * sp, dir.z * sp, 2.4 + rnd() * 0.7, CONFETTI[j % 3], (0.9 + rnd() * 0.7) * sc, KIND.confetti, rnd(), 1.5, 3.2 * sc);
      }
      count += nSmoke + nConf + 1;
      endAt = burstAt + 3.9;
    }
    shots.push({ launchAt, burstAt, endAt, trail, count });
    bursts.push({ x, y, z });
    if (!still) pending.push({ at: burstAt, color, x, y, z, strength: mode === 'night' ? 1 : 0 });
  }

  function setStatus(text: string) {
    if (!statusEl) return;
    // Clear first so a repeated press is announced again.
    statusEl.textContent = '';
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => { statusEl.textContent = text; }, 60);
  }

  function launch(mode: Mode) {
    const seed = Math.floor(Math.random() * 1e9);
    uniforms.uDay.value = mode === 'day' ? 1 : 0;
    const plan = planVolleyPure(mode, seed);
    uniforms.uHide.value = 0;
    bursts.length = 0;
    if (reducedMotion) {
      // One still frame of a burst for 1.5 s: the particle clock stands still, nothing moves.
      frozen = true;
      staticLeft = STATIC_SECONDS;
      shots.length = 0;
      pending.length = 0;
      writeShot(mode, { ...plan[0], delay: 0 }, 0, now, seed, true, spotOf(0.7, 0.5), 300);
    } else {
      frozen = false;
      // Budget: the whole volley, trails and flashes included, stays inside the pool.
      const cap = Math.max(60, Math.floor(CAPACITY / plan.length) - 70);
      plan.forEach((shot, i) => {
        // The plan's fractions (x 0.2-0.8, z 0.1-0.6) become the two sky coordinates.
        writeShot(mode, shot, i, now, seed, false, spotOf((shot.x - 0.2) / 0.6, (shot.z - 0.1) / 0.5), cap);
      });
    }
    for (const attr of attrs) attr.needsUpdate = true;
    dirty = false;
    setStatus(mode === 'night' ? blenderCopy.statusNight : blenderCopy.statusDay);
    opts.wake?.();
  }

  const clearTimeoutStatus = () => window.clearTimeout(statusTimer);

  return {
    object: mesh,
    launch,
    setFacadeFlash(cb) { facade = cb; },
    get alive() { return alive; },
    get bursts() { return bursts; },
    // The layer factory tells the pool which mode the theme is in (auto-launch picks it).
    update(dt, _time) {
      const view = opts.view?.();
      if (view) {
        uniforms.uProj.value = view.heightPx / (2 * Math.tan((view.fovDeg * Math.PI) / 360));
        uniforms.uMinPx.value = 3 * (view.heightPx / 820);
      }
      if (frozen) {
        staticLeft -= dt;
        uniforms.uNow.value = now;
        if (staticLeft <= 0) {
          frozen = false;
          uniforms.uHide.value = 1;
          shots.length = 0;
        }
        alive = shots.length ? shots[0].count : 0;
        return;
      }
      now += dt;
      uniforms.uNow.value = now;
      // Bursts: the reflection on the bay and the facade flash.
      for (let i = pending.length - 1; i >= 0; i--) {
        const p = pending[i];
        if (now < p.at) continue;
        pending.splice(i, 1);
        if (p.strength > 0) {
          // The reflection falls on the open bay (the sky burst may hang over the town or the hills).
          water.flash(p.color, 0.9, Math.min(220, Math.max(60, p.x)), Math.min(170, Math.max(70, p.z)));
          lit.color.copy(p.color);
          lit.strength = 0.25;
          lit.at.set(p.x, p.y, p.z);
        }
      }
      let n = 0;
      for (let i = shots.length - 1; i >= 0; i--) {
        const s = shots[i];
        if (now > s.endAt) { shots.splice(i, 1); continue; }
        if (now >= s.burstAt) n += s.count;
        else if (now >= s.launchAt) n += s.trail;
      }
      alive = n;
      if (facade) {
        if (lit.strength > 0.002) {
          lit.strength *= Math.exp(-dt / 0.3);
          facade(lit.color, lit.strength, lit.at);
          wasLit = true;
        } else if (wasLit) {
          lit.strength = 0;
          facade(lit.color, 0, lit.at);
          wasLit = false;
        }
      }
      // Now and then, by itself (never while a volley or the theme transition is running).
      nextAuto -= dt;
      if (nextAuto <= 0 && !reducedMotion) {
        if (alive === 0 && !themeMoving()) { launch(currentMode()); }
        nextAuto = 40 + Math.random() * 30;
      }
    },
    active() {
      return alive > 0 || pending.length > 0 || frozen || lit.strength > 0.002;
    },
    dispose() {
      clearTimeoutStatus();
      if (statusEl) statusEl.textContent = '';
      quad.dispose();
      material.dispose();
      smoke.dispose();
    },
  };

  function currentMode(): Mode {
    return document.documentElement.dataset.theme === 'dark' ? 'night' : 'day';
  }
  function themeMoving(): boolean {
    const mix = (window as unknown as { __atraniBlender?: { mix?: number } }).__atraniBlender?.mix;
    return typeof mix === 'number' && mix > 0.001 && mix < 0.999;
  }
}

// The layer the scene registers: wires the pool to the water, the lit materials' flash uniforms,
// the button and the on-screen size.
export function createFireworksLayer(ctx: SceneContext): Fireworks {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const flash = ctx.water ?? { flash() {} };
  const scope: ParentNode = ctx.viewport.closest('.model-stage') ?? document;
  const focus = new THREE.Vector3(...ctx.manifest.focus);
  const ray = new THREE.Vector3();
  const corner = new THREE.Vector3();
  // Core box of the town (houses, church, waterfront): its projection gives the skyline.
  const TOWN_MIN = [-120, 0, -140], TOWN_MAX = [115, 85, 75];
  // The sky as the camera sees it now: a band between the skyline and the top of the canvas, inset
  // by one burst radius from the edges and from the control buttons. a, b in 0..1 pick the spot.
  const place = (a: number, b: number) => {
    const cam = ctx.camera;
    cam.updateMatrixWorld();
    const w = ctx.canvas.clientWidth || 1, h = ctx.canvas.clientHeight || 1;
    const dist = cam.position.distanceTo(focus) * 0.8;
    const R = RADIUS_FRAC * 2 * Math.tan((cam.fov * Math.PI) / 360) * dist;
    const rU = (RADIUS_FRAC * h) / w;
    let uMin = rU + 0.02, uMax = 1 - rU - 0.02;
    const cr = ctx.canvas.getBoundingClientRect();
    for (const el of scope.querySelectorAll<HTMLElement>('.turn-buttons')) {
      const r = el.getBoundingClientRect();
      const overlaps = r.bottom > cr.top && r.top < cr.bottom && r.left > cr.left + cr.width * 0.5;
      if (overlaps) uMax = Math.min(uMax, (r.left - cr.left) / cr.width - rU - 0.01);
    }
    // Skyline: the smallest v of the town box corners (v grows downward).
    let sky = 1;
    for (const x of [TOWN_MIN[0], TOWN_MAX[0]]) for (const y of [TOWN_MIN[1], TOWN_MAX[1]]) for (const z of [TOWN_MIN[2], TOWN_MAX[2]]) {
      corner.set(x, y, z).project(cam);
      sky = Math.min(sky, (1 - corner.y) / 2);
    }
    const vMin = RADIUS_FRAC + 0.02;
    const vMax = Math.min(0.43, Math.max(vMin + 0.06, sky + 0.02));
    const u = uMin + a * Math.max(0.01, uMax - uMin);
    const v = vMin + b * (vMax - vMin);
    ray.set(u * 2 - 1, 1 - 2 * v, 0.5).unproject(cam).sub(cam.position).normalize();
    return { x: cam.position.x + ray.x * dist, y: cam.position.y + ray.y * dist, z: cam.position.z + ray.z * dist, R };
  };
  const layer = createFireworks({
    manifest: ctx.manifest, water: flash, reducedMotion: reduced, wake: ctx.wake, place,
    view: () => ({ heightPx: ctx.renderer.domElement.height, fovDeg: ctx.camera.fov }),
  });
  ctx.scene.add(layer.object);
  const u = ctx.materials.shared;
  layer.setFacadeFlash((color, strength, at) => {
    u.uFlashColor.value.copy(color);
    if (at) u.uFlashPos.value.set(at.x, at.y, at.z, 170);
    u.uFlashStrength.value = strength;
  });
  const events = new AbortController();
  ctx.signal.addEventListener('abort', () => events.abort(), { once: true });
  for (const button of scope.querySelectorAll<HTMLButtonElement>('[data-moment="fireworks"]')) {
    button.disabled = false;
    button.addEventListener('click', () => {
      layer.launch(document.documentElement.dataset.theme === 'dark' ? 'night' : 'day');
    }, { signal: events.signal });
  }
  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  if (debug) {
    Object.defineProperty(debug, 'fireworks', { configurable: true, get: () => ({ active: layer.alive, bursts: layer.bursts, flash: u.uFlashStrength.value, launch: layer.launch }) });
  }
  const dispose = layer.dispose;
  layer.dispose = () => {
    events.abort();
    ctx.scene.remove(layer.object);
    u.uFlashStrength.value = 0;
    dispose();
  };
  return layer;
}
