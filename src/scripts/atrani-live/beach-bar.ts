import * as T from 'three';
import { Builder, mul, rgb, type P3 } from './build';
import type { Bufs, GlowLight, Lamp } from './town';

/** Summer bar in the first large arch beside the lido, facing the beach. */
export function beachBar(B: Builder, b: Bufs, width: number, floor: number, lamps: Lamp[], lights: GlowLight[]) {
  B.at(0, floor + .045, 0);
  const plaster = b.plaster;
  const chalk = rgb('#fffae9'), shade = rgb('#e4ddd0'), metal = rgb('#526567');
  const wood = rgb('#946744'), teal = rgb('#387571'), stone = rgb('#cdc3ae');
  B.box(b.stone, width / 2, -.10, -.37, width - .14, .20, 3.45, stone);

  // The serving hatch has a dark reveal and a pale shelf to catch the sun.
  const x = width * .57;
  B.box(plaster, x, .25, -1.42, 1.88, .50, .46, chalk);
  B.box(plaster, x, 1.24, -1.42, 1.88, .16, .46, chalk);
  for (const side of [-1, 1]) B.box(plaster, x + side * .889, .83, -1.42, .102, .68, .46, chalk);
  B.box(plaster, x, .83, -1.65, 1.71, .70, .045, rgb('#263e3c'));
  B.box(plaster, x+.39, .835, -1.296, .034, .66, .035, wood);
  B.box(plaster, x + .54, .75, -1.48, .45, .035, .285, wood);
  for (let i = 0; i < 4; i++) {
    const bottleX = x + .38 + i * .095, color = rgb(i % 2 ? '#648d68' : '#ba8054');
    B.cyl(plaster, bottleX, .77, .87, -1.43, .030, .029, 6, color);
    B.cyl(plaster, bottleX, .87, .92, -1.43, .015, .014, 6, color);
  }
  B.box(plaster, x, .216, -.51, 1.77, .432, .41, teal);
  B.box(plaster, x, .451, -.50, 1.91, .066, .51, chalk);
  for (let i = 0; i < 12; i++) B.box(plaster, x - .79 + i * .144, .22, -.300, .023, .38, .021, mul(teal, .67));
  B.box(plaster, x - .53, .579, -.54, .34, .19, .22, rgb('#879496'));
  B.box(plaster, x - .53, .55, -.418, .26, .090, .029, metal);
  B.box(plaster, x - .53, .61, -.412, .30, .025, .037, chalk);
  for (const dx of [-.61,-.48]) B.cyl(plaster, x + dx, .528, .575, -.388, .021, .021, 6, metal);
  for (const dx of [-.57, -.43, .39]) B.cyl(plaster, x + dx, .487, .540, -.360, .026, .032, 7, chalk);

  // The square canvas shelter peaks above the counter, just as it does in IMG_3422.
  const umbrellaX = width * .27, umbrellaZ = -.015, size = .76;
  const apex: P3 = [umbrellaX, 1.66, umbrellaZ];
  B.cyl(plaster, umbrellaX, 0, .065, umbrellaZ, .135, .105, 8, stone);
  B.cyl(plaster, umbrellaX, .065, 1.64, umbrellaZ, .028, .019, 8, wood);
  const corners: P3[] = [[-size,0,size],[size,0,size],[size,0,-size],[-size,0,-size]];
  for (let i = 0; i < 4; i++) {
    const a = corners[i], c = corners[(i + 1) % 4];
    const p: P3 = [umbrellaX + a[0], 1.025, umbrellaZ + a[2]];
    const q: P3 = [umbrellaX + c[0], 1.025, umbrellaZ + c[2]];
    const middle: P3 = [umbrellaX + (a[0] + c[0]) / 2, .987, umbrellaZ + (a[2] + c[2]) / 2];
    const fold: P3 = [umbrellaX + (a[0] + c[0]) * .22, 1.22, umbrellaZ + (a[2] + c[2]) * .22];
    const cloth = i % 2 ? shade : chalk;
    B.tri(plaster, p, middle, fold, cloth); B.tri(plaster, middle, q, fold, cloth);
    B.tri(plaster, p, fold, apex, cloth); B.tri(plaster, fold, q, apex, cloth);
    B.quad(plaster, [p[0],p[1]-.068,p[2]], [q[0],q[1]-.068,q[2]], q, p, shade);
  }
  B.cyl(plaster, umbrellaX, 1.66, 1.71, umbrellaZ, .022, .011, 6, chalk);

  const enamel = rgb('#427b93');
  const table = (u: number, z: number) => {
    B.cyl(plaster, u, 0, .032, z, .105, .115, 8, metal);
    B.cyl(plaster, u, .031, .29, z, .029, .024, 6, metal);
    B.cyl(plaster, u, .29, .325, z, .178, .178, 10, chalk);
  };
  const chair = (u: number, z: number, heading: number) => {
    B.at(u, 0, z, heading);
    for (const side of [-1,1]) for (const end of [-1,1])
      B.box(plaster, side*.073, .088, end*.073, .024, .176, .024, metal);
    B.box(plaster, 0, .18, 0, .190, .034, .18, enamel);
    for (const side of [-1,1]) B.box(plaster, side*.075, .247, -.078, .025, .15, .026, metal);
    B.box(plaster, 0, .311, -.078, .181, .060, .027, enamel);
    B.pop();
  };
  table(width * .23, .91);
  chair(width * .23 - .28, .94, 1.9); chair(width * .23 + .25, .99, -1.8);
  table(width * .66, .53);
  chair(width * .66 - .21, .72, 2.55); chair(width * .66 + .26, .58, -1.65);

  const light = new T.Vector3(x, 1.19, -1.20).applyMatrix4(B.m);
  B.box(plaster, x, 1.18, -1.20, .91, .031, .10, chalk);
  const amber = rgb('#ffcd8d');
  lamps.push({x:light.x, y:light.y, z:light.z, color:amber, size:.75});
  lights.push({x:light.x, y:light.y-.12, z:light.z+.21, color:amber, range:2.65, power:2.6});
  B.pop();
}
