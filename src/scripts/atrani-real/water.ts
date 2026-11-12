// The sea patch: graded grid from the shoreline 90 m out, swells displaced on the GPU, colour by depth, two scrolling
// ripple normal maps, Fresnel reflections of the sky, foam on the zero-depth line, caustics in the shallows, and a soft
// fade to nothing at the outer edges so it dissolves into the page.
import * as THREE from 'three/webgpu';
import {
  abs, attribute, clamp, cos, exp, float, max, mix, normalize, positionLocal, positionWorld, sin, smoothstep, texture,
  transformNormalToView, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import { SWELLS, buildSeaGrid, seaEdgeFade, waveAt } from '../../lib/atrani/sea.mjs';
import { generateRipples } from '../../lib/atrani/texgen.mjs';
import type { Heightfield, XZ } from './data';
import type { Materials } from './materials';

const MAX_REFLECTIONS = 12;
const DAY = { near: new THREE.Color('#4fb3a8'), far: new THREE.Color('#0e4a63') };
const NIGHT = { near: new THREE.Color('#1a4c62'), far: new THREE.Color('#0b2236') };

export interface Sea {
  mesh: THREE.Mesh;
  update(elapsed: number, night: number): void;
  setReflections(stops: { x: number; color: THREE.Color }[]): void;
  freezeForPathTrace(elapsed: number): THREE.Mesh;
  /** Displaced surface height and slopes at (x, z), with the same shallow/edge damping as the GPU (for the boat). */
  surfaceAt(x: number, z: number, elapsed: number): { height: number; dx: number; dz: number };
}

/** Northern and southern extent of the coastline across the plate, scanned on the heightfield. */
function shoreBand(heightfield: Heightfield, plate: XZ[]) {
  const xs = plate.map(p => p[0]), zs = plate.map(p => p[1]);
  const [x0, x1, zMax] = [Math.min(...xs), Math.max(...xs), Math.max(...zs)];
  let minZ = Infinity, maxZ = -Infinity;
  for (let x = x0; x <= x1; x += 2) {
    for (let z = zMax; z > zMax - 200; z -= 0.5) {
      if (heightfield.sample(x, z) >= 0) { if (z < zMax) { minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); } break; }
    }
  }
  return { plateMinX: x0, plateMaxX: x1, shoreMinZ: Number.isFinite(minZ) ? minZ : zMax - 40, shoreMaxZ: Number.isFinite(maxZ) ? maxZ : zMax - 20 };
}

export function createSea(heightfield: Heightfield, plate: XZ[], _materials: Materials): Sea {
  const band = shoreBand(heightfield, plate);
  const grid = buildSeaGrid(band);
  const { bounds } = grid;
  const count = grid.positions.length / 3;
  const depth = new Float32Array(count), edge = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = grid.positions[i * 3], z = grid.positions[i * 3 + 2];
    depth[i] = -heightfield.sample(x, z);
    edge[i] = seaEdgeFade(x, z, bounds);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(grid.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('seaDepth', new THREE.BufferAttribute(depth, 1));
  geometry.setAttribute('seaEdge', new THREE.BufferAttribute(edge, 1));
  geometry.setIndex(new THREE.BufferAttribute(grid.index, 1));
  geometry.computeBoundingSphere();

  const ripplesRaw = generateRipples(512);
  const ripples = new THREE.DataTexture(ripplesRaw.normal, ripplesRaw.size, ripplesRaw.size, THREE.RGBAFormat);
  ripples.name = 'sea-ripples';
  ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping;
  ripples.minFilter = THREE.LinearMipmapLinearFilter; ripples.magFilter = THREE.LinearFilter;
  ripples.generateMipmaps = true; ripples.anisotropy = 8; ripples.colorSpace = THREE.NoColorSpace;
  ripples.needsUpdate = true;

  const uTime = uniform(0), uNight = uniform(0);
  const uNear = uniform(DAY.near.clone()), uFar = uniform(DAY.far.clone());
  const uStops = uniformArray(new Array(MAX_REFLECTIONS).fill(0).map(() => new THREE.Vector4(0, 0, 0, 0)), 'vec4');

  const seaDepth = attribute('seaDepth', 'float'), seaEdge = attribute('seaEdge', 'float');
  // Swells calm down in the shallows and towards the faded edges.
  const waveScale = seaEdge.mul(mix(float(0.28), float(1), smoothstep(0.1, 1.6, seaDepth)));
  const swell = (p: ReturnType<typeof vec2>) => {
    let h: any = float(0), dx: any = float(0), dz: any = float(0);
    for (const w of SWELLS) {
      const phase = p.x.mul(w.kx).add(p.y.mul(w.kz)).add(uTime.mul(w.speed)).add(w.phase);
      h = h.add(sin(phase).mul(w.amplitude));
      const g = cos(phase).mul(w.amplitude);
      dx = dx.add(g.mul(w.kx)); dz = dz.add(g.mul(w.kz));
    }
    return { h, dx, dz };
  };

  const material = new THREE.MeshPhysicalNodeMaterial({ roughness: 0.08, metalness: 0, ior: 1.33, transparent: true, depthWrite: false });
  material.name = 'sea';
  const local = swell(vec2(positionLocal.x, positionLocal.z));
  material.positionNode = positionLocal.add(vec3(0, local.h.mul(waveScale), 0));

  const p = vec2(positionWorld.x, positionWorld.z);
  const s = swell(p);
  const rippleA = texture(ripples, p.mul(0.09).add(vec2(uTime.mul(0.021), uTime.mul(0.013)))).xy.mul(2).sub(1);
  const rippleB = texture(ripples, vec2(p.x.mul(0.047).sub(p.y.mul(0.03)), p.y.mul(0.052).add(p.x.mul(0.02))).sub(vec2(uTime.mul(0.009), uTime.mul(-0.017)))).xy.mul(2).sub(1);
  const rippleStrength = smoothstep(0.05, 0.9, seaDepth).mul(seaEdge).mul(0.9);
  const ripple = rippleA.add(rippleB.mul(0.7)).mul(rippleStrength);
  const worldNormal = normalize(vec3(s.dx.mul(waveScale).negate().add(ripple.x), float(1), s.dz.mul(waveScale).negate().add(ripple.y)));
  material.normalNode = transformNormalToView(worldNormal);

  // Foam: two broken wash lines riding up and down the zero-depth contour.
  const noise = (q: ReturnType<typeof vec2>) => sin(q.x.mul(1.37).add(sin(q.y.mul(0.73)))).mul(sin(q.y.mul(1.51).add(cos(q.x.mul(0.91)))));
  const wash = float(0.1).add(sin(uTime.mul(0.7).add(sin(p.x.mul(0.15)).mul(0.5))).mul(0.08));
  const breaks = smoothstep(-0.65, 0.35, noise(p.mul(vec2(0.32, 0.42)).add(vec2(uTime.mul(-0.06), uTime.mul(0.12)))));
  const foamLine = exp(seaDepth.sub(wash).div(0.07).pow(2).negate()).add(exp(seaDepth.sub(wash).sub(0.22).div(0.05).pow(2).negate()).mul(0.3));
  const foam = clamp(foamLine.mul(breaks.mul(0.7).add(0.3)), 0, 1);

  // Colour by depth; caustics in the clear shallows by day.
  const depthMix = smoothstep(0, 6, seaDepth);
  let colour: any = mix(uNear, uFar, depthMix);
  // Caustics: two warped sine lattices at an odd angle, multiplied, so the bright web has ~1 m cells and no grid.
  const lattice = (q: any) => max(float(0), float(1).sub(abs(sin(q.x).add(sin(q.y))).mul(0.8))).pow(5);
  const ca = p.mul(2.3).add(vec2(sin(p.y.mul(1.1).add(uTime.mul(0.8))), sin(p.x.mul(1.3).sub(uTime.mul(0.6)))).mul(0.8));
  const cb = vec2(p.x.mul(1.4).sub(p.y.mul(1.9)), p.x.mul(1.9).add(p.y.mul(1.4))).add(vec2(sin(p.x.mul(0.9).sub(uTime.mul(0.7))), sin(p.y.mul(1.2).add(uTime.mul(0.5)))).mul(0.9));
  const caustic = lattice(ca).mul(lattice(cb)).mul(4).min(1);
  const shallow = float(1).sub(smoothstep(0.5, 2.7, seaDepth)).mul(smoothstep(0.12, 0.5, seaDepth));
  colour = mix(colour, vec3(0.86, 0.93, 0.91), foam.mul(0.75));
  material.colorNode = vec4(colour, 1);
  material.roughnessNode = mix(float(0.08), float(0.45), foam);

  // Night: light streaks of the illuminated front (Task 14 fills the stops: x, colour).
  let streaks: any = vec3(0, 0, 0);
  for (let i = 0; i < MAX_REFLECTIONS; i++) {
    const stop = uStops.element(i);
    const across = exp(p.x.sub(stop.x).div(1.6).pow(2).negate());
    const shimmer = smoothstep(-0.2, 0.9, sin(p.y.mul(1.9).add(uTime.mul(1.3)).add(sin(p.x.mul(0.8)))).add(ripple.x.mul(3)));
    streaks = streaks.add(vec3(stop.y, stop.z, stop.w).mul(across).mul(shimmer));
  }
  const nearShore = float(1).sub(smoothstep(10, 60, positionWorld.z.sub(band.shoreMaxZ)));
  material.emissiveNode = vec3(0.065, 0.085, 0.075).mul(caustic).mul(shallow).mul(float(1).sub(uNight)).mul(3)
    .add(streaks.mul(uNight).mul(nearShore).mul(seaEdge));

  // Shallow water shows the floor; the land cuts it at the shore; the outer edges fade out.
  const body = mix(float(0.42), float(0.92), smoothstep(0, 5, seaDepth));
  const shore = smoothstep(-0.02, 0.18, seaDepth);
  material.opacityNode = clamp(max(body, foam).mul(shore).mul(seaEdge), 0, 1);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sea';
  mesh.receiveShadow = true; mesh.castShadow = false;
  mesh.renderOrder = 1;

  function update(elapsed: number, night: number) {
    uTime.value = elapsed;
    uNight.value = night;
    uNear.value.copy(DAY.near).lerp(NIGHT.near, night);
    uFar.value.copy(DAY.far).lerp(NIGHT.far, night);
  }
  function setReflections(stops: { x: number; color: THREE.Color }[]) {
    const array = uStops.array as THREE.Vector4[];
    for (let i = 0; i < MAX_REFLECTIONS; i++) {
      const s = stops[i];
      array[i].set(s ? s.x : 0, s ? s.color.r : 0, s ? s.color.g : 0, s ? s.color.b : 0);
    }
  }
  function freezeForPathTrace(elapsed: number) {
    const g = geometry.clone();
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const scale = edge[i] * (0.28 + 0.72 * Math.min(1, Math.max(0, (depth[i] - 0.1) / 1.5)));
      pos.setY(i, waveAt(x, z, elapsed).height * scale);
    }
    g.computeVertexNormals();
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', transmission: 1, ior: 1.33, roughness: 0.06, thickness: 1,
      attenuationColor: new THREE.Color('#1c6f78'), attenuationDistance: 6,
    });
    glass.name = 'sea-pathtrace';
    const frozen = new THREE.Mesh(g, glass);
    frozen.name = 'sea:frozen';
    return frozen;
  }
  function surfaceAt(x: number, z: number, elapsed: number) {
    const scale = seaEdgeFade(x, z, bounds) * (0.28 + 0.72 * Math.min(1, Math.max(0, (-heightfield.sample(x, z) - 0.1) / 1.5)));
    const w = waveAt(x, z, elapsed);
    return { height: w.height * scale, dx: w.dx * scale, dz: w.dz * scale };
  }
  return { mesh, update, setReflections, freezeForPathTrace, surfaceAt };
}
