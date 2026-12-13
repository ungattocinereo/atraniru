// «Живая диорама»: the sumi-e painting of Atrani cut into depth sheets and drawn with raw WebGL.
// Everything is computed in the pixel space of the painting (1344x756), so nothing slides against the
// picture; time only advances while the hero is on screen, and no objects are created inside the frame loop.

const IMG_W = 1344, IMG_H = 756;
const PARALLAX = 30;      // px of shift per unit of camera per unit of depth
const FOCUS = 0.62;       // depth that stays still while the camera orbits (the town front)

const COMMON = `
precision highp float;
uniform vec2 uImg;
uniform vec4 uView;      // centre.xy (image px), scale to clip x, scale to clip y
uniform vec2 uAnchor;    // where the centre lands, clip space
uniform vec3 uCam;       // orbit x, orbit y, dolly
uniform vec4 uZa;        // base, slope along y, bump height, bump centre x
uniform vec2 uZb;        // bump width, extra depth at the left end
float depthAt(vec2 uv){
  float e=(uv.x-uZa.w)/uZb.x;
  return uZa.x+uZa.y*uv.y+uZa.z*exp(-e*e)+uZb.y*(1.-smoothstep(0.,.22,uv.x));
}
vec4 project(vec2 p,float z){
  float k=z-${FOCUS.toFixed(2)};
  vec2 q=p+uCam.xy*k*${PARALLAX.toFixed(1)}-uCam.xy*5.+(p-uView.xy)*uCam.z*k;
  vec2 c=(q-uView.xy)*uView.zw;
  return vec4(c.x+uAnchor.x,-c.y+uAnchor.y,0.,1.);
}`;

const NOISE = `
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int k=0;k<4;k++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
float sheet(vec2 uv){   // the painted sheet melts into bare paper at its edges
  return smoothstep(0.,.035,uv.x)*smoothstep(1.,.965,uv.x)*smoothstep(0.,.05,uv.y)*smoothstep(1.,.94,uv.y);}`;

const LAYER_VS = `${COMMON}
attribute vec2 a; uniform vec4 uRect; varying vec2 v;
void main(){ v=uRect.xy+a*uRect.zw; gl_Position=project(v*uImg,depthAt(v)); }`;

const LAYER_FS = `
precision highp float;
varying vec2 v; uniform sampler2D uT,uX; uniform float uTime,uSea,uPaint; uniform vec2 uImg;
${NOISE}
void main(){
  vec2 uv=v, px=1./uImg, q=uv*uImg, d=vec2(0.);
  vec4 aux=texture2D(uX,uv);
  float glint=0., foam=0., shade=0., t=uTime;
  if(uSea>.5){
    float sea=aux.r, sd=aux.g*48., afloat=smoothstep(.3,.7,aux.r), bob=aux.b*afloat, um=aux.b*(1.-afloat);
    float pz=mix(.55,1.5,smoothstep(.6,1.,uv.y));               // waves grow towards the viewer
    float w1=sin(dot(q,vec2(.10,.42))/pz-t*1.15+sin(q.x*.021+t*.31)*1.7);
    float w2=sin(dot(q,vec2(-.17,.31))/pz-t*.83+1.3);
    float w3=sin(dot(q,vec2(.05,.9))/pz-t*1.9+sin(q.x*.05)*2.);
    vec2 wd=(vec2(.6,1.)*w1*1.5+vec2(-.5,1.)*w2*1.1+vec2(0.,.5)*w3)*pz*sea*(1.-bob);
    wd*=smoothstep(0.,14.,sd)*.7+.3;
    // boats: the mask moves almost rigidly; the phase runs along the hull, so they pitch as they bob
    vec2 bd=bob*vec2(sin(t*.9+q.x*.06)*.7,sin(t*1.25+q.x*.085+q.y*.05)*1.6);
    // umbrellas lean a hair in the breeze
    bd+=um*vec2(sin(t*.8+q.x*.045+q.y*.03)*.9+sin(t*.31+q.y*.02)*.5,0.);
    d=(wd+bd)*px;
    shade=(w1*.6+w2*.4)*sea*.022;
    float gn=n(vec2(q.x*.16/pz+t*.25,q.y*.55/pz-t*.5));
    float gm=n(q*.012+vec2(t*.05,-t*.03));
    glint=smoothstep(.74,.92,gn)*smoothstep(.35,.7,gm)*sea*smoothstep(4.,20.,sd)*(1.-bob);
    float ph=t*.5+n(q*.02)*3.+q.x*.004;
    float reach=4.+10.*(.5+.5*sin(ph));
    float fr=n(q*.09+vec2(0.,t*.15));
    foam=sea*smoothstep(reach+2.+fr*5.,reach-2.,sd)*smoothstep(-.5,2.5,sd)*(.4+.35*fr);
    foam+=sea*(1.-smoothstep(0.,1.5,abs(sd-reach-3.-fr*5.)))*.26*smoothstep(.38,.6,n(q*.04+vec2(t*.06,7.)));   // broken lace ahead of the wash
  }
  if(uPaint>.5){
    float sp=aux.r;
    float a1=fb(uv*vec2(5.,3.)+vec2(t*.025,-t*.018))*9.42;
    d=(vec2(cos(a1),sin(a1))*7.+vec2(sin(t*.11),cos(t*.09))*3.)*sp*px;
  }
  vec4 c=texture2D(uT,uv+d);
  if(uSea>.5){
    c.rgb*=1.-shade;
    c.rgb=mix(c.rgb,vec3(1.)*c.a,clamp(glint*.5+foam,0.,.85));
  }
  if(uPaint>.5){
    float sp=aux.r;
    vec3 paper=vec3(.955,.94,.905)*c.a;
    float b=fb(uv*vec2(6.,4.)+vec2(-t*.02,t*.013)+3.7);
    float dis=smoothstep(.40,.62,b+sin(t*.12)*.12)*sp;            // pigment dissolves into the paper…
    c.rgb=mix(c.rgb,mix(c.rgb,paper,.75),dis*.85);
    float bl=smoothstep(.46,.7,fb(uv*vec2(4.,3.)+vec2(t*.016,-t*.02)-1.3))*sp*(1.-dis);
    c.rgb=mix(c.rgb,c.rgb*c.rgb/max(c.a,.001),bl*.55);             // …and blooms again somewhere else
  }
  gl_FragColor=c*sheet(uv);
}`;

const MIST_FS = `
precision highp float;
varying vec2 v; uniform float uTime; uniform vec4 uM; uniform vec3 uMx;
${NOISE}
void main(){
  vec2 uv=v; float t=uTime;
  float band=1.-smoothstep(0.,1.,abs(uv.y-uM.z)/uM.w); band=band*band*(3.-2.*band);
  float xe=smoothstep(uMx.x-.12,uMx.x+.1,uv.x)*(1.-smoothstep(uMx.y-.1,uMx.y+.12,uv.x));
  vec2 p=vec2(uv.x*3.2-t*uM.x+uM.y,uv.y*9.+uM.y*1.7);
  float m=fb(p+vec2(fb(p*1.7+vec2(t*.01,0.))*.9,0.));
  float k=smoothstep(.40,.76,m*(.55+.75*band))*band*xe;
  vec3 col=mix(vec3(.80,.83,.84),vec3(.965,.955,.93),smoothstep(.05,.65,k));   // grey ink at the rim, paper in the core
  float a=k*uMx.z*sheet(uv);
  gl_FragColor=vec4(col*a,a);
}`;

const SPRITE_VS = `${COMMON}
attribute vec2 a; uniform vec4 uS; uniform vec2 uR; varying vec2 q;   // uS: centre px, half size px; uR: cos, sin
void main(){ q=a*2.-1.; vec2 l=q*uS.zw; vec2 p=uS.xy+vec2(l.x*uR.x-l.y*uR.y,l.x*uR.y+l.y*uR.x);
  gl_Position=project(p,depthAt(uS.xy/uImg)); }`;

const SPRITE_FS = `
precision highp float;
varying vec2 q; uniform vec4 uC; uniform vec2 uK;   // uC: colour + alpha; uK: kind (0 car, 1 gull), wing beat -1..1
void main(){
  float a; vec3 col;
  if(uK.x<.5){
    vec2 b=abs(q)-vec2(.62,.42); float sd=length(max(b,0.))+min(max(b.x,b.y),0.)-.2;
    float body=1.-smoothstep(-.08,.06,sd), line=1.-smoothstep(.0,.16,abs(sd));
    vec2 r=abs(q-vec2(-.06,0.))-vec2(.3,.4); float roof=1.-smoothstep(-.06,.1,max(r.x,r.y));
    col=mix(uC.rgb,uC.rgb*.5+vec3(.16,.2,.26),roof*.85);
    col=mix(col,vec3(.1,.13,.2),line*.7);
    a=max(body,line*.8);
  }else{
    float x=abs(q.x), f=uK.y;
    float y=f*x*.62+.36*sin(x*3.1416)*(1.-.45*f)-.12;
    float th=mix(.15,.035,x);
    a=(1.-smoothstep(th*.55,th,abs(-q.y-y)))*(1.-smoothstep(.86,1.,x));
    col=uC.rgb;
  }
  a*=uC.a; gl_FragColor=vec4(col*a,a);
}`;

// depth sheets, back to front. rect: the part of the painting the sheet covers (uv); z: base, slope, bump, bump x; zb: bump width, left ramp
const SHEETS = [
  { key: 'far',    rect: [0, 0, 1, 1],          z: [0.08, 0, 0, 0],      zb: [1, 0] },
  { mist: [0.010, 1.3, 0.20, 0.17], mx: [0.0, 0.5, 0.85],  z: [0.15, 0, 0, 0] },
  { key: 'mid',    rect: [0.2, 0, 0.72, 0.66],  z: [0.22, 0.1, 0, 0],    zb: [1, 0], paint: 1 },
  { mist: [-0.014, 5.1, 0.29, 0.13], mx: [0.22, 0.95, 0.8], z: [0.33, 0, 0, 0] },
  { key: 'upper',  rect: [0.29, 0.02, 0.26, 0.26], z: [0.37, 0.3, 0, 0],  zb: [1, 0] },
  { key: 'town',   rect: [0, 0.17, 0.63, 0.64], z: [0.338, 0.57, 0, 0],  zb: [1, 0] },
  { mist: [0.019, 9.4, 0.47, 0.10], mx: [0.70, 1.0, 0.5],  z: [0.55, 0, 0, 0] },
  { key: 'church', rect: [0.58, 0.23, 0.25, 0.47], z: [0.76, 0, 0, 0],   zb: [1, 0] },
  { key: 'ground', rect: [0, 0.6, 1, 0.4],      z: [0.07, 0.93, 0, 0],   zb: [1, 0], sea: 1, aux: 'auxSea' },
  { key: 'front',  rect: [0, 0.48, 0.89, 0.4],  z: [0.73, 0, 0.09, 0.72], zb: [0.14, 0.1] },
];
const FRONT = SHEETS[SHEETS.length - 1];

// the road: along the viaduct, round the headland and up behind the church (image px)
const ROAD = [[-30, 577], [0, 566], [150, 509], [250, 489], [350, 480], [460, 476], [672, 474], [790, 476], [832, 489],
  [872, 505], [932, 503], [1002, 505], [1044, 498], [1075, 488], [1099, 469], [1104, 445], [1091, 415], [1071, 395], [1054, 383]];
const CARS = [
  { off: 0.05, dir: 1, col: [0.16, 0.24, 0.42] }, { off: 0.37, dir: 1, col: [0.72, 0.22, 0.17] },
  { off: 0.71, dir: 1, col: [0.93, 0.92, 0.88] }, { off: 0.22, dir: -1, col: [0.27, 0.48, 0.52] },
  { off: 0.60, dir: -1, col: [0.86, 0.68, 0.30] },
];
const GULLS = [
  { y: 96, sp: 27, ph: 0.0, z: 0.5, s: 8.5 }, { y: 150, sp: 21, ph: 2.1, z: 0.7, s: 11 },
  { y: 62, sp: 33, ph: 4.4, z: 0.9, s: 13.5 }, { y: 205, sp: 18, ph: 5.9, z: 0.6, s: 8 }, { y: 118, sp: 24, ph: 8.3, z: 0.8, s: 10 },
];

function roadTable(n) {
  // Catmull-Rom through ROAD, resampled by arc length: x, y, tangent x, tangent y
  const pts = ROAD, raw = [], seg = 24;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, pts.length - 1)];
    for (let s = 0; s < seg; s++) {
      const u = s / seg, u2 = u * u, u3 = u2 * u;
      raw.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u3)));
    }
  }
  raw.push(pts[pts.length - 1]);
  const len = [0];
  for (let i = 1; i < raw.length; i++) len.push(len[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const total = len[len.length - 1], out = new Float32Array(n * 4);
  for (let i = 0, j = 0; i < n; i++) {
    const d = (i / (n - 1)) * total;
    while (j < raw.length - 2 && len[j + 1] < d) j++;
    const f = (d - len[j]) / Math.max(len[j + 1] - len[j], 1e-6), a = raw[j], b = raw[j + 1];
    const tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1;
    out.set([a[0] + tx * f, a[1] + ty * f, tx / tl, ty / tl], i * 4);
  }
  return { data: out, n, total };
}

function compile(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link');
  const u = {}, count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
}

function loadTexture(gl, src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      resolve(tex);
    };
    im.onerror = () => reject(new Error('image ' + src.slice(0, 60)));
    im.src = src;
  });
}

/**
 * @param {HTMLElement} root  element with a <canvas> inside
 * @param {Record<string,string>} assets  urls: far, mid, upper, town, church, ground, front, auxSea, auxPaint
 */
export async function mountDiorama(root, assets) {
  const canvas = root.querySelector('canvas');
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) { root.classList.add('is-still'); return; }
  const params = new URLSearchParams(location.search);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || params.has('still');

  let layerP, mistP, spriteP, tex;
  try {
    layerP = compile(gl, LAYER_VS, LAYER_FS); mistP = compile(gl, LAYER_VS, MIST_FS); spriteP = compile(gl, SPRITE_VS, SPRITE_FS);
    const keys = Object.keys(assets);
    const list = await Promise.all(keys.map((k) => loadTexture(gl, assets[k])));
    tex = {}; keys.forEach((k, i) => { tex[k] = list[i]; });
  } catch (err) { console.error('[diorama]', err); root.classList.add('is-still'); return; }

  // one grid for every sheet (the depth of a sheet may curve), one quad for the small sprites
  const GX = 40, GY = 24, verts = new Float32Array((GX + 1) * (GY + 1) * 2), idx = new Uint16Array(GX * GY * 6);
  for (let y = 0, i = 0; y <= GY; y++) for (let x = 0; x <= GX; x++) { verts[i++] = x / GX; verts[i++] = y / GY; }
  for (let y = 0, i = 0; y < GY; y++) for (let x = 0; x < GX; x++) {
    const a = y * (GX + 1) + x, b = a + GX + 1; idx[i++] = a; idx[i++] = b; idx[i++] = a + 1; idx[i++] = a + 1; idx[i++] = b; idx[i++] = b + 1;
  }
  const gridB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, gridB); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  const gridI = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gridI); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  const quadB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quadB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0.953, 0.933, 0.89, 1);

  const road = roadTable(512);
  const view = { cx: 672, cy: 378, sx: 1, sy: 1, ax: 0, ay: 0, pan: 0 };
  const cam = { x: 0, y: 0, tx: 0, ty: 0 };
  let cssW = 1, cssH = 1;

  function resize() {
    cssW = root.clientWidth || 1; cssH = root.clientHeight || 1;
    // the painting is 1344 px wide: more than ~2 megapixels of canvas adds cost and no detail
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2.3e6 / (cssW * cssH)));
    const w = Math.max(2, Math.round(cssW * dpr)), hh = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; }
    gl.viewport(0, 0, w, hh);
    const aspect = cssW / cssH;
    const frac = Math.min(1, Math.max(0.66, 0.66 + (aspect - 0.7) / 0.4 * 0.34));   // tall screens: the sheet takes the upper part
    const k = Math.max(cssW / IMG_W, (cssH * frac) / IMG_H) * (frac < 1 ? 1 : 1.045);
    const tall = 1 - (frac - 0.66) / 0.34;
    const visW = cssW / k;
    view.cx = IMG_W / 2 + tall * 150 + (1 - tall) * Math.max(0, (IMG_W - visW)) * 0.08;
    view.cy = IMG_H / 2 + (1 - tall) * Math.max(0, IMG_H - cssH / k) * 0.25;
    view.sx = (2 * k) / cssW; view.sy = (2 * k) / cssH;
    view.ax = 0; view.ay = tall * (1 - frac - 0.08);          // lift the sheet on tall screens
    view.pan = Math.min(110, Math.max(0, (IMG_W - visW) * 0.12)) * tall;
    root.style.setProperty('--sheet-bottom', `${Math.round((0.5 - view.ay / 2) * cssH + (IMG_H / 2) * k)}px`);
    root.classList.toggle('is-tall', tall > 0.5);
  }

  function common(prog, t) {
    const u = prog.u;
    gl.useProgram(prog.p);
    gl.uniform2f(u.uImg, IMG_W, IMG_H);
    gl.uniform4f(u.uView, view.cx + Math.sin(t * 0.045) * view.pan, view.cy, view.sx, view.sy);
    gl.uniform2f(u.uAnchor, view.ax, view.ay);
    gl.uniform3f(u.uCam, camX, camY, camZ);
    if (u.uTime) gl.uniform1f(u.uTime, t);
  }
  let camX = 0, camY = 0, camZ = 0;

  function draw(t) {
    // slow orbit of its own plus the eased pointer / tilt
    camX = Math.sin(t * 0.11) * 0.36 + Math.sin(t * 0.047 + 1.3) * 0.14 + cam.x;
    camY = Math.cos(t * 0.083) * 0.16 + cam.y;
    camZ = 0.012 + Math.sin(t * 0.06) * 0.012;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER, gridB); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    let cur = null;
    for (let i = 0; i < SHEETS.length; i++) {
      const s = SHEETS[i], prog = s.mist ? mistP : layerP, u = prog.u;
      if (cur !== prog) { common(prog, t); cur = prog; }
      gl.uniform4f(u.uZa, s.z[0], s.z[1], s.z[2], s.z[3]);
      if (s.mist) {
        gl.uniform2f(u.uZb, 1, 0);
        gl.uniform4f(u.uRect, 0, Math.max(0, s.mist[2] - s.mist[3]), 1, s.mist[3] * 2);
        gl.uniform4f(u.uM, s.mist[0], s.mist[1], s.mist[2], s.mist[3]);
        gl.uniform3f(u.uMx, s.mx[0], s.mx[1], s.mx[2]);
      } else {
        gl.uniform2f(u.uZb, s.zb[0], s.zb[1]);
        gl.uniform4f(u.uRect, s.rect[0], s.rect[1], s.rect[2], s.rect[3]);
        gl.uniform1f(u.uSea, s.sea ? 1 : 0); gl.uniform1f(u.uPaint, s.paint || 0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex[s.aux || 'auxPaint']); gl.uniform1i(u.uX, 1);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[s.key]); gl.uniform1i(u.uT, 0);
      }
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    }
    // sprites
    const u = spriteP.u;
    common(spriteP, t);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadB); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform4f(u.uZa, FRONT.z[0], FRONT.z[1], FRONT.z[2], FRONT.z[3]); gl.uniform2f(u.uZb, FRONT.zb[0], FRONT.zb[1]);
    for (let i = 0; i < CARS.length; i++) {
      const c = CARS[i];
      let f = (c.off + (t * 13) / road.total * c.dir) % 1; if (f < 0) f += 1;
      const at = Math.min(road.n - 1, Math.floor(f * (road.n - 1))) * 4, d = road.data;
      const tx = d[at + 2] * c.dir, ty = d[at + 3] * c.dir, side = c.dir * 2.2;
      const fade = Math.min(1, f * 30, (1 - f) * 30), size = 0.82 + 0.18 * Math.min(1, d[at + 1] / 480);
      gl.uniform4f(u.uS, d[at] - ty * side, d[at + 1] + tx * side - 2.5, 6.4 * size, 3.7 * size);
      gl.uniform2f(u.uR, tx, ty); gl.uniform2f(u.uK, 0, 0);
      gl.uniform4f(u.uC, c.col[0], c.col[1], c.col[2], fade * 0.92);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.uniform2f(u.uZb, 1, 0);
    for (let i = 0; i < GULLS.length; i++) {
      const g = GULLS[i], span = IMG_W + 160;
      const x = ((t * g.sp + g.ph * 190) % span) - 80;
      const y = g.y + Math.sin(t * 0.33 + g.ph) * 16 + Math.sin(t * 0.9 + g.ph * 2) * 3;
      const beat = Math.sin(t * 4.4 + g.ph) * (0.55 + 0.45 * Math.sin(t * 0.41 + g.ph * 3));
      const bank = Math.cos(t * 0.33 + g.ph) * 0.16;
      gl.uniform4f(u.uZa, g.z, 0, 0, 0);
      gl.uniform4f(u.uS, x, y, g.s, g.s * 0.62);
      gl.uniform2f(u.uR, Math.cos(bank), Math.sin(bank)); gl.uniform2f(u.uK, 1, beat);
      gl.uniform4f(u.uC, 0.105, 0.14, 0.2, 0.86 * Math.min(1, (x + 60) / 80, (IMG_W + 60 - x) / 80));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  // ---- clock: advances only while the hero is visible, so nothing jumps after a pause -------------
  let time = parseFloat(params.get('t') || '0') || 0, last = 0, raf = 0, onScreen = true, lost = false;
  const fixedCam = params.get('cam');
  if (fixedCam) { const [x, y] = fixedCam.split(',').map(Number); cam.tx = cam.x = x || 0; cam.ty = cam.y = y || 0; }
  function frame(now) {
    raf = 0;
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    time += dt;
    const ease = 1 - Math.exp(-dt * 2.2);
    cam.x += (cam.tx - cam.x) * ease; cam.y += (cam.ty - cam.y) * ease;
    draw(time);
    schedule();
  }
  function schedule() {
    if (!raf && !reduced && !lost && onScreen && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function still() { if (!lost) draw(reduced ? 14 : time); }

  if (!fixedCam && !reduced) {
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      cam.tx = (e.clientX / window.innerWidth - 0.5) * 1.1; cam.ty = (e.clientY / window.innerHeight - 0.5) * 0.6;
    }, { passive: true });
    const tilt = (e) => {
      if (e.gamma == null) return;
      cam.tx = Math.max(-0.6, Math.min(0.6, e.gamma / 28)); cam.ty = Math.max(-0.3, Math.min(0.3, ((e.beta || 45) - 45) / 50));
    };
    const DO = window.DeviceOrientationEvent;
    if (DO && typeof DO.requestPermission === 'function') {
      root.addEventListener('click', () => { DO.requestPermission().then((r) => { if (r === 'granted') window.addEventListener('deviceorientation', tilt, { passive: true }); }).catch(() => {}); }, { once: true });
    } else if (DO) window.addEventListener('deviceorientation', tilt, { passive: true });
  }
  new ResizeObserver(() => { resize(); still(); }).observe(root);
  new IntersectionObserver((en) => { onScreen = en[0].isIntersecting; schedule(); }, { threshold: 0.02 }).observe(root);
  document.addEventListener('visibilitychange', schedule);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; root.classList.add('is-still'); });

  resize(); still();
  root.classList.add('is-live');
  schedule();
  return { draw: (t) => { time = t; draw(t); }, get time() { return time; } };
}
