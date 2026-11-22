export const GLINT_WIDTH = 0.22;

const PERIOD = 16;
const AZIMUTH_RANGE = (130 * Math.PI) / 180;
const TURN_SHIFT = 0.6;
const FIXED_PHASE = 0.25;

function wrap(v: number): number {
  return ((((v + 1) % 2) + 2) % 2) - 1;
}

// Position of the glint band along its axis, in -1..1.
export function glintPosition(time: number, azimuth: number, reducedMotion: boolean): number {
  const phase = reducedMotion ? FIXED_PHASE : (((time / PERIOD) % 1) + 1) % 1;
  const sweep = -Math.cos(2 * Math.PI * phase);
  return wrap(sweep + (TURN_SHIFT * azimuth) / AZIMUTH_RANGE);
}

// Full strength by day, fading to nothing at mix 0.5 and staying off at night.
export function glintStrength(mix: number): number {
  return Math.min(1, Math.max(0, 1 - mix / 0.5));
}
