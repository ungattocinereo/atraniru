// Pure, import-free logic of the camera rig (round 3): the three zoom levels, the pan path along
// the town, the default "dolly shot" from the west end of the town to the east end, and the
// rules that pause it when the visitor takes over and resume it smoothly later. Nothing here
// touches the DOM or three.js; the controls and the scene feed it time and read poses back.
//
// Coordinates. The rig has three animated numbers, the same ones the manual controls change:
//   q   pan coordinate along the town, in PAN_UNIT metres (the pivot of the camera moves along the path),
//   az  azimuth of the camera about the pivot, relative to the start pose (radians),
//   pol elevation of the camera above the horizon (radians, absolute).
// The camera distance is not animated by the travel at all: it only depends on the zoom level.

const DEG = Math.PI / 180;

// ---- zoom ---------------------------------------------------------------------------------

// Default, "closer" (the central part of the town large), "close". Distance = base distance / level.
// 2.4 is the closest level at which the baked light maps still look clean (see the v3 camera report).
export const ZOOM_LEVELS = [1, 1.6, 2.4];
// The sheet of ink and wash (`?wc=jp`) starts at the second level and is drawn in line, which stays clean up close:
// it goes two steps closer than the baked light of the other looks allows.
export const JP_ZOOM_LEVELS = [...ZOOM_LEVELS, 3.4, 4.6];
export const ZOOM_SECONDS = 0.6;

export type Zoom = { index: number; from: number; to: number; t: number; levels: readonly number[] };

export function createZoom(index = 0, levels: readonly number[] = ZOOM_LEVELS): Zoom {
  const v = levels[index];
  return { index, from: v, to: v, t: 1, levels };
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

// Current zoom factor: eased in the logarithm, so the apparent speed is even in and out.
export function zoomValue(z: Zoom): number {
  return Math.exp(Math.log(z.from) + (Math.log(z.to) - Math.log(z.from)) * smooth(z.t));
}

// Moves to another level (clamped to the available ones); returns false when nothing changes.
export function zoomTo(z: Zoom, index: number): boolean {
  const i = Math.max(0, Math.min(z.levels.length - 1, index));
  if (i === z.index && z.t >= 1) return false;
  z.from = zoomValue(z);
  z.to = z.levels[i];
  z.index = i;
  z.t = 0;
  return true;
}

export function zoomStep(z: Zoom, dt: number): boolean {
  if (z.t >= 1) return false;
  z.t = Math.min(1, z.t + dt / ZOOM_SECONDS);
  return z.t < 1;
}

// ---- the path -------------------------------------------------------------------------------

// One unit of q is this many metres along the waterfront (east is +).
export const PAN_UNIT = 100;
// The path leaves the straight x line a little: the pivot drifts toward the camera (+z) as it goes east, so the bay with its boats opens up at the bottom (a
// slope of 0.12 was tuned by eye; -0.16, following the set-back promontory, left the end of the pass sea-heavy).
export const PATH_Z_SLOPE = 0.12;
// Soft limits of the pan, in q: the west end of the houses and the east end of the promontory
// (measured on the town points; with them the closest zoom level still shows the last house).
export const PAN_LIMITS: [number, number] = [-0.78, 0.7];

// Offset of the pivot for a pan coordinate, relative to q = 0 (metres).
export function pathOffset(q: number): [number, number, number] {
  return [q * PAN_UNIT, 0, q * PAN_UNIT * PATH_Z_SLOPE];
}

// ---- the travel -----------------------------------------------------------------------------

export type Pose = { q: number; az: number; pol: number };

export const TRAVEL = {
  sweep: 34,          // seconds for one pass, west to east or back
  pause: 3.5,         // rest at each end
  delay: 1.2,         // after the first frame: the picture rests before the camera starts
  idle: 8,            // seconds without interaction before the travel resumes
  blend: 3.2,         // seconds to merge from wherever the visitor left the camera into the curve (more when far off)
  // End of the pass relative to the start pose.
  dq: 0.7,            // 70 m along the waterfront
  dazDeg: 16,         // gentle azimuth drift (the camera swings round to the east as it goes)
  dpolDeg: 2.5,       // the camera lifts by this much at mid-pass and settles back (a crane arc)
  polEndDeg: 0.8,     // and ends this much higher than it started
};

// How far a pass goes. The painted view (?wc=a) only turns, so `dq` may be 0.
export type TravelPath = { dq: number; dazDeg: number; dpolDeg: number; polEndDeg: number };

// Where the travel starts: the start pose of the view (set by the scene from framing.ts).
export type TravelBase = Pose;

// Pose at progress p (0 start, 1 end of the pass) of the curve.
export function travelPose(base: TravelBase, p: number, path: TravelPath = TRAVEL): Pose {
  return {
    q: base.q + path.dq * p,
    az: base.az + path.dazDeg * DEG * p,
    pol: base.pol + (path.dpolDeg * Math.sin(Math.PI * p) + path.polEndDeg * p) * DEG,
  };
}

const CYCLE = 2 * (TRAVEL.sweep + TRAVEL.pause);

// Progress p of the pass and the direction (+1 eastward, -1 back) at a time of the cycle.
// The cycle: sweep east, rest, sweep back, rest. Each sweep is a quintic ease in and out.
export function cycleAt(tau: number): { p: number; dir: 1 | -1; resting: boolean } {
  const t = ((tau % CYCLE) + CYCLE) % CYCLE;
  const S = TRAVEL.sweep, P = TRAVEL.pause;
  if (t < S) return { p: smoother(t / S), dir: 1, resting: false };
  if (t < S + P) return { p: 1, dir: 1, resting: true };
  if (t < 2 * S + P) return { p: 1 - smoother((t - S - P) / S), dir: -1, resting: false };
  return { p: 0, dir: -1, resting: true };
}

// Cycle time at which a sweep in the given direction is at progress p (inverse of cycleAt).
export function cycleTimeFor(p: number, dir: 1 | -1): number {
  const c = Math.max(0, Math.min(1, p));
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (smoother(m) < c) lo = m; else hi = m; }
  const u = (lo + hi) / 2;
  return dir > 0 ? u * TRAVEL.sweep : TRAVEL.sweep + TRAVEL.pause + (1 - u) * TRAVEL.sweep;
}

// ---- the state machine ----------------------------------------------------------------------

export type Travel = {
  base: TravelBase;
  path: TravelPath;
  // 'run': the camera follows the curve; 'wait': the visitor is in charge (resumes after TRAVEL.idle).
  mode: 'run' | 'wait';
  // Off for good: reduced motion, the debug hold, or the visitor pressed pause.
  disabled: boolean;
  userPaused: boolean;
  tau: number;      // time in the cycle (negative = the initial rest)
  idle: number;     // seconds without interaction while waiting
  blend: number;    // 0..1 progress of the merge into the curve
  blendSeconds: number; // how long this merge takes (longer the further the visitor left the camera)
  off: Pose;        // the offset being merged away
  dir: 1 | -1;
};

export function createTravel(base: TravelBase, disabled: boolean, path: TravelPath = TRAVEL): Travel {
  return {
    base, path, mode: 'run', disabled, userPaused: false, tau: -TRAVEL.delay, idle: 0, blend: 1, blendSeconds: TRAVEL.blend,
    off: { q: 0, az: 0, pol: 0 }, dir: 1,
  };
}

// Any interaction: the visitor is in charge now.
export function interrupt(tr: Travel): void {
  tr.mode = 'wait';
  tr.idle = 0;
}

// Starts following the curve again from the pose the camera is in, without a jump: the cycle
// time is the one whose q is nearest, and the remaining difference is merged away over TRAVEL.blend.
export function resume(tr: Travel, pose: Pose): void {
  const along = tr.path.dq ? (pose.q - tr.base.q) / tr.path.dq : (pose.az - tr.base.az) / (tr.path.dazDeg * DEG);
  const p = Math.max(0, Math.min(1, along));
  tr.tau = cycleTimeFor(p, tr.dir);
  const c = travelPose(tr.base, p, tr.path);
  tr.off = { q: pose.q - c.q, az: pose.az - c.az, pol: pose.pol - c.pol };
  tr.blend = 0;
  const far = (Math.abs(tr.off.az) + Math.abs(tr.off.pol)) / DEG;
  tr.blendSeconds = Math.min(8, TRAVEL.blend + 0.1 * far + 6 * Math.abs(tr.off.q));
  tr.mode = 'run';
  tr.idle = 0;
}

// Advances the travel by dt. `pose` is where the camera is now, `busy` is true while the visitor
// drags or a manual move is in flight, `zoomed` while any zoom level above the first is chosen.
// Returns the pose to apply, or null when the visitor (or a switch) is in charge.
export function tickTravel(tr: Travel, dt: number, pose: Pose, busy: boolean, zoomed: boolean): Pose | null {
  if (tr.disabled || tr.userPaused) return null;
  if (tr.mode === 'wait') {
    if (busy || zoomed) { tr.idle = 0; return null; }
    tr.idle += dt;
    if (tr.idle < TRAVEL.idle) return null;
    resume(tr, pose);
  }
  tr.tau += dt;
  const { p, dir } = cycleAt(Math.max(0, tr.tau));
  tr.dir = dir;
  const c = travelPose(tr.base, p, tr.path);
  if (tr.blend < 1) tr.blend = Math.min(1, tr.blend + dt / tr.blendSeconds);
  const k = 1 - smooth(tr.blend);
  return { q: c.q + tr.off.q * k, az: c.az + tr.off.az * k, pol: c.pol + tr.off.pol * k };
}

// Pause button: true = the travel is on.
export function setTravelOn(tr: Travel, on: boolean): void {
  tr.userPaused = !on;
  if (on) { tr.mode = 'wait'; tr.idle = TRAVEL.idle; } // resumes at the next tick, from where the camera is
  else tr.mode = 'wait';
}

// Time of a full pass in seconds (for the checks and the report).
export const TRAVEL_PASS_SECONDS = TRAVEL.sweep;
export const TRAVEL_CYCLE_SECONDS = CYCLE;
