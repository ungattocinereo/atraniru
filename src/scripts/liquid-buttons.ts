/*! @license Liquid Button, VengeanceUI. Copyright (c) 2025-2026 Ashutoshx7. MIT: /licenses/vengeanceui.txt */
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
  radius: number;
  radiusVelocity: number;
  visual?: ReturnType<typeof createWave>;
  observer?: { observer: MutationObserver; resize: ResizeObserver };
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
      sample: { x: 0, y: 0 },
      shape: { x: 0, y: 0, tilt: 0, stretch: 1 }, next: { x: 0, y: 0, tilt: 0, stretch: 1 },
      movedAt: 0, lastFrame: 0, frame: 0, hovering: false, keyboardFocus: false, pressedAt: 0, releaseTimer: 0, rippleTimer: 0, radius: 0, radiusVelocity: 0,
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

const svgNS = 'http://www.w3.org/2000/svg';
let visualNumber = 0;

function svgPart<K extends keyof SVGElementTagNameMap>(name: K, attributes: Record<string, string> = {}) {
  const element = document.createElementNS(svgNS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function createWave(control: HTMLElement) {
  const key = 'atrani-liquid-' + ++visualNumber;
  const definitions = svgPart('svg', { 'data-liquid-definitions': '', 'aria-hidden': 'true', focusable: 'false', width: '0', height: '0' });
  const defs = svgPart('defs');
  const filter = svgPart('filter', { id: key + '-noise', x: '-45%', y: '-45%', width: '190%', height: '190%', 'color-interpolation-filters': 'sRGB' });
  const noise = svgPart('feTurbulence', { type: 'fractalNoise', baseFrequency: '.035 .08', numOctaves: '2', seed: '8', result: 'inkNoise' });
  const displacement = svgPart('feDisplacementMap', { in: 'SourceGraphic', in2: 'inkNoise', scale: '0', xChannelSelector: 'R', yChannelSelector: 'G' });
  filter.append(noise, displacement);
  const mask = svgPart('mask', { id: key + '-mask', maskUnits: 'userSpaceOnUse', maskContentUnits: 'userSpaceOnUse', x: '0', y: '0' });
  const edge = svgPart('ellipse', { fill: 'white', rx: '0', ry: '0', filter: 'url(#' + filter.id + ')' });
  mask.append(edge);
  defs.append(filter, mask);
  definitions.append(defs);

  const wave = document.createElement('span');
  wave.setAttribute('data-liquid-wave', '');
  wave.setAttribute('aria-hidden', 'true');
  wave.inert = true;
  wave.style.setProperty('mask-image', 'url(#' + mask.id + ')');
  wave.style.setProperty('-webkit-mask-image', 'url(#' + mask.id + ')');
  const words = document.createElement('span');
  words.setAttribute('data-liquid-mirror', '');
  wave.append(words);

  const ring = document.createElement('span');
  ring.setAttribute('data-liquid-ring', '');
  ring.setAttribute('aria-hidden', 'true');
  ring.inert = true;
  ring.style.filter = 'url(#' + filter.id + ')';
  control.append(definitions, wave, ring);
  return { definitions, wave, words, ring, mask, edge, displacement };
}

function copyLabel(liquid: Liquid) {
  const { control, visual } = liquid;
  if (!visual || !control.offsetWidth || !control.offsetHeight) return;
  const track = control.getBoundingClientRect();
  const xScale = track.width / control.offsetWidth || 1;
  const yScale = track.height / control.offsetHeight || 1;
  const contents = document.createDocumentFragment();

  function position(part: HTMLElement | SVGElement, rect: DOMRect) {
    part.style.left = ((rect.left - track.left) / xScale - control.clientLeft) + 'px';
    part.style.top = ((rect.top - track.top) / yScale - control.clientTop) + 'px';
    part.style.width = rect.width / xScale + 'px';
    part.style.height = rect.height / yScale + 'px';
  }

  function addText(node: Text, parent: HTMLElement) {
    const text = node.data;
    const start = text.search(/\S/);
    if (start < 0) return;
    const end = text.trimEnd().length;
    const range = document.createRange();
    const style = getComputedStyle(parent);
    for (let index = start; index < end;) {
      range.setStart(node, index);
      range.setEnd(node, end);
      let stop = end;
      if (range.getClientRects().length > 1) {
        // Keep wrapped glyphs on exactly the same lines as the native label.
        let lo = index + 1;
        let hi = end;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          range.setEnd(node, mid);
          if (range.getClientRects().length <= 1) lo = mid;
          else hi = mid - 1;
        }
        stop = lo;
        range.setEnd(node, stop);
      }
      const rect = range.getBoundingClientRect();
      if (rect.width && rect.height) {
        const label = document.createElement('span');
        label.setAttribute('data-liquid-glyphs', text.slice(index, stop));
        position(label, rect);
        Object.assign(label.style, {
          fontFamily: style.fontFamily, fontSize: style.fontSize, fontWeight: style.fontWeight,
          fontStyle: style.fontStyle, fontStretch: style.fontStretch, fontFeatureSettings: style.fontFeatureSettings,
          letterSpacing: style.letterSpacing, textTransform: style.textTransform,
          lineHeight: rect.height / yScale + 'px',
        });
        contents.append(label);
      }
      index = stop;
    }
  }

  function addIcon(icon: SVGSVGElement) {
    const rect = icon.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const mirror = svgPart('svg', { 'data-liquid-icon': '', 'aria-hidden': 'true', focusable: 'false' });
    for (const name of ['viewBox', 'preserveAspectRatio']) {
      const value = icon.getAttribute(name);
      if (value) mirror.setAttribute(name, value);
    }
    mirror.append(...Array.from(icon.children, child => child.cloneNode(true)));
    const sources = [icon, ...icon.querySelectorAll<SVGElement>('*')];
    const copies = [mirror, ...mirror.querySelectorAll<SVGElement>('*')];
    const ids = new Map<string, string>();
    let id = 0;
    copies.forEach((copy, index) => {
      if (copy.id) {
        const mapped = visual!.mask.id + '-icon-' + contents.childNodes.length + '-' + ++id;
        ids.set(copy.id, mapped);
        copy.id = mapped;
      }
      const style = getComputedStyle(sources[index]);
      // Preserve hollow paths, cut-outs and stroke weights while changing ink.
      if (!style.fill.startsWith('url(')) copy.style.fill = style.fill === 'none' ? 'none' : 'currentColor';
      if (!style.stroke.startsWith('url(')) copy.style.stroke = style.stroke === 'none' ? 'none' : 'currentColor';
      copy.style.strokeWidth = style.strokeWidth;
      copy.style.strokeLinecap = style.strokeLinecap;
      copy.style.strokeLinejoin = style.strokeLinejoin;
    });
    for (const copy of copies) {
      for (const attribute of copy.attributes) {
        const value = attribute.value
          .replace(/url\(#([^)]*)\)/g, (url, id: string) => ids.has(id) ? 'url(#' + ids.get(id) + ')' : url);
        const linked = attribute.localName === 'href' && ids.get(value.slice(1));
        if (linked) copy.setAttributeNS(attribute.namespaceURI, attribute.name, '#' + linked);
        else if (value !== attribute.value) copy.setAttributeNS(attribute.namespaceURI, attribute.name, value);
      }
    }
    position(mirror, rect);
    const transform = getComputedStyle(icon).transform;
    if (transform !== 'none') mirror.style.transform = transform;
    contents.append(mirror);
  }

  function visit(parent: HTMLElement) {
    for (const node of parent.childNodes) {
      if (node instanceof Text) addText(node, parent);
      else if (node === visual!.wave || node === visual!.definitions || node === visual!.ring) continue;
      else if (node instanceof SVGSVGElement && getComputedStyle(node).visibility === 'visible') addIcon(node);
      else if (node instanceof HTMLElement && !node.matches('script, style, template, [hidden]')) {
        const style = getComputedStyle(node);
        if (style.display !== 'none' && style.visibility === 'visible') visit(node);
      }
    }
  }

  visit(control);
  visual.words.replaceChildren(contents);
}

function watchVisual(liquid: Liquid) {
  if (liquid.observer) return;
  const { control } = liquid;
  const observer = new MutationObserver(records => {
    const visual = liquid.visual;
    if (!visual || records.every(record => visual.wave.contains(record.target) || visual.definitions.contains(record.target) || visual.ring.contains(record.target) ||
        (record.target === control && record.attributeName === 'style'))) return;
    if (!enabled(control)) {
      cancel(liquid);
      return;
    }
    if (!visual.wave.isConnected || !visual.definitions.isConnected || !visual.ring.isConnected) {
      control.append(visual.definitions, visual.wave, visual.ring);
    }
    copyLabel(liquid);
  });
  observer.observe(control, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['class', 'hidden', 'disabled', 'style', 'aria-disabled', 'aria-pressed', 'aria-expanded', 'aria-selected'],
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const slider = control.closest('[data-apartment-hero]');
  if (slider) observer.observe(slider, { attributes: true, attributeFilter: ['data-paused'] });
  const resize = new ResizeObserver(() => {
    liquid.width = control.clientWidth;
    liquid.height = control.clientHeight;
    copyLabel(liquid);
    decorate(liquid);
  });
  resize.observe(control);
  liquid.observer = { observer, resize };
}

function drawWave(liquid: Liquid) {
  const { visual, width, height, radius, shape } = liquid;
  if (!visual) return;
  visual.mask.setAttribute('width', String(width));
  visual.mask.setAttribute('height', String(height));
  const ratio = Math.sqrt(shape.stretch);
  visual.edge.setAttribute('cx', shape.x.toFixed(2));
  visual.edge.setAttribute('cy', shape.y.toFixed(2));
  visual.edge.setAttribute('rx', (radius * ratio).toFixed(2));
  visual.edge.setAttribute('ry', (radius / ratio).toFixed(2));
  visual.edge.setAttribute('transform', 'rotate(' + shape.tilt.toFixed(2) + ' ' + shape.x.toFixed(2) + ' ' + shape.y.toFixed(2) + ')');
  const distortion = motion.matches ? 0 : Math.min(4.5 + (shape.stretch - 1) * 70, radius * .28);
  visual.displacement.setAttribute('scale', distortion.toFixed(2));
}

function cornerRadius(liquid: Liquid) {
  const { width, height, shape: { x, y, stretch } } = liquid;
  return Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) * Math.sqrt(stretch) * 1.14 + cornerMargin;
}

function paint(liquid: Liquid) {
  const { control, shape: { x, y, tilt, stretch } } = liquid;
  control.style.setProperty('--liquid-x', x.toFixed(2) + 'px');
  control.style.setProperty('--liquid-y', y.toFixed(2) + 'px');
  control.style.setProperty('--liquid-radius', cornerRadius(liquid).toFixed(2) + 'px');
  control.style.setProperty('--liquid-tilt', tilt.toFixed(2) + 'deg');
  control.style.setProperty('--liquid-stretch', stretch.toFixed(3));
  drawWave(liquid);
}

function stop(liquid: Liquid) {
  if (liquid.frame) cancelAnimationFrame(liquid.frame);
  liquid.frame = liquid.lastFrame = 0;
}

function finishWave(liquid: Liquid) {
  stop(liquid);
  liquid.observer?.observer.disconnect();
  liquid.observer?.resize.disconnect();
  liquid.observer = undefined;
  liquid.visual?.wave.remove();
  liquid.visual?.definitions.remove();
  liquid.visual?.ring.remove();
  liquid.visual = undefined;
  engaged.delete(liquid);
}

function decorate(liquid: Liquid) {
  const { control } = liquid;
  const available = enabled(control);
  const active = available && (liquid.hovering || liquid.keyboardFocus || control.hasAttribute('data-liquid-pressed'));
  control.toggleAttribute('data-liquid-active', active);
  if (!available) {
    liquid.radius = liquid.radiusVelocity = 0;
    clearRipple(liquid);
    finishWave(liquid);
    return;
  }
  if (!liquid.visual) return;
  engaged.add(liquid);
  if (motion.matches) {
    stop(liquid);
    liquid.radius = active ? cornerRadius(liquid) : 0;
    liquid.radiusVelocity = 0;
    paint(liquid);
    if (!active) finishWave(liquid);
  } else animate(liquid);
}

function start(liquid: Liquid, point: Point) {
  if (!liquid.visual) liquid.visual = createWave(liquid.control);
  liquid.sample = point;
  liquid.shape = { ...point, tilt: 0, stretch: 1 };
  liquid.next = { ...liquid.shape };
  liquid.movedAt = performance.now();
  copyLabel(liquid);
  watchVisual(liquid);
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
    const angle = ((next.tilt - shape.tilt + 90) % 180 + 180) % 180 - 90;
    shape.tilt += angle * pull;
    shape.stretch += (next.stretch - shape.stretch) * pull;
    const shapeSettled = Math.abs(next.x - shape.x) < .06 && Math.abs(next.y - shape.y) < .06 &&
      Math.abs(angle) < .08 && Math.abs(next.stretch - shape.stretch) < .002;
    if (shapeSettled) liquid.shape = { ...next };

    const active = liquid.control.hasAttribute('data-liquid-active');
    const target = active ? cornerRadius(liquid) : 0;
    const step = dt / 2000;
    for (let i = 0; i < 2; i++) {
      liquid.radiusVelocity += ((target - liquid.radius) * 150 - liquid.radiusVelocity * 24) * step;
      liquid.radius += liquid.radiusVelocity * step;
    }
    if (liquid.radius < 0) liquid.radius = liquid.radiusVelocity = 0;
    const radiusSettled = Math.abs(target - liquid.radius) < .18 && Math.abs(liquid.radiusVelocity) < 2;
    if (radiusSettled) {
      liquid.radius = target;
      liquid.radiusVelocity = 0;
    }

    paint(liquid);
    if (!shapeSettled || next.tilt || next.stretch !== 1 || !radiusSettled) animate(liquid);
    else if (!active && !liquid.control.hasAttribute('data-liquid-ripple')) finishWave(liquid);
    else liquid.lastFrame = 0;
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
  liquid.control.setAttribute('data-liquid-pressed', '');
  if (!liquid.visual) start(liquid, point);
  else if (liquid.hovering) {
    liquid.next.x = point.x;
    liquid.next.y = point.y;
  }
  liquid.pressedAt = performance.now();
  liquid.control.style.setProperty('--liquid-press-x', point.x.toFixed(2) + 'px');
  liquid.control.style.setProperty('--liquid-press-y', point.y.toFixed(2) + 'px');
  if (!motion.matches) liquid.radiusVelocity += 150;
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
  liquid.control.removeAttribute('data-liquid-active');
  liquid.radius = liquid.radiusVelocity = 0;
  finishWave(liquid);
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
  const speed = clamp(distance / Math.max(8, now - liquid.movedAt) / 1.65, 0, 1);
  liquid.movedAt = now;
  liquid.sample = point;
  liquid.next.x = point.x;
  liquid.next.y = point.y;
  if (distance > .5) liquid.next.tilt = Math.atan2(dy, dx) * 180 / Math.PI;
  liquid.next.stretch = 1 + speed * .55;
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

// Native link drags can consume pointerup and pointercancel in WebKit.
function finishDrag(event: DragEvent) {
  const control = findControl(event.target);
  const liquid = control && liquids.get(control);
  if (!liquid) return;

  liquid.hovering = false;
  let hadPress = false;
  for (const [pointer, owner] of pointerPresses) {
    if (owner !== liquid) continue;
    pointerPresses.delete(pointer);
    hadPress = true;
  }
  if (hadPress) release(liquid);
  else decorate(liquid);
}

document.addEventListener('dragstart', finishDrag, true);
document.addEventListener('dragend', finishDrag, true);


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
    clearRipple(liquid);
    if (liquid.releaseTimer) release(liquid);
    else decorate(liquid);
  });
});
