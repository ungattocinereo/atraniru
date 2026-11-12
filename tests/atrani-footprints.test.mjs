import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VIADUCT_WAY_IDS, COLLEGIATA_WAY_ID, BEACH_WAY_ID, ROCK_WAY_ID,
  buildFootprints, buildPlate, resolveHeights, facadeEdges, bayPositions, signedArea, polygonArea, viaductAxis, osmRing,
} from '../src/lib/atrani/footprints.mjs';
import { toGeo } from '../src/lib/atrani/frame.mjs';

const geo = pts => pts.map(([x, z]) => { const [lat, lon] = toGeo(x, z); return { lat, lon }; });
// Clockwise on the map (north up) is negative in (x, z); closed like OSM.
const square = (x, z, s) => geo([[x, z], [x, z + s], [x + s, z + s], [x + s, z], [x, z]]);
const synthetic = {
  elements: [
    { type: 'way', id: 1, tags: { building: 'yes', name: 'Uno' }, geometry: square(0, 0, 10) },
    { type: 'way', id: 2, tags: { building: 'church' }, geometry: square(20, 0, 8) },
    { type: 'way', id: 3, tags: { building: 'yes' }, geometry: square(40, 0, 6) },
  ],
};
const curation = {
  defaults: { floorHeight: 3.2, parapet: 1.0, plateMargin: 10 },
  buildings: {
    1: { role: null, floors: 4, roof: 'flat', tint: 'white', bays: null, balconies: false, note: 'test' },
    2: { role: 'collegiata', floors: 3, roof: 'gable', tint: 'cream', bays: 3, balconies: false, baseY: 5, eaveY: 20, note: 'test' },
  },
};

test('constants name the surveyed OSM ways', () => {
  assert.deepEqual(VIADUCT_WAY_IDS, [524219410, 524219411]);
  assert.equal(COLLEGIATA_WAY_ID, 121670306);
  assert.equal(BEACH_WAY_ID, 147039299);
  assert.equal(ROCK_WAY_ID, 904159105);
});

test('buildFootprints keeps only curated buildings with positive open rings', () => {
  const out = buildFootprints(synthetic, curation).sort((a, b) => a.id - b.id);
  assert.deepEqual(out.map(f => f.id).sort(), [1, 2]);          // некурированное не попало
  assert.ok(signedArea(out[0].ring) > 0);
  assert.notDeepEqual(out[0].ring[0], out[0].ring.at(-1));
  assert.equal(out[0].ring.length, 4);
  assert.equal(out[0].name, 'Uno');
  assert.equal(out[1].role, 'collegiata');
  assert.ok(Math.abs(out[0].area - 100) < 0.5);
  assert.ok(Math.abs(out[0].centroid[0] - 5) < 0.05 && Math.abs(out[0].centroid[1] - 5) < 0.05);
  assert.equal(out[1].baseY, 5); assert.equal(out[1].eaveY, 20); assert.equal(out[0].baseY, null);
});

test('resolveHeights uses the lowest terrain sample and floor count, explicit values win', () => {
  const [fp] = buildFootprints(synthetic, curation).filter(f => f.id === 1);
  assert.deepEqual(resolveHeights({ ...fp, floors: 3, baseY: null, eaveY: null },
    { sample: () => 10 }, { floorHeight: 3.2 }), { baseY: 10, eaveY: 19.6 });
  assert.deepEqual(resolveHeights({ ...fp, floors: 3, baseY: null, eaveY: null },
    { sample: (x, z) => 10 + x + z }, { floorHeight: 3 }), { baseY: 10, eaveY: 19 });
  assert.deepEqual(resolveHeights({ ...fp, floors: 3, baseY: 2, eaveY: 30 },
    { sample: () => 10 }, { floorHeight: 3.2 }), { baseY: 2, eaveY: 30 });
});

test('facade edges carry outward unit normals and flag the north wall as rear', () => {
  const sq = { ring: [[0, 0], [10, 0], [10, 10], [0, 10]] };
  const edges = facadeEdges(sq);
  assert.equal(edges.length, 4);
  assert.equal(edges.filter(e => e.rear).length, 1);
  assert.ok(edges.every(e => Math.abs(Math.hypot(...e.normal) - 1) < 1e-9 && e.length === 10));
  const rear = edges.find(e => e.rear);
  assert.ok(rear.a[1] === 0 && rear.b[1] === 0);              // z = 0 is the north side
  const south = edges.find(e => e.a[1] === 10 && e.b[1] === 10);
  assert.ok(south.normal[1] > 0.99);
});

test('bay positions', () => {
  assert.deepEqual(bayPositions(10, 2), [2.5, 7.5]);
  assert.equal(bayPositions(10, null).length, 3);
  assert.deepEqual(bayPositions(2, null), []);
  assert.deepEqual(bayPositions(10, 0), []);
});

test('plate is the convex hull grown by the margin', () => {
  const sq = [[0, 0], [10, 0], [10, 10], [0, 10]];
  const plate = buildPlate([sq], 10);
  assert.ok(plate.every(([x, z]) => x >= -10.01 && x <= 20.01 && z >= -10.01 && z <= 20.01));
  assert.ok(polygonArea(plate) > 800);                           // 30 × 30 со скруглёнными углами
  assert.ok(polygonArea(plate) < 900);
  assert.ok(signedArea(plate) > 0);
});

test('osmRing and viaductAxis read ways in metres', () => {
  const osm = { elements: [
    { type: 'way', id: 7, geometry: square(0, 0, 10) },
    { type: 'way', id: 524219410, geometry: geo([[30, 5], [20, 4]]) },
    { type: 'way', id: 524219411, geometry: geo([[20, 4], [0, 0]]) },
  ] };
  const ring = osmRing(osm, 7);
  assert.equal(ring.length, 4); assert.ok(signedArea(ring) > 0);
  const axis = viaductAxis(osm);
  assert.ok(axis[0][0] < axis.at(-1)[0]);
  assert.ok(Math.abs(axis[0][0]) < 0.01 && Math.abs(axis.at(-1)[0] - 30) < 0.01);
  assert.ok(axis.length >= 12);
});

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const inside = ([x, z], poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
};

test('real data: curated footprints, viaduct and plate', () => {
  const data = read('../src/data/atrani/footprints.json');
  const raw = read('../data/atrani-geo/osm-raw.json');
  const cur = read('../data/atrani-geo/hero-buildings.json');
  assert.ok(data.footprints.length >= 20 && data.footprints.length <= 32, `count ${data.footprints.length}`);
  const coll = data.footprints.filter(f => f.role === 'collegiata');
  assert.equal(coll.length, 1); assert.equal(coll[0].id, COLLEGIATA_WAY_ID);
  assert.equal(data.footprints.filter(f => f.role === 'palazzo').length, 1);
  const ids = new Set(raw.elements.filter(e => e.type === 'way').map(e => e.id));
  for (const id of Object.keys(cur.buildings)) assert.ok(ids.has(Number(id)), `missing ${id}`);
  assert.ok(data.viaduct.length >= 12 && data.viaduct[0][0] < data.viaduct.at(-1)[0]);
  for (const f of data.footprints) for (const p of f.ring) assert.ok(inside(p, data.plate), `building ${f.id} outside plate`);
});
