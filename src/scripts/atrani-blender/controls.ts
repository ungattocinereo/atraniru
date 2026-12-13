import { classifyGesture, drag, step, type Limits, type Orbit } from './orbit';
import {
  PAN_LIMITS, PAN_UNIT, ZOOM_LEVELS, createTravel, interrupt, resume, setTravelOn, tickTravel, zoomStep, zoomTo, zoomValue,
  type Pose, type TravelPath, type Zoom,
} from './camrig';
import { blenderCopy as copy } from './copy';
import type { Layer } from './scene';

const DEG = Math.PI / 180;
const TURN_BUTTON = 12 * DEG;
const TURN_KEY = 6 * DEG;
const PAN_BUTTON = 0.32; // share of the frame width a button moves the view along the town
const PAN_KEY = 0.16;
const TURN_SECONDS = 0.35;
const KEY_SECONDS = 0.2;
const RESET_SECONDS = 0.6;
const SENSITIVITY_AZ = 90 * DEG; // the canvas width turns the view by 90 degrees (default zoom)
const SENSITIVITY_POL = 45 * DEG; // the canvas height tilts it by 45 degrees
const STALE_MS = 80; // a pointer that rested before release does not fling

// What the scene shares with the controls: the pan coordinate (an Orbit used as a spring with
// limits: `azimuth` is q, in camrig PAN_UNIT metres), the zoom, and the metres the canvas spans.
export type CamState = {
  orbit: Orbit;
  pan: Orbit;
  zoom: Zoom;
  view: { frameWidth: number; azimuth: number };
  // Zoom level of the start view (0 unless given) and how the travel moves from there.
  home?: number;
  path?: TravelPath;
};

type Tween = { az0: number; pol0: number; q0: number; az1: number; pol1: number; q1: number; t: number; dur: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const PAN_LIMITS_ORBIT: Limits = { azimuth: PAN_LIMITS, polar: [-1e3, 1e3] };

// Pointer, touch, keyboard and button control of the camera rig. By default the rig travels on
// its own (camrig.ts: a slow dolly from the west of the town to the east); any interaction hands
// the camera to the visitor at once, and the travel resumes after a pause. It reports activity
// while the camera moves or the travel is waiting to resume.
//
// Interaction model. Default zoom: horizontal drag and the left/right buttons and arrows turn the
// town (azimuth), vertical drag and up/down tilt it. Zoomed in (levels 2 and 3): the same gestures
// move the view ALONG the town (the pivot travels west/east between soft limits), vertical still
// tilts. Plus/minus (and the keys + and -) step through the three zoom levels.
export function createControls(
  viewport: HTMLElement,
  rig: CamState,
  limits: Limits,
  reducedMotion: boolean,
  wake: () => void = () => {},
  signal?: AbortSignal,
): Layer & { reset(): void } {
  const { orbit, pan, zoom } = rig;
  const canvas = viewport.querySelector<HTMLCanvasElement>('canvas[data-blender-canvas]');
  if (!canvas) throw new Error('Interactive camera controls need a canvas');
  const scope: ParentNode = viewport.closest('.model-stage') ?? document;
  const start = { azimuth: orbit.azimuth, polar: orbit.polar, q: pan.azimuth };
  const events = new AbortController();
  const opts = { signal: events.signal };
  signal?.addEventListener('abort', () => events.abort(), { once: true });

  const debug = (window as unknown as { __atraniBlender?: Record<string, unknown> }).__atraniBlender;
  // Check scripts hold the camera still from the very first frame with this flag.
  let holdFlag = !!(window as unknown as { __atraniHoldCamera?: boolean }).__atraniHoldCamera;
  const travel = createTravel({ q: start.q, az: start.azimuth, pol: start.polar }, reducedMotion || holdFlag, rig.path);

  let tween: Tween | null = null;
  let moving = false;
  let held = false;
  let pointer: { id: number; x: number; y: number; lastX: number; lastY: number; mode: 'undecided' | 'orbit' | 'mouse'; lastMove: number } | null = null;

  const pose = (): Pose => ({ q: pan.azimuth, az: orbit.azimuth, pol: orbit.polar });
  const home = rig.home ?? 0;
  const zoomed = () => zoom.index > home;
  const frameQ = () => (rig.view.frameWidth || 300) / PAN_UNIT;

  function goTo(az: number, pol: number, q: number, seconds: number) {
    const a = clamp(az, limits.azimuth[0], limits.azimuth[1]);
    const p = clamp(pol, limits.polar[0], limits.polar[1]);
    const qq = clamp(q, PAN_LIMITS[0], PAN_LIMITS[1]);
    orbit.va = 0; orbit.vp = 0; pan.va = 0;
    if (reducedMotion) {
      tween = null;
      orbit.azimuth = a; orbit.polar = p; pan.azimuth = qq;
    } else {
      tween = { az0: orbit.azimuth, pol0: orbit.polar, q0: pan.azimuth, az1: a, pol1: p, q1: qq, t: 0, dur: seconds };
    }
    moving = true;
    wake();
  }

  // Relative move from the end of the move in flight (so repeated presses add up).
  function move(dAz: number, dPol: number, dQ: number, seconds: number) {
    interrupt(travel);
    const baseAz = tween ? tween.az1 : orbit.azimuth;
    const basePol = tween ? tween.pol1 : orbit.polar;
    const baseQ = tween ? tween.q1 : pan.azimuth;
    goTo(baseAz + dAz, basePol + dPol, baseQ + dQ, seconds);
  }

  function reset() {
    interrupt(travel);
    setZoom(home);
    goTo(start.azimuth, start.polar, start.q, RESET_SECONDS);
  }

  function setZoom(index: number) {
    if (reducedMotion) {
      const i = clamp(index, 0, zoom.levels.length - 1);
      zoom.index = i; zoom.from = zoom.to = zoom.levels[i]; zoom.t = 1;
      wake();
    } else if (!zoomTo(zoom, index)) return;
    moving = true;
    syncButtons();
    wake();
  }
  function zoomBy(d: number) {
    interrupt(travel);
    setZoom(zoom.index + d);
  }

  // Sideways gestures: turn at the default zoom, travel along the town when zoomed in.
  function sideways(dir: number, byButton: boolean) {
    if (zoomed()) move(0, 0, dir * (byButton ? PAN_BUTTON : PAN_KEY) * frameQ(), byButton ? TURN_SECONDS : KEY_SECONDS);
    else move(dir * (byButton ? TURN_BUTTON : TURN_KEY), 0, 0, byButton ? TURN_SECONDS : KEY_SECONDS);
  }

  const turns: Record<string, [number, number]> = {
    left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1],
  };
  const turnButtons = [...scope.querySelectorAll<HTMLButtonElement>('[data-turn]')];
  const zoomButtons = [...scope.querySelectorAll<HTMLButtonElement>('[data-zoom]')];
  const travelButtons = [...scope.querySelectorAll<HTMLButtonElement>('[data-travel]')];
  for (const button of turnButtons) {
    const dir = turns[button.dataset.turn ?? ''];
    button.disabled = false;
    if (!dir) continue;
    button.addEventListener('click', () => {
      if (dir[0] !== 0) sideways(dir[0], true);
      else move(0, dir[1] * TURN_BUTTON, 0, TURN_SECONDS);
    }, opts);
  }
  for (const button of scope.querySelectorAll<HTMLButtonElement>('[data-reset]')) {
    button.disabled = false;
    button.addEventListener('click', reset, opts);
  }
  for (const button of zoomButtons) {
    button.disabled = false;
    button.addEventListener('click', () => { if (button.getAttribute('aria-disabled') !== 'true') zoomBy(button.dataset.zoom === 'in' ? 1 : -1); }, opts);
  }
  for (const button of travelButtons) {
    button.addEventListener('click', () => { setTravelOn(travel, travel.userPaused); syncButtons(); wake(); }, opts);
  }

  // Button states: zoom ends, travel toggle, and the wording of the left/right buttons.
  function syncButtons() {
    for (const b of zoomButtons) {
      const atEnd = b.dataset.zoom === 'in' ? zoom.index >= zoom.levels.length - 1 : zoom.index <= 0;
      b.setAttribute('aria-disabled', String(atEnd));
    }
    for (const b of travelButtons) {
      b.disabled = reducedMotion || holdFlag;
      const on = !travel.userPaused && !travel.disabled;
      b.setAttribute('aria-pressed', String(on));
      b.title = on ? copy.travelPause : copy.travelPlay;
    }
    const z = zoomed();
    // The page moves what would lie over the town out of the way (paper-scene.css, the caption of the ink sheet).
    if (scope instanceof HTMLElement) scope.toggleAttribute('data-zoomed', z);
    for (const b of turnButtons) {
      if (b.dataset.turn === 'left') { b.setAttribute('aria-label', z ? copy.panLeft : copy.turnLeft); b.title = z ? copy.panLeft : copy.turnLeft; }
      if (b.dataset.turn === 'right') { b.setAttribute('aria-label', z ? copy.panRight : copy.turnRight); b.title = z ? copy.panRight : copy.turnRight; }
    }
  }
  syncButtons();

  canvas.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') sideways(-1, false);
    else if (e.key === 'ArrowRight') sideways(1, false);
    else if (e.key === 'ArrowUp') move(0, TURN_KEY, 0, KEY_SECONDS);
    else if (e.key === 'ArrowDown') move(0, -TURN_KEY, 0, KEY_SECONDS);
    else if (e.key === '+' || e.key === '=') zoomBy(1);
    else if (e.key === '-' || e.key === '_') zoomBy(-1);
    else if (e.key === 'Home') reset();
    else return;
    e.preventDefault();
  }, opts);

  function release() {
    if (!pointer) return;
    if (reducedMotion || performance.now() - pointer.lastMove > STALE_MS) { orbit.va = 0; orbit.vp = 0; pan.va = 0; }
    pointer = null;
    held = false;
    moving = true;
    wake();
  }

  canvas.addEventListener('pointerdown', e => {
    if (pointer || (e.pointerType === 'mouse' && e.button !== 0)) return;
    interrupt(travel);
    tween = null;
    orbit.va = 0; orbit.vp = 0; pan.va = 0;
    const mouse = e.pointerType !== 'touch';
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, mode: mouse ? 'mouse' : 'undecided', lastMove: performance.now() };
    if (mouse) { canvas.setPointerCapture(e.pointerId); held = true; wake(); }
  }, opts);

  canvas.addEventListener('pointermove', e => {
    if (!pointer || e.pointerId !== pointer.id) return;
    if (pointer.mode === 'undecided') {
      const verdict = classifyGesture(e.clientX - pointer.x, e.clientY - pointer.y);
      if (verdict === 'undecided') return;
      if (verdict === 'scroll') { pointer = null; return; } // the page scrolls; the browser takes over
      pointer.mode = 'orbit';
      pointer.lastX = pointer.x; pointer.lastY = pointer.y;
      held = true;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    }
    interrupt(travel);
    const w = viewport.clientWidth || 1, h = viewport.clientHeight || 1;
    const dx = (e.clientX - pointer.lastX) / w, dy = (e.clientY - pointer.lastY) / h;
    if (zoomed()) {
      // The town follows the finger: the pivot moves the opposite way along the waterfront.
      const along = Math.cos(rig.view.azimuth);
      drag(pan, -dx * (rig.view.frameWidth / PAN_UNIT) * along, 0, PAN_LIMITS_ORBIT);
      drag(orbit, 0, dy * SENSITIVITY_POL, limits);
    } else {
      drag(orbit, -dx * SENSITIVITY_AZ, dy * SENSITIVITY_POL, limits);
    }
    pointer.lastX = e.clientX; pointer.lastY = e.clientY;
    pointer.lastMove = performance.now();
    moving = true;
    wake();
  }, opts);

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, e => { if (pointer && e.pointerId === pointer.id) release(); }, opts);
  }

  let traveling = false;
  const api = {
    // Debug and check switch: holds the camera at the start view (or lets the travel run again).
    hold(on: boolean) {
      holdFlag = on;
      travel.disabled = on || reducedMotion;
      if (on) { tween = null; zoom.index = home; zoom.t = 1; zoom.from = zoom.to = zoom.levels[home]; goToNow(start.azimuth, start.polar, start.q); }
      else { travel.tau = -0.5; travel.mode = 'run'; travel.blend = 1; travel.off = { q: 0, az: 0, pol: 0 }; }
      syncButtons();
      wake();
    },
    travelState: () => ({ mode: travel.mode, tau: travel.tau, idle: travel.idle, userPaused: travel.userPaused, disabled: travel.disabled, traveling }),
    setPan(q: number) { pan.azimuth = q; pan.va = 0; wake(); },
    setZoom(i: number) { zoom.index = clamp(i, 0, zoom.levels.length - 1); zoom.from = zoom.to = zoom.levels[zoom.index]; zoom.t = 1; syncButtons(); wake(); },
  };
  function goToNow(az: number, pol: number, q: number) {
    orbit.azimuth = az; orbit.polar = pol; pan.azimuth = q; orbit.va = orbit.vp = pan.va = 0; moving = false;
  }
  if (debug) Object.assign(debug, { cam: api, holdCamera: api.hold });

  return {
    setReducedMotion(reduced) {
      reducedMotion = reduced;
      travel.disabled = reduced || holdFlag;
      if (reduced) {
        tween = null;
        zoom.from = zoom.to = zoomValue(zoom);
        zoom.t = 1;
        goToNow(clamp(orbit.azimuth, ...limits.azimuth), clamp(orbit.polar, ...limits.polar), clamp(pan.azimuth, ...PAN_LIMITS));
        traveling = false;
      } else if (!travel.disabled && !travel.userPaused) {
        if (zoomed()) interrupt(travel);
        else resume(travel, pose());
      }
      syncButtons();
    },
    update(dt) {
      const d = Math.min(dt, 0.05);
      const zoomAnimating = zoomStep(zoom, d);
      const busy = held || tween !== null || moving || zoomAnimating;
      const auto = tickTravel(travel, d, pose(), busy, zoomed());
      if (auto) {
        // The curve drives the same numbers the manual controls change: no jump on hand-over.
        orbit.azimuth = auto.az; orbit.polar = auto.pol; pan.azimuth = auto.q;
        orbit.va = orbit.vp = pan.va = 0;
        traveling = true;
        return;
      }
      traveling = false;
      if (tween) {
        tween.t = Math.min(1, tween.t + d / tween.dur);
        const k = ease(tween.t);
        orbit.azimuth = tween.az0 + (tween.az1 - tween.az0) * k;
        orbit.polar = tween.pol0 + (tween.pol1 - tween.pol0) * k;
        pan.azimuth = tween.q0 + (tween.q1 - tween.q0) * k;
        if (tween.t >= 1) { tween = null; moving = false; }
        return;
      }
      const a = step(orbit, d, limits, held);
      const b = step(pan, d, PAN_LIMITS_ORBIT, held);
      moving = a || b;
    },
    active() {
      if (held || moving || tween !== null || zoom.t < 1) return true;
      if (travel.disabled || travel.userPaused) return false;
      if (travel.mode === 'run') return true;
      return zoomed() ? false : 'low'; // counting down the idle time (the water keeps 30 fps anyway)
    },
    reset,
    dispose() { events.abort(); },
  };
}
