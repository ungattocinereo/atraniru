import * as THREE from 'three';
import type { Manifest } from './load';
import { cutFadeAt } from './materials';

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
  // Local chart of the submerged bed beside the Dragone mouth, derived from the same shore bake.
  mouthBed: THREE.DataTexture;
  // minX, maxZ, sizeX, sizeZ of the baked rectangle in world metres (uv = ((x-minX)/sizeX, (maxZ-z)/sizeZ)).
  region: THREE.Vector4;
  // Signed distance to the coast at a world point (negative on land); 256 out at sea.
  distance(x: number, z: number): number;
  // Height of the ground (terrain/shore) under a point; -Infinity where there is none (open sea).
  height(x: number, z: number): number;
  dispose(): void;
};

export const SIGNED_MIN = -8, SIGNED_RANGE = 32, FAR_RANGE = 256;
export const MOUTH_BED = new THREE.Vector4(-24, 57, 38, 41); // min x/z and width/depth, metres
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
  // Only the ground counts: sample terrain and shore, then terrain alone.
  town.updateMatrixWorld(true);
  const hidden: THREE.Object3D[] = [];
  const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  const pixels = new Uint8Array(w * h * 4);
  const terrainPixels = new Uint8Array(w * h * 4);
  const shoreNode = town.getObjectByName('shore');
  const shoreWasVisible = shoreNode?.visible;
  try {
    for (const child of town.children) {
      if (child.name !== 'terrain' && child.name !== 'shore') {
        if (child.visible) { child.visible = false; hidden.push(child); }
        continue;
      }
      child.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) { swapped.push([mesh, mesh.material]); mesh.material = mat; }
      });
    }
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(town, camera);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
    if (shoreNode) shoreNode.visible = false;
    renderer.clear();
    renderer.render(town, camera);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, terrainPixels);
  } finally {
    if (shoreNode && shoreWasVisible !== undefined) shoreNode.visible = shoreWasVisible;
    for (const [mesh, original] of swapped) mesh.material = original;
    for (const object of hidden) object.visible = true;
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    target.dispose();
    mat.dispose();
  }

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
  // The depression beside the stream is part of the exported beach and sits below sea level.
  // Keep its bed coverage separate from open sea and from terrain that P6 may raise.
  const mouthW = Math.ceil(MOUTH_BED.z / px);
  const mouthH = Math.ceil(MOUTH_BED.w / px);
  const bed = new Uint8Array(mouthW * mouthH);
  for (let j = 0; j < mouthH; j++) {
    const z = MOUTH_BED.y + (j + 0.5) * MOUTH_BED.w / mouthH;
    const row = Math.floor((maxZ - z) / px);
    for (let i = 0; i < mouthW; i++) {
      const x = MOUTH_BED.x + (i + 0.5) * MOUTH_BED.z / mouthW;
      const h = ground[row * w + Math.floor((x - minX) / px)];
      if (Number.isFinite(h)) {
        // A fraction of a metre above the water makes coverage continuous across the raster
        // cells on the sloped bank. The actual land still occludes the plane by depth.
        const below = (manifest.seaLevel + 0.56 - h) / 0.78;
        bed[j * mouthW + i] = Math.round(255 * Math.min(1, Math.max(0, below)));
      }
    }
  }
  const mouthBed = new THREE.DataTexture(bed, mouthW, mouthH, THREE.RedFormat, THREE.UnsignedByteType);
  mouthBed.magFilter = mouthBed.minFilter = THREE.LinearFilter;
  mouthBed.needsUpdate = true;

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
    mouthBed,
    region: new THREE.Vector4(minX, maxZ, sizeX, sizeZ),
    distance(x, z) { const o = index(x, z); return o < 0 ? FAR_RANGE : signed[o]; },
    height(x, z) { const o = index(x, z); return o < 0 ? -Infinity : ground[o]; },
    dispose() { texture.dispose(); groundTexture.dispose(); mouthBed.dispose(); },
  };
}
