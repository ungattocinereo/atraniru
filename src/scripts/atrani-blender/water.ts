import * as THREE from 'three';
import type { Manifest } from './load';
import { EDGE_GLSL, GLINT_GLSL, MAX_ARCHES, createSharedUniforms, type SharedUniforms } from './materials';
import type { Layer, SceneContext } from './scene';
import { CLOUD_TRACKS, SURF_GLSL, SWELL_GLSL, createShoreSurface } from './surf';
import { bakeShore, FAR_RANGE, MOUTH_BED, SIGNED_MIN, SIGNED_RANGE, type ShoreMap } from './shore-map';
export type { ShoreMap } from './shore-map';

// ---------------------------------------------------------------------------------------------
// Water: one plane at seaLevel with a stylised shader.
// ---------------------------------------------------------------------------------------------

const FLASHES = 4;

const waterVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const waterFragment = /* glsl */ `
  ${EDGE_GLSL}
  ${SURF_GLSL}
  ${SWELL_GLSL}
  uniform sampler2D uShore;
  uniform vec4 uShoreRegion;
  uniform sampler2D uMouthBed;
  uniform vec4 uMouthRegion;
  uniform vec3 uSiltDay, uSiltNight;
  uniform vec4 uCloudShadow[${CLOUD_TRACKS}];
  uniform float uCloudCount;
  uniform float uTime, uMix, uHasShore;
  uniform vec3 uShallowDay, uMidDay, uDeepDay, uFoamDay, uSkyDay;
  uniform vec3 uShallowNight, uMidNight, uDeepNight, uFoamNight, uSkyNight, uWarm;
  uniform vec4 uBurstWorld;
  uniform vec3 uBurstColour;
  uniform float uBurstStrength, uSeaLevel;
  uniform vec4 uFlashPos[${FLASHES}];   // x, z, radius, strength
  uniform vec3 uFlashColor[${FLASHES}];
  // Shared glint uniforms and band functions (Task 8).
  ${GLINT_GLSL}
  uniform vec3 uMoonDir, uMoon;
  // Festival night (festival.ts): arches (centre xz) with their live colours, the apse.
  uniform vec4 uArch[${MAX_ARCHES}];
  uniform vec3 uArchCol[${MAX_ARCHES}];
  uniform float uArchCount, uFloodOn;
  uniform vec3 uApseCol;
  uniform vec2 uApsePos;
  varying vec3 vWorld;

  vec4 shoreAt(vec2 p) {
    vec2 uv = vec2((p.x - uShoreRegion.x) / uShoreRegion.z, (uShoreRegion.y - p.y) / uShoreRegion.w);
    return texture2D(uShore, uv);
  }

  // Smooth value noise, used only at large scales (tens of metres).
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  void main() {
    vec2 p = vWorld.xz;
    vec4 s = uHasShore > 0.5 ? shoreAt(p) : vec4(1.0, 1.0, 0.0, 1.0);
    float signedD = s.r * ${SIGNED_RANGE.toFixed(1)} + (${SIGNED_MIN.toFixed(1)});
    float farD = s.g * ${FAR_RANGE.toFixed(1)};
    float dist = signedD < 22.0 ? max(signedD, 0.0) : max(farD, 22.0);

    // Shoreward, slightly refracted swell: two wide groups and a rounded crest.
    vec2 phases = swellPhases(p, uTime);
    float a1 = phases.x, a2 = phases.y;
    float calm = 1.0 - smoothstep(0.7, 3.8, length(fwidth(p)));
    float swellAmp = mix(0.25, 1.0, noise(p * 0.023));
    float crest = cos(a1);
    float group = 0.60 + 0.40 * cos(a2);
    vec2 slope = (-SWELL_PRIMARY_DIR * sin(a1) * (0.052 + 0.044 * crest) * group
      - SWELL_SECONDARY_DIR * sin(a2) * 0.028) * calm * swellAmp;
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 v = normalize(cameraPosition - vWorld);

    float tShallow = smoothstep(0.0, 28.0, dist);
    float tDeep = smoothstep(26.0, 178.0, dist);
    float shoal = (1.0 - smoothstep(4.0, 29.0, dist))
      * smoothstep(0.25, 0.73, noise(p * vec2(0.06, 0.13)));
    vec3 dayCol = mix(mix(uShallowDay, uMidDay, tShallow), uDeepDay, tDeep);
    dayCol = mix(dayCol, vec3(0.40, 0.51, 0.31), shoal * 0.34);
    vec3 nightCol = mix(mix(uShallowNight, uMidNight, tShallow), uDeepNight, tDeep);
    vec3 col = mix(dayCol, nightCol, uMix);

    // A lit shoulder and shaded trough give the broad crest a soft, sculpted profile.
    float shoulder = smoothstep(-0.25, 0.96, crest);
    float swell = (shoulder * 0.29 - 0.105 + sin(a1 + 0.22) * 0.086)
      * group * swellAmp * calm * smoothstep(1.0, 14.0, dist);
    col *= 1.0 + swell * mix(1.0, 0.59, uMix);
    if (uMix < 0.999) {
      float cloudShade = 0.0;
      for (int i = 0; i < ${CLOUD_TRACKS}; i++) {
        if (float(i) >= uCloudCount) break;
        vec4 cloud = uCloudShadow[i];
        float x = mod(cloud.x + cloud.w * uTime + 380.0, 760.0) - 380.0;
        float edge = 1.0 - smoothstep(273.6, 372.4, abs(x));
        vec2 footprint = vec2(x, cloud.z) + cloud.y * vec2(0.32, 1.32);
        vec2 q = (p - footprint) / vec2(68.0, 37.0);
        cloudShade = max(cloudShade, edge * (1.0 - smoothstep(0.10, 1.4, dot(q, q))));
      }
      col *= 1.0 - cloudShade * (1.0 - uMix) * 0.11;
    }
    // Suspended sand fans out in the direction of the Dragone's meander.
    vec2 river = dragone(p);
    float spread = max(2.4, 2.4 + 0.39 * (river.x - 45.0));
    float plume = smoothstep(38.0, 49.0, river.x) * (1.0 - smoothstep(54.0, 95.0, river.x))
      * (1.0 - smoothstep(0.15, 1.0, abs(river.y) / spread));
    plume *= 0.82 + 0.18 * sin(river.x * 0.44 - uTime * 0.60 + river.y * 0.20) * calm;
    col = mix(col, vec3(0.33, 0.49, 0.27), plume * 0.34 * (1.0 - uMix));

    // Fresnel: grazing water picks up the sky (page background), softly.
    float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0);
    col = mix(col, mix(uSkyDay, uSkyNight, uMix), fres * 0.55);

    // Night: warm reflections of the waterfront lamps, stretched toward the viewer.
    if (uMix > 0.01 && uHasShore > 0.5) {
      vec2 away = normalize(p - cameraPosition.xz);
      float g = s.b * 0.26;
      g += shoreAt(p + away * 8.0).b * 0.24;
      g += shoreAt(p + away * 18.0).b * 0.2;
      g += shoreAt(p + away * 30.0).b * 0.16;
      g += shoreAt(p + away * 45.0).b * 0.14;
      // Broken into soft columns along the view (each ~8-15 m wide), drifting slowly with the swell:
      // reads as reflections, never as per-pixel sparkle.
      vec2 perp = vec2(-away.y, away.x);
      float columns = noise(vec2(dot(p, perp) * 0.11, dot(p, away) * 0.02 + uTime * 0.06));
      float ripple = (0.35 + 0.9 * columns * columns) * (0.85 + 0.15 * sin(a1 * 2.0 + a2 * 1.5));
      col += uWarm * g * ripple * uMix * (1.0 - smoothstep(5.0, 70.0, dist));
      // Festival night: long soft smears of the arches (each its current colour) and of the red
      // apse on the water near the shore, on the line from each source toward the viewer, broken
      // by the same slow columns as the lamp glow.
      float nearShore = 1.0 - smoothstep(4.0, 55.0, dist);
      if (uFloodOn > 0.5 && nearShore > 0.0) {
        vec3 fest = vec3(0.0);
        for (int i = 0; i < ${MAX_ARCHES}; i++) {
          if (float(i) >= uArchCount) break;
          vec2 c = 0.5 * (uArch[i].xy + uArch[i].zw);
          vec2 toCam = normalize(cameraPosition.xz - c);
          vec2 rel = p - c;
          float across = dot(rel, vec2(-toCam.y, toCam.x));
          fest += uArchCol[i] * exp(-across * across / 7.0) * step(0.0, dot(rel, toCam));
        }
        vec2 toCamA = normalize(cameraPosition.xz - uApsePos);
        vec2 relA = p - uApsePos;
        float acrossA = dot(relA, vec2(-toCamA.y, toCamA.x));
        fest += uApseCol * exp(-acrossA * acrossA / 45.0) * step(0.0, dot(relA, toCamA));
        col += fest * 0.14 * ripple * nearShore * uMix;
      }
    }

    // A submerged pocket on the west bank of the Dragone shows wet silt through its
    // thin water. The effect needs actual submerged shore geometry and fades out at sea.
    float silt = 0.0;
    if (uHasShore > 0.5) {
      float bank = smoothstep(2.9, 4.8, -river.y) * (1.0 - smoothstep(13.0, 17.0, -river.y));
      float reach = smoothstep(29.0, 35.0, river.x) * (1.0 - smoothstep(44.5, 54.0, river.x));
      if (bank * reach > 0.0) {
        vec2 uv = (p - uMouthRegion.xy) / uMouthRegion.zw;
        vec2 edges = smoothstep(vec2(0.0), vec2(0.055), uv)
          * (1.0 - smoothstep(vec2(0.945), vec2(1.0), uv));
        silt = smoothstep(0.08, 0.7, texture2D(uMouthBed, uv).r) * bank * reach * edges.x * edges.y;
      }
    }
    col = mix(col, mix(uSiltDay, uSiltNight, uMix), 0.98 * silt);

    float phase = surfPhase(p, uTime);
    float fw = fwidth(signedD);
    float aa = 0.46 + fw * 0.78;
    float along = noise(p * 0.10);
    float scallop = surfScallops(p);
    float lobes = surfLobes(p);
    float front = signedD - surfLine(phase) - (scallop - 0.5) * 1.55;
    float crestLife = smoothstep(0.01, 0.16, phase) * (1.0 - smoothstep(0.43, 0.61, phase));
    float whiteCap = crestLife * (1.0 - smoothstep(0.23, 1.50 + aa, abs(front)));
    float face = (1.0 - smoothstep(0.4, 3.7 + aa, abs(front - 1.8))) * crestLife;
    float shoreMask = shoreSand(p);
    col *= 1.0 - face * 0.24 * shoreMask * (1.0 - silt);

    // After impact the crest breaks into separated scallops. The backwash
    // carries the last scraps out while the darker wet sand remains exposed.
    float broken = smoothstep(0.37, 0.51, phase) * (1.0 - smoothstep(0.65, 0.86, phase));
    float foamTongue = mix(0.7, 3.8, scallop);
    float patches = smoothstep(0.30, 0.59, scallop * (0.35 + 0.65 * lobes));
    float whiteWash = broken * patches * (1.0 - smoothstep(0.46, 1.34 + aa, abs(signedD - foamTongue)));
    float retreat = smoothstep(0.60, 0.74, phase) * (1.0 - smoothstep(0.82, 0.99, phase));
    float trailing = retreat * smoothstep(0.45, 0.78, lobes * (0.64 + 0.36 * scallop))
      * (1.0 - smoothstep(0.23, 1.05 + aa, abs(signedD - mix(1.0, 6.0, smoothstep(0.64, 1.0, phase)))));

    float groynes = smoothstep(28.0, 42.0, river.x) * (1.0 - smoothstep(49.0, 62.0, river.x))
      * exp(-pow((abs(river.y) - 6.0) / 4.0, 2.0));
    float rock = max(1.0 - shoreMask, groynes);
    float exposed = smoothstep(0.28, 0.72, noise(p * 0.075 + vec2(3.1, 4.5)));
    float impactPhase = fract(phase + along * 0.48 + exposed * 0.17);
    float impact = smoothstep(0.25, 0.48, impactPhase) * (1.0 - smoothstep(0.54, 0.85, impactPhase));
    float rockFringe = exposed * (0.035 + impact * 0.8)
      * (1.0 - smoothstep(0.34, 1.2 + aa + impact * 2.1, dist));
    float rockSplay = impact * exposed * lobes
      * (1.0 - smoothstep(0.31, 1.06 + aa, abs(dist - (1.9 + 4.4 * impactPhase))));
    col *= 1.0 - 0.12 * rock * (1.0 - smoothstep(0.0, 5.8, dist)) * (1.0 - silt);
    float beach = max(whiteCap * (0.36 + 0.15 * scallop), max(whiteWash * 0.84, trailing * 0.62));
    float foam = mix(beach, max(rockFringe, rockSplay * 0.70), rock);
    foam *= uHasShore * (1.0 - smoothstep(1.3, 3.5, fw)) * (1.0 - silt * 0.97);
    foam *= mix(1.0, 0.72, smoothstep(0.55, 0.85, v.y));
    col = mix(col, mix(uFoamDay, uFoamNight, uMix), foam * mix(0.79, 0.58, uMix));

    // Intersect the ray to the mirrored burst with sea level. Its tint flares in the direction of
    // the viewer, while the softer existing light spill still carries to the beach and bay.
    if (uBurstStrength > 0.002) {
      float eyeHeight = cameraPosition.y - uSeaLevel;
      float t = eyeHeight / max(eyeHeight + uBurstWorld.y - uSeaLevel, 0.1);
      vec2 projected = mix(cameraPosition.xz, uBurstWorld.xz, clamp(t, 0.0, 1.0));
      vec2 axis = normalize(cameraPosition.xz - uBurstWorld.xz);
      vec2 q = p - projected;
      float across = dot(q, vec2(-axis.y, axis.x)) / 13.0;
      float alongView = dot(q, axis) / 32.0;
      float glitter = 0.72 + 0.28 * sin(a1 + a2) * calm;
      col += uBurstColour * uBurstStrength * glitter * exp(-(across * across + alongView * alongView));
    }
    // Fireworks: coloured spots that fade (water.flash).
    for (int i = 0; i < ${FLASHES}; i++) {
      vec4 f = uFlashPos[i];
      if (f.w > 0.001) {
        vec2 q = (p - f.xy) / f.z;
        col += uFlashColor[i] * f.w * 0.38 * exp(-dot(q, q));
      }
    }

    // Sun glint (Task 8): the band crosses the bay as a broad bright path, twice as wide as on land
    // and widening toward the viewer. The broad swells (tens of metres) break it into slow soft
    // patches of shimmer; nothing at pixel scale.
    if (uGlintStrength > 0.001) {
      float d = glintCoord(vec3(p.x, 0.0, p.y));
      float near = smoothstep(-20.0, 260.0, p.y - uGlintAxis.z);
      float w = GLINT_W * 2.0 * (1.0 + 1.3 * near);
      float band = glintBand(d, w) * uGlintStrength;
      vec2 toSun = normalize(uSunDir.xz);
      float shimmer = clamp(0.8 + 6.0 * dot(n.xz, toSun) * swellAmp, 0.45, 1.25);
      // A broad warm-white path, clearly lighter than the turquoise.
      vec3 path = mix(vec3(1.0, 0.95, 0.84), glintTint(d, w), 0.4);
      col = mix(col, path, clamp(band * shimmer * 0.75, 0.0, 0.85) * (1.0 - foam));
    }
    // Night: a pale, still moon path. It depends on the view (it shifts as the town turns, like a
    // real reflection) but never on time: flat normal, static breakup at 20-60 m.
    if (uMix > 0.01) {
      vec3 r = reflect(-v, vec3(0.0, 1.0, 0.0));
      vec2 rh = normalize(r.xz), mh = normalize(uMoonDir.xz);
      float across = rh.x * mh.y - rh.y * mh.x;
      float up = asin(clamp(r.y, -1.0, 1.0)) - asin(clamp(uMoonDir.y, -1.0, 1.0));
      float path = exp(-pow(across / 0.05, 2.0)) * exp(-pow(up / 0.16, 2.0));
      float breakup = 0.55 + 0.6 * noise(vec2(dot(p, vec2(mh.y, -mh.x)) * 0.05, dot(p, mh) * 0.018));
      col += uMoon * path * breakup * smoothstep(0.5, 1.0, uMix) * (1.0 - foam);
    }

    // Alpha: the soft edge of the scene, and no water well inside the land
    // (where the land fades, there must be no blue under it).
    float inland = uHasShore > 0.5 ? (1.0 - smoothstep(-3.5, -1.0, signedD)) : 0.0;
    float coast = uHasShore > 0.5 ? mix(s.a, 1.0, smoothstep(10.0, 120.0, dist)) : 1.0;
    float alpha = edgeFade(p) * coast * (1.0 - inland);
    if (alpha < 0.002) discard;
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`;

export type Water = Layer & {
  mesh: THREE.Mesh;
  setMix(m: number): void;
  flash(color: THREE.Color, strength: number, x: number, z: number): void;
};

export type WaterOptions = {
  shore?: ShoreMap;
  // Edge and glint uniforms are shared with the town materials when given.
  shared?: SharedUniforms;
  reducedMotion?: boolean;
};

const srgb = (hex: string) => new THREE.Color(hex); // THREE.Color converts sRGB hex to linear

export function createWater(manifest: Manifest, options: WaterOptions = {}): Water {
  const shared = options.shared ?? createSharedUniforms();
  let reduced = options.reducedMotion ?? false;
  const shore = options.shore;
  const focus = manifest.focus;
  // Cover the whole fade ellipse (plus margin); behind the centre the land hides it.
  const side = shared.uEdgeRadius.value.y < 1e5 ? shared.uEdgeRadius.value.y + 120 : 900;
  const front = shared.uEdgeShape.value.x > 0 ? side / shared.uEdgeShape.value.x + 120 : 900;
  const minX = focus[0] - side, maxX = focus[0] + side;
  const minZ = manifest.bounds.min[2] - 40, maxZ = focus[2] + front;
  const geometry = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate((minX + maxX) / 2, manifest.seaLevel, (minZ + maxZ) / 2);

  const flashPos = Array.from({ length: FLASHES }, () => new THREE.Vector4(0, 0, 60, 0));
  const flashColor = Array.from({ length: FLASHES }, () => new THREE.Color(0, 0, 0));
  const uniforms = {
    uShore: { value: shore?.texture ?? null },
    uMouthBed: { value: shore?.mouthBed ?? null },
    uMouthRegion: { value: MOUTH_BED },
    uSiltDay: { value: srgb('#746052') },
    uSiltNight: { value: srgb('#1b2239') },
    uShoreRegion: { value: shore?.region ?? new THREE.Vector4(0, 0, 1, 1) },
    uHasShore: { value: shore ? 1 : 0 },
    uCloudShadow: { value: Array.from({ length: CLOUD_TRACKS }, () => new THREE.Vector4()) },
    uCloudCount: { value: 0 },
    uTime: { value: 0 },
    uMix: { value: 0 },
    // Day, style C "Creta": clay-turquoise at the beach (STYLE.md: shallow #7FD6C8, mid #3AA7B5, deep #2C6E9E),
    // calmer and a little lighter offshore than the old Tyrrhenian blue; foam is warm cream, and the
    // grazing sky is the peach horizon of the golden hour (the page background is #f7e6d2).
    uShallowDay: { value: srgb('#7fd6c8') },
    uMidDay: { value: srgb('#3eacb6') },
    uDeepDay: { value: srgb('#418cae') },
    uFoamDay: { value: srgb('#fff4e4') },
    uSkyDay: { value: srgb('#f4dcc6') },
    // Night: dark cold blue, lighter and greener than the navy page, a faint band at the shore.
    uShallowNight: { value: srgb('#173a4d') },
    uMidNight: { value: srgb('#0f293f') },
    uDeepNight: { value: srgb('#0a1c31') },
    uFoamNight: { value: srgb('#56778f') },
    uSkyNight: { value: srgb('#122343') },
    uWarm: { value: new THREE.Color(1.0, 0.46, 0.12).multiplyScalar(0.75) },
    uBurstWorld: shared.uFlashPos,
    uBurstColour: shared.uFlashColor,
    uBurstStrength: shared.uFlashStrength,
    uSeaLevel: { value: manifest.seaLevel },
    uFlashPos: { value: flashPos },
    uFlashColor: { value: flashColor },
    uEdgeCenter: shared.uEdgeCenter,
    uEdgeRadius: shared.uEdgeRadius,
    uEdgeShape: shared.uEdgeShape,
    uEdgeBounds: shared.uEdgeBounds,
    uGlintDir: shared.uGlintDir,
    uGlintPos: shared.uGlintPos,
    uGlintStrength: shared.uGlintStrength,
    uGlintAxis: shared.uGlintAxis,
    uGlintVel: shared.uGlintVel,
    uGlintDay: shared.uGlintDay,
    uSunDir: shared.uSunDir,
    // Moon above the bay to the right of the town (azimuth/elevation picked by eye, Task 8).
    uMoonDir: { value: new THREE.Vector3(0.387, 0.292, -0.874).normalize() },
    uMoon: { value: new THREE.Color(0.55, 0.62, 0.78).multiplyScalar(0.16) },
    // Festival night reflections (festival.ts sets the shared values; night-only code path).
    uArch: shared.uArch,
    uArchCol: shared.uArchCol,
    uArchCount: shared.uArchCount,
    uFloodOn: shared.uFloodOn,
    uApseCol: shared.uApseCol,
    uApsePos: { value: new THREE.Vector2(manifest.festival?.apse.centre[0] ?? 0, manifest.festival?.apse.centre[2] ?? 0) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: waterVertex, fragmentShader: waterFragment,
    // Straight alpha into the transparent canvas gives premultiplied colour (no halos).
    transparent: true, depthWrite: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'water';
  // Drawn after the opaque town and before the fading terrain (renderOrder 2).
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;

  let flashing = false;
  let nextFlash = 0;
  return {
    mesh,
    setMix(m) { uniforms.uMix.value = m; },
    setReducedMotion(value) {
      reduced = value;
      if (reduced) {
        for (const f of flashPos) f.w = 0;
        flashing = false;
      }
    },
    flash(color, strength, x, z) {
      const i = nextFlash++ % FLASHES;
      flashPos[i].set(x, z, 70, strength);
      flashColor[i].copy(color);
      flashing = true;
    },
    update(dt, time) {
      // Reduced motion: the water stands still (one frame), flashes still fade.
      if (!reduced) uniforms.uTime.value = time;
      flashing = false;
      for (const f of flashPos) {
        if (f.w > 0) {
          f.w *= Math.exp(-dt / 0.45);
          if (f.w < 0.002) f.w = 0; else flashing = true;
        }
      }
    },
    // Slow broad water: 30 fps is plenty; a fading flash wants full rate.
    active() { return flashing ? true : reduced ? false : 'low'; },
    dispose() {
      geometry.dispose();
      material.dispose();
      shore?.dispose();
    },
  };
}

// Layer factory used by scene.ts: bakes the shore map, adds the plane, follows the theme mix.
export function createWaterLayer(ctx: SceneContext): Water {
  const reduced = ctx.motion.reduced;
  let shore: ShoreMap | undefined;
  try {
    shore = bakeShore(ctx.renderer, ctx.town, ctx.manifest, ctx.small ? 768 : 1024);
  } catch (error) {
    console.warn('shore map bake failed; plain water', error);
  }
  const water = createWater(ctx.manifest, { shore, shared: ctx.materials.shared, reducedMotion: reduced });
  ctx.scene.add(water.mesh);
  ctx.shore = shore;
  ctx.water = water;
  if (shore) {
    const u = ctx.materials.shared;
    u.uGround.value = shore.ground;
    u.uGroundRegion.value.copy(shore.region);
    u.uGroundOn.value = 1;
  }
  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  if (debug) debug.water = water; // check scripts (and Task 9) can call water.flash()
  const material = water.mesh.material as THREE.ShaderMaterial;
  const uniforms = material.uniforms;
  const disposeShoreSurface = shore ? createShoreSurface(ctx.town, ctx.materials.near, {
    time: uniforms.uTime,
    chart: uniforms.uShore,
    bounds: uniforms.uShoreRegion,
    seaLevel: ctx.manifest.seaLevel,
  }) : undefined;
  let cloudTracksLoaded = false;
  const update = water.update;
  water.update = (dt, time) => {
    water.setMix(ctx.materials.shared.uMix.value);
    update(dt, time);
    // Read the visible cloud mesh's shared per-track data once, including the phone's lift and count.
    if (cloudTracksLoaded) return;
    const clouds = ctx.scene.getObjectByName('clouds') as THREE.Mesh | undefined;
    const tracks = clouds?.geometry.getAttribute('aCloud');
    if (!tracks) return;
    const shadows: THREE.Vector4[] = uniforms.uCloudShadow.value;
    let count = 0;
    for (let i = 0; i < tracks.count && count < shadows.length; i++) {
      if (i > 0 && tracks.getX(i) === tracks.getX(i - 1)) continue;
      shadows[count++].set(tracks.getX(i), tracks.getY(i), tracks.getZ(i), tracks.getW(i));
    }
    uniforms.uCloudCount.value = count;
    cloudTracksLoaded = true;
  };
  const dispose = water.dispose;
  water.dispose = () => {
    disposeShoreSurface?.();
    ctx.scene.remove(water.mesh);
    dispose();
  };
  return water;
}
