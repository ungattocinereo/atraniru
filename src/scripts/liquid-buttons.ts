/*! @license Liquid Button, VengeanceUI. Copyright (c) 2025-2026 Ashutoshx7. MIT: /licenses/vengeanceui.txt */
// Ghost stores button cards as editor-authored HTML inside the article.
for (const link of document.querySelectorAll<HTMLElement>('.article-content .kg-button-card a.kg-btn:not([data-liquid])')) {
  link.dataset.liquid = link.classList.contains('kg-btn-accent') ? 'accent' : '';
}

const selector = '[data-liquid]';
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const minimumPress = 150;
const rippleDuration = 550;
const cornerMargin = 4;
const retractTimeout = 270;

interface Point {
  x: number;
  y: number;
}

interface Liquid {
  control: HTMLElement;
  width: number;
  height: number;
  origin: Point;
  hovering: boolean;
  keyboardFocus: boolean;
  pressedAt: number;
  releaseTimer: number;
  rippleTimer: number;
  retractTimer: number;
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
      control, width: 0, height: 0, origin: { x: 0, y: 0 },
      hovering: false, keyboardFocus: false,
      pressedAt: 0, releaseTimer: 0, rippleTimer: 0, retractTimer: 0,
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
  const wave = document.createElement('span');
  wave.setAttribute('data-liquid-wave', '');
  wave.setAttribute('aria-hidden', 'true');
  wave.inert = true;
  const words = document.createElement('span');
  words.setAttribute('data-liquid-mirror', '');
  wave.append(words);

  const ring = document.createElement('span');
  ring.setAttribute('data-liquid-ring', '');
  ring.setAttribute('aria-hidden', 'true');
  ring.inert = true;
  control.append(wave, ring);
  return { id: 'atrani-liquid-' + ++visualNumber, wave, words, ring };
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
        const mapped = visual!.id + '-icon-' + contents.childNodes.length + '-' + ++id;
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
      else if (node === visual!.wave || node === visual!.ring) continue;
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
    if (!visual || records.every(record => visual.wave.contains(record.target) || visual.ring.contains(record.target) ||
        (record.target === control && record.attributeName === 'style'))) return;
    if (!enabled(control)) {
      cancel(liquid);
      return;
    }
    if (!visual.wave.isConnected || !visual.ring.isConnected) {
      control.append(visual.wave, visual.ring);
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
    const width = control.clientWidth;
    const height = control.clientHeight;
    if (width === liquid.width && height === liquid.height) return;
    liquid.origin.x *= width / (liquid.width || 1);
    liquid.origin.y *= height / (liquid.height || 1);
    liquid.width = width;
    liquid.height = height;
    setWaveGeometry(liquid);
    copyLabel(liquid);
  });
  resize.observe(control);
  liquid.observer = { observer, resize };
}

function setWaveGeometry({ control, width, height, origin: { x, y } }: Liquid) {
  const farCorner = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  control.style.setProperty('--liquid-x', x.toFixed(2) + 'px');
  control.style.setProperty('--liquid-y', y.toFixed(2) + 'px');
  control.style.setProperty('--liquid-radius', (farCorner + cornerMargin).toFixed(2) + 'px');
}

function finishWave(liquid: Liquid) {
  clearTimeout(liquid.retractTimer);
  liquid.retractTimer = 0;
  liquid.observer?.observer.disconnect();
  liquid.observer?.resize.disconnect();
  liquid.observer = undefined;
  liquid.visual?.wave.remove();
  liquid.visual?.ring.remove();
  liquid.visual = undefined;
  engaged.delete(liquid);
}

function decorate(liquid: Liquid) {
  const { control } = liquid;
  if (!enabled(control)) {
    cancel(liquid);
    return;
  }
  const active = liquid.hovering || liquid.keyboardFocus || control.hasAttribute('data-liquid-pressed');
  control.toggleAttribute('data-liquid-active', active);
  if (active) {
    clearTimeout(liquid.retractTimer);
    liquid.retractTimer = 0;
  } else if (!liquid.retractTimer && liquid.visual) {
    if (motion.matches) finishWave(liquid);
    else liquid.retractTimer = window.setTimeout(() => finishWhenIdle(liquid), retractTimeout);
  }
}

function finishWhenIdle(liquid: Liquid) {
  clearTimeout(liquid.retractTimer);
  liquid.retractTimer = 0;
  if (!liquid.control.hasAttribute('data-liquid-active') && !liquid.rippleTimer) finishWave(liquid);
}

function start(liquid: Liquid, point: Point) {
  if (!liquid.visual) {
    liquid.visual = createWave(liquid.control);
    liquid.origin = point;
    setWaveGeometry(liquid);
    copyLabel(liquid);
    watchVisual(liquid);
    engaged.add(liquid);
    // Commit the collapsed clip before revealing the layer for the first time.
    if (!motion.matches) void getComputedStyle(liquid.visual.wave).clipPath;
  } else if (!liquid.control.hasAttribute('data-liquid-active')) {
    liquid.origin = point;
    setWaveGeometry(liquid);
  }
  decorate(liquid);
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
  liquid.pressedAt = performance.now();
  liquid.control.style.setProperty('--liquid-press-x', point.x.toFixed(2) + 'px');
  liquid.control.style.setProperty('--liquid-press-y', point.y.toFixed(2) + 'px');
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

document.addEventListener('transitionend', event => {
  if (event.propertyName !== 'clip-path' && event.propertyName !== '-webkit-clip-path') return;
  if (!(event.target instanceof HTMLElement) || !event.target.hasAttribute('data-liquid-wave')) return;
  const control = findControl(event.target);
  const liquid = control && liquids.get(control);
  if (liquid && !control.hasAttribute('data-liquid-active')) finishWhenIdle(liquid);
});

window.addEventListener('blur', () => {
  pointerPresses.clear();
  keyPresses.clear();
  engaged.forEach(cancel);
});

motion.addEventListener('change', () => {
  if (!motion.matches) return;
  engaged.forEach(liquid => {
    clearRipple(liquid);
    if (liquid.releaseTimer) release(liquid);
    else if (!liquid.control.hasAttribute('data-liquid-active')) finishWave(liquid);
  });
});
