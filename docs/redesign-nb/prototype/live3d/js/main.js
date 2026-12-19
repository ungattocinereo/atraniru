// Live 3D hero: glue. Loads the asset set, builds the town + ink, runs the render loop, wires the intro and the life layers.
// If anything fails (no WebGL2, Save-Data, load error) the canvas is removed and the still picture stays.
import * as THREE from 'three';
import { createTown, createSway, loadGeometry } from './town.js';
import { createInk, loadInk } from './ink.js';
import { createCamera } from './camera.js';
import { createIntro } from './intro.js';
import { detectEnv, tierConfig, hasWebGL2, LEVELS } from './quality.js';

const params = new URLSearchParams(location.search);
const heroEl = document.querySelector('.hero');
const artEl = document.querySelector('.hero-art');
const canvas = document.getElementById('live-canvas');
const titleEl = document.querySelector('.hero-title');
const zoomBox = document.querySelector('.live-zoom');
const zoomBtns = document.querySelectorAll('[data-live-zoom]');
const html = document.documentElement;

function fallback(reason, err) {
  console.warn('[live3d] still picture stays:', reason, err || '');
  canvas && canvas.remove();
  html.classList.remove('live-js'); artEl.classList.remove('live-on');
  zoomBox && (zoomBox.hidden = true);
  titleEl && titleEl.style.removeProperty('--ti');
  window.__atraniLive = window.__atraniLive || { failed: reason };
}

async function start() {
  const env = detectEnv(params);
  if (!canvas) return;
  if (env.saveData && !params.has('force')) return fallback('save-data');
  if (!hasWebGL2()) return fallback('no webgl2');
  const cfg = tierConfig(env.tier);
  const reduced = env.reducedMotion;
  const debug = +(params.get('debug') || 0);
  const root = new URL('../assets/', import.meta.url).href;

  // ---- manifest (fall back to the proto set while the real sets are missing)
  let setName = env.set, base = root + setName + '/', manifest;
  const getManifest = async n => { const r = await fetch(root + n + '/manifest.json'); if (!r.ok) throw new Error(n + ' manifest ' + r.status); return r.json(); };
  try { manifest = await getManifest(setName); } catch (e) {
    console.warn('[live3d] set', setName, 'unavailable, using proto', e.message);
    setName = 'proto'; base = root + 'proto/'; manifest = await getManifest('proto');
  }
  const pivot = new THREE.Vector3(...manifest.pivot);

  // ---- renderer
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: env.tier !== 'low', alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0xFBF8F1, 0);
  let prCap = cfg.prCap, prScale = 1;
  const scene = new THREE.Scene();
  let dirty = true, running = false, raf = 0, last = 0, sinceRender = 0, inView = true, paused = false, ready = false;

  // ---- assets in parallel
  const loader = new THREE.TextureLoader();
  // life.json lives in the manifest-named file; the phone set may share the desktop one (world coordinates are the same)
  const lifeFile = (manifest.life && manifest.life.file) || 'life.json';
  const getLife = async u => { try { const r = await fetch(u); return r.ok ? r.json() : null; } catch (e) { return null; } };
  const lifeP = getLife(base + lifeFile).then(j => j || getLife(root + 'desktop/life.json'));
  const lifeModP = import('./life/index.js').catch(() => null);
  const [geometry, inkData, textures] = await Promise.all([
    loadGeometry(THREE, manifest, base),
    loadInk(manifest, base),
    Promise.all(manifest.projectors.map(p => loader.loadAsync(base + p.file))),
  ]);

  const lifeData = await lifeP;
  // umbrella sway needs the island boxes of life.json; off with reduced motion
  const sway = createSway(THREE, lifeData && lifeData.umbrella_boxes, reduced ? 0 : 0.22);
  const town = createTown(THREE, renderer, { manifest, geometry, textures, depthWidth: cfg.depthWidth, debug, pivot, sway });
  scene.add(town.mesh);
  const centreIdx = Math.max(0, manifest.projectors.findIndex(p => p.tag === 'C'));
  const centreCam = town.projectors[centreIdx];
  const eye = new THREE.Vector3().setFromMatrixPosition(centreCam.matrixWorld);
  const ink = createInk(THREE, inkData, setName === 'phone' ? { eye, pivot, sway } : { eye, pivot, sway, widthScale: 1.25, minPx: 1.4 });
  scene.add(ink.mesh);

  const cam = createCamera(THREE, { canvas, manifest, setName, pivot, centre: centreCam, reduced, onInteract: () => wake() });
  cam.setCoverage(town.projectors.map(pc => new THREE.Matrix4().multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse)));
  let fixedTime = null, t0 = performance.now() / 1000;
  const clock = () => fixedTime ?? (performance.now() / 1000 - t0);

  // ---- life layers (optional)
  let life = null;
  const lifeMod = await lifeModP;
  if (lifeMod && typeof lifeMod.create === 'function') {
    try {
      life = await lifeMod.create({ THREE, scene, camera: cam.view, renderer, manifest, life: lifeData, tier: env.tier, pivot, getAz: () => cam.az, getZoom: () => cam.zoom, setCloudShadow: (i, x, y, rx, ry, s) => { town.setCloudShadow(i, x, y, rx, ry, s); dirty = true; } });
      life && life.setQuality && life.setQuality(cfg.life);
      life && life.setVisible && life.setVisible(0);
    } catch (e) { console.warn('[live3d] life layer failed, continuing without it', e); life = null; }
  }

  // ---- size
  let cw = 0, ch = 0, curPr = 0, sizeDirty = true;
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    const pr = Math.max(1, Math.min(devicePixelRatio || 1, prCap) * prScale);
    if (w === cw && h === ch && pr === curPr) return false;
    cw = w; ch = h; curPr = pr;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    ink.setHeight(h * pr);
    return true;
  }
  new ResizeObserver(() => { sizeDirty = true; wake(); }).observe(canvas);

  // ---- intro
  const setVar = (el, k, v) => el && el.style.setProperty(k, v.toFixed(3));
  const intro = createIntro({
    reduced,
    onState(s) {
      town.setWash(s.wash); town.setDeep(s.deep); ink.setDraw(s.draw);
      ink.setWidth(s.inkW); ink.setBoost(s.deep < 1 ? 1 - s.deep : 0);
      setVar(artEl, '--still', s.still);
      setVar(titleEl, '--ti', s.title);
      life && life.setVisible && life.setVisible(s.life);
      artEl.classList.toggle('live-done', s.still <= 0);
      dirty = true;
    },
  });
  intro.set(0);

  // ---- loop
  const frameTimes = []; let slow = 0, benchUntil = 0;
  function shouldRun() { return !paused && inView && (!document.hidden || params.has('always')); }
  function wake() { if (!running && shouldRun()) { running = true; last = performance.now(); raf = requestAnimationFrame(frame); } }
  function render(dt) {
    cam.apply(cw, ch);
    sway.setTime(clock());
    if (life) { try { life.update(clock(), fixedTime == null ? dt : 0); } catch (e) { console.warn('[live3d] life update failed, removed', e); try { life.dispose(); } catch (_) {} life = null; } }
    renderer.render(scene, cam.view);
    const now = performance.now(); frameTimes.push(now); while (frameTimes.length && now - frameTimes[0] > 1000) frameTimes.shift();
    if (!ready) { ready = true; artEl.classList.add('live-on', 'live-ready'); zoomBox && (zoomBox.hidden = false); html.classList.add('live-ready'); window.dispatchEvent(new Event('atrani-live-ready')); intro.play(); }
  }
  function frame(now) {
    raf = 0;
    if (!shouldRun()) { running = false; return; }
    const dt = Math.min((now - last) / 1000, .1); last = now; sinceRender += dt;
    const resized = (sizeDirty && (sizeDirty = false, resize())) || false;
    if (cw === 0) resize();
    const introMoved = intro.tick(dt);
    const c = cam.update(dt);
    const full = c.interactive || introMoved || resized || dirty || now < benchUntil;
    const ambient = !full && (c.moving || ((life || sway.enabled) && !reduced && !paused));
    if (full || (ambient && sinceRender >= 1 / cfg.ambientFps - .004)) {
      render(sinceRender); sinceRender = 0; dirty = false;
      // adaptive resolution: if full-rate frames stay slow, lower the pixel ratio a step (never below 1)
      if (full && frameTimes.length > 2) {
        const gap = (frameTimes[frameTimes.length - 1] - frameTimes[frameTimes.length - 2]);
        slow = gap > 28 && gap < 200 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 40 && prScale > .6 && Math.min(devicePixelRatio || 1, prCap) * prScale > 1) { prScale *= .85; slow = 0; sizeDirty = true; }
      }
    }
    // with nothing animating and no life layer, stop asking for frames until something wakes us
    if (!full && !ambient && !life && !(sway.enabled && !reduced)) { running = false; return; }
    raf = requestAnimationFrame(frame);
  }
  new IntersectionObserver(es => { inView = es[0].isIntersecting; if (inView) { dirty = true; wake(); } }).observe(heroEl);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { dirty = true; wake(); } });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => location.reload());

  // ---- buttons
  zoomBtns.forEach(b => b.addEventListener('click', () => cam.zoomBy(b.dataset.liveZoom === 'in' ? 1.2 : 1 / 1.2)));
  // the title shows by itself if the scene is late
  setTimeout(() => { if (!ready) html.classList.add('title-now'); }, 2500);

  // ---- debug / measuring hook
  window.__atraniLive = {
    setAz(d) { cam.setAz(d); dirty = true; wake(); },
    setZoom(z) { cam.setZoom(z); dirty = true; wake(); },
    setTime(t) { fixedTime = t; dirty = true; wake(); },
    intro(x) { intro.set(x); wake(); }, replay() { intro.replay(); wake(); },
    setCloudShadow(i, x, y, rx, ry, s) { town.setCloudShadow(i, x, y, rx, ry, s); dirty = true; wake(); },
    setSway(a) { sway.setAmp(a); dirty = true; wake(); },
    setContrast(v) { town.setContrast(v); dirty = true; wake(); },
    setDebug(v) { town.setDebug(v); dirty = true; wake(); },
    setMinPx(v) { ink.uniforms.uMinPx.value = v; dirty = true; wake(); },
    quality(level) {
      const l = LEVELS[level]; if (!l) return; prCap = l.prCap; prScale = 1; sizeDirty = true;
      life && life.setQuality && life.setQuality(level === 'medium' ? 'medium' : level); wake();
    },
    // draw one frame right now (screenshots in hidden tabs)
    renderNow() { resize(); cam.update(0); render(0); return true; },
    pause(p) { paused = !!p; if (!paused) wake(); },
    // run full-rate frames for `ms` milliseconds and report the average frame rate
    bench(ms = 2000) { return new Promise(res => { const n0 = frameTimes.length; const a = performance.now(); let cnt = 0; benchUntil = a + ms; wake(); const iv = setInterval(() => { if (performance.now() > a + ms) { clearInterval(iv); const f = []; res({ fps: +(frameTimes.filter(t => t > a).length / (ms / 1000)).toFixed(1) }); } }, 100); }); },
    stats() {
      const i = renderer.info;
      return { fps: frameTimes.length, drawCalls: i.render.calls, triangles: i.render.triangles, textures: i.memory.textures, set: setName, tier: env.tier, pixelRatio: +curPr.toFixed(2), size: [cw, ch], az: +cam.az.toFixed(2), zoom: +cam.zoom.toFixed(2), inkStrokes: ink.strokes, geometryTriangles: town.triangles };
    },
    three: { scene, renderer, camera: cam.view, town, ink, cam, life: () => life },
  };

  resize(); render(0);
  wake();
}

start().catch(e => fallback('load error', e));
