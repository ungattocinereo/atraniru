import { loadLight } from './load';
import { setAtlas } from './materials';
import type { Layer, SceneContext } from './scene';
import { createTheme, setTarget, stepTheme } from './theme';

const IDLE_NIGHT_LOAD_MS = 2000;
const DURATION = 2.5;
const NIGHT_RETRY_MS = 1500;

// Day and night: follows the site theme (data-theme on <html>), cross-fades the two baked
// light sets, switches windows and lamps on in a wave, and tints the hero "sky".
export function createDayNight(ctx: SceneContext): Layer {
  const root = document.documentElement;
  const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const siteNight = (): 0 | 1 => (root.dataset.theme === 'dark' ? 1 : 0);
  const sky = ctx.viewport.closest<HTMLElement>('.atrani-hero') ?? ctx.viewport;
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-blender-theme][data-theme-toggle]')];
  const theme = createTheme(0);
  let moving = false;
  let disposed = false;
  let weSetBusy = false;

  if (ctx.nightAtlas) {
    // Opened in the dark theme: the night atlas was loaded before the first frame.
    setAtlas(ctx.materials, 'uNight', ctx.nightAtlas);
    theme.nightReady = theme.nightRequested = true;
    theme.mix = theme.target = siteNight();
  } else {
    setTarget(theme, siteNight());
  }

  function syncBusy() {
    const busy = theme.target === 1 && !theme.nightReady;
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
        if (attempt) await new Promise(r => setTimeout(r, NIGHT_RETRY_MS));
        if (disposed) return;
        const atlas = await loadLight('night', ctx.small);
        if (disposed) { atlas.near.dispose(); atlas.far.dispose(); return; }
        setAtlas(ctx.materials, 'uNight', atlas);
        theme.nightReady = true;
      } catch (error) {
        // After the retry the town stays in daylight; the theme button is usable again.
        console.warn(`night light atlas failed to load (attempt ${attempt + 1} of 2)`, error);
      }
    }
    syncBusy();
    // Idle preloading changes nothing on screen; only a waiting night switch needs a frame.
    if (theme.target === 1) ctx.wake();
  }

  const observer = new MutationObserver(() => {
    setTarget(theme, siteNight());
    syncBusy();
    ctx.wake();
  });
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  // The site theme script clears aria-busy when its own transition ends; keep it while we still wait.
  const busyObserver = new MutationObserver(() => { if (theme.target === 1 && !theme.nightReady) syncBusy(); });
  for (const b of buttons) busyObserver.observe(b, { attributes: true, attributeFilter: ['aria-busy'] });

  // The night atlas is fetched in idle time so the first toggle is usually instant.
  const idleTimer = window.setTimeout(() => { if (!theme.nightRequested) void loadNight(); }, IDLE_NIGHT_LOAD_MS);
  ctx.signal.addEventListener('abort', () => window.clearTimeout(idleTimer));
  syncBusy();

  function apply(time: number, reduced: boolean) {
    ctx.materials.shared.uMix.value = theme.mix;
    ctx.materials.glow.uTime.value = time;
    ctx.materials.glow.uBlink.value = reduced ? 0 : 1;
    sky.style.setProperty('--blender-night', theme.mix.toFixed(4));
    const debug = (window as unknown as { __atraniBlender?: { mix?: number } }).__atraniBlender;
    if (debug) debug.mix = theme.mix;
  }
  apply(0, reducedQuery.matches);

  return {
    update(dt, time) {
      const reduced = reducedQuery.matches;
      setTarget(theme, siteNight());
      const step = stepTheme(theme, dt, reduced ? 1e-4 : DURATION);
      moving = step.changed;
      if (step.needNight) void loadNight();
      syncBusy();
      apply(time, reduced);
    },
    // Full rate while the theme moves; 30 fps while only the night lamps blink; silent otherwise.
    active() {
      if (moving) return true;
      return !reducedQuery.matches && theme.mix > 0.2 ? 'low' : false;
    },
    dispose() {
      disposed = true;
      window.clearTimeout(idleTimer);
      observer.disconnect();
      busyObserver.disconnect();
      sky.style.removeProperty('--blender-night');
      if (weSetBusy) for (const b of buttons) b.removeAttribute('aria-busy');
    },
  };
}
