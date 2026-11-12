// Entry of /concept-atrani-real: menu, section reveal and the pre-rendered Atrani figure.
import './atrani-figure';

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const revealElements = document.querySelectorAll<HTMLElement>('[data-reveal]');
if (!motionPreference.matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.remove('ag-waiting');
      observer.unobserve(entry.target);
    }
  }), { threshold: 0.08 });
  revealElements.forEach(element => {
    if (element.getBoundingClientRect().top > window.innerHeight) {
      element.classList.add('ag-waiting');
      observer.observe(element);
    }
  });
  motionPreference.addEventListener('change', () => {
    if (motionPreference.matches) { observer.disconnect(); revealElements.forEach(element => element.classList.remove('ag-waiting')); }
  });
}

const menu = document.querySelector<HTMLDialogElement>('#ag-menu');
const menuButton = document.querySelector<HTMLButtonElement>('.ag-menu-button');
menuButton?.addEventListener('click', () => {
  menu?.showModal();
  menuButton.setAttribute('aria-expanded', 'true');
  document.body.classList.add('ag-menu-open');
});
menu?.querySelector('[data-close-menu]')?.addEventListener('click', () => menu.close());
menu?.querySelectorAll('a').forEach(link => link.addEventListener('click', () => menu.close()));
menu?.addEventListener('click', event => { if (event.target === menu) menu.close(); });
menu?.addEventListener('close', () => {
  menuButton?.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('ag-menu-open');
});
