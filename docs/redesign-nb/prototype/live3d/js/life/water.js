// Water: a breathing foam line along the shoreline (white-turquoise band that advances and retreats over ~6 s, strongest at
// the beach) and very faint wide light bands drifting over the sea. Two transparent meshes slightly above the sea; the
// town's own depth hides them over sand and rock. No noise overlay and no sparkle.
import { smoothPts, rng } from './util.js';

export class Water {
  constructor(THREE, data, opts) {
    this.THREE = THREE;
    this.uni = { uT: { value: 0 }, uVis: { value: 1 }, uLace: { value: this.laceTex(THREE) } };
    // --- foam strip from the shoreline polyline ---
    const sh = smoothPts(data.shore.map((p, i) => [p[0], p[1], data.shoreStrength[i] ?? 1]), 5, false);
    const n = sh.length, pos = new Float32Array(n * 2 * 3), attr = new Float32Array(n * 2 * 3), idx = [];
    const W = opts.foamWidth || 9, Z = 0.3;
    let u = 0;
    for (let i = 0; i < n; i++) {
      const a = sh[Math.max(0, i - 1)], b = sh[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      let nx = ty, ny = -tx; // seaward (towards -y)
      if (i) u += Math.hypot(sh[i][0] - sh[i - 1][0], sh[i][1] - sh[i - 1][1]);
      const edge = Math.min(i, n - 1 - i) / 6;
      for (let r = 0; r < 2; r++) {
        const v = r, o = (i * 2 + r) * 3;
        pos[o] = sh[i][0] + nx * (v * W - 1.5); pos[o + 1] = sh[i][1] + ny * (v * W - 1.5); pos[o + 2] = Z;
        attr[o] = u; attr[o + 1] = v; attr[o + 2] = sh[i][2] * Math.min(1, edge);
      }
      if (i) { const k = (i - 1) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aF', new THREE.BufferAttribute(attr, 3)); g.setIndex(idx);
    const common = { transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide };
    this.foam = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...common, uniforms: this.uni,
      vertexShader: `attribute vec3 aF; varying vec3 vF; void main(){ vF = aF; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: `
        uniform float uT, uVis; uniform sampler2D uLace; varying vec3 vF;
        void main(){
          float u = vF.x, v = vF.y, s = vF.z;
          float ph = uT * 6.2832 / 6.0 + u * 0.045 + 0.9 * sin(u * 0.019);
          float c = 0.14 + 0.46 * (0.5 + 0.5 * sin(ph));
          float d = (v - c) / 0.15;
          float band = exp(-d * d * 1.5);
          float c2 = c - 0.2 - 0.05 * sin(u * 0.07);
          float d2 = (v - c2) / 0.11; float trail = exp(-d2 * d2 * 1.5) * (0.5 + 0.5 * cos(ph));
          vec2 lu = vec2(u * 0.06, v * 1.7 + 0.15 * sin(ph));
          float lace = texture2D(uLace, lu).r;
          float a = s * (0.6 * band * (0.55 + 0.6 * lace) + 0.34 * trail * lace) * smoothstep(0., .08, v) * (1. - smoothstep(.9, 1., v));
          vec3 col = mix(vec3(0.60, 0.88, 0.86), vec3(0.98, 0.99, 0.96), clamp(band * 0.9 + lace * 0.2, 0., 1.));
          a = min(a, 0.9) * uVis; if (a < 0.003) discard;
          gl_FragColor = vec4(col * a, a);
        }`,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.foam.frustumCulled = false; this.foam.renderOrder = 3; this.foam.name = 'life-foam';
    // --- light bands on the sea ---
    const [x0, y0, x1, y1] = data.seaRect, bz = 0.25;
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x0, y0, bz, x1, y0, bz, x1, y1, bz, x0, y1, bz]), 3)); bg.setIndex([0, 1, 2, 0, 2, 3]);
    this.bandsUni = { uT: this.uni.uT, uVis: this.uni.uVis, uR: { value: [x0, y0, x1, y1] } };
    this.bands = new THREE.Mesh(bg, new THREE.ShaderMaterial({
      ...common, uniforms: this.bandsUni,
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: `
        uniform float uT, uVis; uniform vec4 uR; varying vec2 vP;
        void main(){
          vec2 d1 = normalize(vec2(0.8, 0.6)), d2 = normalize(vec2(-0.3, 0.9));
          float s = dot(vP, d1) / 120. + uT * 0.011;
          float b = smoothstep(0.55, 1.0, 0.5 + 0.5 * sin(s * 6.2832));
          float m = 0.5 + 0.5 * sin(dot(vP, d2) / 160. - uT * 0.02 + 1.3);
          float s2 = dot(vP, d2) / 210. - uT * 0.007;
          float b2 = smoothstep(0.7, 1.0, 0.5 + 0.5 * sin(s2 * 6.2832 + 1.0));
          float e = smoothstep(0., 70., min(min(vP.x - uR.x, uR.z - vP.x), min(vP.y - uR.y, uR.w - vP.y)));
          float a = (0.04 * b * (0.35 + 0.65 * m) + 0.025 * b2 * (1. - m * 0.5)) * e * uVis;
          if (a < 0.002) discard;
          vec3 col = vec3(0.62, 0.80, 0.95);
          gl_FragColor = vec4(col * a, a);
        }`,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.bands.frustumCulled = false; this.bands.renderOrder = 2; this.bands.name = 'life-bands';
    this.g = g; this.bg = bg;
  }
  // static streaky lace tile (no animation, no noise overlay): soft elongated dabs of foam
  laceTex(THREE) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
    const R = rng(77); x.fillStyle = '#000'; x.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 160; i++) {
      const px = R() * 256, py = R() * 128, rw = 6 + R() * 22, rh = 1.5 + R() * 4, a = 0.25 + R() * 0.6;
      for (const ox of [-256, 0, 256]) {
        const gr = x.createRadialGradient(px + ox, py, 0, px + ox, py, rw); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        x.save(); x.translate(px + ox, py); x.scale(1, rh / rw); x.translate(-px - ox, -py); x.fillStyle = gr; x.beginPath(); x.arc(px + ox, py, rw, 0, 7); x.fill(); x.restore();
      }
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  }
  update(t) { this.uni.uT.value = t; }
  setVisible(k) { this.uni.uVis.value = k; }
  setBands(on) { this.bands.visible = on; }
  dispose() { this.g.dispose(); this.bg.dispose(); this.foam.material.dispose(); this.bands.material.dispose(); this.uni.uLace.value.dispose(); }
}
