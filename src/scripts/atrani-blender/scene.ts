import * as THREE from 'three';
import { createClock } from './clock';
import { loadLight, loadManifest, loadTown, type Manifest } from './load';
import { createControls } from './controls';
import { createDayNight } from './daynight';
import { fitTown, heroPose, type Vec3 } from './framing';
import { createOrbit, position, type Limits, type Orbit } from './orbit';
import { applyTownMaterials, configureEdges, createTownMaterials, setAtlas, type TownMaterials } from './materials';
import { createWaterLayer, type ShoreMap, type Water } from './water';
import { createBoats, createCloudLayer, createGullLayer } from './life';
import { createFireworksLayer } from './fireworks';
import { createSunGlint } from './sunglint';

export type Layer = {
  update(dt: number, time: number): void;
  dispose(): void;
  // A layer that returns false lets the loop go idle (default: always animating).
  // 'low' = needs frames, but 30 fps is enough (only blinking lamps, say).
  active?(): boolean | 'low';
};

// Everything later layers (controls, theme, water, glint, life) need from the scene.
export type SceneContext = {
  viewport: HTMLElement;
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  town: THREE.Group;
  manifest: Manifest;
  materials: TownMaterials;
  small: boolean;
  signal: AbortSignal;
  // Camera rig: azimuth 0 of the orbit is the hero view, so the real azimuth about +Z is
  // baseAzimuth + orbit.azimuth; polar is the real elevation above the horizon.
  orbit: Orbit;
  limits: Limits;
  baseAzimuth: number;
  // Night atlas loaded before the first frame when the page opens in the dark theme.
  nightAtlas?: { near: THREE.Texture; far: THREE.Texture };
  // Ask for one more frame after a change.
  wake(): void;
  // Set by the water layer (Task 7): the plane (flash() for fireworks) and the shore map baked at start.
  water?: Water;
  shore?: ShoreMap;
};

export type LayerFactory = (ctx: SceneContext) => Layer | Promise<Layer>;

// Tasks 5-9 append their layer factories here.
const layerFactories: LayerFactory[] = [
  ctx => createControls(
    ctx.viewport, ctx.orbit, ctx.limits,
    matchMedia('(prefers-reduced-motion: reduce)').matches, ctx.wake, ctx.signal,
  ),
  createDayNight,
  createWaterLayer,
  ctx => createBoats(ctx.town, matchMedia('(prefers-reduced-motion: reduce)').matches, ctx.shore, ctx.manifest.seaLevel),
  createSunGlint,
  createGullLayer,
  createCloudLayer,
  createFireworksLayer,
];

type State = 'loading' | 'starting' | 'ready' | 'fallback';
const DEG = Math.PI / 180;

export async function mount(viewport: HTMLElement): Promise<() => void> {
  const canvas = viewport.querySelector<HTMLCanvasElement>('canvas[data-blender-canvas]');
  if (!canvas) throw new Error('canvas[data-blender-canvas] is missing');
  const events = new AbortController();
  const { signal } = events;
  const small = innerWidth < 768;
  const debug = { state: 'starting' as State, drawCalls: 0, triangles: 0, fps: 0, time: 0, azimuth: 0, polar: 0 };
  (window as unknown as { __atraniBlender: typeof debug }).__atraniBlender = debug;
  const setState = (s: State) => { debug.state = s; viewport.dataset.state = s; };

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(25, 1.8, 5, 3000);
  const clock = createClock();
  const layers: Layer[] = [];
  let materials: TownMaterials | undefined;
  let town: THREE.Group | undefined;
  let frame = 0, lowRate = false, lastRender = 0, dirty = true, visible = true, disposed = false, lastNow = 0;
  let baseFov = 25;
  let rig: { focus: Vec3; baseAzimuth: number; polar: number; pivot: Vec3; distance: number; heroDistance: number; key: string } | undefined;
  let orbit: Orbit | undefined;

  // The hero distance depends on the aspect ratio only (Task 10: the town spans ~63 % of a wide
  // stage, nearly the whole width of a phone). Every other view keeps the town centred and never
  // comes closer than that; it moves back only where the town would leave the frame (from above).
  function refit() {
    if (!rig) return;
    const fit = fitTown({
      focus: rig.focus, azimuth: rig.baseAzimuth, polar: rig.polar,
      fovDeg: baseFov, aspect: camera.aspect,
    });
    rig.heroDistance = fit.distance;
    rig.key = '';
    frameView();
  }

  function frameView() {
    if (!rig || !orbit) return;
    const key = `${orbit.azimuth.toFixed(5)} ${orbit.polar.toFixed(5)} ${camera.aspect.toFixed(4)}`;
    if (key === rig.key) return;
    rig.key = key;
    const fit = fitTown({
      focus: rig.focus, azimuth: rig.baseAzimuth + orbit.azimuth, polar: orbit.polar,
      fovDeg: baseFov, aspect: camera.aspect, minDistance: rig.heroDistance,
    });
    rig.pivot = fit.pivot;
    rig.distance = fit.distance;
  }

  function placeCamera() {
    if (!rig || !orbit) return;
    frameView();
    const [x, y, z] = position({ ...orbit, azimuth: orbit.azimuth + rig.baseAzimuth }, rig.pivot, rig.distance);
    camera.position.set(x, y, z);
    camera.lookAt(rig.pivot[0], rig.pivot[1], rig.pivot[2]);
    debug.azimuth = orbit.azimuth / DEG;
    debug.polar = orbit.polar / DEG;
  }

  function resize() {
    const w = viewport.clientWidth, h = viewport.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(3_200_000 / (w * h))));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
    refit();
    placeCamera();
    wake();
  }

  function wake() {
    dirty = true;
    if (!frame && visible && !disposed) frame = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    frame = 0;
    if (disposed) return;
    // Only low-rate layers want frames: keep to about 30 fps.
    if (lowRate && !dirty && now - lastRender < 30) { frame = requestAnimationFrame(tick); return; }
    lastRender = now;
    const dt = clock.tick(now);
    for (const l of layers) l.update(dt, clock.time);
    placeCamera();
    renderer.render(scene, camera);
    dirty = false;
    debug.time = clock.time;
    debug.drawCalls = renderer.info.render.calls;
    debug.triangles = renderer.info.render.triangles;
    if (lastNow && now > lastNow) debug.fps = debug.fps ? debug.fps * 0.9 + (1000 / (now - lastNow)) * 0.1 : 1000 / (now - lastNow);
    lastNow = now;
    if (debug.state === 'starting') setState('ready');
    const wants = layers.map(l => l.active?.() ?? true);
    lowRate = !dirty && !wants.includes(true) && wants.includes('low');
    // wake() marks the frame dirty, which would defeat the low rate: schedule directly.
    if (dirty) wake();
    else if (wants.some(Boolean) && !frame && visible && !disposed) frame = requestAnimationFrame(tick);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    events.abort();
    for (const l of layers.splice(0)) l.dispose();
    scene.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    if (materials) {
      for (const mat of [materials.near, materials.far, materials.flat, materials.glass, materials.lamps, materials.terrainDepth]) {
        for (const u of Object.values(mat.uniforms)) if ((u.value as THREE.Texture | null)?.isTexture) (u.value as THREE.Texture).dispose();
        mat.dispose();
      }
    }
    renderer.dispose();
    renderer.forceContextLoss();
  }

  function fail() {
    cancelAnimationFrame(frame);
    frame = 0;
    setState('fallback');
    dispose();
  }

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fail(); }, { signal });
  new ResizeObserver(resize).observe(viewport);
  const io = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible && !document.hidden) { clock.resume(performance.now()); wake(); }
    else {
      clock.pause();
      // The very first frame is always drawn, so the poster can hand over to the canvas.
      if (debug.state !== 'starting') { cancelAnimationFrame(frame); frame = 0; }
    }
  });
  io.observe(viewport);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { clock.pause(); cancelAnimationFrame(frame); frame = 0; }
    else if (visible) { clock.resume(performance.now()); wake(); }
  }, { signal });
  signal.addEventListener('abort', () => io.disconnect());

  try {
    // Opened in the dark theme: the night atlas comes before the first frame, so there is no day flash.
    const startDark = document.documentElement.dataset.theme === 'dark';
    const [manifest, loaded, day, nightAtlas] = await Promise.all([
      loadManifest(), loadTown(), loadLight('day', small),
      startDark ? loadLight('night', small).catch(() => undefined) : undefined,
    ]);
    if (disposed) return () => {};
    baseFov = manifest.heroCamera.fovDeg;
    const hero = heroPose(manifest.focus, manifest.heroCamera.position);
    const limits: Limits = {
      azimuth: [manifest.limits.azimuthDeg[0] * DEG, manifest.limits.azimuthDeg[1] * DEG],
      polar: [manifest.limits.polarDeg[0] * DEG, manifest.limits.polarDeg[1] * DEG],
    };
    orbit = createOrbit({ azimuth: 0, polar: hero.polar });
    // Check scripts jump straight to a view (degrees, azimuth relative to the hero view).
    (debug as typeof debug & { setView?: (a: number, p: number) => void }).setView = (a, p) => {
      if (!orbit) return;
      orbit.azimuth = a * DEG; orbit.polar = p * DEG; orbit.va = orbit.vp = 0;
      wake();
    };
    // Check scripts: where a world point lands on the canvas (0..1, origin top-left).
    (debug as typeof debug & { project?: (x: number, y: number, z: number) => [number, number] }).project = (x, y, z) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      return [(v.x + 1) / 2, (1 - v.y) / 2];
    };
    rig = { focus: manifest.focus, baseAzimuth: hero.azimuth, polar: hero.polar, pivot: manifest.focus, distance: hero.distance, heroDistance: hero.distance, key: '' };
    materials = createTownMaterials(manifest.lightScale, manifest.nightScale, manifest.seaLevel);
    setAtlas(materials, 'uDay', day);
    configureEdges(materials.shared, manifest);
    town = loaded;
    applyTownMaterials(town, materials);
    scene.add(town);
    const ctx: SceneContext = { viewport, canvas, renderer, scene, camera, town, manifest, materials, small, signal, orbit, limits, baseAzimuth: hero.azimuth, nightAtlas, wake };
    for (const make of layerFactories) layers.push(await make(ctx));
    if (disposed) return () => {};
    resize();
    // 'starting' flips to 'ready' after the first frame with the day atlas has been drawn.
    setState('starting');
    wake();
  } catch (error) {
    fail();
    throw error;
  }
  return dispose;
}
