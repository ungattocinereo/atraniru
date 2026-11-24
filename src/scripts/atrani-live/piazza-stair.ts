import { Builder, mul, rgb, rng, type P3 } from './build';
import { M, PIAZZA, ROAD_HALF, nearRoad, roadAt, roadY } from './plan';
import type { Bufs, GlowLight, Lamp } from './town';

type Point = [number, number];
const basalt = rgb('#666966'), lime = rgb('#e7dfce'), coping = rgb('#67675f');
const iron = rgb('#353733'), amber = rgb('#ffdc8a');
const masonry = rgb('#b2aa97'), vault = rgb('#958f80');
const courtFloor = PIAZZA + .017;

function curb(mapX: number): Point {
  const s = nearRoad(...M(mapX,6)).s;
  const p = roadAt(s,-ROAD_HALF-.15);
  return [p.x,p.z];
}

// Paired edges, looking uphill: the white façade on the left, the viaduct on the right.
// The last pair follows the inside kerb so the upper landing opens directly onto the pavement.
const sections: [Point, Point][] = [
  [M(30.1,29.3), M(27,23.7)],
  [M(37.4,28.7), M(33.3,23.7)],
  [M(41.2,25.7), M(36.5,21.7)],
  [M(45.8,20.5), M(41.3,17.4)],
  [M(50.35,14.8), M(45.8,13.5)],
  [curb(49), curb(45.5)],
];
// Clearance along the house side keeps projecting balconies above the public stair.
export function stairHeightAtWall(x: number, z: number) {
  let height=-Infinity;
  for (let i=1; i<sections.length; i++) {
    const a=sections[i-1][0], c=sections[i][0], dx=c[0]-a[0], dz=c[1]-a[1];
    const u=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));
    if (Math.hypot(x-a[0]-u*dx,z-a[1]-u*dz)<1.15) {
      height=Math.max(height,courtFloor+(headHeight-courtFloor)*(i-1+u)/(sections.length-1));
    }
  }
  return height;
}

function point(t: number, across: number, y: number): P3 {
  const segment = Math.min(sections.length-2,Math.floor(t*(sections.length-1)));
  const u = t*(sections.length-1)-segment;
  const [l,r] = sections[segment], [nextL,nextR] = sections[segment+1];
  const x = l[0]+u*(nextL[0]-l[0]), z = l[1]+u*(nextL[1]-l[1]);
  return [x+across*(r[0]+u*(nextR[0]-r[0])-x),y,z+across*(r[1]+u*(nextR[1]-r[1])-z)];
}

const headHeight=roadY(nearRoad(...M(49,6)).s)+.06;

export function piazzaStair(B: Builder, b: Bufs, lights: GlowLight[], lamps: Lamp[]) {
  const rand = rng(6980), steps = 40, rise = (headHeight-courtFloor)/steps;
  // Long flagstone landings break up the flights, as in the view back down to the pink houses.
  const runs = Array.from({length:steps+1},(_,i)=>[0,2,12,25,steps].includes(i) ? 3.6 : 1);
  const total = runs.reduce((sum,run)=>sum+run,0);
  let start = 0;
  for (const [i,run] of runs.entries()) {
    const end = Math.min(1,start+run/total), y = courtFloor+i*rise;
    const floor = (t: number, w: number) => point(t,w,y);
    B.quad(b.ground,floor(start,0),floor(start,1),floor(end,1),floor(end,0),lime);
    if (i>0) B.quad(b.plaster,point(start,0,y-rise),point(start,1,y-rise),floor(start,1),floor(start,0),lime);
    const rows = Math.ceil(run);
    for (let row=0; row<rows; row++) {
      const a = start+(end-start)*(row+.028)/rows, c = start+(end-start)*(row+.972)/rows;
      let left=0;
      while (left < .999) {
        const joint=left+.12+rand()*.14;
        const right=joint>.95 ? 1 : joint;
        const col=mul(basalt,.82+.30*rand());
        B.quad(b.ground,point(a,left+.003,y+.004),point(a,right-.003,y+.004),
          point(c,right-.003,y+.004),point(c,left+.003,y+.004),col);
        left=right;
      }
    }

    // A vaulted support opens beneath the upper flight, beside the road bridge.
    const underside = (t: number) => courtFloor-.06+1.18*Math.sqrt(Math.max(0,1-((t-.70)/.117)**2));
    const thickness=.068, wallHeight=.31;
    const slices=Math.ceil(run);
    for (let j=0; j<slices; j++) {
      const a=start+(end-start)*j/slices, c=start+(end-start)*(j+1)/slices;
      const ya=y+rise*j/slices, yc=y+rise*(j+1)/slices;
      const lowA=underside(a), lowC=underside(c);
      B.quad(b.stone,point(a,1,lowA),point(c,1,lowC),point(c,1,yc),point(a,1,ya),masonry);
      B.quad(b.stone,point(c,0,lowC),point(a,0,lowA),point(a,0,ya),point(c,0,yc),lime);
      B.quad(b.stone,point(a,0,lowA),point(c,0,lowC),point(c,1,lowC),point(a,1,lowA),vault);
      const hA=ya+wallHeight, hC=yc+wallHeight, inner=1-thickness;
      B.quad(b.plaster,point(a,1,ya),point(c,1,yc),point(c,1,hC),point(a,1,hA),lime);
      B.quad(b.plaster,point(c,inner,yc-rise),point(a,inner,ya-rise),point(a,inner,hA),point(c,inner,hC),lime);
      B.quad(b.plaster,point(a,inner,hA),point(a,1,hA),point(c,1,hC),point(c,inner,hC),coping);
      if ((i===0 && j===0) || (i===steps && j===slices-1)) {
        const foot=i===0, t=foot?a:c, h=foot?hA:hC, bottom=foot?lowA:lowC;
        const from=foot?inner:1, to=foot?1:inner;
        B.quad(b.plaster,point(t,from,bottom),point(t,to,bottom),point(t,to,h),point(t,from,h),lime);
      }
    }

    if ([2,12,25].includes(i)) {
      const [x,,z]=floor((start+end)/2,.81);
      // The glazed street urns sit in dark iron stands on the seaward edge.
      for (const side of [-1,1]) B.box(b.plaster,x+.095*side,y+.105,z,.023,.21,.026,iron);
      B.cyl(b.plaster,x,y+.09,y+.25,z,.065,.13,12,rgb('#a26d4e'));
      B.cyl(b.plaster,x,y+.25,y+.37,z,.13,.092,12,rgb('#496b79'));
      for (let band=0; band<3; band++) {
        const v=band/4, radius=.132-.038*v;
        B.cyl(b.plaster,x,y+.25+v*.12,y+.259+v*.12,z,radius,radius-.002,12,lime,false);
      }
      B.cyl(b.plaster,x,y+.37,y+.39,z,.095,.105,12,lime);
      B.cyl(b.plaster,x,y+.39,y+.394,z,.08,.08,12,rgb('#5b5044'));
    }
    if (i===9 || i===29) {
      const [x,,z]=floor((start+end)/2,.095);
      B.cyl(b.plaster,x,y,y+.20,z,.083,.13,8,rgb('#9b624b'));
      B.cyl(b.plaster,x,y+.19,y+.30,z,.08,.12,7,rgb('#576e43'));
      B.cyl(b.plaster,x,y+.30,y+.46,z,.12,.035,7,rgb('#678051'));
    }
    start=end;
  }
  const [x,z]=M(38.8,27.14); // Lantern fixed to the corner overlooking the lower flight.
  const h=courtFloor+2.50;
  const yaw=2.26, offset=-.48;
  B.at(x,h,z,yaw);
  B.box(b.plaster,0,0,0,.07,.27,.09,iron);
  B.box(b.plaster,0,.08,-.25,.045,.045,.53,iron);
  B.cyl(b.plaster,0,.09,.17,-.48,.052,.095,4,iron);
  B.cyl(b.glass,0,.17,.39,offset,.092,.15,4,amber);
  B.cyl(b.plaster,0,.39,.50,-.48,.17,.035,4,iron);
  B.pop();
  const lamp = { x:x+offset*Math.sin(yaw), y:h+.28, z:z+offset*Math.cos(yaw) };
  lamps.push({...lamp,color:amber,size:1.35});
  lights.push({...lamp,color:amber,range:4.4,power:1.6});
}
