// World data for the life layer (Blender world coordinates, metres, Z up; sea z = 0, beach sand z ~ 3.1).
// FALLBACK constants picked by hand on the town geometry (life-test.html click-to-pick); `life.json` of the bake overrides
// what it provides (see adapt()). Camera: eye ~ (376,-1479,581) looking north-north-west; screen right ~ +X.
export const FALLBACK = {
  sandZ: 3.1,
  // SS163 east-bound centre line [x,y,z,covered]: far-left cliff road, tunnel, arcade deck, round the church, north
  // (hand-picked; life.json replaces the two ends and the ramp, the middle stays hand-made: the bake does not export it)
  road: { halfWidth: 3.5, pts: [
    [-186, -215, 20.4, 0], [-184, -200, 20.5, 0], [-178, -186, 20.0, 0], [-170, -165, 17.2, 0], [-150, -150, 17.0, 0], [-136, -145, 17.8, 0], [-122, -140, 17.5, 0],
    [-110, -128, 17.2, 0], [-99, -120, 17.0, 0], [-88, -106, 16.2, 0], [-78, -98, 13.5, 0],
    ] },
  gap: [
    [-75, -96, 12.7, 1], [-68, -80, 13.0, 1], [-62, -58, 13.2, 1], [-52, -34, 13.4, 1], [-40, -12, 13.5, 1], [-32, 1, 13.6, 0],
    [-25, 6, 13.6, 0], [-10, 7, 13.6, 0], [10, 7, 13.6, 0], [30, 6, 13.6, 0], [42, 2, 13.7, 0], [50, -6, 14.0, 0], [60, -11, 14.3, 0], [72, -7, 14.3, 0],
    [83, 5, 14.3, 0], [92, 17, 14.5, 0], [99, 32, 15.2, 0], [101, 60, 16.0, 0], [103, 90, 16.6, 0], [106, 113, 17.0, 0],
  ],
  ramp: null,
  // fallback ramp (SS163 west at (-128,-141,18) down to the arcade at (-28,-15,3.1))
  rampFallback: [[-128, -141, 18, 0], [-116, -131, 17.6, 0], [-104, -118, 16.8, 0], [-92, -104, 14.5, 0], [-80, -90, 11.5, 0], [-70, -76, 8.5, 0], [-60, -60, 5.5, 0], [-48, -42, 3.6, 0], [-36, -26, 3.2, 0], [-28, -15, 3.1, 0]],
  // shoreline, west -> east (sand edge); sand lies to the north (+y)
  shore: [[-46, -52], [-36, -54], [-24, -57], [-12, -60], [4, -64], [12, -70], [17, -68], [21, -60], [28, -46], [38, -42], [55, -37], [72, -27], [88, -17], [104, -2]],
  shoreStrength: [0.5, 0.8, 1, 1, 1, 1, 1, 1, 1, 0.9, 0.75, 0.5, 0.35, 0.3],
  breakwater: [[-87, -174, 1], [-69, -169, 1], [-42, -162, 1], [-21, -159, 1], [2, -149, 1]],
  perch: [[-66, -168.5, 1.5], [-33, -160.5, 1.6]],
  umbrellaBox: [3, -38, 42, -12],
  mooredBoats: [[115, -98], [-60, -140], [72, -148], [150, -128], [10, -137]],
  boatCross: [[230, -150], [-150, -215]],
  swimmers: [[7, -71], [57, -44], [90, -26], [-20, -66]],
  seaRect: [-300, -460, 360, -34],
};

// accepts several plausible shapes; anything unknown keeps the fallback
export function adapt(life) {
  const d = JSON.parse(JSON.stringify(FALLBACK));
  d.road.pts = d.road.pts.concat(d.gap); d.ramp = { halfWidth: 3, pts: d.rampFallback };
  if (!life || typeof life !== 'object') return d;
  try {
    const pick = (o, ...keys) => { for (const k of keys) if (o && o[k]) return o[k]; return null; };
    const roads = life.roads;
    if (Array.isArray(roads)) {
      const by = n => roads.find(r => r.name === n);
      const w = by('ss163_west'), e = by('ss163_east'), l = by('lower_road');
      if (w && w.points && w.points.length > 3 && e && e.points && e.points.length > 3) {
        const cov = new Set(); (w.covered || []).forEach(([i0, i1]) => { for (let i = i0; i <= i1; i++) cov.add(i); });
        const west = w.points.map((p, i) => [p[0], p[1], p[2], cov.has(i) ? 1 : 0]).reverse();
        const gap = d.gap.slice(1, -1);
        const ecov = new Set(); (e.covered || []).forEach(([i0, i1]) => { for (let i = i0; i <= i1; i++) ecov.add(i); });
        const east = e.points.map((p, i) => [p[0], p[1], p[2], ecov.has(i) ? 1 : 0]);
        d.road = { halfWidth: w.half_width || 3.5, pts: west.concat(gap, east) };
      }
      if (l && l.points && l.points.length > 3) d.ramp = { halfWidth: l.half_width || 3, pts: l.points.map(p => [p[0], p[1], p[2], 0]) };
    }
    const sh = pick(life, 'shoreline', 'shore');
    if (sh && sh.length > 3) { d.shore = sh.map(p => [p[0], p[1]]); d.shoreStrength = sh.map(() => 1); }
    const bw = pick(life, 'breakwater'); if (bw && bw.length > 1) d.breakwater = bw.map(p => [p[0], p[1], p[2] || 1]);
  } catch (e) { console.warn('life.json not understood, using fallback', e); }
  return d;
}
