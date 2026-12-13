import * as THREE from 'three';
import { createClock } from './clock';
import { disposeAtlas, loadLight, loadManifest, loadTown, type LightAtlas, type Manifest } from './load';
import { createControls, type CamState } from './controls';
import { JP_ZOOM_LEVELS, PAN_LIMITS, PAN_UNIT, ZOOM_LEVELS, createZoom, pathOffset, zoomValue } from './camrig';
import { createDayNight } from './daynight';
import { fitStart, rigPlacement, ZOOM_LIFT, START_VIEW, VIEW_LIMITS, type Vec3 } from './framing';
import { createPace } from './pace';
import { createOrbit, type Limits, type Orbit } from './orbit';
import { applyTownMaterials, configureEdges, createTownMaterials, setAtlas, type TownMaterials } from './materials';
import { createWaterLayer, type ShoreMap, type Water } from './water';
import { createBoats, createCloudLayer, createGullLayer } from './life';
import { createFireworksLayer } from './fireworks';
import { SUN_GLINT_ENABLED, createMoonPath, createSunGlint } from './sunglint';
import { createSurface, type Surface } from './surface';
import { createTrafficLayer } from './traffic';
import { createSeaTrafficLayer } from './seatraffic';
import { createWatercolor, type Watercolor } from './watercolor';
import { createWatercolorA, PAINTED_VIEW, type Mountain } from './watercolor-a';
import { setJpView } from './watercolor-jp';
import { createJpLayer } from './jp';

export type Layer = {
  update(dt: number, time: number): void;
  dispose(): void;
  setReducedMotion?(reduced: boolean): void;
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
  motion: { reduced: boolean };
  // `?wc=a`: the layers are drawn on a watercolour sheet.
  painted?: boolean;
  // Which sheet: 'a' the watercolour, 'jp' ink and wash (`?wc=jp`, watercolor-jp.ts). Undefined without a sheet.
  style?: 'a' | 'jp';
  signal: AbortSignal;
  // Camera rig: azimuth 0 of the orbit is the start view (framing.ts START_VIEW), so the real azimuth about +Z is
  // baseAzimuth + orbit.azimuth; polar is the real elevation above the horizon.
  orbit: Orbit;
  limits: Limits;
  baseAzimuth: number;
  // Camera rig of round 3: pan along the town, zoom level, and what the camera looks at now.
  cam: CamState;
  view: { pivot: THREE.Vector3; distance: number; frameWidth: number; azimuth: number; zoom: number };
  // Night atlas loaded before the first frame when the page opens in the dark theme.
  nightAtlas?: LightAtlas;
  // Ask for one more frame after a change.
  wake(): void;
  // Set by the water layer (Task 7): the plane (flash() for fireworks) and the shore map baked at start.
  water?: Water;
  shore?: ShoreMap;
  // Vertical ray queries against the loaded model (road heights, gull perches).
  surface: Surface;
  // The boats that stay afloat in the bay (set by the boats layer): lanterns hang on them at night.
  moored?: THREE.Object3D[];
};

export type LayerFactory = (ctx: SceneContext) => Layer | Promise<Layer>;

// Tasks 5-9 append their layer factories here.
const layerFactories: LayerFactory[] = [
  ctx => createControls(
    ctx.viewport, ctx.cam, ctx.limits,
    ctx.motion.reduced, ctx.wake, ctx.signal,
  ),
  createDayNight,
  createWaterLayer,
  ctx => createBoats(ctx.town, ctx.motion.reduced, ctx.shore, ctx.manifest.seaLevel, (ctx.moored ??= [])),
  // Round 3: the moving sun glint is switched off (SUN_GLINT_ENABLED in sunglint.ts); only the still moon path of the night water remains.
  SUN_GLINT_ENABLED ? createSunGlint : createMoonPath,
  createTrafficLayer,
  createSeaTrafficLayer,
  createGullLayer,
  createCloudLayer,
  createFireworksLayer,
];

type State = 'loading' | 'starting' | 'ready' | 'fallback';
const DEG = Math.PI / 180;
const MIN_PIXEL_RATIO = 1.5;

export async function mount(viewport: HTMLElement, visit: AbortSignal): Promise<() => void> {
  const canvas = viewport.querySelector<HTMLCanvasElement>('canvas[data-blender-canvas]');
  if (!canvas) throw new Error('canvas[data-blender-canvas] is missing');
  const events = new AbortController();
  const { signal } = events;
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const motion = { reduced: motionQuery.matches };
  const startup = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
  const small = innerWidth < 768;
  const debug = { state: 'loading' as State, drawCalls: 0, triangles: 0, fps: 0, time: 0, azimuth: 0, polar: 0 };
  const instrumentation = window as unknown as { __atraniBlender?: typeof debug };
  instrumentation.__atraniBlender = debug;
  const setState = (s: State) => {
    debug.state = s;
    viewport.dataset.state = s;
    canvas.tabIndex = s === 'ready' ? 0 : -1;
    if (s === 'ready') canvas.removeAttribute('aria-hidden');
    else canvas.setAttribute('aria-hidden', 'true');
  };

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  // Count every draw in a presented frame, including a render started by a scene layer.
  renderer.info.autoReset = false;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  // Watercolour proof of concept (?wc, ?wc=paper): a post-processing pass over the same render.
  const wcParam = new URLSearchParams(location.search).get('wc') ?? 'a';
  // ?wc=a is the painted look with its own atlases (watercolor-a.ts).
  // &mt=full|paper|wash|line|soft is the mountain, soft by default; &fade=1|2|3 is the strength of soft, &tex=0|1|2 its texture.
  const option = (name: string) => new URLSearchParams(location.search).get(name) ?? undefined;
  // ?wc=jp is the same sheet in ink and wash, with its own start view (watercolor-jp.ts).
  const jp = wcParam === 'jp';
  setJpView(jp, START_VIEW, PAINTED_VIEW);
  const painted = wcParam === 'a' || jp ? createWatercolorA(renderer, option('mt') as Mountain | undefined, Number(option('fade')) || 2, Number(option('tex') ?? 2), jp) : undefined;
  const watercolor: Watercolor | undefined = painted ?? (wcParam !== 'photo' ? createWatercolor(renderer, { paper: wcParam === 'paper', ink: wcParam === 'ink' }) : undefined);
  if (watercolor) (window as unknown as { __atraniWatercolor?: Watercolor }).__atraniWatercolor = watercolor;
  const camera = new THREE.PerspectiveCamera(START_VIEW.fovDeg, 1.8, 40, 4000);
  const clock = createClock();
  const pace = createPace();
  let motionTime = 0;
  const layers: Layer[] = [];
  let materials: TownMaterials | undefined;
  let town: THREE.Group | undefined;
  let frame = 0, lowRate = false, lastRender = 0, dirty = true, visible = false, disposed = false, lastNow = 0;
  let initialized = false, prewarmed = false;
  let contextLost = false;
  let dayAtlas: LightAtlas | undefined;
  let earlyNightAtlas: LightAtlas | undefined;
  let baseFov = START_VIEW.fovDeg;
  // The camera rig (round 3). One distance for every azimuth, elevation and travel position: it only
  // depends on the aspect ratio (the town spans a fixed share of the canvas at the start view) and on
  // the zoom level. The pivot moves along the pan path; turning orbits about it, so the town stays centred.
  let rig: { pivot0: Vector3Like; distance0: number; baseAzimuth: number } | undefined;
  type Vector3Like = Vec3;
  let orbit: Orbit | undefined;
  let cam: CamState | undefined;
  const view = { pivot: new THREE.Vector3(), distance: 0, frameWidth: 0, azimuth: 0, zoom: 1 };
  // Check scripts can override the fit parameters to explore start views (not used by the page).
  const fitParams: { wide: typeof START_VIEW.wide; phone: typeof START_VIEW.phone; seaZ: number } = { wide: { ...START_VIEW.wide }, phone: { ...START_VIEW.phone }, seaZ: 182 };

  let startPolar: number = START_VIEW.polarDeg;
  function refit() {
    if (!rig) return;
    const aspect = camera.aspect;
    const framing = aspect >= 1.3 ? fitParams.wide : fitParams.phone;
    // A cropped page composition can place the town and harbour above its overlay controls.
    // The standalone scene retains its authored frame at every screen size.
    const frameStyle = viewport.hasAttribute('data-custom-frame') ? getComputedStyle(viewport) : undefined;
    const fit = fitStart({
      azimuth: rig.baseAzimuth, polar: startPolar * DEG, fovDeg: baseFov, aspect,
      share: Number(frameStyle?.getPropertyValue('--blender-town-share').trim() || framing.share),
      bottom: Number(frameStyle?.getPropertyValue('--blender-harbour-bottom').trim() || framing.bottom),
      sea: [[-50, 0, fitParams.seaZ], [36, 0, fitParams.seaZ]],
    });
    rig.pivot0 = fit.pivot;
    rig.distance0 = fit.distance;
  }

  // The bell tower stands left of the middle on a wide home page. The lens is shifted, not the camera, so the town still
  // turns about the tower and its perspective does not change.
  const wideHome = !!viewport.closest('[data-paper-scene="home"]');
  let shift = 0;
  function shiftFrame(k: number) {
    const to = (0.56 - PAINTED_VIEW.towerX) * k;
    if (to === shift) return;
    shift = to;
    const wide = camera.aspect * 1000;          // setViewOffset sets the aspect from these numbers
    if (to) camera.setViewOffset(wide, 1000, to * wide, 0, wide, 1000);
    else camera.clearViewOffset();
  }

  function placeCamera() {
    if (!rig || !orbit || !cam) return;
    const z = zoomValue(cam.zoom);
    const zoomMax = ZOOM_LEVELS[ZOOM_LEVELS.length - 1];
    let { pivot0, distance0 } = rig, q = cam.pan.azimuth, wideAz = 0;
    if (painted) {
      // From the whole town (the site's frame) to the bell tower between the first and the second zoom level.
      const near = ZOOM_LEVELS[PAINTED_VIEW.zoom], t = THREE.MathUtils.clamp(Math.log(z) / Math.log(near), 0, 1), k = t * t * (3 - 2 * t);
      const mix = THREE.MathUtils.lerp, off = pathOffset(PAINTED_VIEW.q), lift = ZOOM_LIFT * (near - 1) / (zoomMax - 1);
      const [px, py, pz] = PAINTED_VIEW.pivot;
      const tablet = THREE.MathUtils.smoothstep(camera.aspect, 0.5, 0.7); // a shorter portrait frame: the tower must clear the title
      const wide = wideHome ? THREE.MathUtils.smoothstep(camera.aspect, 1.12, 1.2) : 0;
      // One curve from a portrait screen through a square one to a wide one: a window dragged across never makes the town jump.
      const rise = mix(mix(-mix(PAINTED_VIEW.phoneDrop, PAINTED_VIEW.tabletDrop, tablet), PAINTED_VIEW.deskRise, THREE.MathUtils.smoothstep(camera.aspect, 0.9, 1)), PAINTED_VIEW.wideRise, wide);
      const close = Math.max(PAINTED_VIEW.distance, mix(PAINTED_VIEW.width, PAINTED_VIEW.tabletWidth, tablet) / (2 * Math.tan(baseFov * DEG / 2) * camera.aspect)) * mix(1, PAINTED_VIEW.wideStep * Math.min(1.5, Math.max(1, 1.8 / camera.aspect)), wide);
      pivot0 = [mix(pivot0[0], px - off[0], k), mix(pivot0[1], py - lift + rise, k), mix(pivot0[2], pz - off[2], k)];
      distance0 = mix(distance0, close * near, k);
      q = mix(START_VIEW.startQ, q, k);
      shiftFrame(k * wide);
      wideAz = PAINTED_VIEW.wideAzDeg * DEG * k * wide;
    }
    const { pivot, distance, azimuth, eye } = rigPlacement({
      pivot0, distance0, baseAzimuth: rig.baseAzimuth + wideAz, q, az: orbit.azimuth, pol: orbit.polar, zoom: z, zoomMax,
    });
    const [x, y, z2] = eye;
    camera.position.set(x, y, z2);
    camera.lookAt(pivot[0], pivot[1], pivot[2]);
    view.pivot.set(pivot[0], pivot[1], pivot[2]);
    view.distance = distance;
    view.frameWidth = 2 * distance * Math.tan((baseFov * Math.PI) / 360) * camera.aspect;
    view.azimuth = azimuth;
    view.zoom = z;
    debug.azimuth = orbit.azimuth / DEG;
    debug.polar = orbit.polar / DEG;
  }

  function resize() {
    const w = viewport.clientWidth, h = viewport.clientHeight;
    if (!w || !h) return;
    // Round 3: the camera moves by itself now, and thin geometry (railings, mullions) crawls on a 1x screen; a floor of
    // 1.5 (supersampling, still inside the 3.2 Mpx budget) calms it. Retina screens keep their own ratio.
    // The capture script asks for more pixels than a visitor gets.
    // The painted sheet costs twice a plain frame and has no hard edges: it gets fewer pixels, and fewer still on a slow device.
    // The sheet of ink and wash is made of thin lines and has no brush pass to pay for: it gets every pixel of a retina
    // window (up to 5.6 Mpx) and still steps down on a device that cannot keep the pace.
    const pixelBudget = (window as unknown as { __atraniPixels?: number }).__atraniPixels ?? (painted ? (jp ? 5_600_000 : 2_300_000) * pace.quality : 3_200_000);
    renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, MIN_PIXEL_RATIO), 2, Math.sqrt(pixelBudget / (w * h))));
    renderer.setSize(w, h, false);
    if (watercolor) { const b = renderer.getDrawingBufferSize(new THREE.Vector2()); watercolor.setSize(b.x, b.y); }
    camera.aspect = w / h;
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
    refit();
    placeCamera();
    wake();
  }

  function canRender() {
    return initialized && visible && !document.hidden && !contextLost && !disposed;
  }

  function wake() {
    dirty = true;
    if (!frame && canRender()) frame = requestAnimationFrame(tick);
  }

  // Frames of the load, of a theme switch and of a new size say nothing about the device: pace.ts does not judge them.
  const EVENING_GRACE_MS = 10_000, LOAD_GRACE_MS = 4000, RESIZE_GRACE_MS = 1500;
  const themeMoving = () => !!document.documentElement.dataset.themeTransition;
  const themeWatch = new MutationObserver(() => pace.hold(performance.now(), EVENING_GRACE_MS));
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  signal.addEventListener('abort', () => themeWatch.disconnect());

  function syncRendering() {
    if (canRender()) {
      pace.hold(performance.now(), initialized && debug.state === 'ready' ? RESIZE_GRACE_MS : LOAD_GRACE_MS);
      clock.resume(performance.now());
      wake();
    } else {
      clock.pause();
      cancelAnimationFrame(frame);
      frame = 0;
      lastNow = 0;
    }
  }

  function tick(now: number) {
    frame = 0;
    if (!canRender()) return;
    // On a 120 Hz screen every second refresh is drawn: an even 60 fps looks calmer than a rate that swings between the two.
    // Only low-rate layers want frames: keep to about 30 fps (a painted desktop scene does not slow down, the step would show).
    pace.refresh(now);
    const rest = lowRate && !dirty && (small || !painted) ? 30 : painted && pace.fast ? 13 : 0;
    if (now - lastRender < rest) { frame = requestAnimationFrame(tick); return; }
    // The size follows the pace of the device, but not while the evening falls, a zoom runs or the page was just resized.
    if (painted && pace.drawn(now - lastRender, now, !themeMoving())) resize();
    lastRender = now;
    dirty = false;
    const dt = clock.tick(now);
    if (!motion.reduced) motionTime += dt;
    try {
      for (const layer of layers) layer.update(dt, motionTime);
      placeCamera();
      renderer.info.reset();
      if (watercolor) {
        if (materials) watercolor.setNight(materials.shared.uMix.value, materials.shared.uLit.value);
        watercolor.render(scene, camera);
      } else renderer.render(scene, camera);
    } catch (error) {
      fail();
      console.error('Atrani scene could not render', error);
      return;
    }
    debug.time = clock.time;
    debug.drawCalls = renderer.info.render.calls;
    debug.triangles = renderer.info.render.triangles;
    if (lastNow && now > lastNow) debug.fps = debug.fps ? debug.fps * 0.9 + (1000 / (now - lastNow)) * 0.1 : 1000 / (now - lastNow);
    lastNow = now;
    if (debug.state === 'starting') setState('ready');
    // Once the first picture is up and the page is idle: build the programs of the night, so the first evening has no long frames.
    if (!prewarmed) {
      prewarmed = true;
      const warm = () => { if (disposed || contextLost) return; pace.hold(performance.now(), RESIZE_GRACE_MS); watercolor?.prewarm?.(scene, camera); };
      if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 2500 }); else setTimeout(warm, 1200);
    }
    const wants = layers.map(l => l.active?.() ?? true);
    lowRate = !dirty && !wants.includes(true) && wants.includes('low');
    // wake() marks the frame dirty, which would defeat the low rate: schedule directly.
    if (dirty) wake();
    else if (wants.some(Boolean) && !frame && canRender()) frame = requestAnimationFrame(tick);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    events.abort();
    for (const l of layers.splice(0)) l.dispose();
    if (town && !town.parent) disposeTownGeometry(town);
    if (dayAtlas) disposeAtlas(dayAtlas);
    if (earlyNightAtlas) disposeAtlas(earlyNightAtlas);
    scene.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    if (materials) {
      for (const mat of [materials.near, materials.far, materials.flat, materials.glass, materials.lamps]) {
        for (const u of Object.values(mat.uniforms)) if ((u.value as THREE.Texture | null)?.isTexture) (u.value as THREE.Texture).dispose();
        mat.dispose();
      }
    }
    watercolor?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    if (instrumentation.__atraniBlender === debug) {
      if (debug.state === 'fallback') {
        instrumentation.__atraniBlender = {
          state: 'fallback', drawCalls: 0, triangles: 0, fps: 0, time: debug.time,
          azimuth: debug.azimuth, polar: debug.polar,
        };
      } else {
        delete instrumentation.__atraniBlender;
      }
    }
  }

  function fail() {
    cancelAnimationFrame(frame);
    frame = 0;
    setState('fallback');
    dispose();
  }

  function disposeTownGeometry(group: THREE.Group) {
    group.traverse(o => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      const originals = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of originals) material.dispose();
    });
  }

  visit.addEventListener('abort', dispose, { once: true, signal });
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    contextLost = true;
    setState('fallback');
    syncRendering();
  }, { signal });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    setState('starting');
    resize();
    syncRendering();
  }, { signal });
  const ro = new ResizeObserver(() => { pace.hold(performance.now(), RESIZE_GRACE_MS); resize(); });
  ro.observe(viewport);
  const io = new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].isIntersecting;
    syncRendering();
  });
  io.observe(viewport);
  document.addEventListener('visibilitychange', syncRendering, { signal });
  motionQuery.addEventListener('change', event => {
    motion.reduced = event.matches;
    for (const layer of layers) layer.setReducedMotion?.(motion.reduced);
    wake();
  }, { signal });
  signal.addEventListener('abort', () => { io.disconnect(); ro.disconnect(); });

  try {
    // Keep the poster in the chosen theme until all assets for the first frame are ready.
    const startDark = document.documentElement.dataset.theme === 'dark';
    const manifestRequest = loadManifest(startup);
    const [manifest, loaded, day, nightAtlas, paintAtlas] = await Promise.all([
      manifestRequest,
      loadTown(startup).then(group => {
        if (startup.aborted) disposeTownGeometry(group);
        else town = group;
        startup.throwIfAborted();
        return group;
      }),
      manifestRequest.then(manifest => loadLight('day', small, startup, manifest)).then(atlas => {
        if (startup.aborted) disposeAtlas(atlas);
        else dayAtlas = atlas;
        startup.throwIfAborted();
        return atlas;
      }),
      startDark ? manifestRequest.then(manifest =>
        loadLight('night', small, startup, manifest),
      ).then(atlas => {
        if (startup.aborted) disposeAtlas(atlas);
        else earlyNightAtlas = atlas;
        startup.throwIfAborted();
        return atlas;
      }).catch(() => undefined) : undefined,
      painted ? manifestRequest.then(manifest => painted.load(small, startup, manifest)) : undefined,
    ]);
    startup.throwIfAborted();
    baseFov = START_VIEW.fovDeg;
    // The limits live in framing.ts (VIEW_LIMITS), not in the manifest: they are tuned for the close view
    // and the manifest is rebuilt by the model pipeline. Azimuth is relative to the start view.
    const limits: Limits = {
      azimuth: [VIEW_LIMITS.azimuthDeg[0] * DEG, VIEW_LIMITS.azimuthDeg[1] * DEG],
      polar: [VIEW_LIMITS.polarDeg[0] * DEG, VIEW_LIMITS.polarDeg[1] * DEG],
    };
    const baseAzimuth = START_VIEW.azimuthDeg * DEG;
    orbit = createOrbit({ azimuth: 0, polar: START_VIEW.polarDeg * DEG });
    cam = painted
      ? { orbit, pan: createOrbit({ azimuth: PAINTED_VIEW.q, polar: 0 }), zoom: createZoom(PAINTED_VIEW.zoom, jp ? JP_ZOOM_LEVELS : ZOOM_LEVELS), view, home: PAINTED_VIEW.zoom, path: (wideHome && innerWidth > 1.16 * innerHeight && PAINTED_VIEW.wideTravel) || PAINTED_VIEW.travel }
      : { orbit, pan: createOrbit({ azimuth: START_VIEW.startQ, polar: 0 }), zoom: createZoom(0), view };
    const dbg = debug as typeof debug & Record<string, unknown>;
    dbg.startPolar = START_VIEW.polarDeg;
    dbg.limits = { azimuthDeg: VIEW_LIMITS.azimuthDeg, polarDeg: VIEW_LIMITS.polarDeg, panQ: PAN_LIMITS, panUnit: PAN_UNIT };
    // Check scripts jump straight to a view (degrees, azimuth relative to the start view).
    dbg.setView = (a: number, p: number) => {
      if (!orbit) return;
      orbit.azimuth = a * DEG; orbit.polar = p * DEG; orbit.va = orbit.vp = 0;
      wake();
    };
    // Where the camera is and where the start view is (for the checks and the poster).
    dbg.rig = () => ({
      pivot: [view.pivot.x, view.pivot.y, view.pivot.z], distance: view.distance, distance0: rig?.distance0, zoom: view.zoom,
      q: cam?.pan.azimuth, azimuth: (orbit?.azimuth ?? 0) / DEG, absoluteAzimuth: view.azimuth / DEG, polar: (orbit?.polar ?? 0) / DEG,
      fov: baseFov, aspect: camera.aspect, startPivot: rig ? [rig.pivot0[0] + pathOffset(START_VIEW.startQ)[0], rig.pivot0[1], rig.pivot0[2] + pathOffset(START_VIEW.startQ)[2]] : null,
    });
    // Explore other start views from a check script: refit with other numbers, then place the camera.
    dbg.fit = (p: Record<string, unknown>) => {
      Object.assign(fitParams, p);
      if (typeof p.fovDeg === 'number') { baseFov = p.fovDeg; camera.fov = baseFov; camera.updateProjectionMatrix(); }
      if (typeof p.azimuthDeg === 'number' && rig) rig.baseAzimuth = p.azimuthDeg * DEG;
      if (typeof p.polarDeg === 'number' && orbit) { orbit.polar = p.polarDeg * DEG; startPolar = p.polarDeg; }
      refit(); wake();
    };
    // Check scripts try other numbers of the painted frame without a reload.
    dbg.painted = PAINTED_VIEW;
    // Check scripts: where a world point lands on the canvas (0..1, origin top-left).
    dbg.project = (x: number, y: number, z: number) => {
      camera.updateMatrixWorld();
      const v = new THREE.Vector3(x, y, z).project(camera);
      return [(v.x + 1) / 2, (1 - v.y) / 2];
    };
    rig = { pivot0: manifest.focus, distance0: 450, baseAzimuth };
    materials = createTownMaterials(manifest.lightScale, manifest.nightScale, manifest.seaLevel);
    setAtlas(materials, 'uDay', day);
    dayAtlas = undefined;
    configureEdges(materials.shared, manifest);
    town = loaded;
    if (painted && paintAtlas) painted.paintTown(materials, paintAtlas);
    applyTownMaterials(town, materials);
    scene.add(town);
    const surface = createSurface(town);
    const ctx: SceneContext = { surface, viewport, canvas, renderer, scene, camera, town, manifest, materials, small, motion, painted: !!painted, style: painted ? (jp ? 'jp' : 'a') : undefined, signal, orbit, limits, baseAzimuth, cam, view, nightAtlas, wake };
    // Check scripts read the scene graph and the shore map from here.
    Object.assign(debug, { scene, town, camera, surface, renderer, pace });
    for (const make of layerFactories) {
      const layer = await make(ctx);
      if (disposed) { layer.dispose(); return dispose; }
      layers.push(layer);
      if (make === createDayNight) earlyNightAtlas = undefined;
    }
    // The sumi-e hero (`?wc=jp`; `?jp=1` lays it over any other look): mist, paint bloom, beach, pastel life (jp.ts).
    if (wcParam === 'jp' || option('jp') === '1') layers.push(createJpLayer(ctx));
    painted?.paintScene(ctx);
    dbg.shoreDistance = (x: number, z: number) => ctx.shore?.distance(x, z);
    resize();
    initialized = true;
    if (!contextLost) setState('starting');
    syncRendering();
  } catch (error) {
    if (!visit.aborted) { fail(); throw error; }
  }
  return dispose;
}
