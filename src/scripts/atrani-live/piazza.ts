import { ShapeUtils, Vector2 } from 'three';
import { Builder, rgb, mul, type Buf, type RGB } from './build';
import { M, PIAZZA, ROAD, inside, nearRoad, roadAt, townY } from './plan';
import type { Bufs } from './town';

// Local metres, from OpenStreetMap relation 14214042. The square is beneath the SS163 terrace.
type Point = [number, number];
const survey: Point[] = [[-5,8.9],[4.3,13.1],[14.3,15.4],[14.3,17],[13.5,18.4],[11,18.2],[10.5,31.1],[4.5,30.1],[-8.3,27.7],[-8.1,25.8],[-13.5,24.9],[-15.1,34.9],[-23.7,35],[-22,32.7],[-21,17],[-21.2,5.9],[-18.5,6.5]];
export const squareOutline = survey.map(([x,y]) => M(x,y));
// The lane behind the eastern end of the belvedere stays below bridge level.
// IMG_0064 and IMG_2178 show its open space between the arched road and the houses.
const eastCourt: Point[] = [[9,11],[26,5.5],[42,7.4],[49,6],[54,3],[54,18],[43,29],[37,35],[28,34],[23,28],[19,21],[10,18]].map(([x,y]) => M(x,y));
const churchLane: Point[] = [[-24.3,7.4],[-19.5,7.4],[-19.3,25],[-13.6,25],[-15.1,36.1],[-23.4,40.6],[-24.3,39.9]].map(([x,y]) => M(x,y));
const courts = [squareOutline, eastCourt, churchLane];

export function squareGround(x: number, z: number) {
  let distance = Infinity;
  for (const ring of courts) {
    if (inside(ring,x,z)) return PIAZZA - .09;
    for (let i = 0; i < ring.length; i++) {
      const [ax,az] = ring[i], [bx,bz] = ring[(i+1)%ring.length];
      const dx = bx-ax, dz = bz-az;
      const t = Math.max(0, Math.min(1, ((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
      distance = Math.min(distance, Math.hypot(x-ax-t*dx,z-az-t*dz));
    }
  }
  return Math.min(townY(x,z), PIAZZA-.09 + distance*.78);
}
export const BIRECTO = 1366632348;
const limestone = rgb('#ece2cd'), ochre = rgb('#e6cf9f'), ivory = rgb('#fff2d7');
const basalt = rgb('#716f65'), iron = rgb('#464742');

function surface(B: Builder, buf: Buf, ring: Point[], y: number, col: RGB) {
  for (const [i,j,k] of ShapeUtils.triangulateShape(ring.map(([x,z]) => new Vector2(x,z)), [])) {
    const [a,b,c] = [ring[i],ring[k],ring[j]];
    B.tri(buf, [a[0],y,a[1]], [b[0],y,b[1]], [c[0],y,c[1]], col);
  }
}

/** Freestanding front and soffit; there is an actual opening through the wall. */
function arch(B: Builder, buf: Buf, cx: number, bottom: number, spring: number, r: number, top: number, front: number, depth: number) {
  const cuts = 16;
  for (let n = 0; n < cuts; n++) {
    const a = Math.PI * (1-n/cuts), b = Math.PI * (1-(n+1)/cuts);
    const x0 = cx + Math.cos(a)*r, x1 = cx + Math.cos(b)*r;
    const y0 = spring + Math.sin(a)*r, y1 = spring + Math.sin(b)*r;
    B.quad(buf,[x0,y0,front],[x1,y1,front],[x1,top,front],[x0,top,front],limestone);
    B.quad(buf,[x0,y0,front-depth],[x1,y1,front-depth],[x1,y1,front],[x0,y0,front],mul(limestone,.77));
  }
  for (const side of [-1,1]) {
    B.box(buf,cx + side*(r+.085),(bottom+top)/2,front-depth/2,.17,top-bottom,depth,limestone);
  }
}

function clock(B: Builder, buf: Buf, x: number, y: number, z: number) {
  const radius = .63;
  for (let i=0; i<36; i++) {
    const a = 2*Math.PI*i/36, b = 2*Math.PI*(i+1)/36;
    const edge = (angle: number, r: number): [number,number,number] => [x+Math.cos(angle)*r,y+Math.sin(angle)*r,z];
    B.tri(buf,[x,y,z],edge(a,radius),edge(b,radius),ivory);
    B.quad(buf,edge(a,radius),edge(a,radius+.06),edge(b,radius+.06),edge(b,radius),limestone);
  }
  const stroke = (angle: number, inner: number, outer: number, width: number) => {
    const dx=Math.sin(angle), dy=Math.cos(angle);
    const point = (r: number, side: number): [number,number,number] => [x+dx*r+dy*side*width,y+dy*r-dx*side*width,z+.012];
    B.quad(buf,point(inner,1),point(outer,1),point(outer,-1),point(inner,-1),iron);
  };
  for (let i=0; i<12; i++) stroke(i*Math.PI/6,.46,.55,.019);
  stroke(-Math.PI*.36,0,.31,.034);
  stroke(Math.PI*.65,0,.45,.024);
}

/** Church on the vault over Via dei Dogi; the front looks across the lower square. */
export function birecto(B: Builder, b: Bufs, outline: Point[]) {
  const left=M(-23,35.4), right=M(-11.7,38.1);
  const porch = 2.5, eaves = 4.91;
  surface(B,b.plaster,outline,PIAZZA+eaves,rgb('#c0afa0'));
  for (let i=0; i<outline.length; i++) {
    const a=outline[i], c=outline[(i+1)%outline.length];
    // The first edge of way 1366632348 is the open south front.
    if (i) {
      B.wall(b.plaster,c[0],c[1],a[0],a[1],PIAZZA+porch,PIAZZA+eaves,ochre,.12);
      B.wall(b.plaster,a[0],a[1],c[0],c[1],PIAZZA+porch,PIAZZA+eaves,ochre,.12);
    }
  }
  const width=B.wallFrame(...left,...right,PIAZZA), cx=width*.49;
  arch(B,b.plaster,1.55,-.1,1.03,1.32,porch,0,5.3);
  B.box(b.plaster,width-.79,porch/2,-1.1,1.58,porch,2.2,limestone);
  B.box(b.plaster,width/2,porch,-.35,width,.14,1.05,limestone);
  for (const u of [width*.25,width*.75]) arch(B,b.plaster,u,porch,porch+.83,width*.22,eaves,0,.58);
  B.box(b.plaster,width/2,porch+1.05,-.72,width,2.1,.17,rgb('#ab9982'));
  B.box(b.plaster,1.5,porch+.66,-.61,.82,1.32,.10,rgb('#575448'));
  B.box(b.plaster,width/2,eaves+.035,-.15,width+.13,.12,.68,ivory);
  B.box(b.plaster,cx,eaves+1,-.39,2.54,2.02,.95,ochre);
  for (const side of [-1,1]) B.box(b.plaster,cx+side*1.15,eaves+1,.12,.15,1.90,.11,limestone);
  for (const y of [eaves+.09,eaves+1.99,eaves+2.11]) B.box(b.plaster,cx,y,-.36,2.72,.10,1.16,ivory);
  clock(B,b.plaster,cx,eaves+1.04,.105);
  const bellBase=eaves+2.16;
  arch(B,b.plaster,cx,bellBase,bellBase+.68,.38,bellBase+1.12,-.02,.48);
  B.cyl(b.plaster,cx,bellBase+.22,bellBase+.66,-.23,.22,.12,12,rgb('#675b45'));
  B.cyl(b.plaster,cx,bellBase+.62,bellBase+.96,-.23,.035,.035,6,iron);
  B.gable(b.plaster,cx,bellBase+1.12,-.25,1.34,.76,.34,limestone,ivory,false);
  B.pop();

  // Way 1072814624 records the two ends of the stairs beside the adjacent house.
  const foot=M(-12,25), head=M(-13.7,35.1);
  const dx=head[0]-foot[0], dz=head[1]-foot[1], run=Math.hypot(dx,dz);
  B.at(foot[0],PIAZZA,foot[1],Math.atan2(-dx,-dz));
  const count=28, tread=run/count;
  for (let n=0; n<count; n++) {
    const h=porch*(n+1)/count, z=-(n+.5)*tread;
    B.box(b.plaster,0,h/2,z,1.2,h,tread,limestone);
    B.box(b.plaster,-.64,(h+.34)/2,z,.11,h+.34,tread,ochre);
  }
  B.box(b.plaster,0,porch/2,-run-.54,1.3,porch,1.1,limestone);
  B.pop();
}

export function piazza(B: Builder,b: Bufs) {
  const floor=PIAZZA+.028;
  surface(B,b.ground,churchLane,PIAZZA+.008,rgb('#a79a88'));
  surface(B,b.ground,eastCourt,PIAZZA+.011,rgb('#aba397'));
  surface(B,b.ground,squareOutline,floor,rgb('#b4aba0'));
  // A darker double course of setts marks the edge of the café pavement.
  // Keep the stripe alongside the façades and leave both passages open.
  const frontage: Point[] = [[-20.7,14],[-20.7,23.4],[-13.7,23.7],[-12,24.2],[-7.6,25.1],[3.6,27.6],[8.7,28.5],[9.5,19.8]].map(([x,y])=>M(x,y));
  for (let i=1; i<frontage.length; i++) {
    const len=B.wallFrame(...frontage[i-1],...frontage[i],floor);
    for (const offset of [0,.14]) B.box(b.ground,len/2,.017,offset,len,.014,.078,rgb('#928476'));
    B.pop();
  }
  // The lower shops open onto the square under shallow fabric canopies.
  const first=M(-8.3,27.7), last=M(4.5,30.1);
  const len=B.wallFrame(...first,...last,floor);
  const awningWidth=len*.40;
  for (const start of [.18,len*.54]) {
    for (let j=0; j<12; j++) {
      const x=start+awningWidth*j/12, dx=awningWidth/12;
      const canvas= j%2 ? rgb('#cfb99b') : rgb('#f0e7d3');
      B.quad(b.plaster,[x,1.13,.025],[x,.96,.65],[x+dx,.96,.65],[x+dx,1.13,.025],canvas);
      B.box(b.plaster,x+dx/2,.90,.65,dx,.12,.025,canvas);
    }
  }
  B.pop();
  // Mapped basin, OSM way 1443108084. Small cafe tables leave the centre aisle clear.
  const [x,z]=M(5.2,22.7);
  B.cyl(b.plaster,x,floor,floor+.10,z,.82,.80,20,basalt);
  B.cyl(b.plaster,x,floor+.10,floor+.20,z,.78,.76,20,limestone);
  B.cyl(b.plaster,x,floor+.20,floor+.21,z,.65,.65,20,rgb('#779998'));
  B.cyl(b.plaster,x,floor+.21,floor+.70,z,.19,.10,12,basalt);
  B.cyl(b.plaster,x,floor+.62,floor+.75,z,.22,.39,16,limestone);
  const tables: Point[]=[[-9.4,13.4],[-4.3,15.1],[.5,17.3],[-2.9,24.1],[2.7,27.1],[-16,17.1],[-16.2,21.1],[-8.3,22.7],[6.8,19.5]];
  for (const [mx,my] of tables) {
    const [tx,tz]=M(mx,my);
    B.cyl(b.plaster,tx,floor,floor+.29,tz,.045,.036,6,iron);
    B.cyl(b.plaster,tx,floor+.29,floor+.33,tz,.24,.24,12,ivory);
    for (const side of [-1,1]) {
      B.box(b.plaster,tx+.34*side,floor+.14,tz,.19,.16,.22,rgb('#856848'));
      B.box(b.plaster,tx+.42*side,floor+.26,tz,.035,.22,.22,rgb('#956c4f'));
    }
  }
}

export function busStop(B: Builder,b: Bufs) {
  // The shelter (way 1213086863) and marked boarding point (node 5173550951)
  // occupy different spots along the inland pavement.
  const [x,z]=M(-8.4,1.1), stop=roadAt(nearRoad(x,z).s), deck=ROAD+.065;
  B.at(x,deck,z,Math.atan2(-stop.tz,stop.tx));
  const enamel=rgb('#415b55');
  B.box(b.plaster,0,1.13,0,1.32,.09,.78,enamel);
  for (const side of [-1,1]) B.box(b.plaster,.54*side,.56,-.25,.055,1.12,.07,enamel);
  B.box(b.plaster,0,.23,-.16,1.03,.09,.23,rgb('#996f50'));
  B.box(b.plaster,0,.44,-.27,1.03,.18,.06,rgb('#996f50'));
  B.pop();
  const [sx,sz]=M(5.9,6.1);
  B.at(sx,deck,sz,Math.atan2(-stop.tz,stop.tx));
  B.cyl(b.plaster,0,0,1.31,0,.037,.026,8,iron);
  B.box(b.plaster,0,1.22,.02,.35,.34,.07,rgb('#31598a'));
  B.box(b.plaster,0,1.24,.06,.22,.09,.02,ivory);
  B.box(b.plaster,0,.76,.015,.25,.31,.065,limestone);
  B.pop();
}
