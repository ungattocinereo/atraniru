import * as THREE from 'three';
import type { SceneContext } from './scene';
import { JP, WASH_GLSL, display, instancedQuads, type JpShared } from './jp-wash';
import { mulberry32 } from './volley';

// Two light touches on top of the water, which keeps its own swell and surf (water.ts, surf.ts):
// glints, short strokes of bare paper that come and go on the open water, each at its own place in the bay;
// and a thin line of foam along the beach that breathes in and out with a slow wave travelling along the shore.

const glintVertex = /* glsl */ `
  attribute vec4 aPlace;   // x, z, length, width
  attribute vec3 aBlink;   // seconds, start, seed
  uniform float uTime, uSea;
  uniform vec2 uAlong;     // direction of a stroke on the water: across the view
  varying vec2 vUv;
  varying vec2 vThere;     // how much of it is there, seed
  void main() {
    float t = uTime / aBlink.x + aBlink.y;
    float u = fract(t), turn = floor(t);
    // Every time it comes back the glint lies a little elsewhere.
    vec2 other = fract(sin((turn + 1.0) * vec2(12.9898, 78.233) + aBlink.z * 43.0) * 43758.5453) - 0.5;
    float there = sin(3.14159 * u); there *= there * there;
    vec2 across = vec2(-uAlong.y, uAlong.x);
    vec2 at = aPlace.xy + other * 9.0 + uAlong * (position.x * aPlace.z * (0.6 + 0.4 * there) + 0.9 * sin(uTime * 0.5 + aBlink.z * 30.0)) + across * position.y * aPlace.w;
    vUv = position.xy * 2.0;
    vThere = vec2(there, aBlink.z);
    gl_Position = projectionMatrix * viewMatrix * vec4(at.x, uSea + 0.08, at.y, 1.0);
  }
`;
const glintFragment = /* glsl */ `
  uniform float uMix, uStrength;
  uniform vec3 uPaper;
  varying vec2 vUv;
  varying vec2 vThere;
  ${WASH_GLSL}
  void main() {
    // A dry brush stroke: pointed ends, a broken edge.
    float dry = jpNoise(vec2(vUv.x * 5.0 + vThere.y * 70.0, vUv.y * 1.5));
    float body = (1.0 - smoothstep(0.35, 1.0, abs(vUv.x))) * (1.0 - smoothstep(0.25 + 0.5 * dry, 1.0, abs(vUv.y)));
    float alpha = body * vThere.x * uStrength * mix(0.85, 0.25, uMix);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uPaper * uPaper, alpha);
    #include <colorspace_fragment>
  }
`;

const foamVertex = /* glsl */ `
  attribute vec4 aPlace;   // x, z, length, width
  attribute vec4 aShore;   // seaward direction x, z; place along the shore (metres); seed
  uniform float uTime, uSea;
  varying vec2 vUv;
  varying vec2 vThere;
  void main() {
    // One slow wave runs along the beach: the foam line moves in, thins, and is drawn back.
    float wave = sin(uTime * 0.62 - aShore.z * 0.085 + 1.3 * sin(aShore.z * 0.031));
    float small = sin(uTime * 1.7 + aShore.w * 40.0);
    vec2 seaward = aShore.xy, along = vec2(-seaward.y, seaward.x);
    vec2 at = aPlace.xy + seaward * (-0.9 * wave + 0.15 * small + position.y * aPlace.w * (1.0 + 0.25 * wave)) + along * position.x * aPlace.z;
    vUv = position.xy * 2.0;
    vThere = vec2(0.55 + 0.45 * wave, aShore.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(at.x, uSea + 0.06, at.y, 1.0);
  }
`;
const foamFragment = /* glsl */ `
  uniform float uMix, uStrength;
  uniform vec3 uPaper;
  varying vec2 vUv;
  varying vec2 vThere;
  ${WASH_GLSL}
  void main() {
    float lace = jpNoise(vUv * vec2(3.0, 2.0) + vThere.y * 60.0);
    float body = (1.0 - smoothstep(0.45, 1.0, abs(vUv.x))) * (1.0 - smoothstep(0.15 + 0.55 * lace, 0.95, abs(vUv.y)));
    float alpha = body * vThere.x * uStrength * mix(0.62, 0.22, uMix);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uPaper * uPaper, alpha);
    #include <colorspace_fragment>
  }
`;

export function createJpSea(ctx: SceneContext, shared: JpShared) {
  const rnd = mulberry32(8123);
  const shore = ctx.shore;
  const paper = new THREE.Vector3(...display(JP.white));
  const uSea = { value: ctx.manifest.seaLevel };

  const gPlace: number[] = [], gBlink: number[] = [];
  const glints = ctx.small ? 70 : 150;
  for (let i = 0, tries = 0; i < glints && tries < 4000; tries++) {
    // More of them near the town, fewer and longer far out.
    const far = Math.pow(rnd(), 1.5), x = -150 + rnd() * 400, z = 62 + far * 300;
    if (shore && shore.distance(x, z) < 6) continue;
    gPlace.push(x, z, 2.2 + 3.5 * rnd() + 4 * far, 0.32 + 0.3 * rnd() + 0.35 * far);
    gBlink.push(4.5 + 5 * rnd(), rnd(), rnd());
    i++;
  }
  const glintCount = gPlace.length / 4;
  const azimuth = ctx.baseAzimuth;
  const base = { uTime: shared.uTime, uMix: shared.uMix, uSea, uPaper: { value: paper }, uStrength: { value: 1 } };
  const options = { transparent: true, depthWrite: false, side: THREE.DoubleSide } as const;
  const glintGeometry = instancedQuads(glintCount, { aPlace: { size: 4, data: gPlace }, aBlink: { size: 3, data: gBlink } });
  const glintMaterial = new THREE.ShaderMaterial({
    uniforms: { ...base, uAlong: { value: new THREE.Vector2(Math.cos(azimuth), -Math.sin(azimuth)) } },
    vertexShader: glintVertex, fragmentShader: glintFragment, ...options,
  });
  const glint = new THREE.Mesh(glintGeometry, glintMaterial);

  // The foam line: points of the water one to two metres off the beach, each with the direction to the open sea.
  const fPlace: number[] = [], fShore: number[] = [];
  if (shore) {
    const step = 2.2;
    for (let z = 18; z <= 78; z += step) for (let x = -62; x <= 92; x += step) {
      const d = shore.distance(x, z);
      if (d < 0.5 || d >= 0.5 + step * 0.8) continue;
      let gx = shore.distance(x + 1.5, z) - shore.distance(x - 1.5, z), gz = shore.distance(x, z + 1.5) - shore.distance(x, z - 1.5);
      const g = Math.hypot(gx, gz);
      if (g < 0.5) continue;
      gx /= g; gz /= g;
      // Only where the land behind the line is a beach, not a wall or a rock.
      const land = ctx.surface.top(x - gx * 4, z - gz * 4, ['shore']), dry = ctx.surface.top(x - gx * 9, z - gz * 9, ['shore']);
      if (land === undefined || dry === undefined || land < uSea.value + 0.15 || land > uSea.value + 1.6 || dry > uSea.value + 3.2) continue;
      fPlace.push(x + (rnd() - 0.5) * 0.8, z + (rnd() - 0.5) * 0.8, 3.6 + 2 * rnd(), 1.5 + 0.9 * rnd());
      fShore.push(gx, gz, x * 0.75 - z * 0.66, rnd());
    }
  }
  const foamCount = fPlace.length / 4;
  const foamGeometry = instancedQuads(foamCount, { aPlace: { size: 4, data: fPlace }, aShore: { size: 4, data: fShore } });
  const foamMaterial = new THREE.ShaderMaterial({ uniforms: base, vertexShader: foamVertex, fragmentShader: foamFragment, ...options });
  const foam = new THREE.Mesh(foamGeometry, foamMaterial);
  glint.name = 'jp-glints'; foam.name = 'jp-foam';
  glint.frustumCulled = foam.frustumCulled = false;
  glint.renderOrder = foam.renderOrder = 3;
  ctx.scene.add(foam, glint);
  return {
    glints: glintCount, foam: foamCount,
    dispose() {
      ctx.scene.remove(foam, glint);
      glintGeometry.dispose(); foamGeometry.dispose(); glintMaterial.dispose(); foamMaterial.dispose();
    },
  };
}
