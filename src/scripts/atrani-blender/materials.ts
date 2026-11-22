import * as THREE from 'three';
import { GLINT_WIDTH } from './glint';

type Uniform<T> = THREE.IUniform<T>;

// Uniforms shared by every material of the town, so a layer changes them once.
export type SharedUniforms = {
  uMix: Uniform<number>;
  uLightScale: Uniform<number>;
  uNightScale: Uniform<number>;
  // Sun glint (Task 8, sunglint.ts drives them): the band is a tilted sheet of light whose
  // plane normal is uGlintDir (world, unit). Coordinate along it = dot(p - uGlintAxis.xyz, uGlintDir)
  // / uGlintAxis.w, so -1 and +1 lie just outside the town; uGlintPos is the band centre in -1..1.
  uGlintDir: Uniform<THREE.Vector3>;
  uGlintAxis: Uniform<THREE.Vector4>;
  uGlintPos: Uniform<number>;
  uGlintStrength: Uniform<number>;
  // Direction of travel of the band, -1..1 (smoothed): the leading edge is warmer, catches bloom fast
  // and decay slowly behind it.
  uGlintVel: Uniform<number>;
  // Day factor of the glint, glintStrength(mix) without the off-stage fade: drives the slight
  // under-exposure of the baked light by day that gives the band its headroom (fix round 1).
  uGlintDay: Uniform<number>;
  // World direction toward the "sun" for the wide sheen lobe and the highlights (unit).
  uSunDir: Uniform<THREE.Vector3>;
  // Dome of Santa Maria Maddalena: ellipsoid centre (xyz) and horizontal radius (w); uDomeHeight =
  // vertical semi-axis. Its normal is analytic, so its highlight is smooth (no derivative facets).
  uDome: Uniform<THREE.Vector4>;
  uDomeHeight: Uniform<number>;
  // Fireworks (Task 9): a coloured light at uFlashPos.xyz, radius uFlashPos.w metres, on the lit town.
  uFlashColor: Uniform<THREE.Color>;
  uFlashPos: Uniform<THREE.Vector4>;
  uFlashStrength: Uniform<number>;
  // Soft edge of the scene (Task 7): terrain and sea fade to transparent outside an ellipse
  // in plan around uEdgeCenter (x, z), between uEdgeRadius.x and .y metres.
  uEdgeCenter: Uniform<THREE.Vector2>;
  uEdgeRadius: Uniform<THREE.Vector2>;
  // x: stretch of z in front of the centre (toward the sea, +z), y: stretch behind it,
  // z: height of the centre (manifest.focus y), w: fade width before the front cut (maxZ).
  uEdgeShape: Uniform<THREE.Vector4>;
  // Cut lines of the terrain slab (minX, maxX, maxZ) and the width of the fade before them.
  uEdgeBounds: Uniform<THREE.Vector4>;
  // Terrain height map from water.ts (shore bake): house parts buried deeper than 1.5 m are clipped,
  // so a fading hillside never reveals foundations. Region = minX, maxZ, sizeX, sizeZ.
  uGround: Uniform<THREE.Texture | null>;
  uGroundRegion: Uniform<THREE.Vector4>;
  uGroundOn: Uniform<number>;
};

export function createSharedUniforms(lightScale = 1, nightScale = 1): SharedUniforms {
  return {
    uMix: { value: 0 },
    uLightScale: { value: lightScale },
    uNightScale: { value: nightScale },
    uGlintDir: { value: new THREE.Vector3(0, 0, 1) },
    uGlintAxis: { value: new THREE.Vector4(0, 0, 0, 1) },
    uGlintPos: { value: 0 },
    uGlintStrength: { value: 0 },
    uGlintVel: { value: 1 },
    uGlintDay: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uDome: { value: new THREE.Vector4(0, -1e4, 0, 1) },
    uDomeHeight: { value: 1 },
    uFlashColor: { value: new THREE.Color(0, 0, 0) },
    uFlashPos: { value: new THREE.Vector4(0, 0, 0, 1) },
    uFlashStrength: { value: 0 },
    // Huge radii = no fade until configureEdges() sets the real ones.
    uEdgeCenter: { value: new THREE.Vector2(0, 0) },
    uEdgeRadius: { value: new THREE.Vector2(1e6, 2e6) },
    uEdgeShape: { value: new THREE.Vector4(1, 1, 0, 0) },
    uEdgeBounds: { value: new THREE.Vector4(-1e6, 1e6, 1e6, 1) },
    uGround: { value: null },
    uGroundRegion: { value: new THREE.Vector4(0, 0, 1, 1) },
    uGroundOn: { value: 0 },
  };
}

// Alpha of the soft scene edge at a world point (x, z). Shared by the terrain and the sea.
export const EDGE_GLSL = /* glsl */ `
  uniform vec2 uEdgeCenter, uEdgeRadius;
  uniform vec4 uEdgeShape, uEdgeBounds;
  float edgeFade(vec2 p) {
    vec2 d = p - uEdgeCenter;
    d.y *= d.y > 0.0 ? uEdgeShape.x : uEdgeShape.y;
    float t = clamp((length(d) - uEdgeRadius.x) / max(uEdgeRadius.y - uEdgeRadius.x, 1.0), 0.0, 1.0);
    return 1.0 - t * t * (3.0 - 2.0 * t);
  }
  // Fade before a cut line, with a slow wobble (4-16 m) so the dissolve never reads as a straight
  // knife cut; it always reaches zero before the cut itself.
  float cutSide(float inside, float along, float width) {
    float wob = 0.5 + 0.3 * sin(along * 0.043 + 0.7) + 0.2 * sin(along * 0.117 + 2.1);
    return smoothstep(0.0, width, inside - 4.0 - 12.0 * wob);
  }
  // The front cut (maxZ) has its own width (uEdgeShape.w).
  float cutFade(vec2 p) {
    float w = uEdgeBounds.w;
    return cutSide(p.x - uEdgeBounds.x, p.y, w) * cutSide(uEdgeBounds.y - p.x, p.y, w)
      * cutSide(uEdgeBounds.z - p.y, p.x, uEdgeShape.w);
  }
`;

// Baked light by day while the glint runs (outside the band): the band lifts back above 1.0.
export const GLINT_EXPOSURE = 0.86;

// The sun band (Task 8), shared by the lit town, the windows and the sea.
// glintCoord: signed distance of a world point from the band centre, in band units (-1..1 = town).
// glintBand: soft gaussian band of half-width w with a slightly brighter, narrower core.
// glintTint: warm on the leading edge, more neutral on the trailing one.
export const GLINT_GLSL = /* glsl */ `
  uniform vec3 uGlintDir, uSunDir;
  uniform vec4 uGlintAxis;
  uniform float uGlintPos, uGlintStrength, uGlintVel, uGlintDay;
  const float GLINT_EXPOSURE = ${GLINT_EXPOSURE.toFixed(3)};
  const float GLINT_W = ${GLINT_WIDTH.toFixed(4)};
  float glintCoord(vec3 p) {
    return dot(p - uGlintAxis.xyz, uGlintDir) / uGlintAxis.w - uGlintPos;
  }
  float glintBand(float d, float w) {
    float t = abs(d / w);
    // A sheet of light with a flat top and soft shoulders (so it reads as a shape, not a gradient),
    // and a brighter, narrower core.
    float sheet = 1.0 - smoothstep(0.35, 1.05, t);
    float core = exp(-14.0 * t * t);
    return 0.62 * sheet + 0.38 * core;
  }
  vec3 glintTint(float d, float w) {
    float lead = smoothstep(-0.9, 0.9, d / w * uGlintVel);
    return mix(vec3(1.0, 0.95, 0.88), vec3(1.0, 0.82, 0.58), lead);
  }
`;

// Edge values tuned by eye (Task 7); centre = manifest.focus in plan.
export const EDGE = { radius: [420, 600] as [number, number], front: 1.6, back: 0.0, cutWidth: 70, frontCutWidth: 40 };

// The same cut fade on the CPU (water.ts fades the sea along a fading coast with it).
export function cutFadeAt(x: number, z: number, bounds: { min: [number, number, number]; max: [number, number, number] }): number {
  const smooth = (e0: number, e1: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const side = (inside: number, along: number, width: number) => {
    const wob = 0.5 + 0.3 * Math.sin(along * 0.043 + 0.7) + 0.2 * Math.sin(along * 0.117 + 2.1);
    return smooth(0, width, inside - 4 - 12 * wob);
  };
  return side(x - bounds.min[0], z, EDGE.cutWidth) * side(bounds.max[0] - x, z, EDGE.cutWidth)
    * side(bounds.max[2] - z, x, EDGE.frontCutWidth);
}

export function configureEdges(
  shared: SharedUniforms,
  manifest: { focus: [number, number, number]; bounds: { min: [number, number, number]; max: [number, number, number] } },
): void {
  shared.uEdgeCenter.value.set(manifest.focus[0], manifest.focus[2]);
  shared.uEdgeRadius.value.set(EDGE.radius[0], EDGE.radius[1]);
  shared.uEdgeShape.value.set(EDGE.front, EDGE.back, manifest.focus[1], EDGE.frontCutWidth);
  shared.uEdgeBounds.value.set(manifest.bounds.min[0], manifest.bounds.max[0], manifest.bounds.max[2], EDGE.cutWidth);
}

const vertex = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vViewPos;
  #ifdef LIGHTMAP
  varying vec2 vLightUv;
  #endif
  varying vec3 vWorld;
  void main() {
    vColor = color.rgb;
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    #ifdef LIGHTMAP
    vLightUv = uv;
    #endif
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

// The stored atlas value is sqrt(linear / scale): decode with value * value * scale.
const fragment = /* glsl */ `
  #ifdef EDGE
  ${EDGE_GLSL}
  #endif
  varying vec3 vWorld;
  ${GLINT_GLSL}
  #ifdef GROUND_CLIP
  uniform sampler2D uGround;
  uniform vec4 uGroundRegion;
  uniform float uGroundOn;
  #endif
  uniform float uMix, uLightScale, uNightScale;
  uniform vec4 uDome, uFlashPos;
  uniform float uDomeHeight, uFlashStrength;
  uniform vec3 uFlashColor;
  #ifdef LIGHTMAP
  uniform sampler2D uDay, uNight;
  varying vec2 vLightUv;
  #endif
  varying vec3 vColor;
  varying vec3 vViewPos;

  // The model has no normals: a flat one comes from screen-space derivatives.
  vec3 flatNormal() {
    return normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
  }

  #ifdef LIGHTMAP
  // The sun band over the baked light: light catching the sunlit faces, never a painted stripe.
  // Added light = band x albedo (diffuse, follows the baked sun/shadow) + a faint achromatic sheen
  // from a wide, low-exponent lobe. Derivative normals are faceted: everything normal-dependent
  // is mild and fades on faces seen edge-on (thin railings, cornices, umbrella rims).
  vec3 sunGlint(vec3 base, vec3 dayLight) {
    // Derivatives first, in uniform control flow.
    vec3 n = flatNormal();
    float d = glintCoord(vWorld);
    float band = glintBand(d, GLINT_W) * uGlintStrength;
    vec3 v = normalize(-vViewPos);
    vec3 l = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
    vec3 h = normalize(l + v);
    float stable = smoothstep(0.08, 0.35, abs(dot(n, v)));
    // In the baked shadow the band is three times weaker.
    float sun = mix(0.333, 1.0, smoothstep(0.3, 0.9, dot(dayLight, vec3(0.2126, 0.7152, 0.0722))));
    float facing = mix(0.75, mix(0.4, 1.0, smoothstep(-0.1, 0.75, dot(n, l))), stable);
    float sheen = pow(max(dot(n, h), 0.0), 3.0) * stable;
    // Headroom: by day the baked light sits a little under full exposure, and the band lifts its
    // region back to and above it (about +30 % over full at the core of a sunlit wall, so about +50 %
    // over its surroundings). uGlintDay fades this with the theme, so night is untouched.
    vec3 under = base * mix(1.0, GLINT_EXPOSURE, uGlintDay);
    float k = band * sun * facing;
    vec3 lit = under * (1.0 + 0.62 * k);
    // Colour: honey gold inside the band (shadows inside it warm a little too)...
    float warm = band * mix(0.45, 1.0, sun);
    lit *= mix(vec3(1.0), vec3(1.07, 0.99, 0.8), warm);
    // ...a little real light into the darker tones, and a faint achromatic sheen...
    vec3 albedo = mix(vColor, vec3(dot(vColor, vec3(0.2126, 0.7152, 0.0722))), 0.3);
    float room = 1.0 - smoothstep(0.35, 0.9, max(base.r, max(base.g, base.b)));
    lit += glintTint(d, GLINT_W) * k * (albedo * 0.2 * room + 0.05 * sheen);
    // ...and just behind the trailing edge a very slight cool recovery.
    float behind = d / GLINT_W * sign(uGlintVel);
    float cool = exp(-pow((behind + 1.35) / 0.35, 2.0)) * abs(uGlintVel) * uGlintStrength;
    lit *= 1.0 + cool * vec3(-0.035, 0.0, 0.05);
    // Ceiling of the gain on lit surfaces.
    lit = min(lit, under + 0.5);
    #ifdef EDGE
    // Terrain: same exposure, but only half the band and only around the town.
    lit = mix(under, lit, 0.5 * (1.0 - smoothstep(110.0, 230.0, length(vWorld.xz - uGlintAxis.xz))));
    #endif
    vec3 result = lit;
    // Majolica dome: the landmark, and the brightest catch in the frame while the band crosses it.
    // Smooth analytic normal (no derivative facets): a broad warm bloom over its lit side plus a
    // glazed highlight that slides as the town turns. A specular spark: allowed past the ceiling.
    vec3 dq = (vWorld - uDome.xyz) / vec3(uDome.w, uDomeHeight, uDome.w);
    float dome = (1.0 - smoothstep(1.0, 1.2, length(dq))) * smoothstep(uDome.y - 0.5, uDome.y + 1.0, vWorld.y);
    if (dome > 0.0) {
      vec3 nd = normalize((viewMatrix * vec4(dq / vec3(uDome.w, uDomeHeight, uDome.w), 0.0)).xyz);
      float bloom = pow(max(dot(nd, l), 0.0), 1.5);
      float spec = pow(max(dot(nd, h), 0.0), 14.0);
      float wide = glintBand(d, GLINT_W * 1.5) * uGlintStrength;
      result += dome * (bloom * 0.45 * wide + spec * (0.15 * uGlintDay + 1.1 * wide)) * vec3(1.0, 0.9, 0.7);
    }
    return result;
  }
  #endif

  void main() {
    #ifdef GROUND_CLIP
    if (uGroundOn > 0.5) {
      vec2 guv = vec2((vWorld.x - uGroundRegion.x) / uGroundRegion.z, (uGroundRegion.y - vWorld.z) / uGroundRegion.w);
      if (vWorld.y < texture2D(uGround, guv).r - 1.5) discard;
    }
    #endif
    vec3 colour = vColor;
    #ifdef LIGHTMAP
    vec3 day = texture2D(uDay, vLightUv).rgb;
    vec3 night = texture2D(uNight, vLightUv).rgb;
    vec3 dayLight = day * day * uLightScale;
    vec3 light = mix(dayLight, night * night * uNightScale, uMix);
    colour *= light;
    if (uGlintDay > 0.001) colour = sunGlint(colour, dayLight);
    if (uFlashStrength > 0.001) {
      vec3 q = (vWorld - uFlashPos.xyz) / uFlashPos.w;
      colour += uFlashColor * uFlashStrength * vColor * exp(-dot(q, q));
    }
    #endif
    float alpha = 1.0;
    #ifdef EDGE
    alpha = edgeFade(vWorld.xz) * cutFade(vWorld.xz);
    #ifdef DEPTH_ONLY
    // Prepass: the mostly opaque terrain writes depth (Task 10: was only alpha 1, which let clouds
    // and gulls behind a slightly faded hillside show through it as pale ghosts).
    if (alpha < 0.5) discard;
    #else
    if (alpha < 0.002) discard;
    #endif
    #endif
    gl_FragColor = vec4(colour, alpha);
    #include <colorspace_fragment>
  }
`;

function make(lightMap: boolean, shared: SharedUniforms): THREE.ShaderMaterial {
  const uniforms: Record<string, Uniform<unknown>> = { ...shared };
  if (lightMap) {
    uniforms.uDay = { value: null };
    uniforms.uNight = { value: null };
  }
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    vertexColors: true,
    defines: lightMap ? { LIGHTMAP: '' } : {},
  });
}

// Light-mapped, unlit material: colour = COLOR_0 x light atlas (day/night mix).
// edge = true: the soft scene edge fades it (only the terrain uses this).
// Draw order of the terrain (transparent pass, after the opaque town):
//   1 sea (water.ts, writes depth), 2 terrain depth prepass (only the fully opaque part),
//   3 terrain colour (no depth write, LessEqual): mostly opaque terrain hides what is behind it, while the
//   fading parts blend over whatever is there without the triangle-order holes of a depth-writing blend.
// Straight (non-premultiplied) alpha into the cleared transparent canvas leaves premultiplied colour,
// which is what the page compositor expects: no halos.
export function createLitMaterial(shared: SharedUniforms = createSharedUniforms(), edge = false): THREE.ShaderMaterial {
  const mat = make(true, shared);
  if (edge) {
    mat.defines.EDGE = '';
    mat.transparent = true;
    mat.depthWrite = false;
    mat.depthFunc = THREE.LessEqualDepth;
  }
  return mat;
}

// Near atlas (town, landmarks, shore, props, boats): never fades, but parts buried more than
// 1.5 m in the terrain are clipped, so a fading hillside never reveals foundations or road ends.
export function createNearMaterial(shared: SharedUniforms): THREE.ShaderMaterial {
  const mat = make(true, shared);
  mat.defines.GROUND_CLIP = '';
  return mat;
}

// Depth-only prepass for the fading terrain (see above).
export function createEdgeDepthMaterial(shared: SharedUniforms): THREE.ShaderMaterial {
  const mat = make(true, shared);
  mat.defines.EDGE = '';
  mat.defines.DEPTH_ONLY = '';
  mat.transparent = true;
  mat.colorWrite = false;
  mat.depthWrite = true;
  return mat;
}

// Plain COLOR_0 for nodes without a light map (glass, lamps, gull).
export function createFlatMaterial(shared: SharedUniforms = createSharedUniforms()): THREE.ShaderMaterial {
  return make(false, shared);
}

// Windows and lamps: emissive at night, switched on in a wave from the waterfront upward.
// lampGlow() of theme.ts, in GLSL: threshold = 0.15 + 0.6 * height01 + 0.1 * phase, ramp 0.12.
const glowVertex = /* glsl */ `
  attribute float _phase;
  uniform vec2 uHeightRange;
  varying vec3 vColor;
  varying float vPhase;
  varying float vHeight;
  #ifdef GLASS
  varying vec3 vWorld;
  varying vec3 vViewPos;
  #endif
  void main() {
    vColor = color.rgb;
    vPhase = _phase;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vHeight = clamp((world.y - uHeightRange.x) / max(uHeightRange.y - uHeightRange.x, 1.0), 0.0, 1.0);
    vec4 mv = viewMatrix * world;
    #ifdef GLASS
    vWorld = world.xyz;
    vViewPos = mv.xyz;
    #endif
    gl_Position = projectionMatrix * mv;
  }
`;

const glowFragment = /* glsl */ `
  uniform float uMix, uTime, uBlink;
  varying vec3 vColor;
  varying float vPhase;
  varying float vHeight;
  #ifdef GLASS
  ${GLINT_GLSL}
  varying vec3 vWorld;
  varying vec3 vViewPos;

  // Window catch: as the band passes, windows whose face turns toward the sun flash warm white.
  // Each window gets its own small offset (from _phase), so the catches ripple across a facade;
  // the flash rises quickly ahead of the band centre and decays slowly behind it (>= 0.4 s each).
  vec3 windowCatch() {
    vec3 n = normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
    vec3 v = normalize(-vViewPos);
    vec3 l = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
    vec3 h = normalize(l + v);
    float stable = smoothstep(0.12, 0.4, abs(dot(n, v)));
    float toward = smoothstep(0.05, 0.45, dot(n, l)) * (0.6 + 0.4 * smoothstep(0.3, 0.9, dot(n, h)));
    float d = glintCoord(vWorld) + (vPhase - 0.5) * 0.16;
    float behind = step(0.0, -d * uGlintVel);
    float w = GLINT_W * mix(0.5, 0.95, behind);
    float t = d / w;
    float flash = exp(-2.5 * t * t);
    float amp = 0.45 + 0.55 * fract(vPhase * 7.31);
    return vec3(1.0, 0.78, 0.5) * 2.2 * amp * flash * toward * stable * uGlintStrength;
  }
  #endif

  float glow(float mixV, float phase, float h) {
    float threshold = 0.15 + 0.6 * h + 0.1 * phase;
    return clamp((mixV - threshold) / 0.12, 0.0, 1.0);
  }

  void main() {
    float on = glow(uMix, vPhase, vHeight);
    vec3 colour;
    #ifdef GLASS
    // Day: dark glass. Night: dark blue-grey, and about every second window is lit.
    float lit = step(vPhase, 0.45) * on;
    vec3 off = vec3(0.012, 0.018, 0.034);
    vec3 dayGlass = vColor;
    vec3 nightGlass = mix(off, vec3(1.0, 0.72, 0.38) * 1.35, lit);
    colour = mix(dayGlass, nightGlass, smoothstep(0.0, 0.3, uMix));
    if (uGlintStrength > 0.001) colour += windowCatch();
    #else
    // Every lamp is lit at night; about one in five (phase > 0.8) blinks at 0.5-1.5 Hz.
    float blinker = step(0.8, vPhase) * uBlink;
    float rate = 0.5 + fract(vPhase * 97.0);
    float wave = 0.5 + 0.5 * sin(6.2831853 * rate * uTime + vPhase * 61.0);
    float level = mix(1.0, 0.18 + 0.82 * smoothstep(0.15, 0.65, wave), blinker);
    colour = mix(vColor, vec3(1.0, 0.82, 0.55) * 1.5 * level, on);
    #endif
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;

export type GlowUniforms = { uTime: Uniform<number>; uBlink: Uniform<number>; uHeightRange: Uniform<THREE.Vector2> };

export function createGlowUniforms(seaLevel: number, topY = 140): GlowUniforms {
  return { uTime: { value: 0 }, uBlink: { value: 1 }, uHeightRange: { value: new THREE.Vector2(seaLevel, topY) } };
}

export function createGlowMaterial(
  kind: 'glass' | 'lamps',
  shared: SharedUniforms = createSharedUniforms(),
  glow: GlowUniforms = createGlowUniforms(0),
): THREE.ShaderMaterial {
  const glint = kind === 'glass'
    ? { uGlintDir: shared.uGlintDir, uGlintAxis: shared.uGlintAxis, uGlintPos: shared.uGlintPos,
      uGlintStrength: shared.uGlintStrength, uGlintVel: shared.uGlintVel, uGlintDay: shared.uGlintDay, uSunDir: shared.uSunDir }
    : {};
  return new THREE.ShaderMaterial({
    uniforms: { uMix: shared.uMix, ...glow, ...glint },
    vertexShader: glowVertex,
    fragmentShader: glowFragment,
    vertexColors: true,
    defines: kind === 'glass' ? { GLASS: '' } : {},
  });
}

export type TownMaterials = {
  shared: SharedUniforms;
  glow: GlowUniforms;
  near: THREE.ShaderMaterial;
  far: THREE.ShaderMaterial;
  flat: THREE.ShaderMaterial;
  glass: THREE.ShaderMaterial;
  lamps: THREE.ShaderMaterial;
  terrainDepth: THREE.ShaderMaterial;
};

export function createTownMaterials(lightScale: number, nightScale: number, seaLevel = 0): TownMaterials {
  const shared = createSharedUniforms(lightScale, nightScale);
  const glow = createGlowUniforms(seaLevel);
  return {
    shared, glow,
    near: createNearMaterial(shared), far: createLitMaterial(shared, true), flat: createFlatMaterial(shared),
    glass: createGlowMaterial('glass', shared, glow), lamps: createGlowMaterial('lamps', shared, glow),
    terrainDepth: createEdgeDepthMaterial(shared),
  };
}

export function setAtlas(
  mats: TownMaterials,
  slot: 'uDay' | 'uNight',
  atlas: { near: THREE.Texture; far: THREE.Texture },
): void {
  mats.near.uniforms[slot].value = atlas.near;
  mats.far.uniforms[slot].value = atlas.far;
  mats.terrainDepth.uniforms[slot].value = atlas.far;
}

// terrain -> far atlas; everything else with a light-map UV -> near; the rest flat.
export function applyTownMaterials(town: THREE.Object3D, mats: TownMaterials): void {
  const walk = (node: THREE.Object3D, top: string) => {
    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      const hasUv = !!mesh.geometry.getAttribute('uv');
      const glowing = top === 'glass' || top === 'lamps';
      mesh.material = glowing && mesh.geometry.getAttribute('_phase') ? mats[top as 'glass' | 'lamps']
        : top === 'terrain' && hasUv ? mats.far : hasUv ? mats.near : mats.flat;
      mesh.frustumCulled = true;
    }
    node.children.forEach(c => walk(c, top));
  };
  town.children.forEach(c => walk(c, c.name));
  // The fading terrain: depth prepass (renderOrder 2), then colour (3), both after the sea (1).
  const terrain: THREE.Mesh[] = [];
  town.getObjectByName('terrain')?.traverse(o => { if ((o as THREE.Mesh).isMesh && o.userData.edgePrepass !== true) terrain.push(o as THREE.Mesh); });
  for (const mesh of terrain) {
    mesh.renderOrder = 3;
    if (mesh.material !== mats.far) continue;
    const pre = new THREE.Mesh(mesh.geometry, mats.terrainDepth);
    pre.name = `${mesh.name}-depth`;
    pre.userData.edgePrepass = true;
    pre.renderOrder = 2;
    mesh.add(pre);
  }
}
