import { createFestival } from './festival';
import { blenderCopy as copy } from './copy';
import { disposeAtlas, loadLight } from './load';
import { setAtlas } from './materials';
import type { Layer, SceneContext } from './scene';
import { createTheme, DAYBREAK_SECONDS, duskStages, NIGHTFALL_SECONDS, setTarget, stepTheme } from './theme';

const IDLE_NIGHT_LOAD_MS = 2000;
const NIGHT_RETRY_MS = 1500;

// Day and night: follows the site theme (data-theme on <html>). The evening has two parts (theme.ts duskStages): first
// the dusk falls, the two baked light sets cross-fade and the hero "sky" darkens (`uMix`, in step with the colours of
// the page, see theme.ts of the site); then windows, lamps, garlands and stars come on one by one (`uLit`).
// The morning runs back: the lights go out one by one, then the day rises.
export function createDayNight(ctx: SceneContext): Layer {
  const root = document.documentElement;
  const siteNight = (): 0 | 1 => (root.dataset.theme === 'dark' ? 1 : 0);
  const sky = ctx.viewport.closest<HTMLElement>('.atrani-hero') ?? ctx.viewport;
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-blender-theme][data-theme-toggle]')];
  const theme = createTheme(0);
  // The festival night 2026 (festival.ts): colour scenes, the arch walk, the tree's sparkle.
  const festival = createFestival(ctx.manifest, ctx.materials.shared, ctx.scene);
  let moving = false;
  let disposed = false;
  const status = sky.querySelector<HTMLElement>('[data-light-status]');
  let weSetBusy = false;
  let failed = false;
  let retryTimer = 0;
  let finishRetry: (() => void) | undefined;

  if (ctx.nightAtlas) {
    // Opened in the dark theme: the night atlas was loaded before the first frame.
    setAtlas(ctx.materials, 'uNight', ctx.nightAtlas);
    theme.nightReady = theme.nightRequested = true;
    theme.mix = theme.target = siteNight();
  } else {
    setTarget(theme, siteNight());
  }

  function syncBusy() {
    const busy = theme.target === 1 && !theme.nightReady && !failed;
    if (busy) {
      weSetBusy = true;
      for (const b of buttons) if (b.getAttribute('aria-busy') !== 'true') b.setAttribute('aria-busy', 'true');
    } else if (weSetBusy) {
      weSetBusy = false;
      for (const b of buttons) b.removeAttribute('aria-busy');
    }
  }

  async function loadNight() {
    theme.nightRequested = true;
    // One retry after a short pause (Task 10): a dropped request on a flaky mobile network
    // should not leave the town in daylight for the whole visit.
    for (let attempt = 0; attempt < 2 && !theme.nightReady && !disposed; attempt++) {
      try {
        if (attempt) {
          await new Promise<void>(resolve => {
            finishRetry = resolve;
            retryTimer = window.setTimeout(resolve, NIGHT_RETRY_MS);
          });
          finishRetry = undefined;
        }
        if (disposed) return;
        const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(12_000)]);
        const atlas = await loadLight('night', ctx.small, signal, ctx.manifest);
        if (disposed) { disposeAtlas(atlas); return; }
        setAtlas(ctx.materials, 'uNight', atlas);
        theme.nightReady = true;
      } catch (error) {
        // After the retry the town stays in daylight; the theme button is usable again.
        if (disposed) return;
        console.warn(`night light atlas failed to load (attempt ${attempt + 1} of 2)`, error);
      }
    }
    failed = !theme.nightReady;
    if (failed && theme.target === 0) theme.nightRequested = false;
    if (failed && theme.target === 1 && status) status.textContent = copy.nightUnavailable;
    syncBusy();
    // Idle preloading changes nothing on screen; only a waiting night switch needs a frame.
    if (theme.target === 1) ctx.wake();
  }

  const observer = new MutationObserver(() => {
    const target = siteNight();
    if (target !== theme.target && failed) {
      failed = false;
      theme.nightRequested = false;
      if (status) status.textContent = '';
    }
    setTarget(theme, target);
    syncBusy();
    ctx.wake();
  });
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  // The site theme script clears aria-busy when its own transition ends; keep it while we still wait.
  const busyObserver = new MutationObserver(() => { if (theme.target === 1 && !theme.nightReady) syncBusy(); });
  for (const b of buttons) busyObserver.observe(b, { attributes: true, attributeFilter: ['aria-busy'] });

  // The night atlas is fetched in idle time so the first toggle is usually instant.
  const idleTimer = window.setTimeout(() => { if (!theme.nightRequested) void loadNight(); }, IDLE_NIGHT_LOAD_MS);
  syncBusy();

  function apply(time: number, reduced: boolean) {
    const debug = (window as unknown as { __atraniBlender?: { mix?: number; lit?: number; evening?: number; pinEvening?: number } }).__atraniBlender;
    // Check scripts hold the evening at a point of its line (0 day .. 1 night) to measure it.
    if (typeof debug?.pinEvening === 'number') theme.mix = debug.pinEvening;
    const { shade, lit } = duskStages(theme.mix);
    ctx.materials.shared.uMix.value = shade;
    ctx.materials.shared.uLit.value = lit;
    ctx.materials.glow.uTime.value = time;
    ctx.materials.glow.uBlink.value = reduced ? 0 : 1;
    festival.update(time, reduced);
    sky.style.setProperty('--blender-night', shade.toFixed(4));
    if (debug) { debug.mix = shade; debug.lit = lit; debug.evening = theme.mix; }
  }
  apply(0, ctx.motion.reduced);

  return {
    update(dt, time) {
      const reduced = ctx.motion.reduced;
      setTarget(theme, siteNight());
      const step = stepTheme(theme, dt, reduced ? 1e-4 : theme.target ? NIGHTFALL_SECONDS : DAYBREAK_SECONDS);
      moving = step.changed;
      if (step.needNight) void loadNight();
      syncBusy();
      apply(time, reduced);
    },
    // Full rate while the theme moves; 30 fps while the night lamps blink, the tree sparkles and
    // the festival colours drift; silent otherwise (and always silent with reduced motion).
    active() {
      if (moving) return true;
      return !ctx.motion.reduced && theme.mix > 0.1 ? 'low' : false;
    },
    dispose() {
      disposed = true;
      festival.dispose();
      window.clearTimeout(idleTimer);
      window.clearTimeout(retryTimer);
      finishRetry?.();
      if (status) status.textContent = '';
      observer.disconnect();
      busyObserver.disconnect();
      sky.style.removeProperty('--blender-night');
      if (weSetBusy) for (const b of buttons) b.removeAttribute('aria-busy');
    },
  };
}
