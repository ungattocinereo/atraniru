import { buildPath, rng, sampleAt, type P2, type Path, type Rng, type Sample } from './life-path.ts';

// ---------------------------------------------------------------------------------------------
// Gulls

export type Perch = { x: number; y: number; z: number; kind: string };
export type Flight = { path: Path; alt: number; len: number; s: number; speed: number; y0: number; y1: number; to: number };
export type GullMode = 'perched' | 'flying';
export type Gull = {
  mode: GullMode; perch: number; yaw: number; yawFrom: number; yawTo: number;
  idle: number; ev: 'none' | 'turn' | 'hop' | 'flap'; evT: number; evDur: number;
  flight?: Flight; phase: number;
};
export type Flock = {
  perches: Perch[]; gulls: Gull[]; owner: Int16Array; // perch -> gull index (-1 free; reserved while a gull is on the way)
  maxAir: number; rnd: Rng; nextTakeoff: number; loops: P2[]; seaward: number; time: number;
};
export type GullPose = { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; fold: number; flap: number };

// Centres of the slow loops over the beach and the bay (scene x, z). Never near the camera side.
export const GULL_LOOPS: P2[] = [[8, 92], [38, 88], [-22, 84], [62, 100], [20, 112]];

// Lower = more likely to be occupied (and to be chosen for a landing).
export const KIND_WEIGHT: Record<string, number> = { beach: 0, rock: 0.1, boat: 0.7, groyne: 0.8, lamp: 1, roof: 1 };

export function createFlock(perches: Perch[], n: number, maxAir: number, seed: number, airborne = 2): Flock {
  const r = rng(seed);
  const gulls: Gull[] = [];
  const owner = new Int16Array(perches.length).fill(-1);
  const count = Math.min(n, perches.length);
  // Perches are dealt out in a shuffled order, so groynes, boats and lamps all get birds.
  // Dark sand and dark rocks first (they contrast with a white bird), then boats, groynes, lamps, roof.
  const keys = perches.map((p, i) => ({ i, k: (KIND_WEIGHT[p.kind] ?? 0.5) + r() * 0.6 }));
  const order = keys.sort((a, b) => a.k - b.k).map(o => o.i);
  for (let i = 0; i < count; i++) {
    const p = order[i];
    owner[p] = i;
    const yaw = (r() - 0.5) * 2.2 + (r() < 0.25 ? Math.PI : 0);
    gulls.push({ mode: 'perched', perch: p, yaw, yawFrom: yaw, yawTo: yaw, idle: 1 + r() * 5, ev: 'none', evT: 0, evDur: 1, phase: r() * 6.28 });
  }
  const flock: Flock = { perches, gulls, owner, maxAir, rnd: r, nextTakeoff: 5 + r() * 5, loops: GULL_LOOPS, seaward: 1, time: 0 };
  for (let i = 0; i < Math.min(airborne, maxAir, count); i++) {
    takeoff(flock, i);
    const g = gulls[i];
    if (g.flight) g.flight.s = g.flight.len * (0.15 + 0.5 * r());
  }
  return flock;
}

function pickFree(f: Flock, from: number): number {
  const free: number[] = [];
  for (let i = 0; i < f.owner.length; i++) if (f.owner[i] < 0 && i !== from) free.push(i);
  if (!free.length) return -1;
  const dark = free.filter(i => (KIND_WEIGHT[f.perches[i].kind] ?? 1) <= 0.1);
  const pool = dark.length && f.rnd() < 0.8 ? dark : free;
  return pool[Math.floor(f.rnd() * pool.length)];
}

export function planFlight(f: Flock, from: Perch, to: Perch, toIndex: number): Flight {
  const r = f.rnd;
  const c = f.loops[Math.floor(r() * f.loops.length)];
  const rad = 15 + r() * 10;
  const dir = r() < 0.5 ? 1 : -1;
  const a0 = r() * Math.PI * 2;
  const pts: P2[] = [[from.x, from.z]];
  // Leave toward the loop, circle it about once, come back over the target.
  pts.push([from.x + (c[0] - from.x) * 0.3, from.z + (c[1] - from.z) * 0.3]);
  const m = 7;
  for (let k = 0; k <= m; k++) {
    const a = a0 + dir * (k / m) * Math.PI * 2 * 0.9;
    pts.push([c[0] + Math.cos(a) * rad, c[1] + Math.sin(a) * rad * 0.7]);
  }
  pts.push([to.x + (c[0] - to.x) * 0.22, to.z + (c[1] - to.z) * 0.22]);
  pts.push([to.x, to.z]);
  const path = buildPath(pts, 1);
  return { path, alt: 8 + r() * 6, len: path.length, s: 0, speed: 5 + r() * 1.5, y0: from.y, y1: to.y, to: toIndex };
}

function takeoff(f: Flock, i: number): boolean {
  const g = f.gulls[i];
  const to = pickFree(f, g.perch);
  if (to < 0) return false;
  f.owner[to] = i; // reserved
  g.mode = 'flying';
  g.flight = planFlight(f, f.perches[g.perch], f.perches[to], to);
  f.owner[g.perch] = -1;
  g.ev = 'none';
  return true;
}

export const airborne = (f: Flock) => f.gulls.filter(g => g.mode === 'flying').length;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Position of a flying gull at its progress.
export function flightPoint(fl: Flight, s: number, out: { x: number; y: number; z: number }) {
  const u = Math.min(1, Math.max(0, s / fl.len));
  const sm: Sample = { x: 0, z: 0, tx: 0, tz: 0 };
  sampleAt(fl.path, Math.min(s, fl.len), sm);
  const lift = Math.min(smooth(0, 0.16, u), 1 - smooth(0.8, 1, u));
  const base = fl.y0 + (fl.y1 - fl.y0) * smooth(0.1, 0.9, u);
  out.x = sm.x; out.z = sm.z;
  out.y = base + fl.alt * lift + 0.7 * Math.sin(s * 0.11) * lift;
  return out;
}

export function stepFlock(f: Flock, dt: number) {
  f.time += dt;
  const r = f.rnd;
  const air = airborne(f);
  f.nextTakeoff -= dt;
  if (f.nextTakeoff <= 0) {
    f.nextTakeoff = 7 + r() * 8;
    if (air < f.maxAir) {
      const perched: number[] = [];
      f.gulls.forEach((g, i) => { if (g.mode === 'perched') perched.push(i); });
      if (perched.length > 3) takeoff(f, perched[Math.floor(r() * perched.length)]);
    }
  }
  f.gulls.forEach((g, i) => {
    if (g.mode === 'flying' && g.flight) {
      const fl = g.flight;
      // Slow down for the last few metres (flare), and for the first.
      const left = fl.len - fl.s;
      const k = Math.min(1, 0.45 + left / 12, 0.5 + fl.s / 8);
      fl.s += fl.speed * Math.max(0.4, k) * dt;
      if (fl.s >= fl.len) {
        g.mode = 'perched'; g.perch = fl.to; g.flight = undefined; f.owner[g.perch] = i;
        g.idle = 1.5 + r() * 3; g.ev = 'none';
        g.yawFrom = g.yawTo = g.yaw;
      }
      return;
    }
    // Perched idling.
    g.idle -= dt;
    if (g.ev !== 'none') {
      g.evT += dt;
      if (g.ev === 'turn') {
        const u = smooth(0, 1, g.evT / g.evDur);
        g.yaw = g.yawFrom + (g.yawTo - g.yawFrom) * u;
      }
      if (g.evT >= g.evDur) { g.ev = 'none'; g.yaw = g.yawTo; }
    } else if (g.idle <= 0) {
      const x = r();
      g.idle = 1.5 + r() * 5.5;
      g.evT = 0;
      if (x < 0.62) { g.ev = 'turn'; g.evDur = 0.7; g.yawFrom = g.yaw; g.yawTo = g.yaw + (r() < 0.5 ? -1 : 1) * (0.7 + r() * 1.6); }
      else if (x < 0.9) { g.ev = 'hop'; g.evDur = 0.5; g.yawFrom = g.yawTo = g.yaw; }
      else { g.ev = 'flap'; g.evDur = 2.0; g.yawFrom = g.yawTo = g.yaw; g.idle = 5 + r() * 6; }
    }
  });
}

export function gullPose(f: Flock, i: number, out: GullPose): GullPose {
  const g = f.gulls[i];
  if (g.mode === 'perched') {
    const p = f.perches[g.perch];
    out.x = p.x; out.y = p.y; out.z = p.z; out.yaw = g.yaw; out.pitch = 0; out.roll = 0; out.fold = 1; out.flap = 0;
    if (g.ev === 'hop') { const u = g.evT / g.evDur; out.y += 0.55 * Math.sin(Math.PI * Math.min(1, u)); }
    // A rare, slow stretch of the wings: eased in and out over about 2 s (sin^2), never a flicker.
    else if (g.ev === 'flap') { const u = Math.min(1, g.evT / g.evDur); const w = Math.sin(Math.PI * u); out.flap = w * w; }
    return out;
  }
  const fl = g.flight as Flight;
  const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 }, c = { x: 0, y: 0, z: 0 };
  flightPoint(fl, fl.s, a); flightPoint(fl, fl.s + 1.2, b); flightPoint(fl, fl.s + 2.4, c);
  const vx = b.x - a.x, vz = b.z - a.z, vy = b.y - a.y;
  out.x = a.x; out.y = a.y; out.z = a.z;
  out.yaw = Math.atan2(vx, vz);
  const yaw2 = Math.atan2(c.x - b.x, c.z - b.z);
  let d = yaw2 - out.yaw;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  out.roll = Math.max(-0.5, Math.min(0.5, d * 3.2));
  out.pitch = Math.atan2(vy, Math.hypot(vx, vz));
  // Wings tuck in the last metres and flare (flapping hard) just before touchdown.
  const left = fl.len - fl.s;
  out.fold = left < 2 ? smooth(2, 0, left) * 0.9 : 0;
  out.flap = 1;
  return out;
}
