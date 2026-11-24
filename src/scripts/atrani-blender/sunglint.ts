import * as THREE from 'three';
import { GLINT_WIDTH, glintPosition, glintStrength } from './glint';
import type { Layer, SceneContext } from './scene';

// Round 3 (client): the moving sun-glint band and its catches are switched OFF. Flip this constant to
// bring the whole feature back (scene.ts registers createSunGlint instead of createMoonPath; the
// shaders still carry the code, the uniforms stay at strength 0 while it is off).
export const SUN_GLINT_ENABLED = false;

// The "clever sun glint" (Task 8): not a simulated sun but a warm band of light that sweeps the
// town and the bay every 16 s over the baked light, and slides when the visitor turns the town.
// This layer only drives the shared uniforms; the look lives in materials.ts (town, dome, windows)
// and water.ts (sea path, moon path).

// Horizontal axis of the band, three.js coordinates (tuned by eye from the brief's (-0.64, 0, -0.77)):
// the band lines run from the back-left to the front-right, so on screen they are slanted and the
// band sweeps across the town from left to right and back.
export const GLINT_AXIS = new THREE.Vector3(0.93, 0, -0.37).normalize();
// Upward tilt of the light sheet: taller things (bell tower, dome, upper houses) are reached first
// when the band travels in +axis direction, so it rakes down them.
export const GLINT_TILT = 0.45;
// World direction toward the sun for the sheen, the window catches and the dome highlight. The bake's
// "Sole del mattino" stands in the south-east, high (three +x = east, +z = south, the sea). The
// facades of Atrani are not axis-aligned: the sea fronts face roughly SSW (-0.6, 0, 0.8) and the side
// walls ESE; this direction keeps both families on the sun side (n.l about 0.4 and 0.7).
export const SUN_DIR = new THREE.Vector3(-0.785, 0.5, 0.366).normalize();
// Dense core of the town (houses, church, waterfront); the band's -1..+1 lies just outside it.
const CORE = { min: [-120, 0, -140] as const, max: [115, 75, 75] as const };
// Dome of Santa Maria Maddalena, measured from the `landmarks` geometry (green-dominant COLOR_0
// cluster below the highest green vertex: centre x 70.1, z -13.45, y 50.65..60.66, radius 6.3).
export const DOME = { center: [70.1, 51.6, -13.45] as const, radius: 6.5, height: 9.4 };
// The moon path at night lies on this patch of open water (right of the church) as seen from the hero
// view: the moon direction is the mirror of the hero camera's ray to it, fixed once. Turning the town
// then moves the path like a real reflection; time never does.
const MOON_WATER = new THREE.Vector3(75, 0, 80);

export function createSunGlint(ctx: SceneContext): Layer {
  const u = ctx.materials.shared;
  const dir = GLINT_AXIS.clone().add(new THREE.Vector3(0, GLINT_TILT, 0)).normalize();
  // The corners of the core box project symmetrically about its centre: half extent along dir.
  const size = new THREE.Vector3(CORE.max[0] - CORE.min[0], CORE.max[1] - CORE.min[1], CORE.max[2] - CORE.min[2]);
  const extent = (Math.abs(size.x * dir.x) + Math.abs(size.y * dir.y) + Math.abs(size.z * dir.z)) / 2;
  // That half extent maps to 1 - width - margin, so at +-1 the band is just off the town.
  const half = extent / (1 - GLINT_WIDTH - 0.04);
  const centre = new THREE.Vector3(
    (CORE.min[0] + CORE.max[0]) / 2, (CORE.min[1] + CORE.max[1]) / 2, (CORE.min[2] + CORE.max[2]) / 2,
  );
  u.uGlintDir.value.copy(dir);
  u.uGlintAxis.value.set(centre.x, centre.y, centre.z, half);
  u.uSunDir.value.copy(SUN_DIR);
  u.uDome.value.set(DOME.center[0], DOME.center[1], DOME.center[2], DOME.radius);
  u.uDomeHeight.value = DOME.height;

  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  let strength = 0;
  // Check scripts can pin the band (null = follow the clock).
  let pinned: number | null = null;
  if (debug) debug.setGlint = (p: number | null) => { pinned = p; ctx.wake(); };
  function apply(time: number) {
    const reduced = ctx.motion.reduced;
    const pos = pinned ?? glintPosition(time, ctx.orbit.azimuth, reduced);
    // glintPosition wraps at +-1: fade there, so the jump from one side to the other is never seen
    // (on the town it is off-stage anyway; on the wide sea path it would show).
    const edge = 1 - smoothstep(0.84, 1.0, Math.abs(pos));
    strength = glintStrength(u.uMix.value) * edge;
    u.uGlintPos.value = pos;
    u.uGlintStrength.value = strength;
    u.uGlintDay.value = glintStrength(u.uMix.value);
    // Direction of travel (d pos / dt has the sign of sin(2 pi t / 16)); smooth through the turns.
    u.uGlintVel.value = reduced ? 0 : Math.max(-1, Math.min(1, 3 * Math.sin((2 * Math.PI * time) / 16)));
    if (debug) debug.glint = { pos, strength };
  }
  apply(0);

  let moonSet = false;
  function placeMoon() {
    const water = ctx.water?.mesh.material as THREE.ShaderMaterial | undefined;
    const uMoonDir = water?.uniforms.uMoonDir;
    if (!uMoonDir || ctx.camera.position.lengthSq() === 0) return;
    // Hero view only (the orbit starts there); the camera is placed before the first frame.
    const ray = MOON_WATER.clone().sub(ctx.camera.position).normalize();
    (uMoonDir.value as THREE.Vector3).set(ray.x, -ray.y, ray.z).normalize();
    moonSet = true;
  }

  return {
    update(_dt, time) {
      if (!moonSet && ctx.orbit.azimuth === 0) placeMoon();
      apply(time);
    },
    // The band moves slowly: 30 fps is plenty. Reduced motion: it only moves with the orbit,
    // which the controls already render; at night there is nothing to animate.
    active() { return !ctx.motion.reduced && glintStrength(u.uMix.value) > 0 ? 'low' : false; },
    dispose() { u.uGlintStrength.value = 0; u.uGlintDay.value = 0; },
  };
}

function smoothstep(e0: number, e1: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

// What remains with the glint off: the faint, still moon path on the night water. It is placed once,
// from the start view, exactly as createSunGlint does; the glint uniforms stay at 0 (their defaults).
export function createMoonPath(ctx: SceneContext): Layer {
  const u = ctx.materials.shared;
  u.uGlintStrength.value = 0;
  u.uGlintDay.value = 0;
  // Fixed lighting for the small, view-dependent clay and glass highlights.
  u.uSunDir.value.copy(SUN_DIR);
  u.uDome.value.set(...DOME.center, DOME.radius);
  u.uDomeHeight.value = DOME.height;
  let placed = false;
  return {
    update() {
      if (placed) return;
      const water = ctx.water?.mesh.material as THREE.ShaderMaterial | undefined;
      const uMoonDir = water?.uniforms.uMoonDir;
      if (!uMoonDir || ctx.camera.position.lengthSq() === 0) return;
      const ray = MOON_WATER.clone().sub(ctx.camera.position).normalize();
      (uMoonDir.value as THREE.Vector3).set(ray.x, -ray.y, ray.z).normalize();
      placed = true;
    },
    active: () => false,
    dispose() {},
  };
}
