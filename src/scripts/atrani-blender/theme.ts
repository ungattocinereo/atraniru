export type ThemeState = {
  target: 0 | 1;
  mix: number;
  nightReady: boolean;
  nightRequested: boolean;
};

const DEFAULT_DURATION = 2.5;
const LAMP_RAMP = 0.12;

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export function createTheme(initial: 0 | 1): ThemeState {
  return { target: initial, mix: initial, nightReady: false, nightRequested: false };
}

export function setTarget(s: ThemeState, t: 0 | 1): void {
  s.target = t;
}

export function stepTheme(
  s: ThemeState,
  dt: number,
  duration: number = DEFAULT_DURATION,
): { changed: boolean; needNight: boolean } {
  const before = s.mix;
  // Without the night atlas the mix may only move down towards day, never up.
  const goal = s.nightReady ? s.target : (s.target === 0 ? 0 : s.mix);
  const diff = goal - s.mix;
  const maxMove = dt / duration;
  s.mix = Math.abs(diff) <= maxMove ? clamp01(goal) : clamp01(s.mix + Math.sign(diff) * maxMove);
  const needNight = s.target === 1 && !s.nightReady && !s.nightRequested;
  if (needNight) s.nightRequested = true;
  return { changed: s.mix !== before, needNight };
}

export function lampGlow(mix: number, phase: number, height01: number): number {
  const threshold = 0.15 + 0.6 * height01 + 0.1 * phase;
  if (mix <= threshold) return 0;
  return clamp01((mix - threshold) / LAMP_RAMP);
}
