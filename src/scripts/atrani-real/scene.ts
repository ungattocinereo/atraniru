// Realistic Atrani figure: a transparent WebGPU (WebGL2 fallback) canvas over the hero wordmark.
import * as THREE from 'three/webgpu';
import { VIEW, REVIEW_SHOTS, cameraPosition, viewFor, orbitFor, clampAzimuth, stepAzimuth } from '../../lib/atrani/view.mjs';
import { loadAtraniData } from './data';
import { createTerrain } from './terrain';
import { createBuildings } from './buildings';
import { createMaterials, applyTextures } from './materials';
import { loadTextures } from './textures';
import { bakeOcclusion, neutralOcclusion } from './occlusion';
import { mergeByMaterial } from '../../lib/atrani/merge.mjs';
import { createViaduct } from './landmarks/viaduct';
import { createCollegiata } from './landmarks/collegiata';
import { createPalazzo } from './landmarks/palazzo';
import { createBeach } from './landmarks/beach';
import { createLamps } from './landmarks/lamps';
import { installDebug } from './debug';
import { createLighting } from './lighting';
import { createSea } from './water';
import { createPost } from './post';

export interface AtraniHandle {
  dispose(): void;
  setNight(on: boolean, immediate?: boolean): void;
  turn(dir: -1 | 1): void;
  reset(): void;
  stats(): { triangles: number; calls: number; frameMs: number };
  anchors(): Record<string, [number, number, number]>;
}

type ShotView = { center: number[]; distance: number; azimuthDeg: number };

export async function mountAtrani(viewport: HTMLElement, options: { debug: boolean }): Promise<AtraniHandle> {
  const canvas = viewport.querySelector<HTMLCanvasElement>('canvas')!;
  const status = viewport.querySelector<HTMLElement>('[data-city-status]');
  const root = document.documentElement;
  const events = new AbortController();
  const { signal } = events;

  const data = await loadAtraniData();
  const textures = loadTextures();

  const renderer = new THREE.WebGPURenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
  await renderer.init();
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const materials = createMaterials();
  // Bands by height, cut exactly along the contours: wet sand at the water line, the dark beach up to the foot of the
  // arches, ground above (north of the road nothing lies that low).
  const terrain = createTerrain(data.heightfield, data.plate, materials,
    [{ key: 'sand', maxY: 0 }, { key: 'sandWet', maxY: 0.35 }, { key: 'sand', maxY: 3.8 }]);
  const figure = new THREE.Group();
  figure.add(terrain.group);
  const buildings = createBuildings(data.footprints, data.heightfield, materials);
  const church = data.footprints.find(f => f.role === 'collegiata');
  const palazzoFootprint = data.footprints.find(f => f.role === 'palazzo');
  const viaduct = createViaduct(data.viaduct, data.heightfield, materials);
  const beach = createBeach(data.beach, data.rock, data.heightfield, materials, data.viaduct);
  const parts = [
    buildings,
    viaduct,
    ...(church ? [createCollegiata(church, data.heightfield, materials)] : []),
    ...(palazzoFootprint ? [createPalazzo(palazzoFootprint, data.heightfield, materials)] : []),
    beach,
    createLamps(data.viaduct, materials, viaduct.deck),
  ];
  parts.forEach(part => figure.add(part.group));
  // Raster-only AO and the texture sets are both made in workers; then everything collapses to one mesh per material.
  const bakeStart = performance.now();
  const [library] = await Promise.all([
    textures.then(t => { performance.measure('atrani:textures', { start: bakeStart }); return t; }),
    bakeOcclusion(figure).then(() => performance.measure('atrani:ao', { start: bakeStart })),
  ]);
  applyTextures(materials, library);
  const merged = mergeByMaterial(figure, { name: 'atrani' });
  neutralOcclusion(merged);
  scene.add(merged);
  const sea = createSea(data.heightfield, data.plate, materials);
  scene.add(sea.mesh);
  const boat = beach.boat;
  const boatYaw = boat.rotation.y;
  boat.rotation.order = 'YXZ';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clockStart = performance.now();
  const anchors: Record<string, [number, number, number]> = Object.assign({}, ...parts.map(part => part.anchors));

  const top = (anchors['campanile.top']?.[1] ?? 60) + 2;
  const lighting = createLighting(scene, data.plate, { renderer, top });

  const camera = new THREE.PerspectiveCamera(VIEW.vfovWide, VIEW.aspectWide, 10, 2500);
  const post = createPost(renderer, scene, camera);
  let azimuth = VIEW.azimuthDefaultDeg;
  let desiredAzimuth = azimuth;
  let shot: ShotView | null = null;
  let night = false;
  let frame = 0, inView = true, disposed = false, lost = false;
  let lastTime = 0, frameMs = 16.7;
  let cameraFrozen = false; // debug photo overlays pin the camera to a solved pose

  function placeCamera() {
    if (cameraFrozen) return;
    const view = shot ? { ...VIEW, center: shot.center, distance: shot.distance } : orbitFor(viewFor(window.innerWidth).variant);
    const [x, y, z] = cameraPosition(azimuth, view);
    camera.position.set(x, y, z);
    camera.lookAt(view.center[0], view.center[1], view.center[2]);
  }

  function resize() {
    const width = viewport.clientWidth, height = viewport.clientHeight;
    if (!width || !height) return;
    const narrowScreen = window.innerWidth <= 850;
    const budget = narrowScreen ? 900_000 : 2_200_000;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(budget / (width * height))));
    renderer.setSize(width, height, false);
    if (!cameraFrozen) camera.fov = viewFor(window.innerWidth).vfov;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    post.setSize(width, height);
    wake();
  }

  function render(time: number) {
    frame = 0;
    if (disposed || lost || document.hidden || !inView) { lastTime = 0; return; }
    const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.1) : 1 / 60;
    if (lastTime) frameMs = frameMs * 0.9 + (time - lastTime) * 0.1;
    lastTime = time;
    azimuth += (desiredAzimuth - azimuth) * (1 - Math.exp(-dt * 6));
    if (Math.abs(desiredAzimuth - azimuth) < 0.01) azimuth = desiredAzimuth;
    placeCamera();
    // Waves (and the boat riding them) stand still for prefers-reduced-motion.
    const elapsed = reducedMotion.matches ? 0 : (time - clockStart) / 1000;
    sea.update(elapsed, night ? 1 : 0);
    const surface = sea.surfaceAt(boat.position.x, boat.position.z, elapsed);
    boat.position.y = surface.height;
    boat.rotation.set(Math.atan(surface.dz) * 0.8, boatYaw, -Math.atan(surface.dx) * 0.8);
    post.render();
    if (viewport.dataset.state !== 'ready') {
      viewport.dataset.state = 'ready';
      canvas.removeAttribute('aria-hidden');
      viewport.querySelector('.ag3-poster')?.setAttribute('aria-hidden', 'true');
      if (status) status.textContent = 'Атрани готов. Город можно повернуть.';
      document.querySelectorAll<HTMLButtonElement>('[data-city-turn], [data-city-reset], [data-city-time]').forEach(b => { b.disabled = false; });
    }
    if (azimuth !== desiredAzimuth || options.debug || !reducedMotion.matches) wake();
  }

  function wake() {
    if (!frame && !disposed && !lost && inView && !document.hidden) frame = requestAnimationFrame(render);
  }

  function setNight(on: boolean) {
    night = on;
    lighting.setNight(on ? 1 : 0);
    post.setNight(on ? 1 : 0);
    root.dataset.scene = on ? 'night' : 'day';
    wake();
  }
  function setAzimuth(deg: number, immediate = false) {
    desiredAzimuth = clampAzimuth(deg);
    if (immediate) azimuth = desiredAzimuth;
    wake();
  }

  document.querySelectorAll<HTMLButtonElement>('[data-city-turn]').forEach(button => button.addEventListener('click', () => {
    shot = null; setAzimuth(stepAzimuth(desiredAzimuth, button.dataset.cityTurn === 'left' ? -1 : 1));
  }, { signal }));
  document.querySelector('[data-city-reset]')?.addEventListener('click', () => { shot = null; setAzimuth(VIEW.azimuthDefaultDeg); }, { signal });
  document.querySelectorAll<HTMLButtonElement>('[data-city-time]').forEach(button => button.addEventListener('click', () => setNight(button.dataset.cityTime === 'night'), { signal }));

  renderer.onDeviceLost = () => {
    lost = true;
    cancelAnimationFrame(frame); frame = 0;
    viewport.dataset.state = 'fallback';
    canvas.setAttribute('aria-hidden', 'true');
    viewport.querySelector('.ag3-poster')?.removeAttribute('aria-hidden');
    if (status) status.textContent = 'Сейчас — открытка Атрани. Обновите страницу, чтобы оживить город.';
    document.querySelectorAll<HTMLButtonElement>('[data-city-turn], [data-city-reset], [data-city-time]').forEach(b => { b.disabled = true; });
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(frame); frame = 0; lastTime = 0; } else wake();
  }, { signal });
  const observer = new IntersectionObserver(entries => {
    inView = entries[0].isIntersecting;
    if (!inView) { cancelAnimationFrame(frame); frame = 0; lastTime = 0; } else wake();
  }, { rootMargin: '100px' });
  observer.observe(viewport);
  const sizeObserver = new ResizeObserver(resize);
  sizeObserver.observe(viewport);
  resize();

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    observer.disconnect(); sizeObserver.disconnect(); events.abort();
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(material => {
        materials.add(material);
        for (const value of Object.values(material)) if ((value as THREE.Texture)?.isTexture) textures.add(value as THREE.Texture);
      });
    });
    geometries.forEach(g => g.dispose()); textures.forEach(t => t.dispose()); materials.forEach(m => m.dispose());
    lighting.sun.shadow.map?.dispose();
    lighting.environment.dispose();
    post.dispose();
    renderer.dispose();
  }
  window.addEventListener('pagehide', event => { if (!event.persisted) dispose(); }, { signal });
  if (import.meta.hot) import.meta.hot.dispose(dispose);

  const handle: AtraniHandle = {
    dispose,
    setNight: (on: boolean) => setNight(on),
    turn: dir => { shot = null; setAzimuth(stepAzimuth(desiredAzimuth, dir)); },
    reset: () => { shot = null; setAzimuth(VIEW.azimuthDefaultDeg); },
    stats: () => ({ triangles: renderer.info.render.triangles, calls: renderer.info.render.drawCalls, frameMs }),
    anchors: () => ({ ...anchors }),
  };

  if (options.debug) {
    installDebug({
      handle, renderer, camera, viewport, scene,
      setAzimuth: (deg: number) => { shot = null; setAzimuth(deg, true); },
      setReviewShot: (id: string) => {
        const s = REVIEW_SHOTS.find(r => r.id === id);
        if (!s) throw new Error(`unknown review shot ${id}`);
        shot = { center: [...(s.center ?? VIEW.center)], distance: s.distance ?? VIEW.distance, azimuthDeg: s.azimuthDeg };
        desiredAzimuth = azimuth = s.azimuthDeg;
        wake();
      },
      freezeCamera: (frozen: boolean) => { cameraFrozen = frozen; },
      setHour: (hour: number) => { lighting.setHour(hour); wake(); },
      redraw: () => { post.render(); },
    });
  }
  return handle;
}
