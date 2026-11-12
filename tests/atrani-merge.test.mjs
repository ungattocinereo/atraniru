import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeByMaterial } from '../src/lib/atrani/merge.mjs';

const box = () => new THREE.BoxGeometry(1, 1, 1);

test('meshes sharing a material collapse into one, instances are expanded in world space', () => {
  const stone = new THREE.MeshStandardMaterial({ name: 'stone' });
  const glass = new THREE.MeshStandardMaterial({ name: 'glass' });
  const root = new THREE.Group();
  const a = new THREE.Mesh(box(), stone); a.position.set(10, 0, 0);
  const sub = new THREE.Group(); sub.position.set(0, 5, 0);
  const b = new THREE.Mesh(box(), stone); sub.add(b);
  const inst = new THREE.InstancedMesh(box(), stone, 2);
  inst.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, 20));
  inst.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 0, -20));
  const c = new THREE.Mesh(box(), glass);
  root.add(a, sub, inst, c);
  root.updateMatrixWorld(true);

  const merged = mergeByMaterial(root);
  assert.equal(merged.children.length, 2);
  const stoneMesh = merged.children.find(m => m.material === stone);
  assert.equal(stoneMesh.geometry.getAttribute('position').count, 36 * 4);
  stoneMesh.geometry.computeBoundingBox();
  const bb = stoneMesh.geometry.boundingBox;
  assert.deepEqual([bb.min.z, bb.max.z, bb.max.x, bb.max.y], [-20.5, 20.5, 10.5, 5.5]);
  assert.ok(stoneMesh.castShadow && stoneMesh.receiveShadow);
  assert.ok(!(stoneMesh instanceof THREE.InstancedMesh));
});

test('missing attributes are filled with defaults so geometries with different layouts still merge', () => {
  const m = new THREE.MeshStandardMaterial();
  const root = new THREE.Group();
  const tinted = box();
  tinted.setAttribute('color', new THREE.Float32BufferAttribute(new Array(24 * 3).fill(0.5), 3));
  const arch = box();
  arch.setAttribute('archIndex', new THREE.Float32BufferAttribute(new Array(24).fill(3), 1));
  root.add(new THREE.Mesh(tinted, m), new THREE.Mesh(arch, m));
  root.updateMatrixWorld(true);
  const [mesh] = mergeByMaterial(root).children;
  const color = mesh.geometry.getAttribute('color'), index = mesh.geometry.getAttribute('archIndex');
  assert.equal(color.count, 72);
  assert.equal(color.getX(0), 0.5);
  assert.equal(color.getX(71), 1);
  assert.equal(index.getX(0), -1);
  assert.equal(index.getX(71), 3);
});

test('meshes flagged keep stay separate and untouched', () => {
  const m = new THREE.MeshStandardMaterial();
  const root = new THREE.Group();
  const boat = new THREE.Mesh(box(), m); boat.userData.keep = true; boat.name = 'beach:boat';
  const trim = new THREE.Mesh(box(), m); boat.add(trim);
  root.add(new THREE.Mesh(box(), m), boat);
  root.updateMatrixWorld(true);
  const merged = mergeByMaterial(root);
  assert.equal(merged.children.length, 2);
  assert.ok(merged.children.includes(boat));
  assert.ok(boat.children.includes(trim), 'children of a kept object stay with it');
  const other = merged.children.find(c => c !== boat);
  assert.equal(other.geometry.getAttribute('position').count, 36, 'kept subtree is not merged as well');
});

test('per-instance AO becomes a bakedAO attribute on each expanded copy', () => {
  const m = new THREE.MeshStandardMaterial();
  const root = new THREE.Group();
  const inst = new THREE.InstancedMesh(box(), m, 2);
  inst.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, 0));
  inst.setMatrixAt(1, new THREE.Matrix4().makeTranslation(5, 0, 0));
  inst.userData.instanceAO = new Float32Array([0.4, 0.9]);
  root.add(inst);
  root.updateMatrixWorld(true);
  const ao = mergeByMaterial(root).children[0].geometry.getAttribute('bakedAO');
  assert.equal(ao.count, 72);
  assert.ok(Math.abs(ao.getX(0) - 0.4) < 1e-6 && Math.abs(ao.getX(71) - 0.9) < 1e-6);
});
