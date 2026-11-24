// ---------------------------------------------------------------------------------------------
// Sea traffic schedules

// A vessel that goes along a path and back, with dwell time (hidden) at both ends and optional stops.
export type Shuttle = { length: number; speed: number; dwell: number; stops: Array<{ s: number; dur: number }>; cycle: number; legs: Array<{ t0: number; t1: number; s0: number; s1: number; easeIn: boolean; easeOut: boolean }> };
export type ShuttleState = { s: number; dir: 1 | -1; visible: boolean; moving: boolean };

export function createShuttle(length: number, speed: number, dwell: number, stops: Array<{ s: number; dur: number }> = []): Shuttle {
  const sorted = stops.slice().sort((a, b) => a.s - b.s);
  const marks = [0, ...sorted.map(s => s.s), length];
  const out: Shuttle['legs'] = [];
  let t = dwell;
  for (let i = 0; i < marks.length - 1; i++) {
    const easeIn = i > 0, easeOut = i < marks.length - 2;
    const dur = ((marks[i + 1] - marks[i]) / speed) * (1 + (easeIn ? 0.25 : 0) + (easeOut ? 0.25 : 0));
    out.push({ t0: t, t1: t + dur, s0: marks[i], s1: marks[i + 1], easeIn, easeOut });
    t += dur;
    if (i < marks.length - 2) t += sorted[i].dur;
  }
  t += dwell;
  const legs = out.slice();
  // Back: the same legs in reverse, the same stops.
  for (let i = out.length - 1; i >= 0; i--) {
    const l = out[i];
    const dur = l.t1 - l.t0;
    legs.push({ t0: t, t1: t + dur, s0: l.s1, s1: l.s0, easeIn: l.easeOut, easeOut: l.easeIn });
    t += dur;
    if (i > 0) t += sorted[i - 1].dur;
  }
  return { length, speed, dwell, stops: sorted, cycle: t + dwell, legs };
}

const ease = (u: number, a: boolean, b: boolean) => {
  if (a && b) return u * u * (3 - 2 * u);
  if (a) return u * u;
  if (b) return 1 - (1 - u) * (1 - u);
  return u;
};

export function shuttleAt(sh: Shuttle, t: number): ShuttleState {
  const tt = ((t % sh.cycle) + sh.cycle) % sh.cycle;
  const outbound = sh.legs.length / 2;
  for (let i = 0; i < sh.legs.length; i++) {
    const l = sh.legs[i];
    if (tt >= l.t0 && tt < l.t1) {
      const u = (tt - l.t0) / (l.t1 - l.t0);
      return { s: l.s0 + (l.s1 - l.s0) * ease(u, l.easeIn, l.easeOut), dir: i < outbound ? 1 : -1, visible: true, moving: true };
    }
  }
  // Between legs: stopped on the way, or dwelling at an end.
  let last: ShuttleState = { s: 0, dir: 1, visible: false, moving: false };
  for (let i = 0; i < sh.legs.length; i++) {
    const l = sh.legs[i];
    if (tt >= l.t1) {
      const atEnd = l.s1 === 0 || l.s1 === sh.length;
      last = { s: l.s1, dir: i < outbound ? 1 : -1, visible: !atEnd, moving: false };
    }
  }
  if (tt < sh.legs[0].t0) last = { s: 0, dir: 1, visible: false, moving: false };
  return last;
}
