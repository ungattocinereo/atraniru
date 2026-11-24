import * as T from 'three';
import { Buf, Builder, rgb, type P3, type RGB } from './build';

const wardrobes = [
  { shirt:'#579bae', trousers:'#424f68', shoes:'#f1dbbf', skin:'#d9a07c', hair:'#52382b' },
  { shirt:'#f5e6c8', trousers:'#47767b', shoes:'#a9583a', skin:'#b87c56', hair:'#342c29' },
  { shirt:'#df7857', trousers:'#476584', shoes:'#f2dcbd', skin:'#a46a4c', hair:'#3e302c' },
  { shirt:'#529b86', trousers:'#e4c89f', shoes:'#4c514f', skin:'#e6b598', hair:'#886349' },
];
const headForm = new T.SphereGeometry(1, 6, 4);

export function resident(b: Builder, buf: Buf, variant: number) {
  const outfit = wardrobes[variant], shirt = rgb(outfit.shirt), pants = rgb(outfit.trousers);
  const skin = rgb(outfit.skin), hair = rgb(outfit.hair), shoes = rgb(outfit.shoes);
  const point = new T.Vector3();
  const up = new T.Vector3(0, 1, 0), direction = new T.Vector3(), quaternion = new T.Quaternion();
  const matrix = new T.Matrix4();

  function limb(from: P3, to: P3, bottom: number, top: number, colour: RGB) {
    direction.set(to[0]-from[0], to[1]-from[1], to[2]-from[2]);
    const length = direction.length();
    quaternion.setFromUnitVectors(up, direction.normalize());
    matrix.makeRotationFromQuaternion(quaternion).setPosition(...from);
    b.push(matrix);
    b.cyl(buf, 0, 0, length, 0, bottom, top, 9, colour);
    b.pop();
  }
  function oval(x: number, y: number, z: number, rx: number, ry: number, rz: number, colour: RGB) {
    const positions = headForm.getAttribute('position'), indices = headForm.getIndex()!;
    for (let j=0; j<indices.count; j++) {
      const i=indices.getX(j), u=positions.getX(i), v=positions.getY(i), w=positions.getZ(i);
      direction.set(u/rx,v/ry,w/rz).transformDirection(b.m);
      point.set(x+u*rx,y+v*ry,z+w*rz).applyMatrix4(b.m);
      buf.vert(point.x,point.y,point.z,direction.x,direction.y,direction.z,colour);
    }
  }

  const stride = variant % 2 ? .085 : -.06;
  for (const side of [-1,1]) {
    const knee: P3 = [side*.12,.46,side*stride+.036];
    const ankle: P3 = [side*.145,.10,side*stride];
    limb(ankle,knee,.067,.083,pants);
    limb(knee,[side*.107,.90,0],.083,.103,pants);
    oval(ankle[0],.084,ankle[2]+.047,.091,.070,.157,shoes);
  }
  oval(0,.89,0,.205,.116,.14,pants);
  // Tapered rings give the shirt a shoulder line, a hem and a neck opening.
  const bands = [[.87,.205,.142],[1.07,.217,.147],[1.098,.222,.149],
    [1.17,.235,.153],[1.198,.240,.155],[1.265,.245,.147],[1.33,.122,.095]];
  for (let level=1; level<bands.length; level++) {
    const lower=bands[level-1], upper=bands[level];
    const colour=variant===1 && (level===2 || level===4) ? rgb('#4c7582') : shirt;
    const ring = ([y,rx,rz]: number[], angle: number): P3 => [Math.cos(angle)*rx,y,-Math.sin(angle)*rz];
    for (let j=0;j<12;j++) {
      const a=j*Math.PI/6, c=(j+1)*Math.PI/6;
      b.quad(buf,ring(lower,a),ring(lower,c),ring(upper,c),ring(upper,a),colour);
    }
  }
  for (const side of [-1,1]) {
    const elbow: P3=[side*.298,1.005,-side*stride];
    const hand: P3=[side*.314,.808,.062-side*stride];
    const cuff: P3=[side*.278,1.103,-side*stride*.6];
    limb(hand,elbow,.044,.055,skin);
    limb(elbow,cuff,.055,.065,skin);
    limb(cuff,[side*.192,1.253,0],.083,.092,shirt);
    oval(hand[0],hand[1]-.026,hand[2],.047,.072,.045,skin);
  }
  b.cyl(buf,0,1.265,1.425,0,.074,.083,10,skin);
  oval(0,1.49,.012,.148,.171,.131,skin);
  oval(0,1.484,.139,.032,.039,.03,skin);
  oval(0,1.606,-.012,.149,.085,.139,hair);
  if (variant===1) oval(0,1.583,-.115,.107,.114,.09,hair);
  if (variant===3) {
    oval(0,1.662,-.002,.144,.078,.139,rgb('#ddac61'));
    oval(0,1.635,.036,.183,.019,.184,rgb('#ddac61'));
  }
}
