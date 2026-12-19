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
    const w = depthWidth, h = Math.round(depthWidth / pc.aspect);
    const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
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
  const soft = maxD * 0.2, amp = maxD * 0.2;

  const uniforms = {
    uPV: { value: pcams.map(pc => new THREE.Matrix4().multiplyMatrices(pc.projectionMatrix, pc.matrixWorldInverse)) },
    uPos: { value: pcams.map(pc => new THREE.Vector3().setFromMatrixPosition(pc.matrixWorld)) },
    uNF: { value: pcams.map(pc => new THREE.Vector2(pc.near, pc.far)) },
    uTexel: { value: targets.map(t => new THREE.Vector2(1 / t.width, 1 / t.height)) },
    uTex: { value: textures }, uDepth: { value: targets.map(t => t.depthTexture) },
    uWash: { value: 1 }, uContrast: { value: 1 }, uDebug: { value: debug },
    uEdge: { value: 1 }, uPivot: { value: pivot.clone() },
    uSpan: { value: maxD + amp + soft }, uSoft: { value: soft }, uAmp: { value: amp }, uNoise: { value: 1 / (maxD * 0.12) },
  };

  const blocks = [];
  for (let i = 0; i < N; i++) {
    blocks.push(`{
      vec4 c = uPV[${i}] * vec4(vW, 1.);
      vec3 p = c.xyz / c.w; vec2 uv = p.xy * .5 + .5;
      float inside = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.) * step(0., c.w);
      float facing = dot(n, normalize(uPos[${i}] - vW));
      float zf = lin(p.z * .5 + .5, uNF[${i}]);
      // the nearest depth among this texel and its 4 neighbours: next to a depth edge the point counts as hidden,
      // so the paint of a front object does not spill onto the surface behind it
      vec2 t = uTexel[${i}] * uEdge;
      float zs = min(min(lin(texture2D(uDepth[${i}], uv).r, uNF[${i}]), lin(texture2D(uDepth[${i}], uv + vec2(t.x, 0.)).r, uNF[${i}])),
                     min(min(lin(texture2D(uDepth[${i}], uv - vec2(t.x, 0.)).r, uNF[${i}]), lin(texture2D(uDepth[${i}], uv + vec2(0., t.y)).r, uNF[${i}])),
                         lin(texture2D(uDepth[${i}], uv - vec2(0., t.y)).r, uNF[${i}])));
      float vis = step(zf, zs + 1.2 + 6. * (1. - clamp(facing, 0., 1.)));
      float edge = mix(.3, 1., smoothstep(0., .04, min(min(uv.x, 1. - uv.x), min(uv.y, 1. - uv.y))));
      float bonus = ${i === 0 ? '.22' : '0.'};
      float s = inside * vis * (max(facing, .02) + bonus) * edge;
      vec3 tc = texture2D(uTex[${i}], uv).rgb;
      if (s > best) { best = s; col = tc; bi = ${i}.; }
      // soft fallback: when no frame sees the point, the frame that faces it best (inside the picture)
      float f2 = inside * (.1 + max(facing, 0.) + bonus) * edge;
      if (f2 > fbs) { fbs = f2; fb = tc; fbi = ${i}.; }
    }`);
  }

  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, blending: THREE.NoBlending, transparent: false, uniforms,
    vertexShader: `varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      precision highp float;
      varying vec3 vW;
      uniform mat4 uPV[${N}]; uniform vec3 uPos[${N}]; uniform vec2 uNF[${N}]; uniform vec2 uTexel[${N}];
      uniform sampler2D uTex[${N}]; uniform highp sampler2D uDepth[${N}];
      uniform float uWash, uContrast, uDebug, uEdge, uSpan, uSoft, uAmp, uNoise; uniform vec3 uPivot;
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
        vec3 col = PAPER; float best = -1., bi = -1.;
        vec3 fb = PAPER; float fbs = -1., fbi = -1.;
        ${blocks.join('\n')}
        if (best <= 0.) { col = fb; bi = fbi + 10.; }
        if (uDebug > .5) {
          float k = mod(bi, 10.);
          vec3 tint = k < .5 ? vec3(.55,.9,.55) : k < 1.5 ? vec3(.95,.55,.55) : k < 2.5 ? vec3(.55,.6,.95) : k < 3.5 ? vec3(.95,.9,.5) : vec3(.9,.55,.9);
          col = mix(col, tint, bi >= 10. ? .85 : .5);
        }
        // gentle S-curve around mid grey, for tuning only (1 = untouched)
        col = clamp(mix(col, col * col * (3. - 2. * col), clamp(uContrast - 1., -1., 1.)), 0., 1.);
        float a = 1.;
        if (uWash < .9999) {
          // watery reveal spreading from the church; the edge is shaped by noise fixed in world space
          float d = distance(vW, uPivot);
          vec3 q = vW * uNoise;
          float nz = vnoise(q) * .62 + vnoise(q * 2.7 + 5.1) * .38;
          float r = clamp((uWash * uSpan - (d + nz * uAmp)) / uSoft, 0., 1.);
          // slightly paler just before full colour (wet paint), then it settles
          float wet = smoothstep(.45, .8, r) * (1. - smoothstep(.88, 1., r));
          col = mix(PAPER, mix(col, PAPER, .16 * wet), smoothstep(.04, .85, r));
          a = smoothstep(0., .3, r);
        }
        gl_FragColor = vec4(col * a, a);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  return {
    mesh, material, uniforms, projectors: pcams, extent: maxD,
    setWash(v) { uniforms.uWash.value = v; },
    setContrast(v) { uniforms.uContrast.value = v; },
    setDebug(v) { uniforms.uDebug.value = v ? 1 : 0; },
    triangles: geometry.index ? geometry.index.count / 3 : geometry.getAttribute('position').count / 3,
    dispose() { targets.forEach(t => { t.depthTexture.dispose(); t.dispose(); }); textures.forEach(t => t.dispose()); geometry.dispose(); material.dispose(); },
  };
}
