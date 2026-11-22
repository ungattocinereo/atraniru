import { classifyGesture, drag, step, type Limits, type Orbit } from './orbit';
import type { Layer } from './scene';

const DEG = Math.PI / 180;
const TURN_BUTTON = 12 * DEG;
const TURN_KEY = 6 * DEG;
const TURN_SECONDS = 0.35;
const KEY_SECONDS = 0.2;
const RESET_SECONDS = 0.6;
const SENSITIVITY_AZ = 90 * DEG; // the canvas width turns the view by 90 degrees
const SENSITIVITY_POL = 45 * DEG; // the canvas height tilts it by 45 degrees
const STALE_MS = 80; // a pointer that rested before release does not fling

type Tween = { az0: number; pol0: number; az1: number; pol1: number; t: number; dur: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Pointer, touch, keyboard and button control of the orbit. It only changes the orbit numbers;
// the scene places the camera from them. It reports activity only while something moves.
export function createControls(
  viewport: HTMLElement,
  orbit: Orbit,
  limits: Limits,
  reducedMotion: boolean,
  wake: () => void = () => {},
  signal?: AbortSignal,
): Layer & { reset(): void } {
  const canvas = viewport.querySelector<HTMLCanvasElement>('canvas[data-blender-canvas]') ?? viewport;
  const scope: ParentNode = viewport.closest('.model-stage') ?? document;
  const start = { azimuth: orbit.azimuth, polar: orbit.polar };
  const events = new AbortController();
  const opts = { signal: events.signal };
  signal?.addEventListener('abort', () => events.abort(), { once: true });

  let tween: Tween | null = null;
  let moving = false;
  let held = false;
  let pointer: { id: number; x: number; y: number; lastX: number; lastY: number; mode: 'undecided' | 'orbit' | 'mouse'; lastMove: number } | null = null;

  canvas.tabIndex = 0;

  function goTo(az: number, pol: number, seconds: number) {
    const a = clamp(az, limits.azimuth[0], limits.azimuth[1]);
    const p = clamp(pol, limits.polar[0], limits.polar[1]);
    orbit.va = 0; orbit.vp = 0;
    if (reducedMotion) {
      tween = null;
      orbit.azimuth = a; orbit.polar = p;
    } else {
      tween = { az0: orbit.azimuth, pol0: orbit.polar, az1: a, pol1: p, t: 0, dur: seconds };
    }
    moving = true;
    wake();
  }

  function turn(dAz: number, dPol: number, seconds: number) {
    const baseAz = tween ? tween.az1 : orbit.azimuth;
    const basePol = tween ? tween.pol1 : orbit.polar;
    goTo(baseAz + dAz, basePol + dPol, seconds);
  }

  function reset() { goTo(start.azimuth, start.polar, RESET_SECONDS); }

  const turns: Record<string, [number, number]> = {
    left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1],
  };
  for (const button of scope.querySelectorAll<HTMLButtonElement>('[data-turn]')) {
    const dir = turns[button.dataset.turn ?? ''];
    button.disabled = false;
    if (dir) button.addEventListener('click', () => turn(dir[0] * TURN_BUTTON, dir[1] * TURN_BUTTON, TURN_SECONDS), opts);
  }
  for (const button of scope.querySelectorAll<HTMLButtonElement>('[data-reset]')) {
    button.disabled = false;
    button.addEventListener('click', reset, opts);
  }

  canvas.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const dir = ({ ArrowLeft: turns.left, ArrowRight: turns.right, ArrowUp: turns.up, ArrowDown: turns.down } as Record<string, [number, number]>)[e.key];
    if (dir) turn(dir[0] * TURN_KEY, dir[1] * TURN_KEY, KEY_SECONDS);
    else if (e.key === 'Home') reset();
    else return;
    e.preventDefault();
  }, opts);

  function release() {
    if (!pointer) return;
    if (reducedMotion || performance.now() - pointer.lastMove > STALE_MS) { orbit.va = 0; orbit.vp = 0; }
    pointer = null;
    held = false;
    moving = true;
    wake();
  }

  canvas.addEventListener('pointerdown', e => {
    if (pointer || (e.pointerType === 'mouse' && e.button !== 0)) return;
    tween = null;
    orbit.va = 0; orbit.vp = 0;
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
    const w = viewport.clientWidth || 1, h = viewport.clientHeight || 1;
    drag(orbit, -((e.clientX - pointer.lastX) / w) * SENSITIVITY_AZ, ((e.clientY - pointer.lastY) / h) * SENSITIVITY_POL, limits);
    pointer.lastX = e.clientX; pointer.lastY = e.clientY;
    pointer.lastMove = performance.now();
    moving = true;
    wake();
  }, opts);

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, e => { if (pointer && e.pointerId === pointer.id) release(); }, opts);
  }

  return {
    update(dt) {
      const d = Math.min(dt, 0.05);
      if (tween) {
        tween.t = Math.min(1, tween.t + d / tween.dur);
        const k = ease(tween.t);
        orbit.azimuth = tween.az0 + (tween.az1 - tween.az0) * k;
        orbit.polar = tween.pol0 + (tween.pol1 - tween.pol0) * k;
        if (tween.t >= 1) { tween = null; moving = false; }
        return;
      }
      moving = step(orbit, d, limits, held);
    },
    active: () => held || moving || tween !== null,
    reset,
    dispose() { events.abort(); },
  };
}
