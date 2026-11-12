// Post chain over a transparent canvas: scene pass (colour + alpha, normals, depth, MSAA ×4) → GTAO → optional path-traced
// colour → bloom whose glow also raises alpha (so it shows on the page) → ACES on unpremultiplied colour → premultiplied out.
import * as THREE from 'three/webgpu';
import {
  float, luminance, max, min, mix, mrt, normalView, output, pass, renderOutput,
  texture, uniform, vec4,
} from 'three/tsl';
import { ao } from 'three/examples/jsm/tsl/display/GTAONode.js';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';

const DAY = { exposure: 1.0, bloom: 0.25 };
const NIGHT = { exposure: 1.5, bloom: 0.7 };

export interface Post {
  /** Without a source: the raster. With one: colour = mix(raster, source, mix); alpha always comes from the raster. */
  render(source?: { texture: THREE.Texture; mix: number }): void;
  setNight(mix: number): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

export function createPost(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera): Post {
  const scenePass = pass(scene, camera, { samples: 4 });
  // View-space normals stored raw (the pass targets are half float); GTAO samples and normalises them itself.
  scenePass.setMRT(mrt({ output, normal: normalView }));
  const colour = scenePass.getTextureNode('output');
  const normal = scenePass.getTextureNode('normal');
  const depth = scenePass.getTextureNode('depth');

  const aoPass = ao(depth, normal, camera);
  aoPass.resolutionScale = 0.5;
  aoPass.radius.value = 2;
  const occlusion = aoPass.getTextureNode().r;

  // Raster colour is premultiplied (cleared to transparent black); GTAO darkens only what is there.
  const alpha = colour.a;
  const raster = colour.rgb.mul(occlusion);

  // The path tracer renders colour only; premultiply it by the raster alpha so the silhouette stays the raster's.
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  blank.needsUpdate = true;
  const sourceNode = texture(blank);
  const uSourceMix = uniform(0);
  const combined = mix(raster, sourceNode.rgb.mul(alpha), uSourceMix);

  const bloomPass = bloom(vec4(combined, alpha), DAY.bloom, 0.6, 1.0);
  const glow = bloomPass.rgb;
  const outAlpha = min(max(alpha, luminance(glow)), float(1));
  const premultiplied = combined.add(glow);
  // Tone-map and encode the unpremultiplied colour, then premultiply for the canvas (alphaMode premultiplied).
  const encoded = renderOutput(vec4(premultiplied.div(max(outAlpha, float(1e-4))), 1));
  const pipeline = new THREE.RenderPipeline(renderer, vec4(encoded.rgb.mul(outAlpha), outAlpha));
  pipeline.outputColorTransform = false;

  renderer.toneMappingExposure = DAY.exposure;

  return {
    render(source) {
      if (source) {
        if (sourceNode.value !== source.texture) sourceNode.value = source.texture;
        uSourceMix.value = source.mix;
      } else uSourceMix.value = 0;
      pipeline.render();
    },
    setNight(mix) {
      const k = Math.min(1, Math.max(0, mix));
      renderer.toneMappingExposure = DAY.exposure + (NIGHT.exposure - DAY.exposure) * k;
      bloomPass.strength.value = DAY.bloom + (NIGHT.bloom - DAY.bloom) * k;
    },
    setSize() { pipeline.needsUpdate = true; },
    dispose() {
      aoPass.dispose(); bloomPass.dispose(); scenePass.dispose(); pipeline.dispose(); blank.dispose();
    },
  };
}
