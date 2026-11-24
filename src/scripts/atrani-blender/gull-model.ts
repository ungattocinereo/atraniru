import * as THREE from 'three';

const IVORY = '#DED7CB';
const GREY = '#949CA2';
const PRIMARY = '#41474D';
const OCHRE = '#C79A54';

// Metres in the diorama. Open wings span 3.8 m and the standing silhouette is 1.75 m long.
export function gullModel(inFlight: boolean) {
  const xyz: number[] = [], normals: number[] = [], colors: number[] = [], wings: number[] = [];
  function add(mesh: THREE.BufferGeometry, tint: string, wing = 0) {
    const geometry = mesh.index ? mesh.toNonIndexed() : mesh;
    const position = geometry.attributes.position, normal = geometry.attributes.normal;
    const color = new THREE.Color(tint);
    for (let i = 0; i < position.count; i++) {
      xyz.push(position.getX(i), position.getY(i), position.getZ(i));
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      colors.push(color.r, color.g, color.b);
      wings.push(wing);
    }
    geometry.dispose();
    if (mesh !== geometry) mesh.dispose();
  }
  function oval(x: number, y: number, z: number, width: number, height: number, length: number, col: string, tilt = 0) {
    const shape = inFlight ? new THREE.OctahedronGeometry(1) : new THREE.SphereGeometry(1, width > 0.09 ? 8 : 6, height > 0.1 ? 5 : 3);
    add(shape.scale(width, height, length).rotateX(tilt).translate(x, y, z), col);
  }
  function plate(points: number[][], tint: string, wing = 0) {
    const plate = new THREE.BufferGeometry();
    const vertices: number[] = [];
    for (let i = 1; i < points.length - 1; i++) vertices.push(...points[0], ...points[i], ...points[i + 1]);
    plate.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    plate.computeVertexNormals();
    add(plate, tint, wing);
  }

  const height = inFlight ? 0.12 : 0.46;
  oval(0, height, -0.08, 0.23, 0.25, 0.50, IVORY, inFlight ? 0 : -0.17);
  oval(0, height + (inFlight ? 0.09 : 0.26), 0.33, 0.15, 0.16, 0.20, IVORY);
  const head = height + (inFlight ? 0.12 : 0.36);
  oval(0, head, 0.49, 0.153, 0.145, 0.17, IVORY);
  oval(0, head - 0.035, 0.66, 0.073, 0.049, 0.15, OCHRE, 0.12);
  oval(0, height + 0.06, -0.61, 0.16, 0.05, 0.24, IVORY, 0.13);
  for (const side of [-1, 1]) {
    if (!inFlight) {
      oval(side * 0.128, head + 0.025, 0.57, 0.027, 0.027, 0.027, PRIMARY);
      oval(side * 0.147, height + 0.135, -0.23, 0.13, 0.10, 0.46, GREY, 0.20);
      oval(side * 0.123, height + 0.10, -0.60, 0.09, 0.053, 0.20, PRIMARY, 0.22);
      oval(side * 0.105, 0.15, 0.02, 0.035, 0.14, 0.038, OCHRE, 0.11);
      oval(side * 0.105, 0.025, 0.07, 0.048, 0.025, 0.086, OCHRE);
      continue;
    }
    const panel = (points: number[][], tint: string) => {
      const mirrored = points.map(([x, y, z]) => [x * side, y, z]);
      plate(side < 0 ? mirrored.reverse() : mirrored, tint, side);
    };
    panel([[0.13,0.27,0.15], [0.62,0.31,0.23], [1.03,0.30,0.14], [1.31,0.25,-0.13], [1.05,0.23,-0.39], [0.47,0.22,-0.44], [0.14,0.22,-0.30]], GREY);
    panel([[1.03,0.30,0.14], [1.42,0.29,0.07], [1.90,0.13,-0.37], [1.60,0.18,-0.31], [1.72,0.13,-0.46], [1.43,0.19,-0.39], [1.47,0.15,-0.51], [1.05,0.23,-0.39], [1.31,0.25,-0.13]], PRIMARY);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('aColour', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aWing', new THREE.Float32BufferAttribute(wings, 1));
  return geometry;
}
