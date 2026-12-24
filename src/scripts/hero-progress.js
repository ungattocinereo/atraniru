// The number on the loading scale of the live town. It follows time, not megabytes: the download and the preparation of the town (unpacking,
// shaders, first drawing) are weighed by the seconds they take on this very visit. It never goes back, never stands still for long, and 100%
// is kept for the moment when the town is ready.
/** prepGuess: seconds the preparation is expected to take, for example what it took last time. */
export function createProgress({ prepGuess = 4 } = {}) {
  let part = 0, prep = 0, time = 0, loaded = 0, shown = 0, done = false;
  // seconds the whole download will take, judged by what has come so far
  const download = () => (part >= 1 ? loaded : part > .02 ? Math.min(90, time / part) : Math.max(3, time * 2));
  const preparation = () => {
    const spent = part >= 1 ? time - loaded : 0;
    return Math.max(prepGuess * (prep > .5 ? .3 : 1), prep > .15 ? spent / prep : spent * 1.3, .4);
  };
  return {
    /** part: share of the files that is here; prep: share of the preparation that is done. */
    set(p, q) {
      if (p >= 1 && part < 1) loaded = time;
      part = Math.max(part, Math.min(1, p));
      prep = Math.max(prep, Math.min(1, q));
    },
    finish() { done = true; },
    /** Moves the number on by dt seconds and returns it, 0 to 1. */
    step(dt) {
      time += dt;
      const move = Math.min(dt, .1); // a frame that was blocked does not make it jump
      if (done) return (shown = Math.min(1, shown + move * Math.max(2.5, (1 - shown) * 6)));
      const D = Math.max(.2, download()), P = preparation();
      const spent = part >= 1 ? time - loaded : 0;
      // inside a step that reports nothing, time itself moves the number a little further, but never past what is likely
      const inside = part >= 1 ? Math.max(prep, Math.min(prep + .3, 1 - Math.exp(-1.6 * spent / P))) : 0;
      const target = Math.min(.985, (part * D + inside * P) / (D + P));
      const pace = 1 / (D + P);
      if (target > shown) shown = Math.min(target, shown + move * Math.min(pace * 2.2, .8));
      else shown = Math.min(.985, shown + move * pace * .5 * (1 - shown));
      return shown;
    },
    /** Seconds the preparation has taken: the guess for the next visit. */
    prepared: () => time - loaded,
  };
}
