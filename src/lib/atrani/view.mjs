// Camera of the Atrani hero picture: a low long lens from the sea in the south-east — the open side of the bay, with
// the church promontory nearest — and the fan of pre-rendered
// frames around it. Shared by the bake (tools/atrani-render), the manifest and the tests; the site page only reads the
// manifest.
const RAD = Math.PI / 180;

export const VIEW = Object.freeze({
  /** Azimuth 0 looks due north from the sea; positive moves the camera east. */
  azimuthDeg: 40,
  elevationDeg: 15,
  vfovDeg: 12,
  /** Frames of the turn: FRAMES steps over ± SPAN degrees around the default azimuth. */
  spanDeg: 15,
  frames: 11,
  wide: Object.freeze({ center: Object.freeze([42, 21, 36]), distance: 548, aspect: 1.85, poster: Object.freeze([2200, 1190]), frame: Object.freeze([1480, 800]) }),
  // Narrow screens frame the Collegiata and the eastern arches.
  narrow: Object.freeze({ center: Object.freeze([90, 33, 26]), distance: 520, aspect: 0.95, poster: Object.freeze([1200, 1264]), frame: Object.freeze([900, 948]) }),
});

export const VARIANTS = Object.freeze(['wide', 'narrow']);
export const THEMES = Object.freeze(['day', 'night']);

/** Index of the frame that shows the default view. */
export const HOME_FRAME = (VIEW.frames - 1) / 2;

/** Azimuth of frame `index` (0 … frames − 1): the first frame looks most from the west, the last most from the east. */
export function frameAzimuth(index, view = VIEW) {
  return view.azimuthDeg - view.spanDeg + (2 * view.spanDeg * index) / (view.frames - 1);
}

export function frameAzimuths(view = VIEW) {
  return Array.from({ length: view.frames }, (_, i) => Math.round(frameAzimuth(i, view) * 1000) / 1000);
}

/** Camera position on the orbit of a variant. */
export function cameraPosition(azimuthDeg, variant = 'wide', view = VIEW) {
  const orbit = view[variant], el = view.elevationDeg * RAD, az = azimuthDeg * RAD;
  const r = orbit.distance * Math.cos(el);
  return [orbit.center[0] + r * Math.sin(az), orbit.center[1] + orbit.distance * Math.sin(el), orbit.center[2] + r * Math.cos(az)];
}

/** Which variant a viewport of this width shows (the layout switches at 600 px). */
export function variantFor(viewportWidth) {
  return viewportWidth <= 600 ? 'narrow' : 'wide';
}

/** Nearest frame for a fractional position, clamped to the fan. */
export function clampFrame(position, view = VIEW) {
  return Math.min(view.frames - 1, Math.max(0, position));
}
