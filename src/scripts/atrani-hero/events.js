// GENERATED copy of docs/concepts/previews/atrani-newyear-live/3d/events.js (see scene.js).
// The little scenes that catch the eye, one at a time: 1 the bus meets a car on the bend under the church, 2 a gull robs the
// pizza, 3 the three-wheeler loses a big lemon at the zebra and a dog goes after it, 4 a jump from the rocks (by night a
// fishing boat with a lamp), 5 a tap on the bell tower. Cut-paper shapes, figures about 1.5 to 2 times real size so that
// they read from the final view; on a phone held upright the small actors grow further (big()). Debug: ?ev=1..5 starts a scene as soon as the town is there.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const FIRST=21,GAP=[15,18];          // seconds of flight before the first scene, and between the starts of two scenes
const TOWER={x:78.5,y:29.5};         // the bell tower (Blender metres): its upper tier has eight openings at 2.9 m, z 46.4-49
const SPOT=[36,-11,2.2];             // the man with the pizza: open sand on the beach, inside both final frames
const ZEBRA=[28.6,9.4];              // the crossing below the houses, inside both final frames
const BEND=[48,-3];                  // where the bus meets the car
const ROCKS=[[74,-24,2.35],[77,-24,2.2],[80,-24,1.7],[84,-24,2.95],[87.5,-24.3,2.35]];    // the run over the rocks under the tower
const DIVE=[96,-27,-.2];
// an upright phone does not see that far to the east: there the jump is from the rocks by the big arch into a tide pool at their foot
const ROCKS_TALL=[[53,-8.4,4.2],[50,-8.6,4.6],[48,-7.6,5.4],[46,-8,5.2],[45,-8.6,4.8]];
const POOL=[47.2,-12,2.45];

const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x;
const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const lerp=(a,b,k)=>a+(b-a)*k;
const span=(t,a,b)=>clamp((t-a)/(b-a));
const pop=k=>{k=clamp(k);return k<=0?.001:1+2.2*Math.pow(k-1,3)+1.2*Math.pow(k-1,2)};   // a pop-up card: a small overshoot
const B=(o,x,y,z)=>o.position.set(x,z,-y);

// ---------------------------------------------------------------- cut paper: many shapes glued into one mesh with its own colours
const C=new THREE.Color();
function glue(parts){const list=parts.map(([g,c,x=0,y=0,z=0,rx=0,ry=0,rz=0])=>{const q=g.index?g.toNonIndexed():g.clone();q.deleteAttribute('uv');
    if(rx)q.rotateX(rx);if(ry)q.rotateY(ry);if(rz)q.rotateZ(rz);q.translate(x,y,z);const n=q.attributes.position.count,a=new Float32Array(n*3);C.set(c);for(let i=0;i<n;i++){a[i*3]=C.r;a[i*3+1]=C.g;a[i*3+2]=C.b}
    q.setAttribute('color',new THREE.BufferAttribute(a,3));q.computeVertexNormals();return q});return mergeGeometries(list)}
const box=(w,h,d)=>new THREE.BoxGeometry(w,h,d);
const cyl=(a,b,h,n=8)=>new THREE.CylinderGeometry(a,b,h,n);
const ball=(r,d=0)=>new THREE.IcosahedronGeometry(r,d);
const squash=(g,x,y,z)=>g.scale(x,y,z);
const tri=(a,b,c)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([...a,...b,...c],3));g.computeVertexNormals();return g};

export function makeEvents(scene,traffic,{lite,glowMats=[]}){
  const sim=traffic.sim,main=sim.road('main');
  const paper=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92,flatShading:true,side:THREE.DoubleSide});
  // by night the actors keep a little of their own colour, as if the town's lamps reached them
  const lift={value:0};paper.onBeforeCompile=sh=>{sh.uniforms.lift=lift;sh.fragmentShader='uniform float lift;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*lift;')};
  const shadows=[];
  // how much an actor grows: an upright phone sees everything at about half the size
  let cam=null;const big=(phone,wide=1.25)=>cam&&cam.aspect<.8?phone:wide;
  const mesh=(parts,parent,cast=true)=>{const m=new THREE.Mesh(glue(parts),paper);if(cast){shadows.push(m);m.castShadow=true}(parent||scene).add(m);return m};
  const actor=()=>{const g=new THREE.Group();g.visible=false;scene.add(g);return g};

  // a figure: legs, body, head; the right arm is its own part so that it can wave
  function figure(shirt,legs,hair){const g=actor(),skin='#d9a27c';
    mesh([[box(.3,1.2,.34),legs,0,.6,.24],[box(.3,1.2,.34),legs,0,.6,-.24],[box(.62,1.15,.95),shirt,0,1.75,0],[ball(.42,1),skin,0,2.72,0],
      [squash(ball(.45,0),1,.6,1),hair,-.05,2.98,0]],g);
    [g.arm,g.arm2]=[-1,1].map(side=>{const a=new THREE.Group();a.position.set(0,2.2,side*.62);g.add(a);mesh([[box(.3,1.3,.3),shirt,0,-.55,0],[ball(.27),skin,0,-1.3,0]],a);return a});
    return g}

  // ---------------- the pizza man, the gull and the slice
  const man=figure('#c4473a','#2f4a6d','#2a1d16');
  const slice=()=>[[tri([0,0,0],[1.05,0,.42],[1.05,0,-.42]),'#f3b23c'],[box(.18,.12,.9),'#d9883a',1.08,0,0],[cyl(.13,.13,.05,6),'#c0392b',.72,.05,.08],[cyl(.11,.11,.05,6),'#c0392b',.42,.05,-.05]];
  const cardbox=new THREE.Group();cardbox.position.set(1.3,1.65,0);man.add(cardbox);
  mesh([[box(1.5,.16,1.5),'#f7f3ea'],[box(.12,.75,1.5),'#e9e1d0',-.78,.38,0,0,0,.45],[cyl(.66,.66,.08,10),'#eebc5a',0,.12,0],[cyl(.13,.13,.04,6),'#c0392b',.25,.18,.2],[cyl(.13,.13,.04,6),'#c0392b',-.28,.18,-.12],[cyl(.11,.11,.04,6),'#c0392b',.05,.18,-.34]],cardbox);
  const under=new THREE.Mesh(new THREE.CircleGeometry(1,20).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial({color:'#1a1420',transparent:true,opacity:.3,depthWrite:false}));under.visible=false;scene.add(under);
  const taken=mesh(slice(),cardbox);taken.position.set(-1.0,.24,0);taken.scale.setScalar(1.25);
  const gull=actor();
  mesh([[squash(ball(.62,1),1.9,.8,.85),'#f6f4ee'],[ball(.4,1),'#f6f4ee',1.12,.35,0],[cyl(0,.14,.6,5),'#f2a93b',1.68,.3,0,0,0,-Math.PI/2],[ball(.07),'#1c1c1c',1.34,.5,.3],[ball(.07),'#1c1c1c',1.34,.5,-.3],
    [tri([-.9,.05,0],[-2,.2,.55],[-2,.2,-.55]),'#cfd4da']],gull);
  const wing=side=>{const w=new THREE.Group();w.position.set(.1,.2,side*.4);gull.add(w);
    mesh([[tri([.6,0,0],[-.55,0,0],[.05,0,side*1.5]),'#d5dae0'],[tri([-.55,0,0],[-.6,0,side*1.45],[.05,0,side*1.5]),'#8d99a8'],[tri([.05,0,side*1.5],[-.6,0,side*1.45],[-.75,0,side*2.35]),'#3d434c']],w);return w};
  const wings=[wing(1),wing(-1)];
  const beakSlice=mesh(slice(),gull);beakSlice.scale.setScalar(1.2);beakSlice.position.set(1.75,.02,0);beakSlice.rotation.z=-.25;

  // ---------------- the dog and the big lemon
  const dog=actor(),FUR='#a8703f',DARK='#5d3b22';
  mesh([[squash(ball(.5,1),1.7,1,.95),FUR,0,1.02,0],[ball(.42,1),FUR,.95,1.55,0],[box(.45,.28,.34),'#e8d3b0',1.33,1.46,0],[ball(.1),'#1c1c1c',1.58,1.52,0],[ball(.07),'#1c1c1c',1.24,1.75,.22],[ball(.07),'#1c1c1c',1.24,1.75,-.22],
    [tri([.7,1.9,.3],[1.05,1.85,.36],[.66,1.25,.55]),DARK],[tri([.7,1.9,-.3],[1.05,1.85,-.36],[.66,1.25,-.55]),DARK],[box(.14,.14,.14),'#d9413a',.78,1.2,0]],dog);
  const legs=[[.55,.28],[.55,-.28],[-.55,.28],[-.55,-.28]].map(([x,z])=>{const l=new THREE.Group();l.position.set(x,.8,z);dog.add(l);mesh([[box(.2,.82,.2),FUR,0,-.4,0]],l);return l});
  const tail=new THREE.Group();tail.position.set(-.8,1.25,0);dog.add(tail);mesh([[cyl(.05,.13,.8,5),DARK,-.25,.3,0,0,0,.7]],tail);
  const lemon=actor();mesh([[squash(ball(.62,1),1.25,1,1),'#ffd814'],[cyl(.0,.2,.22,6),'#e8b90c',.82,0,0,0,0,-Math.PI/2],[cyl(.0,.2,.22,6),'#e8b90c',-.82,0,0,0,0,Math.PI/2],[tri([.55,.45,0],[1.05,.8,.22],[1.15,.55,-.2]),'#4f8a3a']],lemon);

  // ---------------- the three-wheeler with its yellow crates: a member of the traffic all the time
  const ape=sim.list.find(v=>v.kind==='ape');
  {const G='#5fa58a',W='#2a2b30',Y='#f2bd1d',Yd='#c8940f',parts=[
      [box(1.0,1.05,1.3),G,.95,.95,0],[box(.86,.6,1.24),'#eef3ee',.88,1.77,0],[box(.06,.46,1.06),'#2b4152',1.33,1.78,0],[box(.56,.4,1.28),'#2b4152',.9,1.77,0],[box(1.0,.1,1.34),G,.9,2.12,0],
      [box(.3,.62,.9),G,1.52,.75,0],[ball(.12),'#fff3c4',1.7,.95,0],[box(2.0,.16,1.5),'#8a6a45',-.6,.72,0],[box(2.0,.3,.08),G,-.6,.95,.73],[box(2.0,.3,.08),G,-.6,.95,-.73]];
    for(const [x,z,r] of [[1.45,0,.34],[-1.05,.72,.37],[-1.05,-.72,.37]])parts.push([cyl(r,r,.26,10),W,x,r,z,Math.PI/2],[cyl(r*.45,r*.45,.3,8),'#cfd2d6',x,r,z,Math.PI/2]);
    // a leaning tower of crates, lemons heaped on top
    const crate=(x,y,z,a)=>{parts.push([box(.86,.46,.66),Y,x,y,z,0,a],[box(.9,.07,.7),Yd,x,y+.06,z,0,a],[box(.9,.07,.7),Yd,x,y-.13,z,0,a])};
    crate(-.14,1.05,.34,.05);crate(-.14,1.05,-.34,-.04);crate(-1.08,1.05,.34,-.06);crate(-1.08,1.05,-.34,.04);crate(-.38,1.54,0,.18);crate(-1.14,1.54,.05,-.15);crate(-.72,2.03,0,.3);
    for(const [x,y,z] of [[-.9,2.36,.1],[-.6,2.38,-.14],[-.5,2.34,.18],[-.76,2.52,0],[-.05,1.86,.12],[-1.35,1.86,-.1],[.0,1.36,.45],[-1.3,1.36,-.45]])parts.push([squash(ball(.17),1.25,1,1),'#ffe21f',x,y,z]);
    ape.mesh=mesh(parts);ape.mesh.matrixAutoUpdate=false}

  // ---------------- paper puffs and splash drops: one instanced batch of white crumbs
  const NP=44,puffs=new THREE.InstancedMesh(ball(1,0),new THREE.MeshStandardMaterial({color:'#f6f3ec',roughness:1,flatShading:true}),NP);puffs.frustumCulled=false;puffs.visible=false;scene.add(puffs);
  const PP=Array.from({length:NP},()=>({x:0,y:0,z:0,vx:0,vy:0,vz:0,age:9,life:1,size:0,g:0}));let pn=0,alive=0;
  const M=new THREE.Matrix4(),Q=new THREE.Quaternion(),P=new THREE.Vector3(),S=new THREE.Vector3(),E=new THREE.Euler(),AX=new THREE.Vector3();
  function puff(x,y,z,vx,vy,vz,size,life,g=0){const p=PP[pn++%NP];p.x=x;p.y=y;p.z=z;p.vx=vx;p.vy=vy;p.vz=vz;p.size=size;p.life=life;p.age=0;p.g=g}
  const R=(a,b)=>a+Math.random()*(b-a);
  function movePuffs(dt){alive=0;for(let i=0;i<NP;i++){const p=PP[i];let k=0;
      if(p.age<p.life){alive++;p.age+=dt;p.vz-=p.g*dt;const d=1-Math.min(.9,(p.g?0:2.2)*dt);p.vx*=d;p.vy*=d;p.vz*=d;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
        const a=p.age/p.life;k=p.size*Math.min(1,a*6)*(1-a*a)}
      Q.setFromEuler(E.set(i,i*2+p.age,0));P.set(p.x,p.z,-p.y);S.setScalar(Math.max(.001,k));puffs.setMatrixAt(i,M.compose(P,Q,S))}
    puffs.visible=alive>0;if(alive)puffs.instanceMatrix.needsUpdate=true}

  // ---------------- the jumper, the splash ring, the night fisherman
  const boy=figure('#e8573f','#2b5f9e','#5a3418');
  const ring=mesh([[new THREE.TorusGeometry(1,.26,4,24),'#ffffff',0,0,0,Math.PI/2]],null,false);ring.visible=false;
  const ring2=new THREE.Mesh(ring.geometry,paper);ring2.visible=false;scene.add(ring2);
  const fisher=actor();
  const hullShape=new THREE.Shape([[3.4,0],[1.6,1.25],[-2.6,1.1],[-2.9,0],[-2.6,-1.1],[1.6,-1.25]].map(p=>new THREE.Vector2(...p)));
  const hull=new THREE.ExtrudeGeometry(hullShape,{depth:.85,bevelEnabled:false}).rotateX(Math.PI/2);
  mesh([[hull,'#2f7fc9',0,.95,0],[box(5.4,.12,1.9),'#d9c6a0',-.1,1.0,0],[box(6,.18,2.56),'#f4f1ea',.2,.62,0],[box(.5,1.0,.7),'#f0b429',-1.0,1.55,0],[ball(.33,1),'#d9a27c',-1.0,2.38,0],[cyl(.45,.55,.16,8),'#3c4a3a',-1.0,2.66,0],
    [cyl(.035,.035,3.4,4),'#6b4a2a',.4,2.6,0,0,0,-1.0],[cyl(.012,.012,2.6,3),'#e8e4d8',1.83,2.2,0],[cyl(.05,.05,1.7,5),'#6b4a2a',2.3,1.85,0]],fisher);
  const lampMat=new THREE.MeshStandardMaterial({color:'#ffd98a',emissive:'#ffb338',emissiveIntensity:5,roughness:.6});
  const lamp=new THREE.Mesh(ball(.42,1),lampMat);lamp.position.set(2.3,2.95,0);fisher.add(lamp);
  const glow=new THREE.Mesh(new THREE.CircleGeometry(1,24).rotateX(-Math.PI/2),new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:'varying vec2 v;void main(){v=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v;void main(){float a=1.-smoothstep(0.,1.,length(v));gl_FragColor=vec4(vec3(1.,.62,.24)*a*a*.8,1.);}'}));
  glow.position.set(2.3,.12,0);glow.scale.setScalar(6);fisher.add(glow);

  // ---------------- the bells (always there) and the paper pigeons
  const bellGeo=glue([[new THREE.LatheGeometry([[.48,-1.5],[.4,-1.35],[.3,-1.05],[.26,-.6],[.16,-.42],[0,-.38]].map(p=>new THREE.Vector2(...p)),10),'#c08a35'],[cyl(.04,.04,.4,4),'#4a3520',0,-.2,0],[ball(.12),'#4a3520',0,-1.5,0]]);
  const bells=new THREE.InstancedMesh(bellGeo,paper,8);bells.frustumCulled=false;scene.add(bells);
  const AT=Array.from({length:8},(_,i)=>{const a=i*Math.PI/4;return {a,x:TOWER.x+Math.cos(a)*3.02,y:TOWER.y+Math.sin(a)*3.02}});
  let ringT=-1,ringAge=0;
  function setBells(){AT.forEach((b,i)=>{const sw=ringT<0?0:Math.sin(ringAge*7.5+i*1.3)*.75*Math.exp(-ringAge*.55)*span(ringAge,0,.25);
      AX.set(-Math.sin(b.a),0,-Math.cos(b.a));Q.setFromAxisAngle(AX,sw);P.set(b.x,48.75,-b.y);S.setScalar(1);bells.setMatrixAt(i,M.compose(P,Q,S))});bells.instanceMatrix.needsUpdate=true}
  setBells();
  const NB=44,birdGeo=glue([[squash(ball(.26),2.1,.8,.8),'#f4f1ea'],[tri([.4,0,.1],[-.45,0,.1],[-.15,.6,1.25]),'#8b95a8'],[tri([.4,0,-.1],[-.45,0,-.1],[-.15,.6,-1.25]),'#8b95a8'],[tri([-.45,0,0],[-.95,0,.3],[-.95,0,-.3]),'#4b5263'],[ball(.15),'#c9ced6',.58,.12,0]]);
  const birds=new THREE.InstancedMesh(birdGeo,paper,NB);birds.frustumCulled=false;birds.visible=false;scene.add(birds);
  const BR=Array.from({length:NB},(_,i)=>({o:i%8,delay:(i%7)*.08+Math.random()*.25,r:R(9,14),h:R(-1,6),ph:R(-.55,.55),f:R(13,18)}));
  let flockT=-1;
  function birdAt(b,t,out){const d=AT[b.o],k=ease(span(t,0,1.4))*(1-ease(span(t,5.6,7.2))),a=d.a+b.ph*k+ease(span(t,.4,6.6))*Math.PI*2;
    const r=lerp(3,b.r*big(1.2,1),k);out.set(TOWER.x+Math.cos(a)*r,47.6+(3+b.h)*k+Math.sin(t*3+b.f)*.4*k,-(TOWER.y+Math.sin(a)*r));return out}
  const P2=new THREE.Vector3();
  function moveBirds(dt){if(flockT<0)return;flockT+=dt;if(flockT>7.6){flockT=-1;birds.visible=false;return}birds.visible=true;
    BR.forEach((b,i)=>{const t=flockT-b.delay;birdAt(b,Math.max(0,t),P);birdAt(b,Math.max(0,t)+.05,P2);
      Q.setFromEuler(E.set(0,Math.atan2(-(P2.z-P.z),P2.x-P.x),clamp((P2.y-P.y)*6,-.6,.6),'YZX'));
      const k=t<=0?.001:Math.max(.001,span(t,0,.35)*(1-span(t,6.6,7.3)))*big(2.3,1.8);S.set(k,k*Math.sin(flockT*b.f+i),k);birds.setMatrixAt(i,M.compose(P,Q,S))});
    birds.instanceMatrix.needsUpdate=true}

  // ---------------------------------------------------------------- helpers for the two scenes on the road
  const ahead=(v,s)=>{let d=s-v.s;const L=v.road.L;if(d<-L/2)d+=L;if(d>L/2)d-=L;return d};   // metres from a vehicle to a station, forwards
  // for the debug switch only: slide all the traffic of one direction so that v arrives at station s, the gaps stay as they were
  const slide=(v,s)=>{const k=s-v.s,L=v.road.L;for(const o of sim.list)if(o.road===v.road&&o.d===v.d){o.s=((o.s+k)%L+L)%L;o.lat=sim.own(o,o.s);o.slope=0;o.latGoal=null;sim.pose(o)}};
  const release=v=>{if(!v)return;v.busy=false;v.manual=false;v.stop=Infinity;v.reserve=0;if(v.latGoal!==null)v.latGoal='own'};
  const PT={x:0,y:0,z:0,tx:0,ty:0};

  // to have a vehicle at a station about tl seconds from now: a little faster or slower, never a jump
  const steer=(v,s,tl)=>{const L=v.road.L,base=v.base??(v.base=v.v0),d=((s-v.s)%L+L)%L;let best=base,err=1e9;
    if(tl<2)return;for(let m=0;m<3;m++){const w=(d+m*L)/tl,c=clamp(w,4.5,9.5),e=Math.abs(c-w)*8+Math.abs(c-base)*.3;if(e<err){err=e;best=c}}v.v0=best};

  // ---------------------------------------------------------------- 1. the bus and the car
  const bus=sim.list.find(v=>v.kind==='bus');
  const bang=()=>mesh([[box(1.3,3.0,.18),'#fff4dd',0,2.0,0],[box(1.3,1.1,.18),'#fff4dd',0,-.35,0],[box(.7,2.4,.34),'#e2381f',0,2.0,0],[box(.7,.65,.34),'#e2381f',0,-.35,0]],null,false);
  const marks=[bang(),bang()];marks.forEach(m=>m.visible=false);
  const shout=(t)=>{marks.forEach((m,i)=>{const v=i?meet.car:bus,at=i?.75:.3,k=t<at?0:pop((t-at)/.3)*(1-ease(span(t,3.6,4)));m.visible=k>.01;if(!m.visible)return;
    const c=Math.cos(v.yaw),sn=Math.sin(v.yaw),f=i?0:v.K.len*.3,s=big(2.4,1.8)*k;B(m,v.x+c*f,v.y+sn*f,v.z+(i?3.4:4.8)+s*.6+Math.abs(Math.sin(t*9+i))*.35);
    m.scale.setScalar(s);if(cam)m.rotation.set(0,Math.atan2(cam.position.x-m.position.x,cam.position.z-m.position.z),Math.sin(t*14+i*2)*.12)})};
  const meet={car:null,phase:0,t:0,sb:0,from:0,
    steer(tl){const sb=sim.stationNear(main,bus.d,...BEND),sc=main.L-sb;steer(bus,sb-30,tl);
      // and one oncoming car, timed by when the bus will really be there: the one that needs the least hurrying
      const db=ahead(bus,sb);tl=db>8&&db<48?Math.max(3,(db-24)/Math.max(3,bus.v)):((sb-24-bus.s)%main.L+main.L)%main.L/Math.max(3,bus.v0);
      if(!this.pick){let e=1e9;for(const c of sim.list)if(c.road===main&&c.d!==bus.d&&c.kind==='car'){const w=((sc-25-c.s)%main.L+main.L)%main.L/Math.max(8,tl),x=Math.abs(w-(c.base??c.v0));if(x<e){e=x;this.pick=c}}}
      if(this.pick){const c=this.pick,k=ahead(c,sc);if(db>8&&db<48)c.v0=clamp((k-24)/Math.max(3,(db-24)/Math.max(3,bus.v)+3),4.5,9.5);else steer(c,sc-24,tl)}},
    eta(){const d=ahead(bus,sim.stationNear(main,bus.d,...BEND));return d<9?99:Math.max(0,d-44)/Math.max(3,bus.v)},
    calm(){for(const v of [bus,this.pick])if(v&&v.base)v.v0=v.base;this.pick=null},
    start(forced){const sb=sim.stationNear(main,bus.d,...BEND),sc=main.L-sb;
      const cars=sim.list.filter(v=>v.road===main&&v.d!==bus.d&&v.kind==='car');
      let car;
      if(forced){slide(bus,sb-20);car=cars[0];slide(car,sc-16);
        let n=0;for(const o of sim.list){if(o===car||o.road!==main||o.d!==car.d)continue;const k=ahead(o,sc);if(k>-50&&k<12){o.s=((sc-55-14*n++)%main.L+main.L)%main.L;o.lat=sim.own(o,o.s);o.slope=0;o.latGoal=null;sim.pose(o)}}}
      else{const d=ahead(bus,sb);if(d<9||d>52)return false;
        car=cars.filter(c=>{const k=ahead(c,sc);return k>7&&k<76}).sort((a,b)=>ahead(a,sc)-ahead(b,sc))[0];if(!car)return false;
        // the road at the bend must be theirs: nobody else just there, and room behind the car to back into
        for(const o of sim.list){if(o===car||o===bus||o.road!==main)continue;
          if(o.d===car.d){const k=ahead(o,sc);if(k>-9&&k<ahead(car,sc))return false;const back=car.s-o.s;if(back>0&&back<16)return false}
          else{const k=ahead(o,sb);if(k>-16&&k<(forced?6:d+2))return false}}}
      this.car=car;this.sb=sb;this.sc=sc;this.phase=0;this.t=0;
      bus.busy=car.busy=true;bus.stop=sb+.3;car.stop=sc-1.9;bus.lat=sim.own(bus,bus.s);car.lat=sim.own(car,car.s);car.reserve=9;return true},
    tick(dt){const car=this.car;this.t+=dt;
      // the car pulls into the bus's path on its last metres; the bus keeps its own lane, its overhang needs it
      if(this.phase===0){if(car.latGoal===null&&ahead(car,this.sc)<11)car.latGoal=clamp(-sim.own(bus,this.sb),-1,1);
        if((bus.v<.08&&car.v<.08)||this.t>20){this.phase=1;this.t=0;bus.v=car.v=0;bus.manual=car.manual=true}}
      else if(this.phase===1){                                   // nose to nose; two angry toots
        for(const at of [.5,1.15])if(this.t>=at&&this.t-dt<at){const c=Math.cos(bus.yaw),s=Math.sin(bus.yaw),x=bus.x+c*4.6,y=bus.y+s*4.6;for(let i=0;i<7;i++)puff(x+R(-.3,.3),y+R(-.3,.3),bus.z+3+R(-.2,.3),c*R(1,4)+R(-2.5,2.5),s*R(1,4)+R(-2.5,2.5),R(1,4),R(.7,1.25)*big(1.6,1.15),R(.9,1.4))}
        if(this.t>.5&&this.t<1.7)bus.tilt=Math.sin(this.t*34)*.014;
        if(this.t>1.9){this.phase=2;this.t=0;this.from=0;car.latGoal='own'}}
      if(this.phase===1||this.phase===2)shout(this.phase===1?this.t:this.t+1.9);
      else marks[0].visible=marks[1].visible=false;
      if(this.phase===2){                                        // the car gives in: back in small jerks
        const j=Math.floor(this.t/1.0),k=this.t-j,want=2.3*Math.min(3,j+ease(k/.55));sim.advance(car,-(want-this.from));this.from=want;sim.pose(car);
        car.tilt=(k<.55?Math.sin(k/.55*Math.PI*2)*.035:0);
        if(this.t>3.1){this.phase=3;this.t=0;car.tilt=0;bus.tilt=0}}
      else if(this.phase===3){if(this.t>.5){this.phase=4;this.t=0;bus.manual=false;bus.stop=Infinity;bus.latGoal='own'}}
      else if(this.phase===4){                                   // the bus goes by, then the car may move again
        if(ahead(bus,main.L-(car.s-car.K.len/2))<-bus.K.len/2-1||this.t>14){release(car);release(bus);return true}}
      return false},
    stop(){marks[0].visible=marks[1].visible=false;release(this.car);release(bus)}};

  // ---------------------------------------------------------------- 2. the gull and the pizza
  const curve=(pts)=>new THREE.CatmullRomCurve3(pts.map(([x,y,z])=>new THREE.Vector3(x,z,-y)),false,'centripetal');
  const YAW=Math.PI*1.25;          // the man faces south-west, the viewer
  let come,away,boxAt,ms=1;
  const leave=curve([[78.5,29.5,57.1],[84,22,62],[96,0,60],[130,-50,52]]);
  const paths=()=>{ms=1.22*big(1.75,1.3);                          // the box in his hands moves with his size
    boxAt=[SPOT[0]+Math.cos(YAW)*1.3*ms,SPOT[1]+Math.sin(YAW)*1.3*ms,SPOT[2]+1.65*ms];
    const [x,y,z]=boxAt;
    come=curve([[x+34,y-40,30],[x+22,y-24,18],[x+9,y-9,z+6],[x+1.1,y+.6,z+1]]);
    away=curve([[x+1.1,y+.6,z+1],[x-2,y-5,z+7],[x+12,y+2,24],[62,8,46],[74,24,60],[78.5,29.5,57.1]])};
  const fly=(c,k,dt,flap,glide=0)=>{c.getPoint(clamp(k),P);gull.position.copy(P);c.getTangent(clamp(k,0,.999),P2);gull.rotation.set(0,Math.atan2(-P2.z,P2.x),clamp(P2.y,-.8,.8)*.8,'YZX');
    const a=glide?.12:Math.sin(flap)*.75;wings[0].rotation.x=-a;wings[1].rotation.x=a};
  const pizza={t:0,
    start(){this.t=0;paths();man.visible=under.visible=true;B(man,...SPOT);man.rotation.set(0,YAW,0);B(under,SPOT[0],SPOT[1],SPOT[2]+.12);man.arm.rotation.set(0,0,.9);man.arm2.rotation.set(0,0,.9);cardbox.position.y=1.65;cardbox.rotation.z=0;taken.visible=true;beakSlice.visible=false;gull.visible=false;return true},
    tick(dt){const t=this.t+=dt;man.scale.setScalar(ms*pop(t/.5)*(1-ease(span(t,10.6,11.1))));under.scale.setScalar(man.scale.x*.9);
      man.rotation.z=0;B(man,...SPOT);
      if(t>1&&t<4){gull.visible=true;const k=span(t,1,4);fly(come,k*k*.35+k*.65,dt,t*11,k>.7);gull.scale.setScalar(pop((t-1)/.4)*1.5*big(1.7,1.3));man.rotation.z=.18*ease(span(t,2.2,3))}
      if(t>=4&&t-dt<4){taken.visible=false;beakSlice.visible=true;for(let i=0;i<5;i++)puff(boxAt[0]+R(-.5,.5),boxAt[1]+R(-.5,.5),boxAt[2]+.3,R(-3,3),R(-3,3),R(1,4),R(.15,.3),R(.6,.9))}
      if(t>=4&&t<7.6){const k=span(t,4,7.6);fly(away,ease(k)*.6+k*.4,dt,t*10)}
      // he jumps, drops the box and shakes both fists over his head after the thief
      const up=ease(span(t,4.1,4.6))*(1-ease(span(t,10,10.5))),shake=Math.sin(t*19)*up;
      if(t>4&&t<4.9)man.position.y+=Math.sin(span(t,4,4.9)*Math.PI)*1.2*ms;
      if(t>=4.9&&t<10)man.position.y+=Math.abs(Math.sin(t*9.5))*.3*ms;
      man.arm.rotation.set(2.55*up+shake*.4,0,.9*(1-up)+shake*.25);man.arm2.rotation.set(-2.55*up+shake*.4,0,.9*(1-up)-shake*.25);
      const drop=ease(span(t,4.2,4.8));cardbox.position.y=lerp(1.65,.12,drop);cardbox.position.x=lerp(1.3,1.7,drop);
      if(t>=7.6&&t<10.4){gull.position.set(78.5,57.25+Math.max(0,Math.sin(t*9))*.12,-29.5);gull.rotation.set(0,Math.PI*1.25,-.3*Math.max(0,Math.sin(t*7)),'YZX');wings[0].rotation.x=-.05;wings[1].rotation.x=.05;beakSlice.visible=t<9.6}
      if(t>=10.4){const k=span(t,10.4,13);fly(leave,k,dt,t*9);gull.scale.setScalar(1.5*big(1.7,1.3)*(1-ease(span(k,.6,1))))}
      return t>13},
    stop(){man.visible=gull.visible=under.visible=false}};

  // ---------------------------------------------------------------- 3. the big lemon
  const zone={road:main,u0:0,u1:0,exempt:ape};
  const fruit={phase:0,t:0,
    steer(tl){steer(ape,sim.stationNear(main,ape.d,...ZEBRA)-20,tl)},
    eta(){const d=ahead(ape,sim.stationNear(main,ape.d,...ZEBRA));return d<5?99:Math.max(0,d-36)/Math.max(3,ape.v)},
    calm(){if(ape.base)ape.v0=ape.base},
    start(forced){const zs=sim.stationNear(main,ape.d,...ZEBRA);if(forced)slide(ape,zs-9);
      else{const d=ahead(ape,zs);if(d<5||d>38)return false}
      const u=sim.u({d:ape.d,road:main},zs);
      {const k=(bus.d>0?u:main.L-u)-bus.s;if(!forced&&k>-6&&k<70)return false}   // never hold the bus at the zebra: it would keep the narrow stretch shut
      for(const o of sim.list){if(o===ape||o.road!==main)continue;const a=o.d>0?u:main.L-u,k=a-o.s;if(forced&&o.d===ape.d)continue;                     // nobody on or too near the crossing
        if(k>-6&&k<o.K.len/2+4+o.v*o.v/6){if(!forced)return false}}
      this.zs=zs;this.phase=0;this.t=0;zone.u0=u-3.4;zone.u1=u+3.4;sim.zones.push(zone);
      sim.point(main,ape.d,zs,0,PT);this.cx=PT.x;this.cy=PT.y;this.z=PT.z;
      sim.point(main,ape.d,zs,1,PT);this.nx=PT.x-this.cx;this.ny=PT.y-this.cy;           // towards the ape's side of the road (the square)
      this.r0=sim.own(ape,zs);this.h=sim.halfAt(main,ape.d,zs);return true},
    at(o,r,z){o.position.set(this.cx+this.nx*r,this.z+z,-(this.cy+this.ny*r))},
    tick(dt){this.t+=dt;const t=this.t,HI=2.7,g=big(1.9,1.8),up=(g-1)*.62;
      if(this.phase===0){if(ahead(ape,this.zs)<-.6||t>12){this.phase=1;this.t=0;lemon.visible=true}return false}
      // the lemon: off the top of the crates, two bounces, then it rolls down to the other side
      const r1=-(this.h-.75),roll=Math.atan2(-this.ny,this.nx);let lr,lz,spin;
      if(t<.55){const k=t/.55;lr=this.r0-.4*k;lz=lerp(HI,.62,k*k)+up*k}
      else{const k=span(t,.55,3.1);lr=lerp(this.r0-.4,r1,1-Math.pow(1-k,1.7));lz=.62+up+Math.abs(Math.sin(k*Math.PI*3.4))*1.5*Math.pow(1-k,2.2)}
      spin=(this.r0-lr)/(.62*g);
      const out=this.h+1.6,dr=span(t,1.3,3.6),back=span(t,4.5,7.0);
      let r=lerp(out,r1+1.95,ease(dr)*.5+dr*.5),face=roll+Math.PI,run=dr>0&&dr<1;
      if(t>4.2){face=roll+Math.PI+Math.PI*ease(span(t,4.2,4.5));if(back>0){r=lerp(r1+1.95,out,back);run=back<1}else r=r1+1.95}
      dog.visible=t>1.25&&t<7.45;dog.scale.setScalar(1.05*g*pop((t-1.25)/.35)*(1-ease(span(t,7.05,7.4))));
      const gait=run?t*17:0;this.at(dog,r,.05+(run?Math.abs(Math.sin(gait))*.22:0));dog.rotation.set(0,Math.atan2(-this.ny,-this.nx)+(face-roll-Math.PI),t>3.6&&t<4.2?-.35*Math.sin(span(t,3.6,4.2)*Math.PI):0,'YZX');
      legs.forEach((l,i)=>l.rotation.z=run?Math.sin(gait+(i===1||i===2?Math.PI:0))*.8:0);tail.rotation.x=Math.sin(t*22)*.6;
      if(t<4.15){this.at(lemon,lr,lz);lemon.rotation.set(0,Math.atan2(-this.ny,-this.nx)+Math.PI/2,0,'YZX');lemon.rotateX(spin);if(t>3.6)lemon.position.y+=Math.sin(span(t,3.6,3.9)*Math.PI)*.35}
      else{lemon.position.set(1.85,1.4,0).multiplyScalar(dog.scale.x).applyEuler(dog.rotation).add(dog.position);lemon.rotation.copy(dog.rotation);lemon.rotateY(Math.PI/2)}     // in his mouth
      lemon.visible=t<7.45;lemon.scale.setScalar(t<4.15?pop(t/.2)*g:dog.scale.x/1.05*.85);
      if(t>6.9&&sim.zones.includes(zone))sim.zones.splice(sim.zones.indexOf(zone),1);
      return t>7.5},
    stop(){dog.visible=lemon.visible=false;const i=sim.zones.indexOf(zone);if(i>=0)sim.zones.splice(i,1);ape.busy=false}};

  // ---------------------------------------------------------------- 4. from the rocks / the night fisherman
  const run=curve(ROCKS),runTall=curve(ROCKS_TALL);
  // the pool unfolds for the scene and folds away after it
  const disc=(r,w)=>{const g=new THREE.CircleGeometry(r,22).rotateX(-Math.PI/2),a=g.attributes.position;for(let i=1;i<a.count;i++){const k=1+w*Math.sin(i*2.7)+w*.6*Math.sin(i*5.1);a.setX(i,a.getX(i)*k);a.setZ(i,a.getZ(i)*k)}return g};
  const pool=mesh([[disc(5,.09),'#f4efe2',0,0,0],[disc(4.35,.09),'#35b7c4',0,.07,0],[disc(2.6,.14),'#5fd0d2',.6,.11,-.4]],null,false);pool.visible=false;
  const splash=(D,w)=>{for(let i=0;i<18;i++){const a=i/18*Math.PI*2+R(0,.3),v=R(2,6);puff(D[0]+Math.cos(a)*.6,D[1]+Math.sin(a)*.6,w+.2,Math.cos(a)*v,Math.sin(a)*v,R(5,12),R(.4,.9),R(.9,1.5),18)}};
  const dive={t:0,night:false,tall:false,
    start(forced,night){this.t=0;this.night=night>.5;this.tall=!!cam&&cam.aspect<.8;return true},
    tick(dt){const t=this.t+=dt,T2=this.tall,D=T2?POOL:DIVE,W=T2?POOL[2]+.12:.12,end=this.night?15:9;      // W: the water's surface
      if(T2){pool.visible=true;B(pool,D[0],D[1],D[2]);pool.scale.setScalar(Math.max(.01,pop(t/.6)*(1-ease(span(t,end-.6,end)))))}
      if(this.night){fisher.visible=true;const k=t/15;B(fisher,T2?lerp(48.6,46,k):lerp(101,92,k),T2?lerp(-10.8,-13.2,k):lerp(-20,-46,k),W+Math.sin(t*1.5)*.14-.22);
        fisher.rotation.set(Math.sin(t*1.2)*.04,T2?Math.atan2(-1,1):Math.atan2(-26,-9),Math.sin(t*1.7)*.02);
        fisher.scale.setScalar(1.25*(T2?.85:1.2)*pop(t/.7)*(1-ease(span(t,14.2,15))));lampMat.emissiveIntensity=4.5+Math.sin(t*11)*.5;return t>15}
      const path=T2?ROCKS_TALL:ROCKS,a=path[path.length-1],s=1.05*big(1.8,1.5),yaw=T2?Math.atan2(-6,-4):Math.atan2(-3,20);
      if(t<3.3){boy.visible=true;const k=span(t,.5,2.9);(T2?runTall:run).getPoint(k,P);boy.position.copy(P);const go=k>0&&k<1;boy.position.y+=go?Math.abs(Math.sin(t*11))*.5:0;
        const crouch=span(t,2.9,3.3);boy.scale.set(s*pop(t/.45),s*pop(t/.45)*(1-.3*Math.sin(crouch*Math.PI*.5)),s*pop(t/.45));
        boy.rotation.set(go?Math.sin(t*11)*.12:0,yaw,go?-.2:-.35*crouch,'YZX');boy.arm.rotation.set(0,0,go?Math.sin(t*11)*1.2:-1.0*crouch);boy.arm2.rotation.set(0,0,go?-Math.sin(t*11)*1.2:-1.0*crouch)}
      else if(t<4.6){const k=span(t,3.3,4.6);B(boy,lerp(a[0],D[0],k),lerp(a[1],D[1],k),lerp(a[2],W-1.7,k*k)+Math.sin(k*Math.PI)*5.2);boy.scale.setScalar(s);
        boy.rotation.set(0,yaw,-ease(k)*Math.PI*.9,'YZX');boy.arm.rotation.set(0,0,3.0*ease(k*3));boy.arm2.rotation.set(0,0,3.0*ease(k*3))}
      else boy.visible=false;
      if(t>=4.5&&t-dt<4.5)splash(D,W);
      for(const [m,d] of [[ring,0],[ring2,.45]]){const k=span(t,4.5+d,6.6+d);m.visible=k>0&&k<1;if(m.visible){B(m,D[0],D[1],W+.05);const r=1+Math.sqrt(k)*(T2?4.2:9.5);m.scale.set(r,(1-k)*1.6+.05,r)}}
      if(t>5.6&&t<8.6){boy.visible=true;const k=span(t,5.6,8.6);B(boy,D[0]-1.5*ease(k),D[1]+1.0*ease(k),W-2.5*(s/1.89)+Math.sin(t*5)*.12-1.6*ease(span(t,8.0,8.6))+(1-ease(span(t,5.6,6)))*-1.5);
        boy.rotation.set(0,Math.PI*1.3,0,'YZX');boy.scale.setScalar(s);boy.arm.rotation.set(-.3,0,.4);boy.arm2.rotation.set(-2.6+Math.sin(t*13)*.4,0,0)}
      return t>9},
    stop(){boy.visible=ring.visible=ring2.visible=fisher.visible=pool.visible=false}};

  // ---------------------------------------------------------------- 5. the bell tower
  const toll=()=>{ringT=0;ringAge=0;flockT=0};
  const tower={t:0,start(){this.t=0;toll();return true},tick(dt){return (this.t+=dt)>7.6},stop(){flockT=-1;birds.visible=false}};

  // ---------------------------------------------------------------- the director
  const SCENES={1:meet,2:pizza,3:fruit,4:dive,5:tower};
  const Q_=typeof location==='undefined'?null:new URLSearchParams(location.search);
  let want=Q_&&+Q_.get('ev')||0,wait=.6,T=0,active=null,next=FIRST,retry=0,night=0,queuedTap=false;
  const api={get active(){return active&&active.n},log:[],
    start(n,forced=true){if(active){SCENES[active.n].stop();active=null}if(!SCENES[n].start(forced,night))return false;active={n};api.log.push([n,+T.toFixed(1)]);return true},
    tap(){if(!active){api.start(5,false);next=Math.max(next,T+GAP[0])}else if(active.n!==5){queuedTap=true}},
    update(dt,n,camera){night=n;lift.value=.6*n;cam=camera||cam;
      // on a phone the shadow map is not redrawn every frame: nothing that moves may cast
      if(!checked){checked=true;if(lite())for(const m of shadows)m.castShadow=false}
      const ready=typeof document==='undefined'||document.body.classList.contains('ready');
      if(ready)T+=dt;
      if(ringT>=0){ringAge+=dt;setBells();if(ringAge>7){ringT=-1;setBells()}}
      moveBirds(dt);movePuffs(dt);
      if(want&&ready&&(wait-=dt)<0){api.start(want);want=0;next=T+GAP[1]}
      if(active){if(SCENES[active.n].tick(dt)){SCENES[active.n].stop();active=null;if(queuedTap){queuedTap=false;api.start(5,false)}next=Math.max(next,T+4)}return}
      // the scene that has waited longest among those the camera can see now; the bus and the three-wheeler are driven so that they are in place in time
      // late or early, they keep making for their spot
      // one of the two at a time: steered together, the bus and the three-wheeler would arrive together and be in each other's way
      if(T-turn>110){due=due===3?1:3;turn=T}
      const tl=Math.max(next-T,8);SCENES[due].steer(tl);SCENES[due===3?1:3].calm();
      if(!ready||(retry-=dt)>0)return;retry=.3;
      const since=T-last,begin=k=>sees(k)&&api.start(k,false)&&(done(k),true);
      // a road scene can only happen when its vehicles are in place: it takes that moment whenever it comes
      if(api.log.length&&since>13)for(const k of [1,3])if(T-ran[k]>35&&begin(k))return;
      if(T<next)return;
      // nearly there: keep the stage free a few seconds for it
      if(since<24)for(const k of [1,3])if(T-ran[k]>35&&sees(k)&&SCENES[k].eta()<24-since&&SCENES[k].eta()>0)return;
      order.sort((a,b)=>ran[a]-ran[b]);
      for(const k of order)if(begin(k))return},
    // taps and the pointer over the bell tower (a drag is not a tap)
    bind(dom,camera){cam=camera;const hit=new THREE.Mesh(cyl(5,5,36,10));B(hit,TOWER.x,TOWER.y,39);hit.updateMatrixWorld();
      const rc=new THREE.Raycaster(),v2=new THREE.Vector2(),hits=[];let down=null,many=false,fingers=0,over=false;
      const on=e=>{const b=dom.getBoundingClientRect();v2.set((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2);rc.setFromCamera(v2,cam);hits.length=0;return rc.intersectObject(hit,false,hits).length>0};
      dom.addEventListener('pointerdown',e=>{fingers++;many=fingers>1;down={x:e.clientX,y:e.clientY,t:performance.now(),far:false}});
      dom.addEventListener('pointermove',e=>{if(down&&Math.hypot(e.clientX-down.x,e.clientY-down.y)>7)down.far=true;
        if(e.pointerType==='mouse'){const o=!e.buttons&&on(e);if(o!==over){over=o;dom.style.cursor=o?'pointer':''}}});
      dom.addEventListener('pointerup',e=>{fingers=Math.max(0,fingers-1);if(down&&!down.far&&!many&&e.button===0&&performance.now()-down.t<600&&on(e))api.tap();down=null});
      dom.addEventListener('pointercancel',()=>{fingers=Math.max(0,fingers-1);down=null})},
    actors:{man,gull,dog,lemon,boy,fisher,ape},
    };
  let last=0;const ran={1:0,2:0,3:0,4:0,5:0},order=[2,3,1,5,4],V=new THREE.Vector3();
  // where each scene happens, to know whether it is in the picture (clear of the word and the buttons at the foot)
  const WHERE={1:[48,-3,15],2:[SPOT[0],SPOT[1],SPOT[2]+3],3:[ZEBRA[0],ZEBRA[1],14.5],4:[96,-30,0],5:[TOWER.x,TOWER.y,53]};
  const sees=k=>{if(!cam)return true;const w=k===4&&cam.aspect<.8?POOL:WHERE[k];V.set(w[0],w[2],-w[1]).project(cam);return V.z<1&&Math.abs(V.x)<.88&&V.y>(cam.aspect<.8?-.5:-.68)&&V.y<.9};
  const done=k=>{if(k===due){due=k===3?1:3;turn=T}if(SCENES[k].calm)SCENES[k].calm();ran[k]=last=T;next=T+R(...GAP)};
  let checked=false,due=3,turn=0;
  return api}
