import * as T from 'three';

const VERT = /* glsl */ `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`;

/** Ambient occlusion from the depth buffer: darkens corners, eaves and the gaps between houses. */
const AO = /* glsl */ `
uniform sampler2D tDepth;uniform mat4 uProj,uInvProj;uniform vec2 uRes;uniform float uRadius,uContact;uniform vec3 uSunView;varying vec2 vUv;
vec3 vp(vec2 uv){float d=texture2D(tDepth,uv).x;vec4 p=uInvProj*vec4(uv*2.-1.,d*2.-1.,1.);return p.xyz/p.w;}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
  float d=texture2D(tDepth,vUv).x;
  if(d>=1.){gl_FragColor=vec4(1.);return;}
  vec2 px=1./uRes;vec3 p=vp(vUv);
  vec3 r=vp(vUv+vec2(px.x,0.))-p,l=p-vp(vUv-vec2(px.x,0.)),u=vp(vUv+vec2(0.,px.y))-p,dn=p-vp(vUv-vec2(0.,px.y));
  vec3 dx=abs(r.z)<abs(l.z)?r:l,dy=abs(u.z)<abs(dn.z)?u:dn;
  vec3 n=normalize(cross(dx,dy));
  float scale=uProj[1][1]*.5*uRes.y/-p.z;
  float rpx=clamp(uRadius*scale,2.,48.);
  float a0=ign(gl_FragCoord.xy)*6.2831853,occ=0.;
  for(int i=0;i<14;i++){
    float fi=float(i)+.5,a=a0+fi*2.39996323;
    vec2 uv=vUv+vec2(cos(a),sin(a))*sqrt(fi/14.)*rpx*px;
    vec3 s=vp(uv)-p;float len=length(s)+1e-4;
    occ+=max(0.,dot(s,n)/len-.1)*(1.-smoothstep(uRadius*.5,uRadius*1.7,len));
  }
  float contact=0.;
  if(uContact>0. && dot(n,uSunView)>0.){
    for(int i=1;i<=6;i++){
      vec3 probe=p+uSunView*(float(i)*.13)+n*.025;
      vec4 clip=uProj*vec4(probe,1.);
      vec2 uv=clip.xy/clip.w*.5+.5;
      if(any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)))) break;
      float gap=vp(uv).z-probe.z;
      contact=max(contact,smoothstep(.035,.10,gap)*(1.-smoothstep(.22,.48,gap))*(1.-float(i)/8.));
    }
  }
  gl_FragColor=vec4(vec3(clamp(1.-occ/14.*2.1-contact*.35*uContact,0.,1.)),1.);
}`;

const AO_BLUR = /* glsl */ `
uniform sampler2D tAO,tDepth;uniform vec2 uRes;varying vec2 vUv;
void main(){
  float d0=texture2D(tDepth,vUv).x,sum=0.,weight=0.;
  for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){
    vec2 uv=vUv+vec2(float(x),float(y))/uRes;
    float w=1./(1.+abs(texture2D(tDepth,uv).x-d0)*9000.);
    sum+=texture2D(tAO,uv).r*w;weight+=w;
  }
  gl_FragColor=vec4(vec3(sum/weight),1.);
}`;

const BRIGHT = /* glsl */ `
uniform sampler2D tMap;uniform vec2 uPx;uniform float uThreshold;varying vec2 vUv;
vec3 tap(vec2 o){vec3 c=texture2D(tMap,vUv+o*uPx).rgb;float l=max(c.r,max(c.g,c.b));return c*max(l-uThreshold,0.)/max(l,1e-4);}
void main(){gl_FragColor=vec4((tap(vec2(-1.,-1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,1.))+tap(vec2(1.,1.)))*.25,1.);}`;

const DOWN = /* glsl */ `
uniform sampler2D tMap;uniform vec2 uPx;varying vec2 vUv;
void main(){
  vec3 c=texture2D(tMap,vUv).rgb*4.;
  c+=texture2D(tMap,vUv+vec2(-1.,-1.)*uPx).rgb+texture2D(tMap,vUv+vec2(1.,-1.)*uPx).rgb+texture2D(tMap,vUv+vec2(-1.,1.)*uPx).rgb+texture2D(tMap,vUv+vec2(1.,1.)*uPx).rgb;
  c+=(texture2D(tMap,vUv+vec2(-2.,0.)*uPx).rgb+texture2D(tMap,vUv+vec2(2.,0.)*uPx).rgb+texture2D(tMap,vUv+vec2(0.,-2.)*uPx).rgb+texture2D(tMap,vUv+vec2(0.,2.)*uPx).rgb)*.5;
  gl_FragColor=vec4(c/10.,1.);
}`;

/** Final grade: occlusion, bloom, a hint of miniature blur, AgX tone curve. Alpha is preserved for the page behind. */
const FINAL = /* glsl */ `
uniform sampler2D tDepth,tColor,tAO,tB0,tB1,tB2,tB3;uniform vec2 uPx;
uniform float uAO,uBloom,uExposure,uFocus,uBlur,uNight;uniform float uFade;varying vec2 vUv;
vec3 agx(vec3 c){
  const mat3 inM=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
  const mat3 outM=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
  c=inM*c;c=clamp(log2(max(c,vec3(1e-10))),-12.47393,4.026069);c=(c+12.47393)/16.5;
  vec3 x2=c*c,x4=x2*x2;
  c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
  // A restrained "punchy" look: a little more contrast and colour than the base curve.
  float luma=dot(c,vec3(.2126,.7152,.0722));
  c=pow(max(c,vec3(0.)),vec3(1.12));c=luma+1.22*(c-luma);
  return clamp(outM*c,0.,1.);
}
void main(){
  float blur=uBlur*smoothstep(.3,.56,abs(vUv.y-uFocus));
  vec4 c=texture2D(tColor,vUv);
  if(blur>.4){
    for(int i=0;i<8;i++){float a=float(i)*2.39996323+.7;c+=texture2D(tColor,vUv+vec2(cos(a),sin(a))*sqrt((float(i)+.5)/8.)*blur*uPx);}
    c/=9.;
  }
  float ao=1.;
  if(uAO>.01){
    // Reconstruct half-resolution occlusion only from samples on this surface.
    vec2 size=vec2(textureSize(tAO,0)), pos=vUv*size-.5, f=fract(pos);
    float depth=texture2D(tDepth,vUv).r, sum=0., weights=0.;
    for(int y=0;y<=1;y++)for(int x=0;x<=1;x++){
      vec2 uv=(floor(pos)+vec2(x,y)+.5)/size;
      float w=(x==0?1.-f.x:f.x)*(y==0?1.-f.y:f.y);
      w*=1.-smoothstep(.0005,.002,abs(depth-texture2D(tDepth,uv).r));
      sum+=texture2D(tAO,uv).r*w;weights+=w;
    }
    ao=mix(1.,(sum+.001)/(weights+.001),uAO);
  }
  // Occluded light is skylight, so shade towards a cool tone rather than to black.
  c.rgb*=mix(vec3(.34,.33,.42),vec3(1.),ao);
  vec3 bloom=texture2D(tB0,vUv).rgb*.42+texture2D(tB1,vUv).rgb*.3+texture2D(tB2,vUv).rgb*.2+texture2D(tB3,vUv).rgb*.14;
  bloom*=uBloom;
  vec3 hdr=c.rgb+bloom;
  float alpha=clamp(c.a+dot(bloom,vec3(.4))*1.6,0.,1.);
  vec3 col=agx(hdr/max(alpha,1e-4)*uExposure);
  // Lateral softness only. The foreground sea is cut exactly at the figure rule.
  if(uFade>0.) alpha*=smoothstep(0.,uFade,min(vUv.x,1.-vUv.x));
  gl_FragColor=vec4(col*alpha,alpha);
}`;

export type Grade = { ao: number; bloom: number; threshold: number; exposure: number; blur: number; focus: number; night: number; fadeX: number };

export function post(renderer: T.WebGLRenderer) {
  const depthTexture = new T.DepthTexture(1, 1);
  depthTexture.type = T.UnsignedIntType;
  depthTexture.minFilter = depthTexture.magFilter = T.NearestFilter;
  const sceneTarget = new T.WebGLRenderTarget(1, 1, { samples: 4, type: T.HalfFloatType, depthTexture });
  const half = () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
  const aoTarget = new T.WebGLRenderTarget(1, 1, { depthBuffer: false }), aoBlurTarget = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const blooms = [half(), half(), half(), half()];

  const material = (fragmentShader: string, uniforms: Record<string, T.IUniform>) =>
    new T.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const ao = material(AO, { tDepth: { value: depthTexture }, uProj: { value: new T.Matrix4() }, uInvProj: { value: new T.Matrix4() }, uRes: { value: new T.Vector2() }, uRadius: { value: 1.25 }, uSunView: { value: new T.Vector3() }, uContact: { value: 0 } });
  const aoBlur = material(AO_BLUR, { tAO: { value: aoTarget.texture }, tDepth: { value: depthTexture }, uRes: { value: new T.Vector2() } });
  const bright = material(BRIGHT, { tMap: { value: sceneTarget.texture }, uPx: { value: new T.Vector2() }, uThreshold: { value: 1 } });
  const down = material(DOWN, { tMap: { value: null }, uPx: { value: new T.Vector2() } });
  const final = material(FINAL, {
    tDepth: { value: depthTexture }, tColor: { value: sceneTarget.texture }, tAO: { value: aoBlurTarget.texture },
    tB0: { value: blooms[0].texture }, tB1: { value: blooms[1].texture }, tB2: { value: blooms[2].texture }, tB3: { value: blooms[3].texture },
    uPx: { value: new T.Vector2() }, uAO: { value: 1 }, uBloom: { value: 0.2 }, uExposure: { value: 1 }, uFocus: { value: 0.5 }, uBlur: { value: 0 }, uNight: { value: 0 }, uFade: { value: 0.035 },
  });
  final.transparent = true;
  final.blending = T.NoBlending;

  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), ao), stage = new T.Scene(), eye = new T.Camera();
  quad.frustumCulled = false;
  stage.add(quad);
  const pass = (mat: T.ShaderMaterial, target: T.WebGLRenderTarget | null) => {
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(stage, eye);
  };

  let width = 1, height = 1;
  return {
    resize(w: number, h: number, mobile: boolean) {
      width = w; height = h;
      sceneTarget.samples = mobile ? 2 : 4;
      sceneTarget.setSize(w, h);
      const divisor = mobile ? 3 : 2;
      const hw = Math.max(1, Math.round(w / divisor)), hh = Math.max(1, Math.round(h / divisor));
      aoTarget.setSize(hw, hh); aoBlurTarget.setSize(hw, hh);
      blooms.forEach((target, i) => target.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
      ao.uniforms.uRes.value.set(hw, hh); aoBlur.uniforms.uRes.value.set(hw, hh);
      final.uniforms.uPx.value.set(1 / w, 1 / h);
    },
    render(scene: T.Scene, camera: T.PerspectiveCamera, grade: Grade, withAO: boolean, sunDir: T.Vector3, contact: boolean) {
      renderer.setRenderTarget(sceneTarget);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, camera);
      if (withAO && grade.ao > 0.01) {
        ao.uniforms.uContact.value = contact ? 1 - grade.night : 0;
        ao.uniforms.uSunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
        ao.uniforms.uProj.value.copy(camera.projectionMatrix);
        ao.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
        pass(ao, aoTarget);
        pass(aoBlur, aoBlurTarget);
      }
      bright.uniforms.uThreshold.value = grade.threshold;
      bright.uniforms.uPx.value.set(1 / width, 1 / height);
      pass(bright, blooms[0]);
      for (let i = 1; i < blooms.length; i++) {
        down.uniforms.tMap.value = blooms[i - 1].texture;
        down.uniforms.uPx.value.set(1 / blooms[i - 1].width, 1 / blooms[i - 1].height);
        pass(down, blooms[i]);
      }
      const u = final.uniforms;
      u.uAO.value = withAO ? grade.ao : 0; u.uBloom.value = grade.bloom; u.uExposure.value = grade.exposure;
      u.uBlur.value = grade.blur; u.uFocus.value = grade.focus; u.uNight.value = grade.night;
      u.uFade.value = grade.fadeX;
      pass(final, null);
    },
    dispose() {
      [sceneTarget, aoTarget, aoBlurTarget, ...blooms].forEach((target) => target.dispose());
      depthTexture.dispose();
      [ao, aoBlur, bright, down, final].forEach((mat) => mat.dispose());
      quad.geometry.dispose();
    },
  };
}
