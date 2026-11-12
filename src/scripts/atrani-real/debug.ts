// Debug-only tooling (?debug): window.__atrani for scripted shots and checks, an FPS counter and photo overlays.
import * as THREE from 'three/webgpu';
import { attribute, vec3, vec4 } from 'three/tsl';
import { cameraBasis } from '../../lib/atrani/photo-solve.mjs';
import type { AtraniHandle } from './scene';

export interface Pose { position: [number, number, number]; yawDeg: number; pitchDeg: number; rollDeg: number; vfovDeg: number }

export interface DebugApi {
  ready: Promise<void>;
  setNight(on: boolean, immediate?: boolean): void;
  setAzimuth(deg: number): void;
  setReviewShot(id: string): void;
  setHour(hour: number): void;
  stats: AtraniHandle['stats'];
  anchors: AtraniHandle['anchors'];
  photoMatch(file: string | null, pose?: Pose, size?: [number, number]): Promise<void>;
  ptSamples(): number;
  waitSamples(n: number): Promise<void>;
  capture(opts: { variant: 'wide' | 'narrow'; night: boolean; spp: number }): Promise<string>;
  meshes(): { name: string; triangles: number; instances: number; ao: number | null; ny: number | null }[];
  /** Shows the baked AO attribute alone (grey = AO) instead of the shaded scene. */
  aoView(on: boolean): void;
}

declare global { interface Window { __atrani?: DebugApi } }

export function installDebug(ctx: {
  handle: AtraniHandle; renderer: THREE.WebGPURenderer; camera: THREE.PerspectiveCamera; viewport: HTMLElement; scene: THREE.Scene;
  setAzimuth(deg: number): void; setReviewShot(id: string): void; freezeCamera(frozen: boolean): void; redraw(): void; setHour(hour: number): void;
}): DebugApi {
  const { handle, camera, viewport } = ctx;
  const fps = document.createElement('output');
  fps.className = 'atr-debug-fps';
  fps.style.cssText = 'position:absolute;top:6px;left:6px;z-index:5;font:11px/1.2 ui-monospace,monospace;background:rgba(0,0,0,.55);color:#fff;padding:3px 6px;border-radius:3px;pointer-events:none';
  viewport.append(fps);
  const timer = setInterval(() => {
    const s = handle.stats();
    fps.textContent = `${(1000 / s.frameMs).toFixed(0)} fps · ${s.frameMs.toFixed(1)} ms · ${(s.triangles / 1000).toFixed(0)}k tris · ${s.calls} calls`;
  }, 500);
  addEventListener('pagehide', () => clearInterval(timer), { once: true });

  let overlay: HTMLImageElement | null = null;
  let savedAspect: string | null = null;
  const api: DebugApi = {
    ready: new Promise<void>(resolve => {
      const check = () => (viewport.dataset.state === 'ready' ? resolve() : requestAnimationFrame(check));
      check();
    }),
    setNight: (on, immediate) => handle.setNight(on, immediate),
    setAzimuth: ctx.setAzimuth,
    setReviewShot: ctx.setReviewShot,
    setHour: (hour: number) => ctx.setHour(hour),
    stats: handle.stats,
    anchors: handle.anchors,
    async photoMatch(file, pose, size) {
      overlay?.remove(); overlay = null;
      if (!file || !pose) {
        ctx.freezeCamera(false);
        if (savedAspect !== null) { viewport.style.aspectRatio = savedAspect; savedAspect = null; }
        return;
      }
      if (size) { savedAspect ??= viewport.style.aspectRatio; viewport.style.aspectRatio = `${size[0]} / ${size[1]}`; }
      ctx.freezeCamera(true);
      const { forward, right, up } = cameraBasis(pose);
      camera.position.set(...pose.position);
      camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(...right), new THREE.Vector3(...up), new THREE.Vector3(...forward).negate()));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      camera.fov = pose.vfovDeg;
      camera.aspect = viewport.clientWidth / viewport.clientHeight;
      camera.updateProjectionMatrix();
      overlay = new Image();
      overlay.src = file;
      overlay.className = 'atr-debug-photo';
      overlay.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:.5;pointer-events:none;z-index:4;object-fit:fill';
      await overlay.decode().catch(() => undefined);
      viewport.append(overlay);
      ctx.redraw();
    },
    aoView: (on: boolean) => {
      if (on) {
        const m = new THREE.MeshBasicNodeMaterial();
        m.colorNode = vec4(vec3(attribute('bakedAO', 'float')), 1);
        m.toneMapped = false;
        ctx.scene.overrideMaterial = m;
      } else ctx.scene.overrideMaterial = null;
      ctx.redraw();
    },
    ptSamples: () => 0,
    waitSamples: async () => { throw new Error('path tracing is not available yet'); },
    capture: async () => { throw new Error('capture is not available yet'); },
    meshes: () => {
      const out: { name: string; triangles: number; instances: number; ao: number | null; ny: number | null }[] = [];
      ctx.scene.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !mesh.visible) return;
        const g = mesh.geometry, per = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
        const instances = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : 1;
        const aoAttr = g.getAttribute('bakedAO');
        let ao: number | null = null;
        if (aoAttr) { let sum = 0; for (let i = 0; i < aoAttr.count; i++) sum += aoAttr.getX(i); ao = Math.round(sum / aoAttr.count * 1000) / 1000; }
        const nAttr = g.getAttribute('normal');
        let ny: number | null = null;
        if (nAttr) { let sum = 0; for (let i = 0; i < nAttr.count; i++) sum += nAttr.getY(i); ny = Math.round(sum / nAttr.count * 1000) / 1000; }
        out.push({ name: mesh.name, triangles: per * instances, instances, ao, ny });
      });
      return out.sort((a, b) => b.triangles - a.triangles);
    },
  };
  window.__atrani = api;
  return api;
}
