// Intro timeline (live3d-plan.md section 5), about 2.4 s once the assets are ready:
//   0.0-0.9 s  colour blooms from paper, spreading from the church (uWash)
//   0.5-1.9 s  the navy contours draw themselves, church first, hills last (uDraw)
//   1.6-2.4 s  title rises, life layers fade in
// Everything is a pure function of the timeline position x (0..1), so intro(x) can show any moment statically.

const DURATION = 2.4;
const cl = x => Math.min(1, Math.max(0, x));
const seg = (x, a, b) => cl((x * DURATION - a) / (b - a));
const sine = t => .5 - .5 * Math.cos(Math.PI * t);
const smooth = t => t * t * (3 - 2 * t);

export function introState(x, reduced = false) {
  if (reduced) return { wash: 1, draw: 1, title: 1, life: 1, still: 0 };
  const wash = sine(seg(x, 0, .9));
  return {
    wash,
    draw: smooth(seg(x, .5, 1.9)),
    title: smooth(seg(x, 1.6, 2.4)),
    life: smooth(seg(x, 1.6, 2.4)),
    // the pale placeholder fades out while the colour blooms over it
    still: 1 - smooth(seg(x, .1, .8)),
  };
}

export function createIntro({ onState, onDone = () => {}, reduced = false }) {
  let x = 0, playing = false, done = false;
  const apply = () => onState(introState(x, reduced), x);
  return {
    get x() { return x; }, get playing() { return playing; }, get done() { return done; },
    // static position (debug / screenshots); stops the animation
    set(v) { playing = false; x = cl(v); done = x >= 1; apply(); },
    play() { x = reduced ? 1 : 0; playing = !reduced; done = reduced; apply(); if (reduced) onDone(); },
    replay() { done = false; this.play(); },
    // advance by dt seconds; returns true while something changed
    tick(dt) {
      if (!playing) return false;
      x = cl(x + dt / DURATION);
      apply();
      if (x >= 1) { playing = false; done = true; onDone(); }
      return true;
    },
  };
}
