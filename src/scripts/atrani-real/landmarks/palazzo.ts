// The salmon palazzo above the piazza: seven bays on the sea facade, two main floors, continuous lower balcony.
import type { Footprint, Heightfield } from '../data';
import type { Materials } from '../materials';
import { createBuildings } from '../buildings';

export function createPalazzo(footprint: Footprint, heightfield: Heightfield, materials: Materials) {
  const result = createBuildings([footprint], heightfield, materials, { palazzo: true });
  result.group.name = 'palazzo';
  const id = footprint.id;
  const anchors: Record<string, [number, number, number]> = {
    'palazzo.eave.w': result.anchors[`b${id}.eave.w`],
    'palazzo.eave.e': result.anchors[`b${id}.eave.e`],
    'palazzo.base.w': result.anchors[`b${id}.base.w`],
    'palazzo.base.e': result.anchors[`b${id}.base.e`],
  };
  return { group: result.group, anchors, bounds: result.bounds };
}
