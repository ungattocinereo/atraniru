import { getCookiePreference, preferenceChanged, preferenceKey, setCookiePreference } from '../lib/cookiePreferences';

type Choice = NonNullable<ReturnType<typeof getCookiePreference>>;

const svgNamespace = 'http://www.w3.org/2000/svg';
const pause = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));

/** Sample a unit-mass spring into finite WAAPI keyframes. */
function spring(stiffness: number, damping: number, duration: number, value: (progress: number) => Keyframe) {
  const friction = damping / 2;
  const frequency = Math.sqrt(stiffness - friction ** 2);
  return Array.from({ length: 25 }, (_, index) => {
    const seconds = index / 24 * duration / 1000;
    const progress = index === 24 ? 1 : 1 - Math.exp(-friction * seconds)
      * (Math.cos(frequency * seconds) + friction / frequency * Math.sin(frequency * seconds));
    return value(progress);
  });
}

export function mountCookieBite(banner: HTMLElement) {
  const content = banner.querySelector<HTMLElement>('[data-cookie-content]')!;
  const pastry = banner.querySelector<SVGElement>('[data-cookie-pastry]')!;
  const bites = banner.querySelector<SVGGElement>('[data-cookie-bites]')!;
  const crumbs = banner.querySelector<HTMLElement>('[data-cookie-crumbs]')!;
  const note = banner.querySelector<HTMLElement>('[data-cookie-note]')!;
  const announcement = banner.querySelector<HTMLElement>('[role="status"]')!;
  const buttons = Array.from(banner.querySelectorAll<HTMLButtonElement>('button[data-cookie-choice]'));
  const main = banner.closest<HTMLElement>('main');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let activeChoice: Choice | null = null;
  let generation = 0;
  const panorama = main?.querySelector<HTMLElement>('[data-paper-scene="home"]');
  let detachAt = 0;
  const positionBanner = () => {
    banner.toggleAttribute('data-at-panorama', !!panorama && window.scrollY < detachAt);
  };
  const reserveSpace = () => {
    if (activeChoice !== null || banner.hidden) return;
    const height = banner.offsetHeight;
    main?.style.setProperty('--cookie-bite-offset', `${height + 12}px`);
    if (panorama) {
      // Return to the viewport corner once the whole notice fits below the scene.
      detachAt = panorama.getBoundingClientRect().bottom + window.scrollY - window.innerHeight + height + 32;
      positionBanner();
    }
  };
  const resize = new ResizeObserver(reserveSpace);

  function close() {
    if (banner.contains(document.activeElement)) {
      main?.focus({ preventScroll: true });
    }
    banner.hidden = true;
    resize.disconnect();
    window.removeEventListener('scroll', positionBanner);
    window.removeEventListener('resize', reserveSpace);
    main?.style.removeProperty('--cookie-bite-offset');
  }

  function settleFromStorage() {
    const saved = getCookiePreference();
    if (saved !== null) {
      if (saved !== activeChoice) {
        generation++;
        close();
      }
      return;
    }
    if (!banner.hidden && activeChoice === null) return;
    generation++;
    activeChoice = null;
    for (const animation of banner.getAnimations?.({ subtree: true }) ?? []) animation.cancel();
    content.hidden = false;
    note.hidden = true;
    announcement.textContent = '';
    banner.removeAttribute('data-cookie-folded');
    pastry.style.removeProperty('visibility');
    bites.replaceChildren();
    crumbs.replaceChildren();
    for (const button of buttons) button.disabled = false;
    banner.hidden = false;
    reserveSpace();
    resize.observe(banner);
    if (panorama) {
      resize.observe(panorama);
      window.addEventListener('scroll', positionBanner, { passive: true });
      window.addEventListener('resize', reserveSpace);
    }
  }

  settleFromStorage();
  window.addEventListener('pageshow', settleFromStorage);
  // A choice made elsewhere on the page, such as the controls on /privacy-policy, closes the notice in this tab too.
  window.addEventListener(preferenceChanged, settleFromStorage);
  window.addEventListener('storage', event => {
    if (event.key === preferenceKey || event.key === null) settleFromStorage();
  });

  function animate(element: Element, keyframes: Keyframe[], duration: number) {
    return element.animate(keyframes, { duration }).finished.catch(() => undefined);
  }

  function bite(index: number) {
    const angle = [-41, 30, 196][index] * Math.PI / 180;
    const x = 32 + Math.cos(angle) * 29;
    const y = 32 + Math.sin(angle) * 29;
    const teeth = [[x, y, 13], ...[-50, 0, 50].map(offset => {
      const direction = angle + Math.PI + offset * Math.PI / 180;
      return [x + Math.cos(direction) * 10, y + Math.sin(direction) * 10, 5];
    })];
    for (const [cx, cy, radius] of teeth) {
      const cut = document.createElementNS(svgNamespace, 'circle');
      cut.setAttribute('cx', String(cx));
      cut.setAttribute('cy', String(cy));
      cut.setAttribute('r', String(radius));
      bites.append(cut);
      void animate(cut, spring(700, 22, 245, progress => ({
        transformOrigin: `${cx}px ${cy}px`,
        transform: `scale(${progress})`,
      })), 245);
    }
    for (let particle = 0; particle < 5; particle++) {
      const crumb = document.createElement('i');
      crumb.style.left = `${x / 64 * 100}%`;
      crumb.style.top = `${y / 64 * 100}%`;
      crumbs.append(crumb);
      const dx = (particle - 2) * 13 + Math.cos(angle) * 15;
      const lift = 8 + particle * 3;
      void animate(crumb, [
        { transform: 'translate(0, 0)', opacity: 1 },
        { transform: `translate(${dx * .55}px, ${-lift}px) rotate(100deg)`, opacity: 1, offset: .35 },
        { transform: `translate(${dx}px, 40px) rotate(280deg)`, opacity: 0 },
      ], 420).then(() => crumb.remove());
    }
    void animate(pastry, spring(520, 16, 245, progress => {
      const recoil = 1 - progress;
      const direction = index === 1 ? -1 : 1;
      return { transform: `rotate(${direction * -13 * recoil}deg) scale(${1 - .17 * recoil})` };
    }), 245);
  }

  async function playChoice(choice: Choice, current: number) {
    if (choice === 'optional') {
      for (let index = 0; index < 3; index++) {
        bite(index);
        await pause(265);
        if (current !== generation) return;
      }
      await animate(pastry, spring(520, 16, 210, progress => ({
        opacity: Math.max(0, 1 - progress),
        transform: `scale(${Math.max(0, 1 - progress)})`,
      })), 210);
    } else {
      await animate(pastry, [
        { transform: 'translate(0, 0) rotate(0)', opacity: 1 },
        { transform: 'translate(-34px, -5px) rotate(-100deg)', opacity: 1, offset: .36 },
        { transform: 'translate(-77px, 85px) rotate(-220deg)', opacity: 0 },
      ], 610);
    }
    if (current !== generation) return;
    pastry.style.visibility = 'hidden';
    crumbs.replaceChildren();
  }

  async function choose(choice: Choice, pressed: HTMLButtonElement) {
    if (activeChoice !== null) return;
    activeChoice = choice;
    const current = ++generation;
    setCookiePreference(choice);
    const focusWasInBanner = banner.contains(document.activeElement);
    if (focusWasInBanner) {
      main?.focus({ preventScroll: true });
    }
    for (const button of buttons) button.disabled = true;
    const message = choice === 'optional' ? 'Аналитика разрешена' : 'Аналитика отключена';
    announcement.textContent = message;
    note.querySelector('span')!.textContent = message;

    const motion = !reducedMotion.matches && typeof banner.animate === 'function';
    if (motion) {
      void animate(pressed, spring(280, 22, 220, progress => ({
        transform: `scale(${.92 + progress * .08})`,
      })), 220);
      await playChoice(choice, current);
      if (current !== generation) return;
    }

    const from = banner.getBoundingClientRect();
    content.hidden = true;
    note.hidden = false;
    banner.setAttribute('data-cookie-folded', '');
    if (motion && !reducedMotion.matches) {
      const to = banner.getBoundingClientRect();
      const width = spring(260, 24, 300, progress => ({ width: `${from.width + (to.width - from.width) * progress}px` }));
      const height = spring(230, 22, 300, progress => ({ height: `${from.height + (to.height - from.height) * progress}px` }));
      await Promise.all([
        animate(banner, width.map((frame, index) => ({ ...frame, ...height[index] })), 300),
        animate(note, [{ opacity: 0 }, { opacity: 0, offset: .4 }, { opacity: 1 }], 300),
      ]);
    }
    await pause(1800);
    if (current === generation) close();
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      const choice = button.dataset.cookieChoice;
      if (choice === 'essential' || choice === 'optional') void choose(choice, button);
    });
  }
}
