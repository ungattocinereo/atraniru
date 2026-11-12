// The dark gravel beach: rows of closed umbrellas and loungers, a boat at anchor and the rock at the east end.
import * as THREE from 'three/webgpu';
import type { Heightfield, XZ } from '../data';
import type { Materials } from '../materials';
import { InstanceBuilder, MeshBuilder, hash } from '../buildings';
import { worldUV } from './collegiata';

function inside([x, z]: XZ, ring: XZ[]) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

export function createBeach(beachRing: XZ[], rockRing: XZ[], heightfield: Heightfield, materials: Materials, viaduct: XZ[]) {
  const group = new THREE.Group();
  group.name = 'beach';
  const ib = new InstanceBuilder();
  const anchors: Record<string, [number, number, number]> = {};

  // Rows parallel to the arcade, from the arcade towards the water.
  const a = viaduct[0], b = viaduct.at(-1)!;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const t: XZ = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n: XZ = [-t[1], t[0]];
  const yaw = -Math.atan2(t[1], t[0]);
  const pole = new THREE.CylinderGeometry(0.03, 0.03, 2.3, 5).translate(0, 1.15, 0);
  const closed = new THREE.ConeGeometry(0.22, 1.6, 7).translate(0, 1.95, 0);
  const open = new THREE.ConeGeometry(1.1, 0.45, 9).translate(0, 2.35, 0);
  const lounger = new THREE.BoxGeometry(0.65, 0.3, 1.9).translate(0, 0.25, 0);
  let count = 0;
  for (let row = 0; row < 12; row++) for (let col = 0; col < 40; col++) {
    const along = 6 + col * 2.6 + (row % 2) * 1.3, across = 12 + row * 3.4;
    const p: XZ = [a[0] + t[0] * along + n[0] * across, a[1] + t[1] * along + n[1] * across];
    if (!inside(p, beachRing)) continue;
    const y = heightfield.sample(p[0], p[1]);
    if (y < 0.9) continue;                        // keep the strip by the water free
    const r = hash(row, col, 3);
    const rot = new THREE.Matrix4().makeRotationY(yaw);
    const at = new THREE.Matrix4().makeTranslation(p[0], y, p[1]).multiply(rot);
    ib.add('umbrellaPole', pole, materials.iron, at.clone());
    ib.add(r > 0.82 ? 'umbrellaOpen' : 'umbrellaClosed', r > 0.82 ? open : closed, r > 0.55 ? materials.fabricBlue : materials.fabricWhite, at.clone());
    for (const side of [-0.55, 0.55]) ib.add('lounger', lounger, side < 0 ? materials.fabricBlue : materials.fabricWhite, at.clone().multiply(new THREE.Matrix4().makeTranslation(side, 0, 0.6)));
    count++;
  }

  // A wooden gozzo at anchor a little off the beach.
  const hull = new THREE.Shape();
  hull.moveTo(-3.2, 0); hull.quadraticCurveTo(-2.2, 1.05, 0, 1.1); hull.quadraticCurveTo(2.2, 1.05, 3.4, 0);
  hull.quadraticCurveTo(2.2, -1.05, 0, -1.1); hull.quadraticCurveTo(-2.2, -1.05, -3.2, 0);
  const hullGeo = new THREE.ExtrudeGeometry(hull, { depth: 0.9, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.2, bevelSegments: 2 });
  hullGeo.rotateX(-Math.PI / 2).translate(0, -0.35, 0);
  const boat = new THREE.Mesh(worldUV(hullGeo), materials.fabricWhite);
  boat.name = 'beach:boat';
  boat.userData.keep = true; // bobs on the waves (Task 12): stays its own object
  boat.castShadow = true; boat.receiveShadow = true;
  const mid: XZ = [(a[0] + b[0]) / 2 + n[0] * 70, (a[1] + b[1]) / 2 + n[1] * 70];
  boat.position.set(mid[0], 0, mid[1]);
  boat.rotation.y = yaw + 0.5;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.12, 2.0).translate(0, 0.62, 0), materials.fabricBlue);
  trim.name = 'beach:boatTrim';
  boat.add(trim);
  group.add(boat);

  // Rock: lofted from the OSM outline to an irregular crest.
  const mb = new MeshBuilder();
  const cx = rockRing.reduce((s, p) => s + p[0], 0) / rockRing.length, cz = rockRing.reduce((s, p) => s + p[1], 0) / rockRing.length;
  const rings: [number, number, number][][] = [];
  const levels = [{ k: 1.0, y: -3 }, { k: 0.85, y: 1.2 }, { k: 0.55, y: 3.6 }, { k: 0.2, y: 5.0 }];
  const samples = 28;
  const outline = (f: number): XZ => {
    const i = Math.floor(f * rockRing.length) % rockRing.length, j = (i + 1) % rockRing.length, tt = f * rockRing.length - Math.floor(f * rockRing.length);
    return [rockRing[i][0] + (rockRing[j][0] - rockRing[i][0]) * tt, rockRing[i][1] + (rockRing[j][1] - rockRing[i][1]) * tt];
  };
  let top: [number, number, number] = [cx, -Infinity, cz];
  levels.forEach(({ k, y }, li) => {
    const ring: [number, number, number][] = [];
    for (let i = 0; i < samples; i++) {
      const [ox, oz] = outline(i / samples);
      const jitter = li === 0 ? 0 : (hash(i, li, 5) - 0.5) * 1.6;
      const yy = y + (li === 0 ? 0 : (hash(i, li, 9) - 0.5) * 1.8);
      const p: [number, number, number] = [cx + (ox - cx) * k + jitter, yy, cz + (oz - cz) * k + jitter * 0.6];
      ring.push(p);
      if (p[1] > top[1]) top = p;
    }
    rings.push(ring);
  });
  for (let l = 0; l < rings.length - 1; l++) for (let i = 0; i < samples; i++) {
    const p0 = rings[l][i], p1 = rings[l][(i + 1) % samples], q1 = rings[l + 1][(i + 1) % samples], q0 = rings[l + 1][i];
    mb.tri(materials.rock, [p0, q1, p1], [[0, 0], [0, 0], [0, 0]]);
    mb.tri(materials.rock, [p0, q0, q1], [[0, 0], [0, 0], [0, 0]]);
  }
  const cap = rings.at(-1)!;
  for (let i = 0; i < samples; i++) mb.tri(materials.rock, [cap[i], [cx, 6.2, cz], cap[(i + 1) % samples]], [[0, 0], [0, 0], [0, 0]]);
  mb.build(group, 'rock');
  group.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.name.startsWith('rock')) {
      const g = m.geometry;
      // Orientation of the lofted rings depends on the OSM winding: face every triangle away from the centre.
      const p = g.getAttribute('position'), nrm = g.getAttribute('normal');
      for (let i = 0; i < p.count; i += 3) {
        const mx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3 - cx, mz = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3 - cz;
        const ny = nrm.getY(i), nx = nrm.getX(i), nz = nrm.getZ(i);
        if (nx * mx + nz * mz + ny * 0.5 < 0) {
          for (const k of ['X', 'Y', 'Z'] as const) { const v = p[`get${k}`](i + 1); p[`set${k}`](i + 1, p[`get${k}`](i + 2)); p[`set${k}`](i + 2, v); }
        }
      }
      g.computeVertexNormals();
      worldUV(g);
    }
  });
  anchors['headland.rock.top'] = [cx, 6.2, cz];
  ib.build(group, 'beach');
  return { group, anchors, boat, umbrellas: count };
}
