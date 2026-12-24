// GENERATED copy of docs/concepts/previews/atrani-newyear-live/3d/traffic.js (see scene.js).
// Traffic on the real asphalt. lanes.js holds, for every road, a centre line and the free half width measured from the model,
// every metre. A vehicle's two axles follow its lane, so it turns through the bends without sliding; it keeps its distance,
// slows before bends and brakes softly. Italy drives on the right. Blender metres (x east, y north, z up) here; three.js at the end.
import {LANES} from './lanes.js';

// length and width as in vehicles.glb (the three-wheeler is built in events.js), wheelbase, how fast it likes to go (m/s)
export const KIND={car:{len:3.86,wid:1.85,wb:2.4,v:[7.5,9.5]},bus:{len:8.68,wid:2.48,wb:4.6,v:[6,6]},moto:{len:1.8,wid:.68,wb:1.2,v:[9,10]},ape:{len:3.3,wid:1.6,wb:2.0,v:[5.5,5.5]}};
const CLEAR=.5;           // metres kept from the paving edge and the railing
const ACC=1.6,BRAKE=2.2,HARD=6;
const clamp=(x,a,b)=>x<a?a:x>b?b:x;
const windowed=(A,w,f)=>A.map((_,i)=>f(A,Math.max(0,i-w),Math.min(A.length-1,i+w)));
const minOf=(A,a,b)=>{let m=1e9;for(let i=a;i<=b;i++)m=Math.min(m,A[i]);return m};
const meanOf=(A,a,b)=>{let m=0;for(let i=a;i<=b;i++)m+=A[i];return m/(b-a+1)};

function makeRoad(d){
  const P=d.pts,n=P.length,cum=new Float64Array(n);for(let i=1;i<n;i++)cum[i]=cum[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]);
  const L=cum[n-1],tx=[],ty=[],turn=[];
  for(let i=0;i<n;i++){const a=P[Math.max(0,i-3)],b=P[Math.min(n-1,i+3)],l=Math.hypot(b[0]-a[0],b[1]-a[1]);tx.push((b[0]-a[0])/l);ty.push((b[1]-a[1])/l)}
  for(let i=0;i<n;i++){const a=Math.max(0,i-4),b=Math.min(n-1,i+4);turn.push(Math.abs(Math.atan2(tx[a]*ty[b]-ty[a]*tx[b],tx[a]*tx[b]+ty[a]*ty[b]))/Math.max(1,cum[b]-cum[a]))}
  const curve=windowed(turn,3,(A,a,b)=>{let m=0;for(let i=a;i<=b;i++)m=Math.max(m,A[i]);return m});
  const h=P.map(p=>p[3]);
  const road={name:d.name,two:d.two,n,L,cum,P,tx,ty,curve,h,off:{}};
  // how far right of the centre line each kind drives: as wide as the road allows, never closer than CLEAR to an edge
  for(const k in KIND){const K=KIND[k];let o=h.map((v,i)=>d.two?Math.min(2,v-CLEAR-K.wid/2-curve[i]*K.len*K.len/14):0);
    o=windowed(windowed(o,4,minOf),4,meanOf);road.off[k]=o}
  // the index of every whole metre, to find a station quickly
  // the stretches too narrow or too bent for the bus and a car side by side: there the bus goes through alone (see giveWay)
  road.tight=[];
  if(d.two){const b=KIND.bus,c=KIND.car;for(let i=0;i<n;i++){const gap=road.off.bus[i]+road.off.car[i]-(b.wid+c.wid)/2-curve[i]*(b.len*b.len-b.wb*b.wb)/8;if(gap>=.2)continue;
    const t=road.tight[road.tight.length-1];if(t&&cum[i]-t.u1<12)t.u1=cum[i];else road.tight.push({u0:cum[i],u1:cum[i],owner:null})}
    for(const t of road.tight){t.u0=Math.max(0,t.u0-3);t.u1=Math.min(L,t.u1+3)}}
  road.at=new Int32Array(Math.ceil(L)+1);for(let m=0,i=0;m<road.at.length;m++){while(i<n-2&&cum[i+1]<m)i++;road.at[m]=i}
  return road}

const S={x:0,y:0,z:0,tx:1,ty:0,h:0,i:0,k:0};
function sample(r,u,out=S){u=clamp(u,0,r.L);let i=r.at[u|0];while(i<r.n-2&&r.cum[i+1]<u)i++;const a=r.P[i],b=r.P[i+1],k=(u-r.cum[i])/Math.max(1e-6,r.cum[i+1]-r.cum[i]);
  out.x=a[0]+(b[0]-a[0])*k;out.y=a[1]+(b[1]-a[1])*k;out.z=a[2]+(b[2]-a[2])*k;const tx=r.tx[i]+(r.tx[i+1]-r.tx[i])*k,ty=r.ty[i]+(r.ty[i+1]-r.ty[i])*k,l=Math.hypot(tx,ty);out.tx=tx/l;out.ty=ty/l;out.i=i;out.k=k;return out}

export function makeSim(){
  const roads=LANES.map(makeRoad),list=[],zones=[];
  const sim={roads,list,zones,road:n=>roads.find(r=>r.name===n)};
  // station of a vehicle (metres along its direction) -> metres along the centre line, and back
  sim.u=(v,s)=>v.d>0?s:v.road.L-s;
  // the station, in direction d, nearest to a point
  sim.stationNear=(road,d,x,y)=>{let best=1e9,u=0;for(let i=0;i<road.n;i++){const q=road.P[i],e=Math.hypot(q[0]-x,q[1]-y);if(e<best){best=e;u=road.cum[i]}}return d>0?u:road.L-u};
  sim.halfAt=(road,d,s)=>{sample(road,d>0?s:road.L-s);return road.h[S.i]};
  sim.own=(v,s)=>{sample(v.road,sim.u(v,s));const o=v.road.off[v.kind];return o[S.i]+(o[S.i+1]-o[S.i])*S.k};
  // a point r metres right of the travel direction at station s
  sim.point=(road,d,s,r,out)=>{sample(road,d>0?s:road.L-s);out.x=S.x+S.ty*r*d;out.y=S.y-S.tx*r*d;out.z=S.z;out.tx=S.tx*d;out.ty=S.ty*d;return out};
  sim.add=(road,d,kind,s,o={})=>{const K=KIND[kind];const v={road,d,kind,K,s,v:0,v0:K.v[0]+Math.random()*(K.v[1]-K.v[0]),lat:0,slope:0,latGoal:null,stop:Infinity,reserve:0,manual:false,busy:false,
    x:0,y:0,z:0,yaw:0,pitch:0,fade:1,...o};v.v=v.v0*.8;v.lat=sim.own(v,v.s);pose(v);list.push(v);return v};
  const A={},B={};
  function pose(v){const wb=v.K.wb/2;let rf,rr;
    if(v.latGoal===null){rf=sim.own(v,v.s+wb);rr=sim.own(v,v.s-wb)}else{rf=v.lat+v.slope*wb;rr=v.lat-v.slope*wb}
    sim.point(v.road,v.d,v.s+wb,rf,A);sim.point(v.road,v.d,v.s-wb,rr,B);
    v.x=(A.x+B.x)/2;v.y=(A.y+B.y)/2;v.z=(A.z+B.z)/2;v.yaw=Math.atan2(A.y-B.y,A.x-B.x);v.pitch=Math.atan2(A.z-B.z,v.K.wb);
    // at the far ends of a road a vehicle grows out of nothing and shrinks away, instead of blinking
    v.fade=clamp(Math.min(v.s,v.road.L-v.s)/5,0,1)}
  sim.pose=pose;
  // move a vehicle by ds metres (negative = backing), steering towards latGoal
  sim.advance=(v,ds)=>{v.s+=ds;const L=v.road.L;if(v.s>=L)v.s-=L;else if(v.s<0)v.s+=L;
    if(v.latGoal===null){v.lat=sim.own(v,v.s);v.slope=0;return}
    const goal=v.latGoal==='own'?sim.own(v,v.s):v.latGoal,a=Math.abs(ds),dir=ds<0?-1:1,want=clamp((goal-v.lat)*.45,-.32,.32)*dir;
    v.slope+=(want-v.slope)*(1-Math.exp(-a*1.4));v.lat+=v.slope*ds;
    if(v.latGoal==='own'&&Math.abs(goal-v.lat)<.04&&Math.abs(v.slope)<.03){v.latGoal=null;v.slope=0;v.lat=goal}};
  // metres of free road ahead of the front bumper, up to the next vehicle
  sim.gap=v=>{let g=1e9;const L=v.road.L;for(const o of list){if(o===v||o.road!==v.road||o.d!==v.d)continue;let d=o.s-v.s;if(d<=0)d+=L;g=Math.min(g,d-(o.K.len+v.K.len)/2-o.reserve)}return g};
  // a bus takes a narrow stretch for itself: oncoming traffic waits at its mouth, and the bus waits if somebody is already in it
  const ahead=(v,s)=>{let d=s-v.s;const L=v.road.L;if(d<-L/2)d+=L;if(d>L/2)d-=L;return d};
  const span=(t,v)=>v.d>0?[t.u0,t.u1]:[v.road.L-t.u1,v.road.L-t.u0];
  // (vehicles busy in one of the little scenes look after themselves)
  function giveWay(){for(const v of list)v.yield=Infinity;
    for(const r of roads)for(const t of r.tight){
      if(t.owner){const [a,b]=span(t,t.owner);if(ahead(t.owner,b)<-t.owner.K.len/2-.5||ahead(t.owner,a)>45)t.owner=null}
      if(!t.owner)for(const v of list)if(v.kind==='bus'&&v.road===r&&!v.busy){const [a,b]=span(t,v),da=ahead(v,a)-v.K.len/2;if(da>16||ahead(v,b)<-v.K.len/2)continue;
        // somebody coming the other way who can no longer stop before the mouth, or is inside: the bus waits for them
        const busy=list.some(o=>{if(o.road!==r||o.d===v.d||o.busy)return false;const [oa,ob]=span(t,o);return ahead(o,ob)>-o.K.len/2-.5&&ahead(o,oa)-o.K.len/2<o.v*o.v/(2*BRAKE)+1});
        if(busy){if(da>-.5)v.yield=Math.min(v.yield,v.s+v.K.len/2+da-1);
          // the bus has waited long enough: nobody new goes in, so it gets its turn
          if(v.wait>3)for(const o of list){if(o.road!==r||o.d===v.d||o.busy)continue;const [oa]=span(t,o),d=ahead(o,oa)-o.K.len/2;if(d>o.v*o.v/(2*BRAKE)+1&&d<60)o.yield=Math.min(o.yield,o.s+o.K.len/2+d-1.5)}}else t.owner=v}
      if(t.owner)for(const o of list){if(o.road!==r||o.d===t.owner.d||o.busy)continue;const [oa]=span(t,o),d=ahead(o,oa)-o.K.len/2;if(d>-.8&&d<60)o.yield=Math.min(o.yield,o.s+o.K.len/2+d-1.5)}}}
  sim.update=dt=>{giveWay();for(const v of list){
      if(!v.manual){const r=v.road;let target=v.v0;
        for(let a=0;a<=14;a+=3.5){sample(r,sim.u(v,v.s+a));const c=r.curve[S.i];if(c>1e-3)target=Math.min(target,Math.sqrt(2.4/c+2*BRAKE*.6*a))}
        const g=sim.gap(v);target=Math.min(target,Math.sqrt(2*BRAKE*Math.max(0,g-1.8)));
        let stop=Math.min(v.stop,v.yield)-(v.s+v.K.len/2);
        for(const z of zones){if(z.road!==r||z.exempt===v)continue;const at=v.d>0?z.u0:r.L-z.u1,d=at-(v.s+v.K.len/2);if(d>Math.max(-.3,v.v*v.v/(2*HARD*.7)-.3))stop=Math.min(stop,d)}
        if(stop<60)target=Math.min(target,Math.sqrt(2*BRAKE*Math.max(0,stop-.1)));
        v.v+=clamp(target-v.v,-HARD*dt,ACC*dt);
        sim.advance(v,Math.min(v.v*dt,Math.max(0,g-.9)))}
      v.wait=v.v<.5&&v.yield<Infinity?(v.wait||0)+dt:v.v>2?0:v.wait||0;
      pose(v)}};
  // the standing traffic: spaced evenly, one bus in the whole town, one three-wheeler going the other way, two scooters
  sim.populate=()=>{const main=sim.road('main'),Lm=main.L;
    // which way of the main road is westbound at the bus stop (the three-wheeler and the lemons need it)
    sample(main,sim.stationNear(main,1,8,5));const west=S.tx<0?1:-1;sim.west=west;
    const fill=(road,d,kinds,shift)=>kinds.forEach((k,i)=>sim.add(road,d,k,(i+shift+Math.random()*.25)/kinds.length*road.L));
    fill(main,-west,['bus','car','car','moto','car','car'],.1);fill(main,west,['ape','car','car','car','moto','car'],.55);
    const east=sim.road('east');fill(east,1,['car','car'],.2);fill(east,-1,['car','car'],.6);
    const w=sim.road('west');fill(w,1,['car'],.3);fill(w,-1,['car'],.8);
    fill(sim.road('sp155'),1,['car'],.2);fill(sim.road('ramp'),1,['car','moto'],.3);
    return sim};
  return sim}

// ---------------------------------------------------------------- the picture: one instanced batch per material and kind,
// head and tail lights as glowing dots, a soft contact shadow under every vehicle
const CAR=['#d8d4cc','#2a2d33','#b8332e','#f2f0ea','#3d6fb6','#8c9096','#f2c230','#1f5b45'];
export function makeTraffic(THREE,scene,{glowMats,dotTex,lite}){
  const sim=makeSim().populate(),list=sim.list;
  list.forEach((v,i)=>v.col=v.kind==='bus'?'#2f6fd0':CAR[i*3%CAR.length]);
  const M=new THREE.Matrix4(),Q=new THREE.Quaternion(),E=new THREE.Euler(0,0,0,'YZX'),P=new THREE.Vector3(),SC=new THREE.Vector3();
  const matrixOf=(v,out)=>{E.set(0,v.yaw,v.pitch+(v.tilt||0));Q.setFromEuler(E);P.set(v.x,v.z+.02,-v.y);const k=Math.max(.001,v.fade);SC.set(k,k,k);return out.compose(P,Q,SC)};
  let batches=[];
  const setVehicles=root=>{const NAME={car:'game_car',bus:'game_bus',moto:'game_scooter'};root.updateMatrixWorld(true);
    for(const k in NAME){const node=root.getObjectByName(NAME[k]);if(!node)continue;const vs=list.filter(v=>v.kind===k);
      node.traverse(o=>{if(!o.isMesh)return;const g=o.geometry.clone().applyMatrix4(o.matrixWorld);
        const mat=o.material.clone(),paint=/paint/.test(mat.name);if(paint)mat.color.set('#ffffff');
        if(/light/.test(mat.name)){mat.emissive=new THREE.Color('#ffe2a8');glowMats.push([mat,3])}
        const im=new THREE.InstancedMesh(g,mat,vs.length);if(paint)vs.forEach((v,i)=>im.setColorAt(i,new THREE.Color(v.col)));
        // on a phone the shadow map is not redrawn every frame: a moving caster would leave its shadow behind as a stain on the road
        im.castShadow=!lite();im.frustumCulled=false;scene.add(im);batches.push({im,vs})})}};
  const n=list.length;
  const hp=new Float32Array(n*12),hc=new Float32Array(n*12);for(let i=0;i<n;i++)hc.set([1,.92,.75,1,.92,.75,1,.1,.08,1,.1,.08],i*12);
  const hg=new THREE.BufferGeometry();hg.setAttribute('position',new THREE.BufferAttribute(hp,3));hg.setAttribute('color',new THREE.BufferAttribute(hc,3));
  const hlMat=new THREE.PointsMaterial({size:3.2,map:dotTex,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:0});
  const lamps=new THREE.Points(hg,hlMat);lamps.frustumCulled=false;scene.add(lamps);
  const blobTex=(()=>{if(typeof document==='undefined')return null;const c=document.createElement('canvas');c.width=64;c.height=32;const x=c.getContext('2d');x.filter='blur(5px)';x.fillStyle='#000';x.beginPath();x.roundRect(8,7,48,18,7);x.fill();return new THREE.CanvasTexture(c)})();
  const blobMat=new THREE.MeshBasicMaterial({map:blobTex,transparent:true,depthWrite:false,opacity:.42,polygonOffset:true,polygonOffsetFactor:-2});
  const blob=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),blobMat,n);blob.frustumCulled=false;scene.add(blob);
  const M2=new THREE.Matrix4();
  function update(dt,night){sim.update(dt);
    hlMat.opacity=Math.min(1,Math.max(0,(night-.3)/.2));blobMat.opacity=.42-.22*night;
    for(let j=0;j<n;j++){const v=list[j];matrixOf(v,M);
      if(v.mesh){v.mesh.matrix.copy(M);v.mesh.matrixWorldNeedsUpdate=true}
      M2.makeScale(v.K.len*1.22,1,v.K.wid*1.5).premultiply(M);M2.elements[13]+=.07;blob.setMatrixAt(j,M2);
      const c=Math.cos(v.yaw),s=Math.sin(v.yaw),f=v.K.len/2*v.fade,side=v.kind==='moto'?0:.7*v.fade,y=v.z+.82;
      let o=j*12;for(const [e,q] of ENDS){const x=v.x+c*f*e-s*side*q,yy=v.y+s*f*e+c*side*q;hp[o++]=x;hp[o++]=y;hp[o++]=-yy}}
    for(const b of batches){for(let i=0;i<b.vs.length;i++){matrixOf(b.vs[i],M);b.im.setMatrixAt(i,M)}b.im.instanceMatrix.needsUpdate=true}
    blob.instanceMatrix.needsUpdate=true;hg.attributes.position.needsUpdate=true}
  return {sim,update,setVehicles,matrixOf,lamps}}
const ENDS=[[1,1],[1,-1],[-1,1],[-1,-1]];
