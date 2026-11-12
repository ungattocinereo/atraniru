import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { TEXTURE_KINDS, generateTexture, generateRipples, PLASTER_MEAN } from '../src/lib/atrani/texgen.mjs';

const SIZE = 128;
const digest = t => createHash('sha256').update(t.map).update(t.roughness).update(t.normal).digest('hex');
const lum = (a, i) => 0.2126 * a[i] + 0.7152 * a[i + 1] + 0.0722 * a[i + 2];

test('every kind generates RGBA maps of the requested size', () => {
  assert.deepEqual(TEXTURE_KINDS, ['plaster0', 'plaster1', 'plaster2', 'masonry', 'brick', 'limestone', 'coppi', 'majolica', 'asphalt', 'pebble', 'fabric']);
  for (const kind of TEXTURE_KINDS) {
    const t = generateTexture(kind, SIZE);
    assert.equal(t.size, SIZE);
    for (const key of ['map', 'roughness', 'normal']) assert.equal(t[key].length, SIZE * SIZE * 4, `${kind}.${key}`);
  }
});

test('generation is deterministic and plaster variants differ', () => {
  assert.equal(digest(generateTexture('brick', SIZE)), digest(generateTexture('brick', SIZE)));
  const variants = ['plaster0', 'plaster1', 'plaster2'].map(k => digest(generateTexture(k, SIZE)));
  assert.equal(new Set(variants).size, 3);
});

test('maps tile without a seam', () => {
  // The wrap-around step between the last and first column (row) must look like any step inside the tile.
  for (const kind of TEXTURE_KINDS) {
    const { map } = generateTexture(kind, SIZE);
    const at = (x, y) => lum(map, (y * SIZE + x) * 4);
    const colStep = (x0, x1) => { let d = 0; for (let y = 0; y < SIZE; y++) d += Math.abs(at(x1, y) - at(x0, y)); return d; };
    const rowStep = (y0, y1) => { let d = 0; for (let x = 0; x < SIZE; x++) d += Math.abs(at(x, y1) - at(x, y0)); return d; };
    let innerH = 0, innerV = 0;
    for (let i = 1; i < SIZE; i++) { innerH = Math.max(innerH, colStep(i - 1, i)); innerV = Math.max(innerV, rowStep(i - 1, i)); }
    assert.ok(colStep(SIZE - 1, 0) <= innerH * 1.1 + SIZE, `${kind} horizontal seam ${colStep(SIZE - 1, 0)} vs ${innerH}`);
    assert.ok(rowStep(SIZE - 1, 0) <= innerV * 1.1 + SIZE, `${kind} vertical seam ${rowStep(SIZE - 1, 0)} vs ${innerV}`);
  }
});

test('plaster tone varies within ±8 % of its mean for almost every pixel', () => {
  for (const kind of ['plaster0', 'plaster1', 'plaster2']) {
    const { map } = generateTexture(kind, SIZE);
    const values = [];
    for (let i = 0; i < map.length; i += 4) values.push(lum(map, i) / 255);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    assert.ok(Math.abs(mean - PLASTER_MEAN) < 0.03, `${kind} mean ${mean}`);
    const inside = values.filter(v => Math.abs(v / mean - 1) <= 0.08).length / values.length;
    assert.ok(inside >= 0.95, `${kind}: ${inside}`);
    const spread = Math.max(...values) - Math.min(...values);
    assert.ok(spread > 0.06, `${kind} is a flat fill`);
  }
});

test('normal maps decode to unit vectors facing out', () => {
  for (const kind of TEXTURE_KINDS) {
    const { normal } = generateTexture(kind, SIZE);
    let z = 0;
    for (let i = 0; i < normal.length; i += 4) {
      const v = [0, 1, 2].map(k => normal[i + k] / 127.5 - 1);
      assert.ok(Math.abs(Math.hypot(...v) - 1) < 0.05, `${kind} normal length`);
      z += v[2];
    }
    assert.ok(z / (SIZE * SIZE) > 0.8, `${kind} mean normal z`);
  }
});

test('majolica carries both green and yellow diamonds', () => {
  const { map } = generateTexture('majolica', SIZE);
  let green = 0, yellow = 0;
  for (let i = 0; i < map.length; i += 4) {
    const [r, g, b] = [map[i], map[i + 1], map[i + 2]];
    if (g > r + 25 && g > b + 25) green++;
    if (r > 150 && g > 130 && b < r - 60) yellow++;
  }
  assert.ok(green > SIZE * SIZE * 0.15, `green ${green}`);
  assert.ok(yellow > SIZE * SIZE * 0.1, `yellow ${yellow}`);
});

test('roughness lives in the green channel and is not constant', () => {
  for (const kind of TEXTURE_KINDS) {
    const { roughness } = generateTexture(kind, SIZE);
    let min = 255, max = 0;
    for (let i = 1; i < roughness.length; i += 4) { min = Math.min(min, roughness[i]); max = Math.max(max, roughness[i]); }
    assert.ok(max - min >= 8, `${kind} roughness ${min}…${max}`);
  }
});

test('the ripple normal map for the sea tiles and is unit length', () => {
  const r = generateRipples(SIZE);
  assert.equal(r.normal.length, SIZE * SIZE * 4);
  const n = i => [0, 1, 2].map(k => r.normal[i * 4 + k] / 127.5 - 1);
  let tilt = 0;
  for (let i = 0; i < SIZE * SIZE; i++) { const v = n(i); assert.ok(Math.abs(Math.hypot(...v) - 1) < 0.05); tilt += Math.hypot(v[0], v[1]); }
  assert.ok(tilt / (SIZE * SIZE) > 0.02, 'not flat');
  // Periodic: the first column continues the last one.
  let seam = 0, inner = 0;
  for (let y = 0; y < SIZE; y++) {
    seam += Math.abs(r.normal[(y * SIZE) * 4] - r.normal[(y * SIZE + SIZE - 1) * 4]);
    inner = Math.max(inner, Math.abs(r.normal[(y * SIZE + 64) * 4] - r.normal[(y * SIZE + 63) * 4]));
  }
  assert.ok(seam / SIZE <= inner + 2);
});
