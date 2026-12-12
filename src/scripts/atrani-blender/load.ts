import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type Manifest = {
  version: number;
  quality: 'draft' | 'final';
  lightScale: number;
  nightScale: number;
  // Festival night (v2): scale of light-flood-near (coloured floods, arch glows, apse).
  floodScale?: number;
  lightEncoding: 'sqrt';
  bounds: { min: [number, number, number]; max: [number, number, number] };
  focus: [number, number, number];
  // Authored geometry metadata, retained for offline consumers. The live camera uses START_VIEW.
  heroCamera: { position: [number, number, number]; target: [number, number, number]; fovDeg: number };
  seaLevel: number;
  limits: { azimuthDeg: [number, number]; polarDeg: [number, number] };
  triangles: number;
  // Festival night (v2, scripts/atrani-blender/festival.py), glTF coordinates.
  festival?: {
    tree: { base: [number, number, number]; height: number; radius: number };
    arches: { centre: [number, number]; half: number; ends: [[number, number], [number, number]]; crown: number; colour: string; cycle?: boolean }[];
    apse: { centre: [number, number, number] };
    archCycle: string[];
  };
  files: Record<string, number>;
  atlasVersions?: Record<string, string>;
  transfer: Record<string, number>;
  // Painted atlases of `?wc=a` (scripts/atrani-blender/watercolor_web.mjs); sun = azimuth, elevation in degrees.
  watercolor?: { look: string; sun: [number, number]; files: Record<string, number>; versions: Record<string, string> };
};

export const MODEL_BASE = '/models/atrani-blender/';

export type LightAtlas = { near: THREE.Texture; far: THREE.Texture; flood?: THREE.Texture };

async function fetchModel(name: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(MODEL_BASE + name, { signal });
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response;
}

export async function loadManifest(signal: AbortSignal): Promise<Manifest> {
  return (await fetchModel('manifest.json', signal)).json();
}

export async function loadTown(signal: AbortSignal): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const data = await (await fetchModel('town.glb', signal)).arrayBuffer();
  signal.throwIfAborted();
  const gltf = await loader.parseAsync(data, MODEL_BASE);
  removeStrayColumn(gltf.scene);
  return gltf.scene;
}

// The model has a bare 50 m box behind the houses that reads as a second tower. Atrani has one bell tower,
// so the triangles that lie inside this box (world metres) are left out.
const STRAY_COLUMN = new THREE.Box3(new THREE.Vector3(16.7, -1, -101.1), new THREE.Vector3(21.2, 50.6, -97.7));

function removeStrayColumn(scene: THREE.Group): void {
  scene.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  scene.traverse(o => {
    const mesh = o as THREE.Mesh;
    const index = mesh.isMesh && mesh.name === 'town' ? mesh.geometry.index : null;
    if (!index) return;
    const position = mesh.geometry.attributes.position;
    const inside = (i: number) => STRAY_COLUMN.containsPoint(point.fromBufferAttribute(position, index.getX(i)).applyMatrix4(mesh.matrixWorld));
    const kept = index.array.slice();
    let count = 0;
    for (let i = 0; i < index.count; i += 3) {
      if (inside(i) && inside(i + 1) && inside(i + 2)) continue;
      for (let k = 0; k < 3; k++) kept[count++] = index.getX(i + k);
    }
    mesh.geometry.setIndex(new THREE.BufferAttribute(kept.subarray(0, count), 1));
  });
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

// A one-pixel AVIF; test decoding once, before requesting either full-size atlas.
const AVIF_PROBE = 'data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAAB0AAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAEAAAABAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAAAlbWRhdBIACgc4AAaQENBpMhAZQmMEwAA0AACQQMkcYIpq';
let avifSupport: Promise<boolean> | undefined;

function supportsAvif(): Promise<boolean> {
  if (!avifSupport) {
    const image = new Image();
    image.src = AVIF_PROBE;
    avifSupport = image.decode().then(() => true, () => false);
  }
  return avifSupport;
}

async function loadTexture(name: string, signal: AbortSignal, manifest: Manifest): Promise<THREE.Texture> {
  const version = manifest.atlasVersions?.[name] ?? manifest.watercolor?.versions[name];
  const request = version ? `${name}?v=${encodeURIComponent(version)}` : name;
  const blob = await (await fetchModel(request, signal)).blob();
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    const texture = configureAtlas(new THREE.Texture(image));
    texture.needsUpdate = true;
    return texture;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function disposeAtlas(atlas: LightAtlas): void {
  atlas.near.dispose();
  atlas.far.dispose();
  atlas.flood?.dispose();
}

export async function loadLight(
  theme: 'day' | 'night',
  small: boolean,
  signal: AbortSignal,
  manifest: Manifest,
): Promise<LightAtlas> {
  const requests = new AbortController();
  const combined = AbortSignal.any([signal, requests.signal]);
  const suffix = small ? '.m' : '';
  const compactFar = `light-${theme}-far.m`;
  const farName = manifest.files[`${compactFar}.webp`] ? compactFar : `light-${theme}-far`;
  const names = [`light-${theme}-near${suffix}`, farName];
  const avif = names.some(name => manifest.files[`${name}.avif`]) && await supportsAvif();
  combined.throwIfAborted();
  const textures: THREE.Texture[] = [];
  const get = async (base: string) => {
    let texture: THREE.Texture | undefined;
    if (avif && manifest.files[`${base}.avif`]) {
      try {
        texture = await loadTexture(`${base}.avif`, combined, manifest);
      } catch {
        combined.throwIfAborted();
      }
    }
    texture ??= await loadTexture(`${base}.webp`, combined, manifest);
    if (combined.aborted) {
      texture.dispose();
      combined.throwIfAborted();
    }
    textures.push(texture);
    return texture;
  };
  try {
    const wantFlood = theme === 'night' && !!manifest.files['light-flood-near.webp'];
    const [near, far, flood] = await Promise.all([
      get(names[0]), get(names[1]),
      wantFlood ? get(`light-flood-near${suffix}`) : undefined,
    ]);
    // The terrain samples level zero at mesh vertices. Extra mip levels and anisotropy
    // would consume texture memory without contributing to a rendered pixel.
    far.generateMipmaps = false;
    far.minFilter = THREE.LinearFilter;
    far.anisotropy = 1;
    return { near, far, flood };
  } catch (error) {
    requests.abort();
    for (const texture of textures) texture.dispose();
    throw error;
  }
}

export type WatercolorAtlas = { near: THREE.Texture; far: THREE.Texture; shade: THREE.Texture; paper: THREE.Texture; sun: [number, number] };

export async function loadWatercolor(small: boolean, signal: AbortSignal, manifest: Manifest): Promise<WatercolorAtlas> {
  const set = manifest.watercolor;
  if (!set) throw new Error('manifest.json has no watercolour atlases');
  const avif = await supportsAvif();
  const textures: THREE.Texture[] = [];
  const get = async (base: string) => {
    const texture = await loadTexture(`${base}.${avif && set.files[`${base}.avif`] ? 'avif' : 'webp'}`, signal, manifest);
    textures.push(texture);
    return texture;
  };
  try {
    const suffix = small ? '.m' : '';
    const [near, far, shade, paper] = await Promise.all([
      get(`wc-day-near${suffix}`), get(`wc-day-far${suffix}`), get('wc-shade-near'), get('wc-paper'),
    ]);
    paper.wrapS = paper.wrapT = THREE.MirroredRepeatWrapping;
    return { near, far, shade, paper, sun: set.sun };
  } catch (error) {
    for (const texture of textures) texture.dispose();
    throw error;
  }
}
