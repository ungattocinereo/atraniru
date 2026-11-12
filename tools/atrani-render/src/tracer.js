// Path tracing of one frame: WebGPUPathTracer accumulates to a fixed sample count, OIDN removes the residual grain,
// and the linear result is read back as floats (colour from the denoiser, coverage from the raw accumulation).
import * as THREE from 'three/webgpu';
import { wgslFn, uv, texture } from 'three/tsl';
import { WebGPUPathTracer, OIDNDenoiser } from 'three-gpu-pathtracer/webgpu';
import { initUNetFromURL } from 'oidn-webgpu';

const loadTexel = wgslFn(/* wgsl */`
  fn loadTexel( tex: texture_2d<f32>, coord: vec2f ) -> vec4f {
    let size = vec2f( textureDimensions( tex, 0 ) );
    let px = vec2i( floor( coord * size ) );
    return textureLoad( tex, clamp( px, vec2i( 0 ), vec2i( size ) - 1 ), 0 );
  }
`);

export function createTracer(renderer, scene, camera, { night, say }) {
  let tracer = null, denoiser = null, quad = null, material = null;
  const frame = () => new Promise(resolve => setTimeout(resolve, 0));

  function ensure() {
    if (tracer) return;
    tracer = new WebGPUPathTracer(renderer);
    tracer.renderToCanvas = false;
    tracer.dynamicLowRes = false;
    tracer.renderDelay = 0; tracer.fadeDuration = 0; tracer.minSamples = 0;
    tracer.adaptiveFrameBudget = false;
    tracer.frameBudget = 3_000_000;
    tracer.maxBounces = night ? 6 : 7;
    tracer.filterGlossyFactor = 0.5;
    tracer.clampIndirect = night ? 6 : 12;
    tracer.clampDirect = night ? 40 : 0;
    tracer.stableNoise = true;
    denoiser = new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: '/oidn/rt_hdr_alb_nrm_small.tza' });
    tracer.setDenoiser(denoiser);
    tracer.setScene(scene, camera);
    material = new THREE.MeshBasicNodeMaterial();
    material.blending = THREE.NoBlending; material.depthTest = false; material.depthWrite = false; material.toneMapped = false;
    quad = new THREE.QuadMesh(material);
  }

  async function read(source, w, h) {
    material.fragmentNode = loadTexel({ tex: texture(source), coord: uv() });
    material.needsUpdate = true;
    const target = new THREE.RenderTarget(w, h, { type: THREE.FloatType, colorSpace: THREE.NoColorSpace, depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
    const tone = renderer.toneMapping, out = renderer.outputColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(target);
    quad.render(renderer);
    renderer.setRenderTarget(null);
    renderer.toneMapping = tone; renderer.outputColorSpace = out;
    const px = await renderer.readRenderTargetPixelsAsync(target, 0, 0, w, h);
    target.dispose();
    return px instanceof Float32Array ? px : new Float32Array(px);
  }

  /** @returns {Promise<{ color: Float32Array, raw: Float32Array, samples: number, seconds: number, denoised: boolean }>} */
  async function trace([w, h], { spp = 64, denoise = true, onProgress = null } = {}) {
    ensure();
    const t0 = performance.now();
    tracer.setDenoiser(denoise ? denoiser : null);
    tracer.maxSamples = spp;
    tracer.updateCamera();
    tracer.reset();
    let done = false, last = 0;
    const onComplete = () => { done = true; };
    const onStage = e => { if (e.stage === 'rendering' && e.samples) last = e.samples.avg ?? last; };
    tracer.addEventListener('complete', onComplete); tracer.addEventListener('progress', onStage);
    let tick = 0;
    while (!done) {
      tracer.renderSample();
      await frame();
      if (++tick % 40 === 0) {
        await renderer.backend.device.queue.onSubmittedWorkDone();
        const c = await tracer.getSampleCountsAsync();
        last = c.avg;
        say(`tracing ${Math.round(c.avg)} / ${spp} spp · ${((performance.now() - t0) / 1000).toFixed(0)} s${tracer.compiling ? ' · compiling' : ''}`);
        onProgress?.(c.avg);
        if ((performance.now() - t0) > 1000 * 60 * 30) throw new Error('trace: no completion after 30 minutes');
      }
    }
    tracer.removeEventListener('complete', onComplete); tracer.removeEventListener('progress', onStage);
    const rawTexture = tracer.target;
    const raw = await read(rawTexture, w, h);
    const denoised = denoise && denoiser.texture && denoiser.complete;
    const color = denoised ? await read(denoiser.texture, w, h) : raw;
    return { color, raw, samples: last, seconds: (performance.now() - t0) / 1000, denoised: !!denoised };
  }

  return {
    trace,
    updateMaterials: () => tracer?.updateMaterials(),
    info: () => ({ compiling: tracer?.compiling ?? false }),
  };
}
