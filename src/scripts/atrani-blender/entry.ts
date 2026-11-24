const viewport = document.querySelector<HTMLElement>('[data-blender-viewport]');
if (viewport) {
  if (viewport.dataset.state === 'loading') viewport.dataset.state = 'starting';
  const visit = new AbortController();
  const { signal } = visit;
  let dispose: (() => void) | undefined;
  let frame = 0;

  async function start() {
    if (signal.aborted || !viewport) return;
    try {
      const canvas = viewport.querySelector<HTMLCanvasElement>('canvas[data-blender-canvas]');
      if (!canvas || !('WebGL2RenderingContext' in window)) {
        viewport.dataset.state = 'fallback';
        return;
      }
      const { mount } = await import('./scene');
      if (!signal.aborted) dispose = await mount(viewport, signal);
    } catch {
      if (!signal.aborted) viewport.dataset.state = 'fallback';
    }
  }

  // Native navigation and Astro's DOM swap can both arrive during a network request.
  const leave = () => {
    visit.abort();
    cancelAnimationFrame(frame);
    dispose?.();
  };
  document.addEventListener('astro:before-swap', leave, { once: true, signal });
  window.addEventListener('pagehide', e => { if (!e.persisted) leave(); }, { signal });
  if (import.meta.hot) import.meta.hot.dispose(leave);
  frame = requestAnimationFrame(() => { frame = requestAnimationFrame(start); });
}
