// GENERATED copy of docs/concepts/previews/atrani-newyear-live/3d/life.js (see scene.js).
// Moving life of the 3-D Atrani: night lights from the Blender night scene, cars on the roads, boats and the firework raft,
// the star on its wire, fireworks by night and coloured smoke by day. All positions come in Blender metres (x, y, z up).
import * as THREE from 'three';
import {BOATS,hull,box} from './boats.js';
import {makeTraffic} from './traffic.js';
import {makeEvents} from './events.js';

const B=(x,y,z)=>new THREE.Vector3(x,z,-y);
const R=(a,b)=>a+Math.random()*(b-a);

// faces (polygons with a colour, e:1 = window) to one geometry: group 0 painted, group 1 windows that glow at night
function facesToGeometry(F){
  const pos=[[],[]],col=[[],[]],c=new THREE.Color();
  for(const f of F){const g=f.e?1:0;c.set(f.c).convertSRGBToLinear();
    // a decal face (window band, hull stripe) lies in the plane of its wall: push it 5 cm out, away from the boat's axis, so it never z-fights
    let ox=0,oy=0;if(f.b>0&&f.p.length>2){const [a,b_,d]=f.p;const ux=b_[0]-a[0],uy=b_[1]-a[1],uz=b_[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2];
      let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const nl=Math.hypot(nx,ny,nz)||1;nx/=nl;ny/=nl;nz/=nl;
      if(Math.abs(nz)<.5){const cx=f.p.reduce((s,q)=>s+q[0],0)/f.p.length,cy=f.p.reduce((s,q)=>s+q[1],0)/f.p.length;if(nx*cx+ny*cy<0){nx=-nx;ny=-ny}ox=nx*.05;oy=ny*.05}}
    for(let i=1;i<f.p.length-1;i++)for(const q of[f.p[0],f.p[i],f.p[i+1]]){pos[g].push(q[0]+ox,q[2],-(q[1]+oy));col[g].push(c.r,c.g,c.b)}}
  const geo=new THREE.BufferGeometry(),P=[...pos[0],...pos[1]],C=[...col[0],...col[1]];
  geo.setAttribute('position',new THREE.Float32BufferAttribute(P,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(C,3));
  geo.addGroup(0,pos[0].length/3,0);geo.addGroup(pos[0].length/3,pos[1].length/3,1);geo.computeVertexNormals();return geo}

// ---------------------------------------------------------------- night washes in every material
// The coloured facade floodlights, the arch lights and the blue cliff spots of the Blender night render are summed in a small loop
// added to the standard material: no shadows, Lambert only, which is what a floodlight on a wall mostly looks like.
export const NW=64;
export function nightUniforms(lights){
  const sel=[...lights.filter(q=>q.t==='SPOT').sort((a,b)=>b.e-a.e).slice(0,48),...lights.filter(q=>q.t==='POINT'&&q.e>=350).sort((a,b)=>b.e-a.e).slice(0,16)];
  const pos=[],dir=[],cone=[],col=[];
  for(const q of sel){pos.push(B(...q.p));dir.push(q.d?B(...q.d).normalize():new THREE.Vector3(0,-1,0));
    cone.push(q.t==='SPOT'?new THREE.Vector2(Math.cos(q.a/2),Math.cos(q.a/2*.55)):new THREE.Vector2(-3,-2));
    const blue=q.t==='SPOT'&&q.c[2]>.9&&q.c[0]<.3;const k=q.t==='SPOT'?(blue?.05:.0045):(q.e>5000?.0007:.05);col.push(new THREE.Vector3(...q.c).multiplyScalar(q.e*k))}
  while(pos.length<NW){pos.push(new THREE.Vector3(0,-9999,0));dir.push(new THREE.Vector3(0,-1,0));cone.push(new THREE.Vector2(2,3));col.push(new THREE.Vector3())}
  return {world:{pos,dir},u:{uNight:{value:0},uWP:{value:pos.map(v=>v.clone())},uWD:{value:dir.map(v=>v.clone())},uWC:{value:cone},uWCol:{value:col}},
    // light positions and directions go to view space every frame, where the standard material does its lighting
    update(cam,n){this.u.uNight.value=n;const m=cam.matrixWorldInverse;for(let i=0;i<NW;i++){this.u.uWP.value[i].copy(pos[i]).applyMatrix4(m);this.u.uWD.value[i].copy(dir[i]).transformDirection(m)}}}}
export function nightPatch(mat,N){
  mat.onBeforeCompile=sh=>{Object.assign(sh.uniforms,N.u);
    // plaster: the flat colours get a fine grain, soft blotches and faint rain streaks, all from the world position (no textures to load)
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWPos;\n#ifdef BAKED\nattribute vec3 _nl;attribute vec3 _ao;varying vec3 vNL;varying float vAO;\n#endif').replace('#include <project_vertex>',`#include <project_vertex>
{vec4 w4=vec4(transformed,1.);
#ifdef USE_INSTANCING
w4=instanceMatrix*w4;
#endif
vWPos=(modelMatrix*w4).xyz;}
#ifdef BAKED
vNL=_nl;vAO=_ao.x;
#endif`);
    sh.fragmentShader=sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
{vec3 q=vWPos;float g=vnoise(q*1.1)*.6+vnoise(q*3.7)*.4,fine=vnoise(q*14.),st=vnoise(vec3(q.x*1.7,q.y*.12,q.z*1.7));
 diffuseColor.rgb*=.93+.10*g+.05*fine-.07*smoothstep(.55,.85,st);
#ifdef GROUND
 {vec3 gn=normalize(cross(dFdx(vWPos),dFdy(vWPos)));float stp=smoothstep(.75,.45,abs(gn.y));
  float v=vnoise(vec3(q.x*.7,q.y*.04,q.z*.7))*.65+vnoise(vec3(q.x*2.6,q.y*.15,q.z*2.6))*.35,ly=vnoise(vec3(q.x*.06,q.y*.5,q.z*.06));
  vec3 lime=vec3(.70,.60,.47)*(.78+.34*v-.14*smoothstep(.6,.9,ly))+vec3(.05,.03,0.)*vnoise(q*5.);
  float gr=clamp((diffuseColor.g-diffuseColor.r)*9.,0.,1.);      // green ground (grass, the scrub floor) stays green on steep slopes too
  diffuseColor.rgb=mix(diffuseColor.rgb,lime,stp*.85*(1.-.85*gr));}
#endif
#ifdef ROCK
 {float v=vnoise(vec3(q.x*.9,q.y*.05,q.z*.9))*.65+vnoise(vec3(q.x*3.1,q.y*.18,q.z*3.1))*.35,ly=vnoise(vec3(q.x*.08,q.y*.7,q.z*.08)),sp=vnoise(q*6.);
  diffuseColor.rgb*=.80+.30*v-.12*smoothstep(.6,.9,ly)+.06*sp;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.52,.40),.18*smoothstep(.4,.8,v));}
#endif
}`).replace('#include <common>',`#include <common>
varying vec3 vWPos;
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vnoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
#ifdef BAKED
varying vec3 vNL;varying float vAO;
#endif
uniform float uNight;uniform vec3 uWP[${NW}];uniform vec3 uWD[${NW}];uniform vec2 uWC[${NW}];uniform vec3 uWCol[${NW}];`)
    .replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
#ifdef BAKED
// Blender's light: soft contact shadows by day, the lamps' own light (with Cycles shadows) by night, no lamp loop
{float ao=clamp(vAO,0.,1.);reflectedLight.indirectDiffuse*=mix(1.,ao,.55);reflectedLight.directDiffuse*=mix(1.,ao,.2);
 vec3 nl=vNL;nl=nl/(1.+.05*nl);reflectedLight.directDiffuse+=nl*diffuseColor.rgb*1.6*uNight;}
#elif !defined(LITE)
if(uNight>.01){vec3 P=-vViewPosition,acc=vec3(0.);
  for(int i=0;i<${NW};i++){vec3 L=uWP[i]-P;float d2=max(dot(L,L),4.);L*=inversesqrt(d2);
    float sp=smoothstep(uWC[i].x,uWC[i].y,dot(-L,uWD[i]));acc+=uWCol[i]*(sp*max(dot(normal,L),0.)/d2);}
  reflectedLight.directDiffuse+=acc*diffuseColor.rgb*uNight;}
#endif`)};
  const rock=/rock/i.test(mat.name),grd=/^ground/i.test(mat.name);if(rock||grd)mat.defines=Object.assign(mat.defines||{},rock?{ROCK:1}:{GROUND:1});// the trees skip the lamp loop: thousands of crowns, dark at night anyway, and the costliest pixels of the night picture
  const lite=/^(leaf|bark|lemon)/i.test(mat.name);if(lite)mat.defines=Object.assign(mat.defines||{},{LITE:1});
  const bk=!!(mat.defines&&mat.defines.BAKED);mat.customProgramCacheKey=()=>'nightwash-plaster'+(rock?'-rock':grd?'-ground':'')+(bk?'-baked':'')+(lite?'-lite':'');mat.needsUpdate=true}

// ---------------------------------------------------------------- fireworks
// One press = a show of about nine seconds: shells climb from the sea and the breakwater and open in layers. Every spark flies by a formula in the
// vertex shader, so a frame costs the processor nothing. Places and sizes are chosen for the camera of the moment: a burst fills 15-25 % of the picture's height.
// life.fireworks() starts it, a second press clears the sky and starts again. By day life.wantNight asks the page for the dusk first and lets go of it when the show is over.
const FW_SEA=[[24,-70],[60,-72],[96,-48],[122,-8],[150,-30],[112,-75],[40,-112],[-12,-104],[176,8],[205,-60],[-60,-92],[-120,-85],[150,60],[85,-130],[0,-170]];
const FW_SKY=[...FW_SEA,[0,-30],[-22,2],[28,-42],[70,-30],[104,72],[118,104],[84,96],[-45,-40]];   // where they open: over the water, the bay, and behind the headland
const FW_COL=['#ff2f2f','#ffb21a','#35ff6a','#3d78ff','#ff48c8','#ffeccc','#ff7a1a','#22e0dc','#9348ff'];
function makeFireworks(scene,tex,life){
  const N=26000,NS=240,geo=(n,a)=>{const g=new THREE.BufferGeometry();for(const k in a)g.setAttribute(k,new THREE.BufferAttribute(new Float32Array(n*a[k]),a[k]));g.setDrawRange(0,0);return g};
  const g=geo(N,{position:3,born:1,vel:4,col:4,kind:4}),gs=geo(NS,{position:3,born:1,vel:4,col:4});
  const light={p:[new THREE.Vector3(0,99,0),new THREE.Vector3(0,99,0)],c:[new THREE.Color(0),new THREE.Color(0)]},hot=[{c:new THREE.Color(0),t:-99},{c:new THREE.Color(0),t:-99}];
  const u={t:{value:0},cut:{value:-1},fp:{value:light.p},fc:{value:light.c},dusk:{value:1},dim:{value:1}},H={value:900},HM={value:300};
  // vel = speed + life, col = colour + how far back on the trail (seconds), kind = size in metres, drag, fall, 0 star / 1 glitter / 2 flash
  const mat=(uH,mir=0)=>new THREE.ShaderMaterial({uniforms:{...u,uH},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false,
    vertexShader:`uniform float t,uH,cut,dim;attribute float born;attribute vec4 vel,col,kind;varying vec3 vC;varying float vF;
    void main(){float a=t-born-col.w,L=vel.w;gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;vC=vec3(0.);if(born<cut||a<0.||a>L${mir?'||col.w>.07':''})return;      // the sea mirrors the heads of the trails only
      float d=kind.y,e=1.-exp(-d*a);vec3 p=position+vel.xyz*e/d-vec3(0.,kind.z*(a/d-e/(d*d)),0.);float x=a/L,f;bool fl=kind.w>1.5;
      if(fl)f=pow(1.-x,3.);else{f=pow(1.-x,1.3)*exp(-col.w*4.5);if(kind.w>.5){float q=fract(sin(dot(vel.xyz,vec3(12.9,78.2,37.7)))*43758.5);f*=x<.4?1.:step(.5,fract(q*17.+t*(4.+4.*q)))*2.2;}}
      vC=mix(col.rgb,vec3(1.,.9,.72)*max(col.r,max(col.g,col.b)),fl?.2:exp(-a*8.)*.55)*f*(fl?1.:.05+.95*smoothstep(0.,.5,a+col.w));
      vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;float s=kind.x*(fl?1.:1.-min(col.w,.6))*projectionMatrix[1][1]*uH*.5/max(-m.z,1.),mn=max(1.7,uH*.0024);
      vC*=dim*mix(1.,s*s/(mn*mn),step(s,mn)*.6);gl_PointSize=clamp(s*(fl?.95:.72),mn,uH*.27);vF=fl?1.:0.;}`,
    fragmentShader:`varying vec3 vC;varying float vF;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;gl_FragColor=vec4(vC,(1.-r)*(1.-r)*(vF>.5?(1.-r)*(1.-r):1.+r*1.5));}`});
  const points=new THREE.Points(g,mat(H));points.frustumCulled=false;points.renderOrder=6;
  // smoke: soft puffs that drift off with the wind, lit by the next bursts
  const smoke=new THREE.Points(gs,new THREE.ShaderMaterial({uniforms:{...u,uH:H},transparent:true,depthWrite:false,fog:false,
    vertexShader:`uniform float t,uH,cut,dusk,dim;uniform vec3 fp[2],fc[2];attribute float born;attribute vec4 vel,col;varying vec4 vC;varying float vR;
    void main(){float a=t-born,L=vel.w;gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;vC=vec4(0.);vR=col.w*6.;if(born<cut||a<0.||a>L)return;float x=a/L;
      vec3 p=position+vel.xyz*(1.-exp(-1.4*a))/1.4+vec3(1.5,.35,-.5)*a;vec3 l=mix(vec3(.30,.27,.33),vec3(.050,.060,.095),dusk)+col.rgb*exp(-a*1.7)*.10;
      for(int i=0;i<2;i++){vec3 q=fp[i]-p;l+=fc[i]*.030/(1.+dot(q,q)*.0012);}
      vC=vec4(l,smoothstep(0.,.5,a)*pow(1.-x,1.5)*.30*dim);vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=clamp(col.w*(.8+1.1*sqrt(x))*projectionMatrix[1][1]*uH*.5/max(-m.z,1.),1.,uH*.2);}`,
    fragmentShader:`varying vec4 vC;varying float vR;void main(){vec2 q=gl_PointCoord-.5;float w=sin(q.x*9.+vR)*sin(q.y*8.-vR*1.7)*.09;float a=smoothstep(.5,.06,length(q)+w);gl_FragColor=vec4(vC.rgb,vC.a*a);}`}));
  smoke.frustumCulled=false;smoke.renderOrder=5;scene.add(smoke,points);

  let n=0,top=0,ns=0,slot=0,start=-1,fade=-1,pend=false,plan=[],lastX=0,sparks=1;const WHITE=new THREE.Color('#ffe9d0'),qc=new THREE.Quaternion(),sv=new THREE.Vector3(),c=new THREE.Color(),q=new THREE.Vector3(),o=new THREE.Vector3(),ndc=new THREE.Vector3();
  const touch=(geom,from,cnt)=>{for(const k in geom.attributes){const a=geom.attributes[k];a.addUpdateRange(from*a.itemSize,cnt*a.itemSize);a.needsUpdate=true}};
  const put=(p,b,vx,vy,vz,L,r,gr,bl,lag,size,drag,fall,kind)=>{const k=n;n=(n+1)%N;const a=g.attributes;a.position.setXYZ(k,p.x,p.y,p.z);a.born.setX(k,b);a.vel.setXYZW(k,vx,vy,vz,L);a.col.setXYZW(k,r,gr,bl,lag);a.kind.setXYZW(k,size,drag,fall,kind)};
  const write=f=>{const a=n;f();if(n>=a)touch(g,a,n-a);else{touch(g,a,N-a);touch(g,0,n)}top=n>=a?Math.max(top,n):N;g.setDrawRange(0,top)};
  // one layer of a burst: stars on a ball (or a ring), each with a short trail of fainter copies
  const layer=(p,b,Rad,hex,cnt,{trail=7,step=.022,L=2,drag=1.5,fall=4,gain=3.6,kind=0,ring=0,even=.92,size=1.15}={})=>{c.set(hex);cnt=Math.round(cnt*sparks);const V=Rad*.94*drag/(1-Math.exp(-drag*L*.8)),tl=sparks<1?Math.max(1,Math.round(trail*.6)):trail,ta=R(-.6,.6),tb=R(0,6.283);
    for(let i=0;i<cnt;i++){let y=1-2*(i+.5)/cnt,a=i*2.39996,s=Math.sqrt(1-y*y),x=Math.cos(a)*s,z=Math.sin(a)*s;
      if(ring){a=i/cnt*6.283;sv.set(Math.cos(a)*Math.cos(tb)-Math.sin(a)*Math.sin(tb)*Math.cos(ta+.9),Math.cos(a)*Math.sin(tb)+Math.sin(a)*Math.cos(tb)*Math.cos(ta+.9),Math.sin(a)*Math.sin(ta+.9)).applyQuaternion(qc);x=sv.x;y=sv.y;z=sv.z}      // a hoop, never seen edge-on
      const sp=V*R(even,1.06),l=L*R(.82,1.1);for(let j=0;j<tl;j++)put(p,b,x*sp,y*sp,z*sp,l,c.r*gain,c.g*gain,c.b*gain,j*step*(sparks<1?1.5:1),size,drag,fall,kind)}};
  function burst(p,b,Rad,type,h1,h2){const sz=Rad/15*1.2;write(()=>{
      if(type===0){layer(p,b,Rad,h1,130,{size:sz});layer(p,b,Rad*.52,h2,60,{size:sz,trail:3,L:1.7});layer(p,b,Rad*.8,'#fff0cc',40,{size:sz*.8,trail:1,kind:1,L:2.5,gain:7})}      // peony: a coloured shell, a second colour inside, glitter
      else if(type===1){layer(p,b,Rad,h1,90,{size:sz,trail:15,step:.026,L:2.3,fall:5});layer(p,b,Rad*.35,'#fff2d8',36,{size:sz,trail:2,L:1.1,gain:7})}                         // chrysanthemum: long rays
      else if(type===2){layer(p,b,Rad,h2,56,{size:sz,ring:1,trail:4,even:1.03});layer(p,b,Rad*.62,h1,90,{size:sz,trail:4,L:1.8})}                                              // a ring around a ball
      else layer(p,b,Rad*1.08,'#ffb648',76,{size:sz*.8,trail:24,step:.036,L:3.1,drag:1.25,fall:7.5,gain:3.6,kind:0});                                                      // golden willow that hangs down
      c.set(type===3?'#ffb648':h1);put(p,b,0,0,0,.55,c.r*.62,c.g*.62,c.b*.62,0,Rad*2.6,1,0,2);put(p,b,0,0,0,.2,1.6,1.35,1.05,0,Rad*.28,1,0,2)});
    const np=sparks<1?2:3;const a0=ns;for(let i=0;i<np;i++){const k=ns;ns=(ns+1)%NS;const a=gs.attributes,an=R(0,6.283),s=Rad*R(.25,.8);a.position.setXYZ(k,p.x,p.y,p.z);a.born.setX(k,b+R(.05,.4));a.vel.setXYZW(k,Math.cos(an)*s,R(-.4,.7)*s,Math.sin(an)*s,R(3.2,4.6));a.col.setXYZW(k,c.r,c.g,c.b,Rad*R(.9,1.4))}
    if(ns>a0)touch(gs,a0,ns-a0);else{touch(gs,a0,NS-a0);touch(gs,0,ns)}gs.setDrawRange(0,NS);
    slot^=1;hot[slot].t=b;hot[slot].c.set(type===3?'#ffb648':h1).lerp(WHITE,.22).multiplyScalar(type===3?1.15:1.3);light.p[slot].copy(p)}
  // where: a launching place on the water whose sky is free in the present picture, not beside the last one
  function aim(cam,hero){cam.updateMatrixWorld();let best=null,bs=1e9;const tall=cam.aspect<.8,wy=tall?R(.34,.68):R(.46,.70);qc.copy(cam.quaternion);
    for(const [x,y] of FW_SKY){let z=0,dy=9,nx=0;for(let h=38;h<=130;h+=3){ndc.set(x,h,-y).project(cam);if(ndc.z>1)break;const e=Math.abs(ndc.y-wy);if(e<dy){dy=e;z=h;nx=ndc.x}}
      if(!z)continue;const D=Math.hypot(cam.position.x-x,cam.position.y-z,cam.position.z+y);if(D<60)continue;
      const s=Math.max(0,Math.abs(nx)-(tall?.55:.74))*9+dy*6+Math.max(0,.6-Math.abs(nx-lastX))*2.2+Math.random()*.6;if(s<bs){bs=s;best={x,y,z,D,nx}}}
    if(!best)best={x:122,y:-8,z:75,D:200,nx:0};lastX=best.nx;const f=(tall?R(.15,.18):R(.16,.225))*(hero?1.12:1);best.R=Math.max(7,Math.min(34,f*best.D*Math.tan(cam.fov*Math.PI/360)));return best}
  function shell(b,type,cam,hero){const a=aim(cam,hero),T=R(1.0,1.25),d=.8,e=1-Math.exp(-d*T),fall=9;{let m=1e9;for(const [x,y] of FW_SEA){const e=Math.hypot(x-a.x,y-a.y)*R(.8,1.25);if(e<m){m=e;o.set(x+R(-4,4),.5,-y+R(-4,4))}}}q.set(a.x+R(-6,6),a.z,-a.y+R(-6,6));
    const vx=(q.x-o.x)*d/e,vz=(q.z-o.z)*d/e,vy=(q.y-o.y+fall*(T/d-e/(d*d)))*d/e,s=a.R/15;
    write(()=>{for(let j=0;j<(sparks<1?20:44);j++)put(o,b,vx+R(-.2,.2),vy,vz+R(-.2,.2),T,3.4,2.1,.9,j*.011*(sparks<1?2:1),s*1.1,d,fall,0);put(o,b,0,0,0,.5,3,1.8,.8,0,a.R*.7,1,0,2)});      // a sparkling tail and a flash on the water
    const i=Math.floor(Math.random()*FW_COL.length);plan.push({t:b+T,p:q.clone(),R:a.R,type,h1:FW_COL[i],h2:FW_COL[(i+R(2,7)|0)%FW_COL.length]})}
  const SHELLS=[[0,1],[.45,0],[.95,2],[1.4,0],[1.8,3],[2.3,1],[2.75,0],[3.2,2],[3.6,1],[4.0,0],[4.4,3],[4.75,2],[5.1,0],[5.9,3],[6.1,0],[6.3,1],[6.5,3],[6.75,0],[6.95,1]];let next=0;
  const go=t=>{u.cut.value=t;n=top=ns=0;g.setDrawRange(0,0);gs.setDrawRange(0,0);plan=[];next=0;start=t;pend=false;fade=-1;u.dim.value=1;for(const h of hot)h.t=-99};
  life.wantNight=false;
  life.fireworks=()=>{pend=true;life.wantNight=true};
  Object.defineProperty(life,'showUntil',{get:()=>start<0?0:start+9,set:v=>{if(v>life.t)life.fireworks()}});      // the old way in still works
  life.fw={...light,points,shows:()=>start>=0,height:()=>H.value,size:h=>{H.value=h},mirrorSize:h=>{HM.value=h},mirrorMaterial:()=>mat(HM,1),
    update(t,night,cam){u.t.value=t;u.dusk.value=Math.min(1,Math.max(0,(night-.4)/.5));sparks=life.lite?.55:1;
      if(pend&&(night>.74||start>=0&&night>.5)){if(start<0)go(t);else{if(fade<0)fade=t;u.dim.value=Math.max(0,1-(t-fade)/.5);if(u.dim.value===0)go(t)}}      // pressed again: the old bursts die away in half a second, then the show starts afresh
      if(start>=0){const s=t-start;while(next<SHELLS.length&&SHELLS[next][0]<=s){shell(start+SHELLS[next][0],SHELLS[next][1],cam,next>12);next++}
        for(let i=plan.length-1;i>=0;i--)if(t>=plan[i].t){const p=plan[i];plan.splice(i,1);burst(p.p,p.t,p.R,p.type,p.h1,p.h2)}
        if(s>11.5&&!pend)life.wantNight=false;if(s>16)start=-1}
      points.visible=smoke.visible=start>=0;
      for(let i=0;i<2;i++){const a=t-hot[i].t;light.c[i].copy(hot[i].c).multiplyScalar(u.dim.value*(a<0||a>4?0:Math.exp(-a*1.5)*Math.min(1,a*9)*(.88+.12*Math.sin(t*31+i))));
        if(i===0&&life.star){const w=Math.min(1,Math.max(0,(a-2.2)/.8))*life.star.lum();if(w>0){light.p[0].copy(life.star.p);light.c[0].setRGB(.17*w,.09*w,.03*w)}}}}}}      // between the bursts one of the two lights belongs to the star

// ---------------------------------------------------------------- the star of Atrani on its wire
// The feast's comet: a faceted star with real thickness and a stiff wavy tail of three gilded bands, hanging from the wire on two short hangers with
// pulleys. It lies along the wire, head first, runs once from Santa Maria del Bando down to the church of the Maddalena, burns out there and is lit again above.
// Two draws in all: the body, and everything that shines (glow, bulbs, three thousand sparks, 1200 on a phone). A spark flies by a formula in the vertex shader from
// the place where the star was when it was thrown, so a frame costs the processor nothing and nothing is uploaded.
function makeStar(scene,world,life){
  const W0=new THREE.Vector3(...world.wire[0]),W1=new THREE.Vector3(...world.wire[1]),SAG=12,LEN=W0.distanceTo(W1);
  const wireAt=(u,o=new THREE.Vector3())=>o.set(W0.x+(W1.x-W0.x)*u,W0.z+(W1.z-W0.z)*u-SAG*4*u*(1-u),-(W0.y+(W1.y-W0.y)*u));
  const M=new THREE.Matrix4(),U={M:{value:M},hot:{value:0},fade:{value:0},t:{value:0},thin:{value:1}};
  // the wire: a thread that catches the star's light
  {const p=[];for(let i=0;i<=80;i++)p.push(wireAt(i/80));const w=new THREE.Line(new THREE.BufferGeometry().setFromPoints(p),new THREE.ShaderMaterial({uniforms:{...U,on:{value:0}},transparent:true,depthWrite:false,fog:false,
    vertexShader:`varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform mat4 M;uniform float hot,on;varying vec3 w;void main(){vec3 d=w-M[3].xyz;gl_FragColor=vec4(vec3(.022,.020,.022)+vec3(1.,.62,.22)*hot*1.1/(1.+dot(d,d)*.03),on);}`}));
    w.frustumCulled=false;scene.add(w);U.wire=w}
  // ---- the body, in metres: x ahead along the wire, y up, z across; the wire is at y = 0
  const RS=3.3,SY=-(RS+1.25),HX=1.6,TX=-5.4,P=[],Nn=[],C=[],v=(x,y,z)=>new THREE.Vector3(x,y,z),GOLD=[1,.47,.055],EDGE=[1,.68,.22],IRON=[.10,.085,.08];
  const tri=(a,b,c,col,e)=>{const n=b.clone().sub(a).cross(c.clone().sub(a)).normalize();for(const q of[a,b,c]){P.push(q.x,q.y,q.z);Nn.push(n.x,n.y,n.z);C.push(...col,e)}};
  const quad=(a,b,c,d,col,e)=>{tri(a,b,c,col,e);tri(a,c,d,col,e)};
  const bar=(a,b,r,col,e)=>{const x=b.clone().sub(a).normalize(),s=(Math.abs(x.z)>.9?v(0,1,0):v(0,0,1)).cross(x).normalize().multiplyScalar(r),t=x.clone().cross(s),k=[s,t,s.clone().negate(),t.clone().negate()];
    for(let i=0;i<4;i++){const p=k[i],q=k[(i+1)%4];quad(a.clone().add(p),a.clone().add(q),b.clone().add(q),b.clone().add(p),col,e)}};
  const rim=(R,r,rot,z)=>Array.from({length:10},(_,i)=>{const a=Math.PI/2+rot+i*Math.PI/5,q=i%2?r:R;return v(HX+Math.cos(a)*q,SY+Math.sin(a)*q,z)});
  const starBody=(R,r,rot,h,rz,col,e)=>{const f=rim(R,r,rot,rz),k=rim(R,r,rot,-rz),A=v(HX,SY,h),Z=v(HX,SY,-h);
    for(let i=0;i<10;i++){const j=(i+1)%10;tri(A,f[i],f[j],col,e);tri(Z,k[j],k[i],col,e);quad(f[i],k[i],k[j],f[j],EDGE,e*1.6)}return f};
  const out=starBody(RS,RS*.40,0,1.25,.20,GOLD,.55);starBody(RS*.62,RS*.30,Math.PI/5,1.05,.12,EDGE,.8);
  // the tail: three stiff bands, boxes with a crest in the middle, that part from each other up and down and to the sides
  const rail=[],band=(L,y0,sp,ph,z1,h0)=>{const N=22,c=[];for(let i=0;i<=N;i++){const u=i/N;c.push({x:HX-1.1-u*L,y:SY+y0+sp*Math.pow(u,.85)+.62*Math.sin(u*7.2+ph)*Math.pow(u,.7),z:z1*u,h:h0*Math.pow(1-u,.55)*(1-.25*Math.sin(u*9.))+.05,u})}
    const col=u=>[1,.50-.24*u,.06-.04*u];
    for(let i=0;i<N;i++){const a=c[i],b=c[i+1],w=.11,m=.30,k=(q,s,z)=>v(q.x,q.y+s*q.h,q.z+z),ka=m*(1-a.u*.6),kb=m*(1-b.u*.6),cl=col(a.u),e=.42;
      for(const s of[1,-1]){const F=(p,q,r,t,...o)=>s>0?quad(p,q,r,t,...o):quad(t,r,q,p,...o);
        F(k(a,1,s*w),k(a,0,s*ka),k(b,0,s*kb),k(b,1,s*w),cl,e);F(k(a,0,s*ka),k(a,-1,s*w),k(b,-1,s*w),k(b,0,s*kb),cl,e*.8)}
      quad(k(a,1,-w),k(a,1,w),k(b,1,w),k(b,1,-w),EDGE,1.);quad(k(a,-1,w),k(a,-1,-w),k(b,-1,-w),k(b,-1,w),EDGE,1.)
      if(i>1){rail.push(k(a,1,0),k(a,-1,0))}}
    return c};
  const T=[band(10.2,.75,2.3,.2,.75,.62),band(12.8,0,.35,1.5,-.15,.74),band(9.2,-.75,-1.7,2.8,-.75,.58)];
  for(const i of[7,12,16]){const p=T.map(c=>v(c[i].x,c[i].y,c[i].z));bar(p[0],p[1],.05,IRON,0);bar(p[1],p[2],.05,IRON,0)}      // cross bars of the frame
  // hangers and pulleys
  {const near=T[0].reduce((a,c)=>Math.abs(c.x-TX)<Math.abs(a.x-TX)?c:a);
    for(const [x,y,z] of[[HX,SY+RS-.05,0],[TX,near.y+near.h*.8,near.z]]){bar(v(x,.12,.17),v(x,y,z+.02),.045,IRON,0);bar(v(x,.12,-.17),v(x,y,z-.02),.045,IRON,0);
      for(let i=0;i<10;i++){const a=i*.6283,b=a+.6283,r=.34,p=(q,z)=>v(x+Math.cos(q)*r,.24+Math.sin(q)*r,z);quad(p(a,-.12),p(b,-.12),p(b,.12),p(a,.12),[.30,.22,.12],0);tri(v(x,.24,.14),p(a,.12),p(b,.12),[.34,.25,.14],0);tri(v(x,.24,-.14),p(b,-.12),p(a,-.12),[.34,.25,.14],0)}}}
  const f32=(a,n)=>new THREE.BufferAttribute(new Float32Array(a),n),bg=new THREE.BufferGeometry();bg.setAttribute('position',f32(P,3));bg.setAttribute('normal',f32(Nn,3));bg.setAttribute('col',f32(C,4));
  const body=new THREE.Mesh(bg,new THREE.ShaderMaterial({uniforms:U,transparent:true,side:THREE.DoubleSide,fog:false,
    vertexShader:`uniform mat4 M;attribute vec4 col;varying vec4 vC;varying vec3 vN,vP,vL;void main(){vec4 w=M*vec4(position,1.);vP=w.xyz;vL=position;vN=mat3(M)*normal;vC=col;gl_Position=projectionMatrix*viewMatrix*w;}`,
    // gilded tin lit by its own fire from behind and below, a cool sheen of the night from above, the filament light inside
    fragmentShader:`uniform mat4 M;uniform float hot,fade,t,thin;varying vec4 vC;varying vec3 vN,vP,vL;void main(){vec3 V=normalize(cameraPosition-vP),N=normalize(vN);if(dot(N,V)<0.)N=-N;
      vec3 fire=normalize(-M[0].xyz*.8-M[1].xyz*.75+V*.35);float k=.5+.5*dot(N,fire),fl=.88+.12*sin(t*21.+vL.x*.8)*sin(t*13.7);
      float sp=pow(max(dot(reflect(-V,N),normalize(vec3(.2,1.,.3))),0.),12.),rim=pow(1.-abs(dot(N,V)),2.);
      vec3 c=vC.rgb*(vec3(.05,.06,.11)+vec3(1.,.66,.32)*hot*fl*(.03+.95*k*k*k))+vC.rgb*vC.a*hot*fl*(.22+.55*rim)+vec3(.35,.42,.6)*sp*.25*step(.001,vC.a);c+=(c*.35+vec3(.30,.17,.03)*step(.001,vC.a)*smoothstep(6.,1.,length(vL.xy-vec2(1.6,-4.55))))*hot*(1.-thin);gl_FragColor=vec4(c,fade);}`}));
  body.frustumCulled=false;body.renderOrder=3;scene.add(body);
  // ---- what shines. aim = speed in the star's own axes + life; kind: x 0 spark, 1 bulb, 2 glow; y phase; z size (m); w chance
  const Q=[];let sd=7;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647,rr=(a,b)=>a+(b-a)*rnd();
  Q.push([v(HX,SY,0),[0,0,0,1],[2,0,4.6,1]],[v(HX-6,SY,0),[0,0,0,1],[2,0,3.8,0]]);
  for(let i=0;i<10;i++)for(let k=0;k<3;k++){const q=out[i].clone().lerp(out[(i+1)%10],k/3).setZ(0);for(const z of[.27,-.27])Q.push([q.clone().setZ(z),[0,0,0,1],[1,rnd(),.15,rnd()]])}
  rail.forEach((q,i)=>{if(i%3<2)Q.push([q,[0,0,0,1],[1,rnd(),.11,rnd()]])});
  const FIX=Q.length,NSP=3000,tips=[0,2,4,6,8].map(i=>out[i].clone().setZ(0));
  for(let i=0;i<NSP;i++){const s=rnd(),a=rr(0,6.283),cz=Math.cos(a),cy=Math.sin(a);
    if(s<.60){const c=T[i%3],q=c[Math.min(22,Math.round(rr(5,22.4)))],b=rr(5,12.5),e=rr(.3,3.2);Q.push([v(q.x,q.y+rr(-1,1)*q.h,q.z),[-b,cy*e-1.2,cz*e,rr(.9,2.1)],[0,rnd(),rr(.022,.045),rnd()]])}      // the fountain out of the tail
    else if(s<.80){const q=tips[i%5],d=q.clone().sub(v(HX,SY,0)).normalize(),b=rr(3,8),e=rr(.3,2.6);Q.push([q,[d.x*b-2.5,d.y*b+cy*e,cz*e*1.5,rr(.6,1.3)],[0,rnd(),rr(.02,.038),rnd()]])}                     // from the five points
    else{const c=T[i%3],q=c[Math.round(rr(3,22))];Q.push([v(q.x,q.y,q.z),[rr(-2.6,-.6),rr(-.8,.8),rr(-1,1),rr(2.4,3.8)],[0,rnd(),rr(.022,.036),.86+rnd()*.14]])}}                                               // the slow glitter that stays behind as a trail
  const n4=Q.length*4,g=new THREE.BufferGeometry(),at=(k,n,f)=>{const a=new Float32Array(n4*n);Q.forEach((q,i)=>{const d=f(q);for(let j=0;j<4;j++)for(let m=0;m<n;m++)a[(i*4+j)*n+m]=d[m]});g.setAttribute(k,new THREE.BufferAttribute(a,n))};
  at('position',3,q=>[q[0].x,q[0].y,q[0].z]);at('aim',4,q=>q[1]);at('kind',4,q=>q[2]);
  {const c=new Int8Array(n4*2),ix=new Uint16Array(Q.length*6);for(let i=0;i<Q.length;i++){c.set([-1,-1,1,-1,1,1,-1,1],i*8);ix.set([0,1,2,0,2,3].map(k=>i*4+k),i*6)}g.setAttribute('cor',new THREE.BufferAttribute(c,2));g.setIndex(new THREE.BufferAttribute(ix,1))}
  const S={...U,vel:{value:new THREE.Vector3()},win:{value:new THREE.Vector2(1e9,1e9)},boost:{value:1}},H={value:900},HM={value:300};
  const mat=uH=>new THREE.ShaderMaterial({uniforms:{...S,uH},transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,fog:false,
    vertexShader:`uniform mat4 M;uniform vec3 vel;uniform vec2 win;uniform float t,uH,hot,boost,thin;attribute vec4 aim,kind;attribute vec2 cor;varying vec4 vC;varying vec3 vK;
    float h1(float n){return fract(sin(n*12.9898)*43758.5453);}
    vec3 fly(vec3 o,vec3 v,float a){float d=1.15,e=1.-exp(-d*a);return o+v*e/d-vec3(0.,7.5*(a/d-e/(d*d)),0.);}
    void main(){gl_Position=vec4(2.,2.,2.,1.);vC=vec4(0.);vK=vec3(cor,kind.x);vec3 A,Z;float r=kind.z,I,L=aim.w;vec3 c;
      if(kind.x>.5){A=Z=(M*vec4(position,1.)).xyz;
        if(kind.x>1.5){c=vec3(1.,.60,.24);I=hot*boost*(kind.w>.5?mix(.13,.10,thin):.085*thin)*(1.+.18*sin(t*17.)*sin(t*7.3));}
        else{c=vec3(1.,.90,.70);I=hot*mix(2.1,1.9,thin)*mix(step(.45,kind.y),1.,step(.5,thin))*(.45+.55*step(.35,fract(kind.w+t*1.7)));}}
      else{float T=L*1.08,k=t/T+kind.y,id=floor(k),a=fract(k)*T,b=t-a;if(a>L||b<win.x||b>win.y)return;float x=a/L,q=h1(id*.37+kind.y*91.7),q2=h1(q*77.7+kind.w);
        vec3 v=mat3(M)*(aim.xyz*(.72+.5*q)+vec3(0.,q2-.5,q-.5)*1.6)+vel*.7,o=(M*vec4(position,1.)).xyz-vel*a;A=fly(o,v,a);Z=fly(o,v,max(0.,a-(kind.w>.86?.03:.075)));
        c=mix(vec3(1.,.86,.60),kind.w<.2?vec3(1.,.22,.03):vec3(1.,.46,.08),smoothstep(0.,.32,x));float few=smoothstep(0.,.08,thin*1.05+.02-h1(kind.y*37.1+kind.w));if(few<=0.)return;I=mix(2.7,3.3,thin)*boost*few*pow(1.-x,.6)*smoothstep(0.,.03,a);
        if(kind.w>.86)I*=.25+1.6*step(.6,fract(q*7.+t*(5.+4.*q)));                       // glitter
        else if(kind.w>.70&&x>.86){float s=smoothstep(.86,.9,x)*(1.-smoothstep(.93,1.,x));r*=1.+5.*s;Z=A;c=vec3(1.,.95,.85);I=3.8*boost*few*s;vK.z=1.;}}      // crackle: the spark bursts at its end
      vec4 pa=projectionMatrix*viewMatrix*vec4(A,1.),pz=projectionMatrix*viewMatrix*vec4(Z,1.);if(pa.w<.5||pz.w<.5)return;
      vec2 vp=vec2(uH*projectionMatrix[1][1]/projectionMatrix[0][0],uH)*.5,sa=pa.xy/pa.w*vp,sz=pz.xy/pz.w*vp,d=sa-sz;float l=length(d);d=l>.01?d/l:vec2(1.,0.);
      float w=r*projectionMatrix[1][1]*uH*.5/pa.w,mn=max(1.35,uH*.0016),ws=max(w,mn);if(kind.x<1.5)I*=mix(1.,w/ws,.22);if(kind.x>1.5)ws=min(ws,uH*.16);
      vec4 p=cor.x>0.?pa:pz;p.xy+=(d*cor.x+vec2(-d.y,d.x)*cor.y)*ws/vp*p.w;gl_Position=p;vC=vec4(c*I,1.);}`,
    fragmentShader:`varying vec4 vC;varying vec3 vK;void main(){float a;if(vK.z>.5){float r=length(vK.xy);a=vK.z>1.5?pow(max(1.-r,0.),2.6):smoothstep(1.,.25,r);}else a=(1.-vK.y*vK.y)*smoothstep(-1.,.7,vK.x)*smoothstep(1.,.8,vK.x);float hc=vK.z>1.5?0.:vK.z>.5?smoothstep(.6,.1,length(vK.xy)):smoothstep(.75,.1,abs(vK.y))*smoothstep(-.3,.6,vK.x);gl_FragColor=vec4(mix(vC.rgb,vec3(max(vC.r,vC.g))*vec3(1.,.93,.80),hc*.75),a);}`});
  const fire=new THREE.Mesh(g,mat(H));fire.frustumCulled=false;fire.renderOrder=6;scene.add(fire);
  // ---- the run
  let RIDE=44,ALL=55;const HOLD=2,END=6,DARK=3,a=new THREE.Vector3(),b=new THREE.Vector3(),z=new THREE.Vector3(),y=new THREE.Vector3(),x=new THREE.Vector3(),old=new THREE.Vector3(),q=new THREE.Quaternion(),ax=new THREE.Vector3(1,0,0),qm=new THREE.Matrix4(),qr=new THREE.Quaternion();
  let U0=.035;const U1=.885,GAP=(HX-TX)/LEN/2,
    ease=s=>{const e=.05;s=s<e?s*s/(2*e*(1-e/2)):(s-e/2)/(1-e/2);return 1-Math.pow(1-s,1.6)},      // quick on the steep upper part, slower and slower towards the church
    uOf=c=>U0+(U1-U0)*ease(Math.min(1,Math.max(0,(c-HOLD)/RIDE))),clockAt=u=>{let c=HOLD;while(c<HOLD+RIDE&&uOf(c)<u)c+=.1;return c};
  let clock=-1,wasShow=false,lum=0;
  // a phone held upright sees only the last quarter of the wire: there the star is lit just outside the left edge, so that nearly all of its run is in the picture
  const run=tall=>{U0=tall?.665:.035;RIDE=tall?34:44;ALL=HOLD+RIDE+END+DARK},light=(t,s)=>{clock=s;S.win.value.set(t,1e9)};
  life.star={objects:[body,fire,U.wire],uniforms:S,at:s=>light(life.t,s),clock:()=>clock,mirrorSize:h=>{HM.value=h},
    mirror:()=>{const m=new THREE.Mesh(g,mat(HM));m.frustumCulled=false;return m},
    update(dt,t,n,cam){const on=n>.45,tall=cam.aspect<.8,uIn=tall?.74:.49;if(clock<0||clock+dt*1.3>=ALL)run(tall);      // where the wire enters the closing picture
      U.t.value=t;U.wire.material.uniforms.on.value=Math.min(1,n*1.5);U.wire.visible=n>.01;H.value=life.fw.height();
      const show=life.fw.shows();if(!on)clock=-1;else{
        if(clock<0)light(t,clockAt(uIn+.03));                                                     // night has come: it is already on its way, in the middle of the picture
        else if(show&&!wasShow&&(uOf(clock)>.84||uOf(clock)<uIn-.09))light(t,clockAt(uIn));  // a show never starts without it
        else{const was=clock;clock+=dt*(show?1.25:1);if(was<HOLD+RIDE+END-1.2&&clock>=HOLD+RIDE+END-1.2)S.win.value.y=t;if(clock>=ALL)light(t,0)}}
      g.setDrawRange(0,(FIX+(life.lite?1200:NSP))*6);wasShow=show;fire.visible=body.visible=on;if(!on){U.hot.value=0;lum=0;return}
      const k=clock,u=uOf(k),gone=Math.min(1,Math.max(0,(k-(HOLD+RIDE+END-1.2))/1.1)),born=Math.min(1,(t-S.win.value.x)/.9);
      S.boost.value+=((show?1.35:1)-S.boost.value)*Math.min(1,dt*2);U.hot.value=Math.min(1,(n-.45)/.3)*(1-gone)*born;U.fade.value=Math.min(1,(n-.45)/.15)*Math.min(1,Math.max(0,1-(k-(ALL-1.2))/1.))*born;
      wireAt(u+GAP,a);wireAt(u-GAP,b);x.copy(a).sub(b).normalize();z.set(0,1,0).crossVectors(x,z).normalize();y.crossVectors(z,x);
      const move=k>HOLD&&k<HOLD+RIDE?1:0,roll=.075*Math.sin(t*1.15)+.025*Math.sin(t*2.3+1);qm.makeBasis(x,y,z);q.setFromRotationMatrix(qm).multiply(qr.setFromAxisAngle(ax,roll));      // a pendulum about the wire
      M.makeRotationFromQuaternion(q);old.copy(a).add(b).multiplyScalar(.5).addScaledVector(x,-(HX+TX)/2);M.setPosition(old);
      {const e=.004,s=Math.max(0,(k-HOLD)/RIDE),d=move?(ease(Math.min(1,s+e))-ease(Math.max(0,s-e)))/(2*e)*(U1-U0)*LEN/RIDE*(show?1.25:1):0;S.vel.value.copy(x).multiplyScalar(d)}
      lum=U.hot.value*S.boost.value*(.85+.15*Math.sin(t*19)*Math.sin(t*7.1));life.star.p.set(HX-3,SY,0).applyMatrix4(M);
      // far off, or seen from behind, the sparks lie on top of each other: each one gets fainter, or they would melt into a white ball
      y.copy(cam.position).sub(old);const D=y.length(),f=Math.sqrt(Math.max(0,1-Math.pow(y.dot(x)/D,2)));S.thin.value=Math.min(1,Math.max(.12,(95/(D*Math.tan(cam.fov*Math.PI/360)*3.1))*(.10+.95*f*f)))},
    p:new THREE.Vector3(),lum:()=>lum};}

export function makeLife(scene,world,lights){
  const life={night:0,t:0};
  const glowMats=[];
  const paint=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.6,side:THREE.DoubleSide});
  const glass=new THREE.MeshStandardMaterial({color:'#22313f',emissive:'#ffcf8a',emissiveIntensity:0,roughness:.2,side:THREE.DoubleSide});glowMats.push([glass,2.5]);

  // ---------------------------------------------------------------- night lights
  // the coloured facade washes and the blue cliff spots of the night render become real spot lights (the strongest ones);
  // every other lamp becomes a soft glowing dot, which costs almost nothing
  // (they are not three.js lights: 60 real lights made the page crawl; a short loop in every material's shader does the same far cheaper, see nightPatch)
  // glowing dots for every real lamp (q.e<=700): floodlights hang in the air and must not show as dots
  const dotTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.25,'rgba(255,255,255,.55)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
  const dp=[],dc=[];for(const q of lights.filter(q=>q.t==='POINT'&&q.e<=700)){const p=B(...q.p);dp.push(p.x,p.y,p.z);const m=Math.max(...q.c);dc.push(q.c[0]/m,q.c[1]/m,q.c[2]/m)}
  const dg=new THREE.BufferGeometry();dg.setAttribute('position',new THREE.Float32BufferAttribute(dp,3));dg.setAttribute('color',new THREE.Float32BufferAttribute(dc,3));
  const dotMat=new THREE.PointsMaterial({size:5,map:dotTex,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:0});
  scene.add(new THREE.Points(dg,dotMat));

  // ---------------------------------------------------------------- cars on the road lanes (traffic.js) and the funny little scenes (events.js)
  const traffic=makeTraffic(THREE,scene,{glowMats,dotTex,lite:()=>life.lite});life.traffic=traffic;life.setVehicles=traffic.setVehicles;
  const events=makeEvents(scene,traffic,{lite:()=>life.lite,glowMats});life.events=events;life.bind=events.bind;

  // ---------------------------------------------------------------- boats and the firework raft
  const boatDefs=[{a:[-200,-150],b:[250,-95],v:6,k:'ferry'},{a:[175,-150],b:[15,-70],v:4.5,k:'gozzo',hull:'#f4f1ea',stripe:'#2f7fc9',awn:'#ffffff'},
    {a:[40,-135],b:[190,-10],v:11,k:'speed'},{a:[125,-55],b:[30,-150],v:3.2,k:'gozzo',hull:'#2f7fc9',stripe:'#f4f1ea',awn:'#e9503f'},{a:[230,-120],b:[60,-160],v:7,k:'yacht'},{a:[-240,-205],b:[280,-150],v:12,k:'fast'}];
  const wakeTex=(()=>{const c=document.createElement('canvas');c.width=128;c.height=32;const x=c.getContext('2d'),g=x.createLinearGradient(0,0,128,0);
    g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.85,'rgba(255,255,255,.55)');g.addColorStop(1,'rgba(255,255,255,.9)');x.fillStyle=g;x.fillRect(0,0,128,32);return new THREE.CanvasTexture(c)})();
  const wakeMat=new THREE.MeshBasicMaterial({map:wakeTex,transparent:true,opacity:.6,depthWrite:false});
  const boats=boatDefs.map(o=>{const g=new THREE.Group(),mesh=new THREE.Mesh(facesToGeometry(BOATS[o.k](o)),[paint,glass]);mesh.castShadow=true;g.add(mesh);
    const wg=new THREE.BufferGeometry();const WL=o.L*2.2,WW=o.L*.45;
    wg.setAttribute('position',new THREE.Float32BufferAttribute([-o.L*.45,.06,0,-o.L*.45-WL,.06,-WW,-o.L*.45-WL,.06,WW],3));wg.setAttribute('uv',new THREE.Float32BufferAttribute([1,.5,0,0,0,1],2));
    const wake=new THREE.Mesh(wg,wakeMat);g.add(wake);scene.add(g);
    const a=B(o.a[0],o.a[1],0),b=B(o.b[0],o.b[1],0);return {...o,g,a,b,len:a.distanceTo(b),s:Math.random()}});
  life.boats=boats;
  const raftF=[];hull(raftF,11,2.2,1.0,'#2f7fc9','#ffffff','#e9e4da',.3,.95);box(raftF,-3.2,2.4,-1.6,1.6,1.0,2.8,'#8a8f96','#c9ccd0');box(raftF,-3.4,2.6,-1.7,-1.6,2.8,3.3,'#e9503f');
  const raft=new THREE.Mesh(facesToGeometry(raftF),[paint,glass]);raft.position.copy(B(24,-70,0));raft.rotation.y=.4;scene.add(raft);

  // ---------------------------------------------------------------- fireworks and the star on its wire (see makeFireworks and makeStar above)
  makeFireworks(scene,dotTex,life);makeStar(scene,world,life);
  // what the sea mirrors besides the town: [points, size, brightness]
  life.mir=[[scene.children.find(o=>o.isPoints&&o.material===dotMat),2.6,9],[traffic.lamps,1.6,3]];

  // ---------------------------------------------------------------- small things: a cat, laundry, people on the beach
  const HM=world.hm,ground=(x,y)=>{const i=(x-HM.x0)/HM.st,j=(y-HM.y0)/HM.st;if(i<0||j<0||i>=HM.nx-1||j>=HM.ny-1)return 0;const i0=i|0,j0=j|0,fx=i-i0,fy=j-j0,z=HM.z,n=HM.nx;
    return (z[j0*n+i0]*(1-fx)+z[j0*n+i0+1]*fx)*(1-fy)+(z[(j0+1)*n+i0]*(1-fx)+z[(j0+1)*n+i0+1]*fx)*fy};
  const std=c=>new THREE.MeshStandardMaterial({color:c,roughness:.8});
  // the cat hides on a different roof of the town each time; when the visitor finds it (hover or click) it meows in a bubble, then moves to another roof
  const cat=new THREE.Group(),fur=std('#3a302b'),furL=std('#f1e6d6');
  const cb=(w,h,d,x,y,z,m)=>{const q=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);q.position.set(x,y,z);q.castShadow=true;cat.add(q);return q};
  cb(.62,.3,.28,0,.32,0,fur);cb(.26,.26,.26,.36,.5,0,fur);cb(.07,.1,.07,.42,.68,.08,fur);cb(.07,.1,.07,.42,.68,-.08,fur);cb(.12,.08,.2,.47,.44,0,furL);
  for(const x of[-.22,.2])for(const z of[-.09,.09])cb(.07,.2,.07,x,.1,z,fur);
  const tail=cb(.06,.06,.45,-.32,.42,0,fur);tail.geometry.translate(0,0,.2);tail.rotation.set(.9,0,0);
  const ROOFS=(world.roofs||[]).filter(r=>r[0]>-90&&r[0]<150&&r[1]>-5&&r[1]<150);cat.scale.setScalar(1.6);scene.add(cat);
  const catHome=()=>{const r=ROOFS[Math.floor(Math.random()*ROOFS.length)]||[66,44.35,25.31];cat.position.copy(B(r[0],r[1],r[2]+(r[3]?-.15:0)));cat.rotation.y=R(0,6.28);
    bubble.position.copy(cat.position).add(new THREE.Vector3(2.2,3.4,0))};
  life.cat=cat;let foundAt=-99;life.findCat=()=>{if(life.t-foundAt>5)foundAt=life.t};
  const bubbleTex=(()=>{const c=document.createElement('canvas');c.width=512;c.height=160;const x=c.getContext('2d');x.fillStyle='rgba(255,252,244,.96)';
    x.beginPath();x.roundRect(8,8,496,112,40);x.fill();x.beginPath();x.moveTo(90,118);x.lineTo(70,156);x.lineTo(130,118);x.fill();
    x.fillStyle='#22313f';x.font='600 46px Manrope, sans-serif';x.textAlign='center';x.fillText('Мяу! Нашёл меня!',256,80);return new THREE.CanvasTexture(c)})();
  const bubble=new THREE.Sprite(new THREE.SpriteMaterial({map:bubbleTex,transparent:true,depthWrite:false,opacity:0}));bubble.scale.set(9,2.8,1);
  scene.add(bubble);catHome();
  // laundry on a line along the wall beside the white staircase by the clock tower; it is taken in at night
  const laundry=new THREE.Group(),LC=['#ffffff','#e9503f','#2f7fc9','#ffd45c','#f2a7c3','#7cc4b2','#ffffff'];
  const la=B(-24.5,33,13.6),lb=B(-17.5,33,13.6);
  laundry.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([la,lb]),new THREE.LineBasicMaterial({color:'#555'})));
  const cloths=LC.map((c,i)=>{const w=R(.45,.8),h=R(.55,.95),g=new THREE.PlaneGeometry(w,h);g.translate(0,-h/2,0);
    const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:c,roughness:.9,side:THREE.DoubleSide}));m.position.copy(la).lerp(lb,(i+.6)/(LC.length+.2));m.castShadow=true;laundry.add(m);return m});
  // and laundry hung over the rails of balconies all over the town (a different choice of balconies on every visit)
  const BALS=(world.bals||[]).filter(b=>b[0]>-90&&b[0]<150&&b[1]>-5&&b[1]<150).sort(()=>Math.random()-.5).slice(0,34);
  for(const [x,y,zb,fa,hw] of BALS){const ux=Math.cos(fa),uy=Math.sin(fa),n=2+Math.floor(Math.random()*3);
    for(let i=0;i<n;i++){const u=(-.8+1.6*(i+.5)/n)*hw*.85,w=R(.5,.85),h=R(.6,1.1),g=new THREE.PlaneGeometry(w,h);g.translate(0,-h/2+.04,0);
      const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:LC[Math.floor(Math.random()*LC.length)],roughness:.9,side:THREE.DoubleSide}));
      m.position.copy(B(x+ux*u+uy*.1,y+uy*u-ux*.1,zb+1.0));m.rotation.y=fa;m.castShadow=true;laundry.add(m);cloths.push(m)}}
  scene.add(laundry);
  // people on the beach: two throw a ball to each other, three run along the water
  const person=(c)=>{const g=new THREE.Group(),m=std(c),sk=std('#c98f6c');const b=new THREE.Mesh(new THREE.CapsuleGeometry(.22,.75,3,8),m);b.position.y=.7;
    const h=new THREE.Mesh(new THREE.SphereGeometry(.17,10,8),sk);h.position.y=1.45;g.add(b,h);g.traverse(o=>o.castShadow=true);g.scale.setScalar(1.15);scene.add(g);return g};
  const P1=B(6,-36,0),P2=B(16,-40,0);P1.y=ground(6,-36);P2.y=ground(16,-40);
  const pa=person('#e9503f'),pb=person('#2f7fc9');pa.position.copy(P1);pb.position.copy(P2);
  const ball=new THREE.Mesh(new THREE.SphereGeometry(.22,12,10),std('#ffe14d'));ball.castShadow=true;scene.add(ball);
  const runners=[['#ffffff',-14,-43,30,-46,3.2],['#ffd45c',34,-47,-8,-44,2.6],['#7cc4b2',-4,-42,22,-46,3.6]].map(([c,x0,y0,x1,y1,v])=>{const g=person(c);const a=B(x0,y0,0),b=B(x1,y1,0);a.y=ground(x0,y0);b.y=ground(x1,y1);return {g,a,b,v,L:a.distanceTo(b),s:Math.random()}});
  let dotN=-1;
  life.update=(dt,t,camera)=>{life.t=t;const n=life.night;
    dotMat.opacity=n>.36?1:0;if(n!==dotN){dotN=n;const a=dg.attributes.color.array;for(let i=0;i<dp.length/3;i++){const h=Math.sin(i*127.1)*43758.5,th=.38+.42*(h-Math.floor(h)),k=Math.min(1,Math.max(0,(n-th)/.04));for(let j=0;j<3;j++)a[i*3+j]=dc[i*3+j]*k}dg.attributes.color.needsUpdate=true}      // the lamps come on one after another
    for(const [m,k] of glowMats)m.emissiveIntensity=k*Math.min(1,n*1.6);
    // the cat speaks now and then; laundry sways and goes in at night; the ball flies between the two players; runners go back and forth
    const bph=t-foundAt;bubble.material.opacity=bph<4?Math.min(1,bph*3,(4-bph)*3):0;if(bph>=4&&bph<4+dt*1.5)catHome();tail.rotation.x=.9+Math.sin(t*2.2)*.35;
    laundry.visible=n<.5;cloths.forEach((m,i)=>m.rotation.x=Math.sin(t*1.7+i*.9)*.25+.1);
    const bt=(t%2.4)/2.4,fw=Math.floor(t/2.4)%2===0,from=fw?pa:pb,to=fw?pb:pa;ball.position.copy(from.position).lerp(to.position,bt).add(new THREE.Vector3(0,2+5*bt*(1-bt)*1.6,0));
    pa.lookAt(pb.position.x,pa.position.y,pb.position.z);pb.lookAt(pa.position.x,pb.position.y,pa.position.z);
    for(const r of runners){r.s+=r.v*dt/r.L;const ph=r.s%2,k=ph<1?ph:2-ph;r.g.position.copy(r.a).lerp(r.b,k);r.g.position.y+=Math.abs(Math.sin(t*9+r.L))*.18;const tgt=ph<1?r.b:r.a;r.g.lookAt(tgt.x,r.g.position.y,tgt.z)}
    const showDay=n<.5;pa.visible=pb.visible=ball.visible=showDay;for(const r of runners)r.g.visible=showDay;
    events.update(dt,n,camera);traffic.update(dt,n);
    // boats go back and forth along their courses and rock on the swell
    for(const o of boats){o.s+=o.v*dt/o.len;const ph=o.s%2,fw=ph<1,k=fw?ph:2-ph;const p=o.a.clone().lerp(o.b,k),d=(fw?o.b.clone().sub(o.a):o.a.clone().sub(o.b)).normalize();
      o.g.position.copy(p).setY(Math.sin(t*1.3+o.len)*.25);o.g.rotation.set(Math.sin(t*1.1+o.len)*.03,Math.atan2(-d.z,d.x),Math.sin(t*.9)*.02)}
    raft.position.y=Math.sin(t*1.1)*.2;raft.rotation.z=Math.sin(t*1.1)*.04;
    life.star.update(dt,t,n,camera);
    life.fw.update(t,n,camera);
    wakeMat.opacity=.6*(1-n*.7);
  };
  return life}
