import * as T from 'three';
import { Builder, mul, rgb, type P3, PY, SIDES } from './build';
import type { Bufs, GlowLight, Lamp } from './town';

const lime = rgb('#efe7d8'), stone = rgb('#918e83'), riser = rgb('#d4cdbc');
const iron = rgb('#343934'), glass = rgb('#ffdc9d');

function ironBar(B: Builder, b: Bufs, a: P3, end: P3, radius: number) {
  const axis = new T.Vector3(...end).sub(new T.Vector3(...a));
  const length = axis.length();
  const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize());
  B.push(new T.Matrix4().makeRotationFromQuaternion(rotation).setPosition(...a));
  B.cyl(b.plaster, 0, 0, length, 0, radius, radius, 5, iron, false);
  B.pop();
}

// The upper glass sits above four smaller lanterns on curved cast-iron arms.
function candelabrum(B: Builder, b: Bufs, lamps: Lamp[], lights: GlowLight[]) {
  B.cyl(b.plaster, 0, 0, .17, 0, .18, .14, 8, iron);
  B.cyl(b.plaster, 0, .17, .51, 0, .13, .079, 8, iron);
  B.cyl(b.plaster, 0, .49, 1.96, 0, .079, .046, 8, iron);
  B.cyl(b.plaster, 0, 1.40, 1.48, 0, .095, .078, 8, iron);
  function lantern(x: number, y: number, z: number) {
    B.cyl(b.plaster, x, y, y+.07, z, .042, .08, 4, iron);
    B.cyl(b.glass, x, y+.07, y+.31, z, .077, .134, 4, glass);
    B.cyl(b.plaster, x, y+.31, y+.41, z, .16, .042, 4, iron);
    for (let i=0; i<4; i++) {
      const dx=Math.cos(i*Math.PI/2), dz=-Math.sin(i*Math.PI/2);
      ironBar(B,b,[x+dx*.077,y+.07,z+dz*.077],[x+dx*.134,y+.31,z+dz*.134],.011);
    }
    const p = new T.Vector3(x,y+.22,z).applyMatrix4(B.m);
    lamps.push({x:p.x, y:p.y, z:p.z, color:glass, size:.72});
  }
  lantern(0,1.96,0);
  const pool = new T.Vector3(0,1.77,0).applyMatrix4(B.m);
  lights.push({x:pool.x,y:pool.y,z:pool.z,color:glass,range:4.7,power:1.55});
  for (let i=0; i<4; i++) {
    const dx=Math.cos(i*Math.PI/2+.35), dz=Math.sin(i*Math.PI/2+.35);
    const bend: P3=[dx*.22,1.34,dz*.22], tip: P3=[dx*.35,1.53,dz*.35];
    ironBar(B,b,[0,1.41,0],bend,.032);
    ironBar(B,b,bend,tip,.032);
    lantern(tip[0],tip[1],tip[2]);
  }
}

// Local +z goes uphill. Each tread has a pale cut edge above the darker paving.
function flight(B: Builder, b: Bufs, width: number, run: number, rise: number, count: number, railing: boolean) {
  const depth = run/count, height = rise/count, half = width/2;
  for (let i=0; i<count; i++) {
    const top=(i+1)*height, z=(i+.5)*depth;
    B.box(b.plaster,0,top/2,z,width,top,depth,riser,SIDES|PY,.09,mul(stone, .97+(i%3)*.025));
    B.box(b.plaster,0,top-.015,z-depth/2,width,.03,.045,lime);
  }
  for (const side of [-1,1]) {
    const x=side*(half+.065), high=railing ? .09 : .31;
    const a=side<0?run:0, end=run-a;
    const top=(z: number)=>high+height+rise*z/run;
    for (const face of [-1,1]) {
      const edge=x+face*.076, from=face===side?a:end, to=run-from;
      B.quad(b.plaster,[edge,0,from],[edge,top(from),from],[edge,top(to),to],[edge,0,to],lime);
    }
    B.quad(b.plaster,[x-.076,top(run),run],[x+.076,top(run),run],[x+.076,top(0),0],[x-.076,top(0),0],lime);
    B.box(b.plaster,x,top(0)/2,0,.152,top(0),.04,lime);
    if (railing) {
      for (let i=0; i<=count; i++) {
        const z=i*depth;
        B.cyl(b.plaster,x,top(z),top(z)+.45,z,.019,.019,5,iron);
      }
      ironBar(B,b,[x,top(0)+.45,0],[x,top(run)+.45,run],.028);
    }
  }
}

export function churchSteps(B: Builder, b: Bufs, base: number, lamps: Lamp[], lights: GlowLight[]) {
  const landing=-1.14;
  // From the bastion the long seaward flight skirts the podium and turns at the campanile.
  B.at(1.46,base,-6.45,-Math.PI/2);
  flight(B,b,2.62,8.16,landing-base,19,false);
  B.pop();
  B.box(b.plaster,-7.84,(base+landing)/2,-5.55,2.28,landing-base,4.84,lime,SIDES|PY,.16,stone);
  // The short return reaches the door in the north front. Both lamps stand on the landing.
  for (const z of [-7.73,-5.76]) {
    B.at(-7.07,landing,z);
    candelabrum(B,b,lamps,lights);
    B.pop();
  }
  B.box(b.plaster,-7.84,(base+landing)/2,-1.77,2.22,landing-base,2.72,lime,SIDES,.12);
  B.at(-7.84,landing,-3.13);
  flight(B,b,1.92,2.72,-landing,8,true);
  B.pop();
  B.box(b.plaster,-7.84,base/2,.27,2.28,-base,1.36,lime,SIDES|PY,.12,stone);
}
