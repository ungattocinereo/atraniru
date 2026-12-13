// Keeps the rhythm of the painted scene even. Pure: the scene feeds it the times of the animation frames.
//
// refresh() learns how fast the screen is; `fast` is true above about 90 Hz, where the scene draws every second refresh.
// drawn() watches the drawn frames in windows of two seconds and moves the share of the pixel budget:
//   down  when one frame in six comes late in two windows in a row (four seconds of real slowness, not one burst);
//   up    again after a long run of clean windows: the device has headroom, the slowness was something else.
// A step up that does not hold (the picture is slow again soon after) is taken back and the next try waits twice as
// long; after two such tries the size stays. So the resolution never swings.
// hold() opens a grace window: the frames of a theme switch, of the load or of a new size say nothing about the device
// (shaders compile, textures are sent to the card, the page restyles), so they are not judged at all.
// The size only changes on a frame the scene calls quiet, and never inside a grace window.

const WINDOW = 120;             // drawn frames that are judged together
const LATE_SHARE = 1 / 6;       // a slow window
const CLEAN_SHARE = 1 / 40;     // a window with headroom: at most three late frames
const SLOW_WINDOWS = 2;         // slow windows in a row before a step down
const CLEAN_WINDOWS = 6;        // clean windows in a row before a step up (about twelve seconds)
const PROBATION = 4;            // windows after a step up in which a slow one takes it back
const MAX_FAILED = 2;           // steps up that did not hold before the size is left alone
const SETTLE_MS = 1200;         // after a change of size: the new targets are made in these frames
export const STEPS = [1, 0.72, 0.5];   // shares of the pixel budget

export type Pace = {
  readonly fast: boolean;
  readonly quality: number;
  refresh(now: number): void;
  // One drawn frame: `gap` since the frame before, `now` the time of this one, `quiet` whether the size may change now.
  // True when the number of pixels should change.
  drawn(gap: number, now?: number, quiet?: boolean): boolean;
  // Frames until `now + ms` are not judged.
  hold(now: number, ms: number): void;
};

export function createPace(): Pace {
  const gaps: number[] = [];
  let last = 0, fast = false, frames = 0, late = 0, step = 0;
  let slow = 0, clean = 0, needed = CLEAN_WINDOWS, probation = 0, failed = 0, pending = 0, until = 0, clock = 0;
  const forget = () => { frames = late = slow = clean = 0; };
  return {
    get fast() { return fast; },
    get quality() { return STEPS[step]; },
    refresh(now) {
      const gap = now - last;
      last = now;
      if (gap <= 0 || gap > 60) return;
      gaps.push(gap);
      if (gaps.length < 30) return;
      gaps.sort((a, b) => a - b);
      fast = gaps[10] < 11;
      gaps.length = 0;
    },
    hold(now, ms) {
      until = Math.max(until, now + ms);
      forget();
    },
    drawn(gap, now, quiet = true) {
      clock = now ?? clock + gap;
      if (clock < until) return false;
      if (gap > 250) { forget(); return false; }                      // a pause, not a slow frame
      if (pending) {
        // A change that was due while the scene was busy: it waits for a quiet frame.
        if (!quiet) return false;
        step += pending;
        pending = 0;
        until = clock + SETTLE_MS;
        return true;
      }
      frames++;
      if (gap > 24) late++;
      if (frames < WINDOW) return false;
      const share = late / WINDOW;
      frames = late = 0;
      slow = share > LATE_SHARE ? slow + 1 : 0;
      clean = share <= CLEAN_SHARE ? clean + 1 : 0;
      if (probation > 0) {
        probation--;
        if (slow) {
          // The step up did not hold: back at once, and the next try waits twice as long.
          failed++;
          needed *= 2;
          probation = 0;
          pending = 1;
        }
      } else if (slow >= SLOW_WINDOWS && step < STEPS.length - 1) {
        pending = 1;
      } else if (clean >= needed && step > 0 && failed < MAX_FAILED) {
        pending = -1;
        probation = PROBATION;
      }
      if (!pending) return false;
      slow = clean = 0;
      if (!quiet) return false;
      step += pending;
      pending = 0;
      until = clock + SETTLE_MS;
      return true;
    },
  };
}
