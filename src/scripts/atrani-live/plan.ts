import * as T from 'three';
import { OSM } from './osm';

/**
 * Plan of the model. The outlines come from the surveyed map (`osm.ts`); heights are set by hand
 * from the photographs, because the town has two levels: the coast road on its arches above,
 * the beach, the lane and Piazza Umberto below.
 * Scene axes: x east, z south (towards the sea), y up. One unit is 2.5 m, sea level is y = 0.
 */
export const UNIT = 2.5;
/** Map metres to scene coordinates; the middle of the bridge is the origin. */
export const M = (x: number, y: number): [number, number] => [(x - 8) / UNIT, -(y + 3) / UNIT];

/** Levels above the sea. */
export const LANE = 1.25, PIAZZA = 2.2, ROAD = 5.4, TERRACE = ROAD + 5.5;
/** The low terrace round the church; the church itself stands higher, on its own white house. */
export const BASTION = ROAD + 0.3;
export const FLOOR = 1.26;
export const ROAD_HALF = 1.45;
/** The sea reaches the lower frame. Only its sides and its inland rim taper off. */
export const BAY = { x: 15, z: 6, halfWidth: 49, panoramaHalfWidth: 68, inlandDepth: 40, shear: 0.24 };

export type RoadSample = { x: number; z: number; tx: number; tz: number; nx: number; nz: number; s: number };

function sample(points: [number, number][], step: number): RoadSample[] {
  const curve = new T.CatmullRomCurve3(points.map(([x, y]) => { const [X, Z] = M(x, y); return new T.Vector3(X, 0, Z); }), false, 'centripetal');
  const pts = curve.getSpacedPoints(Math.round(curve.getLength() / step));
  const out: RoadSample[] = [];
  let s = 0;
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const tx = (b.x - a.x) / l, tz = (b.z - a.z) / l;
    if (i) s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
    // (nx, nz) points to the right of travel: the sea side of the coast road.
    out.push({ x: p.x, z: p.z, tx, tz, nx: -tz, nz: tx, s });
  });
  return out;
}

function at(line: RoadSample[], s: number, offset = 0) {
  const last = line[line.length - 1].s, clamped = Math.min(last - 1e-4, Math.max(0, s));
  let i = Math.min(line.length - 2, Math.floor((clamped / last) * (line.length - 1)));
  while (i < line.length - 2 && line[i + 1].s < clamped) i++;
  while (i > 0 && line[i].s > clamped) i--;
  const a = line[i], b = line[i + 1], t = (clamped - a.s) / (b.s - a.s || 1);
  const nx = a.nx + (b.nx - a.nx) * t, nz = a.nz + (b.nz - a.nz) * t;
  return { x: a.x + (b.x - a.x) * t + nx * offset, z: a.z + (b.z - a.z) * t + nz * offset, tx: a.tx + (b.tx - a.tx) * t, tz: a.tz + (b.tz - a.tz) * t, nx, nz };
}

function nearest(line: RoadSample[], x: number, z: number) {
  let best = line[0], d2 = Infinity;
  for (const p of line) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < d2) { d2 = d; best = p; } }
  // Positive `side` is the sea side of the line.
  return { s: best.s, dist: Math.sqrt(d2), side: (x - best.x) * best.nx + (z - best.z) * best.nz };
}

/** Coast road SS163, from the tunnel mouth in the west, over the bridge, round the church and away north. */
export const road = sample(OSM.coastRoad, 0.5);
export const roadEnd = road[road.length - 1].s;
export const roadAt = (s: number, offset = 0) => at(road, s, offset);
export const nearRoad = (x: number, z: number) => nearest(road, x, z);
/** The bridge: the stretch of the road that stands on arches above the beach. */
export const BRIDGE = { from: nearRoad(...M(OSM.bridge[0][0], OSM.bridge[0][1])).s, to: nearRoad(...M(OSM.bridge[1][0], OSM.bridge[1][1])).s };
/** The road climbs a little away from the bridge on both sides. */
export function roadY(s: number) {
  if (s < BRIDGE.from) return ROAD + Math.min(1.1, (BRIDGE.from - s) * 0.035);
  if (s > BRIDGE.to) return ROAD + Math.min(1.3, (s - BRIDGE.to) * 0.022);
  return ROAD;
}

/** The lower road: leaves the coast road by the tunnel, runs down to the beach and under the bridge to the square. */
export const lower = sample(OSM.lowerRoad, 0.5);
export const lowerEnd = lower[lower.length - 1].s;
export const lowerAt = (s: number, offset = 0) => at(lower, s, offset);
export const nearLower = (x: number, z: number) => nearest(lower, x, z);
const lowerFlat = nearLower(...M(-42.6, -39.9)).s, lowerUnder = nearLower(...M(-20, -9.8)).s;
export const LOWER = { flat: lowerFlat, under: lowerUnder };
export function lowerY(s: number) {
  if (s < lowerFlat) { const t = s / lowerFlat, k = t * t * (3 - 2 * t); return roadY(0) + (LANE - roadY(0)) * k; }
  if (s < lowerUnder) return LANE;
  return LANE + (PIAZZA - LANE) * Math.min(1, (s - lowerUnder) / Math.max(1, lowerEnd - lowerUnder));
}

/** Waterline as z of x, west to east. East of the promontory everything is sea. */
const coastLine = OSM.coast.map(([x, y]) => M(x, y)).filter((p, i, all) => i === 0 || p[0] > all[i - 1][0]);
export const COAST = { x0: -34, x1: 44, count: 40 };
export function coastZ(x: number) {
  if (x >= coastLine[coastLine.length - 1][0]) return -60;
  if (x <= coastLine[0][0]) return coastLine[0][1];
  for (let i = 1; i < coastLine.length; i++) if (x <= coastLine[i][0]) {
    const [x0, z0] = coastLine[i - 1], [x1, z1] = coastLine[i];
    return z0 + ((z1 - z0) * (x - x0)) / (x1 - x0);
  }
  return -60;
}
/** The same curve as a table for the water shader. */
export const coastTable = Array.from({ length: COAST.count }, (_, i) => coastZ(COAST.x0 + ((COAST.x1 - COAST.x0) * i) / (COAST.count - 1)));

export function inside(poly: [number, number][], x: number, z: number) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

/** Car park on the platform west of the stream mouth; its sea edge is the long line of white boulders. */
export const PARKING: [number, number][] = [[-45, -47], [-17.5, -35.5], [-6.5, -66], [-9, -86], [-16, -100], [-34, -103], [-43, -86]].map(([x, y]) => M(x, y));
export const PARKING_Y = 1.3;
export const BREAKWATERS = OSM.breakwaters.map((line) => line.map(([x, y]) => M(x, y)));
export const ROCK = OSM.rock.map(([x, y]) => M(x, y));

// Follow the two mapped banks of the Dragone from the culvert into the tidal shallows.
function riverBankX(bank: [number, number][], z: number) {
  for (let i = 1; i < bank.length; i++) {
    const [x1, z1] = bank[i], [x0, z0] = bank[i-1];
    if (z <= z1) return T.MathUtils.lerp(x0, x1, T.MathUtils.clamp((z-z0)/(z1-z0), 0, 1));
  }
  return bank[bank.length-1][0];
}

// Shared cut through the miniature at the west edge of the beach and lower road.
const beachBoundary: [number,number][] = [[-13.5,6], ...BREAKWATERS[1], [-1.7,34]];
export const shoreEdge = (z: number) => riverBankX(beachBoundary,z) - .48;

// Fillet between the east bank of the Dragone and the sloping wet-sand shoreline.
const tipSlope = coastZ(0) - coastZ(1), tipRadius = 1.65;
export const SAND_TIP = { radius: tipRadius, slope: tipSlope, scale: Math.hypot(1, tipSlope),
  z: coastZ(0) - tipRadius * Math.hypot(1, tipSlope) };

/** Positive on dry sand. The arc is tangent to the bank and to the mapped beach. */
export function sandDistance(x: number, z: number) {
  const d = coastZ(x) - z, dz = z - SAND_TIP.z;
  if (z < 21.4 || x < -5.2) return d;
  let rounded = d;
  if (dz < 0 && x < 0) rounded = (SAND_TIP.radius + x) * SAND_TIP.scale;
  if (dz >= 0 && x <= SAND_TIP.slope * dz) rounded = (SAND_TIP.radius - Math.hypot(x, dz)) * SAND_TIP.scale;
  const blend = T.MathUtils.smoothstep(z,21.4,23.8) * T.MathUtils.smoothstep(x,-5.2,-3.5);
  return T.MathUtils.lerp(d, Math.min(d, rounded), blend);
}

/** Height of the open ground south of the roads: sand, the paved lane under the arches, the car park. */
export function shoreY(x: number, z: number) {
  const d = sandDistance(x, z);
  const sand = d > 0 ? 0.95 * (1 - Math.exp(-d * 0.3)) : Math.max(-0.9, d * 0.22);
  const r = nearRoad(x, z);
  const lane = r.s > BRIDGE.from - 1 && r.s < BRIDGE.to + 6 ? Math.min(1, Math.max(0, (7.2 - r.side) / 1.6)) : 0;
  const k = lane * lane * (3 - 2 * lane);
  const ground = sand + (LANE - sand) * k;
  const [east, west] = BREAKWATERS;
  if (z < east[0][1]-1 || d < -2) return ground;
  const westX = riverBankX(west,z), eastX = riverBankX(east,z);
  // Beyond the last stones the stream narrows and meanders through the sand into the sea.
  const runout = Math.max(0, z-west[west.length-1][1]);
  const inset = Math.min(runout*.21, (eastX-westX)*.30);
  const drift = Math.sin(runout*.28)*Math.min(runout*.18,.95);
  const insideBanks = Math.min(x-westX-drift, eastX+drift-x)-inset;
  const cut = T.MathUtils.smoothstep(insideBanks, -.2, .65)
    * T.MathUtils.smoothstep(z, east[0][1]-1, west[0][1]);
  return T.MathUtils.lerp(ground, Math.min(ground, -.24), cut);
}

/**
 * Ground under the town. The valley floor starts at the square and climbs north-west along Via dei Dogi;
 * the flanks climb away from it, but never far above the coast road next to it.
 */
export function townY(x: number, z: number) {
  const mx = x * UNIT + 8, my = -z * UNIT - 3;
  const rx = mx + 19, ry = my - 10, along = Math.max(0, -0.59 * rx + 0.81 * ry), across = Math.abs(0.81 * rx + 0.59 * ry);
  const off = along > 0 ? across : Math.hypot(rx, ry);
  const valley = 5.5 + 0.1 * along + 0.36 * Math.max(0, off - 11);
  const r = nearRoad(x, z);
  const byRoad = roadY(r.s) * UNIT + 0.3 * Math.max(0, r.dist * UNIT - 5);
  return Math.min(valley, byRoad, 36) / UNIT;
}

/**
 * The model shows the eastern half of the bay: from the stream that crosses the middle of the beach
 * to the church on its promontory. Everything west of this line is left out.
 */
export function inFrame(x: number, z: number) {
  const mx = x * UNIT + 8, my = -z * UNIT - 3;
  // A straight cut, so the edge of the model is a clean line rather than a staircase.
  return mx > -24.5 + my * 0;
}

export const PAGE = '#000a27';
