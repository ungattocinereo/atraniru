import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeTerrain } from '../src/lib/atrani/heightfield.mjs';

function plane(fn, meta = { width: 271, height: 221, cell: 1, originX: -70, originZ: -70 }) {
  const values = [];
  for (let j = 0; j < meta.height; j++) for (let i = 0; i < meta.width; i++) values.push(fn(meta.originX + i * meta.cell, meta.originZ + j * meta.cell));
  const minY = Math.min(...values), maxY = Math.max(...values);
  const buffer = new ArrayBuffer(values.length * 2);
  const view = new DataView(buffer);
  values.forEach((y, k) => view.setUint16(k * 2, Math.round((y - minY) / (maxY - minY) * 65535), true));
  return { meta: { ...meta, minY, maxY, source: 'synthetic', license: 'none' }, buffer };
}

test('bilinear samples reproduce a plane, edges clamp, normals point up', () => {
  const { meta, buffer } = plane((x, z) => 0.5 * x - 0.25 * z + 10);
  const hf = decodeTerrain(meta, buffer);
  assert.ok(Math.abs(hf.sample(12.3, -7.7) - (0.5 * 12.3 + 0.25 * 7.7 + 10)) < 0.02);
  assert.equal(hf.sample(-9999, 0), hf.sample(-70, 0));
  assert.equal(hf.sample(0, 9999), hf.sample(0, 150));
  const n = hf.normal(0, 0); assert.ok(n[1] > 0 && Math.abs(Math.hypot(...n) - 1) < 1e-6);
  assert.ok(n[0] < 0 && n[2] > 0);                      // rises to +x and to −z → normal leans −x, +z
  assert.equal(hf.meta, meta);
});

test('short buffers are rejected with a terrain error', () => {
  const { meta } = plane(() => 1);
  assert.throws(() => decodeTerrain(meta, new ArrayBuffer(8)), /terrain/i);
});

import { readFileSync, statSync } from 'node:fs';
test('real terrain: church on the rock, sea in front, deck over the arches, compact file', () => {
  const meta = JSON.parse(readFileSync(new URL('../public/atrani-real/terrain.json', import.meta.url), 'utf8'));
  const bin = readFileSync(new URL('../public/atrani-real/terrain.bin', import.meta.url));
  const hf = decodeTerrain(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  const data = JSON.parse(readFileSync(new URL('../src/data/atrani/footprints.json', import.meta.url), 'utf8'));
  const church = data.footprints.find(f => f.role === 'collegiata');
  const y = hf.sample(...church.centroid);
  assert.ok(y > 8 && y < 40, `church ground ${y}`);
  assert.ok(hf.sample(50, 140) < 0);
  const inner = data.viaduct.slice(2, -2);
  for (const [x, z] of inner) assert.ok(Math.abs(hf.sample(x, z) - meta.deck) < 0.5, `deck at ${x},${z}: ${hf.sample(x, z)}`);
  assert.ok(statSync(new URL('../public/atrani-real/terrain.bin', import.meta.url)).size < 150 * 1024);
  assert.ok(meta.license && meta.source);
});

test('real terrain: the sea floor leaves the water line gently (no sawtooth at the shore)', () => {
  const meta = JSON.parse(readFileSync(new URL('../public/atrani-real/terrain.json', import.meta.url), 'utf8'));
  const bin = readFileSync(new URL('../public/atrani-real/terrain.bin', import.meta.url));
  const hf = decodeTerrain(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  let checked = 0;
  for (let x = 20; x <= 140; x += 5) {
    let z = 0;
    while (z < 148 && hf.sample(x, z) >= 0) z += 0.25;
    if (z >= 148) continue;
    // Steepest 1 m step within 4 m either side of the crossing, measured along z.
    let steepest = 0;
    for (let d = -4; d < 4; d += 0.5) steepest = Math.max(steepest, Math.abs(hf.sample(x, z + d + 1) - hf.sample(x, z + d)));
    assert.ok(steepest < 0.6, `shore at x=${x}, z=${z}: ${steepest.toFixed(2)} m per m`);
    checked++;
  }
  assert.ok(checked >= 15, `checked ${checked} transects`);
});
