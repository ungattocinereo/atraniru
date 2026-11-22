import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type Manifest = {
  version: number;
  quality: 'draft' | 'final';
  lightScale: number;
  nightScale: number;
  lightEncoding: 'sqrt';
  bounds: { min: [number, number, number]; max: [number, number, number] };
  focus: [number, number, number];
  heroCamera: { position: [number, number, number]; target: [number, number, number]; fovDeg: number };
  seaLevel: number;
  limits: { azimuthDeg: [number, number]; polarDeg: [number, number] };
  triangles: number;
  files: Record<string, number>;
  transfer: Record<string, number>;
};

export const MODEL_BASE = '/models/atrani-blender/';

let manifestPromise: Promise<Manifest> | undefined;

export function loadManifest(): Promise<Manifest> {
  manifestPromise ??= fetch(`${MODEL_BASE}manifest.json`).then(r => {
    if (!r.ok) throw new Error(`manifest.json: ${r.status}`);
    return r.json() as Promise<Manifest>;
  });
  manifestPromise.catch(() => { manifestPromise = undefined; });
  return manifestPromise;
}

export async function loadTown(): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(`${MODEL_BASE}town.glb`);
  return gltf.scene as unknown as THREE.Group;
}

// Light atlases hold raw data (sqrt-encoded), so they are neither colour-managed nor flipped.
function configureAtlas(texture: THREE.Texture): THREE.Texture {
  texture.colorSpace = THREE.NoColorSpace;
  texture.flipY = false;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  return texture;
}

export async function loadLight(
  theme: 'day' | 'night',
  small: boolean,
): Promise<{ near: THREE.Texture; far: THREE.Texture }> {
  const loader = new THREE.TextureLoader();
  const suffix = small ? '.m' : '';
  const get = (kind: 'near' | 'far') =>
    loader.loadAsync(`${MODEL_BASE}light-${theme}-${kind}${suffix}.webp`).then(configureAtlas);
  const [near, far] = await Promise.all([get('near'), get('far')]);
  return { near, far };
}
