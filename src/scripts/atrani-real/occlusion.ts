// Baked AO for the raster pass. Static meshes get a per-vertex `bakedAO` attribute (16 rays per vertex against a BVH of
// every static triangle); each instance of a detail (frame, shutter, lounger…) gets one probe value: the AO of the
// surface it sits on. Runs in a worker; the main thread only gathers and scatters arrays.
import * as THREE from 'three/webgpu';
import { createAOBaker } from '../../lib/atrani/ao.mjs';
import type { AOJob } from './ao.worker';

interface Gathered { job: AOJob; statics: THREE.Mesh[]; instanced: THREE.InstancedMesh[] }

function gather(root: THREE.Object3D): Gathered {
  root.updateMatrixWorld(true);
  const statics: THREE.Mesh[] = [], instanced: THREE.InstancedMesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (o.userData.keep) return;
    if ((o as THREE.InstancedMesh).isInstancedMesh) instanced.push(o as THREE.InstancedMesh);
    else if ((o as THREE.Mesh).isMesh) statics.push(o as THREE.Mesh);
    o.children.forEach(walk);
  };
  walk(root);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let triangles = 0, vertices = 0;
  for (const m of statics) {
    const g = m.geometry;
    triangles += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    vertices += g.getAttribute('position').count;
  }
  const occluders = new Float32Array(triangles * 9), points = new Float32Array(vertices * 3), normals = new Float32Array(vertices * 3);
  let o = 0, p = 0;
  for (const m of statics) {
    const g = m.geometry, pos = g.getAttribute('position'), nor = g.getAttribute('normal');
    nm.getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < pos.count; i++, p += 3) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      points[p] = v.x; points[p + 1] = v.y; points[p + 2] = v.z;
      if (nor) v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); else v.set(0, 1, 0);
      normals[p] = v.x; normals[p + 1] = v.y; normals[p + 2] = v.z;
    }
    const count = g.index ? g.index.count : pos.count;
    for (let k = 0; k < count; k++, o += 3) {
      v.fromBufferAttribute(pos, g.index ? g.index.getX(k) : k).applyMatrix4(m.matrixWorld);
      occluders[o] = v.x; occluders[o + 1] = v.y; occluders[o + 2] = v.z;
    }
  }
  const probeCount = instanced.reduce((s, m) => s + m.count, 0);
  const probes = new Float32Array(probeCount * 3);
  const im = new THREE.Matrix4(), world = new THREE.Matrix4();
  let q = 0;
  for (const m of instanced) {
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    const centre = m.geometry.boundingSphere!.center;
    for (let i = 0; i < m.count; i++, q += 3) {
      m.getMatrixAt(i, im);
      v.copy(centre).applyMatrix4(world.multiplyMatrices(m.matrixWorld, im));
      probes[q] = v.x; probes[q + 1] = v.y; probes[q + 2] = v.z;
    }
  }
  return { job: { occluders, points, normals, probes }, statics, instanced };
}

function runOne(job: AOJob): Promise<{ vertexAO: Float32Array; probeAO: Float32Array }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./ao.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = e => { worker.terminate(); resolve(e.data); };
    worker.onerror = e => { worker.terminate(); reject(new Error(`ao worker: ${e.message}`)); };
    worker.postMessage(job, [job.points.buffer, job.normals.buffer, job.probes.buffer]);
  });
}

/** Splits the samples over a few workers; each builds its own BVH over the same occluders. */
async function run(job: AOJob): Promise<{ vertexAO: Float32Array; probeAO: Float32Array }> {
  if (typeof Worker === 'undefined') return local(job);
  const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  const slice = (a: Float32Array, i: number) => {
    const items = a.length / 3, per = Math.ceil(items / n);
    return a.slice(Math.min(items, i * per) * 3, Math.min(items, (i + 1) * per) * 3);
  };
  const parts = await Promise.all(Array.from({ length: n }, (_, i) => runOne({
    occluders: job.occluders, points: slice(job.points, i), normals: slice(job.normals, i), probes: slice(job.probes, i),
  })));
  const join = (key: 'vertexAO' | 'probeAO') => {
    const out = new Float32Array(parts.reduce((s, p) => s + p[key].length, 0));
    let o = 0;
    for (const p of parts) { out.set(p[key], o); o += p[key].length; }
    return out;
  };
  return { vertexAO: join('vertexAO'), probeAO: join('probeAO') };
}

function local(job: AOJob) {
  const baker = createAOBaker(job.occluders);
  const out = { vertexAO: baker.vertices(job.points, job.normals), probeAO: baker.probes(job.probes) };
  baker.dispose();
  return out;
}

/** Writes `bakedAO` onto every static geometry and `userData.instanceAO` onto every InstancedMesh under `root`. */
export async function bakeOcclusion(root: THREE.Object3D) {
  const { job, statics, instanced } = gather(root);
  let result: { vertexAO: Float32Array; probeAO: Float32Array };
  try { result = await run(job); } catch (error) {
    console.warn('atrani: AO worker failed, baking on the main thread', error);
    result = local(gather(root).job);
  }
  let p = 0;
  for (const m of statics) {
    const count = m.geometry.getAttribute('position').count;
    m.geometry.setAttribute('bakedAO', new THREE.BufferAttribute(result.vertexAO.slice(p, p + count), 1));
    p += count;
  }
  let q = 0;
  for (const m of instanced) { m.userData.instanceAO = result.probeAO.slice(q, q + m.count); q += m.count; }
}

/** Kept (animated) meshes get a neutral AO so materials reading `bakedAO` still compile for them. */
export function neutralOcclusion(root: THREE.Object3D) {
  root.traverse(o => {
    const g = (o as THREE.Mesh).geometry;
    if ((o as THREE.Mesh).isMesh && g && !g.getAttribute('bakedAO')) g.setAttribute('bakedAO', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(1), 1));
  });
}
