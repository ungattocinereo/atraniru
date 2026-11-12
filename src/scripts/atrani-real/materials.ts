// Material library of the figure. Day look is plain MeshStandard/MeshPhysical properties (+ maps) so the raster and the
// path tracer agree; raster-only tweaks are added elsewhere as TSL nodes.
import * as THREE from 'three/webgpu';
import type { Tint } from './data';

export const TINTS: Record<Tint, string> = { white: '#efe9dc', cream: '#e6d9b8', lime: '#dfe3c0', salmon: '#dba090', ochre: '#d9b877', grey: '#c9c7bd' };

export interface Materials {
  plaster: Record<Tint, THREE.MeshStandardMaterial[]>;
  plasterDamp: THREE.MeshStandardMaterial; masonry: THREE.MeshStandardMaterial; brickTrim: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial; plinth: THREE.MeshStandardMaterial; terracotta: THREE.MeshStandardMaterial;
  majolica: THREE.MeshPhysicalMaterial; glass: THREE.MeshPhysicalMaterial; glassLit: THREE.MeshPhysicalMaterial;
  shutter: THREE.MeshStandardMaterial; iron: THREE.MeshStandardMaterial; timber: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial; paving: THREE.MeshStandardMaterial; sand: THREE.MeshStandardMaterial; sandWet: THREE.MeshStandardMaterial;
  fabricWhite: THREE.MeshStandardMaterial; fabricBlue: THREE.MeshStandardMaterial; lantern: THREE.MeshStandardMaterial;
  archVault: THREE.MeshStandardMaterial; foliage: THREE.MeshStandardMaterial; ground: THREE.MeshStandardMaterial;
}

const std = (name: string, color: string, roughness = 0.9, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
  const m = new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  m.name = name;
  return m;
};

export function createMaterials(): Materials {
  const plaster = Object.fromEntries((Object.keys(TINTS) as Tint[]).map(t => [t, [0, 1, 2].map(i => std(`plaster-${t}-${i}`, TINTS[t]))])) as Record<Tint, THREE.MeshStandardMaterial[]>;
  const physical = (name: string, params: THREE.MeshPhysicalMaterialParameters) => { const m = new THREE.MeshPhysicalMaterial(params); m.name = name; return m; };
  return {
    plaster,
    plasterDamp: std('plasterDamp', '#d8d2c4'),
    masonry: std('masonry', '#a49a88'),
    brickTrim: std('brickTrim', '#c98f6c', 0.85),
    rock: std('rock', '#b9b0a0', 0.95),
    plinth: std('plinth', '#d9d4c9', 0.95),
    terracotta: std('terracotta', '#b8674a', 0.8),
    majolica: physical('majolica', { color: '#9fbf86', roughness: 0.35, clearcoat: 0.6 }),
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

export function disposeMaterials(m: Materials) {
  const seen = new Set<THREE.Material>();
  const visit = (v: unknown) => {
    if (v instanceof THREE.Material) { if (!seen.has(v)) { seen.add(v); v.dispose(); } }
    else if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === 'object') Object.values(v).forEach(visit);
  };
  visit(m);
}
