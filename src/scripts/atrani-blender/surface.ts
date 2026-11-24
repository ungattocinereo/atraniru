import * as THREE from 'three';
import { buildTriGrid, hitsDown, type TriGrid } from './lifesim';

// Vertical queries against whatever model is loaded: "what is the top surface under (x, z)".
// One triangle grid per mesh of the town group, built once at start (world space, region of interest only).
export type Surface = {
  // Heights (highest first) under a point, from the named meshes (default: all but glass/lamps/gull).
  hits(x: number, z: number, names?: string[]): number[];
  top(x: number, z: number, names?: string[]): number | undefined;
  names: string[];
};

const DEFAULT = ['shore', 'terrain', 'town', 'props', 'landmarks'];
const REGION: [number, number, number, number] = [-170, -150, 190, 230];

export function createSurface(town: THREE.Object3D): Surface {
  town.updateMatrixWorld(true);
  const grids = new Map<string, TriGrid>();
  const v = new THREE.Vector3();
  for (const name of DEFAULT) {
    const mesh = town.getObjectByName(name) as THREE.Mesh | undefined;
    if (!mesh?.isMesh) continue;
    const p = mesh.geometry.getAttribute('position');
    const world = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      world[i * 3] = v.x; world[i * 3 + 1] = v.y; world[i * 3 + 2] = v.z;
    }
    const index = mesh.geometry.getIndex();
    grids.set(name, buildTriGrid(world, index ? index.array : null, REGION, 6));
  }
  const hits = (x: number, z: number, names: string[] = DEFAULT) => {
    const out: number[] = [];
    for (const n of names) { const g = grids.get(n); if (g) out.push(...hitsDown(g, x, z)); }
    return out.sort((a, b) => b - a);
  };
  return { hits, top: (x, z, names) => hits(x, z, names)[0], names: [...grids.keys()] };
}
