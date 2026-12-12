import * as THREE from 'three';
import type { Site } from './fireworks';
import type { SceneContext } from './scene';

// Burst radius as a fraction of the canvas height (the brief asks for about 12-18 %).
export const RADIUS_FRAC = 0.13;
// Fix round 1: where the sky band above the skyline is thinner than a burst the volley goes over the water side instead
// (right half of the frame, over the bay and the beach front, below the church), a little larger.
export const RADIUS_FRAC_WATER = 0.1;
export function createFireworksPlacement(ctx: SceneContext, barge: Pick<Site, 'x' | 'z'>) {
  const focus = new THREE.Vector3(...ctx.manifest.focus);
  const ray = new THREE.Vector3();
  const corner = new THREE.Vector3();
  // Core box of the town (houses, church, waterfront): its projection gives the skyline.
  const TOWN_MIN = [-120, 0, -140], TOWN_MAX = [115, 85, 75];
  // The sky as the camera sees it now: a band between the skyline and the top of the canvas, inset
  // by one burst radius from the edges and from the control buttons. a, b in 0..1 pick the spot.
  const place = (a: number, b: number) => {
    const cam = ctx.camera;
    cam.updateMatrixWorld();
    const w = ctx.canvas.clientWidth || 1, h = ctx.canvas.clientHeight || 1;
    // Depth of the burst: 80 % of the way from the camera to what it looks at (the pivot follows the travel and the zoom).
    const dist = (ctx.view.distance || cam.position.distanceTo(focus)) * 0.8;
    if (ctx.painted) {
      // On the watercolour sheet the open wash beside the bell tower is the place for a burst. Where the tower stands too
      // far to the right for that, the bursts open over the roofs. They are beyond the town, so the houses stay in front.
      const beyond = dist * 1.5, aspect = w / h;
      corner.set(85.6, 60, -35.4).project(cam);
      const beside = (corner.x + 1) / 2 + 0.1, wide = aspect > 1 && 0.92 - beside > 0.16;
      const size = wide ? 0.13 : 0.1 * Math.min(1, Math.max(0.62, aspect));
      const u = wide ? beside + 0.02 + a * (0.92 - beside - 0.02) : 0.24 + a * 0.52, v = wide ? 0.17 + b * 0.27 : 0.14 + b * 0.12;
      ray.set(u * 2 - 1, 1 - 2 * v, 0.5).unproject(cam).sub(cam.position).normalize().multiplyScalar(beyond).add(cam.position);
      return { x: ray.x, y: ray.y, z: ray.z, R: size * 2 * Math.tan((cam.fov * Math.PI) / 360) * beyond };
    }
    // Skyline first: the smallest v of the town box corners (v grows downward).
    let sky = 1;
    for (const x of [TOWN_MIN[0], TOWN_MAX[0]]) for (const y of [TOWN_MIN[1], TOWN_MAX[1]]) for (const z of [TOWN_MIN[2], TOWN_MAX[2]]) {
      corner.set(x, y, z).project(cam);
      sky = Math.min(sky, (1 - corner.y) / 2);
    }
    const overWater = sky - 0.02 - (RADIUS_FRAC + 0.02) < 2 * RADIUS_FRAC; // the band is thinner than a burst diameter
    const frac = overWater ? RADIUS_FRAC_WATER : RADIUS_FRAC;
    const R = frac * 2 * Math.tan((cam.fov * Math.PI) / 360) * dist;
    // Keep clear of the visual margin even for the shorter bay bursts.
    const rU = (0.16 * h) / w;
    const uMin = rU + 0.02, uMax = 1 - rU - 0.02;
    let u: number, v: number;
    if (overWater) {
      const launch = corner.set(barge.x, ctx.manifest.seaLevel + 2.6, barge.z).project(cam);
      const launchU = (launch.x + 1) / 2, launchV = (1 - launch.y) / 2;
      // Keep the bursts low over the bay; leave enough room for the rockets to rise from the barge.
      const centre = THREE.MathUtils.clamp(launchU, 0.58, uMax - 0.07);
      u = THREE.MathUtils.clamp(centre + (a - 0.5) * 0.2, Math.max(uMin, 0.48), uMax);
      const top = THREE.MathUtils.clamp(launchV - 0.17, 0.555, 0.73);
      const bottom = Math.max(top, Math.min(0.81, launchV - 0.09));
      v = THREE.MathUtils.lerp(top, bottom, b);
    } else {
      const vMin = RADIUS_FRAC + 0.02;
      const vMax = Math.min(0.43, Math.max(vMin + 0.06, sky + 0.02));
      u = uMin + a * (uMax - uMin);
      v = vMin + b * (vMax - vMin);
    }
    ray.set(u * 2 - 1, 1 - 2 * v, 0.5).unproject(cam).sub(cam.position).normalize();
    return { x: cam.position.x + ray.x * dist, y: cam.position.y + ray.y * dist, z: cam.position.z + ray.z * dist, R };
  };
  // Try low routes over the bay first, then paths around the outer edge of the projected town.
  const cv = new THREE.Vector3();
  const proj = (x: number, y: number, z: number): [number, number] => {
    cv.set(x, y, z).project(ctx.camera);
    return [(cv.x + 1) / 2, (1 - cv.y) / 2];
  };
  const hullOf = (pts: Array<[number, number]>) => {
    const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo: Array<[number, number]> = [], up: Array<[number, number]> = [];
    for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
    for (const q of p.slice().reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  };
  const inside = (h: Array<[number, number]>, pt: [number, number]) => {
    for (let i = 0; i < h.length; i++) {
      const a = h[i], b = h[(i + 1) % h.length];
      if ((b[0] - a[0]) * (pt[1] - a[1]) - (b[1] - a[1]) * (pt[0] - a[0]) < 0) return false;
    }
    return true;
  };
  const rocketPath = (from: Site, to: Site) => {
    const cam = ctx.camera;
    cam.updateMatrixWorld();
    const pts: Array<[number, number]> = [];
    // The block the rocket must not cross on screen: the town, the church and the bell tower (not the beach and the bay).
    // Style C retune: the frame now holds the whole town, so the back of the block (z -140, the houses up the
    // valley) is only taken up to 40 m: otherwise its top edge lies above every burst and no path exists.
    for (const x of [-125, 104]) for (const z of [-140, 22]) for (const y of [0, z < 0 ? 40 : 74]) pts.push(proj(x, y, z));
    let hull = hullOf(pts);
    // The hull is counter-clockwise in (u, v-down) space or the opposite: normalise the winding, then inflate a little.
    let area = 0;
    for (let i = 0; i < hull.length; i++) { const a = hull[i], b = hull[(i + 1) % hull.length]; area += a[0] * b[1] - b[0] * a[1]; }
    if (area < 0) hull = hull.reverse();
    const cx = hull.reduce((t, p) => t + p[0], 0) / hull.length, cy = hull.reduce((t, p) => t + p[1], 0) / hull.length;
    hull = hull.map(p => [cx + (p[0] - cx) * 1.05, cy + (p[1] - cy) * 1.05] as [number, number]);
    const uMaxHull = Math.max(...hull.map(p => p[0])), vTopHull = Math.min(...hull.map(p => p[1]));
    const L = proj(from.x, from.y, from.z), B = proj(to.x, to.y, to.z);
    if (B[1] > L[1] - 0.055 || to.y < from.y + 5) return undefined;
    const dL = cam.position.distanceTo(cv.set(from.x, from.y, from.z)), dB = cam.position.distanceTo(cv.set(to.x, to.y, to.z));
    const ray = new THREE.Vector3();
    // Candidates: the control point goes right of the town block and above its top, at a few distances.
    const midU = (L[0] + B[0]) / 2;
    const midV = (L[1] + B[1]) / 2;
    const tries: Array<[number, number]> = [
      [midU, midV], [midU + 0.035, midV + 0.025], [midU - 0.035, midV + 0.025],
      [midU, midV + 0.07],
    ];
    for (const lift of [0.04, 0.1, 0.18]) for (const push of [0.03, 0.08, 0.15, 0.25, 0.4]) {
      tries.push([Math.max(uMaxHull + push, L[0] + 0.02, B[0]), Math.min(B[1], vTopHull) - lift]);
    }
    for (const C of tries) {
      const S = (f: number): [number, number] => {
        const a = (1 - f) * (1 - f), b = 2 * f * (1 - f), c = f * f;
        return [a * L[0] + b * C[0] + c * B[0], a * L[1] + b * C[1] + c * B[1]];
      };
      let ok = true;
      for (let i = 1; i <= 24 && ok; i++) {
        const f = i / 25, sp = S(f);
        if (f > 0.15 && (sp[0] > 1.03 || sp[0] < -0.02 || sp[1] < -0.03)) ok = false;
        if (f > 0.1 && f < 0.93 && inside(hull, sp)) ok = false;
      }
      if (!ok) continue;
      return (f: number, out: number[]) => {
        const sp = S(f);
        ray.set(sp[0] * 2 - 1, 1 - 2 * sp[1], 0.5).unproject(cam).sub(cam.position).normalize();
        const d = dL + (dB - dL) * f;
        out[0] = cam.position.x + ray.x * d; out[1] = cam.position.y + ray.y * d; out[2] = cam.position.z + ray.z * d;
        return out;
      };
    }
    return undefined;
  };
  // Five launch sites across the town, rooted on the model even as the camera turns.
  const rooftops = [[-43, 9], [-27, -18], [-9, 2], [12, -16], [32, -8]];
  function smokeOrigin(index: number): Site {
    const [x, z] = rooftops[index % rooftops.length];
    return { x, z, y: ctx.surface.top(x, z) ?? ctx.manifest.focus[1] };
  }
  return { place, rocketPath, smokeOrigin };
}
