// Loads the baked scene data: curated footprints (bundled) and the terrain heightfield (fetched from /atrani-real/).
import footprintsData from '../../data/atrani/footprints.json';
import { decodeTerrain } from '../../lib/atrani/heightfield.mjs';

export type XZ = [number, number];
export type Tint = 'white' | 'cream' | 'lime' | 'salmon' | 'ochre' | 'grey';
export interface Footprint {
  id: number; name: string | null; ring: XZ[]; centroid: XZ; area: number;
  role: 'collegiata' | 'palazzo' | null; floors: number; baseY: number | null; eaveY: number | null;
  roof: 'flat' | 'terrace' | 'gable' | 'hip'; tint: Tint; bays: number | null; balconies: boolean;
}
export interface Heightfield {
  meta: { width: number; height: number; cell: number; originX: number; originZ: number; minY: number; maxY: number; deck?: number; source: string; license: string };
  sample(x: number, z: number): number;
  normal(x: number, z: number): [number, number, number];
}
export interface AtraniData { footprints: Footprint[]; viaduct: XZ[]; beach: XZ[]; rock: XZ[]; plate: XZ[]; heightfield: Heightfield }

const BASE = '/atrani-real/';

async function get(path: string): Promise<Response> {
  const response = await fetch(BASE + path);
  if (!response.ok) throw new Error(`Atrani data: ${path} — HTTP ${response.status}`);
  return response;
}

export async function loadAtraniData(): Promise<AtraniData> {
  const [meta, buffer] = await Promise.all([
    get('terrain.json').then(r => r.json()).catch(error => { throw new Error(`Atrani data: terrain.json unreadable (${error.message})`); }),
    get('terrain.bin').then(r => r.arrayBuffer()),
  ]);
  const heightfield = decodeTerrain(meta, buffer) as Heightfield;
  const data = footprintsData as unknown as Omit<AtraniData, 'heightfield'>;
  return { ...data, heightfield };
}
