// The Atrani figure of the hero: pre-rendered frames, turned with the buttons or by dragging, day and night.
// No dependencies; the poster in the markup is the picture until (and unless) this script loads the frames.
import { frameName, layers, stepTarget, atEnd, dragPosition, approach, clampPosition } from '../lib/atrani/turn.mjs';

type Theme = 'day' | 'night';
type Variant = 'wide' | 'narrow';

const root = document.documentElement;
const viewport = document.querySelector<HTMLElement>('[data-city-viewport]');
if (viewport) start(viewport);

function start(viewport: HTMLElement) {
  const figure = viewport.closest<HTMLElement>('.atr-city')!;
  const poster = viewport.querySelector<HTMLImageElement>('[data-city-poster]')!;
  const [under, over] = Array.from(viewport.querySelectorAll<HTMLImageElement>('[data-city-frame]'));
  const status = viewport.querySelector<HTMLElement>('[data-city-status]');
  const base = viewport.dataset.cityBase!, frames = Number(viewport.dataset.cityFrames), home = Number(viewport.dataset.cityHome);
  const turnButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-city-turn]'));
  const resetButton = document.querySelector<HTMLButtonElement>('[data-city-reset]');
  const timeButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-city-time]'));
  const narrow = window.matchMedia('(max-width: 600px)');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const saveData = !!connection?.saveData;
  const slow = /(^|-)2g$|^3g$/.test(connection?.effectiveType ?? '');

  let theme: Theme = root.dataset.scene === 'night' ? 'night' : 'day';
  let position = home, target = home, raf = 0, last = 0, holding = 0, intro = false;
  const variant = (): Variant => (narrow.matches ? 'narrow' : 'wide');
  // The browser already chose AVIF or WebP for the poster; the frames follow it.
  const ext = () => (/\.avif(\?|$)/.test(poster.currentSrc) ? 'avif' : 'webp');
  const url = (t: Theme, index: number | null) => `${base}${frameName(t, variant(), index)}.${ext()}`;

  const cache = new Map<string, Promise<void>>();
  const ready = new Set<string>();
  function load(src: string) {
    let p = cache.get(src);
    if (!p) {
      const img = new Image();
      img.decoding = 'async';
      p = new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error(src)); })
        .then(() => img.decode().catch(() => undefined)).then(() => { ready.add(src); });
      img.src = src;
      cache.set(src, p);
    }
    return p;
  }
  /** All frames of a theme, the neighbours of the current one first. */
  function loadSet(t: Theme) {
    const order = Array.from({ length: frames }, (_, i) => i).sort((a, b) => Math.abs(a - position) - Math.abs(b - position));
    return Promise.all(order.map(i => load(url(t, i))));
  }
  const setKey = () => `${theme}-${variant()}`;
  const loaded = new Set<string>();
  let loading: Promise<unknown> | null = null;
  function ensureFrames() {
    const key = setKey();
    if (loaded.has(key)) return Promise.resolve();
    loading = loadSet(theme).then(() => { loaded.add(key); viewport.dataset.frames = 'ready'; draw(); maybeIntro(); }, () => { viewport.dataset.frames = 'failed'; });
    return loading;
  }

  function show(img: HTMLImageElement, src: string, opacity: number) {
    if (img.dataset.src !== src) { img.dataset.src = src; img.src = src; }
    img.style.opacity = String(opacity);
  }
  /** At rest on the home frame the sharper poster shows; anywhere else two neighbouring frames blend. */
  function draw() {
    const atHome = Math.abs(position - home) < 1e-3;
    const haveSet = loaded.has(setKey());
    if (atHome || !haveSet) {
      poster.style.opacity = '1'; under.style.opacity = '0'; over.style.opacity = '0';
    } else {
      const l = layers(still.matches ? Math.round(position) : position, frames);
      show(under, url(theme, l.base), 1);
      show(over, url(theme, l.top), l.mix);
      poster.style.opacity = '0';
    }
    const end = atEnd(target, frames);
    for (const b of turnButtons) b.disabled = !haveSet || (b.dataset.cityTurn === 'left' ? end < 0 : end > 0);
    if (resetButton) resetButton.disabled = !haveSet || Math.abs(target - home) < 1e-3;
  }

  function tick(time: number) {
    raf = 0;
    const dt = last ? Math.min((time - last) / 1000, 0.05) : 1 / 60;
    last = time;
    if (holding) target = clampPosition(target + holding * dt * 9, frames);
    position = still.matches ? target : approach(position, target, dt, intro ? 5 : 14);
    draw();
    if (position !== target || holding) raf = requestAnimationFrame(tick); else { last = 0; intro = false; }
  }
  function go(to: number) {
    target = clampPosition(to, frames);
    if (!raf) raf = requestAnimationFrame(tick);
  }

  // ---- Buttons: a press turns three frames, holding turns on to the end.
  for (const button of turnButtons) {
    const dir = button.dataset.cityTurn === 'left' ? -1 : 1;
    let timer = 0;
    const release = () => { clearTimeout(timer); if (holding) { holding = 0; go(Math.round(target)); } };
    button.addEventListener('pointerdown', () => { timer = window.setTimeout(() => { holding = dir; go(target); }, 350); });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) button.addEventListener(type, release);
    button.addEventListener('click', () => { ensureFrames().then(() => { if (!holding) go(stepTarget(target, dir, frames)); }); });
  }
  resetButton?.addEventListener('click', () => go(home));

  // ---- Dragging: horizontal only, the page keeps vertical scrolling and the wheel.
  let drag: { id: number; x: number; y: number; from: number; active: boolean } | null = null;
  viewport.addEventListener('pointerdown', e => {
    if (e.button !== 0 || saveData) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: target, active: false };
    ensureFrames();
  });
  viewport.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.active) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy)) return;
      drag.active = true;
      viewport.setPointerCapture(e.pointerId);
      viewport.dataset.dragging = '';
    }
    if (!loaded.has(setKey())) return;
    position = target = dragPosition(drag.from, dx, viewport.clientWidth, frames);
    draw();
  });
  const drop = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const was = drag.active;
    drag = null;
    delete viewport.dataset.dragging;
    if (was) go(Math.round(position));
  };
  viewport.addEventListener('pointerup', drop);
  viewport.addEventListener('pointercancel', drop);
  viewport.addEventListener('dragstart', e => e.preventDefault());

  // ---- Day / night: the same angle of the other theme fades in over the current picture.
  let switching = 0;
  async function setTheme(next: Theme) {
    for (const b of timeButtons) b.setAttribute('aria-pressed', String(b.dataset.cityTime === next));
    root.dataset.scene = next;
    if (next === theme) return;
    const token = ++switching;
    const framesWanted = loaded.has(setKey()) || viewport.dataset.frames === 'ready';
    const index = Math.round(position), atHome = Math.abs(position - home) < 1e-3;
    const src = atHome ? url2(next, null) : url2(next, index);
    await load(src).catch(() => undefined);
    if (token !== switching) return;
    const veil = viewport.querySelector<HTMLImageElement>('[data-city-veil]')!;
    veil.src = src;
    veil.style.transition = still.matches ? 'none' : '';
    veil.style.opacity = '1';
    viewport.dataset.theme = next;
    await new Promise(r => setTimeout(r, still.matches ? 0 : 620));
    if (token !== switching) return;
    theme = next;
    // The poster now belongs to the new theme; the veil goes away without a transition.
    setPoster(next);
    position = target = atHome ? home : index;
    if (framesWanted) await ensureFrames();
    draw();
    veil.style.transition = 'none'; veil.style.opacity = '0';
    if (status) status.textContent = next === 'night' ? 'Ночной Атрани: рождественская иллюминация.' : 'Утренний Атрани.';
  }
  function url2(t: Theme, index: number | null) { return `${base}${frameName(t, variant(), index)}.${ext()}`; }
  function setPoster(t: Theme) {
    for (const source of Array.from(poster.parentElement!.querySelectorAll('source'))) source.srcset = source.srcset.replace(/(day|night)-/g, `${t}-`);
    poster.src = poster.src.replace(/(day|night)-/, `${t}-`);
  }
  for (const b of timeButtons) { b.disabled = false; b.addEventListener('click', () => setTheme(b.dataset.cityTime === 'night' ? 'night' : 'day')); }

  // ---- Lazy frames: on the first sign of interest, or two seconds after load on a good connection.
  function maybeIntro() {
    if (intro || still.matches || figure.dataset.introduced !== undefined || Math.abs(position - home) > 1e-3) return;
    const box = viewport.getBoundingClientRect();
    if (box.bottom < 0 || box.top > window.innerHeight) return;
    figure.dataset.introduced = '';
    intro = true;
    go(home + 2);
    window.setTimeout(() => { if (!drag && !holding && Math.abs(target - (home + 2)) < 1e-3) { intro = true; go(home); } }, 900);
  }
  if (saveData) {
    figure.dataset.save = '';
  } else {
    const wake = () => { ensureFrames(); };
    for (const type of ['pointerenter', 'touchstart', 'focusin']) figure.addEventListener(type, wake, { once: true, passive: true });
    const idle = () => window.setTimeout(() => { if (!slow) ensureFrames(); }, 2000);
    if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });
  }
  narrow.addEventListener('change', () => { position = target = home; viewport.dataset.frames = ''; draw(); if (!saveData) ensureFrames(); });
  figure.dataset.ready = '';
  draw();
}
