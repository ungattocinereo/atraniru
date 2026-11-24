// Small, event-driven enhancements. Server-rendered content stays readable without JS.
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const reveals = document.querySelectorAll<HTMLElement>('.reveal');
const revealObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      revealObserver.unobserve(entry.target);
    }
  });
}, { threshold: 0.08 });
if (!reducedMotion.matches) document.body.classList.add('motion-ready');
reveals.forEach(element => revealObserver.observe(element));
reducedMotion.addEventListener('change', event => {
  document.body.classList.toggle('motion-ready', !event.matches);
  if (event.matches) reveals.forEach(element => element.classList.add('visible'));
});

const counterObserver = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    counterObserver.unobserve(entry.target);
    const element = entry.target as HTMLElement;
    const end = Number(element.dataset.counter);
    if (!Number.isFinite(end) || reducedMotion.matches) return;
    const start = performance.now();
    const frame = (now: number) => {
      const progress = reducedMotion.matches ? 1 : Math.min((now - start) / 1500, 1);
      element.textContent = String(Math.round(end * (1 - Math.pow(1 - progress, 4))));
      if (progress < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}, { threshold: 0.7 });
document.querySelectorAll<HTMLElement>('[data-counter]').forEach(element => counterObserver.observe(element));

const hero = document.querySelector<HTMLElement>('[data-hero]');
const heroPhoto = document.querySelector<HTMLElement>('[data-hero-photo]');
let heroFrame = 0;
const updateHero = () => {
  heroFrame = 0;
  if (!hero || !heroPhoto || reducedMotion.matches) return;
  const rect = hero.getBoundingClientRect();
  if (rect.bottom > 0) heroPhoto.style.setProperty('--hero-shift', `${Math.min(Math.max(-rect.top, 0) * 0.14, 110)}px`);
};
window.addEventListener('scroll', () => {
  if (!heroFrame && !reducedMotion.matches && hero) heroFrame = requestAnimationFrame(updateHero);
}, { passive: true });
