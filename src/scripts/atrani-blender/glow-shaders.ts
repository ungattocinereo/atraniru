// Windows and lamps: emissive at night, switched on in a wave from the waterfront upward.
// Each one has its own moment of `uLit` (LIGHT_GLSL): the evening lights them one by one.
export const glowVertex = /* glsl */ `
  attribute float _phase;
  uniform vec2 uHeightRange;
  varying vec3 vColor;
  varying float vPhase;
  varying float vHeight;
  varying vec3 vWorld;
  #ifdef GLASS
  varying vec3 vViewPos;
  #else
  // Festival pieces (festival.py): glow colour (rgb) and kind / 10 (a); 0 = legacy lamp.
  attribute vec4 _glow;
  varying vec4 vGlow;
  #endif
  void main() {
    vColor = color.rgb;
    vPhase = _phase;
    vec4 world = modelMatrix * vec4(position, 1.0);
    #ifndef GLASS
    // The sign on the rock keeps clear of the bell tower through the whole turn of the camera.
    if (_glow.a > 0.35 && _glow.a < 0.45 && world.x > 18.0 && world.x < 46.0 && world.y < 54.0) {
      // Upright screens have the title right above it, there it hangs lower.
      float upright = 1.0 - smoothstep(0.75, 1.1, projectionMatrix[1][1] / projectionMatrix[0][0]);
      world.xyz += mix(vec3(-17.0, 2.5, 11.0), vec3(-12.0, 0.2, 23.0), upright);
    }
    #endif
    vHeight = clamp((world.y - uHeightRange.x) / max(uHeightRange.y - uHeightRange.x, 1.0), 0.0, 1.0);
    vec4 mv = viewMatrix * world;
    vWorld = world.xyz;
    #ifdef GLASS
    vViewPos = mv.xyz;
    #else
    vGlow = _glow;
    #endif
    gl_Position = projectionMatrix * mv;
  }
`;

// When a light comes on, 0 .. 1 of `uLit`. The evening climbs the town from the waterfront in slow drifts, and every
// light has a moment of its own inside its drift (`seed` 0 .. 1), so they come on one by one. The same place gives the
// same moment in every shader: a lamp, its window and the pool of light on the wall next to it belong together.
export const LIGHT_GLSL = /* glsl */ `
  float lightAt(vec3 w) {
    float up = clamp((w.y - 2.0) / 78.0, 0.0, 1.0);
    float drift = 0.5 + 0.25 * sin(w.x * 0.047 + w.z * 0.029 + 1.7) + 0.25 * sin(w.x * 0.021 - w.z * 0.058);
    return 0.26 * up + 0.14 * drift;
  }
  // One light: it comes up gently (a tenth of the lamps' time, eased at both ends). Its own moment weighs as much as
  // its place, so the town does not light up in a front: single lights come on all the way through, the last at 0.90;
  // the stars of the sheet take the rest.
  float lightOn(float lit, vec3 w, float seed) {
    return smoothstep(0.0, 0.11, lit - lightAt(w) - 0.39 * seed);
  }
`;

// The festival emitters (lamps group, _glow.a > 0): night only. They dissolve in with the
// night (screen-space hash against the switch-on ramp), then glow in their own colour:
//   kind 1 steady: stars, reindeer, sleigh, finial, pier lamps (reindeer breathe very slowly)
//   kind 2 bead cord: round beads every 0.45 m along the cord (_phase = metres / 100); about a
//          third shimmer gently; seen from far the cord becomes an even line (no aliasing)
//   kind 3 LED tree: blue body, a grid of white dots around the cone (world position about
//          uTree), each dot with its own slow sparkle; from far a clean glowing cone.
// uBlink = 0 (reduced motion): everything steady.
const FESTIVAL_GLSL = /* glsl */ `
  uniform vec4 uTree;
  uniform float uTreeR;
  float fhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 festivalGlow(float kind, vec3 c, float phase) {
    float level = 1.0;
    float white = 0.0;
    if (kind < 1.5) {
      level = 1.0 - 0.06 * uBlink * (0.5 + 0.5 * sin(uTime * 1.3 + phase * 40.0));
    } else if (kind < 2.5) {
      float s = phase * 100.0 / 0.45;
      float fw = fwidth(s);
      float idx = floor(s);
      float bead = 1.0 - smoothstep(0.12, 0.36, abs(fract(s) - 0.5));
      bead = mix(bead, 0.42, smoothstep(0.3, 0.9, fw));
      float h = fhash(vec2(idx, 3.7));
      float shimmer = step(0.66, h) * uBlink * (0.5 + 0.5 * sin(uTime * (1.2 + 1.6 * h) + h * 50.0));
      level = mix(0.35, 1.0, bead) * (1.0 - 0.22 * shimmer);
      white = bead * 0.45 * (1.0 - smoothstep(0.3, 0.9, fw));
    } else if (kind < 3.5) {
      vec3 r = vWorld - uTree.xyz;
      float rad = max(uTreeR * (1.0 - clamp(r.y / uTree.w, 0.0, 1.0)), 0.06);
      vec2 g = vec2(atan(r.z, r.x) * rad, r.y) / 0.48;
      g.x += 0.5 * floor(g.y);                 // offset rows: no vertical stripes
      vec2 cell = floor(g);
      float fw = length(fwidth(g));
      float d = length(fract(g) - 0.5);
      float dotv = 1.0 - smoothstep(0.10, 0.31, d);
      float h = fhash(cell);
      // sparkle: a third of the dots fade down and up again, each at its own 0.4-1.1 Hz
      float tw = 1.0 - step(0.66, h) * uBlink * smoothstep(0.55, 1.0, sin(uTime * (2.5 + 4.5 * fract(h * 13.0)) + h * 60.0));
      float far = smoothstep(0.35, 1.0, fw);
      dotv = mix(dotv * tw, 0.21, far);
      vec3 radial = normalize(vec3(r.x, rad * uTreeR / uTree.w, r.z));
      float rim = 1.0 - smoothstep(0.09, 0.49, abs(dot(radial, normalize(cameraPosition - vWorld))));
      c *= vec3(0.12, 0.39, 1.0);
      level = 0.29 + 0.48 * dotv + 0.57 * rim;
      white = dotv * mix(0.88, 0.20, far) + rim * 0.10;
    } else if (kind < 4.5) {
      #ifdef NO_PROJECTION
      discard;   // the light sign on the cliff would stand right under the hero title
      #endif
      // The sign on the rock is projected light, cold blue as in Atrani; the star above it is gold.
      return c.b > c.r * 0.5 ? vec3(0.10, 0.78, 0.95) : c * vec3(2.6, 2.5, 2.2);
    } else if (kind < 5.5) {
      // The lamps sit on a solid wire sculpture. Light the surface from above so
      // the ribs, four feet and bent runners remain readable at close range.
      float u = phase * 100.0 / 0.19;
      float d = abs(fract(u) - 0.5);
      float bead = 1.0 - smoothstep(0.12, 0.34, d);
      bead = mix(bead, 0.32, smoothstep(0.35, 0.92, fwidth(u)));
      vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
      level = (0.19 + 0.48 * abs(n.y)) + 0.31 * bead;
      white = 0.28 * bead * max(c.g, c.b);
    } else {
      // Alternating long and short strings along the church ledge.
      float s = phase * 100.0 / 0.39;
      float fw = fwidth(s);
      float h = fhash(vec2(floor(s), 8.31));
      float drop = 0.28 + 0.54 * h;
      float y = 28.21 - vWorld.y;
      float string = 1.0 - smoothstep(0.10, 0.25, abs(fract(s) - 0.5));
      float bead = 1.0 - smoothstep(0.10, 0.34, abs(fract(y / 0.20) - 0.5));
      float close = string * (0.25 + 0.75 * bead) * (1.0 - smoothstep(drop - 0.1, drop, y));
      level = max(0.07, mix(close, 0.47 * (1.0 - smoothstep(0.15, 0.78, y)), smoothstep(0.2, 0.85, fw)));
      if (level < 0.075) discard;
      white = 0.20 * level;
    }
    return mix(c * level, vec3(1.0), white) * 1.05;
  }
`;

export const glowFragment = (glint: string) => /* glsl */ `
  uniform float uMix, uLit, uTime, uBlink;
  ${LIGHT_GLSL}
  varying vec3 vColor;
  varying float vPhase;
  varying float vHeight;
  varying vec3 vWorld;
  #ifndef GLASS
  varying vec4 vGlow;
  ${FESTIVAL_GLSL}
  #endif
  #ifdef GLASS
  ${glint}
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

  void main() {
    float on = lightOn(uLit, vWorld, fract(vPhase * 37.0));
    vec3 colour;
    #ifdef GLASS
    // Day: dark glass. Night: dark blue-grey, and about three windows in ten are lit (v2 festival:
    // the coloured floods carry the walls, as in the 2026 video).
    float lit = step(vPhase, 0.30) * on;
    vec3 off = vec3(0.012, 0.018, 0.034);
    vec3 n = normalize(cross(dFdx(vViewPos), dFdy(vViewPos)));
    vec3 v = normalize(-vViewPos);
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    float sky = smoothstep(0.03, 0.65, dot(reflect(-v, n), up));
    float stable = smoothstep(0.10, 0.33, abs(dot(n, v)));
    vec3 dayGlass = vColor + vec3(0.043, 0.064, 0.081) * sky * stable;
    vec3 nightGlass = mix(off, vec3(1.0, 0.72, 0.38) * 1.35, lit);
    colour = mix(dayGlass, nightGlass, smoothstep(0.0, 0.3, uMix));
    if (uGlintStrength > 0.001) colour += windowCatch();
    #else
    float kind = floor(vGlow.a * 10.0 + 0.5);
    if (kind > 0.5) {
      // festival piece: absent by day, dissolves in with the night
      // A cord comes on bead after bead, the tree dot after dot, a star or a figure at once.
      float seed = fract(vPhase * 37.0);
      if (kind > 1.5 && kind < 2.5) seed = fhash(vec2(floor(vPhase * 100.0 / 0.45), 1.3));
      else if (kind > 2.5 && kind < 3.5) seed = fhash(floor(vWorld.xy / 0.48) + floor(vWorld.z / 0.48) * 7.0);
      float fon = lightOn(uLit, vWorld, seed);
      if (fon < 0.999 && fhash(floor(gl_FragCoord.xy)) >= fon) discard;
      colour = festivalGlow(kind, vGlow.rgb, vPhase);
    } else {
      // Every lamp is lit at night; about one in five (phase > 0.8) blinks at 0.5-1.5 Hz.
      float blinker = step(0.8, vPhase) * uBlink;
      float rate = 0.5 + fract(vPhase * 97.0);
      float wave = 0.5 + 0.5 * sin(6.2831853 * rate * uTime + vPhase * 61.0);
      float level = mix(1.0, 0.18 + 0.82 * smoothstep(0.15, 0.65, wave), blinker);
      colour = mix(vColor, vec3(1.0, 0.82, 0.55) * 1.5 * level, on);
    }
    #endif
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;
