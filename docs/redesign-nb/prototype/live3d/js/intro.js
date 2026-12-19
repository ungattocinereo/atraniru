// Intro timeline (live3d-plan.md section 5), about 2.4 s once the assets are ready:
//   0.0-0.6 s  pale wash (55 % strength, soft) spreads from the church with a wet pigment rim (uWash)
//   0.4-1.4 s  the navy contours draw themselves fast, church first, hills last, drawn 1.3x wider (uDraw, uWidth)
//   1.2-2.0 s  colour deepens to full and sharpens, ink settles (uDeep)
//   1.8-2.4 s  title rises, life layers fade in
// Everything is a pure function of the timeline position x (0..1), so intro(x) can show any moment statically.

const DURATION = 2.4;
const cl = x => Math.min(1, Math.max(0, x));
const seg = (x, a, b) => cl((x * DURATION - a) / (b - a));
const sine = t => .5 - .5 * Math.cos(Math.PI * t);
const smooth = t => t * t * (3 - 2 * t);

export function introState(x, reduced = false) {
  if (reduced) return { wash: 1, deep: 1, draw: 1, inkW: 1, title: 1, life: 1, still: 0 };
  const deep = smooth(seg(x, 1.2, 2.0));
  return {
    wash: sine(seg(x, 0, .6)),            // pale wash spreads from the church with a wet front
    draw: seg(x, .4, 1.4),                // contours draw fast, church first
    inkW: 1 + .3 * (1 - deep),            // ink 1.3x wider while it draws, settling to normal
    deep,                                 // colour deepens to full strength and sharpens
    title: smooth(seg(x, 1.8, 2.4)),
    life: smooth(seg(x, 1.8, 2.4)),
    // the pale placeholder stays until the wash has covered it (the canvas is opaque behind the front), then goes
    still: 1 - smooth(seg(x, .6, .75)),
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
