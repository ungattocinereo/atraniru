import { panoramaCopy } from './copy';
import { mountainBackdrop } from './mountains';
import * as T from 'three';
import { groundBounce } from './lighting';
import { Buf, Builder } from './build';
import { fitBay, townSilhouette } from './camera';
import { architecturalSketch } from './edges';
import { M, PIAZZA } from './plan';
import { shared, surface, glass } from './materials';
import { town, detail, type Bufs, type GlowLight } from './town';
import { church } from './church';
import { shore, sea } from './shore';
import { life } from './life';
import { cityPicker } from './city-picking';
import { statisticsScene } from './statistics-scene';
import { cityInteractions, cityActionDuration, type CityAction } from './city-interactions';
import { post, type Grade } from './post';

/** Evening light as a per-vertex colour: every lamp and floodlight adds to the surfaces it faces. */
function bakeGlow(buf: Buf, lights: GlowLight[]) {
  const out = new Float32Array(buf.len), cell = 6;
  const grid = new Map<number, GlowLight[]>();
  const key = (x: number, z: number) => Math.floor(x / cell) * 4096 + Math.floor(z / cell);
  for (const light of lights) {
    for (let x = light.x - light.range; x <= light.x + light.range + cell; x += cell) {
      for (let z = light.z - light.range; z <= light.z + light.range + cell; z += cell) {
        const k = key(x, z);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        if (!list.includes(light)) list.push(light);
      }
    }
  }
  const { p, n } = buf;
  for (let i = 0; i < buf.len; i += 3) {
    const list = grid.get(key(p[i], p[i + 2]));
    if (!list) continue;
    let r = 0, g = 0, b = 0;
    for (const light of list) {
      const dx = light.x - p[i], dy = light.y - p[i + 1], dz = light.z - p[i + 2], d = Math.hypot(dx, dy, dz);
      if (d >= light.range) continue;
      const facing = (dx * n[i] + dy * n[i + 1] + dz * n[i + 2]) / (d + 1e-3);
      const wrap = Math.max(0, facing * 0.8 + 0.2), fall = 1 - d / light.range, k = wrap * fall * fall * light.power;
      r += light.color[0] * k; g += light.color[1] * k; b += light.color[2] * k;
    }
    out[i] = r; out[i + 1] = g; out[i + 2] = b;
  }
  return out;
}

const DAY = { sun: new T.Color(1, 0.905, 0.745), sunPower: 4.65, sky: new T.Color(0.60, 0.80, 1), earth: new T.Color(0.68, 0.52, 0.38), skyPower: 0.60 };
const EVENING = { sun: new T.Color(0.5, 0.6, 1), sunPower: 0.53, sky: new T.Color(0.2, 0.26, 0.55), earth: new T.Color(0.07, 0.06, 0.12), skyPower: 0.62 };

export async function mount(viewport: HTMLElement) {
  const started = performance.now();
  const canvas = viewport.querySelector('canvas')!;
  const params = new URLSearchParams(location.search), capture = params.has('capture');
  const mobile = matchMedia('(max-width:600px), (pointer:coarse) and (max-width:1000px) and (max-height:600px)');
  const motion = matchMedia('(prefers-reduced-motion:reduce)');

  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: capture, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = T.AgXToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;

  // --- Build the town once ---------------------------------------------------------------------
  const B = new Builder();
  detail.lite = mobile.matches;
  const bufs: Bufs = { plaster: new Buf(), stone: new Buf(), ground: new Buf(), rock: new Buf(), glaze: new Buf(), glass: new Buf() };
  const homepage = viewport.hasAttribute('data-cursor-orbit');
  const sideControls = viewport.hasAttribute('data-side-controls');
  const ridge = viewport.parentElement?.querySelector<HTMLElement>('.atl-ridge');
  // Export the poster planes from the same camera as the live town.
  const posterLayer = capture && ridge ? params.get('layer') : null;
  const facadeSweep = sideControls ? { value: -80 } : undefined;
  const AZIMUTH = homepage ? 0.23 : 0.08;
  const built = town(B, bufs, [Math.sin(AZIMUTH), Math.cos(AZIMUTH)]);
  const sketch = architecturalSketch(bufs);
  const chapel = church(B, bufs), coast = shore(B, bufs);
  const lights = [...built.lights, ...chapel.lights, ...coast.lights];
  const scene = new T.Scene(), city = new T.Group();
  scene.add(city);
  const materials = { plaster: surface('plaster', 0.93, facadeSweep), stone: surface('stone', 0.97, facadeSweep), ground: surface('ground', 0.96), rock: surface('rock', 0.97), glaze: surface('glaze', 0.93, facadeSweep), glass: glass() };
  const bakeStart = performance.now();
  const bounce = groundBounce(bufs.ground);
  for (const name of ['plaster', 'stone', 'ground', 'rock', 'glaze'] as const) {
    const mesh = new T.Mesh(bufs[name].geometry({ glow: bakeGlow(bufs[name], lights), bounce: bounce(bufs[name]) }), materials[name]);
    if (name === 'plaster' || name === 'stone' || name === 'ground') {
      sketch.attach(bufs[name], mesh);
    }
    mesh.castShadow = name !== 'ground';
    mesh.receiveShadow = true;
    city.add(mesh);
  }
  const bakeMs = performance.now() - bakeStart;
  const panes = new T.Mesh(bufs.glass.geometry(), materials.glass);
  sketch.attach(bufs.glass, panes);
  city.add(panes);
  const water = sea(built.arches, homepage);
  city.add(water.mesh);
  const pickable = city.children.slice();
  city.add(sketch.lines);
  const alive = life([...built.lamps, ...chapel.lamps, ...coast.lamps], [...built.garlands, ...coast.garlands], water.uniforms, mobile.matches, built.clotheslines);
  city.add(alive.group);
  const moments = cityInteractions();
  city.add(moments.group);
  const staticTriangles = bufs.plaster.triangles + bufs.stone.triangles + bufs.ground.triangles + bufs.rock.triangles + bufs.glaze.triangles + bufs.glass.triangles;

  // --- Light ------------------------------------------------------------------------------------
  const sky = new T.HemisphereLight(DAY.sky, DAY.earth, DAY.skyPower);
  const sun = new T.DirectionalLight(DAY.sun, DAY.sunPower);
  const sunDir = new T.Vector3(-0.50, 0.69, 0.60).normalize();
  sun.position.copy(sunDir).multiplyScalar(100).add(new T.Vector3(-2, 0, 6));
  sun.target.position.set(-2, 0, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile.matches ? 2048 : 4096, mobile.matches ? 2048 : 4096);
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 56, bottom: -50, near: 10, far: 220 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 2.2;
  scene.add(sky, sun, sun.target);
  water.uniforms.uSun.value.copy(sunDir);
  shared.uSun.value.copy(sunDir);

  // A painted sky lights the scene from every side and gives the shiny things something to reflect.
  const pmrem = new T.PMREMGenerator(renderer), skyScene = new T.Scene();
  const skyMaterial = new T.ShaderMaterial({
    side: T.BackSide, uniforms: { uSun: { value: sunDir } },
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec3 uSun;varying vec3 d;void main(){vec3 n=normalize(d);
      vec3 sky=mix(vec3(1.15,.92,.72),vec3(.48,.68,1.),smoothstep(0.,.32,n.y));
      sky=mix(sky,vec3(.16,.32,.72),smoothstep(.25,1.,n.y));
      vec3 c=mix(vec3(.38,.30,.21),sky,smoothstep(-.08,.06,n.y));
      float s=max(dot(n,uSun),0.);c+=vec3(1.,.9,.72)*(pow(s,350.)*40.+pow(s,10.)*.45);
      gl_FragColor=vec4(c,1.);}`,
  });
  const skyDome = new T.Mesh(new T.SphereGeometry(40, 24, 12), skyMaterial);
  skyScene.add(skyDome);
  const environment = pmrem.fromScene(skyScene, 0.02);
  scene.environment = environment.texture;
  pmrem.dispose();

  // Mirror image of the town for the water, drawn from a camera reflected in the sea.
  const mirrorTarget = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
  const mirrorCamera = new T.PerspectiveCamera(), mirrorPlane = [new T.Plane(new T.Vector3(0, 1, 0), -0.03)];
  const bias = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  water.uniforms.tMirror.value = mirrorTarget.texture;

  // --- Camera -----------------------------------------------------------------------------------
  const camera = new T.PerspectiveCamera(homepage ? 24 : 19, 1, 10, 400);
  const effects = post(renderer);
  let statistics: ReturnType<typeof statisticsScene> | undefined;
  const mountains = homepage && (!ridge || posterLayer === 'ridge') ? mountainBackdrop(mobile.matches) : undefined;
  if (mountains) {
    mountains.mesh.layers.set(1);
    camera.layers.enable(1);
    scene.add(mountains.mesh);
  }
  if (posterLayer === 'ridge') city.visible = false;
  if (posterLayer === 'facades') {
    const architecture = new Set<T.Material>([materials.plaster, materials.stone, materials.glaze, materials.glass]);
    for (const part of city.children) part.visible = part instanceof T.Mesh && architecture.has(part.material);
  }
  const pick = cityPicker(canvas, camera, pickable, water.mesh);
  const events = new AbortController(), signal = events.signal;
  let disposed = false, inView = true, frame = 0, last = 0, elapsed = 0, angle = 0, desiredAngle = 0, night = 0, desiredNight = 0;
  let tilt = 0, desiredTilt = 0, closeup = 0, desiredCloseup = 0;
  const finePointer = matchMedia('(any-hover: hover) and (any-pointer: fine)');
  let cursorYaw = 0, cursorPitch = 0, autoOrbit = false, orbitPhase = 0;
  let overview = 0, desiredOverview = 0;
  let drag: { id: number; x: number; y: number; angle: number; tilt: number; width: number; height: number; touch: boolean; moved: boolean } | undefined;
  const siteNight = () => Number(document.documentElement.dataset.theme === 'dark');
  let themeObserver: MutationObserver | undefined;
  if (viewport.hasAttribute('data-follow-theme')) {
    night = desiredNight = siteNight();
    themeObserver = new MutationObserver(() => {
      setNight(siteNight());
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }
  let rendered = 0, quality = 0, samples: number[] = [];
  let slowWindows = 0, playing = !motion.matches;
  const motionControl = viewport.closest('figure')!.querySelector<HTMLButtonElement>('[data-live-motion]');
  const LIMIT = 0.436;
  const TILT_LIMIT = 0.16;
  const controls = viewport.closest('section')!;
  const detailControl = controls.querySelector<HTMLButtonElement>('[data-detail]');
  const orbitControl = controls.querySelector<HTMLButtonElement>('[data-auto-orbit]');
  const overviewControl = controls.querySelector<HTMLButtonElement>('[data-overview]');
  const buttons = [...controls.querySelectorAll<HTMLButtonElement>('[data-time],[data-turn],[data-detail],[data-reset],[data-auto-orbit],[data-overview]')];
  const momentControls = controls.querySelector<HTMLElement>('[data-city-moments]')!;
  const menu = momentControls instanceof HTMLDetailsElement ? momentControls : null;
  const townButton = momentControls.querySelector<HTMLButtonElement>('[data-moment="town"]')!;

  const announcement = controls.querySelector<HTMLElement>('[data-moment-status]')!;
  const labels = panoramaCopy[document.documentElement.lang === 'en' ? 'en' : 'ru'];
  function updateTownControl() {
    const label = desiredNight ? labels.nightFireworks : labels.daySmoke;
    if (menu) townButton.textContent = label;
    townButton.setAttribute('aria-label', label);
    townButton.title = label;
  }
  function setNight(value: number) {
    if (value !== desiredNight) {
      moments.clear();
      fireworksUntil = -1;
      announcement.textContent = '';
    }
    desiredNight = value;
    updateTownControl();
    wake();
  }
  updateTownControl();
  const gl = renderer.getContext();
  const metrics = {
    readyMs: 0, drawCalls: 0, triangles: 0, frames: 0, quality: 0, frameMs: 0, angle: 0, tilt: 0, closeup: 0, overview: 0, autoOrbit: false, night: 0, bakeMs, fps: 0,
    umbrellas: coast.counts.white + coast.counts.coloured, whiteUmbrellas: coast.counts.white, colouredUmbrellas: coast.counts.coloured,
    lastAction: '' as CityAction | '', actionCount: 0, staticTriangles, bulbs: alive.bulbCount, renderer: gl.getParameter(gl.RENDERER), pixelRatio: 1, paused: false, disposed: false,
  };
  (window as any).__atraniLive = metrics;

  function resize() {
    const w = viewport.clientWidth, h = viewport.clientHeight;
    if (!w || !h) return;
    const cap = quality === 2 ? 1 : quality === 1 ? 1.25 : mobile.matches ? 1.5 : 2;
    renderer.setPixelRatio(Math.min(devicePixelRatio, cap, Math.sqrt(3_200_000 / (w * h))));
    renderer.setSize(w, h, false);
    const size = renderer.getDrawingBufferSize(new T.Vector2());
    effects.resize(size.x, size.y, mobile.matches);
    const mirrorEnabled = !mobile.matches && quality === 0 && !posterLayer;
    mirrorTarget.setSize(mirrorEnabled ? Math.max(1, size.x >> 1) : 1, mirrorEnabled ? Math.max(1, size.y >> 1) : 1);
    metrics.pixelRatio = renderer.getPixelRatio();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
    wake();
  }

  const target = new T.Vector3(), viewDir = new T.Vector2();
  const silhouette = townSilhouette([bufs.ground, bufs.plaster, bufs.stone, bufs.rock, bufs.glaze]);
  silhouette.push(...sketch.frame);
  // Include the near moorings and the launch's turning basin in the overview.
  if (homepage) silhouette.push(new T.Vector3(3, 0, 33.5), new T.Vector3(13, 0, 32), new T.Vector3(31, 0, 31));
  const skyLeft = new T.Vector3(-29, 10, -8), skyRight = new T.Vector3(49, 10, -10);
  const festiveSilhouette = [...silhouette, skyLeft, skyRight];
  let skyRoom = 0, fireworksUntil = -1, previousRoom = NaN;
  const [squareX, squareZ] = M(6, 20);
  const square = new T.Vector3(squareX, PIAZZA + 2.15, squareZ);
  const outward = new T.Vector3();
  let previousAngle = NaN, previousTilt = NaN, previousAspect = NaN, previousCloseup = NaN, previousOverview = NaN;
  function pose() {
    if (angle === previousAngle && tilt === previousTilt && camera.aspect === previousAspect && closeup === previousCloseup && skyRoom === previousRoom && overview === previousOverview) return;
    previousAngle = angle;
    previousTilt = tilt;
    previousAspect = camera.aspect;
    previousCloseup = closeup;
    previousRoom = skyRoom;
    previousOverview = overview;
    skyLeft.y = skyRight.y = 10 + skyRoom * 45;
    const elevation = (homepage ? 0.31 : 0.34) + tilt + closeup * 0.37 + overview * 0.78;
    // In portrait, frame the inhabited waterfront more tightly. The compass
    // and fireworks still pull back far enough to include the whole bay.
    const portraitFill = sideControls ? 1.28 : 1.30;
    const bayFill = mobile.matches && camera.aspect < 1.25 ? T.MathUtils.lerp(portraitFill, .90, skyRoom) : .955;
    const fill = homepage ? T.MathUtils.lerp(bayFill, 0.80, overview) : 0.91;
    fitBay(camera, target, skyRoom > 0 ? festiveSilhouette : silhouette, AZIMUTH + angle + closeup * 0.10, elevation, fill);
    if (closeup > 0) {
      outward.subVectors(camera.position, target);
      const squareDistance = Math.max(11.6, 15 / camera.aspect) / Math.tan(T.MathUtils.degToRad(camera.fov * 0.5));
      const distance = T.MathUtils.lerp(outward.length(), squareDistance, closeup);
      target.lerp(square, closeup);
      camera.position.copy(target).addScaledVector(outward.normalize(), distance);
      camera.near = Math.max(1, distance - 90);
      camera.far = distance + 130;
      camera.lookAt(target);
      camera.updateProjectionMatrix();
    }
    // The near plane must also include the water under the bottom edge in portrait.
    if (homepage && camera.aspect < 1) {
      const bottomSlope = Math.sin(elevation) + Math.cos(elevation) * Math.tan(T.MathUtils.degToRad(camera.fov / 2));
      camera.near = Math.min(camera.near, Math.max(1, camera.position.y / bottomSlope * 0.95));
      camera.updateProjectionMatrix();
    }
    mountains?.pose(angle,tilt,overview,closeup,camera.aspect);
    if (ridge && (angle !== 0 || tilt !== 0 || overview !== 0 || closeup !== 0 || ridge.style.transform)) {
      const transform = `translate(${(-angle * 13).toFixed(2)}%, ${((tilt * .22 + overview * .12 - closeup * .08) * 100).toFixed(2)}%)`;
      if (ridge.style.transform !== transform) ridge.style.transform = transform;
      ridge.style.opacity = Math.max(.06, 1 - .9 * overview - .79 * closeup).toFixed(3);
    }
    water.uniforms.uCam.value.copy(camera.position);
    shared.uCam.value.copy(camera.position);
    viewDir.set(camera.position.x - target.x, camera.position.z - target.z).normalize();
    water.uniforms.uView.value.copy(viewDir);
  }

  const grade: Grade = { ao: 1, bloom: 0.1, threshold: 1.5, exposure: 1, blur: 0, focus: 0.5, night: 0, fadeX: 0.035 };
  function light() {
    const k = night;
    sun.color.copy(DAY.sun).lerp(EVENING.sun, k);
    sun.intensity = T.MathUtils.lerp(DAY.sunPower, EVENING.sunPower, k);
    sky.color.copy(DAY.sky).lerp(EVENING.sky, k);
    sky.groundColor.copy(DAY.earth).lerp(EVENING.earth, k);
    sky.intensity = T.MathUtils.lerp(DAY.skyPower, EVENING.skyPower, k);
    shared.uNight.value = k;
    shared.uSoftSun.value = Number(quality === 0 && !mobile.matches);
    scene.environmentIntensity = T.MathUtils.lerp(0.45, 0.1, k);
    shared.uTime.value = elapsed;
    if (facadeSweep) facadeSweep.value = motion.matches ? -80 : -63 + (elapsed % 15) * 9;
    grade.night = k;
    grade.ao = T.MathUtils.lerp(1, 0.6, k);
    grade.bloom = T.MathUtils.lerp(0.17, 0.48, k);
    grade.threshold = T.MathUtils.lerp(1.25, 0.75, k);
    grade.exposure = T.MathUtils.lerp(1.08, 1.05, k);
    grade.blur = (quality === 0 && !mobile.matches ? 1.4 : 0) * renderer.getPixelRatio();
    grade.focus = 0.52;
    grade.fadeX = homepage || mobile.matches ? 0 : 0.035;
    renderer.toneMappingExposure = grade.exposure;
  }

  function render(time: number) {
    frame = 0;
    if (disposed || !inView || document.hidden) return;
    const frameMs = last ? time - last : 1000 / 60;
    const dt = Math.min(frameMs / 1000, .1);
    const animate = playing && !statistics?.active;
    last = time;
    if (animate) elapsed += dt;
    if (autoOrbit && !drag) {
      // A continuous return along the seafront keeps the photographed facades in view.
      orbitPhase += dt * 0.20;
      desiredAngle = LIMIT * Math.sin(orbitPhase);
      desiredTilt = 0.055 * Math.sin(orbitPhase * 2);
    }
    const yawTarget = T.MathUtils.clamp(desiredAngle + cursorYaw, -LIMIT, LIMIT);
    const pitchTarget = T.MathUtils.clamp(desiredTilt + cursorPitch, -TILT_LIMIT, TILT_LIMIT);
    const response = drag?.touch ? 24 : 7;
    angle = motion.matches ? yawTarget : T.MathUtils.damp(angle, yawTarget, response, dt);
    if (Math.abs(angle - yawTarget) < 1e-4) angle = yawTarget;
    tilt = motion.matches ? pitchTarget : T.MathUtils.damp(tilt, pitchTarget, response, dt);
    if (Math.abs(tilt - pitchTarget) < 1e-4) tilt = pitchTarget;
    night = motion.matches || (!playing && statistics?.active) ? desiredNight : T.MathUtils.damp(night, desiredNight, 2.2, dt);
    if (Math.abs(night - desiredNight) < 1e-3) night = desiredNight;
    closeup = motion.matches ? desiredCloseup : T.MathUtils.damp(closeup, desiredCloseup, 6, dt);
    if (Math.abs(closeup - desiredCloseup) < 1e-3) closeup = desiredCloseup;
    overview = motion.matches ? desiredOverview : T.MathUtils.damp(overview, desiredOverview, 5, dt);
    if (Math.abs(overview - desiredOverview) < 1e-3) overview = desiredOverview;
    const wantedRoom = Number(elapsed < fireworksUntil);
    skyRoom = !animate || motion.matches ? wantedRoom : T.MathUtils.damp(skyRoom, wantedRoom, 6, dt);
    if (Math.abs(skyRoom - wantedRoom) < 1e-3) skyRoom = wantedRoom;
    pose();
    light();
    const instantChart = motion.matches || !playing;
    statistics?.advance(dt, instantChart);
    if (!statistics?.coversTown) {
      moments.update(elapsed);
      alive.update(elapsed, night);
    }
    renderer.info.reset();
    const mirrored = !statistics?.coversTown && quality === 0 && !mobile.matches && !posterLayer;
    water.uniforms.uMirrorOn.value = mirrored ? 1 : 0;
    if (mirrored) {
      mirrorCamera.fov = camera.fov; mirrorCamera.aspect = camera.aspect; mirrorCamera.near = camera.near; mirrorCamera.far = camera.far;
      mirrorCamera.updateProjectionMatrix();
      mirrorCamera.position.set(camera.position.x, -camera.position.y, camera.position.z);
      mirrorCamera.up.set(0, -1, 0);
      mirrorCamera.lookAt(target.x, -target.y, target.z);
      mirrorCamera.updateMatrixWorld();
      water.uniforms.uMirror.value.copy(bias).multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse);
      water.mesh.visible = false;
      renderer.clippingPlanes = mirrorPlane;
      renderer.setRenderTarget(mirrorTarget);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, mirrorCamera);
      renderer.clippingPlanes = [];
      water.mesh.visible = true;
    }
    if (statistics?.coversTown) {
      renderer.setRenderTarget(null);
      renderer.setClearColor(0, 0);
      renderer.clear();
    } else if (quality < 2) effects.render(scene, camera, grade, quality === 0, sunDir, shared.uSoftSun.value > 0);
    else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
    if (statistics?.active) statistics.draw(renderer, camera, viewport.clientWidth, viewport.clientHeight, night, dt, instantChart);
    rendered++;

    // A 30 Hz display (or a browser in power-saving mode) can animate at a stable 30 fps.
    // Give up on WebGL only when even the lightest renderer stays below about 10 fps.
    const budget = quality === 0 && !mobile.matches ? 24 : 40;
    if (rendered > 12 && (animate || autoOrbit)) {
      samples.push(frameMs);
      if (samples.length === 45) {
        const median = samples.slice().sort((a, b) => a - b)[22];
        metrics.fps = Math.round(1000 / median);
        if (median > budget && quality < 2) { quality++; resize(); }
        else if (quality === 2) {
          slowWindows = median > 100 ? slowWindows + 1 : 0;
          if (slowWindows >= 2 && !capture) { dispose(); return; }
        }
        samples = [];
      }
    }
    Object.assign(metrics, { drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, frames: rendered, quality, angle, tilt, closeup, overview, autoOrbit, night, frameMs, statisticsIndex: statistics?.index ?? -1, statisticsProgress: statistics?.progress ?? 0 });
    if (viewport.dataset.state !== 'ready') {
      viewport.dataset.state = 'ready';
      if (menu) menu.hidden = false;
      if (canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
      if (motionControl) motionControl.disabled = false;
      [...buttons, townButton].forEach((button) => (button.disabled = false));
      metrics.readyMs = performance.now() - started;
    }
    if (playing && !statistics?.active || statistics?.moving || autoOrbit || angle !== yawTarget || tilt !== pitchTarget || closeup !== desiredCloseup || overview !== desiredOverview || night !== desiredNight) wake();
  }
  function wake() {
    if (!frame && !disposed && inView && !document.hidden) frame = requestAnimationFrame(render);
  }

  function syncZoomButton() {
    if (!detailControl) return;
    const label = desiredCloseup ? labels.zoomOut : labels.zoomIn;
    detailControl.setAttribute('aria-pressed', String(Boolean(desiredCloseup)));
    detailControl.setAttribute('aria-label', label);
    detailControl.title = label;
  }

  function setAutoOrbit(active: boolean) {
    if (autoOrbit === active) return;
    autoOrbit = active;
    desiredAngle = angle;
    desiredTilt = tilt;
    cursorYaw = cursorPitch = 0;
    if (active) {
      orbitPhase = Math.asin(T.MathUtils.clamp(angle / LIMIT, -1, 1));
      desiredCloseup = desiredOverview = 0;
      syncZoomButton();
    }
    if (orbitControl) {
      const label = active ? labels.stopOrbit : labels.startOrbit;
      orbitControl.setAttribute('aria-pressed', String(active));
      orbitControl.setAttribute('aria-label', label);
      orbitControl.title = label;
    }
    wake();
  }

  const showingStatistics = () => (statistics?.index ?? -1) >= 0;

  function turn(direction: string) {
    if (showingStatistics()) return;
    setAutoOrbit(false);
    cursorYaw = cursorPitch = 0;
    switch (direction) {
      case 'left': desiredAngle = Math.max(-LIMIT, desiredAngle - 0.15); break;
      case 'right': desiredAngle = Math.min(LIMIT, desiredAngle + 0.15); break;
      case 'up': desiredTilt = Math.min(TILT_LIMIT, desiredTilt + 0.08); break;
      case 'down': desiredTilt = Math.max(-TILT_LIMIT, desiredTilt - 0.08); break;
      case 'overview':
      case 'reset':
        desiredAngle = desiredTilt = desiredCloseup = 0;
        desiredOverview = Number(direction === 'overview');
        break;
      case 'detail':
        desiredOverview = 0;
        desiredCloseup = 1 - desiredCloseup;
        break;
    }
    syncZoomButton();
    wake();
  }
  buttons.forEach((button) => button.addEventListener('click', () => {
    if (showingStatistics() && !button.dataset.time) return;
    if (button.dataset.time) {
      setNight(Number(button.dataset.time === 'evening'));
      const status = document.querySelector('[data-live-status]');
      if (status) status.textContent = desiredNight ? 'Вечер в Атрани, город зажигает огни' : 'Лето в Атрани, море в двух шагах';
      document.querySelectorAll<HTMLElement>('[data-time]').forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.time === button.dataset.time)));
    } else if (button === orbitControl) {
      setAutoOrbit(!autoOrbit);
    } else if (button === overviewControl) {
      turn('overview');
    } else {
      turn(button.dataset.turn ?? (button === detailControl ? 'detail' : 'reset'));
    }
    wake();
  }, { signal }));
  const keys: Record<string, string> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Home: overviewControl ? 'overview' : 'reset' };
  canvas.addEventListener('keydown', (e) => {
    if (showingStatistics() || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) setMotionOverride(!playing);
      return;
    }
    if (!Object.hasOwn(keys, e.key)) return;
    e.preventDefault();
    turn(keys[e.key]);
  }, { signal });
  function launchDisplay() {
    if (showingStatistics()) return;
    const action: CityAction = desiredNight ? 'fireworks' : 'smoke';
    if (desiredCloseup) turn('reset');
    if (action === 'fireworks') fireworksUntil = elapsed + cityActionDuration.fireworks;
    moments.trigger(action, elapsed, !playing);
    announcement.textContent = labels[action];
    metrics.lastAction = action;
    metrics.actionCount++;
    wake();
  }
  townButton.addEventListener('click', () => {
    launchDisplay();
    if (menu) {
      menu.open = false;
      menu.querySelector('summary')!.focus({ preventScroll: true });
    }
  }, { signal });
  document.addEventListener('pointerdown', e => {
    if (menu?.open && !menu.contains(e.target as Node)) menu.open = false;
  }, { signal });
  menu?.addEventListener('keydown', e => {
    if (e.key === 'Escape') { menu.open = false; menu.querySelector('summary')!.focus(); }
  }, { signal });
  function clearCursorOrbit() {
    if (!cursorYaw && !cursorPitch) return;
    cursorYaw = cursorPitch = 0;
    wake();
  }
  canvas.addEventListener('pointerleave', clearCursorOrbit, { signal });
  finePointer.addEventListener('change', clearCursorOrbit, { signal });
  window.addEventListener('blur', clearCursorOrbit, { signal });
  canvas.addEventListener('pointerdown', (e) => {
    if (showingStatistics()) return;
    if (!e.isPrimary) { drag = undefined; return; }
    if (e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, angle, tilt, width: viewport.clientWidth,
      height: viewport.clientHeight, touch: e.pointerType === 'touch', moved: false };
    canvas.setPointerCapture(e.pointerId);
  }, { signal });
  canvas.addEventListener('pointermove', (e) => {
    if (showingStatistics()) return;
    if (!drag) {
      if (!homepage || autoOrbit || e.pointerType !== 'mouse' || e.buttons || !playing || motion.matches || !finePointer.matches) return;
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width * 2 - 1;
      const y = 1 - (e.clientY - rect.top) / rect.height * 2;
      cursorYaw = T.MathUtils.clamp(x, -1, 1) * 0.14;
      cursorPitch = T.MathUtils.clamp(y, -1, 1) * 0.055;
      wake();
      return;
    }
    if (e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    setAutoOrbit(false);
    drag.moved = true;
    cursorYaw = cursorPitch = 0;
    desiredAngle = T.MathUtils.clamp(drag.angle - (e.clientX - drag.x) / drag.width * (drag.touch ? 1.18 : 1), -LIMIT, LIMIT);
    const pitchDistance = drag.touch ? Math.min(drag.width, drag.height) : drag.height;
    desiredTilt = T.MathUtils.clamp(drag.tilt + (e.clientY - drag.y) / pitchDistance * .65, -TILT_LIMIT, TILT_LIMIT);
    wake();
  }, { signal });
  canvas.addEventListener('pointerup', e => {
    if (showingStatistics() || drag?.id !== e.pointerId) return;
    const tapped = !drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6;
    drag = undefined;
    if (tapped && pick(e.clientX, e.clientY)) launchDisplay();
  }, { signal });
  const cancelDrag = (e: PointerEvent) => { if (drag?.id === e.pointerId) drag = undefined; };
  canvas.addEventListener('pointercancel', cancelDrag, { signal });
  canvas.addEventListener('lostpointercapture', cancelDrag, { signal });

  const observer = new IntersectionObserver((entries) => {
    inView = entries[0].isIntersecting;
    metrics.paused = !inView;
    if (inView) { last = 0; wake(); } else { cancelAnimationFrame(frame); frame = 0; }
  }, { threshold: 0 });
  observer.observe(viewport);
  const sizes = new ResizeObserver(resize);
  sizes.observe(viewport);
  document.addEventListener('visibilitychange', () => { cancelAnimationFrame(frame); frame = 0; last = 0; wake(); }, { signal });
  function setMotionOverride(play: boolean) {
    playing = play;
    if (!play) setAutoOrbit(false);
    clearCursorOrbit();
    const label = play ? 'Остановить движение' : 'Включить движение';
    if (motionControl) {
      const text = motionControl.querySelector('[data-motion-label]') ?? motionControl;
      text.textContent = label;
      motionControl.setAttribute('aria-label', label);
      motionControl.setAttribute('aria-pressed', String(play));
      motionControl.title = label;
    }
    last = 0;
    samples = [];
    slowWindows = 0;
    wake();
  }
  setMotionOverride(playing);
  motionControl?.addEventListener('click', () => setMotionOverride(!playing), { signal });
  motion.addEventListener('change', () => setMotionOverride(!motion.matches), { signal });
  function selectStatistic(index: number, value: number) {
    if (!Number.isInteger(index) || index < -1 || index > 4 || (index >= 0 && (!Number.isFinite(value) || value < 0))) return;
    if (index >= 0) {
      statistics ??= statisticsScene(bufs, { buildings: built.houseRanges, area: built.gardens, ...coast.figures }, viewport);
      if (!statistics.active) {
        setAutoOrbit(false);
        if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
        drag = undefined;
        desiredAngle = angle;
        desiredTilt = tilt;
        cursorYaw = cursorPitch = 0;
        moments.clear();
        fireworksUntil = -1;
      }
    }
    statistics?.select(index, value);
    wake();
  }
  viewport.addEventListener('atrani:statistics', event => {
    const detail = (event as CustomEvent<{ index: number; value: number }>).detail;
    if (detail) selectStatistic(detail.index, detail.value);
  }, { signal });
  if (viewport.dataset.statisticsIndex) selectStatistic(Number(viewport.dataset.statisticsIndex), Number(viewport.dataset.statisticsValue));
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dispose(); }, { signal });
  resize();

  function dispose() {
    if (disposed) return;
    disposed = true;
    metrics.disposed = true;
    cancelAnimationFrame(frame);
    events.abort();
    if (menu) {
      menu.open = false;
      menu.hidden = true;
    }
    setAutoOrbit(false);
    moments.group.removeFromParent();
    moments.dispose();
    statistics?.dispose();
    observer.disconnect();
    sizes.disconnect();
    themeObserver?.disconnect();
    if (motionControl) motionControl.disabled = true;
    viewport.dataset.state = 'fallback';
    if (ridge) { ridge.style.removeProperty('transform'); ridge.style.removeProperty('opacity'); }
    if (canvas.hasAttribute('tabindex')) canvas.tabIndex = -1;
    [...buttons, townButton].forEach((button) => (button.disabled = true));
    const geometries = new Set<T.BufferGeometry>(), used = new Set<T.Material>();
    city.traverse((object) => {
      if (object instanceof T.Mesh) {
        geometries.add(object.geometry);
        (Array.isArray(object.material) ? object.material : [object.material]).forEach((m: T.Material) => used.add(m));
        if (object instanceof T.InstancedMesh) object.dispose();
      }
    });
    geometries.forEach((g) => g.dispose());
    used.forEach((m) => m.dispose());
    sun.shadow.map?.dispose();
    sketch.lines.geometry.dispose();
    sketch.lines.material.dispose();
    mountains?.dispose();
    effects.dispose();
    mirrorTarget.dispose();
    environment.dispose();
    skyMaterial.dispose();
    skyDome.geometry.dispose();
    renderer.dispose();
  }
  return dispose;
}
