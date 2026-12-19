// Ink: the navy hand line, drawn as flat ribbons that face the centre camera.
// Width is in world metres (with a minimum in screen pixels so thin lines stay visible and antialiased),
// every ribbon is pulled a little towards the centre eye so it sits in front of its own surface, depth tested, no depth write.

// ---------------------------------------------------------------- loading

// -> { colors: [[r,g,b] linear], strokes: [{ mat, n, p: Float32Array(3n), r: Float32Array(n), o: Float32Array(n) }] }
export async function loadInk(manifest, base) {
  const f = manifest.ink, url = base + f.file;
  if (f.format === 'json-v1') {
    const j = await (await fetch(url)).json();
    const strokes = [];
    for (const s of j.strokes) {
      if (s.layer && s.layer !== 'ink') continue;
      const n = s.p.length; if (n < 2) continue;
      const p = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { p[k * 3] = s.p[k][0]; p[k * 3 + 1] = s.p[k][1]; p[k * 3 + 2] = s.p[k][2]; }
      strokes.push({ mat: s.mat | 0, n, p, r: Float32Array.from(s.r), o: Float32Array.from(s.o) });
    }
    return { colors: j.colors_linear, strokes };
  }
  if (f.format === 'ink-bin-v1') {
    // uint32 nStrokes, uint32 nPoints, uint32 count * nStrokes, uint8 material * nStrokes (padded to 4),
    // float32 xyz * nPoints, float32 radius * nPoints, uint8 opacity * nPoints
    const buf = await (await fetch(url)).arrayBuffer();
    const dv = new DataView(buf);
    const ns = dv.getUint32(0, true), np = dv.getUint32(4, true);
    let off = 8;
    const counts = new Uint32Array(buf, off, ns); off += ns * 4;
    const mats = new Uint8Array(buf, off, ns); off += Math.ceil(ns / 4) * 4;
    const pos = new Float32Array(buf, off, np * 3); off += np * 12;
    const rad = new Float32Array(buf, off, np); off += np * 4;
    const op = new Uint8Array(buf, off, np);
    const strokes = []; let at = 0;
    for (let i = 0; i < ns; i++) {
      const n = counts[i];
      if (n >= 2) {
        const o = new Float32Array(n);
        for (let k = 0; k < n; k++) o[k] = op[at + k] / 255;
        strokes.push({ mat: mats[i], n, p: pos.slice(at * 3, (at + n) * 3), r: rad.slice(at, at + n), o });
      }
      at += n;
    }
    return { colors: manifest.ink.colors_linear, strokes };
  }
  throw new Error('unknown ink format ' + f.format);
}

// ---------------------------------------------------------------- ribbons

// pull: metres the ribbon is moved towards the CURRENT camera along its own view ray (no screen shift at any azimuth)
export function createInk(THREE, data, { sway = null, eye, pivot, pull = 1.2, widthScale = 1, taperTo = 0.35, taperFrac = 0.12, minPx = 1.0 }) {
  const strokes = data.strokes;
  const NCOL = Math.max(1, data.colors.length);
  const cols = data.colors.map(c => new THREE.Vector3(...c.map(v => Math.pow(Math.max(v, 0), 1 / 2.2))));
  while (cols.length < NCOL) cols.push(new THREE.Vector3());

  // stroke order: distance of the stroke's middle from the pivot (church first, far hills last), as a rank 0..1
  const mid = strokes.map((s, i) => {
    const k = s.n >> 1;
    return { i, d: Math.hypot(s.p[k * 3] - pivot.x, s.p[k * 3 + 1] - pivot.y, s.p[k * 3 + 2] - pivot.z) };
  }).sort((a, b) => a.d - b.d);
  const ord = new Float32Array(strokes.length);
  mid.forEach((m, rank) => { ord[m.i] = strokes.length > 1 ? rank / (strokes.length - 1) : 0; });

  let nVert = 0, nIdx = 0;
  for (const s of strokes) { nVert += s.n * 2; nIdx += (s.n - 1) * 6; }
  const position = new Float32Array(nVert * 3), aSide = new Float32Array(nVert * 3);
  const aW = new Float32Array(nVert * 2), aStroke = new Float32Array(nVert * 4);
  const index = new Uint32Array(nIdx);

  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), vd = new THREE.Vector3(), tan = new THREE.Vector3(), side = new THREE.Vector3();
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let vi = 0, ii = 0;
  strokes.forEach((s, si) => {
    const n = s.n, base = vi;
    // arc length of the stroke
    const L = new Float32Array(n);
    for (let k = 1; k < n; k++) L[k] = L[k - 1] + Math.hypot(s.p[k * 3] - s.p[k * 3 - 3], s.p[k * 3 + 1] - s.p[k * 3 - 2], s.p[k * 3 + 2] - s.p[k * 3 - 1]);
    const len = L[n - 1] || 1;
    for (let k = 0; k < n; k++) {
      A.fromArray(s.p, Math.max(k - 1, 0) * 3); B.fromArray(s.p, Math.min(k + 1, n - 1) * 3); C.fromArray(s.p, k * 3);
      vd.copy(C).sub(eye).normalize();
      tan.copy(B).sub(A).normalize();
      side.crossVectors(tan, vd);
      if (side.lengthSq() < 1e-8) side.set(0, 0, 1); else side.normalize();
      // end taper: width falls to taperTo over the last taperFrac of the length at both ends
      const u = L[k] / len;
      const e = Math.min(u, 1 - u) / taperFrac;
      const hw = s.r[k] * widthScale * (taperTo + (1 - taperTo) * sstep(0, 1, e));
      for (let j = 0; j < 2; j++) {
        const v = j ? -1 : 1, o = vi * 3;
        position[o] = C.x; position[o + 1] = C.y; position[o + 2] = C.z;
        aSide[o] = side.x; aSide[o + 1] = side.y; aSide[o + 2] = side.z;
        aW[vi * 2] = hw; aW[vi * 2 + 1] = v;
        aStroke[vi * 4] = u; aStroke[vi * 4 + 1] = ord[si]; aStroke[vi * 4 + 2] = s.mat; aStroke[vi * 4 + 3] = s.o[k];
        vi++;
      }
      if (k) { const i0 = base + (k - 1) * 2; index.set([i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2], ii); ii += 6; }
    }
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('aSide', new THREE.BufferAttribute(aSide, 3));
  geo.setAttribute('aW', new THREE.BufferAttribute(aW, 2));
  geo.setAttribute('aStroke', new THREE.BufferAttribute(aStroke, 4));
  geo.setIndex(new THREE.BufferAttribute(index, 1));

  const uniforms = {
    ...(sway ? sway.uniforms : { uSwayTex: { value: null }, uSwayRect: { value: new THREE.Vector4() }, uTime: { value: 0 }, uSwayAmp: { value: 0 } }),
    uDraw: { value: 1 }, uOpacity: { value: 1 }, uPull: { value: pull }, uWidth: { value: 1 }, uBoost: { value: 0 }, uHeight: { value: 900 }, uMinPx: { value: minPx },
    uCols: { value: cols },
  };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide, uniforms,
    defines: { NCOL },
    vertexShader: `
      ${sway ? sway.glsl : 'vec3 swayOffset(vec3 p){ return vec3(0.); }'}
      attribute vec3 aSide; attribute vec2 aW; attribute vec4 aStroke;
      uniform float uHeight, uMinPx, uPull, uWidth, uBoost; uniform vec3 uCols[NCOL];
      varying vec3 vC; varying float vA, vU, vOrd, vV, vHalfPx;
      void main(){
        // move the ribbon towards the current eye along the view ray: sits in front of its surface, no parallax
        vec3 pos0 = position + swayOffset(position) - normalize(position - cameraPosition) * uPull;
        vec4 c = projectionMatrix * viewMatrix * vec4(pos0, 1.);
        // world units per screen pixel at this point
        float wpp = 2. * c.w / (projectionMatrix[1][1] * uHeight);
        float hw = aW.x * uWidth, hwE = max(hw, .5 * uMinPx * uWidth * wpp);
        float thin = hw / hwE;                       // below 1 where the line is widened to the minimum
        float halfPx = hwE / wpp;
        vec3 p = pos0 + aSide * aW.y * (hwE + .5 * wpp);   // half a pixel extra for the antialiased edge
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        vC = mix(uCols[int(aStroke.z + .5)], uCols[0], uBoost);   // uCols[0] is the darkest navy (#14203A)
        vA = aStroke.w * pow(thin, .6);
        vU = aStroke.x; vOrd = aStroke.y; vV = aW.y; vHalfPx = halfPx;
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA, vU, vOrd, vV, vHalfPx;
      uniform float uDraw, uOpacity;
      void main(){
        // each stroke draws itself along its length, near the church first; about a quarter of the timeline each
        float t0 = vOrd * .75;
        float k = clamp((uDraw - t0) / .25, 0., 1.);
        float cut = k >= 1. ? 1. : 1. - smoothstep(k - .03, k, vU);
        // antialiased edge: coverage from the distance to the true edge in pixels
        float cover = clamp(vHalfPx - abs(vV) * (vHalfPx + .5) + .5, 0., 1.);
        float a = vA * cut * cover * uOpacity;
        if (a < .004) discard;
        gl_FragColor = vec4(vC, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false; mesh.renderOrder = 2;

  return {
    mesh, material, uniforms, strokes: strokes.length, vertices: nVert,
    setDraw(v) { uniforms.uDraw.value = v; },
    setOpacity(v) { uniforms.uOpacity.value = v; },
    setWidth(v) { uniforms.uWidth.value = v; },
    setBoost(v) { uniforms.uBoost.value = v; },
    setHeight(px) { uniforms.uHeight.value = px; },
    dispose() { geo.dispose(); material.dispose(); },
  };
}
