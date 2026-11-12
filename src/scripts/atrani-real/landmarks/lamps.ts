// Branching street lamps on the viaduct deck, like the dark iron lanterns of the seafront photographs.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { XZ } from '../data';
import type { Materials } from '../materials';
import { InstanceBuilder } from '../buildings';
import { axisFrame } from './axis';
import { FRONT } from './viaduct';

export function createLamps(axis: XZ[], materials: Materials, deck = 11.5) {
  const frame = axisFrame(axis);
  const ib = new InstanceBuilder();
  const post = mergeGeometries([
    new THREE.BoxGeometry(0.32, 0.25, 0.32).translate(0, 0.125, 0),
    new THREE.CylinderGeometry(0.06, 0.11, 3.4, 8).translate(0, 1.95, 0),
    new THREE.BoxGeometry(1.5, 0.08, 0.08).translate(0, 3.35, 0),
    new THREE.CylinderGeometry(0.03, 0.2, 0.3, 4).translate(0, 4.15, 0),
    new THREE.CylinderGeometry(0.03, 0.17, 0.25, 4).translate(-0.7, 3.98, 0),
    new THREE.CylinderGeometry(0.03, 0.17, 0.25, 4).translate(0.7, 3.98, 0),
  ].map(g => g.toNonIndexed()))!;
  const lantern = new THREE.BoxGeometry(0.28, 0.45, 0.28);
  const positions: THREE.Vector3[] = [];
  const count = Math.max(2, Math.round(frame.length / 21));
  for (let i = 0; i < count; i++) {
    const s = (i + 0.5) * frame.length / count;
    const [x, , z] = frame.world(s, 0, FRONT - 0.8);
    const t = frame.tangent(s);
    const rot = new THREE.Matrix4().makeRotationY(-Math.atan2(t[1], t[0]));
    ib.add('lampPost', post, materials.iron, new THREE.Matrix4().makeTranslation(x, deck + 0.05, z).multiply(rot));
    for (const dx of [-0.7, 0, 0.7]) {
      const p = new THREE.Vector3(dx, dx === 0 ? 3.8 : 3.62, 0).applyMatrix4(rot).add(new THREE.Vector3(x, deck + 0.05, z));
      ib.add('lantern', lantern, materials.lantern, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z));
      if (dx === 0) positions.push(p.clone());
    }
  }
  const group = new THREE.Group();
  group.name = 'lamps';
  ib.build(group, 'lamps');
  group.traverse(o => { if ((o as THREE.Mesh).isMesh && o.name.endsWith('lantern')) o.castShadow = false; });
  return { group, anchors: {} as Record<string, [number, number, number]>, positions };
}
