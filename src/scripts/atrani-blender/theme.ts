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

// The evening has two parts, one after the other on the same line 0 (day) .. 1 (night):
//   shade  the light of the sky goes: paper, washes, walls and water darken together, slowly at both ends;
//   lit    then the lamps come on one by one (each has its own moment, see LIGHT_GLSL in glow-shaders.ts).
// The morning runs the same line back: the lamps go out one by one, then the day rises.
// The dusk takes about three seconds, as the day does when it rises; the lamps take four to come on one by one and
// three and a half to go out. Keep DUSK_MS, LAMPS_OUT_MS and DAWN_MS of the site's theme.ts in step.
export const DUSK_SHARE = 0.42;   // of the line; the rest belongs to the lamps
export const NIGHTFALL_SECONDS = 7.4;
export const DAYBREAK_SECONDS = 6.4;

export function duskStages(mix: number): { shade: number; lit: number } {
  const t = clamp01(mix / DUSK_SHARE);
  // The shaders ease this themselves (smoothstep(0.0, 0.85, uMix)), so it is close to a straight line that ends at 1.
  return { shade: 0.85 * t + 0.15 * t ** 4, lit: clamp01((mix - DUSK_SHARE) / (1 - DUSK_SHARE)) };
}

export function lampGlow(mix: number, phase: number, height01: number): number {
  const threshold = 0.15 + 0.6 * height01 + 0.1 * phase;
  if (mix <= threshold) return 0;
  return clamp01((mix - threshold) / LAMP_RAMP);
}
