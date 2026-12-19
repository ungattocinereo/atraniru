// Town: the painted frames of the projector cameras are projected back onto the model geometry.
// Every surface point takes its colour from one frame only, chosen from the point itself (never from the current view),
// so the paint is fixed to the world and nothing swims when the town turns.
// Scene units are Blender world metres, Z up.

// ---------------------------------------------------------------- projector cameras

// Build a THREE camera from a manifest projector entry (4x4 row-major Blender matrix, horizontal angle).
export function projectorCamera(THREE, j) {
  const aspect = j.size[0] / j.size[1];
  const near = j.near || 300, far = j.far || 6000;
  const cam = new THREE.PerspectiveCamera(1, aspect, near, far);
  const fh = j.fov_h_deg * Math.PI / 180;
  cam.fov = 2 * Math.atan(Math.tan(fh / 2) / aspect) * 180 / Math.PI;
  cam.matrixAutoUpdate = false;
  const m = j.matrix_world;
  cam.matrix.set(...m[0], ...m[1], ...m[2], ...m[3]);
  cam.matrixWorld.copy(cam.matrix);
  cam.matrixWorldInverse.copy(cam.matrix).invert();
  cam.updateProjectionMatrix();
  return cam;
}

// ---------------------------------------------------------------- geometry loading

// Formats: raw-v1 | glb-draco | quant16-v1.
//  raw-v1:     uint32 nv, uint32 nt, float32 xyz * nv, uint32 index * 3nt (little endian).
//  quant16-v1: uint32 nv, uint32 nt, uint16 xyz * nv (padded to 4 bytes), then index * 3nt as uint16 or uint32
//              (geometry.index_bytes, default 4). Positions are bbox_min + q / 65535 * (bbox_max - bbox_min);
//              the bbox comes from manifest.geometry.bbox = { min:[x,y,z], max:[x,y,z] } (or bbox_min / bbox_max).
//  glb-draco:  one merged mesh, positions only. manifest.geometry.up = 'Z' (default, already Blender coordinates)
//              or 'Y' (glTF convention; converted back to Z-up here).
export async function loadGeometry(THREE, manifest, base) {
  const g = manifest.geometry;
  const url = base + g.file;
  const geom = new THREE.BufferGeometry();
  if (g.format === 'raw-v1' || g.format === 'quant16-v1') {
    const buf = await (await fetch(url)).arrayBuffer();
    const dv = new DataView(buf);
    const nv = dv.getUint32(0, true), nt = dv.getUint32(4, true);
    if (g.format === 'raw-v1') {
      geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, 8, nv * 3), 3));
      geom.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, 8 + nv * 12, nt * 3), 1));
    } else {
      const bb = g.bbox || {};
      const mn = bb.min || g.bbox_min, mx = bb.max || g.bbox_max;
      const q = new Uint16Array(buf, 8, nv * 3);
      const pos = new Float32Array(nv * 3);
      for (let i = 0; i < nv * 3; i++) { const a = i % 3; pos[i] = mn[a] + q[i] / 65535 * (mx[a] - mn[a]); }
      const off = 8 + Math.ceil(nv * 6 / 4) * 4;
      const ib = g.index_bytes || 4;
      geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geom.setIndex(new THREE.BufferAttribute(ib === 2 ? new Uint16Array(buf, off, nt * 3) : new Uint32Array(buf, off, nt * 3), 1));
    }
  } else if (g.format === 'glb-draco') {
    const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
      import('../vendor/loaders/GLTFLoader.js'), import('../vendor/loaders/DRACOLoader.js'),
    ]);
    const draco = new DRACOLoader().setDecoderPath(new URL('../vendor/libs/draco/gltf/', import.meta.url).href);
    const loader = new GLTFLoader().setDRACOLoader(draco);
    const gltf = await loader.loadAsync(url);
    gltf.scene.updateMatrixWorld(true);
    let src = null;
    gltf.scene.traverse(o => { if (o.isMesh && !src) src = o; });
    if (!src) throw new Error('no mesh in glb');
    const sg = src.geometry.clone();
    sg.applyMatrix4(src.matrixWorld);
    const p = sg.getAttribute('position');
    const arr = new Float32Array(p.count * 3);
    const yUp = String(g.up || 'Z').toUpperCase().startsWith('Y');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      // glTF (x, y, z) came from Blender (x, -z, y)
      if (yUp) { arr[i * 3] = x; arr[i * 3 + 1] = -z; arr[i * 3 + 2] = y; } else { arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z; }
    }
    geom.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    if (sg.index) geom.setIndex(sg.index);
    sg.dispose(); draco.dispose();
  } else throw new Error('unknown geometry format ' + g.format);
  geom.computeBoundingSphere();
  return geom;
}

// ---------------------------------------------------------------- the town

export function createTown(THREE, renderer, { manifest, geometry, textures, depthWidth = 2048, debug = 0, pivot }) {
  const proj = manifest.projectors;
  const N = proj.length;
  if (N < 1 || N > 5) throw new Error('1..5 projectors supported');
  const pcams = proj.map(j => projectorCamera(THREE, j));

  // depth of the whole model seen from each projector, drawn once (colour writes off)
  const depthMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
  const depthMesh = new THREE.Mesh(geometry, depthMat);
  depthMesh.frustumCulled = false;
  const dscene = new THREE.Scene(); dscene.add(depthMesh);
  const prevTarget = renderer.getRenderTarget();
  const targets = pcams.map(pc => {
    // depth width follows the paint frame (capped by the tier); 16-bit depth is enough for the 1.2 m tolerance
    const i = pcams.indexOf(pc), w = Math.min(depthWidth, proj[i].size[0]), h = Math.round(w / pc.aspect);
    const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, format: THREE.RedFormat, type: THREE.UnsignedByteType, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedShortType) });
    rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter;
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(dscene, pc);
    return rt;
  });
  renderer.setRenderTarget(prevTarget);
  depthMat.dispose();

  textures.forEach(t => {
    t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  });

  // how far from the pivot the visible part of the model reaches (for the wash timing)
  const pv0 = new THREE.Matrix4().multiplyMatrices(pcams[0].projectionMatrix, pcams[0].matrixWorldInverse);
  let maxD = 1;
  {
    const pa = geometry.getAttribute('position'), e = pv0.elements, v = new THREE.Vector3();
    for (let i = 0; i < pa.count; i += 3) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      const cw = e[3] * x + e[7] * y + e[11] * z + e[15];
      if (cw <= 0) continue;
      const nx = (e[0] * x + e[4] * y + e[8] * z + e[12]) / cw, ny = (e[1] * x + e[5] * y + e[9] * z + e[13]) / cw;
      if (Math.abs(nx) > 1.15 || Math.abs(ny) > 1.15) continue;
      const d = v.set(x, y, z).distanceTo(pivot);
      if (d > maxD) maxD = d;
    }
  }
  const soft = 12, amp = maxD * 0.1;   // front band about 12 m (30-50 px), fingers up to 10 % of the reach

  const uniforms = {
    uPV: { value: pcams.map(pc => new THREE.Matrix4().multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse)) },
    uPos: { value: pcams.map(pc => new THREE.Vector3().setFromMatrixPosition(pc.matrixWorld)) },
    uNF: { value: pcams.map(pc => new THREE.Vector2(pc.near, pc.far)) },
    uTexel: { value: targets.map(t => new THREE.Vector2(1 / t.width, 1 / t.height)) },
    uTex: { value: textures }, uDepth: { value: targets.map(t => t.depthTexture) },
    uWash: { value: 1 }, uContrast: { value: 1 }, uDebug: { value: debug },
    uEdge: { value: 1.25 }, uSharp: { value: 8 }, uCBonus: { value: .4 }, uBonus: { value: proj.map(p => p.tag === 'C' ? 1 : 0) },
    uDeep: { value: 1 }, uPivot: { value: pivot.clone() },
    uBias: { value: 0 }, uSpan: { value: maxD + amp + soft }, uSoft: { value: soft }, uAmp: { value: amp }, uNoise: { value: 1 / (maxD * 0.07) },
  };

  const blocks = [];
  for (let i = 0; i < N; i++) {
    const D = (o) => `lin(texture2D(uDepth[${i}], uv + ${o}).r, uNF[${i}])`;
    blocks.push(`{
      vec4 c = uPV[${i}] * vec4(vW, 1.);
      vec3 p = c.xyz / c.w; vec2 uv = p.xy * .5 + .5;
      float inside = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.) * step(0., c.w);
      float facing = dot(n, normalize(uPos[${i}] - vW));
      float zf = lin(p.z * .5 + .5, uNF[${i}]);
      // soft visibility: 5 depth taps 1.25 texels apart, each a smooth step on the depth difference; averaged and
      // cubed, so a point next to a depth edge loses its weight over 2-3 texels (no hard staircase, no spill)
      vec2 t = uTexel[${i}] * uEdge;
      float tol = 1.2 + 6. * (1. - clamp(facing, 0., 1.));
      float v = 0.;
      v += 1. - smoothstep(tol, 2. * tol, zf - ${D('vec2(0.)')});
      v += 1. - smoothstep(tol, 2. * tol, zf - ${D('vec2(t.x, 0.)')});
      v += 1. - smoothstep(tol, 2. * tol, zf - ${D('vec2(-t.x, 0.)')});
      v += 1. - smoothstep(tol, 2. * tol, zf - ${D('vec2(0., t.y)')});
      v += 1. - smoothstep(tol, 2. * tol, zf - ${D('vec2(0., -t.y)')});
      v = v * .2; v = v * v * v;
      float edge = mix(.3, 1., smoothstep(0., .04, min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y))));
      // the centre frame gets a bonus only where it sees the surface reasonably face-on
      float bonus = uBonus[${i}] * uCBonus * smoothstep(.2, .5, facing);
      S[${i}] = inside * v * (max(facing, .02) + bonus) * edge;
      F[${i}] = inside * (.1 + max(facing, 0.) + bonus) * edge;
      T[${i}] = texture2D(uTex[${i}], uv, uBias).rgb;
    }`);
  }
  const combine = [];
  for (let i = 0; i < N; i++) combine.push(`{ float sc = useFb ? F[${i}] / mf : S[${i}] / m; float w = pow(sc, uSharp); acc += T[${i}] * w; wt += w; if (sc > bw) { bw = sc; bi = ${i}.; } }`);
  const maxes = Array.from({ length: N }, (_, i) => `m = max(m, S[${i}]); mf = max(mf, F[${i}]);`).join(' ');

  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, blending: THREE.NoBlending, transparent: false, uniforms,
    vertexShader: `varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      precision highp float;
      varying vec3 vW;
      uniform mat4 uPV[${N}]; uniform vec3 uPos[${N}]; uniform vec2 uNF[${N}]; uniform vec2 uTexel[${N}];
      uniform sampler2D uTex[${N}]; uniform highp sampler2D uDepth[${N}];
      uniform float uWash, uContrast, uDebug, uEdge, uSpan, uSoft, uAmp, uNoise, uSharp, uCBonus, uDeep, uBias; uniform float uBonus[${N}]; uniform vec3 uPivot;
      const vec3 PAPER = vec3(.984, .973, .945);
      float lin(float d, vec2 nf){ float z = d * 2. - 1.; return 2. * nf.x * nf.y / (nf.y + nf.x - z * (nf.y - nf.x)); }
      float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float vnoise(vec3 p){
        vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main(){
        vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
        if (dot(n, cameraPosition - vW) < 0.) n = -n;
        float S[${N}]; float F[${N}]; vec3 T[${N}];
        ${blocks.join('\n')}
        // blend the frames by weight (visibility x facing, sharpened); depends only on the world point
        float m = 1e-6, mf = 1e-6; ${maxes}
        bool useFb = m < .01;
        vec3 acc = vec3(0.); float wt = 0., bw = -1., bi = 0.;
        ${combine.join('\n        ')}
        vec3 col = wt > 0. ? acc / wt : PAPER;
        if (mf <= 1e-5) col = PAPER;
        if (uDebug > .5) {
          vec3 tint = bi < .5 ? vec3(.55,.9,.55) : bi < 1.5 ? vec3(.95,.55,.55) : bi < 2.5 ? vec3(.55,.6,.95) : bi < 3.5 ? vec3(.95,.9,.5) : vec3(.9,.55,.9);
          col = mix(col, tint, useFb ? .85 : .5);
        }
        // gentle S-curve around mid grey, for tuning only (1 = untouched)
        col = clamp(mix(col, col * col * (3. - 2. * col), clamp(uContrast - 1., -1., 1.)), 0., 1.);
        float a = 1.;
        // intro: pale (55 % strength) while the wash spreads, colour deepens to full afterwards
        col = mix(PAPER, col, mix(.55, 1., uDeep));
        if (uWash < .9999) {
          // wet front from the church: narrow band, darker pigment rim, fingered by noise fixed in world space
          float d = distance(vW, uPivot);
          vec3 q = vW * uNoise;
          float nz = vnoise(q) * .62 + vnoise(q * 2.7 + 5.1) * .38;
          float r = clamp((uWash * uSpan - (d + nz * uAmp)) / uSoft, 0., 1.);
          float rim = smoothstep(0., .45, r) * (1. - smoothstep(.45, 1., r));
          col *= 1. - .1 * rim;
          a = smoothstep(0., .2, r);
        }
        gl_FragColor = vec4(col * a, a);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  return {
    mesh, material, uniforms, projectors: pcams, extent: maxD,
    setWash(v) { uniforms.uWash.value = v; },
    setDeep(v) { uniforms.uDeep.value = v; uniforms.uBias.value = (1 - v) * 3; },
    setContrast(v) { uniforms.uContrast.value = v; },
    setDebug(v) { uniforms.uDebug.value = v ? 1 : 0; },
    triangles: geometry.index ? geometry.index.count / 3 : geometry.getAttribute('position').count / 3,
    dispose() { targets.forEach(t => { t.depthTexture.dispose(); t.dispose(); }); textures.forEach(t => t.dispose()); geometry.dispose(); material.dispose(); },
  };
}
