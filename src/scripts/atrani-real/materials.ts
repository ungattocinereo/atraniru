// Material library of the figure. Day look is plain MeshStandard/MeshPhysical properties (+ maps) so the raster and the
// path tracer agree; raster-only additions are TSL nodes (baked AO through aoNode) the path tracer does not read.
import * as THREE from 'three/webgpu';
import { attribute } from 'three/tsl';
import type { Tint } from './data';
import type { TextureKind, TextureLibrary } from './textures';

export const TINTS: Record<Tint, string> = { white: '#efe9dc', cream: '#e6d9b8', lime: '#dfe3c0', salmon: '#dba090', ochre: '#d9b877', grey: '#c9c7bd' };

type Std = THREE.MeshStandardNodeMaterial;
type Phys = THREE.MeshPhysicalNodeMaterial;

export interface Materials {
  /** Per tint, three texture variants. These are tint proxies: MeshBuilder files their faces under the shared variant
   *  material (`userData.base`) and writes the tint (`userData.tint`, linear RGB) into the vertex colour. */
  plaster: Record<Tint, Std[]>;
  plasterDamp: Std; masonry: Std; brickTrim: Std; rock: Std; plinth: Std; terracotta: Std;
  majolica: Phys; glass: Phys; glassLit: Phys;
  shutter: Std; iron: Std; timber: Std; asphalt: Std; paving: Std; sand: Std; sandWet: Std;
  fabricWhite: Std; fabricBlue: Std; lantern: Std; archVault: Std; foliage: Std; ground: Std;
}

const bakedAO = attribute('bakedAO', 'float');

function std(name: string, color: string, roughness = 0.9, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ color, roughness, ...extra });
  m.name = name;
  m.aoNode = bakedAO;
  return m;
}
function physical(name: string, params: THREE.MeshPhysicalMaterialParameters) {
  const m = new THREE.MeshPhysicalNodeMaterial(params);
  m.name = name;
  m.aoNode = bakedAO;
  return m;
}

export function createMaterials(): Materials {
  const variants = [0, 1, 2].map(i => std(`plaster-${i}`, '#ffffff', 0.9, { vertexColors: true }));
  const plaster = Object.fromEntries((Object.keys(TINTS) as Tint[]).map(t => [t, variants.map((base, i) => {
    const proxy = std(`plaster-${t}-${i}`, TINTS[t]);
    const c = new THREE.Color(TINTS[t]);
    proxy.userData = { base, tint: [c.r, c.g, c.b] };
    return proxy;
  })])) as Record<Tint, Std[]>;
  return {
    plaster,
    plasterDamp: std('plasterDamp', '#d8d2c4'),
    masonry: std('masonry', '#a49a88'),
    brickTrim: std('brickTrim', '#ffffff', 0.85),
    rock: std('rock', '#b9b0a0', 0.95),
    plinth: std('plinth', '#d9d4c9', 0.95),
    terracotta: std('terracotta', '#ffffff', 0.8),
    majolica: physical('majolica', { color: '#ffffff', roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    glass: physical('glass', { color: '#2c3f44', roughness: 0.08 }),
    glassLit: physical('glassLit', { color: '#2c3f44', roughness: 0.08, emissive: '#ffc98a', emissiveIntensity: 0 }),
    shutter: std('shutter', '#3f6b5a', 0.7),
    iron: std('iron', '#3d3f3c', 0.55, { metalness: 0.4 }),
    timber: std('timber', '#6b4f3a', 0.8),
    asphalt: std('asphalt', '#5c6062', 0.95),
    paving: std('paving', '#c9c3b6', 0.9),
    sand: std('sand', '#6f6c66', 0.95),
    sandWet: std('sandWet', '#55524d', 0.6),
    fabricWhite: std('fabricWhite', '#f1eee6', 0.9),
    fabricBlue: std('fabricBlue', '#2f6fa6', 0.85),
    lantern: std('lantern', '#f3e6cc', 0.5, { emissive: '#ffd2a0', emissiveIntensity: 0 }),
    archVault: std('archVault', '#ece6da', 0.9, { emissive: '#000000', emissiveIntensity: 0 }),
    foliage: std('foliage', '#6f8a55', 0.9),
    ground: std('ground', '#b8ae9c', 1),
  };
}

/** Which texture set each material wears. Glass, iron, lantern and the smooth plinth cuts stay untextured on purpose. */
const WEARS: Partial<Record<keyof Materials, TextureKind>> = {
  plasterDamp: 'plaster1', masonry: 'masonry', brickTrim: 'brick', rock: 'limestone', terracotta: 'coppi', majolica: 'majolica',
  shutter: 'plaster2', timber: 'plaster0', asphalt: 'asphalt', paving: 'limestone', sand: 'pebble', sandWet: 'pebble',
  fabricWhite: 'fabric', fabricBlue: 'fabric', archVault: 'plaster0', foliage: 'pebble', ground: 'limestone',
};
/** Maps that carry their own colour (bricks, tiles, majolica); the others are neutral and scaled back to the base colour. */
const COLOURED = new Set<TextureKind>(['brick', 'coppi', 'majolica']);

function wear(material: Std | Phys, kind: TextureKind, library: TextureLibrary) {
  const set = library[kind];
  material.map = set.map;
  material.roughnessMap = set.roughnessMap;
  material.normalMap = set.normalMap;
  material.normalScale.set(1, 1);
  // A neutral map darkens on average; compensate so the material keeps its specified mean colour.
  if (!COLOURED.has(kind)) material.color.multiplyScalar(1 / set.meanLinear);
  material.needsUpdate = true;
}

export function applyTextures(materials: Materials, library: TextureLibrary) {
  const variants = new Set<Std>();
  for (const list of Object.values(materials.plaster)) for (const proxy of list) variants.add(proxy.userData.base);
  [...variants].forEach((base, i) => wear(base, `plaster${i}` as TextureKind, library));
  for (const [key, kind] of Object.entries(WEARS) as [keyof Materials, TextureKind][]) wear(materials[key] as Std, kind, library);
}

export function disposeMaterials(m: Materials) {
  const seen = new Set<THREE.Material>();
  const visit = (v: unknown) => {
    if (v instanceof THREE.Material) {
      if (!seen.has(v)) { seen.add(v); v.dispose(); if (v.userData.base) visit(v.userData.base); }
    } else if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === 'object') Object.values(v).forEach(visit);
  };
  visit(m);
}
