// Procedural PBR texture library: 11 deterministic, tileable 1024² sets generated in workers (main thread as a fallback).
import * as THREE from 'three/webgpu';
import { TEXTURE_KINDS, generateTexture } from '../../lib/atrani/texgen.mjs';

export type TextureKind = 'plaster0' | 'plaster1' | 'plaster2' | 'masonry' | 'brick' | 'limestone' | 'coppi' | 'majolica' | 'asphalt' | 'pebble' | 'fabric';
export interface TextureSet { map: THREE.DataTexture; roughnessMap: THREE.DataTexture; normalMap: THREE.DataTexture; meanLinear: number }
export type TextureLibrary = Record<TextureKind, TextureSet>;

interface RawSet { kind: TextureKind; size: number; map: Uint8Array; roughness: Uint8Array; normal: Uint8Array; meanLinear: number }

const ANISOTROPY = 8;

function dataTexture(data: Uint8Array, size: number, name: string, srgb: boolean) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.name = name;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = ANISOTROPY;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

function wrap(raw: RawSet): TextureSet {
  return {
    map: dataTexture(raw.map, raw.size, `${raw.kind}-map`, true),
    roughnessMap: dataTexture(raw.roughness, raw.size, `${raw.kind}-roughness`, false),
    normalMap: dataTexture(raw.normal, raw.size, `${raw.kind}-normal`, false),
    meanLinear: raw.meanLinear,
  };
}

function inWorkers(kinds: TextureKind[], size: number): Promise<RawSet[]> {
  const count = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  const shares: TextureKind[][] = Array.from({ length: count }, () => []);
  kinds.forEach((k, i) => shares[i % count].push(k));
  return Promise.all(shares.map(share => new Promise<RawSet[]>((resolve, reject) => {
    const worker = new Worker(new URL('./textures.worker.ts', import.meta.url), { type: 'module' });
    const out: RawSet[] = [];
    worker.onmessage = (e: MessageEvent<RawSet>) => {
      out.push(e.data);
      if (out.length === share.length) { worker.terminate(); resolve(out); }
    };
    worker.onerror = e => { worker.terminate(); reject(new Error(`texture worker: ${e.message}`)); };
    worker.postMessage({ kinds: share, size });
  }))).then(parts => parts.flat());
}

export async function loadTextures(size = 1024): Promise<TextureLibrary> {
  const kinds = TEXTURE_KINDS as TextureKind[];
  let raws: RawSet[];
  try {
    raws = typeof Worker === 'undefined' ? [] : await inWorkers(kinds, size);
  } catch (error) {
    console.warn('atrani: texture workers failed, generating on the main thread', error);
    raws = [];
  }
  if (raws.length !== kinds.length) raws = kinds.map(kind => generateTexture(kind, size) as RawSet);
  return Object.fromEntries(raws.map(raw => [raw.kind, wrap(raw)])) as TextureLibrary;
}

export function disposeTextures(library: TextureLibrary) {
  for (const set of Object.values(library)) { set.map.dispose(); set.roughnessMap.dispose(); set.normalMap.dispose(); }
}
