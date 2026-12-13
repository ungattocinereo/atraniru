import * as THREE from 'three';
import { GLINT_WIDTH } from './glint';
import { glowFragment, glowVertex } from './glow-shaders';
import { CLAY_DETAIL_GLSL, createClayGrain } from './detail';

type Uniform<T> = THREE.IUniform<T>;

// Uniforms shared by every material of the town, so a layer changes them once.
export type SharedUniforms = {
  uMix: Uniform<number>;
  // 0 .. 1: the lamps come on one by one after the dusk (theme.ts duskStages, glow-shaders.ts LIGHT_GLSL).
  uLit: Uniform<number>;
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
  // Festival night (festival.ts drives them). Flood atlas (coloured facade floods, arch glows,
  // apse uplights; near atlas UVs): decoded with uFloodScale, on once loaded (uFloodOn).
  // Whole-town colour scene: flood -> mix(flood, max(flood) x uSceneTint, uSceneW).
  // Arches (cycling): the two ends of each opening on the front face in plan (x0, z0, x1, z1),
  // west end first; current colour per arch (max channel 1); uArchCount used, uArchTop = height
  // of the vaults.
  uFloodScale: Uniform<number>;
  uFloodOn: Uniform<number>;
  uSceneTint: Uniform<THREE.Vector3>;
  uSceneW: Uniform<number>;
  uArch: Uniform<THREE.Vector4[]>;
  uArchCol: Uniform<THREE.Vector3[]>;
  uArchCount: Uniform<number>;
  uArchTop: Uniform<number>;
  // Apse uplight colour as the scene shows it (sea reflection), LED tree (foot centre xyz,
  // cone height) and its foot radius (the browser draws the tree's dots from these).
  uApseCol: Uniform<THREE.Vector3>;
  uTree: Uniform<THREE.Vector4>;
  uTreeR: Uniform<number>;
};

export const MAX_ARCHES = 16;

export function createSharedUniforms(lightScale = 1, nightScale = 1): SharedUniforms {
  return {
    uMix: { value: 0 },
    uLit: { value: 0 },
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
    uFloodScale: { value: 1 },
    uFloodOn: { value: 0 },
    uSceneTint: { value: new THREE.Vector3(1, 1, 1) },
    uSceneW: { value: 0 },
    uArch: { value: Array.from({ length: MAX_ARCHES }, () => new THREE.Vector4(0, 0, 0, 1)) },
    uArchCol: { value: Array.from({ length: MAX_ARCHES }, () => new THREE.Vector3(1, 1, 1)) },
    uArchCount: { value: 0 },
    uArchTop: { value: 13 },
    uApseCol: { value: new THREE.Vector3(1, 0.05, 0.09) },
    uTree: { value: new THREE.Vector4(0, -1e4, 0, 1) },
    uTreeR: { value: 1 },
  };
}

// Festival flood term (near atlas only): the baked coloured floods, recoloured by the live
// colour scene; inside the arcade every arch takes its own current colour (festival.ts).
export const FLOOD_GLSL = /* glsl */ `
  uniform sampler2D uFlood;
  uniform float uFloodScale, uFloodOn, uSceneW, uArchCount, uArchTop;
  uniform vec3 uSceneTint;
  uniform vec4 uArch[${MAX_ARCHES}];
  uniform vec3 uArchCol[${MAX_ARCHES}];
  vec3 floodLight(vec2 uv, vec3 world, vec3 ambient) {
    vec3 f = texture2D(uFlood, uv).rgb;
    f = f * f * uFloodScale;
    float m = max(f.r, max(f.g, f.b));
    vec3 town = mix(f, m * uSceneTint, uSceneW);
    vec3 n = normalize(cross(dFdx(world), dFdy(world)));
    if (world.y > uArchTop) {
      // Point-UV trim may borrow a texel from the adjacent wall. Vertices of the
      // glaze and roofs still render from their neutral, shaded night map.
      float roof = 1.0 - smoothstep(0.64, 0.82, abs(n.y));
      // Keep the wash continuous to the cornice while restoring shadow and plane changes.
      float bounce = smoothstep(0.017, 0.17, dot(ambient, vec3(0.2126, 0.7152, 0.0722)));
      float front = smoothstep(0.12, 0.9, abs(dot(n, vec3(0.20, 0.0, 0.98))));
      float relief = 0.44 + 0.29 * bounce + 0.27 * front;
      // The church's upright, warm apse keeps its existing measured wash.
      float apse = smoothstep(53.0, 59.0, world.x) * (1.0 - smoothstep(83.0, 88.0, world.x))
        * smoothstep(26.0, 28.5, world.y) * (1.0 - smoothstep(39.0, 42.0, world.y))
        * smoothstep(-23.0, -18.0, world.z) * (1.0 - smoothstep(4.0, 7.0, world.z));
      return town * roof * mix(relief, 1.0, apse) * uFloodOn;
    }
    if (m < 0.005 || m - min(f.r, min(f.g, f.b)) > m * 0.22) {
      if (world.x > 49.5 && world.x < 58.0 && world.z > 1.0 && world.z < 13.0) return f * uFloodOn;
      return town * uFloodOn;
    }
    for (int i = 0; i < ${MAX_ARCHES}; i++) {
      if (float(i) >= uArchCount) break;
      vec2 a = uArch[i].xy, e = uArch[i].zw - a;
      float width = length(e);
      vec2 dir = e / max(width, 0.01);
      vec2 d = world.xz - a;
      float t = dot(d, dir);
      float depth = dot(d, vec2(dir.y, -dir.x));
      if (t < -0.32 || t > width + 0.32 || depth < 0.17 || depth > 12.0) continue;
      return m * uArchCol[i] * uFloodOn;
    }
    return vec3(0.0);
  }
`;

// Alpha of the soft scene edge at a world point (x, z). Shared by the terrain and the sea.
export const EDGE_GLSL = /* glsl */ `
  uniform vec2 uEdgeCenter, uEdgeRadius;
  uniform vec4 uEdgeShape, uEdgeBounds;
  float edgeFade(vec2 p) {
    vec2 d = p - uEdgeCenter;
    d.y *= d.y > 0.0 ? uEdgeShape.x : uEdgeShape.y;
    float dist2 = dot(d, d);
    if (dist2 <= uEdgeRadius.x * uEdgeRadius.x) return 1.0;
    float t = clamp((sqrt(dist2) - uEdgeRadius.x) / max(uEdgeRadius.y - uEdgeRadius.x, 1.0), 0.0, 1.0);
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
    // The maximum wobble inset is 16 metres. Interior pixels are fully opaque.
    if (p.x >= uEdgeBounds.x + w + 16.0 && p.x <= uEdgeBounds.y - w - 16.0 &&
        p.y <= uEdgeBounds.z - uEdgeShape.w - 16.0) return 1.0;
    return cutSide(p.x - uEdgeBounds.x, p.y, w) * cutSide(uEdgeBounds.y - p.x, p.y, w)
      * cutSide(uEdgeBounds.z - p.y, p.x, uEdgeShape.w);
  }
`;

// Baked light by day while the glint runs (outside the band): the band lifts back above 1.0.
export const GLINT_EXPOSURE = 1.0; // round 3: the glint is off, the day is back at full exposure (was 0.91)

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
  #ifdef PAPER_TERRAIN
  uniform sampler2D uDay, uNight;
  uniform float uLightScale, uNightScale, uMix;
  varying vec3 vPaperDay, vPaperNight;
  #endif
  #ifdef CLAY_DETAIL
  varying float vClaySurface;
  varying vec3 vClayLocal;
  #endif
  void main() {
    vColor = color.rgb;
    #ifdef CLAY_DETAIL
      #ifdef USE_COLOR_ALPHA
        vClaySurface = color.a;
      #else
        vClaySurface = 1.0;
      #endif
      vClayLocal = position;
    #endif
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    #ifdef LIGHTMAP
    vLightUv = uv;
    #endif
    #ifdef PAPER_TERRAIN
    // Only broad light and the point swatches for planted trees survive the bake.
    vec3 day = texture2D(uDay, uv).rgb;
    vPaperDay = day * day * uLightScale;
    vPaperNight = vec3(0.0);
    if (uMix > 0.0) {
      vec3 night = texture2D(uNight, uv).rgb;
      vPaperNight = night * night * uNightScale;
    }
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
  #ifdef FLOOD
  ${FLOOD_GLSL}
  #endif
  varying vec3 vColor;
  varying vec3 vViewPos;
  #ifdef CLAY_DETAIL
  ${CLAY_DETAIL_GLSL}
  #endif

  #ifdef PAPER_TERRAIN
  varying vec3 vPaperDay, vPaperNight;
  vec3 paperDaylight(vec3 normal) {
    // Actual terrace walls and limestone facets expose the cut edge of the paper.
    // Quantised orientation gives neighbouring faces the same ink on broad slopes.
    float up = abs(normal.y);
    float stone = 1.0 - smoothstep(0.56, 0.84, up);
    float fold = dot(normal, vec3(-0.62, 0.69, 0.37));
    float shade = floor(clamp(fold * 0.5 + 0.5, 0.0, 0.999) * 7.0) / 6.0;
    vec2 p = vWorld.xz;
    float field = dot(p, vec2(0.019, -0.012)) + 0.68 * abs(fract(p.y * 0.009 + p.x * 0.005) - 0.5);
    // Contiguous sage and olive fields, with a narrow antialiased, straight-cut boundary.
    float edge = abs(fract(field) - 0.5) - 0.22;
    float fieldTint = smoothstep(-fwidth(field) - 0.002, fwidth(field) + 0.002, edge);
    vec3 grass = mix(vec3(0.174, 0.249, 0.113), vec3(0.218, 0.283, 0.142), fieldTint);
    // The four-metre terrace cuts in the mesh carry a darker toe and a warm exposed rim.
    // On steeper rock, longer oblique seams bring several facets into the same stone layer.
    float tier = vWorld.y * 0.25;
    float course = tier + 0.06 * abs(fract(p.x * 0.073 + p.y * 0.031) - 0.5);
    float lip = fract(course);
    float aa = min(0.13, fwidth(course)) + 0.008;
    float strata = smoothstep(0.33 - aa, 0.33 + aa, lip) - smoothstep(0.83 - aa, 0.83 + aa, lip);
    vec3 limestone = mix(vec3(0.315, 0.263, 0.211), vec3(0.465, 0.385, 0.292), shade);
    limestone *= 0.95 + 0.10 * strata;
    float moss = vPaperDay.g / max(0.03, vPaperDay.r);
    float verge = smoothstep(1.03, 1.36, moss);
    limestone = mix(limestone, grass, 0.32 * verge);
    float sun = dot(vPaperDay, vec3(0.25, 0.62, 0.13));
    vec3 paper = mix(grass, limestone, stone) * (0.57 + 0.52 * shade + 0.19 * smoothstep(0.04, 0.52, sun));
    // Keep the warm sand at sea level and the authored colours of individual plants.
    float shore = smoothstep(0.6, 2.4, vWorld.y);
    float outerCoast = smoothstep(58.0, 88.0, abs(p.x - 4.0));
    vec3 sand = mix(vec3(0.34, 0.275, 0.21), vec3(0.49, 0.405, 0.29), shade);
    vec3 foot = mix(vPaperDay, sand, outerCoast);
    float cut = smoothstep(0.43, 0.58, shore);
    paper = mix(foot, paper, cut);
    float relief = step(0.99, min(vColor.r, min(vColor.g, vColor.b)));
    return mix(vColor * vPaperDay, paper, relief);
  }
  #endif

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
    float groundLevel = -1e5;
    #ifdef GROUND_CLIP
    if (uGroundOn > 0.5) {
      vec2 guv = vec2((vWorld.x - uGroundRegion.x) / uGroundRegion.z, (uGroundRegion.y - vWorld.z) / uGroundRegion.w);
      groundLevel = texture2D(uGround, guv).r;
      if (vWorld.y < groundLevel - 1.5) discard;
    }
    #endif
    vec3 colour = vColor;
    #ifdef CLAY_DETAIL
    colour = clayDetail(colour, vWorld, groundLevel);
    #endif
    #ifdef LIGHTMAP
    #ifdef PAPER_TERRAIN
    vec3 paperNormal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    vec3 dayLight = paperDaylight(paperNormal);
    // Moonlight picks out the same cut faces. Retain the local bounce from the town
    // and the individual night swatches for trees and shrubs.
    vec3 moon = dayLight * vec3(0.062, 0.077, 0.218) + vec3(0.0008, 0.0013, 0.003);
    float relief = step(0.99, min(vColor.r, min(vColor.g, vColor.b)));
    vec3 nightLight = mix(vColor * vPaperNight, moon, 0.88 * relief);
    colour = mix(dayLight, nightLight, uMix);
    #else
    vec3 day = texture2D(uDay, vLightUv).rgb;
    vec3 night = texture2D(uNight, vLightUv).rgb;
    vec3 dayLight = day * day * uLightScale;
    vec3 nightLight = night * night * uNightScale;
    #ifdef FLOOD
    if (uMix > 0.001) nightLight += floodLight(vLightUv, vWorld, nightLight);
    #endif
    vec3 light = mix(dayLight, nightLight, uMix);
    colour *= light;
    #endif
    if (uGlintDay > 0.001) colour = sunGlint(colour, dayLight);
    float dayWeight = 1.0 - uMix;
    #ifndef EDGE
    // Soft turquoise bounce onto the down-facing vaults and rock ledges along the waterfront.
    vec3 coast = vWorld - vec3(16.0, 0.0, 48.0);
    vec3 n = flatNormal();
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    float bank = (1.0 - smoothstep(44.0, 104.0, length(coast.xz))) *
      (1.0 - smoothstep(3.0, 15.0, vWorld.y));
    float facingWater = smoothstep(-0.06, 0.34, -dot(n, up));
    colour += vec3(0.027, 0.073, 0.074) * bank * facingWater * dayWeight;
    if (dayWeight > 0.001) {
      vec3 d = (vWorld - uDome.xyz) / vec3(uDome.w, uDomeHeight, uDome.w);
      float glaze = (1.0 - smoothstep(0.92, 1.22, length(d))) * smoothstep(0.0, 0.15, d.y);
      if (glaze > 0.0) {
        vec3 nd = normalize((viewMatrix * vec4(d / vec3(uDome.w, uDomeHeight, uDome.w), 0.0)).xyz);
        vec3 sun = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
        vec3 halfDir = normalize(sun + normalize(-vViewPos));
        colour += vec3(0.17, 0.15, 0.11) * pow(max(dot(nd, halfDir), 0.0), 10.0) * glaze * dayWeight;
      }
    }
    #endif
    if (uFlashStrength > 0.001) {
      vec3 q = (vWorld - uFlashPos.xyz) / uFlashPos.w;
      colour += uFlashColor * uFlashStrength * vColor * exp(-dot(q, q));
    }
    #endif
    float alpha = 1.0;
    #ifdef EDGE
    alpha = edgeFade(vWorld.xz) * cutFade(vWorld.xz);
    if (alpha < 0.002) discard;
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
    uniforms.uFlood = { value: null };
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
// Render after the water. A terrain fragment writes colour and depth together so that
// an independently rasterised copy cannot mask part of the same face on another GPU.
export function createLitMaterial(shared: SharedUniforms = createSharedUniforms(), edge = false): THREE.ShaderMaterial {
  const mat = make(true, shared);
  if (edge) {
    mat.defines.PAPER_TERRAIN = '';
    mat.defines.EDGE = '';
    mat.transparent = true;
    mat.depthWrite = true;
  }
  return mat;
}

// Near atlas (town, landmarks, shore, props, boats): never fades, but parts buried more than
// 1.5 m in the terrain are clipped, so a fading hillside never reveals foundations or road ends.
export function createNearMaterial(shared: SharedUniforms, seaLevel = 0): THREE.ShaderMaterial {
  const mat = make(true, shared);
  mat.defines.GROUND_CLIP = '';
  mat.defines.FLOOD = '';
  mat.defines.CLAY_DETAIL = '';
  mat.uniforms.uClayGrain = { value: createClayGrain() };
  mat.uniforms.uClaySeaLevel = { value: seaLevel };
  return mat;
}

// Plain COLOR_0 for nodes without a light map (glass, lamps, gull).
export function createFlatMaterial(shared: SharedUniforms = createSharedUniforms()): THREE.ShaderMaterial {
  return make(false, shared);
}

export type GlowUniforms = { uTime: Uniform<number>; uBlink: Uniform<number>; uHeightRange: Uniform<THREE.Vector2> };

export function createGlowUniforms(seaLevel: number, topY = 140): GlowUniforms {
  return { uTime: { value: 0 }, uBlink: { value: 1 }, uHeightRange: { value: new THREE.Vector2(seaLevel, topY) } };
}

export function createGlowMaterial(
  kind: 'glass' | 'lamps',
  shared: SharedUniforms = createSharedUniforms(),
  glow: GlowUniforms = createGlowUniforms(0),
): THREE.ShaderMaterial {
  const glint: Record<string, THREE.IUniform> = kind === 'glass'
    ? { uGlintDir: shared.uGlintDir, uGlintAxis: shared.uGlintAxis, uGlintPos: shared.uGlintPos,
      uGlintStrength: shared.uGlintStrength, uGlintVel: shared.uGlintVel, uGlintDay: shared.uGlintDay, uSunDir: shared.uSunDir }
    : {};
  const tree: Record<string, THREE.IUniform> = kind === 'lamps' ? { uTree: shared.uTree, uTreeR: shared.uTreeR } : {};
  return new THREE.ShaderMaterial({
    uniforms: { uMix: shared.uMix, uLit: shared.uLit, ...glow, ...glint, ...tree },
    vertexShader: glowVertex,
    fragmentShader: glowFragment(GLINT_GLSL),
    vertexColors: true,
    defines: kind === 'glass' ? { GLASS: '' } : {},
    // festival cards (reindeer, sleigh) and cords are single sheets: seen from both sides
    side: kind === 'lamps' ? THREE.DoubleSide : THREE.FrontSide,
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
};

export function createTownMaterials(lightScale: number, nightScale: number, seaLevel = 0): TownMaterials {
  const shared = createSharedUniforms(lightScale, nightScale);
  const glow = createGlowUniforms(seaLevel);
  return {
    shared, glow,
    near: createNearMaterial(shared, seaLevel), far: createLitMaterial(shared, true), flat: createFlatMaterial(shared),
    glass: createGlowMaterial('glass', shared, glow), lamps: createGlowMaterial('lamps', shared, glow),
  };
}

export function setAtlas(
  mats: TownMaterials,
  slot: 'uDay' | 'uNight',
  atlas: { near: THREE.Texture; far: THREE.Texture; flood?: THREE.Texture },
): void {
  mats.near.uniforms[slot].value = atlas.near;
  mats.far.uniforms[slot].value = atlas.far;
  if (slot === 'uNight' && atlas.flood) {
    mats.near.uniforms.uFlood.value = atlas.flood;
    mats.shared.uFloodOn.value = 1;
  }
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
      if (mesh.material === mats.far) mesh.renderOrder = 3;
      mesh.frustumCulled = true;
    }
    node.children.forEach(c => walk(c, top));
  };
  town.children.forEach(c => walk(c, c.name));
}
