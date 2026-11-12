// Local render scene of the Atrani hero picture. Opened by scripts/atrani-geo/bake.mjs in Google Chrome; never
// bundled into the site. `window.__atrani` is the whole interface: set a view, take a raster preview, an alpha matte
// or a path-traced frame.
import * as THREE from 'three/webgpu';
import { attribute, texture as textureNode, vec4, float } from 'three/tsl';
import { VIEW, cameraPosition } from '../../../src/lib/atrani/view.mjs';
import { sunAt } from '../../../src/lib/atrani/sun.mjs';
import { skyEquirect } from '../../../src/lib/atrani/sky.mjs';
import { generateRipples } from '../../../src/lib/atrani/texgen.mjs';
import { buildTown } from './town.js';
import { createMaterials, createTextures } from './materials.js';
import { applyNight, NIGHT } from './night.js';
import { createTracer } from './tracer.js';
import { finishFrame } from '../../../src/lib/atrani/post.mjs';

const params = new URLSearchParams(location.search);
const theme = params.get('theme') === 'night' ? 'night' : 'day';
const clay = params.has('clay');
const night = theme === 'night';
document.body.classList.toggle('night', night);
const log = document.getElementById('log');
const say = text => { log.textContent = text; };

async function boot() {
  const canvas = document.getElementById('view');
  // The path tracer keeps all vertices in one storage buffer: 0.75 M triangles need more than the default 128 MB binding.
  const renderer = new THREE.WebGPURenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance', requiredLimits: { maxStorageBufferBindingSize: 1 << 30, maxBufferSize: 1 << 30 } });
  await renderer.init();
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = night ? 1.0 : 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const t0 = performance.now();
  const textures = clay ? null : createTextures(1024);
  const materials = createMaterials({ clay, textures });
  if (!clay) {
    const ripples = generateRipples(512);
    const map = new THREE.DataTexture(ripples.normal, 512, 512, THREE.RGBAFormat);
    map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true;
    materials.water.normalMap = map; materials.water.normalScale.set(0.55, 0.55);
  }
  const town = buildTown({ night });
  const scene = new THREE.Scene();
  const figure = new THREE.Group();
  for (const mesh of town.B.meshes(materials)) { mesh.castShadow = true; mesh.receiveShadow = true; figure.add(mesh); }
  const water = new THREE.Mesh(town.shore.waterGeometry, materials.water);
  water.name = 'water'; water.receiveShadow = true;
  figure.add(water);
  scene.add(figure);
  const triangles = town.B.triangles() + town.shore.waterGeometry.getAttribute('position').count / 3;

  // ---- Light.
  const sun = sunAt();
  const sunLight = new THREE.DirectionalLight('#ffc48c', night ? 0 : 6.4);
  sunLight.position.set(60 + sun.dir[0] * 400, 20 + sun.dir[1] * 400, sun.dir[2] * 400);
  sunLight.target.position.set(60, 20, 0);
  sunLight.castShadow = !night;
  sunLight.shadow.mapSize.set(4096, 4096);
  Object.assign(sunLight.shadow.camera, { left: -130, right: 130, top: 90, bottom: -90, near: 100, far: 800 });
  sunLight.shadow.bias = -0.0006; sunLight.shadow.normalBias = 0.05;
  scene.add(sunLight, sunLight.target);
  const skyData = night
    ? (() => { const c = new THREE.Color(NIGHT.sky.color), k = NIGHT.sky.level / Math.max(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, 1e-4); return new Float32Array(64 * 32 * 4).map((_, i) => (i % 4 === 3 ? 1 : [c.r * k, c.g * k, c.b * k][i % 4])); })()
    : skyEquirect(256, 128, sun.dir, { turbidity: 2.6, level: 0.36, groundAlbedo: [0.22, 0.27, 0.32] });
  const sky = new THREE.DataTexture(skyData, night ? 64 : 256, night ? 32 : 128, THREE.RGBAFormat, THREE.FloatType);
  sky.mapping = THREE.EquirectangularReflectionMapping; sky.magFilter = THREE.LinearFilter; sky.minFilter = THREE.LinearFilter; sky.needsUpdate = true;
  scene.environment = sky;
  scene.background = null;
  const nightRig = night ? await applyNight(scene, materials, town) : null;

  const camera = new THREE.PerspectiveCamera(VIEW.vfovDeg, VIEW.wide.aspect, 20, 1500);
  let size = [1480, 800];
  function setView({ variant = 'wide', azimuthDeg = VIEW.azimuthDeg, width, height, pose = null }) {
    const orbit = VIEW[variant];
    size = [width ?? orbit.frame[0], height ?? orbit.frame[1]];
    renderer.setPixelRatio(1);
    renderer.setSize(size[0], size[1], false);
    canvas.style.width = `${size[0]}px`; canvas.style.height = `${size[1]}px`;
    camera.aspect = size[0] / size[1];
    if (pose) {
      // A solved photo pose: position, yaw / pitch / roll (degrees) and vertical field of view.
      camera.fov = pose.vfovDeg;
      camera.position.set(...pose.position);
      const yaw = pose.yawDeg * Math.PI / 180, pitch = pose.pitchDeg * Math.PI / 180;
      camera.up.set(0, 1, 0);
      camera.lookAt(pose.position[0] + Math.sin(yaw) * Math.cos(pitch), pose.position[1] + Math.sin(pitch), pose.position[2] - Math.cos(yaw) * Math.cos(pitch));
      camera.rotateZ(-(pose.rollDeg ?? 0) * Math.PI / 180);
    } else {
      camera.fov = VIEW.vfovDeg;
      camera.position.set(...cameraPosition(azimuthDeg, variant));
      camera.up.set(0, 1, 0);
      camera.lookAt(...orbit.center);
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }
  function raster() {
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }

  // ---- Alpha matte: everything opaque is white, the sea carries its edge fade; 2 × 2 supersampled.
  const matteSolid = new THREE.MeshBasicNodeMaterial({ color: '#ffffff' });
  const matteWater = new THREE.MeshBasicNodeMaterial({ color: '#ffffff', transparent: true, depthWrite: false });
  matteWater.opacityNode = attribute('fade', 'float');
  async function alpha() {
    const [w, h] = size, k = 2;
    const target = new THREE.RenderTarget(w * k, h * k, { samples: 4, type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace });
    const swapped = [];
    // The seabed only shows through the water, so it takes no part in the matte.
    figure.traverse(o => { if (o.isMesh) { swapped.push([o, o.material, o.visible]); o.material = o === water ? matteWater : matteSolid; if (o.name === 'seabed') o.visible = false; } });
    const tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.toneMapping = tone;
    for (const [o, m, v] of swapped) { o.material = m; o.visible = v; }
    const px = await renderer.readRenderTargetPixelsAsync(target, 0, 0, w * k, h * k);
    target.dispose();
    // Box-filter down; the red channel of white-on-transparent is coverage. Rows come bottom-up or top-down
    // depending on the backend, so the caller flips by `flipY`.
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += px[((y * k + j) * w * k + x * k + i) * 4 + 3];
      out[y * w + x] = Math.round(s / (k * k));
    }
    return out;
  }

  const tracer = createTracer(renderer, scene, camera, { night, say });

  /** Raster colour as linear floats, premultiplied by coverage — the quick stand-in for a traced frame. */
  async function rasterFloat() {
    const [w, h] = size;
    const target = new THREE.RenderTarget(w, h, { samples: 4, type: THREE.HalfFloatType, colorSpace: THREE.NoColorSpace });
    const tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.toneMapping = tone;
    const px = await renderer.readRenderTargetPixelsAsync(target, 0, 0, w, h);
    target.dispose();
    if (px instanceof Float32Array) return px;
    const out = new Float32Array(px.length);
    for (let i = 0; i < px.length; i++) out[i] = THREE.DataUtils.fromHalfFloat(px[i]);
    return out;
  }

  const LOOK = night ? { exposure: NIGHT.exposure, bloom: { threshold: 1.1, strength: 0.55, radius: 0.012 } } : { exposure: 0.6, bloom: { threshold: 2.4, strength: 0.1, radius: 0.01 } };
  /** One finished frame: straight-alpha sRGB RGBA posted to the bake sink under `name`. */
  async function bake({ name, variant, azimuthDeg, width, height, spp = 0, pose = null, exposure = null }) {
    setView({ variant, azimuthDeg, width, height, pose });
    const [w, h] = size;
    const matte = await alpha();
    let color, coverage = null, stats = { samples: 0, seconds: 0, denoised: false };
    if (spp > 0) {
      const traced = await tracer.trace(size, { spp });
      color = traced.color; stats = { samples: traced.samples, seconds: traced.seconds, denoised: traced.denoised };
      coverage = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) coverage[i] = traced.raw[i * 4 + 3];
    } else {
      color = await rasterFloat();
    }
    const rgba = finishFrame({ width: w, height: h, color, coverage, matte, exposure: exposure ?? LOOK.exposure, bloom: LOOK.bloom });
    if (name) await fetch(`/__sink?name=${encodeURIComponent(name)}`, { method: 'POST', body: rgba });
    return { width: w, height: h, ...stats };
  }

  setView({ variant: params.get('variant') === 'narrow' ? 'narrow' : 'wide', azimuthDeg: params.has('az') ? Number(params.get('az')) : VIEW.azimuthDeg, width: params.has('w') ? Number(params.get('w')) : undefined, height: params.has('h') ? Number(params.get('h')) : undefined });
  raster();
  say(`${theme}${clay ? ' clay' : ''} · ${Math.round(triangles / 1000)}k triangles · built in ${Math.round(performance.now() - t0)} ms`);

  return {
    theme, clay, triangles, size: () => size.slice(),
    anchors: () => ({ ...town.anchors }),
    setView, raster, alpha, bake,
    pick: (nx, ny) => { const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(nx * 2 - 1, 1 - ny * 2), camera); const hit = rc.intersectObjects(figure.children, false)[0]; return hit ? { name: hit.object.name, point: hit.point.toArray().map(v => Math.round(v * 10) / 10) } : null; },
    trace: options => tracer.trace(size, options),
    sun, nightRig,
    scene, camera, renderer, town,
  };
}

window.__atraniReady = boot().then(api => { window.__atrani = api; return true; }).catch(error => { console.error(error); say(String(error?.stack ?? error)); window.__atraniError = String(error?.stack ?? error); throw error; });
void textureNode; void vec4; void float;
