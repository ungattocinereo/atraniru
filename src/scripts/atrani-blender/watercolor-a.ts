import * as THREE from 'three';
import { createChristmasLights } from './christmas';
import { LIGHT_GLSL } from './glow-shaders';
import type { Manifest } from './load';
import { loadWatercolor, type WatercolorAtlas } from './load';
import type { SceneContext } from './scene';
import { MAX_ARCHES, type TownMaterials } from './materials';
import { FAR_RANGE, SIGNED_MIN, SIGNED_RANGE } from './shore-map';
import type { Watercolor } from './watercolor';
import { JP_GLASS, JP_HEAD, JP_LINES, JP_MOUNTAIN, JP_NEAR, JP_SEA } from './watercolor-jp';

// `?wc=a`: the whole town in the approved watercolour v8-30 (docs/concepts/watercolor-hero/blender/draft-v8.md).
//
// Two halves. What belongs to an object is baked by scripts/atrani-blender/watercolor_web.py and painted here by changed
// near / far / glass materials: pigments, paintings, windows, shadow glazes. What belongs to the sheet is done in the
// passes below: brush strokes, lost edges, dried rims, a few brown contours, paper, the wash that runs out at the sides.
// Colour on the sheet is density (D = -log of the display colour), as in scripts/atrani-blender/watercolor_v7.py.
// So that nothing swims while the camera turns, the tremble of the hand, the pressure of the contours and the uneven
// pigment are looked up by world position. The mountain, the sky and their grain are painted on an upright sheet that stands
// behind the town (backdropAt), so they pass behind the houses like a real hill. Only the border of the wash belongs to the screen.
//
// The scene target holds v * v (v = display colour) and in alpha what was painted: 1 town, 0.6 hills and beach, 0.3 sea,
// 0 bare paper (0.5 where the mountain is only hinted).
//
// Night is painted, not switched off: every material keeps its daytime pigment, gets a glaze of indigo over it, and where
// the festival night of the site has light the glaze was never laid, so the paper shines through in the colour of the lamp.
// The sky and the mountain are one wet wash of the sheet, and the lamps bleed into it (GLOW).
// Fireworks and smoke are a wet layer of their own (tWet, fireworks.ts): the sheet turns their thickness into pigment.

const TOWN = '1.0', LAND = '0.6', SEA = '0.3';
// Cars, boats, umbrellas, gulls (paintToy): town for every mask, and told apart from the walls by the pen (EDGES).
const TOY = '0.985';
// The scene target is cleared to clean paper by day and to a plain night wash, as density, by night: a contour mixes with
// what lies behind it, so it must not be white. The sheet takes this wash off again and lays its own.
const NIGHT_GROUND = [2.0, 1.6, 0.9];
// three.js multiplies the clear colour by its alpha, so nothing but black could be cleared with alpha 0. This much is still
// far below every mask value.
const CLEAR_ALPHA = 1 / 64;
const GROUND_GLSL = `vec3(${NIGHT_GROUND.map(v => v.toFixed(2)).join(', ')})`;
// The glaze of the night over a wall, as density: ultramarine with a little violet.
const NIGHT_GLAZE = 'vec3(1.78, 1.42, 0.74)';
// Sun of the drafts (watercolor_v4.py SUN) in scene coordinates.
const sunDirection = (azimuth: number, elevation: number) => {
  const a = THREE.MathUtils.degToRad(azimuth), e = THREE.MathUtils.degToRad(elevation);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
};

// ---------------------------------------------------------------------------------------------
// Noise: one tiled texture, four channels, mean 0.5, one standard deviation = 1 / 8.
// R one octave, 64 cells; G, B three octaves from 16 cells; A one octave, 256 cells.

const NOISE_SIZE = 512;
function createNoise(): THREE.DataTexture {
  const n = NOISE_SIZE, data = new Uint8Array(n * n * 4);
  let state = 918273;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 0) / 0xffffffff;
  };
  const octave = (cells: number) => {
    const grid = Float32Array.from({ length: cells * cells }, random), out = new Float32Array(n * n), step = n / cells;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = x / step, fy = y / step, ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = fx - ix, ty = fy - iy, u = tx * tx * (3 - 2 * tx), v = ty * ty * (3 - 2 * ty);
      const a = iy * cells, b = ((iy + 1) % cells) * cells, jx = (ix + 1) % cells;
      out[y * n + x] = (grid[a + ix] * (1 - u) + grid[a + jx] * u) * (1 - v) + (grid[b + ix] * (1 - u) + grid[b + jx] * u) * v;
    }
    return out;
  };
  const channel = (c: number, cells: number, octaves: number) => {
    const sum = new Float32Array(n * n);
    for (let o = 0, amp = 1; o < octaves; o++, amp *= 0.5) octave(cells * 2 ** o).forEach((v, i) => { sum[i] += v * amp; });
    const mean = sum.reduce((a, v) => a + v, 0) / sum.length;
    const deviation = Math.sqrt(sum.reduce((a, v) => a + (v - mean) ** 2, 0) / sum.length);
    sum.forEach((v, i) => { data[i * 4 + c] = Math.max(0, Math.min(255, Math.round(255 * (0.5 + (v - mean) / deviation / 8)))); });
  };
  channel(0, 64, 1); channel(1, 16, 3); channel(2, 16, 3); channel(3, 256, 1);
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// p in any unit, cell = size of the largest features in that unit. Results have deviation 1.
const NOISE_GLSL = /* glsl */ `
  uniform sampler2D uNoise;
  float nOne(vec2 p, float cell) { return (texture2D(uNoise, p / (cell * 64.0)).r - 0.5) * 8.0; }
  float nFbm(vec2 p, float cell) { return (texture2D(uNoise, p / (cell * 16.0)).g - 0.5) * 8.0; }
  float nFbm2(vec2 p, float cell) { return (texture2D(uNoise, p / (cell * 16.0)).b - 0.5) * 8.0; }
  float nFine(vec2 p, float cell) { return (texture2D(uNoise, p / (cell * 256.0)).a - 0.5) * 8.0; }
`;

// ---------------------------------------------------------------------------------------------
// Materials

type Shader = Pick<THREE.ShaderMaterial, 'fragmentShader' | 'vertexShader' | 'uniforms' | 'needsUpdate'>;

// Keeps the authored shader as baseMain(), which says where the night has light, and puts the paint in front of it.
// `paint` sets `vec3 colour`; `mask` says what the fragment is for the sheet passes. `wcPaint` is the share of real paint:
// 0 where the hill is only hinted and the night belongs to the sheet.
// `gate` says how much of the lamp light is on at this fragment (the lamps come on one by one, LIGHT_GLSL).
function overpaint(material: Shader, o: { head: string; paint: string; mask: string; uniforms: Record<string, THREE.IUniform>; night?: string; gate?: string; flash?: [string, string, string] }) {
  const [flash, place, strength] = o.flash ?? ['uFlashColor', 'uFlashPos', 'uFlashStrength'];
  // surf.ts adds the wet sand at these two lines, so they must exist once, in the new main().
  const base = material.fragmentShader
    .replace('  void main() {', '  void baseMain () {')
    .replace('    gl_FragColor = vec4(colour, alpha);', '    gl_FragColor = vec4( colour, alpha );')
    // The old night ended in a soft edge; the sheet is larger than that.
    .replace('if (alpha < 0.002) discard;', 'if (alpha < 0.002) { gl_FragColor = vec4(0.0); return; }')
    // baseMain() is only asked where the lamps are, so it always answers for the full night. With the mix of the hour
    // the daylight of the bake would be read as lamp light, and the whole town would flare up while the sky darkens.
    .split('\n').map(line => (/^\s*uniform\b/.test(line) ? line : line.replace(/\buMix\b/g, 'wcMix'))).join('\n');
  material.fragmentShader = /* glsl */ `
  float wcMix = 1.0;
  ${base}
  ${base.includes('float lightAt(') ? '' : LIGHT_GLSL}
  ${/uniform float[^;]*\buLit\b/.test(base) ? '' : 'uniform float uLit;'}
  ${o.head}
  void main() {
    vec3 colour = vec3(1.0);
    float alpha = ${o.mask}, wcPaint = 1.0;
    ${o.paint}
    if (uMix < 0.999 && ${strength} > 0.001) {
      vec3 fq = (vWorld - ${place}.xyz) / ${place}.w;
      colour += ${flash} * ${strength} * (1.0 - uMix) * colour * exp(-dot(fq, fq));
    }
    if (uMix > 0.001) {
      vec3 day = -0.5 * log(clamp(colour, 0.001, 1.0));
      baseMain ();
      vec3 lamp = gl_FragColor.rgb * gl_FragColor.a;
      float wcGate = ${o.gate ?? WALL_GATE};
      ${o.night ?? NIGHT_PAINT}
      colour = exp(-2.0 * mix(day, mix(day * 0.8 + ${GROUND_GLSL}, night, wcPaint), smoothstep(0.0, 0.85, uMix)));
    }
    gl_FragColor = vec4(colour, alpha);
  }
`;
  Object.assign(material.uniforms, o.uniforms);
  material.needsUpdate = true;
}

// The pool of light on a wall comes up with the lamps of its place, softly and a little unevenly.
const WALL_GATE = 'smoothstep(0.0, 0.18, uLit - lightAt(vWorld) - 0.39 * (0.5 + 0.5 * sin(vWorld.x * 0.23 + 1.3 * sin(vWorld.z * 0.19))))';
const NIGHT_PAINT = /* glsl */ `
      vec3 shine = pow(max(lamp, vec3(0.0)), vec3(0.4545));
      float top = max(shine.r, max(shine.g, shine.b));
      float lit = smoothstep(0.20, 0.72, top) * wcGate;
      // Festival floods: full pigment, the paper shines through where the lamp is nearest.
      vec3 hue = mix(vec3(1.0), pow(shine / max(top, 0.01), vec3(1.55)), 0.94 - 0.30 * smoothstep(0.72, 1.0, top));
      vec3 night = day * mix(0.62, 0.34, lit) + ${NIGHT_GLAZE} * (1.0 - lit) - log(max(hue, 0.05)) * lit;`;

// The projectors on the church: blue light over the long wall, with gold stars in it.
const CHURCH_HEAD = /* glsl */ `
  float wcStar(vec2 p, float radius) {
    float a = atan(p.x, p.y), sector = 1.2566371;
    a = abs(mod(a + sector * 0.5, sector) - sector * 0.5);
    vec2 q = length(p) * vec2(sin(a), cos(a));
    // from the tip of a ray to the notch between two rays
    vec2 tip = vec2(0.0, radius), notch = 0.42 * radius * vec2(0.5878, 0.8090), e = notch - tip, d = q - tip;
    return (e.x * d.y - e.y * d.x) / length(e);
  }`;
const CHURCH_NIGHT = `${NIGHT_PAINT}
      float nave = step(51.5, vWorld.x) * step(vWorld.x, 85.0) * step(vWorld.z, -17.4) * step(-47.0, vWorld.z) * smoothstep(22.0, 25.0, vWorld.y) * step(vWorld.y, 45.2);
      if (nave > 0.0) {
        vec3 wn = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        float wall = nave * (1.0 - smoothstep(0.45, 0.7, abs(wn.y)));
        vec2 at = vec2(abs(wn.x) > abs(wn.z) ? vWorld.z : vWorld.x, vWorld.y) / 4.4, cell = floor(at);
        float dice = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        vec2 off = fract(at) - 0.5 - (vec2(fract(dice * 17.0), fract(dice * 41.0)) - 0.5) * 0.34;
        float turn = (dice - 0.5) * 0.9, star = wcStar(mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * off, 0.25 + 0.13 * dice);
        vec3 light = mix(vec3(0.13, 0.34, 0.96), vec3(0.24, 0.62, 1.0), smoothstep(24.0, 42.0, vWorld.y));
        light = mix(vec3(1.0, 0.83, 0.34), light, smoothstep(-0.012, 0.03, star));
        night = mix(night, day * 0.45 - log(light), 0.92 * wall * wcGate);
      }`;

const PIGMENT_GLSL = /* glsl */ `
  uniform vec3 uWcSun;
  vec3 wcDisplay(vec3 linear) { return pow(max(linear, vec3(0.0)), vec3(0.4545)); }
  // The two transparent glazes of the bake: violet with a little warm, denser where the shadow is cast.
  vec3 wcGlaze(float form, float thrown, float corner) {
    const vec3 ink = vec3(1.085, 1.020, 0.895);
    return exp(-(ink * (form * (1.0 - 0.7 * thrown) * 0.186 + thrown * 0.302) + vec3(0.83, 1.06, 1.11) * corner * 0.22));
  }
  float wcForm(vec3 world) {
    vec3 n = normalize(cross(dFdx(world), dFdy(world)));
    if (dot(n, cameraPosition - world) < 0.0) n = -n;
    return 1.0 - smoothstep(0.04, 0.42, dot(n, uWcSun));
  }
`;

const NEAR_PAINT = /* glsl */ `
      #ifdef GROUND_CLIP
      if (uGroundOn > 0.5) {
        vec2 guv = vec2((vWorld.x - uGroundRegion.x) / uGroundRegion.z, (uGroundRegion.y - vWorld.z) / uGroundRegion.w);
        if (vWorld.y < texture2D(uGround, guv).r - 1.5) discard;
      }
      #endif
      vec2 span = fwidth(vLightUv);
      vec3 v = texture2D(uWcNear, vLightUv).rgb;
      float wcSide = wcForm(vWorld);
      // Small parts share one UV point of a neighbouring face: their own colour, the neighbour's shadow.
      if (span.x + span.y < 2e-6) {
        vec3 shade = texture2D(uWcShade, vLightUv).rgb;
        vec3 b = wcDisplay(vColor);
        float top = max(b.r, max(b.g, b.b));
        float chroma = (max(top - min(b.r, min(b.g, b.b)), 0.0)) / max(top, 0.01);
        // pale stone and plaster turn to paper, cloth and paint keep their colour
        float bright = 1.0 - (1.0 - top) * mix(0.42, 0.75, smoothstep(0.3, 0.6, chroma));
        v = bright * (1.0 - (1.0 - b / max(top, 0.01)) * mix(0.75, 0.98, smoothstep(0.25, 0.6, chroma)));
        v *= wcGlaze(max(wcSide, shade.g), shade.g, shade.b * 0.5);
      }
      // The mule track on the mountain behind the tower belongs to the mountain.
      // Without the mountain it would hang in the air, like the last steps west of the town.
      if (uHill > 0.5) {
        if ((vWorld.x > 91.0 && vWorld.z < -115.5) || (vWorld.x > 12.0 && vWorld.z < -150.0) || (vWorld.x > -60.0 && vWorld.z < -185.0) || (vWorld.x < -164.0 && vWorld.y > 66.0 && vWorld.z > -80.0) || (vWorld.x > 118.0 && vWorld.z < -60.0)) discard;
        // The road leaves the picture as a brush that runs dry.
        v = mix(v, vec3(1.0), smoothstep(86.0, 90.0, vWorld.x) * smoothstep(90.0, 112.0, -vWorld.z) * 0.92);
      }
      if (vWorld.x > 97.0 && vWorld.z < -123.0 && vWorld.y > 24.0) {
        v = mix(v, vec3(0.70, 0.77, 0.76), 0.7); alpha = LAND_MASK; }${JP_NEAR}
      colour = v * v;`.replace('LAND_MASK', LAND);

// `&mt=paper|wash|line|soft`: the mountain is only hinted. What lies at the feet of the houses and the beach stay painted,
// the rest of the relief turns to bare paper and carries the hint: loose greens, one wash, or a few lines.
// `soft` is `paper` with a borderless tone behind the town (see SHEET); `&fade=1|2|3` says how strong and how wide.
export const MOUNTAINS = ['full', 'paper', 'wash', 'line', 'soft'] as const;
export type Mountain = typeof MOUNTAINS[number];
const TOWN_MAP = { x: -400, z: -500, size: 800, cells: 256, reach: 100 };       // metres; distance to the nearest house

const HINT_HEAD = /* glsl */ `
  ${NOISE_GLSL}
  uniform sampler2D uTownMap;
  uniform float uHill;
  // x: to the nearest house, y: how far inside the outline of the town (gaps between houses count as inside).
  vec2 fromTown(vec2 p) { return texture2D(uTownMap, (p - vec2(${TOWN_MAP.x.toFixed(1)}, ${TOWN_MAP.z.toFixed(1)})) / ${TOWN_MAP.size.toFixed(1)}).rg * ${TOWN_MAP.reach.toFixed(1)}; }
  // Where the view ray meets an upright sheet behind the town, metres: the hinted mountain is drawn there, so it
  // moves calmly with the camera and does not repeat the steps of the relief.
  vec2 backdrop() {
    vec3 ray = vWorld - cameraPosition;
    return (cameraPosition + ray * ((-150.0 - cameraPosition.z) / min(ray.z, -0.001))).xy;
  }
  // Two long calm slopes: behind the tower down to the sea, and a lower one farther west.
  float ridge(float x) {
    float east = 56.0 * exp(-pow((x - 112.0) / (x < 112.0 ? 70.0 : 46.0), 2.0)) + 6.0 * exp(-pow((x - 143.0) / 13.0, 2.0)) - 0.35 * max(x - 170.0, 0.0) - 1.5 * max(20.0 - x, 0.0);
    float west = 46.0 + 2.5 * sin(x * 0.09) - 1.5 * 9.0 * log(1.0 + exp(min((-x - 100.0) / 9.0, 40.0))) - 1.2 * max(x + 60.0, 0.0);
    return max(east, west) + 0.8 * sin(x * 0.117);
  }
  // A stroke of the brush tip, width in pixels, along level = 0, thinner and broken where the hand lifts.
  float stroke(float level, float width, float press) {
    float px = abs(level) / max(fwidth(level), 1e-4);
    return (1.0 - smoothstep(width * press - 0.6, width * press + 0.6, px)) * smoothstep(0.12, 0.4, press);
  }
`;

const HINT_PAINT = /* glsl */ `
      if (uHill > 0.5) {
        vec2 place = vec2(vWorld.x + vWorld.z * 0.35, vWorld.y * 1.1 + vWorld.z * 0.62);
        if (vWorld.x > 122.0 && vWorld.y < 30.0) discard;
        vec2 map = fromTown(vWorld.xz);
        float away = map.x;
        bool tree = min(vColor.r, min(vColor.g, vColor.b)) < 0.99;
        float feet = smoothstep(11.4, 12.6, map.y + nFbm(place, 7.0) * 0.5);
        float sand = (1.0 - smoothstep(4.0, 6.0, vWorld.y)) * (1.0 - smoothstep(44.0, 47.0, away + nFbm(place, 30.0) * 4.0))
          * (1.0 - smoothstep(84.0, 100.0, vWorld.x));
        // The hamlet up the road is not painted, nor is the ground it stands on: it would hang behind the page title.
        float off = max(smoothstep(78.0, 90.0, vWorld.x) * smoothstep(100.0, 114.0, -vWorld.z), smoothstep(4.0, 14.0, vWorld.x) * smoothstep(138.0, 150.0, -vWorld.z)); off = max(off, smoothstep(-68.0, -58.0, vWorld.x) * smoothstep(173.0, 185.0, -vWorld.z));
        float keep = max(feet, sand) * (1.0 - off);
        if (tree && away > 16.0) discard;
        // The ground between the houses loses the blue of the mountain: pale stone with a little green.
        float shade = 1.0 - dot(v, vec3(0.333));
        v = mix(v, 1.0 - shade * vec3(0.42, 0.44, 0.64), smoothstep(5.0, 9.0, vWorld.y) * 0.88);
        // and the beach is sand up to its edge.
        v = mix(v, vec3(0.915, 0.868, 0.815), (1.0 - smoothstep(6.0, 9.0, vWorld.y)) * smoothstep(-0.02, 0.02, v.g - v.r));
        vec3 hint = vec3(1.0);
        if (uJp > 0.5) {${JP_MOUNTAIN}
        } else if (uHill < 1.5 || uHill > 3.5) {
          // Loose greens: touches of the brush that get rarer away from the houses.
          float far = away / 26.0;
          float touch = nOne(place / vec2(1.8, 1.0), 1.5) * 0.8 + nFbm(place, 8.0) * 0.5;
          float dab = smoothstep(0.0, 0.25, touch + 0.75 - 2.9 * far) * step(far, 1.0) * (1.0 - off);
          vec3 green = mix(vec3(0.60, 0.73, 0.50), vec3(0.76, 0.84, 0.62), smoothstep(-0.8, 0.8, nOne(place, 2.6)));
          green = mix(green, vec3(0.50, 0.66, 0.53), smoothstep(0.7, 1.1, nFbm2(place, 9.0)));
          hint = mix(vec3(1.0), green, dab * (0.95 - 0.5 * far) * smoothstep(7.0, 11.0, vWorld.y));
        } else {
          vec2 b = backdrop();
          float top = ridge(b.x), under = top - b.y;
          if (uHill < 2.5) {
            // One wash, thinner towards the ridge, with the line where it dried.
            float inside = smoothstep(0.0, max(fwidth(under), 0.05) * 1.5, under);
            float rim = exp(-pow(under / 0.55, 2.0)) * 0.05;
            float body = mix(0.42, 0.86, smoothstep(0.0, 55.0, under));
            vec3 pigment = mix(vec3(0.250, 0.160, 0.105), vec3(0.225, 0.145, 0.150), smoothstep(5.0, 60.0, under));
            hint = exp(-pigment * (body + rim) * inside);
          } else {
            // The ridge and a few terraces with the tip of the brush.
            float press = clamp(0.62 + 0.30 * nOne(vec2(b.x, 3.0), 26.0), 0.0, 1.0);
            float line = stroke(under, 1.5, press) * 0.62;
            for (int i = 1; i < 5; i++) {
              float k = float(i);
              float level = under - 12.0 * k - 1.6 * sin(b.x * 0.028 + k * 1.9);
              float lift = smoothstep(0.1, 0.75, nOne(vec2(b.x, 40.0 * k), 24.0));
              line = max(line, stroke(level, 1.1, lift * 0.8) * 0.42);
            }
            hint = exp(-vec3(0.75, 1.02, 1.28) * line);
          }
        }
        v = mix(hint, v, keep);
        wcPaint = keep;
        // The one wash has its own outline and is not cut by the border of the sheet.
        // Likewise the soft tone, which must not tint the ground between the houses.
        if ((uHill > 1.5 && uHill < 2.5) || uHill > 3.5) alpha = keep > 0.02 ? alpha : 0.5;
      }
      colour = v * v;`;

const FAR_PAINT = /* glsl */ `
      vec3 v = texture2D(uWcFar, vWcUv).rgb;
      // Planted trees carry their colour in COLOR_0, the relief is white there.
      if (min(vColor.r, min(vColor.g, vColor.b)) < 0.99) {
        vec3 b = wcDisplay(vColor);
        v = mix(vec3(0.70, 0.77, 0.73), b, 0.22) * wcGlaze(wcForm(vWorld) * 0.6, 0.0, 0.0);
      }
      if (uJp > 0.5) v = jpWash(v);
      ${HINT_PAINT}`;

const GLASS_PAINT = /* glsl */ `
      // A dab of the brush: cool grey-blue, every window a little different.
      if (vWorld.x > 91.0 && vWorld.z < -115.5) discard;   // their house is not painted, see NEAR_PAINT
      vec3 v = mix(vec3(0.42, 0.51, 0.59), vec3(0.64, 0.71, 0.74), smoothstep(0.1, 0.9, fract(vPhase * 7.31)));
      if (vWorld.y < 14.0) v *= 0.62;              // under the arches of the road${JP_GLASS}
      colour = v * v;`;

// ---------------------------------------------------------------------------------------------
// Sea: pale at the shore, horizontal strokes that drift and dissolve, dry-brush gaps of paper.

const SEA_PAINT = /* glsl */ `
      vec2 p = vWorld.xz;
      vec4 s = uHasShore > 0.5 ? shoreAt(p) : vec4(1.0);
      float signedD = s.r * ${SIGNED_RANGE.toFixed(1)} + (${SIGNED_MIN.toFixed(1)});
      // Outside the chart (the sheet is larger than the old sea) there is only open water.
      vec2 cuv = abs(vec2((p.x - uShoreRegion.x) / uShoreRegion.z, (uShoreRegion.y - p.y) / uShoreRegion.w) - 0.5);
      float open = smoothstep(0.46, 0.495, max(cuv.x, cuv.y));
      if (open > 0.5) signedD = 24.0;
      // East of the headland the coast is not painted (see HINT_PAINT), so its line must not cut the bay either.
      signedD = mix(signedD, max(signedD, 14.0), smoothstep(114.0, 122.0, p.x));
      bool under = uHasShore > 0.5 && signedD < -3.0;
      if (under && p.x < 100.0 && p.y > -60.0) discard;
      float dist = mix(signedD < 22.0 ? max(signedD, 0.0) : max(s.g * ${FAR_RANGE.toFixed(1)}, 22.0), 160.0, open);
      float d0 = dist + nFbm(p, 40.0) * 6.0;
      vec3 v = mix(vec3(0.851, 0.910, 0.941), vec3(0.651, 0.784, 0.878), smoothstep(1.0, 30.0, d0));
      v = mix(v, vec3(0.580, 0.730, 0.850), smoothstep(40.0, 130.0, d0));${JP_SEA}
      vec4 w = wcWaves(p, uTime);
      vec3 D = -log(v);
      D *= clamp(1.0 + 0.20 * w.x + 0.17 * w.y + 0.14 * nFbm2(p + uTime * 0.35, 70.0), 0.2, 1.9);
      // Dry brush: the stroke jumps over the valleys of the paper.
      float dry = smoothstep(1.0, 1.6, w.z * 1.0 + 0.35 * w.y) * 0.62;
      // The water breathes at the beach: a thin edge of pigment moves up and down, paper is left behind it.
      float reach = 1.6 + 1.1 * sin(uTime * 0.75 + nOne(p, 22.0) * 0.9) + nOne(p, 9.0) * 0.35;
      float wash = smoothstep(reach - 1.2, reach + 2.2, signedD);
      float brim = exp(-pow((signedD - reach - 0.4) / 0.75, 2.0));
      D *= (1.0 - dry) * (0.40 + 0.60 * wash) * (1.0 + 0.30 * brim);
      // Beyond the shoulder of the mountain the water is not seen any more: the wash runs out.
      float run = nFbm(p, 90.0) * 10.0;
      float gone = max(smoothstep(165.0, 235.0, -p.y + run) * (1.0 - smoothstep(60.0, 110.0, p.x)), smoothstep(560.0, 700.0, -p.x + run));
      // Seen past the tower the far edge lies level across the sheet and melts into the wash of the mountain.
      vec2 ahead = normalize(vec2(74.0, -20.0) - cameraPosition.xz);
      gone = max(gone, smoothstep(-18.0, 46.0, dot(p - vec2(74.0, -20.0), ahead) + run * 0.5));
      if (under) gone = 1.0;
      D *= 1.0 - gone;
      alpha = mix(alpha, 0.5, smoothstep(0.15, 0.95, gone));
      wcPaint = 1.0 - gone;
      colour = exp(-2.0 * D);`;

// The night sea: the same strokes in indigo. Lamps and the moon are touches of paper that the brush went round.
const SEA_NIGHT = /* glsl */ `
      vec3 shine = pow(max(lamp - vec3(0.013, 0.044, 0.082), vec3(0.0)), vec3(0.4545));
      float top = max(shine.r, max(shine.g, shine.b));
      float broken = smoothstep(-0.9, 0.9, w.y + 0.6 * w.z);
      float lit = smoothstep(0.10, 0.62, top) * mix(0.15, 1.0, broken) * 0.62 * wcGate;
      vec3 hue = mix(vec3(1.0), shine / max(top, 0.01), 0.7);
      vec3 toEye = normalize(cameraPosition - vWorld);
      vec3 back = reflect(-toEye, vec3(0.0, 1.0, 0.0));
      vec2 rh = normalize(back.xz), mh = normalize(uMoonDir.xz);
      float across = (rh.x * mh.y - rh.y * mh.x) / 0.075 + 0.35 * w.x;
      float up = (asin(clamp(back.y, -1.0, 1.0)) - asin(clamp(uMoonDir.y, -1.0, 1.0))) / 0.26;
      float path = exp(-across * across - up * up);
      float moon = smoothstep(0.35, 1.05, path * 1.15 + 0.30 * w.y + 0.25 * w.z) * smoothstep(0.03, 0.2, path);
      vec3 night = D * 0.95 + vec3(1.72, 1.22, 0.62) * (1.0 - 0.45 * dry) * clamp(1.0 + 0.10 * w.x + 0.07 * w.y, 0.6, 1.4);
      night = mix(night, vec3(0.30, 0.20, 0.05), 0.80 * moon);
      night = mix(night, -log(max(hue, 0.05)) + 0.10, lit);
      // The illumination stands in the bay: every arch, the apse and the houses above draw a long stripe towards the eye,
      // and the strokes of the swell cut it into touches.
      vec3 fest = vec3(0.0);
      for (int i = 0; i < ${MAX_ARCHES}; i++) {
        if (float(i) >= uArchCount) break;
        vec2 c = 0.5 * (uArch[i].xy + uArch[i].zw), to = normalize(cameraPosition.xz - c), rel = p - c;
        float off = dot(rel, vec2(-to.y, to.x)) + w.x * 1.6, far = dot(rel, to);
        fest += uArchCol[i] * exp(-off * off / 16.0) * step(0.0, far) * exp(-far / 150.0);
      }
      vec2 toA = normalize(cameraPosition.xz - uApsePos), relA = p - uApsePos;
      float offA = dot(relA, vec2(-toA.y, toA.x)) + w.x * 2.5;
      fest += (uApseCol + vec3(0.25, 0.12, 0.0)) * exp(-offA * offA / 120.0) * exp(-max(dot(relA, toA), 0.0) / 120.0) * 0.62;
      vec2 relT = p - vec2(88.0, -38.0);
      float offT = dot(relT, vec2(-toA.y, toA.x)) + w.x * 2.0;
      fest += vec3(1.0, 0.66, 0.26) * exp(-offT * offT / 30.0) * exp(-max(dot(relT, toA), 0.0) / 260.0);
      vec2 relH = p - vec2(-5.0, -40.0);
      float offH = dot(relH, vec2(-toA.y, toA.x));
      fest += vec3(0.62, 0.26, 0.95) * exp(-offH * offH / 3600.0) * exp(-max(dot(relH, toA), 0.0) / 210.0) * 0.55;
      float bright = max(fest.r, max(fest.g, fest.b));
      float cut = smoothstep(-0.55, 1.15, w.y + 0.8 * w.z);
      night = mix(night, -log(clamp(fest / max(bright, 0.01), 0.06, 1.0)) * 0.85 + 0.04, uFloodOn * wcGate * clamp((1.0 - exp(-1.5 * bright)) * mix(0.12, 1.0, cut), 0.0, 0.88));`;

const SEA_HEAD = /* glsl */ `
  ${NOISE_GLSL}
  uniform float uJp;
  uniform vec2 uWcTurn;                       // camera azimuth in steps of 15 degrees: whole step, share of the next one
  // x: broad swell, y: streaks, z: short touches. Strokes lie across the view, like a hand working along the sheet,
  // but stay where they are on the water: two sets, 15 degrees apart, hand over while the camera turns.
  vec3 wcStrokes(vec2 p, float turn, float t) {
    float a = turn * 0.2617994;
    vec2 q = vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)) + turn * 37.0;
    float bend = nOne(q, 60.0) * 1.3;
    q.y += bend;
    // Two sheets of the same strokes slide past each other: touches appear, grow and dissolve.
    vec2 up = vec2(t * 0.35, t * 0.85), down = vec2(-t * 0.30, t * 0.28);
    float swell = nOne((q + up) / vec2(42.0, 15.0), 1.0) + nOne((q + down + 71.0) / vec2(50.0, 19.0), 1.0);
    float streak = nOne((q + up) / vec2(15.0, 3.0), 1.0) + nOne((q + down + 13.0) / vec2(17.0, 3.6), 1.0);
    float touch = nOne((q + up * 1.2) / vec2(4.6, 0.8), 1.0) + nOne((q + down * 1.4 + 29.0) / vec2(5.4, 0.95), 1.0);
    return vec3(swell, streak, touch) * 0.7071;
  }
  vec4 wcWaves(vec2 p, float t) {
    float k = smoothstep(0.15, 0.85, uWcTurn.y);
    vec3 w = wcStrokes(p, uWcTurn.x, t) * (1.0 - k) + wcStrokes(p, uWcTurn.x + 1.0, t) * k;
    return vec4(w / sqrt(k * k + (1.0 - k) * (1.0 - k)), 0.0);
  }
`;

// ---------------------------------------------------------------------------------------------
// Sheet passes

const SHEET_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const VIEW_GLSL = /* glsl */ `
  uniform sampler2D tScene, tDepth;
  uniform mat4 uInverse;                      // clip space to world
  uniform vec2 uTexel;
  uniform float uK;                           // 1 = the 2560 px wide sheet of the drafts
  varying vec2 vUv;
  ${NOISE_GLSL}
  float depthAt(vec2 uv) { return texture2D(tDepth, uv).x; }
  vec3 worldAt(vec2 uv, float depth) {
    vec4 q = uInverse * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
    return q.xyz / q.w;
  }
  // The hand misses the ruler: a small displacement fixed to the place in the world.
  vec2 tremble(vec3 w) {
    vec2 a = vec2(w.x + w.z * 0.35, w.y * 1.1 + w.z * 0.62), b = a.yx + 31.0;
    return (vec2(nOne(a, 13.0), nOne(b, 13.0)) * 2.0 + vec2(nOne(a, 4.2), nOne(b, 4.2)) * 1.5
      + vec2(nOne(a, 1.3), nOne(b, 1.3)) * 0.28) * 0.60 * uK * uTexel;
  }
  // Blender (x, y, z) = (x, -z, y): bell tower and front row, metres.
  float churchAt(vec3 w) { return 1.0 - smoothstep(18.0, 30.0, distance(w.xz, vec2(85.6, -35.4))); }
  float frontAt(vec3 w) { return 1.0 - smoothstep(14.0, 48.0, -w.z); }
`;

// Kuwahara filter with eight petals, weighted by how calm they are: flat touches with clean edges.
const STROKES = /* glsl */ `
  ${VIEW_GLSL}
  uniform float uNear, uJp;
  const vec2 DIRS[8] = vec2[8](vec2(1.0, 0.0), vec2(0.7071, 0.7071), vec2(0.0, 1.0), vec2(-0.7071, 0.7071),
    vec2(-1.0, 0.0), vec2(-0.7071, -0.7071), vec2(0.0, -1.0), vec2(0.7071, -0.7071));
  void main() {
    float depth = depthAt(vUv);
    vec3 w = worldAt(vUv, depth);
    vec2 uv = vUv + (depth < 1.0 ? tremble(w) : vec2(0.0));
    vec4 c0 = texture2D(tScene, uv);
    float town = smoothstep(0.7, 0.9, c0.a);
    // Sea and mountain are painted broadly already, and paper needs no brush: only the town pays for the filter.
    // The sheet of ink has no brush at all: its washes are flat in the bake, and the filter would eat windows and tiles.
    if (c0.a < 0.65 || uJp > 0.5) {
      gl_FragColor = vec4(sqrt(clamp(c0.rgb, 0.0, 4.0)), c0.a);
      return;
    }
    float near = max(churchAt(w), 0.5 * frontAt(w));
    float sea = 1.0 - smoothstep(0.35, 0.5, c0.a);
    float r = mix(mix(4.2, 3.4, town), 1.9, near * town);
    // Farther away the things are smaller, and so is the brush.
    if (depth < 1.0) r *= clamp(574.0 * (1.0 - depth) / uNear, 0.6, 1.2);
    r = mix(r, 1.6, sea) * uK;
    vec4 m[8]; vec3 s[8];
    for (int k = 0; k < 8; k++) { m[k] = vec4(0.0); s[k] = vec3(0.0); }
    float total[8];
    for (int k = 0; k < 8; k++) total[k] = 0.0;
    vec2 unit = max(r, 1.0) / 3.0 * uTexel;
    for (int j = -3; j <= 3; j++) for (int i = -3; i <= 3; i++) {
      vec2 o = vec2(float(i), float(j));
      float d2 = dot(o, o) / 9.0;
      if (d2 > 1.12) continue;
      vec4 c = texture2D(tScene, uv + o * unit);
      c.rgb = sqrt(clamp(c.rgb, 0.0, 4.0));
      vec3 q = c.rgb * c.rgb;
      float g = exp(-1.6 * d2);
      o /= 3.0;
      for (int k = 0; k < 8; k++) {
        // a petal in direction k that begins a little behind the centre
        vec2 dir = DIRS[k];
        float along = dot(o, dir) + 0.22, across = dot(o, vec2(-dir.y, dir.x));
        float p = max(along - 1.4 * across * across, 0.0);
        float f = p * p * g;
        m[k] += c * f; s[k] += q * f; total[k] += f;
      }
    }
    vec4 sum = vec4(0.0);
    float weight = 0.0;
    for (int k = 0; k < 8; k++) {
      vec4 mean = m[k] / total[k];
      float spread = dot(abs(s[k] / total[k] - mean.rgb * mean.rgb), vec3(1.0));
      float w8 = 1.0 / pow(spread + 4e-4, 3.0);
      sum += mean * w8; weight += w8;
    }
    sum /= weight;
    gl_FragColor = sum;
  }
`;

// Wide blurs: rgb = colour, a = share of town. First a quarter of the size, then an eighth, then a sixteenth.
const SOFTEN = /* glsl */ `
  uniform sampler2D tFrom;
  uniform vec2 uStep;
  uniform float uFirst;
  varying vec2 vUv;
  vec4 at(vec2 o) {
    vec4 c = texture2D(tFrom, vUv + o * uStep);
    if (uFirst > 0.5) c.a = smoothstep(0.7, 0.9, c.a);
    return c;
  }
  void main() {
    gl_FragColor = at(vec2(0.0)) * 0.196 + (at(vec2(1.2, 0.0)) + at(vec2(-1.2, 0.0)) + at(vec2(0.0, 1.2)) + at(vec2(0.0, -1.2))) * 0.118
      + (at(vec2(1.7, 1.7)) + at(vec2(-1.7, 1.7)) + at(vec2(1.7, -1.7)) + at(vec2(-1.7, -1.7))) * 0.083;
  }
`;

// Where the model has an edge: r the fine ones, g the deep ones, b the share of town. SHEET draws the touches from it.
const EDGES = /* glsl */ `
  uniform sampler2D tScene, tDepth;
  uniform vec2 uTexel;
  uniform float uK, uNear, uJp;
  varying vec2 vUv;
  float depthAt(vec2 uv) { return texture2D(tDepth, uv).x; }
  float toy = 0.0;
  float toneAt(vec2 uv) {
    vec4 s = texture2D(tScene, uv);
    toy = max(toy, step(0.975, s.a) * step(s.a, 0.993));
    return sqrt(dot(s.rgb, vec3(0.30, 0.56, 0.14)));
  }
  void main() {
    float c = depthAt(vUv);
    if (c >= 1.0) { gl_FragColor = vec4(0.0); return; }
    // 1 / z is linear on a plane of the picture, so its second difference only answers to edges.
    vec2 o = uTexel * (uJp > 0.5 ? 1.0 : max(1.0, floor(1.5 * uK + 0.5)));
    float h = depthAt(vUv + vec2(o.x, 0.0)) + depthAt(vUv - vec2(o.x, 0.0)) - 2.0 * c;
    float v = depthAt(vUv + vec2(0.0, o.y)) + depthAt(vUv - vec2(0.0, o.y)) - 2.0 * c;
    float z = 1.0 / max(1.0 - c, 1e-6), drawn = 0.0, edge;
    if (uJp < 0.5) edge = max(abs(h), abs(v)) * uNear * z * z;      // in metres
    else {
      // The pen of the ink sheet. Only the side of an edge that is in front (the second difference is positive there):
      // a silhouette is one line, with nothing behind it. The two diagonals are asked as well (their step is longer,
      // so half of it counts): without them a slanted line answers on one pixel and not on the next, and breaks into dots.
      float d1 = depthAt(vUv + o) + depthAt(vUv - o) - 2.0 * c, d2 = depthAt(vUv + vec2(o.x, -o.y)) + depthAt(vUv + vec2(-o.x, o.y)) - 2.0 * c;
      edge = max(max(max(h, v), 0.5 * max(d1, d2)), 0.0) * uNear * z * z;
      // It also follows the borders of the paint: a shutter, a window, the eaves of a roof. The slope is taken over
      // three rows (Sobel), which is a low-pass across the line: tiles that are as small as a pixel no longer sparkle.
      float a = toneAt(vUv + vec2(-o.x, o.y)), b = toneAt(vUv + vec2(0.0, o.y)), e = toneAt(vUv + o);
      float l = toneAt(vUv - vec2(o.x, 0.0)), r = toneAt(vUv + vec2(o.x, 0.0));
      float f = toneAt(vUv - o), g = toneAt(vUv - vec2(0.0, o.y)), k = toneAt(vUv + vec2(o.x, -o.y));
      vec2 slope = vec2((e + 2.0 * r + k) - (a + 2.0 * l + f), (a + 2.0 * b + e) - (f + 2.0 * g + k)) * 0.25;
      // Paint that changes on every pixel has no border to draw: the slope must stand out from the unrest around it.
      float unrest = (abs(a - b) + abs(b - e) + abs(f - g) + abs(g - k) + abs(a - l) + abs(l - f) + abs(e - r) + abs(r - k)) * 0.125;
      // (a clean border has an unrest of a quarter of its slope)
      drawn = smoothstep(0.08, 0.26, length(slope) - 1.2 * max(unrest - 0.25 * length(slope), 0.0));
      // A car, a boat, an umbrella is a few pixels large: the border of its paint next to the line of its shape reads
      // as a double contour, and its own creases as scratches. On it and right beside it only the outline is drawn.
      toneAt(vUv);
      if (toy > 0.5) { drawn = 0.0; edge *= smoothstep(0.9, 1.5, edge); }
    }
    gl_FragColor = vec4(smoothstep(0.35, 0.95, edge), smoothstep(1.4, 3.2, edge), smoothstep(0.8, 0.95, texture2D(tScene, vUv).a), drawn);
  }
`;

// The pen of the ink sheet, second step: EDGES answers per pixel and from one sample of the depth, which leaves single
// dots (a railing post, a crack between two meshes), rows of dots where a thin rail is hit on every third pixel, and
// steps along a slanted line (the "rope" at the side of an arch).
//   - The line is averaged along itself only: five pixels in each of eight directions, the best direction counts.
//     Along the line a gap of a pixel or two closes and a step becomes a slope of grey, which is the coverage of a
//     slanted pen line; across the line nothing is added, so it stays as thin as it was.
//   - A lone dot has no direction in which it goes on: it gets a quarter and stays under the lower bound.
// Nothing is kept from the frame before, so nothing blurs when the camera moves.
const INK_PASS = /* glsl */ `
  uniform sampler2D tNow;
  uniform vec2 uNowTexel;
  varying vec2 vUv;
  vec3 along(vec3 own, vec2 d) {
    d *= uNowTexel;
    return own * 0.25 + (texture2D(tNow, vUv + d).rga + texture2D(tNow, vUv - d).rga) * 0.25
      + (texture2D(tNow, vUv + 2.0 * d).rga + texture2D(tNow, vUv - 2.0 * d).rga) * 0.125;
  }
  void main() {
    vec4 c = texture2D(tNow, vUv);
    // The slanted directions fall between two rows: the lookup is linear, so it reads both.
    vec3 best = max(max(along(c.rga, vec2(1.0, 0.0)), along(c.rga, vec2(0.0, 1.0))), max(along(c.rga, vec2(1.0, 1.0)), along(c.rga, vec2(1.0, -1.0))));
    best = max(best, max(max(along(c.rga, vec2(1.0, 0.5)), along(c.rga, vec2(1.0, -0.5))), max(along(c.rga, vec2(0.5, 1.0)), along(c.rga, vec2(0.5, -1.0)))));
    vec3 line = smoothstep(vec3(0.30), vec3(0.72), best);
    vec2 o = uNowTexel;
    float town = c.b * 0.5 + (texture2D(tNow, vUv + vec2(o.x, 0.0)).b + texture2D(tNow, vUv - vec2(o.x, 0.0)).b + texture2D(tNow, vUv + vec2(0.0, o.y)).b + texture2D(tNow, vUv - vec2(0.0, o.y)).b) * 0.125;
    gl_FragColor = vec4(line.x, line.y, town, line.z);
  }
`;

// Steadies a pass: the result of the last frame is looked up where the same place of the model was then and mixed in, so
// touches and lines no longer blink while the camera turns. What was not there before is held to its neighbours' range.
const STEADY = /* glsl */ `
  uniform sampler2D tNow, tBefore, tDepth;
  uniform mat4 uInverse, uBefore;             // clip space to world, world to the clip space of the last frame
  uniform vec2 uNowTexel;
  uniform float uKeep;
  varying vec2 vUv;
  void main() {
    vec4 now = texture2D(tNow, vUv);
    float depth = texture2D(tDepth, vUv).x;
    vec4 w = uInverse * vec4(vec3(vUv, depth) * 2.0 - 1.0, 1.0), q = uBefore * vec4(w.xyz / w.w, 1.0);
    vec2 uv = q.xy / q.w * 0.5 + 0.5;
    vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
    vec4 a = texture2D(tNow, vUv + vec2(uNowTexel.x, 0.0)), b = texture2D(tNow, vUv - vec2(uNowTexel.x, 0.0));
    vec4 c = texture2D(tNow, vUv + vec2(0.0, uNowTexel.y)), d = texture2D(tNow, vUv - vec2(0.0, uNowTexel.y));
    vec4 before = clamp(texture2D(tBefore, uv), min(now, min(min(a, b), min(c, d))), max(now, max(max(a, b), max(c, d))));
    // only the town: water moves by itself, the hill is soft anyway
    float town = smoothstep(0.7, 0.9, TOWN_AT);
    gl_FragColor = mix(now, before, uKeep * inside.x * inside.y * step(depth, 0.9999999) * town);
  }
`;

// What bleeds at night: lit paint and fresh fireworks, at a quarter of the size, then blurred twice with SOFTEN.
const GLOW = /* glsl */ `
  uniform sampler2D tPaint, tWet, tLight;
  uniform vec2 uStep;
  uniform float uWet, uBleed;
  varying vec2 vUv;
  vec3 at(vec2 o) {
    vec4 c = texture2D(tPaint, vUv + o * uStep);
    float painted = smoothstep(0.2, 0.3, c.a) * (1.0 - smoothstep(0.42, 0.48, c.a) * (1.0 - smoothstep(0.54, 0.6, c.a)));
    vec3 e = max(c.rgb - 0.42, vec3(0.0)) / 0.58;
    e *= e * painted * uBleed;                 // pale paint only bleeds once it is night and the lamps are on: at dusk it is still daylight
    if (uWet > 0.5) e += 0.8 * texture2D(tWet, vUv + o * uStep).rgb;
    e += 1.6 * texture2D(tLight, vUv + o * uStep).rgb;
    return min(e, vec3(2.5));
  }
  void main() {
    gl_FragColor = vec4((at(vec2(-0.25)) + at(vec2(0.25)) + at(vec2(0.25, -0.25)) + at(vec2(-0.25, 0.25))) * 0.25, 1.0);
  }
`;

// The point the camera turns about in the painted view, see PAINTED_VIEW.
const PAINTED_PIVOT: [number, number, number] = [74, 42, -20];
const BRUSH_SCALE = 0.72;                       // the brush pass is the dearest one and its touches are broad anyway
const BACKDROP = 300, BACKDROP_SCALE = 6.6;    // metres behind it, pixels of the draft per metre

const SHEET = /* glsl */ `
  ${VIEW_GLSL}
  uniform sampler2D tPaint, tSoft, tMid, tWide, tPaper, tEdge;
  uniform vec2 uSize;
  uniform sampler2D tWet, tLight, tGlow1, tGlow2, tGlow3;
  uniform float uGlow, uNight, uLit, uNear, uLines, uHold, uHill, uTex, uWet, uClock, uJp;
  uniform vec2 uTower;                        // tower on the sheet, pixels of the draft
  uniform vec4 uLens;                         // half the size of the sheet behind the town, shift of the lens
  uniform vec2 uSlide;
  uniform vec3 uSoft;                         // strength, end of the fade (1 = right edge), tower on the sheet (0 to 1)
  const vec3 INK = vec3(0.557, 0.357, 0.235), SKY = vec3(0.973, 0.886, 0.706);
  // The sheet behind the town, in pixels of the draft: it faces the camera and slides past the town as far as a hill
  // ${BACKDROP} m behind the tower would.
  vec2 backdropAt(vec2 uv) {
    vec2 p = uv * 2.0 - 1.0 + uLens.zw;
    return vec2(p.x, -p.y) * uLens.xy + uSlide;
  }
  // An edge jumps from pixel to pixel when the camera moves. The touch is a little wider than that, so it glides.
  vec4 edgeAt(vec2 uv) {
    // The pen of the ink sheet comes finished from INK_PASS.
    if (uJp > 0.5) return texture2D(tEdge, uv);
    vec2 o = uTexel * 1.1;
    return texture2D(tEdge, uv) * 0.25
      + (texture2D(tEdge, uv + vec2(o.x, 0.0)) + texture2D(tEdge, uv - vec2(o.x, 0.0)) + texture2D(tEdge, uv + vec2(0.0, o.y)) + texture2D(tEdge, uv - vec2(0.0, o.y))) * 0.125
      + (texture2D(tEdge, uv + o) + texture2D(tEdge, uv - o) + texture2D(tEdge, uv + vec2(o.x, -o.y)) + texture2D(tEdge, uv + vec2(-o.x, o.y))) * 0.0625;
  }
  void main() {
    vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uSize / uK;       // pixels of the draft, from the top left
    float depth = depthAt(vUv);
    vec3 w = worldAt(vUv, depth);
    vec4 c = texture2D(tPaint, vUv);
    if (c.a > 0.7) {
      // Dry detail on top of the wash: tiles, mortar, glazing bars. The brush itself works on a smaller sheet.
      vec4 dry = texture2D(tScene, vUv + (depth < 1.0 ? tremble(w) : vec2(0.0)));
      c.rgb = mix(c.rgb, sqrt(clamp(dry.rgb, 0.0, 4.0)), mix(0.30 + 0.22 * uJp, 0.45 + 0.20 * uJp, max(churchAt(w), 0.5 * frontAt(w))) * smoothstep(0.7, 0.9, dry.a) * smoothstep(0.7, 0.9, c.a));
    }
    vec3 v = clamp(c.rgb, 0.03, 1.0);
    float town = smoothstep(0.7, 0.9, c.a), sea = (1.0 - smoothstep(0.38, 0.5, c.a)) * smoothstep(0.08, 0.2, c.a);
    float bare = 1.0 - smoothstep(0.02, 0.14, c.a);
    float church = churchAt(w) * town, front = frontAt(w) * town;
    vec2 place = vec2(w.x + w.z * 0.35, w.y * 1.1 + w.z * 0.62);

    vec3 D = -log(v);
    vec4 softTex = texture2D(tSoft, vUv);
    vec3 soft = -log(clamp(softTex.rgb, 0.03, 1.0));
    float tone = dot(D, vec3(0.3333)), softTone = dot(soft, vec3(0.3333));

    // Borders between close values get lost, in some patches neighbouring washes run together.
    float free = (1.0 - church) * (1.0 - 0.5 * front) * (1.0 - 0.9 * sea) * (1.0 - bare);
    float lost = (1.0 - smoothstep(0.018, 0.055, abs(tone - softTone))) * clamp(0.7 + 0.4 * nFbm(place, 8.0), 0.0, 1.0);
    // Ink and wash: the borders stay where the pen put them, and no wash runs into its neighbour.
    D = mix(D, soft, clamp(free * 0.27 * lost * (1.0 - 0.8 * uJp), 0.0, 0.9));
    vec2 away = vec2(nFbm(place, 3.0), nFbm2(place, 3.0)) * 5.0 * uK * uTexel;
    vec3 run = -log(clamp(texture2D(tPaint, vUv + away).rgb, 0.03, 1.0));
    vec3 halo = vec3(0.0);
    float starlight = 0.0;
    D = mix(D, 0.35 * soft + 0.65 * run, clamp(free * 0.34 * (1.0 - uJp) * smoothstep(0.55, 1.05, nFbm2(place + 9.0, 11.0)), 0.0, 0.9));
    // On the mountain the brush is ten times broader: a path or a single cypress is only a change of tone there.
    vec4 mid = texture2D(tMid, vUv);
    float hill = (1.0 - town) * (1.0 - sea) * (1.0 - bare) * smoothstep(12.0, 30.0, w.y) * (1.0 - smoothstep(0.02, 0.25, mid.a));
    D = mix(D, -log(clamp(mid.rgb, 0.03, 1.0)), 0.88 * hill * step(uHill, 0.5));
    // Pigment at the dried border of a wash.
    float rim = clamp(tone - softTone, 0.0, 0.25) * (1.0 - sea);
    D *= 1.0 + 1.55 * rim * (0.4 + 0.6 * town);

    // Where pigment lies: hills and houses run out at the sides, the sea is cut by the frame.
    vec2 xy = vec2(vUv.x, 1.0 - vUv.y);
    vec2 a = vec2(abs(xy.x - 0.5) / 0.5, abs(xy.y - 0.5) / 0.54);
    float d = pow(pow(a.x, 2.4) + pow(a.y, 2.4), 1.0 / 2.4);
    float built = smoothstep(0.15, 0.75, texture2D(tWide, vUv).a);
    d -= uHold * built * (1.0 - smoothstep(0.86, 1.08, d)) + 0.2 * church;
    float n1 = nFbm(px * vec2(0.67, 1.0), 120.0);
    float amount = 1.0 - smoothstep(0.69, 1.05, d + n1 * 0.10);
    vec2 rimPx = min(px, uSize / uK - px);
    float frame = smoothstep(-8.0, 120.0, min(rimPx.x, rimPx.y) + n1 * 22.0);
    float rag = min(amount, frame) + nFbm2(px, 55.0) * 0.08 + nFine(px, 9.0) * 0.012;
    float tide = exp(-pow((rag - 0.16) / 0.022, 2.0)) * 0.22;
    amount = mix(0.42, 1.0, smoothstep(0.12, 0.62, rag)) * smoothstep(0.12, 0.155, rag) + tide;
    if (uHill > 0.5) {
      // Hinted mountain: one calm soft border, no islands, no tide marks. The wash gets thinner and leaves clean paper.
      float calm = nFbm(px, 420.0) * 0.035 + nFbm2(px, 90.0) * 0.012;
      amount = 1.0 - smoothstep(0.74, 1.06, d + calm);
      amount *= smoothstep(0.0, 300.0, rimPx.x + calm * 900.0) * smoothstep(0.0, 150.0, rimPx.y + calm * 500.0);
    }
    if (uHill > 1.5 && uHill < 2.5) amount = max(amount, smoothstep(0.4, 0.48, c.a) * (1.0 - smoothstep(0.52, 0.58, c.a)));
    // The beach and the quay go on to the lower edge together with the water.
    float low = smoothstep(0.66, 0.84, xy.y + n1 * 0.02) * (1.0 - smoothstep(0.92, 1.10, a.x + n1 * 0.05)) * max(1.0 - smoothstep(9.0, 26.0, w.y), town);
    float area = max(max(amount, sea), low);
    if (uHill > 0.5 && town > 0.5 && mid.a < 0.97) {
      // A shoulder of the hill in front of the houses: it has no edge, its wash rises over them.
      float over = 0.0;
      for (int i = 0; i < 12; i++) {
        float t = float(i) * 2.399963, far = 8.0 + 62.0 * sqrt((float(i) + 0.5) / 12.0);
        vec2 at = vUv + vec2(cos(t), sin(t)) * far * (1.0 + 0.25 * n1) * uK * uTexel;
        float kind = texture2D(tPaint, at).a;
        float z1 = 1.0 - depthAt(at), z0 = 1.0 - depth;
        over += smoothstep(0.42, 0.48, kind) * (1.0 - smoothstep(0.52, 0.58, kind)) * smoothstep(1.02, 1.05, z1 / max(z0, 1e-7));
      }
      area *= 1.0 - smoothstep(0.0, 5.0, over + 0.4 * nFbm2(px, 40.0) * step(0.5, over));
    }

    // Nothing of the paper lies over the town or the water: a grain fixed to the screen would slide across them.
    // The wash behind them has a light tooth of its own, fixed to the sheet it is painted on.
    vec2 back = backdropAt(vUv);
    vec2 sheetUv = back / 1024.0;
    vec3 paper = texture2D(tPaper, sheetUv, 12.0).rgb;
    float grain = 0.45 * clamp(-(texture2D(tPaper, sheetUv).g - texture2D(tPaper, sheetUv, 4.5).g) / 0.05, -2.0, 2.0);
    float fleck = nOne(back, 8.0) * 0.28 + grain * 0.42;
    float dark = smoothstep(0.25, 0.9, tone);
    float dusk = smoothstep(0.0, 0.85, uNight);
    D *= mix(mix(area, 1.0, bare * (1.0 - smoothstep(0.03, 0.10, tone))), 1.0, dusk);        // a dark pixel without a mask is a crack in the model
    float hillTone = 0.0;

    // Where houses, ground and water are, the wash of the sheet is not.
    float solid = max(town, (1.0 - bare) * smoothstep(0.52, 0.58, c.a)) * smoothstep(0.0, 0.7, area);
    // Clouds: the wash was lifted with a wet brush while it was fresh, and drifts along the coast. Under them a little blue.
    vec2 sky = back + vec2(-uClock * 2.2, 0.0);
    float heap = nFbm(sky * vec2(0.42, 1.0) + 2100.0, 130.0) + 0.45 * nFbm2(sky * vec2(0.5, 1.0) - 600.0, 48.0);
    float below = nFbm(sky * vec2(0.42, 1.0) + vec2(2100.0, 2072.0), 130.0) + 0.45 * nFbm2(sky * vec2(0.5, 1.0) - vec2(600.0, 628.0), 48.0);
    float aloft = (1.0 - smoothstep(0.04, 0.42, xy.y + 0.03 * n1)) * (1.0 - 0.8 * exp(-pow((px.x - uTower.x) / 170.0, 2.0))) * (1.0 - solid) * (1.0 - sea) * step(3.5, uHill);
    float cloud1 = smoothstep(0.1, 1.9, heap) * aloft, shade1 = smoothstep(0.35, 1.7, below) * (1.0 - smoothstep(0.1, 1.2, heap)) * aloft;
    if (uHill > 3.5) {
      // The mountain is there without an outline: one sage tone over the whole height, deepest behind the tower, that
      // thins out to the right until only a tint of the paper is left. It belongs to the sheet, so it never ends abruptly.
      float from = min(uSoft.z - 0.04, 0.62), s = clamp((xy.x - from) / (uSoft.y - from), 0.0, 1.0);
      float body = 1.0 - s * s * s * (s * (s * 6.0 - 15.0) + 10.0);
      body *= mix(0.62, 1.0, smoothstep(0.0, from, xy.x));                       // calmer behind the pale houses on the left
      body *= mix(0.80, 1.0, smoothstep(0.0, 0.55, xy.y));
      body = mix(0.15, 1.0, max(body, 0.0));
      body *= 1.0 + 0.05 * nFbm(back, 900.0);                                    // the water was not quite even, over half a sheet
      vec3 sage = mix(vec3(0.278, 0.162, 0.190), vec3(0.265, 0.160, 0.232), smoothstep(0.0, 0.6, xy.y));
      float tooth2 = 0.16 * clamp(grain, -1.0, 1.0);
      if (uTex > 0.0) {
        // Worked wash: every change is soft and only varies the tone, so the outline stays open.
        vec2 m = back;
        float east = px.x - uTower.x;
        m += vec2(nFbm(m, 340.0), nFbm2(m, 340.0)) * 26.0;
        vec2 slope = vec2(dot(m, vec2(0.86, 0.51)), dot(m, vec2(-0.51, 0.86)));  // along and across the fall of the hill to the sea
        float stroke = nFbm(slope / vec2(6.5, 1.0), 62.0) * 0.65 + nFbm2(slope / vec2(9.0, 1.0) + 70.0, 24.0) * 0.35;
        float cloud = nFbm2(m + 300.0, 260.0);
        float pool = smoothstep(0.15, 1.5, nFbm(m * vec2(0.75, 1.0) + 800.0, 170.0));
        // Terraces: a few level bands beside the town, lost with the distance.
        float level = m.y + nFbm(m * vec2(0.35, 1.0), 120.0) * 16.0 + m.x * 0.05;
        float terrace = smoothstep(0.1, 0.9, sin(level / 8.6)) * smoothstep(-0.2, 0.9, nFbm2(m * vec2(0.4, 1.0) + 150.0, 80.0))
          * exp(-pow(max(abs(east - 60.0) - 60.0, 0.0) / 190.0, 2.0)) * smoothstep(0.08, 0.3, xy.y);
        float change = 0.095 * stroke + 0.045 * cloud + 0.15 * pool + 0.17 * terrace;
        // Beside the tower the tone never gets thinner than the plain wash: it is there for the contrast.
        float beside = exp(-dot(vec2(east, px.y - 0.4 * uSize.y / uK) / vec2(230.0, 260.0), vec2(east, px.y - 0.4 * uSize.y / uK) / vec2(230.0, 260.0)));
        change = mix(change, max(change, 0.0) + 0.04, beside);
        body *= clamp(1.0 + uTex * change, 0.6, 1.6);
        // Where the green is warm it leans to olive, where it is cool to the sea, but it stays green or it would read as sky.
        float warm = clamp(nFbm(m + 1500.0, 300.0) * 0.6 + stroke * 0.25 + 0.15, -0.45, 1.1) * uTex;
        sage *= 1.0 + warm * vec3(-0.05, -0.035, 0.11);
        tooth2 = (0.16 + 0.10 * uTex) * clamp(grain, -1.4, 1.4);
      }
      // Houses cover it, and where they dissolve they dissolve into it. The road behind the tower runs dry.
      float cover = max(town, (1.0 - bare) * smoothstep(0.52, 0.58, c.a)) * smoothstep(0.0, 0.7, area) * (1.0 - 0.92 * smoothstep(86.0, 90.0, w.x) * smoothstep(90.0, 112.0, -w.z));
      float ink = dot(D, vec3(0.3333));
      hillTone = body;
      body *= 1.0 - 0.55 * cloud1;
      D += sage * uSoft.x * body * (1.0 - cover) * (1.0 - sea) * exp(-5.0 * ink) * (1.0 + tooth2) * (1.0 - dusk);
      D += vec3(0.075, 0.046, 0.022) * shade1 * (1.0 + tooth2) * (1.0 - dusk);
    }
    if (dusk > 0.0) {
      // The night sky is one wash of ultramarine, deep above, thin over the horizon. The mountain stands in it as a
      // blue-green tone of the same value and fades to the right like by day.
      float low2 = smoothstep(0.05, 0.75, xy.y + 0.25 * smoothstep(0.5, 1.0, xy.x) + 0.03 * n1);
      vec3 air = mix(vec3(2.62, 2.16, 1.22), vec3(1.86, 1.44, 0.72), low2);
      vec3 hill = mix(vec3(2.52, 1.90, 1.28), vec3(2.30, 1.66, 1.16), smoothstep(0.1, 0.7, xy.y));
      vec3 wash = mix(air, hill, clamp(hillTone, 0.0, 1.0) * 0.82) * (0.86 + 0.14 * clamp(hillTone, 0.0, 1.4));
      wash *= 1.0 + 0.07 * nFbm2(back, 300.0) + 0.05 * nFbm(back * vec2(0.6, 1.0), 110.0) + 0.085 * clamp(grain, -1.4, 1.4);
      wash *= 1.0 - 0.22 * cloud1 + 0.05 * shade1;
      vec3 open = wash + max(D - ${GROUND_GLSL}, vec3(0.0)) * 0.6;          // the loose greens stay, darker than the wash
      // A few stars where the sky is bare: the brush left them out, the largest have a tint.
      vec2 cellS = floor(back / 74.0), inS = fract(back / 74.0) - 0.5;
      float s1 = texture2D(uNoise, (cellS + 0.5) * 7.0 / 512.0).a, s2 = texture2D(uNoise, (cellS + 5.5) * 13.0 / 512.0).a;
      vec2 offS = (inS - (vec2(fract(s2 * 53.0), fract(s1 * 37.0)) - 0.5) * 0.8) * 74.0;
      float sizeS = 0.9 + 1.9 * pow(fract(s1 * 91.0), 5.0), distS = length(offS);
      starlight = (1.0 - smoothstep(sizeS * 0.5, sizeS * 1.3, distS) + 0.30 * exp(-distS / (sizeS * 2.6))) * step(0.45, fract(s2 * 97.0))
        * (0.75 + 0.25 * sin(uClock * (0.6 + s1) + s2 * 80.0)) * smoothstep(0.0, 0.06, uLit - 0.30 - 0.64 * fract(s2 * 31.0)) * (1.0 - max(solid, sea)) * (1.0 - smoothstep(0.28, 0.62, xy.y)) * (1.0 - cloud1 * 0.8);
      D = mix(D, mix(open, D, max(solid, sea)), dusk);
      // Lamps bleed into the wet paint: the wash withdraws from them in uneven blooms.
      vec2 creep = vec2(nFbm(px, 70.0), nFbm2(px, 70.0)) * 9.0 * uK * uTexel;
      vec3 glow = texture2D(tGlow1, vUv + creep * 0.4).rgb * 0.25 + texture2D(tGlow2, vUv + creep).rgb * 0.75 + texture2D(tGlow3, vUv + creep * 2.0).rgb * 0.75;
      float g = max(glow.r, max(glow.g, glow.b));
      vec3 tint = mix(vec3(1.0, 0.90, 0.66), glow / max(g, 1e-3), 0.65);
      float lift = (1.0 - exp(-2.1 * g)) * (1.0 + 0.16 * clamp(grain, -1.0, 1.0)) * mix(1.0, 0.55, sea);
      D = mix(D, D * 0.30 - log(max(tint, 0.08)) * 0.55, clamp(lift, 0.0, 0.78) * dusk);
      // On the water the lights stand as long broken reflections under the shore.
      halo = glow;
      if (sea > 0.01) {
        vec3 mirror = vec3(0.0);
        for (int i = 1; i < 8; i++) {
          float f = float(i);
          mirror += texture2D(tGlow2, vUv + vec2(creep.x * 1.5, 0.028 * f + 0.004 * f * f)).rgb * (1.0 - f / 9.0);
        }
        halo += mirror * 0.34 * sea * smoothstep(0.25, 0.75, dot(c.rgb, vec3(0.333)) * 1.5);
      }
    }
    if (uWet > 0.5) {
      // Fireworks and smoke: how much wet colour lies here. Thin paint separates into grains, a pool dries with a line.
      vec2 crawl = vec2(nFbm(px, 34.0), nFbm2(px, 34.0)) * 3.5 * uK * uTexel;
      vec4 wet = texture2D(tWet, vUv + crawl);
      float load = wet.a * clamp(1.0 + 0.22 * fleck + 0.30 * grain * (1.0 - smoothstep(0.2, 0.9, wet.a)), 0.1, 2.0);
      if (load > 0.004) {
        vec3 hue = pow(clamp(wet.rgb / wet.a, 0.002, 1.0), vec3(0.4545));
        float body = 1.0 - exp(-1.7 * load);
        float line = exp(-pow((wet.a - 0.17) / 0.055, 2.0));
        vec3 pigment = -log(hue);
        vec3 byDay = D * (1.0 - 0.55 * body) + pigment * (0.95 * body + 0.20 * line);
        vec3 byNight = mix(D, pigment * 0.85, clamp(body * 1.12, 0.0, 0.94)) + pigment * 0.30 * line;
        D = mix(byDay, byNight, dusk);
      }
    }

    // Loose drops outside the wash.
    vec2 grid = px + vec2(nFbm(px, 260.0), nFbm2(px, 260.0)) * 40.0;
    vec2 cell = floor(grid / 130.0), q = fract(grid / 130.0) - 0.5;
    float r1 = texture2D(uNoise, (cell + 0.5) * 7.0 / 512.0).a, r2 = texture2D(uNoise, (cell + 3.5) * 11.0 / 512.0).a;
    vec2 at = (vec2(fract(r2 * 53.0), fract(r1 * 37.0)) - 0.5) * 0.7;
    float size = 0.012 + 0.11 * pow(fract(r1 * 91.0), 4.0);
    float drop = smoothstep(size, size - 0.008, length(q - at) + 0.22 * size * nFine(px, 14.0) + 0.16 * size * nOne(px, 30.0)) * step(0.62, fract(r2 * 97.0));
    float ring = smoothstep(0.75, 1.0, d) * (1.0 - smoothstep(1.05, 1.25, d)) * smoothstep(20.0, 60.0, min(rimPx.x, rimPx.y));
    D += vec3(0.30, 0.20, 0.17) * drop * ring * (1.0 - smoothstep(0.05, 0.4, area)) * (1.0 - sea) * 0.8 * step(uHill, 0.5);
    vec3 col = exp(-D);

    // A few brown touches of the brush tip, never a full outline: pressure is fixed to the place.
    if (uLines > 0.0 && depth < 1.0) {
      vec4 edge = edgeAt(vUv + tremble(w));
      if (uJp > 0.5) {${JP_LINES}
      } else {
      float step1 = edge.r, step2 = edge.g;
      float press1 = smoothstep(-0.15, 0.75, nFbm(place + 40.0, 7.0) + 0.5 * church);
      float press2 = smoothstep(0.15, 1.05, nFbm2(place + 80.0, 7.0) + 0.5 * church);
      float brush = clamp(0.82 + 0.25 * nOne(place, 1.2), 0.3, 1.0);
      float line = max(step2 * press2 * 0.55, step1 * press1 * 0.50 * max(max(church, front), 0.45));
      line *= brush * (1.0 - 0.45 * dark) * (1.0 - 0.5 * dusk) * smoothstep(0.1, 0.6, area) * edge.b * uLines;
      if (uHill > 0.5) line *= smoothstep(8.0, 60.0, min(rimPx.x, rimPx.y));
      col *= 1.0 - line * (1.0 - INK);
      }
    }
    float above = smoothstep(0.6, 1.05, 1.0 - xy.y + nFbm(px, 160.0) * 0.06) * smoothstep(-1.0, 1.8, nFbm2(px * vec2(0.62, 1.0), 190.0)) * step(uHill, 0.5);
    col *= pow(SKY, vec3(0.30 * above * (1.0 - clamp(area * 1.3, 0.0, 1.0))));
    col *= paper;
    if (dusk > 0.0) {
      // Light itself: it lies on top of the dry wash, spreads along the tooth of the paper and never turns grey.
      vec3 shine = halo * uGlow * (1.0 + 0.22 * clamp(grain, -1.4, 1.4)) * dusk;
      col = 1.0 - (1.0 - col) * exp(-shine);
      col = mix(col, vec3(1.0, 0.96, 0.86), clamp(starlight, 0.0, 0.95) * dusk);
      vec3 bulb = texture2D(tLight, vUv).rgb * dusk;
      float core = max(bulb.r, max(bulb.g, bulb.b));
      col = mix(col, mix(bulb / max(core, 1e-3), vec3(1.0, 0.97, 0.88), 0.45 * smoothstep(0.5, 1.2, core)), clamp(core * 1.25, 0.0, 1.0));
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ---------------------------------------------------------------------------------------------

// The visit starts close to the bell tower and the road, in the frame of draft v8-30: second zoom step, the camera
// swings round the tower. One step back shows the whole town in the site's own frame.
export const PAINTED_VIEW = {
  zoom: 1,                                     // index in ZOOM_LEVELS
  q: 0.7,                                      // the east end of the pan path is the tower
  pivot: PAINTED_PIVOT,
  distance: 735, width: 100,                   // metres; a phone steps back until it sees `width`
  phoneDrop: 7,                                // and lifts the town off the foot of the screen
  tabletWidth: 123, tabletDrop: 2,
  towerX: 0.83,                                // on a wide screen it stands at four fifths of the width, as on the site before the watercolor
  wideStep: 1.25, wideRise: -17,               // there the camera steps back and looks lower: the town fills the sheet up to the header, the beach and the water lie under it
  deskRise: 19,                                // a wide screen looks higher, so the bell tower stands under the page title
  travel: { dq: 0, dazDeg: 18, dpolDeg: 3, polEndDeg: 0 },
  // Only the ink sheet (watercolor-jp.ts): a wide screen looks from this many degrees further round, with its own drift.
  wideAzDeg: 0, wideTravel: undefined as { dq: number; dazDeg: number; dpolDeg: number; polEndDeg: number } | undefined,
};

export type WatercolorA = Watercolor & {
  load(small: boolean, signal: AbortSignal, manifest: Manifest): Promise<WatercolorAtlas>;
  // Before any layer is made: paints the town materials.
  paintTown(materials: TownMaterials, atlas: WatercolorAtlas): void;
  // After the layers are made: the sea, and whatever does not belong on a sheet of paper.
  paintScene(ctx: SceneContext): void;
};

// Distance to the nearest house in plan, from the vertices of the town: two sweeps over a coarse grid.
function townMap(meshes: THREE.Mesh[]): THREE.DataTexture {
  const { x, z, size, cells, reach } = TOWN_MAP, step = size / cells, far = reach / step;
  const d = new Float32Array(cells * cells).fill(far), p = new THREE.Vector3();
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      if (p.x > 88 && p.z < -100) continue;                                     // the road out of the picture and the mule track
      const cx = Math.floor((p.x - x) / step), cz = Math.floor((p.z - z) / step);
      if (cx >= 0 && cz >= 0 && cx < cells && cz < cells) d[cz * cells + cx] = 0;
    }
  }
  const sweep = (f: Float32Array) => {
    const near = (i: number, cx: number, cz: number, cost: number) => {
      if (cx >= 0 && cz >= 0 && cx < cells && cz < cells) f[i] = Math.min(f[i], f[cz * cells + cx] + cost);
    };
    for (const s of [-1, 1]) for (let n = 0; n < cells * cells; n++) {
      const i = s < 0 ? n : cells * cells - 1 - n, cx = i % cells, cz = (i - cx) / cells;
      near(i, cx + s, cz, 1); near(i, cx, cz + s, 1); near(i, cx + s, cz + s, Math.SQRT2); near(i, cx - s, cz + s, Math.SQRT2);
    }
  };
  sweep(d);
  const inside = d.map(v => (v * step > 12 ? 0 : far));
  sweep(inside);
  const data = new Uint8Array(cells * cells * 2);
  d.forEach((v, i) => {
    data[i * 2] = Math.round((255 * Math.min(v, far)) / far);
    data[i * 2 + 1] = Math.round((255 * Math.min(inside[i], far)) / far);
  });
  const texture = new THREE.DataTexture(data, cells, cells, THREE.RGFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// `jp`: the sheet of ink and wash of watercolor-jp.ts (`?wc=jp`).
export function createWatercolorA(renderer: THREE.WebGLRenderer, mountain: Mountain = 'soft', fade = 2, texture = 2, jp = false): WatercolorA {
  const noise = createNoise(), uJp = { value: jp ? 1 : 0 };
  // strength, end of the fade
  const uSoft = { value: new THREE.Vector3(...([[0.80, 1.00], [1.10, 1.14], [1.45, 1.30]][Math.min(3, Math.max(1, fade)) - 1] as [number, number]), 0.6) };
  if (jp) uSoft.value.x *= 0.38;                 // the mountain is painted on the relief, the sheet only keeps a breath of tone
  const tower = new THREE.Vector3(), uTower = { value: new THREE.Vector2() }, uLens = { value: new THREE.Vector4(1, 1, 0, 0) }, uSlide = { value: new THREE.Vector2() }, uWet = { value: 0 }, sun = { value: new THREE.Vector3(0, 1, 0) };
  let uClock: THREE.IUniform<number> = { value: 0 }, sparks: THREE.Mesh | undefined;
  const uHill = { value: MOUNTAINS.indexOf(MOUNTAINS.includes(mountain) ? mountain : 'soft') }, uTownMap: { value: THREE.Texture | null } = { value: null };
  const half = { type: THREE.HalfFloatType, depthBuffer: false } as const;
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true, samples: 4 });
  sceneRT.depthTexture = new THREE.DepthTexture(1, 1, THREE.FloatType);
  const softRT = new THREE.WebGLRenderTarget(1, 1, half), midRT = new THREE.WebGLRenderTarget(1, 1, half), wideRT = new THREE.WebGLRenderTarget(1, 1, half);
  // The wet layer of the fireworks at half size, and the light that bleeds at night.
  const wetRT = new THREE.WebGLRenderTarget(1, 1, half), glowRTs = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(1, 1, half));
  const lightRT = new THREE.WebGLRenderTarget(1, 1, half), lights = createChristmasLights();
  const uWetTexel = { value: new THREE.Vector2(1, 1) };
  const turn = new THREE.Vector2(0, 0);
  const blank = new THREE.DataTexture(new Uint8Array([255, 253, 249, 255]), 1, 1);
  blank.needsUpdate = true;

  const shared = {
    uNoise: { value: noise }, tScene: { value: sceneRT.texture }, tDepth: { value: sceneRT.depthTexture as THREE.Texture },
    uInverse: { value: new THREE.Matrix4() }, uTexel: { value: new THREE.Vector2(1, 1) }, uK: { value: 1 }, uNight: { value: 0 }, uLit: { value: 0 }, uNear: { value: 1 }, uJp,
  };
  const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
    new THREE.ShaderMaterial({ vertexShader: SHEET_VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const strokes = pass(STROKES, shared), edges = pass(EDGES, shared);
  // Both passes keep their last picture, see STEADY.
  const steadied = (town: string, type: THREE.TextureDataType) => {
    const uKeep = { value: 0 };
    const raw = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    const kept = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false }));
    const material = pass(STEADY.replace('TOWN_AT', town), {
      tNow: { value: raw.texture }, tBefore: { value: null }, tDepth: shared.tDepth, uInverse: shared.uInverse, uBefore, uKeep, uNowTexel: { value: new THREE.Vector2(1, 1) },
    });
    return {
      raw, all: [raw, ...kept], material, uKeep,
      // Mixes the last picture in and returns the new one.
      settle() {
        kept.reverse();
        material.uniforms.tBefore.value = kept[1].texture;
        draw(material, kept[0]);
        return kept[0];
      },
      // `keeps` false: the pass is not steadied, so the two kept pictures stay one pixel large.
      setSize(w: number, h: number, keeps = true) { for (const t of keeps ? [raw, ...kept] : [raw]) t.setSize(w, h); material.uniforms.uNowTexel.value.set(1 / w, 1 / h); },
    };
  };
  const uBefore = { value: new THREE.Matrix4() };
  // How much of the last frame stays. The ink sheet keeps nothing: its paint is not filtered, so nothing blinks, and a
  // kept frame is looked up between pixels, which blurs it a little more every frame; a pen line one pixel wide is
  // missed by that lookup half of the time, so the line would break into dots as soon as the camera drifts.
  const KEEP_PAINT = jp ? 0 : 0.8, KEEP_EDGE = jp ? 0 : 0.8, brushScale = jp ? 1 : BRUSH_SCALE;
  let fresh = true;                             // nothing to look back to: the first frame, or a new size
  const edge = steadied('now.b', THREE.UnsignedByteType), paint = steadied('now.a', THREE.HalfFloatType);
  // The finished pen of the ink sheet (INK).
  const inkRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: false });
  const ink = pass(INK_PASS, { tNow: { value: edge.raw.texture }, uNowTexel: { value: new THREE.Vector2(1, 1) } });
  const soften = pass(SOFTEN, { tFrom: { value: null }, uStep: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
  const sheet = pass(SHEET, {
    ...shared, tPaint: { value: null }, tSoft: { value: softRT.texture }, tMid: { value: midRT.texture }, tWide: { value: wideRT.texture }, tPaper: { value: blank }, tEdge: { value: null },
    uSize: { value: new THREE.Vector2(1, 1) }, uLines: { value: 1 }, uHill, uSoft, uTex: { value: [0, 1, 2][texture] ?? 1 }, uHold: { value: 0.30 },
    tWet: { value: wetRT.texture }, tLight: { value: lightRT.texture }, uGlow: { value: 1.15 }, uWet, uTower, uLens, uSlide, uClock, tGlow1: { value: glowRTs[0].texture }, tGlow2: { value: glowRTs[1].texture }, tGlow3: { value: glowRTs[2].texture },
  });
  const glow = pass(GLOW, { tPaint: { value: null }, tWet: { value: wetRT.texture }, tLight: { value: lightRT.texture }, uStep: { value: new THREE.Vector2() }, uWet, uBleed: { value: 0 } });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), strokes);
  quad.frustumCulled = false;
  const post = new THREE.Scene();
  post.add(quad);
  const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const seen = new WeakSet<THREE.Material>();
  let seaGeometry: THREE.BufferGeometry | undefined;
  let clouds: THREE.Object3D | undefined;
  let atlas: WatercolorAtlas | undefined;

  // Cars, boats, ships and gulls: one touch of wet colour each, pale where the light falls, pooled at the foot.
  function paintToy(shader: THREE.ShaderMaterial) {
    const place = /gl_Position = projectionMatrix \* viewMatrix \* modelMatrix \* instanceMatrix \* vec4\((\w+), 1\.0\);/;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'varying vec3 vWcAt, vWcWorld;\n  void main() {')
      .replace(place, '$&\n    vWcAt = $1; vWcWorld = (modelMatrix * instanceMatrix * vec4($1, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `uniform float uWcMix, uWcLit;
  varying vec3 vWcAt, vWcWorld;
  ${NOISE_GLSL}
  ${PIGMENT_GLSL}
  void main() {`).replace('gl_FragColor = vec4(vCol, 1.0);', `
    vec3 n = normalize(cross(dFdx(vWcWorld), dFdy(vWcWorld)));
    vec3 D = -log(clamp(wcDisplay(vCol), 0.05, 1.0));
    float pool = nFbm(vWcAt.zy + vWcAt.xx * 0.7, 1.6);
    vec3 wet = D * 0.74 * mix(1.12, 0.58, smoothstep(0.35, 0.9, abs(n.y))) * clamp(1.0 + 0.30 * pool - 0.10 * (vWcAt.y - 1.0), 0.45, 1.5);
    wet -= log(wcGlaze(wcForm(vWcWorld) * 0.8, 0.0, 0.0));
    // By night a toy is as dark as the glaze over the walls, also half way through the dusk: a pale bus must not stay bright.
    vec3 dim = max(min(D, vec3(1.95, 1.55, 0.92)), vec3(1.80, 1.43, 0.85)) * clamp(1.0 + 0.10 * pool, 0.7, 1.3);
    // What shines stays lit: the windows of the ship, a headlight. Everything else of a toy is nearly black by then
    // (toyNight), so the brightness of its own colour tells the two apart; it comes on with the lamps of the town.
    float lamp = smoothstep(0.30, 0.55, max(vCol.r, vCol.g)) * uWcLit;
    gl_FragColor = vec4(exp(-2.0 * mix(mix(wet, dim, smoothstep(0.0, 0.85, uWcMix)), 0.30 * D, lamp)), ${TOY});`);
    shader.uniforms.uWcMix = shared.uNight;
    shader.uniforms.uWcLit = shared.uLit;
    shader.uniforms.uNoise = shared.uNoise;
    shader.uniforms.uWcSun = sun;
    shader.needsUpdate = true;
  }
  // Transparent layers (wakes, glows) may colour the sheet but must not change what it says in alpha.
  function keepMask(scene: THREE.Scene) {
    scene.traverse(o => {
      const material = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!material || Array.isArray(material) || seen.has(material)) return;
      seen.add(material);
      const shader = material as THREE.ShaderMaterial;
      if (shader.fragmentShader?.includes('gl_FragColor = vec4(vCol, 1.0);')) paintToy(shader);
      if (!material.transparent) return;
      if (material.blending === THREE.NormalBlending || material.blending === THREE.AdditiveBlending) {
        material.blendSrc = material.premultipliedAlpha ? THREE.OneFactor : THREE.SrcAlphaFactor;
        material.blendDst = material.blending === THREE.AdditiveBlending ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor;
        material.blending = THREE.CustomBlending;
      }
      material.blendSrcAlpha = THREE.ZeroFactor;
      material.blendDstAlpha = THREE.OneFactor;
      material.needsUpdate = true;
    });
  }
  function draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(post, postCamera);
  }
  function blur(from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, first: boolean) {
    soften.uniforms.tFrom.value = from.texture;
    soften.uniforms.uStep.value.set(1 / to.width, 1 / to.height);
    soften.uniforms.uFirst.value = first ? 1 : 0;
    draw(soften, to);
  }

  let lit = true, warm = false;               // `warm`: the passes of the night have been drawn once, so their programs exist before the first evening
  const clear = new THREE.Color(), ground = new THREE.Color();
  return {
    uniforms: { ...sheet.uniforms, ...strokes.uniforms },
    async load(small, signal, manifest) {
      atlas = await loadWatercolor(small, signal, manifest);
      sheet.uniforms.tPaper.value = atlas.paper;
      return atlas;
    },
    paintTown(materials, a) {
      sun.value.copy(sunDirection(a.sun[0], a.sun[1]));
      // Roofs and the road are seen at a flat angle: without this their paint is read from a mip level that is too small.
      a.near.anisotropy = a.shade.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const flash = { uFlashColor: materials.shared.uFlashColor, uFlashPos: materials.shared.uFlashPos, uFlashStrength: materials.shared.uFlashStrength };
      overpaint(materials.near, {
        head: `${PIGMENT_GLSL}\n${JP_HEAD}\n  uniform sampler2D uWcNear, uWcShade;\n  uniform float uHill;\n${CHURCH_HEAD}`, paint: NEAR_PAINT, mask: TOWN, night: CHURCH_NIGHT,
        uniforms: { uWcSun: sun, uHill, uJp, uLit: materials.shared.uLit, uWcNear: { value: a.near }, uWcShade: { value: a.shade } },
      });
      // The authored terrain reads its light per vertex; the painted one needs the coordinate itself.
      materials.far.vertexShader = materials.far.vertexShader
        .replace('  void main() {', '  varying vec2 vWcUv;\n  void main() {\n    vWcUv = uv;');
      overpaint(materials.far, {
        head: `${PIGMENT_GLSL}\n${JP_HEAD}\n  uniform sampler2D uWcFar;\n  varying vec2 vWcUv;\n${HINT_HEAD}`, paint: FAR_PAINT, mask: LAND,
        uniforms: { uWcSun: sun, uHill, uJp, uLit: materials.shared.uLit, uTownMap, uNoise: { value: noise }, uWcFar: { value: a.far } },
      });
      materials.far.transparent = false;
      overpaint(materials.glass, {
        head: 'uniform vec3 uFlashColor; uniform vec4 uFlashPos; uniform float uFlashStrength; uniform float uJp;', paint: GLASS_PAINT, mask: TOWN, gate: '1.0', uniforms: { ...flash, uJp, uLit: materials.shared.uLit },
      });
    },
    paintScene(ctx) {
      Object.assign(lights.uniforms, { tDepth: shared.tDepth, uWetTexel });
      lights.uniforms.uBlink.value = ctx.motion.reduced ? 0 : 1;
      if (uHill.value > 0) {
        const houses: THREE.Mesh[] = [];
        ctx.town.updateMatrixWorld(true);
        ctx.town.traverse(o => { if (o.name === 'town' || o.name === 'landmarks') houses.push(o as THREE.Mesh); });
        uTownMap.value = townMap(houses);
      }
      const water = ctx.water?.mesh;
      if (water) {
        const material = water.material as THREE.ShaderMaterial;
        overpaint(material, {
          head: SEA_HEAD, paint: SEA_PAINT, mask: SEA, night: SEA_NIGHT, gate: 'smoothstep(0.12, 0.88, uLit)',
          flash: ['uBurstColour', 'uBurstWorld', 'uBurstStrength'],
          uniforms: { uNoise: { value: noise }, uWcTurn: { value: turn }, uJp, uLit: ctx.materials.shared.uLit },
        });
        material.transparent = false;
        // The sheet is cut by the frame, so the water must reach every edge of it.
        seaGeometry = new THREE.PlaneGeometry(4200, 3600);
        seaGeometry.rotateX(-Math.PI / 2);
        seaGeometry.translate(0, ctx.manifest.seaLevel, 1200);
        water.geometry.dispose();
        water.geometry = seaGeometry as typeof water.geometry;
      }
      // The clouds of the sheet keep the time of the water, which stands still with reduced motion.
      const time = (water?.material as THREE.ShaderMaterial | undefined)?.uniforms.uTime;
      if (time) sheet.uniforms.uClock = uClock = time;
      sparks = ctx.scene.getObjectByName('fireworks') as THREE.Mesh | undefined;
      if (sparks) {
        const material = sparks.material as THREE.ShaderMaterial;
        Object.assign(material.uniforms, { uNoise: { value: noise }, tDepth: shared.tDepth, tScene: shared.tScene, uWetTexel });
        sparks.layers.set(1);
        seen.add(material);
      }
      clouds = ctx.scene.getObjectByName('clouds');
      if (clouds) clouds.visible = false;       // painted on the sheet instead
    },
    render(scene, camera) {
      const cam = camera as THREE.PerspectiveCamera;
      keepMask(scene);
      tower.set(85.6, 45, -35.4).project(cam);
      uSoft.value.z = tower.x * 0.5 + 0.5;
      uTower.value.set(uSoft.value.z, 0.5 - tower.y * 0.5).multiply(sheet.uniforms.uSize.value).divideScalar(shared.uK.value);
      const e = cam.matrixWorld.elements;
      const [x, y, z] = PAINTED_PIVOT, ground0 = Math.hypot(e[12] - x, e[14] - z), m = cam.projectionMatrix.elements;
      const reach = (Math.hypot(ground0, e[13] - y) + BACKDROP) * BACKDROP_SCALE;
      uLens.value.set(reach / m[0], reach / m[5], m[8], m[9]);
      uSlide.value.set(-Math.atan2(e[12] - x, e[14] - z), Math.atan2(e[13] - y, ground0)).multiplyScalar(BACKDROP * BACKDROP_SCALE);
      const azimuth = Math.atan2(e[8], e[10]) / 0.2617994;
      turn.set(Math.floor(azimuth), azimuth - Math.floor(azimuth));
      shared.uInverse.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
      // d(1 / z) of a depth difference, see curve(): z = near / (1 - depth) for a far plane at infinity.
      shared.uNear.value = cam.near;
      const previous = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      renderer.setRenderTarget(sceneRT);
      const dusk = THREE.MathUtils.smoothstep(shared.uNight.value, 0, 0.85);
      ground.setRGB(...(NIGHT_GROUND.map(v => Math.exp(-2 * v * dusk) / CLEAR_ALPHA) as [number, number, number]));
      renderer.setClearColor(ground, CLEAR_ALPHA);
      renderer.clear();
      renderer.render(scene, camera);
      uWet.value = sparks && (sparks.geometry as THREE.InstancedBufferGeometry).instanceCount > 0 ? 1 : 0;
      if (uWet.value && sparks) {
        renderer.setRenderTarget(wetRT);
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        const mask = cam.layers.mask;
        cam.layers.set(1);
        renderer.render(sparks, cam);
        cam.layers.mask = mask;
      }
      if (shared.uLit.value > 0.001 || !warm) {
        lights.uniforms.uTime.value = uClock.value;
        lights.uniforms.uOn.value = shared.uLit.value;
        renderer.setRenderTarget(lightRT);
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        renderer.render(lights.object, cam);
        lit = true;
      } else if (lit) {
        renderer.setRenderTarget(lightRT);
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        lit = false;
      }
      renderer.setClearColor(clear, alpha);
      paint.uKeep.value = fresh ? 0 : KEEP_PAINT;
      edge.uKeep.value = fresh ? 0 : KEEP_EDGE;
      fresh = false;
      draw(strokes, paint.raw);
      const paintRT = KEEP_PAINT ? paint.settle() : paint.raw;
      draw(edges, edge.raw);
      if (jp) draw(ink, inkRT);
      sheet.uniforms.tEdge.value = (jp ? inkRT : KEEP_EDGE ? edge.settle() : edge.raw).texture;
      sheet.uniforms.tPaint.value = glow.uniforms.tPaint.value = paintRT.texture;
      uBefore.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      blur(paintRT, softRT, true);
      blur(softRT, midRT, false);
      blur(midRT, wideRT, false);
      if (shared.uNight.value > 0.001 || !warm) {
        glow.uniforms.uBleed.value = THREE.MathUtils.smoothstep(shared.uLit.value, 0, 0.8);
        glow.uniforms.uStep.value.set(1 / glowRTs[0].width, 1 / glowRTs[0].height);
        draw(glow, glowRTs[0]);
        blur(glowRTs[0], glowRTs[1], false);
        blur(glowRTs[1], glowRTs[2], false);
      }
      warm = true;
      draw(sheet, previous);
    },
    setSize(w, h) {
      sceneRT.setSize(w, h);
      edge.setSize(w, h, !!KEEP_EDGE);
      if (jp) { inkRT.setSize(w, h); ink.uniforms.uNowTexel.value.set(1 / w, 1 / h); }
      fresh = true;
      paint.setSize(Math.round(w * brushScale), Math.round(h * brushScale), !!KEEP_PAINT);
      softRT.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
      midRT.setSize(Math.ceil(w / 12), Math.ceil(h / 12));
      wideRT.setSize(Math.ceil(w / 36), Math.ceil(h / 36));
      wetRT.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
      lightRT.setSize(wetRT.width, wetRT.height);
      lights.uniforms.uHeight.value = wetRT.height;
      uWetTexel.value.set(1 / wetRT.width, 1 / wetRT.height);
      glowRTs.forEach((t, i) => t.setSize(Math.ceil(w / [4, 12, 36][i]), Math.ceil(h / [4, 12, 36][i])));
      shared.uTexel.value.set(1 / w, 1 / h);
      sheet.uniforms.uSize.value.set(w, h);
      // The drafts are 1440 px high; a phone is measured by its width so the brush does not get too broad.
      shared.uK.value = Math.max(0.5, Math.min(h / 1440, w / 1300));
    },
    setNight(n, lamps = n) { shared.uNight.value = n; shared.uLit.value = lamps; },
    // What only shows at night (boat lanterns, glows, the halo of the festival, the moon path) is hidden by day, so
    // its programs were built in the middle of the first evening, one long frame each. They are built here instead,
    // for the target they will be drawn into.
    prewarm(scene, camera) {
      const previous = renderer.getRenderTarget();
      keepMask(scene);
      renderer.setRenderTarget(sceneRT);
      renderer.compile(scene, camera);
      renderer.setRenderTarget(previous);
    },
    dispose() {
      for (const t of [sceneRT, inkRT, ...paint.all, ...edge.all, softRT, midRT, wideRT, wetRT, lightRT, ...glowRTs, noise, blank]) t.dispose();
      for (const m of [strokes, edges, ink, paint.material, edge.material, soften, glow, sheet]) m.dispose();
      uTownMap.value?.dispose();
      atlas?.near.dispose(); atlas?.far.dispose(); atlas?.shade.dispose(); atlas?.paper.dispose();
      quad.geometry.dispose();
      lights.dispose();
    },
  };
}
