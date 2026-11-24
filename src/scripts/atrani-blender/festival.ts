import * as THREE from 'three';
import type { Manifest } from './load';
import { MAX_ARCHES, type SharedUniforms } from './materials';

// The festival night of Atrani, 2026 ("La Magia del Natale"): the night theme is always the
// town's festival illumination (scripts/atrani-blender/festival.py builds and bakes it).
//
// Baked light cannot change colour, so the coloured floods, the arch glows and the apse
// uplights are baked into their own atlas (light-flood-near) and the lit material recolours
// that term live (materials.ts FLOOD_GLSL):
// - whole-town colour scenes, as in the video: the baked multicolour scene most of the time,
//   then a short 0.9 s cross-fade to all-red ("rosso"), back, later to cool white ("ghiaccio");
// - the arcade: every arch takes its own colour from a palette walk, one step every ~7 s,
//   staggered along the row (the "alive" part of the picture), and follows the scenes too;
// - the sea reflects the arches and the apse in their current colours (water.ts).
// Reduced motion: one static multicolour scene, arches in their fixed colours, no twinkle.

// Light colours (linear, max channel 1): the same table as festival.py PALETTE.
export const FESTIVAL_PALETTE: Record<string, [number, number, number]> = {
  rosso: [1.0, 0.05, 0.09], salmone: [1.0, 0.30, 0.16], magenta: [1.0, 0.07, 0.52],
  rosa: [1.0, 0.36, 0.72], ciano: [0.06, 0.78, 1.0], verde: [0.10, 1.0, 0.32],
  viola: [0.52, 0.18, 1.0], blu: [0.16, 0.30, 1.0], ambra: [1.0, 0.56, 0.12],
  bianco: [1.0, 0.86, 0.70], ghiaccio: [0.78, 0.88, 1.0],
};

// Whole-town scenes: [name, seconds held, tint (null = the baked multicolour)], 0.9 s fades.
type Scene = { name: string; hold: number; tint: [number, number, number] | null };
export const SCENES: Scene[] = [
  { name: 'multi', hold: 26, tint: null },
  { name: 'rosso', hold: 11, tint: [1.0, 0.07, 0.14] },
  { name: 'multi', hold: 26, tint: null },
  { name: 'ghiaccio', hold: 11, tint: [0.66, 0.80, 1.0] },
];
export const FADE = 0.9;
export const ARCH_STEP = 7;      // seconds per palette step of an arch
export const ARCH_FADE = 0.85;    // seconds of its cross-fade
const ARCH_STAGGER = 0.9;        // seconds between neighbouring arches

const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/** Scene weights at time t: { tint, w } with w = 0 in the multicolour scene. Pure. */
export function sceneAt(t: number): { tint: [number, number, number]; w: number; name: string } {
  const period = SCENES.reduce((s, sc) => s + sc.hold + FADE, 0);
  let u = ((t % period) + period) % period;
  for (let i = 0; i < SCENES.length; i++) {
    const a = SCENES[i], b = SCENES[(i + 1) % SCENES.length];
    if (u < a.hold) return weightOf(a, b, 0);
    u -= a.hold;
    if (u < FADE) return weightOf(a, b, smooth(u / FADE));
    u -= FADE;
  }
  return { tint: [1, 1, 1], w: 0, name: 'multi' };
}

function weightOf(a: Scene, b: Scene, k: number) {
  const wa = a.tint ? 1 - k : 0, wb = b.tint ? k : 0;
  const tint = a.tint && b.tint ? lerp3(a.tint, b.tint, k) : (a.tint ?? b.tint ?? [1, 1, 1]);
  return { tint: tint as [number, number, number], w: Math.max(wa, wb), name: k < 0.5 ? a.name : b.name };
}

function lerp3(a: readonly number[], b: readonly number[], k: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/** Colour of arch i at time t in the multicolour scene (palette walk). Pure. */
export function archColour(i: number, t: number, cycle: string[], start: number): [number, number, number] {
  const local = Math.max(0, t - i * ARCH_STAGGER);
  const k = Math.floor(local / ARCH_STEP);
  const f = smooth(((local - k * ARCH_STEP) - (ARCH_STEP - ARCH_FADE)) / ARCH_FADE);
  const n = cycle.length;
  const a = FESTIVAL_PALETTE[cycle[(((start + k) % n) + n) % n]];
  const b = FESTIVAL_PALETTE[cycle[(((start + k + 1) % n) + n) % n]];
  return lerp3(a, b, f);
}

export type Festival = {
  update(time: number, reduced: boolean): void;
  dispose(): void;
};

// A soft blue halo around the LED tree: one camera-facing quad, additive, night only (there is
// no bloom pass; this is the only glow that is not baked). One draw call, two triangles.
const haloVertex = /* glsl */ `
  uniform vec3 uCentre;
  uniform vec2 uSize;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 mv = viewMatrix * vec4(uCentre, 1.0);
    mv.xy += (uv - 0.5) * uSize;
    gl_Position = projectionMatrix * mv;
  }
`;
const haloFragment = /* glsl */ `
  uniform vec3 uColour;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec2 q = (vUv - 0.5) * 2.0;
    float r2 = dot(q, q);
    float a = exp(-4.2 * r2) * (1.0 - smoothstep(0.7, 1.0, r2)) * uStrength;
    if (a < 0.002) discard;
    gl_FragColor = vec4(uColour, a);
    #include <colorspace_fragment>
  }
`;

export function createFestival(manifest: Manifest, shared: SharedUniforms, scene?: THREE.Scene): Festival {
  const info = manifest.festival;
  shared.uFloodScale.value = manifest.floodScale ?? 1;
  if (!info) return { update() { /* no festival data: plain night */ }, dispose() {} };
  const t = info.tree;
  const haloMat = new THREE.ShaderMaterial({
    uniforms: {
      uCentre: { value: new THREE.Vector3(t.base[0], t.base[1] + t.height * 0.45, t.base[2]) },
      uSize: { value: new THREE.Vector2(t.height * 0.82, t.height * 1.32) },
      uColour: { value: new THREE.Color(0.20, 0.37, 1.0) },
      uStrength: { value: 0 },
    },
    vertexShader: haloVertex, fragmentShader: haloFragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), haloMat);
  halo.name = 'festival-tree-halo';
  halo.frustumCulled = false;
  halo.renderOrder = 4;
  halo.visible = false;
  scene?.add(halo);
  // the static blue arch under the church bastion does not cycle (its light is in the base atlas)
  const arches = info.arches.filter(a => a.cycle !== false).slice(0, MAX_ARCHES);
  // each arch by the two ends of its opening on the front face (plan x, z), west end first
  arches.forEach((a, i) => shared.uArch.value[i].set(a.ends[0][0], a.ends[0][1], a.ends[1][0], a.ends[1][1]));
  shared.uArchCount.value = arches.length;
  shared.uArchTop.value = Math.max(...info.arches.map(a => a.crown), 12) + 0.6;
  shared.uTree.value.set(info.tree.base[0], info.tree.base[1], info.tree.base[2], info.tree.height);
  shared.uTreeR.value = info.tree.radius;
  const cycle = info.archCycle;
  const starts = arches.map(a => Math.max(0, cycle.indexOf(a.colour)));
  const apse = FESTIVAL_PALETTE.rosso;
  const tmp = new THREE.Vector3();
  const tint = new THREE.Vector3();

  return {
    dispose() { scene?.remove(halo); halo.geometry.dispose(); haloMat.dispose(); },
    update(time, reduced) {
      const m = shared.uMix.value;
      halo.visible = m > 0.3;
      haloMat.uniforms.uStrength.value = 0.25 * Math.min(1, (m - 0.3) / 0.6);
      const sc = reduced ? { tint: [1, 1, 1] as [number, number, number], w: 0 } : sceneAt(time);
      tint.set(...sc.tint);
      shared.uSceneTint.value.copy(tint);
      shared.uSceneW.value = sc.w;
      arches.forEach((a, i) => {
        const base = reduced ? FESTIVAL_PALETTE[a.colour] ?? FESTIVAL_PALETTE.bianco : archColour(i, time, cycle, starts[i]);
        tmp.set(...base).lerp(tint, sc.w);
        shared.uArchCol.value[i].copy(tmp);
      });
      shared.uApseCol.value.set(...apse).lerp(tint, sc.w);
    },
  };
}
