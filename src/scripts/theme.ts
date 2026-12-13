const root = document.documentElement;
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
const themeReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const buttons = document.querySelectorAll<HTMLButtonElement>('[data-theme-toggle]');
type ThemeTransition = { ready: Promise<void>; finished: Promise<void>; skipTransition: () => void };
const themeDocument = document as Document & { startViewTransition?: (update: () => void) => ThemeTransition };
let activeTransition: ThemeTransition | undefined;
let switching = false;
let evening = 0;
// The evening of the 3D town (atrani-blender/theme.ts): how long the dusk takes, and how long the lamps take to go out
// before the day rises. Keep in step with DUSK_SHARE, NIGHTFALL_SECONDS and DAYBREAK_SECONDS there.
const DUSK_MS = 3108, LAMPS_OUT_MS = 3712, DAWN_MS = 2688;
// Ink (text and icons) changes sides when the dusk is this far (the sea and the paper are then half way), in this time.
const INK_AT = 0.47, INK_MS = 240;
const liveScene = () => [...document.querySelectorAll('[data-blender-viewport][data-state="ready"]')].some(view => {
  const box = view.getBoundingClientRect();
  return box.bottom > 0 && box.top < window.innerHeight;
});

const applyTheme = (preference: string) => {
  root.dataset.themePreference = preference;
  const dark = preference === 'dark' || (preference === 'system' && systemTheme.matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0B0E14' : '#FBFBF8');
  buttons.forEach(button => {
    const label = dark ? button.dataset.lightLabel || 'Включить светлую тему' : button.dataset.darkLabel || 'Включить тёмную тему';
    button.setAttribute('aria-label', label);
    button.setAttribute('title', label);
    button.setAttribute('aria-pressed', String(dark));
  });
};

const changeTheme = async (preference: string, origin?: HTMLButtonElement) => {
  const dark = preference === 'dark' || (preference === 'system' && systemTheme.matches);
  if (themeReducedMotion.matches || document.hidden || root.dataset.theme === (dark ? 'dark' : 'light')) {
    applyTheme(preference);
    return;
  }
  if (liveScene()) {
    // The town on screen turns to night slowly, and the page goes with it: no reveal, no snapshot of the page (the
    // snapshot stood still while the town went on moving, and cost a long frame). The buttons stay usable.
    const turn = ++evening, wait = dark ? 0 : LAMPS_OUT_MS, time = dark ? DUSK_MS : DAWN_MS;
    const ink = Math.round(wait + time * (dark ? INK_AT : 1 - INK_AT));
    root.style.setProperty('--theme-evening-wait', `${wait}ms`);
    root.style.setProperty('--theme-evening-time', `${time}ms`);
    root.style.setProperty('--theme-ink-wait', `${ink}ms`);
    root.style.setProperty('--theme-ink-time', `${INK_MS}ms`);
    root.dataset.themeTransition = dark ? 'dusk' : 'dawn';
    root.getBoundingClientRect();
    applyTheme(preference);
    // Every element with a colour of its own now waits for the moment of the ink. What only inherits a colour must
    // not wait a second time after its parent (theme-transition.css): from the frame after next it follows at once.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (turn !== evening) return;
      root.style.setProperty('--theme-ink-wait', '0ms');
      root.style.setProperty('--theme-ink-time', '0ms');
    }));
    window.setTimeout(() => {
      if (turn !== evening) return;
      delete root.dataset.themeTransition;
      for (const name of ['--theme-evening-wait', '--theme-evening-time', '--theme-ink-wait', '--theme-ink-time']) root.style.removeProperty(name);
    }, wait + time + 80);
    return;
  }
  evening++;
  switching = true;
  buttons.forEach(button => button.setAttribute('aria-busy', 'true'));
  try {
    if (themeDocument.startViewTransition) {
      const rect = origin?.getBoundingClientRect();
      const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
      const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      root.dataset.themeTransition = 'reveal';
      activeTransition = themeDocument.startViewTransition(() => applyTheme(preference));
      await activeTransition.ready;
      if (themeReducedMotion.matches) activeTransition.skipTransition();
      else root.animate({
        clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`],
      }, {
        duration: 580,
        easing: 'cubic-bezier(.2,.65,.2,1)',
        fill: 'both',
        pseudoElement: '::view-transition-new(root)',
      });
      await activeTransition.finished;
    } else {
      // Older browsers fade the same semantic colors without a page overlay.
      root.dataset.themeTransition = 'fade';
      root.getBoundingClientRect();
      applyTheme(preference);
      await new Promise(resolve => window.setTimeout(resolve, 480));
    }
  } catch {
    activeTransition?.skipTransition();
    applyTheme(preference);
  } finally {
    activeTransition = undefined;
    delete root.dataset.themeTransition;
    switching = false;
    buttons.forEach(button => button.removeAttribute('aria-busy'));
  }
};

/** Switch and remember the site theme, the way the theme buttons do. Other UI can call this directly. */
export function setTheme(preference: 'light' | 'dark' | 'system', origin?: HTMLButtonElement) {
  if (switching) return;
  void changeTheme(preference, origin);
  try {
    if (preference === 'system') localStorage.removeItem('atrani-theme');
    else localStorage.setItem('atrani-theme', preference);
  } catch { /* Keep the current page usable. */ }
}

applyTheme(root.dataset.themePreference || 'system');
buttons.forEach(button => button.addEventListener('click', () => {
  setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark', button);
}));
systemTheme.addEventListener('change', () => {
  if (root.dataset.themePreference === 'system') {
    if (switching) { activeTransition?.skipTransition(); applyTheme('system'); }
    else void changeTheme('system');
  }
});
window.addEventListener('storage', event => {
  if (event.key === 'atrani-theme' || event.key === null) {
    const preference = event.newValue === 'light' || event.newValue === 'dark' ? event.newValue : 'system';
    if (switching) { activeTransition?.skipTransition(); applyTheme(preference); }
    else void changeTheme(preference);
  }
});
themeReducedMotion.addEventListener('change', event => { if (event.matches) activeTransition?.skipTransition(); });
