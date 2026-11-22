const viewport = document.querySelector<HTMLElement>('[data-blender-viewport]');
if (viewport) {
  if (viewport.dataset.state === 'loading') viewport.dataset.state = 'starting';
  let cancelled = false;
  let dispose: (() => void) | undefined;

  async function start() {
    if (cancelled || !viewport) return;
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) {
        viewport.dataset.state = 'fallback';
        return;
      }
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      const { mount } = await import('./scene');
      if (cancelled) return;
      const cleanup = await mount(viewport);
      if (cancelled) cleanup();
      else dispose = cleanup;
    } catch {
      if (!cancelled) viewport.dataset.state = 'fallback';
    }
  }

  // Let the browser paint the loading indicator before building the scene.
  requestAnimationFrame(() => requestAnimationFrame(start));
  const leave = () => { cancelled = true; dispose?.(); };
  document.addEventListener('astro:before-swap', leave, { once: true });
  window.addEventListener('pagehide', e => { if (!e.persisted) leave(); });
  if (import.meta.hot) import.meta.hot.dispose(leave);
}
