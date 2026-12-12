// Scroll mechanics of the home page: the ticket row slides sideways while its section is pinned, and the
// deck of apartments turns one sheet per step. Narrow or low screens and reduced motion get plain swiping.
const pinned = matchMedia('(min-width: 900px) and (min-height: 640px) and (prefers-reduced-motion: no-preference)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

const tickets = document.querySelector<HTMLElement>('[data-tickets]');
const clip = tickets?.querySelector<HTMLElement>('[data-ticket-clip]');
const row = tickets?.querySelector<HTMLElement>('[data-ticket-row]');
let travel = 0, shown = 0, gliding = 0;

function measure() {
  if (!tickets || !row) return;
  travel = pinned.matches ? Math.max(0, row.scrollWidth - document.documentElement.clientWidth) : 0;
  tickets.style.height = travel ? `calc(100vh + ${travel}px)` : '';
  tickets.toggleAttribute('data-pinned', travel > 0);
  if (!travel) row.style.transform = '';
  shown = target();
  paint();
}
function target() {
  if (!tickets || !travel) return 0;
  const box = tickets.getBoundingClientRect();
  return clamp(-box.top / (box.height - innerHeight), 0, 1) * travel;
}
function paint() { if (row && travel) row.style.transform = `translate3d(${-shown}px,0,0)`; }
// The row follows the wheel with a little inertia, so a stepped mouse wheel still looks smooth.
function glide() {
  const to = target(), gap = to - shown;
  shown = Math.abs(gap) < .4 ? to : shown + gap * .16;
  paint();
  gliding = shown === to ? 0 : requestAnimationFrame(glide);
}

const deck = document.querySelector<HTMLElement>('[data-deck]');
const sheets = [...(deck?.querySelectorAll<HTMLElement>('[data-sheet]') ?? [])];
const stays = [...(deck?.querySelectorAll<HTMLElement>('[data-stay]') ?? [])];
const dots = [...(deck?.querySelectorAll<HTMLElement>('[data-dot]') ?? [])];
const n = sheets.length;
let current = 0;

function show(i: number) {
  if (!deck || i === current) return;
  current = i;
  sheets.forEach((sheet, k) => {
    const o = (k - i + n) % n;
    sheet.dataset.pos = o < 3 ? String(o) : o === n - 1 ? 'gone' : 'under';
    if (o < 4) sheet.querySelector('img')!.loading = 'eager';
  });
  stays.forEach((stay, k) => stay.classList.toggle('is-current', k === i));
  dots.forEach((dot, k) => dot.classList.toggle('is-current', k === i));
  deck.querySelector('[data-deck-count]')!.textContent = String(i + 1).padStart(2, '0');
  deck.querySelector<HTMLAnchorElement>('[data-deck-link]')!.href = stays[i].querySelector('a')!.href;
}
function go(i: number) {
  const to = (i + n) % n;
  if (deck && pinned.matches) {
    const box = deck.getBoundingClientRect(), step = (box.height - innerHeight) / n;
    scrollTo({ top: scrollY + box.top + (to + .5) * step, behavior: reduced.matches ? 'auto' : 'smooth' });
  } else show(to);
}
deck?.querySelector('[data-deck-prev]')?.addEventListener('click', () => go(current - 1));
deck?.querySelector('[data-deck-next]')?.addEventListener('click', () => go(current + 1));
// A link reached with Tab brings its own sheet up.
stays.forEach((stay, i) => stay.addEventListener('focusin', () => show(i)));
// Phones: swipe the deck.
let from: { x: number; y: number } | undefined, swiped = false;
const pile = deck?.querySelector<HTMLElement>('.wh-deck');
pile?.addEventListener('pointerdown', e => { from = { x: e.clientX, y: e.clientY }; swiped = false; });
pile?.addEventListener('pointerup', e => {
  const dx = from ? e.clientX - from.x : 0, dy = from ? e.clientY - from.y : 0;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { swiped = true; go(current + (dx < 0 ? 1 : -1)); }
  from = undefined;
});
pile?.addEventListener('click', e => { if (swiped) e.preventDefault(); });
pile?.addEventListener('dragstart', e => e.preventDefault());

function onScroll() {
  if (travel && !gliding) gliding = requestAnimationFrame(glide);
  if (!deck || !pinned.matches) return;
  const box = deck.getBoundingClientRect(), total = box.height - innerHeight;
  if (total > 0 && box.top < innerHeight && box.bottom > 0) show(Math.floor(clamp(-box.top / total, 0, .9999) * n));
}
// Keyboard focus inside the pinned row: scroll the page to where that ticket is visible.
row?.addEventListener('focusin', e => {
  if (!travel || !tickets || !(e.target instanceof HTMLElement) || !e.target.matches(':focus-visible')) return;
  if (clip) clip.scrollLeft = 0;
  const x = clamp(e.target.offsetLeft - 80, 0, travel), box = tickets.getBoundingClientRect();
  scrollTo({ top: scrollY + box.top + (x / travel) * (box.height - innerHeight) });
});
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', measure);
pinned.addEventListener('change', measure);
if (row) new ResizeObserver(measure).observe(row);
measure();
onScroll();
