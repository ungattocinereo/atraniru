// Road traffic simulation and shared entry points for the original life tests and callers.
import { radii, rng, type P2, type Path, type Rng } from './life-path.ts';
export * from './life-path.ts';
export * from './surface-grid.ts';
export * from './gull-sim.ts';
export * from './sea-schedule.ts';

// ---------------------------------------------------------------------------------------------
// The road: SS163 lanes (dossier, Blender coordinates). Keep right.

export const FWD_BLENDER: P2[] = [[-74.7, -95.3], [-56.3, -27.6], [-41.2, -10.3], [-29.6, -5.7], [33.3, 8.1], [39.0, 6.0], [54.7, -8.2], [65.4, -12.5], [80.9, -10.0], [97.9, -1.0], [103.4, 22.3], [103.8, 34.8], [100.3, 72.2], [95.5, 95.2], [100.1, 111.2]];
export const REV_BLENDER: P2[] = [[96.6, 112.2], [91.9, 95.1], [96.8, 71.7], [100.2, 34.6], [99.9, 22.9], [94.9, 1.0], [79.7, -6.6], [65.6, -8.9], [56.8, -5.3], [41.1, 8.9], [32.7, 11.7], [-30.5, -2.2], [-43.5, -7.5], [-59.7, -26.2], [-78.2, -94.4]];

// ---------------------------------------------------------------------------------------------
// Traffic

export type VType = 'car' | 'bus' | 'scooter';
export type VSpec = { len: number; vmin: number; vmax: number; gap: number };
// len: metres before the exaggeration scale (the sim uses the drawn length: len x scale).
export const VSPEC: Record<VType, VSpec & { scale: number }> = {
  car: { len: 4.0, vmin: 6.0, vmax: 8.0, gap: 3.5, scale: 1.6 },
  bus: { len: 11.0, vmin: 4.4, vmax: 5.6, gap: 5.0, scale: 1.5 },
  scooter: { len: 1.8, vmin: 7.0, vmax: 9.0, gap: 3.0, scale: 2.0 },
};

export const MIDIBUS_LEN = 7.8;

export type Veh = {
  midibus: boolean;
  id: number; type: VType; lane: number; s: number; v: number; vmax: number; len: number; tint: number; tint2: number;
  // Buses: has the stop been served; seconds of dwell left (-1 = not stopped yet).
  served: boolean; dwell: number;
};
export type Lane = {
  path: Path; limit: Float32Array; zones: Array<[number, number]>; mirror: number[]; vehicles: Veh[]; nextSpawn: number;
  // Arc length of the bus stop on this lane (buses pause there), or -1.
  stopS: number;
};
export type Traffic = {
  lanes: Lane[]; time: number; max: number; rnd: Rng; nextId: number; tints: number; maxBuses: number;
  weights: [number, number, number]; midibuses: boolean;
};

// Speed limit per sample from the bend radius: about 4 m/s at r = 22 m.
export function bendLimits(path: Path): Float32Array {
  const r = radii(path);
  const lim = new Float32Array(path.n);
  for (let i = 0; i < path.n; i++) lim[i] = Math.max(3, 1.3 + 0.12 * r[i]);
  return lim;
}

// Spans (arc length) where the road is tight (r < 45 m), merged across gaps under 15 m, at least 6 m long.
export function tightZones(path: Path): Array<[number, number]> {
  const r = radii(path);
  const zones: Array<[number, number]> = [];
  let start = -1;
  for (let i = 0; i < path.n; i++) {
    const tight = r[i] < 45;
    if (tight && start < 0) start = i;
    if ((!tight || i === path.n - 1) && start >= 0) {
      const a = start * path.step, b = i * path.step;
      if (zones.length && a - zones[zones.length - 1][1] < 15) zones[zones.length - 1][1] = b; else zones.push([a, b]);
      start = -1;
    }
  }
  return zones.filter(z => z[1] - z[0] >= 6);
}

export function createLane(path: Path): Lane {
  return { path, limit: bendLimits(path), zones: tightZones(path), mirror: [], vehicles: [], nextSpawn: 2, stopS: -1 };
}

function nearestS(path: Path, x: number, z: number): number {
  let best = 0, bd = Infinity;
  for (let i = 0; i < path.n; i++) {
    const d = (path.x[i] - x) ** 2 + (path.z[i] - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best * path.step;
}

// Pair every tight zone of a lane with the zone of the opposite lane that covers the same corner
// (index in the other lane's list, or -1).
function pairZones(lanes: Lane[]) {
  for (let l = 0; l < lanes.length; l++) {
    const o = lanes[1 - l];
    lanes[l].mirror = lanes[l].zones.map(([a, b]) => {
      const m = (a + b) / 2;
      const s0 = Math.round(m / lanes[l].path.step);
      const so = nearestS(o.path, lanes[l].path.x[s0], lanes[l].path.z[s0]);
      let best = -1, bd = 40;
      o.zones.forEach(([c, d], k) => { const dd = so >= c && so <= d ? 0 : Math.min(Math.abs(so - c), Math.abs(so - d)); if (dd < bd) { bd = dd; best = k; } });
      return best;
    });
  }
}

export function createTraffic(paths: Path[], opts: { max: number; seed: number; tints?: number; maxBuses?: number; stop?: P2; midibuses?: boolean }): Traffic {
  const lanes = paths.map(createLane);
  if (opts.stop) for (const L of lanes) L.stopS = nearestS(L.path, opts.stop[0], opts.stop[1]);
  if (lanes.length === 2) pairZones(lanes);
  return {
    lanes, time: 0, max: opts.max, rnd: rng(opts.seed), nextId: 1, tints: opts.tints ?? 8, maxBuses: opts.maxBuses ?? 2, midibuses: opts.midibuses ?? false,
    weights: [0.52, 0.16, 0.32],
  };
}

export const drawnLen = (t: VType) => VSPEC[t].len * VSPEC[t].scale;

export function addVehicle(sim: Traffic, lane: number, type: VType, s: number, tint = -1, shortBus = false): Veh | undefined {
  const L = sim.lanes[lane];
  const midibus = type === 'bus' && shortBus;
  const len = midibus ? MIDIBUS_LEN : drawnLen(type);
  // Refuse a place that is not clear.
  for (const o of L.vehicles) if (Math.abs(o.s - s) < (o.len + len) / 2 + VSPEC[type].gap) return undefined;
  const sp = VSPEC[type];
  const v: Veh = {
    midibus, served: false, dwell: -1, id: sim.nextId++, type, lane, s, v: 0, vmax: sp.vmin + (sp.vmax - sp.vmin) * sim.rnd(),
    len, tint: tint >= 0 ? tint : Math.floor(sim.rnd() * sim.tints), tint2: Math.floor(sim.rnd() * sim.tints),
  };
  L.vehicles.push(v);
  L.vehicles.sort((p, q) => q.s - p.s);
  return v;
}

export const count = (sim: Traffic) => sim.lanes.reduce((n, l) => n + l.vehicles.length, 0);

function busIn(L: Lane, a: number, b: number) {
  return L.vehicles.some(v => v.type === 'bus' && v.s + v.len / 2 > a && v.s - v.len / 2 < b);
}

// One step of the whole road: free speed, bends, following distance, buses yielding at tight bends,
// then spawning and removal. Vehicles never overlap (a hard clamp backs the soft rules).
export function stepTraffic(sim: Traffic, dt: number) {
  sim.time += dt;
  sim.lanes.forEach((L, li) => {
    const list = L.vehicles;
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      const sp = VSPEC[v.type];
      let target = v.vmax;
      // Bend limit, looked at ahead (braking distance).
      const ahead = Math.round(Math.min(40, 6 + v.v * v.v / 8) / L.path.step);
      const i0 = Math.max(0, Math.min(L.path.n - 1, Math.round(v.s / L.path.step)));
      for (let k = 0; k <= ahead && i0 + k < L.path.n; k++) {
        const lim = L.limit[i0 + k] * (v.type === 'bus' ? 0.9 : 1);
        const reach = k * L.path.step;
        // v^2 <= lim^2 + 2 a d  (a = 3 m/s2 braking)
        target = Math.min(target, Math.sqrt(lim * lim + 6 * reach));
      }
      // Leader (or a virtual stop line for a yielding bus).
      let leaderS = Infinity, leaderV = 0, leaderHalf = 0;
      if (i > 0) { const ld = list[i - 1]; leaderS = ld.s; leaderV = ld.v; leaderHalf = ld.len / 2; }
      if (v.type === 'bus' && L.zones.length) {
        const O = sim.lanes[1 - li];
        L.zones.forEach(([a], k) => {
          const front = v.s + v.len / 2;
          if (front > a - 30 && front < a + 0.5) {
            const ok = L.mirror[k];
            const [c, d] = ok >= 0 && O ? O.zones[ok] : [0, 0];
            const oppIn = ok >= 0 && busIn(O, c - 2, d + 2);
            // Lane 0 has priority; lane 1 also waits for a bus about to enter from lane 0.
            const oppNear = li === 1 && ok >= 0 && O.vehicles.some(w => w.type === 'bus' && w.s < d && w.s > c - 40);
            if (oppIn || oppNear) {
              const stop = a - 3;
              if (stop < leaderS - leaderHalf) { leaderS = stop + leaderHalf; leaderV = 0; }
            }
          }
        });
      }
      // Bus stop: pull up at the stop, wait 3-4 s, then go (smooth: the usual acceleration limit).
      if (v.type === 'bus' && !v.served && L.stopS >= 0) {
        if (v.dwell >= 0) {
          v.dwell -= dt;
          if (v.dwell <= 0) { v.served = true; v.dwell = -1; }
          else { target = 0; }
        } else {
          const stopLine = L.stopS + v.len / 2;
          if (stopLine < leaderS - leaderHalf) { leaderS = stopLine + 0; leaderHalf = 0; leaderV = 0; }
          if (v.v < 0.2 && Math.abs(v.s - L.stopS) < 3.5) v.dwell = 3 + sim.rnd();
        }
      }
      if (leaderS < Infinity) {
        const gap = leaderS - leaderHalf - (v.s + v.len / 2);
        const keep = sp.gap;
        const safe = gap <= keep * 0.5 ? 0 : leaderV + Math.max(0, gap - keep * 0.5) / 1.3;
        target = Math.min(target, safe);
      }
      const dv = target - v.v;
      v.v += Math.max(-5 * dt, Math.min(2.2 * dt, dv));
      if (v.v < 0) v.v = 0;
      v.s += v.v * dt;
      if (leaderS < Infinity) {
        const maxS = leaderS - leaderHalf - v.len / 2 - 0.4;
        if (v.s > maxS) { v.s = Math.max(v.s - v.v * dt, maxS); v.v = Math.min(v.v, leaderV); }
      }
    }
    // Remove what has left the road.
    for (let i = list.length - 1; i >= 0; i--) if (list[i].s - list[i].len / 2 > L.path.length) list.splice(i, 1);
    // Spawn at the entry.
    L.nextSpawn -= dt;
    if (L.nextSpawn <= 0 && count(sim) < sim.max) {
      const w = sim.weights;
      let r = sim.rnd() * (w[0] + w[1] + w[2]);
      let type: VType = r < w[0] ? 'car' : (r -= w[0]) < w[1] ? 'bus' : 'scooter';
      const buses = sim.lanes.reduce((n, l) => n + l.vehicles.filter(v => v.type === 'bus').length, 0);
      if (type === 'bus' && buses >= sim.maxBuses) type = 'car';
      const rear = list.length ? list[list.length - 1] : undefined;
      const midibus = type === 'bus' && sim.midibuses && sim.rnd() < 0.25;
      const len = midibus ? MIDIBUS_LEN : drawnLen(type);
      const clear = !rear || rear.s - rear.len / 2 > len / 2 + VSPEC[type].gap + 6;
      if (clear) {
        const v = addVehicle(sim, li, type, 0, -1, midibus);
        if (v) { v.v = Math.min(v.vmax, rear ? rear.v : v.vmax); L.nextSpawn = 4 + sim.rnd() * 9; }
      } else L.nextSpawn = 0.8;
    }
  });
}

// Scale 0..1 of a vehicle at the ends of the road (it grows out of the tunnel mouth / the terrace).
export function edgeFade(L: Lane, v: Veh, ramp = v.len + 4): number {
  const a = Math.min(1, Math.max(0, (v.s + v.len / 2) / ramp));
  const b = Math.min(1, Math.max(0, (L.path.length - (v.s - v.len / 2)) / ramp));
  return Math.min(a, b);
}
