// Bakes ambient occlusion off the main thread: per-vertex samples for static meshes, one probe per detail instance.
import { createAOBaker } from '../../lib/atrani/ao.mjs';

export interface AOJob { occluders: Float32Array; points: Float32Array; normals: Float32Array; probes: Float32Array }

self.onmessage = (event: MessageEvent<AOJob>) => {
  const { occluders, points, normals, probes } = event.data;
  const baker = createAOBaker(occluders);
  const vertexAO = baker.vertices(points, normals);
  const probeAO = baker.probes(probes);
  baker.dispose();
  (self as unknown as Worker).postMessage({ vertexAO, probeAO }, [vertexAO.buffer, probeAO.buffer]);
};
