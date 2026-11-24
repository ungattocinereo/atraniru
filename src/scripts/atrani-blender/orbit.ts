export type Limits = { azimuth: [number, number]; polar: [number, number] };
export type Orbit = { azimuth: number; polar: number; va: number; vp: number };

const DEG = Math.PI / 180;
const STRETCH = 0.35;
const MAX_OVERSHOOT = 6 * DEG;
const DAMPING = 4;
const SPRING_OMEGA = 18;
const SUBSTEP = 1 / 120;
const FRAME = 1 / 60;
const SNAP_DISTANCE = 1e-5;
const SNAP_VELOCITY = 1e-3;
const REST_VELOCITY = 1e-6;

export function createOrbit(start: { azimuth: number; polar: number }): Orbit {
  return { azimuth: start.azimuth, polar: start.polar, va: 0, vp: 0 };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

// Moves a value by delta; beyond the edge the movement is damped by STRETCH
// and the value never goes more than MAX_OVERSHOOT past the edge.
function stretch(value: number, delta: number, lim: [number, number]): number {
  if (delta === 0) return value;
  const dir = delta > 0 ? 1 : -1;
  const edge = dir > 0 ? lim[1] : lim[0];
  const remaining = (edge - value) * dir;
  let next: number;
  if (remaining >= 0) {
    next = Math.abs(delta) <= remaining
      ? value + delta
      : edge + dir * (Math.abs(delta) - remaining) * STRETCH;
  } else {
    next = value + delta * STRETCH;
  }
  return clamp(next, lim[0] - MAX_OVERSHOOT, lim[1] + MAX_OVERSHOOT);
}

function outside(p: number, lim: [number, number]): boolean {
  return p < lim[0] || p > lim[1];
}

function integrate(p: number, v: number, lim: [number, number], h: number): [number, number] {
  const target = clamp(p, lim[0], lim[1]);
  const d = p - target;
  let vel = v;
  if (d !== 0) vel += (-SPRING_OMEGA * SPRING_OMEGA * d - 2 * SPRING_OMEGA * vel) * h;
  vel *= Math.exp(-DAMPING * h);
  let pos = p + vel * h;
  const snapTarget = clamp(pos, lim[0], lim[1]);
  if (Math.abs(pos - snapTarget) < SNAP_DISTANCE && Math.abs(vel) < SNAP_VELOCITY) {
    pos = snapTarget;
    vel = 0;
  }
  if (Math.abs(vel) < REST_VELOCITY && !outside(pos, lim)) vel = 0;
  return [pos, vel];
}

export function drag(o: Orbit, dAz: number, dPol: number, l: Limits): void {
  const az = stretch(o.azimuth, dAz, l.azimuth);
  const pol = stretch(o.polar, dPol, l.polar);
  o.va = (az - o.azimuth) / FRAME;
  o.vp = (pol - o.polar) / FRAME;
  o.azimuth = az;
  o.polar = pol;
}

// Returns true while the orbit is still moving (or while it is held).
export function step(o: Orbit, dt: number, l: Limits, held: boolean): boolean {
  if (held) return true;
  const n = Math.max(1, Math.ceil(dt / SUBSTEP));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const [az, va] = integrate(o.azimuth, o.va, l.azimuth, h);
    const [pol, vp] = integrate(o.polar, o.vp, l.polar, h);
    o.azimuth = az;
    o.va = va;
    o.polar = pol;
    o.vp = vp;
  }
  return (
    Math.abs(o.va) > REST_VELOCITY ||
    Math.abs(o.vp) > REST_VELOCITY ||
    outside(o.azimuth, l.azimuth) ||
    outside(o.polar, l.polar)
  );
}

// Azimuth is measured from +Z around Y; polar is the elevation above the horizon.
export function position(
  o: Orbit,
  focus: [number, number, number],
  distance: number,
): [number, number, number] {
  const horizontal = distance * Math.cos(o.polar);
  return [
    focus[0] + horizontal * Math.sin(o.azimuth),
    focus[1] + distance * Math.sin(o.polar),
    focus[2] + horizontal * Math.cos(o.azimuth),
  ];
}

export function classifyGesture(dx: number, dy: number): 'orbit' | 'scroll' | 'undecided' {
  if (Math.hypot(dx, dy) <= 8) return 'undecided';
  return Math.abs(dy) > 1.2 * Math.abs(dx) ? 'scroll' : 'orbit';
}
