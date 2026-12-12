// Keeps the rhythm of the painted scene even. Pure: the scene feeds it the times of the animation frames.
//
// refresh() learns how fast the screen is; `fast` is true above about 90 Hz, where the scene draws every second refresh.
// drawn() watches the drawn frames: when one in six comes late over two seconds the picture gets fewer pixels, at most
// twice. It never goes back up: a resolution that swings is a jerk of its own.

const WINDOW = 120;             // drawn frames that are judged together
const LATE_SHARE = 1 / 6;
const STEPS = [1, 0.72, 0.5];   // shares of the pixel budget

export type Pace = { readonly fast: boolean; readonly quality: number; refresh(now: number): void; drawn(gap: number): boolean };

export function createPace(): Pace {
  const gaps: number[] = [];
  let last = 0, fast = false, frames = 0, late = 0, step = 0;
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
    // True when the number of pixels should change.
    drawn(gap) {
      if (gap > 250) { frames = late = 0; return false; }            // a pause, not a slow frame
      frames++;
      if (gap > 24) late++;
      if (frames < WINDOW) return false;
      const slow = late > WINDOW * LATE_SHARE && step < STEPS.length - 1;
      frames = late = 0;
      if (slow) step++;
      return slow;
    },
  };
}
