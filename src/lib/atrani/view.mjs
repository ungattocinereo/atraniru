// Camera of the hero figure: long-lens perspective, fixed tilt, horizontal turn within ±50° of the default view.
export const VIEW = Object.freeze({
  center: Object.freeze([56, 41, 10]),
  elevationDeg: 22,
  distance: 342,
  // Narrow screens frame a central fragment: the Collegiata and the eastern arches.
  narrow: Object.freeze({ center: Object.freeze([92, 42, 18]), distance: 360 }),
  vfovWide: 20,
  vfovNarrow: 15,
  narrowMaxWidth: 600,
  aspectWide: 1.85,
  aspectNarrow: 0.95,
  azimuthDefaultDeg: 8,
  azimuthLimitDeg: 50,
  stepDeg: 20,
  holdDegPerSec: 30,
});

/** Debug and self-review shots only; the public UI exposes just left / reset / right. */
export const REVIEW_SHOTS = Object.freeze([
  { id: 'front', azimuthDeg: VIEW.azimuthDefaultDeg },
  { id: 'left', azimuthDeg: -50 },
  { id: 'right', azimuthDeg: 50 },
  { id: 'collegiata', azimuthDeg: 25, center: [118, 22, 10], distance: 220 },
  { id: 'arcade', azimuthDeg: -5, center: [50, 10, 25], distance: 200 },
].map(Object.freeze));

const RAD = Math.PI / 180;

/** Azimuth 0 puts the camera due south of the centre looking north; positive azimuth moves it east. */
export function cameraPosition(azimuthDeg, view = VIEW) {
  const el = view.elevationDeg * RAD, az = azimuthDeg * RAD;
  const r = view.distance * Math.cos(el);
  return [view.center[0] + r * Math.sin(az), view.center[1] + view.distance * Math.sin(el), view.center[2] + r * Math.cos(az)];
}

export function clampAzimuth(deg, view = VIEW) {
  return Math.min(view.azimuthLimitDeg, Math.max(-view.azimuthLimitDeg, deg));
}

export function stepAzimuth(current, dir, view = VIEW) {
  return clampAzimuth(current + dir * view.stepDeg, view);
}

/** −1 / 1 at (or within 1e-3° of) the left / right limit, else 0. */
export function atLimit(deg, view = VIEW) {
  if (deg >= view.azimuthLimitDeg - 1e-3) return 1;
  if (deg <= -view.azimuthLimitDeg + 1e-3) return -1;
  return 0;
}

/** Orbit parameters (centre, distance) for a layout variant. */
export function orbitFor(variant, view = VIEW) {
  return variant === 'narrow' ? { ...view, center: view.narrow.center, distance: view.narrow.distance } : view;
}

export function viewFor(viewportWidth, view = VIEW) {
  return viewportWidth <= view.narrowMaxWidth
    ? { vfov: view.vfovNarrow, aspect: view.aspectNarrow, variant: 'narrow' }
    : { vfov: view.vfovWide, aspect: view.aspectWide, variant: 'wide' };
}
