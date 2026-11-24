// Ghost stores button cards as editor-authored HTML inside the article.
for (const link of document.querySelectorAll<HTMLElement>('.article-content .kg-button-card a.kg-btn:not([data-liquid])')) {
  link.dataset.liquid = link.classList.contains('kg-btn-accent') ? 'accent' : '';
}

const selector = '[data-liquid]';
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const minimumPress = 150;
const rippleDuration = 550;
const cornerMargin = 12;

interface Point {
  x: number;
  y: number;
}

interface Shape extends Point {
  tilt: number;
  stretch: number;
}

interface Liquid {
  control: HTMLElement;
  width: number;
  height: number;
  entry: Point;
  sample: Point;
  shape: Shape;
  next: Shape;
  movedAt: number;
  lastFrame: number;
  frame: number;
  hovering: boolean;
  keyboardFocus: boolean;
  pressedAt: number;
  releaseTimer: number;
  rippleTimer: number;
}

const liquids = new WeakMap<HTMLElement, Liquid>();
const engaged = new Set<Liquid>();
const pointerPresses = new Map<number, Liquid>();
const keyPresses = new Map<string, Liquid>();
let keyboard = true;

function findControl(target: EventTarget | null) {
  return target instanceof Element ? target.closest<HTMLElement>(selector) : null;
}

function enabled(control: HTMLElement) {
  return control.isConnected &&
    !control.matches(':disabled, [disabled], [aria-disabled="true"]') && !control.closest('[inert]');
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

function getLiquid(control: HTMLElement) {
  let liquid = liquids.get(control);
  if (!liquid) {
    liquid = {
      control, width: 0, height: 0,
      entry: { x: 0, y: 0 }, sample: { x: 0, y: 0 },
      shape: { x: 0, y: 0, tilt: 0, stretch: 1 }, next: { x: 0, y: 0, tilt: 0, stretch: 1 },
      movedAt: 0, lastFrame: 0, frame: 0, hovering: false, keyboardFocus: false, pressedAt: 0, releaseTimer: 0, rippleTimer: 0,
    };
    liquids.set(control, liquid);
  }
  return liquid;
}

function localPoint(liquid: Liquid, event?: PointerEvent): Point {
  const { control } = liquid;
  const rect = control.getBoundingClientRect();
  liquid.width = control.clientWidth;
  liquid.height = control.clientHeight;
  if (!event || !rect.width || !rect.height) return { x: liquid.width / 2, y: liquid.height / 2 };
  return {
    x: clamp((event.clientX - rect.left) * liquid.width / rect.width, 0, liquid.width),
    y: clamp((event.clientY - rect.top) * liquid.height / rect.height, 0, liquid.height),
  };
}

function paint({ control, width, height, shape: { x, y, tilt, stretch } }: Liquid) {
  const radius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + cornerMargin;
  control.style.setProperty('--liquid-x', x.toFixed(2) + 'px');
  control.style.setProperty('--liquid-y', y.toFixed(2) + 'px');
  control.style.setProperty('--liquid-radius', radius.toFixed(2) + 'px');
  control.style.setProperty('--liquid-tilt', tilt.toFixed(2) + 'deg');
  control.style.setProperty('--liquid-stretch', stretch.toFixed(3));
}

function stop(liquid: Liquid) {
  if (liquid.frame) cancelAnimationFrame(liquid.frame);
  liquid.frame = liquid.lastFrame = 0;
}

function decorate(liquid: Liquid) {
  const { control } = liquid;
  const active = enabled(control) && (liquid.hovering || liquid.keyboardFocus || control.hasAttribute('data-liquid-pressed'));
  control.toggleAttribute('data-liquid-active', active);
  if (active || control.hasAttribute('data-liquid-ripple')) engaged.add(liquid);
  else engaged.delete(liquid);
  if (!active) stop(liquid);
}

function start(liquid: Liquid, point: Point) {
  stop(liquid);
  liquid.entry = liquid.sample = point;
  liquid.shape = { ...point, tilt: 0, stretch: 1 };
  liquid.next = { ...liquid.shape };
  liquid.movedAt = performance.now();
  paint(liquid);
  decorate(liquid);
}

function animate(liquid: Liquid) {
  if (liquid.frame || motion.matches) return;
  liquid.frame = requestAnimationFrame(time => {
    liquid.frame = 0;
    if (!enabled(liquid.control)) {
      cancel(liquid);
      return;
    }
    const dt = liquid.lastFrame ? Math.min(32, time - liquid.lastFrame) : 16;
    liquid.lastFrame = time;
    const pull = 1 - Math.exp(-dt / 42);
    if (time - liquid.movedAt > 50) {
      liquid.next.tilt = 0;
      liquid.next.stretch = 1;
    }

    const { shape, next } = liquid;
    shape.x += (next.x - shape.x) * pull;
    shape.y += (next.y - shape.y) * pull;
    shape.tilt += (next.tilt - shape.tilt) * pull;
    shape.stretch += (next.stretch - shape.stretch) * pull;
    const settled = Math.abs(next.x - shape.x) < .06 && Math.abs(next.y - shape.y) < .06 &&
      Math.abs(next.tilt - shape.tilt) < .08 && Math.abs(next.stretch - shape.stretch) < .002;
    if (settled) {
      liquid.shape = { ...next };
      liquid.lastFrame = 0;
    }
    paint(liquid);
    if (!settled || next.tilt || next.stretch !== 1) animate(liquid);
  });
}

function clearRipple(liquid: Liquid) {
  clearTimeout(liquid.rippleTimer);
  liquid.rippleTimer = 0;
  liquid.control.removeAttribute('data-liquid-ripple');
}

function ripple(liquid: Liquid) {
  if (motion.matches) return;
  if (liquid.control.hasAttribute('data-liquid-ripple')) {
    clearRipple(liquid);
    // Flush the previous animation before setting the attribute for this press.
    void liquid.control.offsetWidth;
  }
  liquid.control.setAttribute('data-liquid-ripple', '');
  liquid.rippleTimer = window.setTimeout(() => {
    clearRipple(liquid);
    decorate(liquid);
  }, rippleDuration);
}

function press(liquid: Liquid, point: Point) {
  clearTimeout(liquid.releaseTimer);
  liquid.releaseTimer = 0;
  if (!liquid.control.hasAttribute('data-liquid-active')) start(liquid, point);
  liquid.pressedAt = performance.now();
  liquid.control.style.setProperty('--liquid-press-x', point.x.toFixed(2) + 'px');
  liquid.control.style.setProperty('--liquid-press-y', point.y.toFixed(2) + 'px');
  liquid.control.setAttribute('data-liquid-pressed', '');
  ripple(liquid);
  decorate(liquid);
}

function release(liquid: Liquid) {
  const finish = () => {
    liquid.releaseTimer = 0;
    liquid.control.removeAttribute('data-liquid-pressed');
    decorate(liquid);
  };
  clearTimeout(liquid.releaseTimer);
  const wait = minimumPress - (performance.now() - liquid.pressedAt);
  if (!motion.matches && wait > 0) liquid.releaseTimer = window.setTimeout(finish, wait);
  else finish();
}

function cancel(liquid: Liquid) {
  liquid.hovering = liquid.keyboardFocus = false;
  clearTimeout(liquid.releaseTimer);
  liquid.releaseTimer = 0;
  liquid.control.removeAttribute('data-liquid-pressed');
  clearRipple(liquid);
  decorate(liquid);
}

document.addEventListener('pointerover', event => {
  const control = findControl(event.target);
  if (event.pointerType === 'touch' || event.buttons || !control ||
      control === findControl(event.relatedTarget) || !enabled(control)) return;
  const liquid = getLiquid(control);
  liquid.hovering = true;
  start(liquid, localPoint(liquid, event));
}, true);

document.addEventListener('pointerout', event => {
  const control = findControl(event.target);
  if (!control || control === findControl(event.relatedTarget)) return;
  const liquid = liquids.get(control);
  if (!liquid?.hovering) return;
  liquid.hovering = false;
  decorate(liquid);
}, true);

document.addEventListener('pointermove', event => {
  if (motion.matches || event.pointerType === 'touch') return;
  const control = findControl(event.target);
  const liquid = control && liquids.get(control);
  if (!liquid?.hovering || !enabled(liquid.control)) return;

  const point = localPoint(liquid, event);
  const dx = point.x - liquid.sample.x;
  const dy = point.y - liquid.sample.y;
  const distance = Math.hypot(dx, dy);
  const now = performance.now();
  const speed = clamp(distance / Math.max(8, now - liquid.movedAt), 0, 1.75);
  liquid.movedAt = now;
  liquid.sample = point;
  liquid.next.x = liquid.entry.x + clamp((point.x - liquid.entry.x) * .28, -14, 14);
  liquid.next.y = liquid.entry.y + clamp((point.y - liquid.entry.y) * .28, -9, 9);
  liquid.next.tilt = distance > .1 ? clamp(Math.atan2(dy, Math.abs(dx)) * 180 / Math.PI, -33, 33) * speed / 1.75 : 0;
  liquid.next.stretch = 1 + speed * .19;
  animate(liquid);
}, { capture: true, passive: true });

document.addEventListener('pointerdown', event => {
  keyboard = false;
  const control = findControl(event.target);
  if (event.button !== 0 || !event.isPrimary || !control || !enabled(control)) return;
  const liquid = getLiquid(control);
  liquid.keyboardFocus = false;
  pointerPresses.set(event.pointerId, liquid);
  press(liquid, localPoint(liquid, event));
}, true);

function finishPointer(event: PointerEvent) {
  const liquid = pointerPresses.get(event.pointerId);
  if (!liquid) return;
  pointerPresses.delete(event.pointerId);
  release(liquid);
}

document.addEventListener('pointerup', finishPointer, true);
document.addEventListener('pointercancel', finishPointer, true);

document.addEventListener('focusin', event => {
  const control = findControl(event.target);
  if (!keyboard || !control?.matches(':focus-visible') || !enabled(control)) return;
  const liquid = getLiquid(control);
  liquid.keyboardFocus = true;
  start(liquid, localPoint(liquid));
}, true);

document.addEventListener('focusout', event => {
  const control = findControl(event.target);
  if (!control || control === findControl(event.relatedTarget)) return;
  const liquid = liquids.get(control);
  if (!liquid) return;
  liquid.keyboardFocus = false;
  for (const [key, owner] of keyPresses) {
    if (owner !== liquid) continue;
    keyPresses.delete(key);
    release(liquid);
  }
  decorate(liquid);
}, true);

document.addEventListener('keydown', event => {
  keyboard = true;
  if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
  const control = findControl(event.target);
  if (!control || !enabled(control) || (event.key === ' ' && control.matches('a[href]:not([role="button"])'))) return;
  const liquid = getLiquid(control);
  keyPresses.set(event.key, liquid);
  press(liquid, localPoint(liquid));
}, true);

document.addEventListener('keyup', event => {
  const liquid = keyPresses.get(event.key);
  if (!liquid) return;
  keyPresses.delete(event.key);
  release(liquid);
}, true);

// Assistive technology can activate a native control without pointer or key events.
document.addEventListener('click', event => {
  if (event.detail !== 0) return;
  const control = findControl(event.target);
  if (!control || !enabled(control) || control.hasAttribute('data-liquid-pressed')) return;
  const liquid = getLiquid(control);
  press(liquid, localPoint(liquid));
  release(liquid);
}, true);

document.addEventListener('animationend', event => {
  if (event.animationName !== 'atrani-liquid-ripple') return;
  const control = findControl(event.target);
  const liquid = control && liquids.get(control);
  if (!liquid) return;
  clearRipple(liquid);
  decorate(liquid);
});

window.addEventListener('blur', () => {
  pointerPresses.clear();
  keyPresses.clear();
  engaged.forEach(cancel);
});

motion.addEventListener('change', () => {
  if (!motion.matches) return;
  engaged.forEach(liquid => {
    stop(liquid);
    liquid.shape.tilt = 0;
    liquid.shape.stretch = 1;
    paint(liquid);
    clearRipple(liquid);
    if (liquid.releaseTimer) release(liquid);
    else decorate(liquid);
  });
});
