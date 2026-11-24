import * as THREE from 'three';
import { Kit, PART } from './meshkit';

type Rib = [z: number, halfBeam: number, keel: number, sheer: number];
type HullBand = [height: number, beam: number, part: number];

// The chine flares upward and the painted boot stripe follows each curved rib. A pointed
// bow and a raised stern can be described independently, without a rectangular deck skirt.
function hull(k: Kit, ribs: Rib[], bands: HullBand[], deck = PART.deck) {
  function point(i: number, j: number, side: number) {
    const [z, beam, keel, sheer] = ribs[i];
    const [height, width] = bands[j];
    return [beam * width * side, keel + height * (sheer - keel), z];
  }
  for (let i = 0; i < ribs.length - 1; i++) {
    for (let j = 0; j < bands.length - 1; j++) {
      k.quad(point(i,j,1), point(i,j+1,1), point(i+1,j+1,1), point(i+1,j,1), bands[j][2]);
      k.quad(point(i,j+1,-1), point(i,j,-1), point(i+1,j,-1), point(i+1,j+1,-1), bands[j][2]);
    }
    const high = bands.length - 1;
    k.quad(point(i,high,-1), point(i+1,high,-1), point(i+1,high,1), point(i,high,1), deck);
    k.quad(point(i,0,-1), point(i,0,1), point(i+1,0,1), point(i+1,0,-1), PART.hull);
  }
  for (let j = 0; j < bands.length - 1; j++) {
    const n = ribs.length - 1;
    k.quad(point(0,j,-1), point(0,j+1,-1), point(0,j+1,1), point(0,j,1), bands[j][2]);
    k.quad(point(n,j,1), point(n,j+1,1), point(n,j+1,-1), point(n,j,-1), bands[j][2]);
  }
}

export function motorGeometry() {
  const result = new Kit();
  const variants: number[] = [];
  for (let variant = 0; variant < 3; variant++) {
    const k = new Kit();
    const rib = variant === 1 ? 1.18 : 1;
    hull(k, [
      [-3.8, 0.80 * rib, -0.47, 0.46], [-3.3, 1.12 * rib, -0.62, 0.57],
      [-2.0, 1.25 * rib, -0.69, 0.60], [0, 1.27 * rib, -0.71, 0.64],
      [1.55, 1.15 * rib, -0.63, 0.73], [2.60, 0.79 * rib, -0.47, 0.87],
      [3.45, 0.38 * rib, -0.24, 1.05], [3.82, 0.06, 0.15, 1.09],
    ], [[0,0.12,PART.hull], [0.31,0.72,PART.hull], [0.52,0.9,PART.tint2],
        [0.66,0.95,PART.tint], [0.92,1,PART.tint2], [1,0.97,PART.deck]]);
    if (variant === 2) {
      // RIB: oval inflatable collars, tapering around the console into the bow.
      for (const side of [-1, 1]) for (const [z, half, len] of [[-2.15,1.05,2.55], [0.08,1.15,2.25], [1.94,0.98,1.74], [2.96,0.61,1.14]]) {
        k.box(side * half, 0.73 + Math.max(0, z) * 0.1, z, 0.55, 0.50, len, PART.hull, 0.12, len * 0.24);
      }
      k.box(0, 1.10, 0.60, 0.75, 0.90, 0.64, PART.tint, 0.14, 0.15);
      k.box(0, 1.65, 0.83, 0.68, 0.42, 0.15, PART.glass, 0.09);
    } else if (variant === 1) {
      // Wooden gozzo with a pale awning over its open cockpit.
      for (const x of [-0.9, 0.9]) for (const z of [-2.1, 0.45]) k.post(x, 0.62, z, 0.06, 1.62, PART.trim, 5);
      k.box(0, 2.25, -0.83, 2.12, 0.26, 3.45, PART.tint, 0.17, 0.50);
      k.box(0, 0.92, 0.63, 1.68, 0.30, 0.28, PART.trim);
    } else {
      // Day cruiser: foredeck, raked wraparound screen, open upholstered cockpit.
      k.loft([{ z:0.20, wb:0.70, wt:0.58, y0:0.84, y1:1.55 }, { z:0.95, wb:0.90, wt:0.78, y0:0.84, y1:1.52 },
        { z:1.24, wb:0.84, wt:0.57, y0:0.84, y1:1.21 }], { side:PART.glass, top:PART.glass });
      k.box(0, 0.85, 1.69, 1.48, 0.23, 1.0, PART.tint, 0.19, 0.25);
    }
    k.box(0, 0.80, -2.24, 1.57, 0.32, 0.78, PART.trim, 0.095, 0.19);
    k.box(0, 0.76, -3.90, 0.66, 0.86, 0.72, PART.hull, 0.14, 0.17);
    k.box(0, 1.12, -3.94, 0.64, 0.46, 0.66, PART.dark, 0.10, 0.18);
    k.box(0.38, 1.20, -0.61, 0.42, 0.76, 0.44, PART.light, 0.09, 0.11);
    k.post(0.38, 1.57, -0.56, 0.20, 0.37, PART.helmet, 7, 0.16);
    variants.push(...Array<number>(k.part.length).fill(variant));
    result.pos.push(...k.pos);
    result.nor.push(...k.nor);
    result.part.push(...k.part);
  }
  const geometry = result.geometry();
  geometry.setAttribute('aVariant', new THREE.Float32BufferAttribute(variants, 1));
  return geometry;
}

export function ferryGeometry() {
  const k = new Kit();
  hull(k, [[-17,3.45,-1.08,2.65], [-16.25,3.86,-1.25,2.70], [-13,4.02,-1.38,2.75],
    [-5,4.06,-1.43,2.78], [4,3.98,-1.41,2.82], [10,3.62,-1.27,2.91],
    [13.7,2.45,-0.96,3.10], [16.05,0.91,-0.37,3.42], [17,0.08,0.48,3.60]],
    [[0,0.15,PART.hull], [0.26,0.77,PART.hull], [0.41,0.94,PART.tint2],
      [0.48,0.96,PART.tint], [0.94,1,PART.tint], [1,0.985,PART.tint]]);
  // The passenger cabin and forward wheelhouse are raked into the bow. Each glass opening
  // has its own mullions so the side remains legible at zoom and when lit at night.
  k.loft([{ z:-11.6,wb:3.4,wt:3.23,y0:2.68,y1:5.66 }, { z:-9.5,wb:3.62,wt:3.49,y0:2.68,y1:5.91 },
    { z:7.7,wb:3.62,wt:3.42,y0:2.7,y1:5.91 }, { z:11.5,wb:2.76,wt:2.08,y0:2.74,y1:5.58 }],
    { side:PART.tint, top:PART.roof });
  k.loft([{ z:-8.8,wb:3.16,wt:3.03,y0:5.8,y1:7.86 }, { z:5.9,wb:3.16,wt:3.03,y0:5.8,y1:7.96 },
    { z:9.9,wb:2.66,wt:1.98,y0:5.8,y1:7.78 }], { side:PART.tint, top:PART.roof });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const z = -9.1 + i * 1.62;
      k.box(side * (z < 7.7 ? 3.56 : 3.1), 4.49, z, 0.21, 0.84, 1.16, PART.window);
    }
    for (let i = 0; i < 8; i++) k.box(side * 3.12, 7.03, -7.9 + i * 1.69, 0.14, 0.65, 1.21, PART.window);
    k.box(side * 2.71, 7.09, 7.87, 0.16, 0.75, 1.48, PART.glass);
    k.box(side * 0.5, 7.02, 9.57, 0.83, 0.64, 0.68, PART.window);
    k.box(side * 3.14, 3.40, -13.9, 0.08, 0.17, 3.6, PART.tint2);
    for (let i = 0; i < 4; i++) k.post(side * 3.14, 2.7, -15.55 + i * 1.06, 0.045, 0.74, PART.trim, 5);
  }
  k.post(0, 7.80, -7.3, 0.84, 1.55, PART.tint2, 10, 0.70);
  k.post(0, 9.29, -7.3, 0.705, 0.20, PART.dark, 10);
  k.post(0, 7.80, 4.1, 0.09, 2.14, PART.tint, 6, 0.05);
  k.box(0, 9.14, 4.1, 2.35, 0.09, 0.09, PART.tint);
  return k.geometry();
}

// Detail pieces are authored in the unit hull's frame and instanced over the six
// baked boats. The web deck pieces retain the original hulls and their baked light.
export function smallBoatDetails() {
  const k = new Kit();
  for (const z of [-0.42, 0, 0.43]) k.box(0, 0, z, 0.78, 0.058, 0.103, PART.deck, 0.015);
  for (const x of [-0.37, 0.31]) {
    k.box(x, 0.07, -0.05, 0.035, 0.045, 1.03, PART.trim);
    k.box(x, 0.07, -0.63, 0.092, 0.045, 0.26, PART.deck, 0.012, 0.03);
  }
  for (const side of [-1, 1]) {
    for (const [z, width, len] of [[-0.43, 0.45, 0.40], [0, 0.49, 0.48], [0.40, 0.41, 0.32]]) {
      k.box(side * width, -0.025, z, 0.036, 0.056, len, PART.tint2, 0.005);
    }
  }
  return k.geometry();
}
