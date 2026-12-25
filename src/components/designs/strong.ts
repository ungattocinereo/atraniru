// Behaviour shared by proposals 7 to 9: side-scrolling rails and clips that play while they are on screen.
const calm = matchMedia('(prefers-reduced-motion: reduce)');

for (const rail of document.querySelectorAll<HTMLElement>('[data-rail]')) {
  const box = rail.closest('section')!;
  const steps = box.querySelectorAll<HTMLButtonElement>('[data-step-rail]');
  const jumps = box.querySelectorAll<HTMLButtonElement>('[data-jump]');
  const count = box.querySelector('[data-rail-count]');
  const items = () => Array.from(rail.children as HTMLCollectionOf<HTMLElement>).filter(item => !item.hidden);
  const start = () => items()[0]?.offsetLeft ?? 0;
  let current = 0;
  const go = (index: number) => {
    const list = items();
    const item = list[Math.max(0, Math.min(list.length - 1, index))];
    if (item) rail.scrollTo({ left: item.offsetLeft - start(), behavior: calm.matches ? 'auto' : 'smooth' });
  };
  const update = () => {
    const list = items();
    const end = rail.scrollLeft > rail.scrollWidth - rail.clientWidth - 8;
    current = list.reduce((best, item, i) => Math.abs(item.offsetLeft - start() - rail.scrollLeft) < Math.abs(list[best].offsetLeft - start() - rail.scrollLeft) ? i : best, 0);
    if (end && rail.scrollLeft > 8) current = list.length - 1;
    steps.forEach(b => { b.disabled = Number(b.dataset.stepRail) < 0 ? rail.scrollLeft < 8 : end; });
    jumps.forEach((b, i) => (i === current ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
    if (count) count.textContent = `${current + 1} / ${list.length}`;
  };
  steps.forEach(b => b.addEventListener('click', () => go(current + Number(b.dataset.stepRail))));
  jumps.forEach((b, i) => b.addEventListener('click', () => go(i)));
  rail.addEventListener('scroll', update, { passive: true });
  rail.addEventListener('rail:change', () => { rail.scrollLeft = 0; update(); });
  new ResizeObserver(update).observe(rail);
}

const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
if (!calm.matches && !saving) {
  const seen = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      const clip = target as HTMLVideoElement;
      if (isIntersecting) clip.play().then(() => clip.classList.add('is-playing')).catch(() => {});
      else clip.pause();
    }
  }, { threshold: .6 });
  document.querySelectorAll('[data-clip]').forEach(clip => seen.observe(clip));
}
