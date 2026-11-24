import { position } from './orbit.ts';
import { pathOffset } from './camrig.ts';

export type Vec3 = [number, number, number];

// The whole town with the beach and the church promontory, in scene coordinates (Y up).
export const TOWN_BOX = { min: [-190, 0, -270] as Vec3, max: [130, 150, 80] as Vec3 };
export const FRAME_MARGIN = 0.08;

// Task 10: the box above overstates the town (its empty corners project far outside the
// houses), so the hero framing fits these support points instead: the extreme vertices of
// town, landmarks and shore in 96 directions (scene coordinates, metres), the main town only
// (z >= -205: the scattered houses higher up the valley may leave the frame at the top).
// [85, 74, -40] is the top of the bell tower. ([-209, 104, -58], a lone vertex high on the west
// slope that never shows in the hero view, is left out: it pushed the town off-centre.)
export const TOWN_POINTS: Vec3[] = [
  [-2, 113, -204], [85, 74, -40], [132, 62, -198], [-122, 77, 20], [-73, 18, 96],
  [-173, 52, -205], [-5, 0, 85], [100, 19, 3], [81, -1, 30], [113, 2, -17], [-173, 41, -205],
  [-74, 16, 96], [105, 2, 6], [-72, -1, 95], [114, 2, -22], [-80, 0, 92], [-162, 0, -205],
  [110, -2, -8], [-172, 0, -100], [-55, 0, -199], [102, -3, -110], [113, -1, -38],
];
// Style C retune: the start frame also keeps a generous band of sea in front of the beach, so the
// rock breakwater (Blender (36,-155)..(-52,-180) = scene x 36..-52, z 155..180) with the moored boats
// behind it, the motor boats, the ferry and the barge are in the picture. These two points sit a few
// metres beyond the ends of the breakwater; the frame is fitted on the town points plus these.
export const SEA_POINTS: Vec3[] = [[44, 0, 162], [-58, 0, 186]];
export const FRAME_POINTS: Vec3[] = [...TOWN_POINTS, ...SEA_POINTS];
// Share of the canvas the town spans: horizontally (NDC half-width: 0.56 = 56 % of the width)
// and at most vertically (top and bottom, NDC). Wide stages fill by width, phones nearly edge to edge.
export const TOWN_FILL = {
  // Wide: the height binds (town + the sea band down to the breakwater): the town ends up at about
  // 56 % of the width. The sea (and the town) are then 28-30 % of the frame at the bottom.
  wide: { x: 0.62, top: 0.98, bottom: 0.96 },
  // Phone: the width binds; top 0.7 / bottom 0.9 centres the content 10 % of the half-height below the middle,
  // so the hills close the top and the band of sea with the breakwater is not followed by empty water.
  phone: { x: 0.94, top: 0.7, bottom: 0.9 },
};

// Azimuth (from +Z around Y), elevation and distance of the hero camera about the focus.
export function heroPose(focus: Vec3, heroPosition: Vec3) {
  const dx = heroPosition[0] - focus[0];
  const dy = heroPosition[1] - focus[1];
  const dz = heroPosition[2] - focus[2];
  const distance = Math.hypot(dx, dy, dz);
  return { azimuth: Math.atan2(dx, dz), polar: Math.asin(dy / distance), distance };
}

function sub(a: Vec3, b: Vec3): Vec3 { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a: Vec3, b: Vec3) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(a: Vec3): Vec3 { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; }

// Extents of the box in normalised device coordinates for a camera looking at the pivot.
export function projectBox(
  pivot: Vec3, azimuth: number, polar: number, distance: number,
  fovDeg: number, aspect: number, box = TOWN_BOX,
) {
  const eye = position({ azimuth, polar, va: 0, vp: 0 }, pivot, distance);
  const forward = norm(sub(pivot, eye));
  const right = norm(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const x of [box.min[0], box.max[0]]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) {
    const p = sub([x, y, z], eye);
    const depth = dot(p, forward);
    const nx = dot(p, right) / (depth * tanV * aspect);
    const ny = dot(p, up) / (depth * tanV);
    minX = Math.min(minX, nx); maxX = Math.max(maxX, nx);
    minY = Math.min(minY, ny); maxY = Math.max(maxY, ny);
  }
  return { minX, maxX, minY, maxY };
}

// Extents of a point set in NDC (same camera as projectBox).
export function projectPoints(
  pivot: Vec3, azimuth: number, polar: number, distance: number,
  fovDeg: number, aspect: number, points: Vec3[] = TOWN_POINTS,
) {
  const eye = position({ azimuth, polar, va: 0, vp: 0 }, pivot, distance);
  const forward = norm(sub(pivot, eye));
  const right = norm(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const q of points) {
    const p = sub(q, eye);
    const depth = dot(p, forward);
    const nx = dot(p, right) / (depth * tanV * aspect);
    const ny = dot(p, up) / (depth * tanV);
    minX = Math.min(minX, nx); maxX = Math.max(maxX, nx);
    minY = Math.min(minY, ny); maxY = Math.max(maxY, ny);
  }
  return { minX, maxX, minY, maxY };
}

// Town framing (Task 10): the town points span `fill.x` of the half-width, centred, unless they
// would then pass `fill.top` / `fill.bottom` vertically; vertically they are centred between
// those two limits. The pivot moves along the camera's right and up axes, so this works for
// any orbit angle. `minDistance` keeps the camera from coming closer than that (the scene
// passes the hero distance, so turning and tilting never zoom in, only out when the town
// would otherwise leave the frame, e.g. seen from above).
export function fitTown(o: {
  focus: Vec3; azimuth: number; polar: number; fovDeg: number; aspect: number;
  fill?: { x: number; top: number; bottom: number }; points?: Vec3[]; minDistance?: number;
}) {
  const points = o.points ?? FRAME_POINTS;
  const fill = o.fill ?? (o.aspect >= 1.3 ? TOWN_FILL.wide : TOWN_FILL.phone);
  const tanV = Math.tan((o.fovDeg * Math.PI) / 360);
  const centerY = (fill.top - fill.bottom) / 2;
  const halfY = (fill.top + fill.bottom) / 2;
  const fwd = norm(sub([0, 0, 0], position({ azimuth: o.azimuth, polar: o.polar, va: 0, vp: 0 }, [0, 0, 0], 1)));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  let pivot: Vec3 = [...o.focus];
  let distance = 400;
  for (let iter = 0; iter < 16; iter++) {
    const fits = (d: number) => {
      const b = projectPoints(pivot, o.azimuth, o.polar, d, o.fovDeg, o.aspect, points);
      return (b.maxX - b.minX) / 2 <= fill.x && (b.maxY - b.minY) / 2 <= halfY;
    };
    let lo = 20, hi = 4000;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    distance = Math.max(hi, o.minDistance ?? 0);
    const b = projectPoints(pivot, o.azimuth, o.polar, distance, o.fovDeg, o.aspect, points);
    const dx = ((b.minX + b.maxX) / 2) * distance * tanV * o.aspect;
    const dy = (((b.minY + b.maxY) / 2) - centerY) * distance * tanV;
    pivot = [pivot[0] + right[0] * dx + up[0] * dy, pivot[1] + right[1] * dx + up[1] * dy, pivot[2] + right[2] * dx + up[2] * dy];
  }
  return { distance, pivot };
}

// Distance and pivot that put the whole box inside the frame with the margin on every side.
// The hero direction and fov stay; only the distance depends on the aspect ratio.
export function fitFraming(o: {
  focus: Vec3; azimuth: number; polar: number; fovDeg: number; aspect: number;
  centerY?: number; margin?: number; box?: typeof TOWN_BOX;
}) {
  const margin = o.margin ?? FRAME_MARGIN;
  const limit = 1 - margin;
  const centerY = o.centerY ?? 0;
  const tanV = Math.tan((o.fovDeg * Math.PI) / 360);
  let sx = 0, sy = 0, distance = 400;
  for (let iter = 0; iter < 14; iter++) {
    const pivot: Vec3 = [o.focus[0] + sx, o.focus[1] + sy, o.focus[2]];
    const fits = (d: number) => {
      const b = projectBox(pivot, o.azimuth, o.polar, d, o.fovDeg, o.aspect, o.box);
      return Math.max(b.maxX, -b.minX, b.maxY, -b.minY) <= limit;
    };
    let lo = 20, hi = 4000;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    distance = hi;
    const b = projectBox(pivot, o.azimuth, o.polar, distance, o.fovDeg, o.aspect, o.box);
    sx += ((b.minX + b.maxX) / 2) * distance * tanV * o.aspect;
    sy += (((b.minY + b.maxY) / 2) - centerY) * distance * tanV;
  }
  return { distance, pivot: [o.focus[0] + sx, o.focus[1] + sy, o.focus[2]] as Vec3 };
}

// ---------------------------------------------------------------------------------------------
// Round 3: the closer, isometric-like start view (replaces fitTown for the scene).
//
// One distance for every azimuth, elevation and travel position (the zoom level divides it): the
// camera never backs away when the town turns. The distance comes from the width the town should
// span; the pivot is chosen so the town is centred and the band of sea down to the breakwater just
// fits at the bottom. Turning and travelling then only move the camera about / along that pivot.

// The built-up town as the visitor reads it: the west houses, the beach and arcade, the church and
// its promontory (a subset of TOWN_POINTS plus the beach front). The scattered houses higher up the
// valley are left out on purpose: they may leave the frame at the top.
export const TOWN_CORE_POINTS: Vec3[] = [
  [-122, 77, 20], [-73, 18, 96], [-72, -1, 95], [-80, 0, 92], [-5, 0, 85], [81, -1, 30], [100, 19, 3],
  [105, 2, 6], [110, -2, -8], [113, 2, -17], [114, 2, -22], [113, -1, -38], [85, 74, -40],
];

// The start view. Azimuth is about +Z toward +x (the camera stands south of the town, east of it for
// positive values); the manifest's hero camera (fov 25.5, 15 deg, 13 deg elevation) is no longer used.
export const START_VIEW = {
  fovDeg: 12,
  azimuthDeg: 14,
  polarDeg: 20,
  // The live stage uses the sea points as its vertical anchor at 9:5 and 10:11.
  // Keep the wide top anchor for direct fitStart callers that request tower alignment.
  wide: { share: 0.8, top: 0.895 as number | undefined, bottom: 0.93 },
  phone: { share: 1.05, top: undefined as number | undefined, bottom: 0.9 },
  // The start pose rests this far west of the centre of the pan path (q units, see camrig.ts).
  startQ: -0.15,
};
export const TOWER_TOP: Vec3 = [85, 74, -40];

// Where the visitor may turn and tilt, relative to the start view (azimuth) and absolute (elevation).
// Tuned for the closer camera: less terrain is visible, so the old far-view limits are not needed.
export const VIEW_LIMITS = {
  azimuthDeg: [-40, 55] as [number, number],
  polarDeg: [12, 55] as [number, number],
};

export function fitStart(o: {
  azimuth: number; polar: number; fovDeg: number; aspect: number;
  share: number; bottom: number; top?: number; points?: Vec3[]; sea?: Vec3[];
}) {
  const points = o.points ?? TOWN_CORE_POINTS;
  const sea = o.sea ?? SEA_POINTS;
  const tanV = Math.tan((o.fovDeg * Math.PI) / 360);
  const fwd = norm(sub([0, 0, 0], position({ azimuth: o.azimuth, polar: o.polar, va: 0, vp: 0 }, [0, 0, 0], 1)));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  let pivot: Vec3 = [-5, 20, 20];
  let distance = 400;
  for (let iter = 0; iter < 20; iter++) {
    let lo = 20, hi = 6000;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const b = projectPoints(pivot, o.azimuth, o.polar, mid, o.fovDeg, o.aspect, points);
      if ((b.maxX - b.minX) / 2 <= o.share) hi = mid; else lo = mid;
    }
    distance = hi;
    const b = projectPoints(pivot, o.azimuth, o.polar, distance, o.fovDeg, o.aspect, points);
    const s = projectPoints(pivot, o.azimuth, o.polar, distance, o.fovDeg, o.aspect, sea);
    const dx = ((b.minX + b.maxX) / 2) * distance * tanV * o.aspect;
    const t = projectPoints(pivot, o.azimuth, o.polar, distance, o.fovDeg, o.aspect, [TOWER_TOP]);
    const dy = (o.top !== undefined ? t.maxY - o.top : s.minY + o.bottom) * distance * tanV;
    pivot = [pivot[0] + right[0] * dx + up[0] * dy, pivot[1] + right[1] * dx + up[1] * dy, pivot[2] + right[2] * dx + up[2] * dy];
  }
  return { distance, pivot };
}

// Where the camera stands for a state of the rig: the pivot follows the pan path (plus a lift when zoomed),
// the camera orbits it at one distance (distance0 / zoom). Turning (az) and tilting (pol) never change the
// pivot or the distance, so the town stays centred and the camera never backs away.
export const ZOOM_LIFT = 20; // metres at the closest zoom: the zoomed view centres a little higher, on the houses
export function rigPlacement(o: {
  pivot0: Vec3; distance0: number; baseAzimuth: number;
  q: number; az: number; pol: number; zoom: number; zoomMax: number;
}) {
  const lift = ZOOM_LIFT * Math.min(1, Math.max(0, (o.zoom - 1) / (o.zoomMax - 1)));
  const off = pathOffset(o.q);
  const pivot: Vec3 = [o.pivot0[0] + off[0], o.pivot0[1] + off[1] + lift, o.pivot0[2] + off[2]];
  const distance = o.distance0 / o.zoom;
  const azimuth = o.baseAzimuth + o.az;
  const eye = position({ azimuth, polar: o.pol, va: 0, vp: 0 }, pivot, distance);
  return { pivot, distance, azimuth, eye };
}
