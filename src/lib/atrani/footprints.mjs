// OSM → curated hero footprints, model plate, heights and facade axes, all in local metres (see frame.mjs).
import { toLocal } from './frame.mjs';

export const VIADUCT_WAY_IDS = [524219410, 524219411];
export const COLLEGIATA_WAY_ID = 121670306;
export const BEACH_WAY_ID = 147039299;
export const ROCK_WAY_ID = 904159105;

/** Shoelace area over (x, z); positive for rings this module produces. */
export function signedArea(ring) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i], [x2, z2] = ring[(i + 1) % ring.length];
    s += x1 * z2 - x2 * z1;
  }
  return s / 2;
}

export const polygonArea = ring => Math.abs(signedArea(ring));

function centroidOf(ring) {
  const a = signedArea(ring);
  if (Math.abs(a) < 1e-9) return ring.reduce(([sx, sz], [x, z]) => [sx + x / ring.length, sz + z / ring.length], [0, 0]);
  let cx = 0, cz = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i], [x2, z2] = ring[(i + 1) % ring.length];
    const f = x1 * z2 - x2 * z1;
    cx += (x1 + x2) * f; cz += (z1 + z2) * f;
  }
  return [cx / (6 * a), cz / (6 * a)];
}

/** Open ring (no repeated closing point) with positive signed area. */
function normaliseRing(points) {
  const ring = points.slice();
  const [a, b] = [ring[0], ring.at(-1)];
  if (ring.length > 1 && Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) ring.pop();
  return signedArea(ring) < 0 ? ring.reverse() : ring;
}

const findWay = (osm, id) => {
  const way = osm.elements.find(e => e.type === 'way' && e.id === id);
  if (!way?.geometry) throw new Error(`OSM way ${id} not found`);
  return way;
};

const localLine = way => way.geometry.map(({ lat, lon }) => toLocal(lat, lon));

export function osmRing(osm, wayId) {
  return normaliseRing(localLine(findWay(osm, wayId)));
}

function resample(line, maxStep, minPoints) {
  const lengths = [0];
  for (let i = 1; i < line.length; i++) lengths.push(lengths[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = lengths.at(-1);
  const n = Math.max(minPoints, Math.ceil(total / maxStep) + 1);
  const out = [];
  for (let k = 0, seg = 0; k < n; k++) {
    const d = total * k / (n - 1);
    while (seg < line.length - 2 && lengths[seg + 1] < d) seg++;
    const t = (d - lengths[seg]) / Math.max(lengths[seg + 1] - lengths[seg], 1e-9);
    out.push([line[seg][0] + (line[seg + 1][0] - line[seg][0]) * t, line[seg][1] + (line[seg + 1][1] - line[seg][1]) * t]);
  }
  return out;
}

/** Road axis over the arches, joined from the viaduct ways and ordered west → east, sampled every ≤ 2 m. */
export function viaductAxis(osm) {
  const parts = VIADUCT_WAY_IDS.map(id => localLine(findWay(osm, id)));
  let line = parts[0];
  for (const next of parts.slice(1)) {
    const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05;
    if (same(line.at(-1), next[0])) line = line.concat(next.slice(1));
    else if (same(line.at(-1), next.at(-1))) line = line.concat(next.slice(0, -1).reverse());
    else if (same(line[0], next.at(-1))) line = next.concat(line.slice(1));
    else if (same(line[0], next[0])) line = next.slice().reverse().concat(line.slice(1));
    else line = line.concat(next);
  }
  if (line[0][0] > line.at(-1)[0]) line = line.slice().reverse();
  return resample(line, 2, 12);
}

/** @returns {import('./footprints').Footprint[]} only buildings listed in the curation */
export function buildFootprints(osm, curation) {
  return Object.entries(curation.buildings).map(([key, c]) => {
    const id = Number(key);
    const way = findWay(osm, id);
    const ring = normaliseRing(localLine(way));
    return {
      id,
      name: way.tags?.name ?? null,
      ring,
      centroid: centroidOf(ring),
      area: polygonArea(ring),
      role: c.role ?? null,
      floors: c.floors,
      baseY: c.baseY ?? null,
      eaveY: c.eaveY ?? null,
      roof: c.roof ?? 'flat',
      tint: c.tint ?? 'white',
      bays: c.bays ?? null,
      balconies: !!c.balconies,
    };
  });
}

function convexHull(points) {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
  for (const p of pts.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Convex hull of all points, grown by `margin` metres with rounded corners. */
export function buildPlate(rings, margin) {
  const hull = convexHull(rings.flat());
  const grown = [];
  const steps = 24;
  for (const [x, z] of hull) for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    grown.push([x + Math.cos(a) * margin, z + Math.sin(a) * margin]);
  }
  return normaliseRing(convexHull(grown));
}

export function resolveHeights(footprint, heightfield, defaults) {
  const baseY = footprint.baseY ?? Math.min(...footprint.ring.map(([x, z]) => heightfield.sample(x, z)));
  const eaveY = footprint.eaveY ?? Math.round((baseY + footprint.floors * defaults.floorHeight) * 1000) / 1000;
  return { baseY, eaveY };
}

/** Walls of the ring with outward unit normals; `rear` walls face north, away from the sea. */
export function facadeEdges(footprint) {
  const ring = footprint.ring;
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    const normal = [dz / length, -dx / length];
    return { a, b, length, normal, rear: normal[1] < -0.5 };
  });
}

export function bayPositions(length, bays) {
  const n = bays ?? Math.floor(length / 2.6);
  if (n <= 0 || length < 3) return [];
  return Array.from({ length: n }, (_, i) => (i + 0.5) * length / n);
}
