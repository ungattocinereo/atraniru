// Materials of the render scene: plain MeshStandard / MeshPhysical properties and maps only, because that is all the
// path tracer reads. Tints live in vertex colours; neutral maps are compensated so the tint is the mean colour.
import * as THREE from 'three/webgpu';
import { TEXTURE_KINDS, generateTexture } from '../../../src/lib/atrani/texgen.mjs';

const COLOURED = new Set(['brick', 'coppi', 'majolica']);

function dataTexture(data, size, srgb) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export function createTextures(size = 1024) {
  const lib = {};
  for (const kind of TEXTURE_KINDS) {
    const raw = generateTexture(kind, size);
    lib[kind] = { map: dataTexture(raw.map, size, true), roughnessMap: dataTexture(raw.roughness, size, false), normalMap: dataTexture(raw.normal, size, false), meanLinear: raw.meanLinear };
  }
  return lib;
}

/** name → [texture kind | null, base colour, roughness, extra] */
const TABLE = {
  plaster0: ['plaster0', '#ffffff', 0.93], plaster1: ['plaster1', '#ffffff', 0.93], plaster2: ['plaster2', '#ffffff', 0.93],
  vault: ['plaster0', '#ffffff', 0.95],
  stone: ['masonry', '#ffffff', 0.95],
  brick: ['brick', '#ffffff', 0.9],
  rock: ['limestone', '#ffffff', 0.95],
  paving: ['limestone', '#ffffff', 0.85],
  roof: ['plaster1', '#ffffff', 0.9],
  terrace: ['limestone', '#c98d6a', 0.8],
  coppi: ['coppi', '#ffffff', 0.85],
  majolica: ['majolica', '#ffffff', 0.3, { physical: true, clearcoat: 0.7, clearcoatRoughness: 0.15 }],
  asphalt: ['asphalt', '#ffffff', 0.95],
  sand: ['pebble', '#ffffff', 0.95],
  sandWet: ['pebble', '#ffffff', 0.35],
  seabed: ['pebble', '#ffffff', 0.9],
  fabric: ['fabric', '#ffffff', 0.9, { side: THREE.DoubleSide }],
  reed: ['fabric', '#ffffff', 0.95],
  paint: [null, '#ffffff', 0.55],
  terracottaPlain: [null, '#ffffff', 0.85],
  foliage: [null, '#ffffff', 0.9],
  iron: [null, '#ffffff', 0.5, { metalness: 0.6 }],
  bronze: [null, '#ffffff', 0.45, { metalness: 0.8 }],
  glass: [null, '#1d2a30', 0.06, { physical: true, metalness: 0.0, ior: 1.5, specularIntensity: 1 }],
  glassLit: [null, '#1d2a30', 0.06, { physical: true, emissive: '#ffb968', emissiveIntensity: 0 }],
  lamp: [null, '#f4ead6', 0.4, { emissive: '#ffd9a0', emissiveIntensity: 0 }],
  bulb: [null, '#fff4d8', 0.4, { emissive: '#ffcf8a', emissiveIntensity: 0 }],
  star: [null, '#ffffff', 0.4, { emissive: '#dff0ff', emissiveIntensity: 0 }],
  water: [null, '#ffffff', 0.05, { physical: true, transmission: 1, ior: 1.33, thickness: 1, attenuationColor: '#35b3b0', attenuationDistance: 5.5 }],
};

export function createMaterials({ clay = false, textures = null } = {}) {
  const out = {};
  for (const [name, [kind, color, roughness, extra = {}]] of Object.entries(TABLE)) {
    const { physical, ...params } = extra;
    const m = physical ? new THREE.MeshPhysicalMaterial({ color, roughness, ...params }) : new THREE.MeshStandardMaterial({ color, roughness, ...params });
    m.name = name;
    m.vertexColors = name !== 'water';
    if (kind && textures && !clay) {
      const set = textures[kind];
      m.map = set.map; m.roughnessMap = set.roughnessMap; m.normalMap = set.normalMap;
      if (!COLOURED.has(kind)) m.color.multiplyScalar(1 / set.meanLinear);
    }
    if (clay && name !== 'water' && !name.startsWith('glass')) { m.roughness = 0.9; m.metalness = 0; }
    out[name] = m;
  }
  return out;
}
