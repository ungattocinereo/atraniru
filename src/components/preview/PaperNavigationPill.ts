import type { PaperMenuSection } from './PaperNavigationData';

function matchesPath(path: string, target: string) {
  return path === target || path.startsWith(target + '/');
}

export function currentMenuSection(path: string, sections: PaperMenuSection[]) {
  const destination = path.replace(/^\/photosessions(?=\/|$)/, '/photos')
    .replace(/^\/tours-vespa(?=\/|$)/, '/tours-moto');
  return sections.find(section => {
    if (section.href && matchesPath(destination, section.href)) return true;
    return section.groups?.some(group => group.links.some(({ href }) =>
      href.startsWith('/') && !href.startsWith('//') && !href.includes('#') && href !== '/contacts' && matchesPath(destination, href)
    ));
  })?.id ?? null;
}

interface Edge { position: number; velocity: number }
interface Bounds { left: number; right: number }

const leading = { stiffness: 620, damping: 36 };
const trailing = { stiffness: 190, damping: 19 };
const substeps = 4;
const maxFrameTime = 1 / 30;

function advance(edge: Edge, target: number, spring: typeof leading, dt: number) {
  edge.velocity += ((target - edge.position) * spring.stiffness - edge.velocity * spring.damping) * dt;
  edge.position += edge.velocity * dt;
}

function settled(edge: Edge, target: number) {
  return Math.abs(edge.position - target) < .08 && Math.abs(edge.velocity) < .8;
}

export function createTabPill(list: HTMLUListElement) {
  const tabs = [...list.querySelectorAll<HTMLElement>('.paper-nav-item[data-section]')];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const left: Edge = { position: 0, velocity: 0 };
  const right: Edge = { position: 0, velocity: 0 };
  let selected: string | null = null;
  let target: Bounds | null = null;
  let forward = true;
  let frame = 0;
  let lastTime = 0;
  let trackWidth = 0;

  function paint() {
    const x = Math.max(0, Math.min(left.position, trackWidth));
    const end = Math.min(right.position, trackWidth);
    list.style.setProperty('--pill-x', x + 'px');
    list.style.setProperty('--pill-width', Math.max(0, end - x) + 'px');
  }

  function snap(bounds: Bounds) {
    left.position = bounds.left;
    right.position = bounds.right;
    left.velocity = right.velocity = 0;
    paint();
  }

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = lastTime = 0;
  }

  function tick(time: number) {
    frame = 0;
    if (!target) return;
    const dt = Math.min((time - (lastTime || time)) / 1000, maxFrameTime) / substeps;
    lastTime = time;
    for (let i = 0; i < substeps; i++) {
      advance(left, target.left, forward ? trailing : leading, dt);
      advance(right, target.right, forward ? leading : trailing, dt);
    }
    if (settled(left, target.left) && settled(right, target.right)) {
      snap(target);
      lastTime = 0;
    } else {
      paint();
      frame = requestAnimationFrame(tick);
    }
  }

  function update(animate: boolean) {
    const tab = tabs.find(item => item.dataset.section === selected);
    const track = list.getBoundingClientRect();
    trackWidth = track.width;
    if (!tab || !trackWidth) {
      stop();
      target = null;
      list.dataset.pillState = 'idle';
      return;
    }

    const rect = tab.getBoundingClientRect();
    const bounds = { left: rect.left - track.left, right: rect.right - track.left };
    const previous = target;
    target = bounds;
    list.dataset.pillState = 'active';
    if (!previous || motion.matches || !animate) {
      stop();
      snap(bounds);
      return;
    }

    if (previous.left === bounds.left && previous.right === bounds.right) return;
    forward = bounds.left + bounds.right >= left.position + right.position;
    if (!frame) frame = requestAnimationFrame(tick);
  }

  // Rebase immediately when labels reflow, including breakpoint and font changes.
  const resize = new ResizeObserver(() => update(false));
  resize.observe(list);
  tabs.forEach(tab => resize.observe(tab));
  const handleMotion = () => update(false);
  motion.addEventListener('change', handleMotion);

  return {
    select(id: string | null) {
      selected = id;
      update(true);
    },
    destroy() {
      stop();
      resize.disconnect();
      motion.removeEventListener('change', handleMotion);
    },
  };
}
