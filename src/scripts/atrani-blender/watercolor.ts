import * as THREE from 'three';

// Watercolour look for the hero town (proof of concept, switched on with ?wc in the URL).
//
// Screen-space post-processing over the existing render, so the model, the baked light atlases,
// day/night, fireworks and every other layer stay as they are:
//   pass 1  hand-drawn wobble + Kuwahara filter: flat, brushy patches of pigment;
//   pass 2  pigment pooling at colour edges, granulation, paper grain, wet ragged silhouette,
//           a slightly warmer, more cheerful palette.
// Strengths come from uniforms, so the look can be tuned live from the console
// (window.__atraniWatercolor.uniforms).

const FULLSCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const NOISE_GLSL = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return s;
  }
`;

// Pass 1: wobble + generalised Kuwahara (4 overlapping quadrants, picks the calmest).
const KUWAHARA_FRAGMENT = /* glsl */ `
  uniform sampler2D tScene;
  uniform vec2 uTexel;
  uniform float uRadius, uWobble, uBoil;
  varying vec2 vUv;
  ${NOISE_GLSL}
  void main() {
    vec2 px = vUv / uTexel;
    vec2 seed = px / 90.0 + uBoil * 3.7;
    vec2 wob = vec2(fbm(seed), fbm(seed + 31.4)) - 0.5;
    vec2 uv = vUv + wob * uWobble * uTexel;
    int R = int(uRadius);
    vec4 m[4]; vec3 s[4];
    for (int k = 0; k < 4; k++) { m[k] = vec4(0.0); s[k] = vec3(0.0); }
    for (int j = -6; j <= 6; j++) {
      if (abs(j) > R) continue;
      for (int i = -6; i <= 6; i++) {
        if (abs(i) > R) continue;
        vec4 c = texture2D(tScene, uv + vec2(float(i), float(j)) * uTexel);
        vec4 w = vec4(c.rgb, c.a);
        vec3 c2 = c.rgb * c.rgb;
        if (i <= 0 && j <= 0) { m[0] += w; s[0] += c2; }
        if (i >= 0 && j <= 0) { m[1] += w; s[1] += c2; }
        if (i <= 0 && j >= 0) { m[2] += w; s[2] += c2; }
        if (i >= 0 && j >= 0) { m[3] += w; s[3] += c2; }
      }
    }
    float n = float((R + 1) * (R + 1));
    float best = 1e9; vec4 outc = texture2D(tScene, uv);
    for (int k = 0; k < 4; k++) {
      vec4 mu = m[k] / n;
      vec3 v = abs(s[k] / n - mu.rgb * mu.rgb);
      float sig = v.r + v.g + v.b;
      if (sig < best) { best = sig; outc = mu; }
    }
    gl_FragColor = outc;
  }
`;

// Pass 2: pigment, edges, paper.
const PAINT_FRAGMENT = /* glsl */ `
  uniform sampler2D tPaint;
  uniform vec2 uTexel;
  uniform float uEdge, uGrain, uPaper, uBleed, uWarm, uNight, uBoil, uSat, uStroke, uWash;
  uniform vec3 uPaperColor;
  varying vec2 vUv;
  ${NOISE_GLSL}
  float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  void main() {
    vec2 px = vUv / uTexel;
    // Wet-in-wet bleed: sample a little off along a slow noise field, so colours run into each other.
    vec2 flow = (vec2(fbm(px / 140.0 + 5.0), fbm(px / 140.0 + 9.0)) - 0.5) * uBleed;
    vec4 c = texture2D(tPaint, vUv + flow * uTexel);
    // Pigment pooling: a darker rim where neighbouring washes meet (difference to a wide blur).
    vec3 blur = vec3(0.0); float ab = 0.0; vec2 grad = vec2(0.0);
    for (int k = 0; k < 12; k++) {
      float a = float(k) * 0.5236;
      vec2 d = vec2(cos(a), sin(a));
      vec4 t = texture2D(tPaint, vUv + flow * uTexel + d * 3.5 * uTexel);
      blur += t.rgb; ab += t.a;
      grad += d * (luma(t.rgb) + t.a * 0.3);
    }
    blur /= 12.0; ab /= 12.0;
    float edge = clamp(length(c.rgb - blur) * 4.0, 0.0, 1.0);
    vec3 col = c.rgb;
    // Cheerful pigment: more saturation, warm shift by day, a touch of ultramarine in the shadows.
    float l = luma(col);
    col = mix(vec3(l), col, uSat);
    col *= mix(vec3(1.0), vec3(1.06, 1.0, 0.9), uWarm * (1.0 - uNight));
    col = mix(col, col * vec3(0.82, 0.9, 1.18), (1.0 - smoothstep(0.02, 0.25, l)) * 0.6);
    // Transparent washes: lighten towards the paper (watercolour never reaches full saturation).
    col = mix(col, uPaperColor, 0.12 * (1.0 - uNight));
    // Brush strokes: streaks laid along the forms (perpendicular to the local gradient),
    // a default diagonal hand where the wash is flat.
    vec2 dir = length(grad) > 0.02 ? normalize(vec2(-grad.y, grad.x)) : normalize(vec2(0.8, 0.6));
    dir = normalize(mix(normalize(vec2(0.8, 0.6)), dir, smoothstep(0.02, 0.15, length(grad))));
    vec2 q = vec2(dot(px, dir), dot(px, vec2(-dir.y, dir.x)));
    float stroke = vnoise(vec2(q.x / 16.0, q.y / 2.2)) * 0.65 + vnoise(vec2(q.x / 40.0, q.y / 5.0)) * 0.35;
    col *= 1.0 + (stroke - 0.5) * uStroke;
    // Lighter, transparent washes by day (paper glows through the pigment).
    col = mix(col, 1.0 - (1.0 - col) * 0.82, uWash * (1.0 - uNight));
    // Edge darkening, multiplicative like real pigment.
    col *= 1.0 - uEdge * edge * (0.55 + 0.45 * vnoise(px / 6.0));
    // Granulation: pigment settles into the paper's pits, stronger where the wash is dark.
    float grainHi = vnoise(px / 1.6) * 0.5 + vnoise(px / 3.1) * 0.5;
    float paper = fbm(px / 22.0);
    float gran = (grainHi - 0.5) * uGrain * (0.4 + (1.0 - l) * 0.9) + (paper - 0.5) * uGrain * 0.6;
    col *= 1.0 + gran;
    // Silhouette: ragged, wet edge with a darker tide line where the wash dried.
    float wet = (fbm(px / 18.0 + uBoil) - 0.5) * 0.55;
    float a = smoothstep(0.30, 0.62, c.a + wet);
    float tide = smoothstep(0.30, 0.45, c.a + wet) - smoothstep(0.45, 0.75, c.a + wet);
    col *= 1.0 - 0.35 * tide * uEdge;
    // Paper texture visible through the paint and around it.
    vec3 sheet = uPaperColor * (1.0 + (paper - 0.5) * 0.08 + (grainHi - 0.5) * 0.04);
    vec3 outc = mix(sheet, col, a);
    float outA = mix(uPaper, 1.0, a);
    gl_FragColor = vec4(outc, outA);
    #include <colorspace_fragment>
    gl_FragColor.rgb *= gl_FragColor.a;
  }
`;

export type Watercolor = {
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  setSize(w: number, h: number): void;
  setNight(n: number): void;
  dispose(): void;
  uniforms: Record<string, THREE.IUniform>;
};

export function watercolorRequested(): boolean {
  return new URLSearchParams(location.search).has('wc');
}

export function createWatercolor(renderer: THREE.WebGLRenderer, opts: { paper?: boolean } = {}): Watercolor {
  const rtOpts = { type: THREE.HalfFloatType, depthBuffer: true, samples: 4 } as const;
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, rtOpts);
  const paintRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const texel = new THREE.Vector2(1, 1);
  const boil = { value: 0 };

  const kuwahara = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: KUWAHARA_FRAGMENT,
    uniforms: {
      tScene: { value: sceneRT.texture },
      uTexel: { value: texel },
      uRadius: { value: 4 },
      uWobble: { value: 3.0 },
      uBoil: boil,
    },
    depthTest: false, depthWrite: false,
  });
  const paint = new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: PAINT_FRAGMENT,
    uniforms: {
      tPaint: { value: paintRT.texture },
      uTexel: { value: texel },
      uEdge: { value: 0.5 },
      uGrain: { value: 0.22 },
      uPaper: { value: opts.paper ? 1 : 0 },
      uBleed: { value: 2.5 },
      uWarm: { value: 1 },
      uSat: { value: 1.3 },
      uStroke: { value: 0.28 },
      uWash: { value: 0.55 },
      uNight: { value: 0 },
      uBoil: boil,
      uPaperColor: { value: new THREE.Color(0xf6efe2) },
    },
    depthTest: false, depthWrite: false, transparent: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), kuwahara);
  quad.frustumCulled = false;
  const post = new THREE.Scene();
  post.add(quad);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const dayPaper = new THREE.Color(0xf6efe2), nightPaper = new THREE.Color(0x1b2140);
  let lastBoil = 0;

  return {
    uniforms: { ...kuwahara.uniforms, ...paint.uniforms },
    render(scene, camera) {
      // Hand-drawn "boil": the wobble pattern jumps a few times a second, like redrawn frames.
      const now = performance.now();
      if (now - lastBoil > 280) { boil.value = (boil.value + 1) % 7; lastBoil = now; }
      const prevTarget = renderer.getRenderTarget();
      renderer.setRenderTarget(sceneRT);
      renderer.clear();
      renderer.render(scene, camera);
      quad.material = kuwahara;
      renderer.setRenderTarget(paintRT);
      renderer.render(post, postCam);
      quad.material = paint;
      renderer.setRenderTarget(prevTarget);
      renderer.render(post, postCam);
    },
    setSize(w, h) {
      sceneRT.setSize(w, h);
      paintRT.setSize(w, h);
      texel.set(1 / w, 1 / h);
    },
    setNight(n) {
      paint.uniforms.uNight.value = n;
      (paint.uniforms.uPaperColor.value as THREE.Color).copy(dayPaper).lerp(nightPaper, n);
    },
    dispose() {
      sceneRT.dispose(); paintRT.dispose(); kuwahara.dispose(); paint.dispose(); quad.geometry.dispose();
    },
  };
}
