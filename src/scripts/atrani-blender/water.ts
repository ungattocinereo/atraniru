import * as THREE from 'three';
import type { Manifest } from './load';
import { EDGE_GLSL, GLINT_GLSL, createSharedUniforms, cutFadeAt, type SharedUniforms } from './materials';
import type { Layer, SceneContext } from './scene';

// ---------------------------------------------------------------------------------------------
// Shore map: rendered once at start, from above, over the `terrain` and `shore` nodes.
// R = signed distance to the coastline, -8..+24 m (negative inland), for the foam and the
//     water mask; G = distance to land 0..256 m, for the turquoise-to-blue gradient;
// B = warm glow of the waterfront lamps (night reflections), 0..1;
// A = 1 - density of faded land nearby (the terrain's cut fade, blurred over ~60 m):
//     the sea along a fading coast fades with it instead of ending in a line.
// ---------------------------------------------------------------------------------------------

export type ShoreMap = {
  texture: THREE.DataTexture;
  // Terrain height (R, half float, metres; eroded 2.5 m), same region: clips buried parts of houses.
  ground: THREE.DataTexture;
  // minX, maxZ, sizeX, sizeZ of the baked rectangle in world metres (uv = ((x-minX)/sizeX, (maxZ-z)/sizeZ)).
  region: THREE.Vector4;
  // Signed distance to the coast at a world point (negative on land); 256 out at sea.
  distance(x: number, z: number): number;
  // Height of the ground (terrain/shore) under a point; -Infinity where there is none (open sea).
  height(x: number, z: number): number;
  dispose(): void;
};

const SIGNED_MIN = -8, SIGNED_RANGE = 32, FAR_RANGE = 256;
const H_MIN = -4, H_RANGE = 516; // encoded height range, metres (16 bits: 8 mm steps)

const bakeVertex = /* glsl */ `
  varying float vY;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vY = w.y;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const bakeFragment = /* glsl */ `
  uniform float uSea;
  varying float vY;
  void main() {
    float h = clamp((vY - (${H_MIN.toFixed(1)})) / ${H_RANGE.toFixed(1)}, 0.0, 1.0) * 255.0;
    gl_FragColor = vec4(step(uSea, vY), floor(h) / 255.0, fract(h), 1.0);
  }
`;

// Exact Euclidean distance transform (Felzenszwalb & Huttenlocher), squared distances in pixels.
function edt(grid: Float32Array, w: number, h: number): Float32Array {
  const INF = 1e20;
  const n = Math.max(w, h);
  const f = new Float32Array(n), d = new Float32Array(n), z = new Float32Array(n + 1);
  const v = new Int32Array(n);
  const out = new Float32Array(grid);
  const pass = (len: number) => {
    let k = 0;
    v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < len; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  };
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = out[y * w + x];
    pass(h);
    for (let y = 0; y < h; y++) out[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = out[y * w + x];
    pass(w);
    for (let x = 0; x < w; x++) out[y * w + x] = d[x];
  }
  return out;
}

function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  const norm = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc * norm;
      acc += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc * norm;
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

export function bakeShore(renderer: THREE.WebGLRenderer, town: THREE.Object3D, manifest: Manifest, width = 1024): ShoreMap {
  const started = performance.now();
  const { min, max } = manifest.bounds;
  // The whole width of the slab; from 300 m inland of the beach to 60 m beyond the front cut.
  const minX = min[0], maxX = max[0], minZ = -300, maxZ = max[2] + 60;
  const sizeX = maxX - minX, sizeZ = maxZ - minZ;
  const w = width, h = Math.round(width * sizeZ / sizeX);
  const px = sizeX / w; // metres per pixel (square pixels)

  const camera = new THREE.OrthographicCamera(-sizeX / 2, sizeX / 2, sizeZ / 2, -sizeZ / 2, 1, 1200);
  camera.position.set((minX + maxX) / 2, 600, (minZ + maxZ) / 2);
  camera.up.set(0, 0, -1); // screen up = -z, screen right = +x
  camera.lookAt((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  camera.updateMatrixWorld();

  const target = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const mat = new THREE.ShaderMaterial({
    vertexShader: bakeVertex, fragmentShader: bakeFragment,
    uniforms: { uSea: { value: manifest.seaLevel } }, side: THREE.DoubleSide,
  });
  // Only the ground counts: swap materials of terrain/shore, hide the rest.
  town.updateMatrixWorld(true);
  const hidden: THREE.Object3D[] = [];
  const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
  for (const child of town.children) {
    if (child.name !== 'terrain' && child.name !== 'shore') {
      if (child.visible) { child.visible = false; hidden.push(child); }
      continue;
    }
    child.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { swapped.push([m, m.material]); m.material = mat; }
    });
  }
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 1); // nothing there = sea, deeper than H_MIN
  renderer.clear();
  renderer.render(town, camera);
  const pixels = new Uint8Array(w * h * 4);
  renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
  // Second pass, terrain only: the ground under the houses (for clipping their buried parts).
  const shoreNode = town.getObjectByName('shore');
  if (shoreNode) shoreNode.visible = false;
  renderer.clear();
  renderer.render(town, camera);
  const terrainPixels = new Uint8Array(w * h * 4);
  renderer.readRenderTargetPixels(target, 0, 0, w, h, terrainPixels);
  if (shoreNode) shoreNode.visible = true;
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClear, prevAlpha);
  for (const [m, original] of swapped) m.material = original;
  for (const o of hidden) o.visible = true;
  target.dispose();
  mat.dispose();

  // Pixels come bottom row first; screen bottom = +z (camera up is -z), so row 0 = maxZ (front).
  const n = w * h;
  const land = new Uint8Array(n);
  const ground = new Float32Array(n);
  for (let j = 0; j < h; j++) {
    const row = j;
    for (let i = 0; i < w; i++) {
      const s = (j * w + i) * 4, o = row * w + i;
      land[o] = pixels[s] > 127 ? 1 : 0;
      const enc = (pixels[s + 1] + pixels[s + 2] / 255) / 255;
      ground[o] = pixels[s + 1] === 0 && pixels[s + 2] === 0 && !land[o] ? -Infinity : H_MIN + enc * H_RANGE;
    }
  }
  // In front of the terrain's front cut there is no geometry, but the land does not end there:
  // carry the last row of land forward, so no sea appears in front of the cut (it fades out instead).
  const cutRow = Math.min(h - 1, Math.ceil((maxZ - (max[2] - 2)) / px));
  for (let row = 0; row < cutRow; row++) {
    for (let i = 0; i < w; i++) if (land[cutRow * w + i]) land[row * w + i] = 1;
  }
  const toLand = new Float32Array(n), toWater = new Float32Array(n);
  for (let o = 0; o < n; o++) { toLand[o] = land[o] ? 0 : 1e20; toWater[o] = land[o] ? 1e20 : 0; }
  const dLand = edt(toLand, w, h), dWater = edt(toWater, w, h);
  const signed = new Float32Array(n);
  for (let o = 0; o < n; o++) {
    // Pixel centres: half a pixel puts the coastline between land and water pixels.
    signed[o] = land[o] ? -(Math.sqrt(dWater[o]) - 0.5) * px : (Math.sqrt(dLand[o]) - 0.5) * px;
  }

  // Waterfront lamps: splat the low lamps near the water, blur ~ 16 m, normalise over the water.
  const glowRaw = new Float32Array(n);
  const lamps = town.getObjectByName('lamps');
  const v = new THREE.Vector3();
  let splats = 0;
  lamps?.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.getAttribute('position');
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld);
      if (v.y > 22) continue;
      const i = Math.floor((v.x - minX) / px), row = Math.floor((maxZ - v.z) / px);
      if (i < 0 || i >= w || row < 0 || row >= h) continue;
      const sd = signed[row * w + i];
      if (sd < -70 || sd > 6) continue;
      glowRaw[row * w + i] += 1;
      splats++;
    }
  });
  const r = Math.max(1, Math.round(9 / px));
  let glow = boxBlur(boxBlur(boxBlur(glowRaw, w, h, r), w, h, r), w, h, r);
  let peak = 0;
  for (let o = 0; o < n; o++) if (signed[o] > 0 && glow[o] > peak) peak = glow[o];
  const glowScale = peak > 0 ? 1 / peak : 0;

  // Coast fade: average cut fade of the land around each pixel (land pixels only), over ~60 m,
  // so the sea next to a fading coast fades over a wide band, not in a step.
  const landA = new Float32Array(n), landW = new Float32Array(n);
  for (let row = 0; row < h; row++) {
    const z = maxZ - (row + 0.5) * px;
    for (let i = 0; i < w; i++) {
      const o = row * w + i;
      if (!land[o]) continue;
      landW[o] = 1;
      landA[o] = cutFadeAt(minX + (i + 0.5) * px, z, manifest.bounds);
    }
  }
  const cr = Math.max(1, Math.round(22 / px));
  const sumA = boxBlur(boxBlur(boxBlur(landA, w, h, cr), w, h, cr), w, h, cr);
  const sumW = boxBlur(boxBlur(boxBlur(landW, w, h, cr), w, h, cr), w, h, cr);

  const data = new Uint8Array(n * 4);
  for (let o = 0; o < n; o++) {
    const sd = signed[o];
    data[o * 4] = Math.round(255 * Math.min(1, Math.max(0, (sd - SIGNED_MIN) / SIGNED_RANGE)));
    data[o * 4 + 1] = Math.round(255 * Math.min(1, Math.max(0, sd / FAR_RANGE)));
    data[o * 4 + 2] = Math.round(255 * Math.sqrt(Math.min(1, glow[o] * glowScale)));
    // Density of faded land nearby (blurred land x (1 - fade)); a third of coverage = fully faded.
    data[o * 4 + 3] = Math.round(255 * Math.max(0, 1 - 3 * (sumW[o] - sumA[o])));
  }
  glow = new Float32Array(0);

  // Terrain height for clipping the buried parts of the houses. Eroded (min over 5 x 5 m) so
  // that a wall standing at the foot of a cliff is never clipped by the cliff top.
  const terrainH = new Float32Array(n);
  for (let o = 0; o < n; o++) {
    const s4 = o * 4;
    const hasGround = terrainPixels[s4 + 1] !== 0 || terrainPixels[s4 + 2] !== 0 || terrainPixels[s4] > 127;
    terrainH[o] = hasGround ? H_MIN + ((terrainPixels[s4 + 1] + terrainPixels[s4 + 2] / 255) / 255) * H_RANGE : -100;
  }
  const er = Math.max(1, Math.round(2.5 / px));
  const tmpH = new Float32Array(n), eroded = new Uint16Array(n);
  for (let row = 0; row < h; row++) {
    for (let i = 0; i < w; i++) {
      let m = Infinity;
      for (let k = Math.max(0, i - er); k <= Math.min(w - 1, i + er); k++) m = Math.min(m, terrainH[row * w + k]);
      tmpH[row * w + i] = m;
    }
  }
  for (let i = 0; i < w; i++) {
    for (let row = 0; row < h; row++) {
      let m = Infinity;
      for (let k = Math.max(0, row - er); k <= Math.min(h - 1, row + er); k++) m = Math.min(m, tmpH[k * w + i]);
      eroded[row * w + i] = THREE.DataUtils.toHalfFloat(m);
    }
  }
  const groundTexture = new THREE.DataTexture(eroded, w, h, THREE.RedFormat, THREE.HalfFloatType);
  groundTexture.colorSpace = THREE.NoColorSpace;
  groundTexture.flipY = false;
  groundTexture.wrapS = groundTexture.wrapT = THREE.ClampToEdgeWrapping;
  groundTexture.magFilter = groundTexture.minFilter = THREE.LinearFilter;
  groundTexture.generateMipmaps = false;
  groundTexture.needsUpdate = true;
  const texture = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.colorSpace = THREE.NoColorSpace;
  texture.flipY = false;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  const index = (x: number, z: number) => {
    const i = Math.floor((x - minX) / px), row = Math.floor((maxZ - z) / px);
    if (i < 0 || i >= w || row < 0 || row >= h) return -1;
    return row * w + i;
  };
  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  if (debug) debug.shore = { width: w, height: h, metresPerPixel: px, lampSplats: splats, bakeMs: Math.round(performance.now() - started) };
  return {
    texture,
    ground: groundTexture,
    region: new THREE.Vector4(minX, maxZ, sizeX, sizeZ),
    distance(x, z) { const o = index(x, z); return o < 0 ? FAR_RANGE : signed[o]; },
    height(x, z) { const o = index(x, z); return o < 0 ? -Infinity : ground[o]; },
    dispose() { texture.dispose(); groundTexture.dispose(); },
  };
}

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
  uniform sampler2D uShore;
  uniform vec4 uShoreRegion;
  uniform float uTime, uMix, uHasShore;
  uniform vec3 uShallowDay, uMidDay, uDeepDay, uFoamDay, uSkyDay;
  uniform vec3 uShallowNight, uMidNight, uDeepNight, uFoamNight, uSkyNight, uWarm;
  uniform vec4 uFlashPos[${FLASHES}];   // x, z, radius, strength
  uniform vec3 uFlashColor[${FLASHES}];
  // Shared glint uniforms and band functions (Task 8).
  ${GLINT_GLSL}
  uniform vec3 uMoonDir, uMoon;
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

    // Two slow, broad swells (wavelengths 70 m and 46 m): a gently tilted normal.
    vec2 d1 = normalize(vec2(0.35, 1.0)), d2 = normalize(vec2(-0.8, 0.6));
    float k1 = 6.2831853 / 70.0, k2 = 6.2831853 / 46.0;
    float a1 = dot(p, d1) * k1 - uTime * 0.55, a2 = dot(p, d2) * k2 - uTime * 0.42;
    // Far away (metres per pixel large) the swell would turn into stripes: let it calm down.
    float calm = 1.0 - smoothstep(0.8, 3.0, length(fwidth(p)));
    // The swell strength itself varies over ~100 m, so the two waves never read as parallel stripes.
    float swellAmp = 0.35 + 0.65 * noise(p * 0.011 + vec2(uTime * 0.012, 0.0));
    vec2 slope = (d1 * cos(a1) * 0.055 + d2 * cos(a2) * 0.04) * calm * swellAmp;
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 v = normalize(cameraPosition - vWorld);

    // Turquoise in the shallows, blue offshore.
    float tShallow = smoothstep(0.0, 22.0, dist);
    float tDeep = smoothstep(18.0, 170.0, dist);
    vec3 dayCol = mix(mix(uShallowDay, uMidDay, tShallow), uDeepDay, tDeep);
    vec3 nightCol = mix(mix(uShallowNight, uMidNight, tShallow), uDeepNight, tDeep);
    vec3 col = mix(dayCol, nightCol, uMix);

    // Broad shading: the swell tilts toward/away from a soft light from the back-left.
    float shade = dot(n, normalize(vec3(-0.35, 1.0, -0.55)));
    col *= 1.0 + (shade - 0.985) * 1.6;
    // Fresnel: grazing water picks up the sky (page background), softly.
    float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 4.0);
    col = mix(col, mix(uSkyDay, uSkyNight, uMix), fres * 0.55);

    // Night: warm reflections of the waterfront lamps, stretched toward the viewer.
    if (uMix > 0.01 && uHasShore > 0.5) {
      vec2 away = normalize(p - cameraPosition.xz);
      float g = 0.0;
      g += shoreAt(p).b * 0.26;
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
    }

    // Foam: a soft bright band 2-4 m wide at the coast that breathes with a 5 s period.
    float along = noise(p * 0.045);
    float breathe = 0.5 + 0.5 * sin(6.2831853 * (uTime / 5.0) + along * 2.4);
    float width = mix(2.0, 4.0, breathe) * mix(0.8, 1.15, noise(p * 0.11 + 7.0));
    float fw = fwidth(dist);
    float aa = fw * 1.2 + 0.25;
    float foam = 1.0 - smoothstep(width * 0.35, width + aa, dist);
    // A second, fainter line a little further out that comes and goes with the breathing.
    float wash = (1.0 - breathe) * 0.35;
    float off = mix(4.5, 7.0, breathe);
    foam = max(foam, wash * (1.0 - smoothstep(0.0, 1.2 + aa, abs(dist - off))));
    // Where the band would be thinner than a pixel or two, let it go instead of flickering.
    foam *= 1.0 - smoothstep(1.2, 3.5, fw);
    foam *= uHasShore;
    // Seen from above (45-60 deg) the band covers many pixels along the broken rocky coast and
    // reads heavy (Task 10): thin it out and soften it with the view elevation.
    foam *= mix(1.0, 0.55, smoothstep(0.55, 0.85, v.y));
    col = mix(col, mix(uFoamDay, uFoamNight, uMix), foam * mix(0.9, 0.55, uMix));

    // Fireworks: coloured spots that fade (water.flash).
    for (int i = 0; i < ${FLASHES}; i++) {
      vec4 f = uFlashPos[i];
      if (f.w > 0.001) {
        vec2 q = (p - f.xy) / f.z;
        col += uFlashColor[i] * f.w * exp(-dot(q, q));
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
    float inland = uHasShore > 0.5 ? smoothstep(-1.0, -3.5, signedD) : 0.0;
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
  const reduced = options.reducedMotion ?? false;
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
    uShoreRegion: { value: shore?.region ?? new THREE.Vector4(0, 0, 1, 1) },
    uHasShore: { value: shore ? 1 : 0 },
    uTime: { value: 0 },
    uMix: { value: 0 },
    // Day: clean turquoise at the beach to deep Tyrrhenian blue (a touch more saturated than life).
    uShallowDay: { value: srgb('#5fd3c6') },
    uMidDay: { value: srgb('#25b0b4') },
    uDeepDay: { value: srgb('#16769d') },
    uFoamDay: { value: srgb('#f4fbf8') },
    uSkyDay: { value: srgb('#cfe9ea') },
    // Night: dark cold blue, lighter and greener than the navy page, a faint band at the shore.
    uShallowNight: { value: srgb('#173a4d') },
    uMidNight: { value: srgb('#0f293f') },
    uDeepNight: { value: srgb('#0a1c31') },
    uFoamNight: { value: srgb('#56778f') },
    uSkyNight: { value: srgb('#122343') },
    uWarm: { value: new THREE.Color(1.0, 0.46, 0.12).multiplyScalar(0.75) },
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
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  const update = water.update;
  water.update = (dt, time) => {
    water.setMix(ctx.materials.shared.uMix.value);
    update(dt, time);
  };
  const dispose = water.dispose;
  water.dispose = () => { ctx.scene.remove(water.mesh); dispose(); };
  return water;
}
