// Morning light: the ephemeris sun as one shadow-casting DirectionalLight, and an analytic Preetham sky as the
// environment (scene.background stays null — the page is the background).
import * as THREE from 'three/webgpu';
import { DAY_HOUR, sunAt } from '../../lib/atrani/sun.mjs';
import { skyEquirect } from '../../lib/atrani/sky.mjs';
import type { XZ } from './data';

const SUN_COLOR = '#ffc48a';
const SUN_INTENSITY = 4.0;
const SKY_W = 256, SKY_H = 128;
/** Hazy morning: a warmer horizon, and a sky low enough that the low sun stays the key light. */
const SKY = { turbidity: 4.5, level: 0.3 };

export interface Lighting {
  sun: THREE.DirectionalLight;
  environment: THREE.Texture;
  setHour(hour: number): void;
  /** 0 = day, 1 = night: fades the sun and the sky (the night scheme adds its own lights). */
  setNight(mix: number): void;
}

function skyTexture(hour: number) {
  const data = skyEquirect(SKY_W, SKY_H, sunAt(hour).dir, SKY);
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
  const t = new THREE.DataTexture(half, SKY_W, SKY_H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.name = 'atrani-sky';
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.userData.hour = hour;
  t.needsUpdate = true;
  return t;
}

export function createLighting(scene: THREE.Scene, plate: XZ[], options: { renderer: THREE.WebGPURenderer; top: number; bottom?: number }): Lighting {
  const { renderer, top, bottom = -6 } = options;
  let environment = skyTexture(DAY_HOUR);
  scene.environment = environment;
  scene.background = null;

  const sun = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);
  sun.name = 'sun';
  sun.castShadow = true;
  const mapSize = window.innerWidth <= 850 ? 2048 : 4096;
  sun.shadow.mapSize.set(mapSize, mapSize);
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.35;
  const cx = plate.reduce((s, p) => s + p[0], 0) / plate.length, cz = plate.reduce((s, p) => s + p[1], 0) / plate.length;
  sun.target.position.set(cx, (top + bottom) / 2, cz);
  scene.add(sun, sun.target);

  // Fit the orthographic shadow frustum to the plate prism (outline × [bottom, top]) as seen from the sun.
  const corners = plate.flatMap(([x, z]) => [new THREE.Vector3(x, bottom, z), new THREE.Vector3(x, top, z)]);
  function fitShadow() {
    const cam = sun.shadow.camera;
    cam.position.copy(sun.position);
    cam.lookAt(sun.target.position);
    cam.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const c of corners) box.expandByPoint(c.clone().applyMatrix4(cam.matrixWorldInverse));
    cam.left = box.min.x - 2; cam.right = box.max.x + 2;
    cam.bottom = box.min.y - 2; cam.top = box.max.y + 2;
    cam.near = Math.max(0.5, -box.max.z - 10);
    cam.far = -box.min.z + 10;
    cam.updateProjectionMatrix();
  }

  let night = 0;
  function setHour(hour: number) {
    const { dir } = sunAt(hour);
    sun.position.set(sun.target.position.x + dir[0] * 500, sun.target.position.y + dir[1] * 500, sun.target.position.z + dir[2] * 500);
    sun.updateMatrixWorld(true);
    fitShadow();
    // The environment is PMREM-filtered and cached per texture: a new hour needs a new texture, not needsUpdate.
    if (scene.environment === environment && environment.userData.hour !== hour) {
      const next = skyTexture(hour);
      scene.environment = next;
      environment.dispose();
      environment = next;
    }
    renderer.shadowMap.needsUpdate = true;
  }
  function setNight(mix: number) {
    night = Math.min(1, Math.max(0, mix));
    sun.intensity = SUN_INTENSITY * (1 - night);
    sun.visible = night < 1;
    scene.environmentIntensity = 1 - 0.94 * night;
    renderer.shadowMap.needsUpdate = true;
  }
  setHour(DAY_HOUR);
  return { sun, get environment() { return environment; }, setHour, setNight };
}
