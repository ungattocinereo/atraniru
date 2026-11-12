// Frame arithmetic of the pre-rendered Atrani figure: which two frames to show for a fractional turn position, where a
// button press or a drag leads, and how the files are named. No DOM here — the page script and the tests share it.

/** File stem of a frame (or of the poster when `index` is null). */
export function frameName(theme, variant, index = null) {
  return index === null ? `${theme}-${variant}-poster` : `${theme}-${variant}-${String(index).padStart(2, '0')}`;
}

export function clampPosition(position, frames) {
  return Math.min(frames - 1, Math.max(0, position));
}

/** The frame underneath, the frame fading in over it, and how far (0 … 1). */
export function layers(position, frames) {
  const p = clampPosition(position, frames), base = Math.min(frames - 1, Math.floor(p + 1e-6)), mix = p - base;
  return mix < 1e-3 ? { base, top: base, mix: 0 } : { base, top: Math.min(frames - 1, base + 1), mix };
}

/** A button press turns by `step` frames from the nearest whole frame, stopping at the ends. */
export function stepTarget(position, dir, frames, step = 3) {
  return clampPosition(Math.round(position) + dir * step, frames);
}

/** −1 at the first frame, 1 at the last, else 0 — the button on that side is switched off. */
export function atEnd(position, frames) {
  if (position <= 1e-3) return -1;
  if (position >= frames - 1 - 1e-3) return 1;
  return 0;
}

/**
 * Dragging the figure: a drag across the whole viewport passes `sweep` frames. Dragging right turns the town to the
 * right, i.e. moves the camera to the left (towards lower frame indices).
 */
export function dragPosition(start, dx, width, frames, sweep = 9) {
  return clampPosition(start - (dx / Math.max(width, 1)) * sweep, frames);
}

/** Moves `position` towards `target` at `speed` frames per second. */
export function approach(position, target, dt, speed = 14) {
  const d = target - position, step = speed * dt;
  return Math.abs(d) <= step ? target : position + Math.sign(d) * step;
}
