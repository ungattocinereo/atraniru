// Scroll reveal for .reveal elements on both layouts. Server-rendered content stays readable without JS:
// the head script in PaperLayout sets html.motion-ready before the first paint and drops it if this never runs.
const root = document.documentElement;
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
root.setAttribute('data-motion-live', '');
root.classList.toggle('motion-ready', !reducedMotion.matches);
reveals.forEach(element => revealObserver.observe(element));
reducedMotion.addEventListener('change', event => {
  root.classList.toggle('motion-ready', !event.matches);
  if (event.matches) reveals.forEach(element => element.classList.add('visible'));
});
