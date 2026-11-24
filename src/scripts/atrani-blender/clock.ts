export type Clock = {
  tick(nowMs: number): number;
  pause(): void;
  resume(nowMs: number): void;
  readonly time: number;
};

const MAX_STEP = 0.1;

export function createClock(): Clock {
  let last: number | null = null;
  let time = 0;
  let paused = false;
  return {
    tick(nowMs: number): number {
      if (last === null || paused) {
        last = nowMs;
        return 0;
      }
      const step = Math.min(MAX_STEP, Math.max(0, (nowMs - last) / 1000));
      last = nowMs;
      time += step;
      return step;
    },
    pause(): void {
      paused = true;
    },
    resume(nowMs: number): void {
      paused = false;
      last = nowMs;
    },
    get time(): number {
      return time;
    },
  };
}
