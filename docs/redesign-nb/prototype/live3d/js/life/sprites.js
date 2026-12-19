// One instanced mesh = one draw call for every small sprite (gulls, cars, people, boats). Camera-facing quads sized in
// world metres, depth-tested against the town (pushed a little towards the camera so they never sink into the road).
export class SpritePool {
  constructor(THREE, atlas, cap, opts = {}) {
    this.cap = cap; this.n = 0;
    const g = this.geometry = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = cap;
    const mk = () => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.A = mk(); this.B = mk(); this.C = mk(); this.D = mk(); // A: xyz+rot  B: w,h,ax,ay  C: uv rect  D: flip,alpha,push,0
    g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); g.setAttribute('iC', this.C); g.setAttribute('iD', this.D);
    this.uniforms = { uAtlas: { value: atlas.tex }, uVis: { value: 1 } };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, depthTest: opts.depthTest !== false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `
        attribute vec4 iA, iB, iC, iD; varying vec2 vUv; varying float vA;
        void main(){
          vec2 c = position.xy - iB.zw; c.x *= iD.x; c *= iB.xy;
          float cs = cos(iA.w), sn = sin(iA.w); c = vec2(c.x*cs - c.y*sn, c.x*sn + c.y*cs);
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 p = iA.xyz + right*c.x + up*c.y;
          p += normalize(cameraPosition - iA.xyz) * iD.z;
          vUv = mix(iC.xy, iC.zw, position.xy); vA = iD.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D uAtlas; uniform float uVis; varying vec2 vUv; varying float vA;
        void main(){ vec4 t = texture2D(uAtlas, vUv); gl_FragColor = t * (vA * uVis); if (gl_FragColor.a < 0.003) discard; }`,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = opts.renderOrder || 5; this.mesh.name = 'life-sprites';
    this.atlas = atlas;
    for (let i = 0; i < cap; i++) this.D.array[i * 4 + 1] = 0;
  }
  alloc() { if (this.n >= this.cap) throw new Error('sprite pool full'); return this.n++; }
  // x,y,z anchor point in world; rot radians (screen plane, about the anchor); w,h metres; ax,ay anchor in 0..1 of the quad
  set(i, cell, x, y, z, rot, w, h, ax, ay, flip, alpha, push) {
    const a = this.A.array, b = this.B.array, c = this.C.array, d = this.D.array, o = i * 4;
    a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = rot;
    b[o] = w; b[o + 1] = h; b[o + 2] = ax; b[o + 3] = ay;
    c[o] = cell.u0; c[o + 1] = cell.v0; c[o + 2] = cell.u1; c[o + 3] = cell.v1;
    d[o] = flip; d[o + 1] = alpha; d[o + 2] = push;
  }
  hide(i) { this.D.array[i * 4 + 1] = 0; }
  flush() { this.A.needsUpdate = this.B.needsUpdate = this.C.needsUpdate = this.D.needsUpdate = true; }
  dispose() { this.geometry.dispose(); this.material.dispose(); }
}
