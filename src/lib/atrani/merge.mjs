// Collapses a built figure into one mesh per material (instances expanded in world space), to keep draw calls in budget.
// Missing attributes are filled with neutral defaults so meshes with different layouts can share a material.
import { BufferGeometry, Float32BufferAttribute, Group, Matrix3, Matrix4, Mesh } from 'three';

const DEFAULTS = { color: 1, archIndex: -1, bakedAO: 1 };
const SKIP = new Set(['position', 'normal']);

/** One non-indexed copy of `geometry` transformed by `matrix`; returns plain arrays per attribute. */
function bake(geometry, matrix) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const normalMatrix = new Matrix3().getNormalMatrix(matrix);
  const e = matrix.elements, ne = normalMatrix.elements;
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  const count = pos.count;
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    position[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    position[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    position[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    if (nor) {
      const a = nor.getX(i), b = nor.getY(i), c = nor.getZ(i);
      let nx = ne[0] * a + ne[3] * b + ne[6] * c, ny = ne[1] * a + ne[4] * b + ne[7] * c, nz = ne[2] * a + ne[5] * b + ne[8] * c;
      const l = Math.hypot(nx, ny, nz) || 1;
      normal[i * 3] = nx / l; normal[i * 3 + 1] = ny / l; normal[i * 3 + 2] = nz / l;
    }
  }
  const attributes = { position: { array: position, itemSize: 3 }, normal: { array: normal, itemSize: 3 } };
  for (const [name, attr] of Object.entries(g.attributes)) {
    if (SKIP.has(name)) continue;
    const array = new Float32Array(count * attr.itemSize);
    for (let i = 0; i < count; i++) for (let c = 0; c < attr.itemSize; c++) array[i * attr.itemSize + c] = attr.getComponent(i, c);
    attributes[name] = { array, itemSize: attr.itemSize };
  }
  if (g !== geometry) g.dispose();
  return { count, attributes };
}

/**
 * Returns a new Group with one Mesh per material, built from every Mesh/InstancedMesh under `root`
 * (world matrices must be current). Objects with `userData.keep` are moved over as they are.
 */
export function mergeByMaterial(root, { name = 'figure' } = {}) {
  const groups = new Map();
  const kept = [];
  const walk = object => {
    if (object.userData.keep) { kept.push(object); return; }
    object.children.forEach(walk);
    if (object.isMesh) collect(object);
  };
  const collect = object => {
    if (Array.isArray(object.material)) throw new Error(`merge: multi-material mesh ${object.name}`);
    let entry = groups.get(object.material);
    if (!entry) { entry = { parts: [], names: new Set() }; groups.set(object.material, entry); }
    entry.names.add(object.name);
    if (object.isInstancedMesh) {
      const m = new Matrix4();
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, m);
        const part = bake(object.geometry, new Matrix4().multiplyMatrices(object.matrixWorld, m));
        const ao = object.userData.instanceAO;
        if (ao) part.attributes.bakedAO = { array: new Float32Array(part.count).fill(ao[i]), itemSize: 1 };
        entry.parts.push(part);
      }
    } else entry.parts.push(bake(object.geometry, object.matrixWorld));
  };
  walk(root);
  const out = new Group();
  out.name = name;
  for (const [material, { parts, names }] of groups) {
    const layout = new Map();
    for (const part of parts) for (const [key, a] of Object.entries(part.attributes)) layout.set(key, Math.max(layout.get(key) ?? 0, a.itemSize));
    const total = parts.reduce((s, p) => s + p.count, 0);
    const geometry = new BufferGeometry();
    for (const [key, itemSize] of layout) {
      const array = new Float32Array(total * itemSize);
      let offset = 0;
      for (const part of parts) {
        const a = part.attributes[key];
        if (a && a.itemSize === itemSize) array.set(a.array, offset * itemSize);
        else {
          const fill = DEFAULTS[key] ?? 0;
          for (let i = 0; i < part.count; i++) for (let c = 0; c < itemSize; c++) {
            // A 3-wide colour widened to 4 keeps its rgb and gets alpha 1.
            array[(offset + i) * itemSize + c] = a && c < a.itemSize ? a.array[i * a.itemSize + c] : (key === 'color' ? 1 : fill);
          }
        }
        offset += part.count;
      }
      geometry.setAttribute(key, new Float32BufferAttribute(array, itemSize));
    }
    geometry.computeBoundingSphere();
    const mesh = new Mesh(geometry, material);
    mesh.name = `${name}:${material.name || [...names][0] || 'mesh'}`;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.sources = [...names];
    out.add(mesh);
  }
  for (const object of kept) {
    object.updateWorldMatrix(true, false);
    object.matrixWorld.decompose(object.position, object.quaternion, object.scale);
    out.add(object);
  }
  return out;
}
