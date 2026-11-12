// Night: the approximate Christmas illumination, entirely from data/atrani-geo/night-lights.json. Every entry becomes
// a real light (spot washes on the fronts, a point light in each vault, lanterns) or an emissive bulb, and the path
// tracer does the rest: coloured walls, spill on the sand, streaks on the water.
import * as THREE from 'three/webgpu';
import rig from '../../../data/atrani-geo/night-lights.json';
import { Builder, hex, centroid } from './kit.js';
import { SEA } from './house.js';
import { FRONT, LEVEL } from './town.js';

/** Base strengths, candela-like, tuned so that intensity 1 in the JSON looks right at exposure 1. */
const K = { wash: 520, arch: 150, lamp: 60, church: 900, wall: 420 };

export async function applyNight(scene, materials, town) {
  const lights = new THREE.Group();
  lights.name = 'night-lights';
  const spot = (color, intensity, from, to, angle = 0.75, penumbra = 0.8) => {
    const l = new THREE.SpotLight(color, intensity, 0, angle, penumbra, 2);
    l.position.set(...from); l.target.position.set(...to);
    lights.add(l, l.target);
    return l;
  };
  const point = (color, intensity, at) => { const l = new THREE.PointLight(color, intensity, 0, 2); l.position.set(...at); lights.add(l); return l; };

  // Sky, moon, glow of the materials.
  const moonAz = rig.moon.azimuthDeg * Math.PI / 180, moonEl = rig.moon.elevationDeg * Math.PI / 180;
  const moon = new THREE.DirectionalLight(rig.moon.color, rig.moon.intensity);
  moon.position.set(50 + Math.sin(moonAz) * Math.cos(moonEl) * 400, Math.sin(moonEl) * 400, 20 - Math.cos(moonAz) * Math.cos(moonEl) * 400);
  moon.target.position.set(50, 0, 20);
  lights.add(moon, moon.target);
  materials.glassLit.emissive.set(rig.windows.color); materials.glassLit.emissiveIntensity = rig.windows.intensity;
  materials.lamp.emissive.set(rig.lamps.color); materials.lamp.emissiveIntensity = 14 * rig.lamps.intensity;
  materials.bulb.emissive.set(rig.garlands.arches.color); materials.bulb.emissiveIntensity = 22 * rig.garlands.arches.intensity;
  materials.star.emissive.set(rig.star.color); materials.star.emissiveIntensity = 9 * rig.star.intensity;

  // Lanterns of the road.
  for (const [x, y, z] of town.viaduct.lamps) point(rig.lamps.color, K.lamp * rig.lamps.intensity, [x, y - 0.05, z]);

  // One coloured light inside every vault.
  let west = 0;
  for (const arch of town.viaduct.arches) {
    const entry = { ...rig.arches.default, ...(arch.n !== undefined ? rig.arches.main[arch.n] : rig.arches.west[west++]) };
    const [x, y, z] = arch.center;
    point(entry.color, K.arch * (entry.intensity ?? 1) * (arch.rocky ? 1.6 : 1), [x - arch.normal[0] * 1.2, y - 1.2, z - arch.normal[1] * 1.2]);
  }
  for (const w of rig.wall ?? []) spot(w.color, K.wall * (w.intensity ?? 1), [w.at[0] + SEA[0] * 9, 3.2, w.at[1] + SEA[1] * 9], [w.at[0], 8, w.at[1]], 0.9);

  // Washes: a projector on the terrace in front of each house, looking up its sea front.
  for (const spec of town.houses) {
    const entry = { ...rig.facades.default, ...(rig.facades.byHouse[`${spec.id}.${spec.unit}`] ?? {}) };
    if (!entry.intensity) continue;
    const c = centroid(spec.ring), r = Math.max(...spec.ring.map(p => (p[0] - c[0]) * SEA[0] + (p[1] - c[1]) * SEA[1]));
    const h = spec.top - spec.base;
    spot(entry.color, K.wash * entry.intensity * (h / 11) ** 1.2, [c[0] + SEA[0] * (r + 6.5), spec.base + 1.0, c[1] + SEA[1] * (r + 6.5)], [c[0] + SEA[0] * r, spec.base + h * 0.7, c[1] + SEA[1] * r], 0.95);
  }

  // The church: violet drum and nave, warm domes and campanile, warm bastion.
  const ch = town.church, F = ch.floor, c = rig.church;
  const out = (p, d, y) => [p[0] + SEA[0] * d, y, p[1] + SEA[1] * d];
  spot(c.drum.color, K.church * c.drum.intensity, out(ch.drum, ch.drumRadius + 9, F - 7), [ch.drum[0], F + 6, ch.drum[1]], 0.8);
  spot(c.drum.color, K.church * c.drum.intensity * 0.6, [ch.drum[0] + 16, F - 5, ch.drum[1] - 4], [ch.drum[0], F + 6, ch.drum[1]], 0.8);
  { const n = ch.at(-12, 6); spot(c.nave.color, K.church * c.nave.intensity, out(n, 14, F - 4), [n[0], F + 6, n[1]], 0.9); }
  spot(c.domes.color, K.church * c.domes.intensity * 0.5, out(ch.dome, 13, F + 11.5), [ch.dome[0], F + 17, ch.dome[1]], 0.55);
  spot(c.campanile.color, K.church * c.campanile.intensity, out(ch.tower, 16, F + 10.5), [ch.tower[0], F + 21, ch.tower[1]], 0.42);
  point(c.campanile.color, 40 * c.campanile.intensity, [ch.tower[0], F + 14.4, ch.tower[1]]);
  spot(c.bastion.color, K.church * c.bastion.intensity * 0.7, out(ch.drum, 20, 13), [ch.drum[0] - 6, F - 8, ch.drum[1] + 6], 1.0);

  // Garlands: warm bulbs around every arch and along the parapet; a comet star above the arcade.
  const B = new Builder();
  const bulb = (x, y, z, r = 0.07, mat = 'bulb') => B.geo(mat, new THREE.IcosahedronGeometry(r, 0), new THREE.Matrix4().makeTranslation(x, y, z));
  const frame = town.frame;
  for (const arch of town.viaduct.arches) {
    const R = arch.r + 0.25, n = Math.round(Math.PI * R / rig.garlands.arches.spacing);
    for (let i = 0; i <= n; i++) { const a = Math.PI * i / n; bulb(...frame.world(arch.s + Math.cos(a) * R, arch.spring + Math.sin(a) * R, FRONT + 0.16)); }
    for (let y = arch.ground + 0.4; y < arch.spring; y += rig.garlands.arches.spacing) for (const side of [-R, R]) bulb(...frame.world(arch.s + side, y, FRONT + 0.16));
  }
  for (let s = 0.5; s < frame.length; s += rig.garlands.parapet.spacing) bulb(...frame.world(s, LEVEL.deck + 0.36, FRONT + 0.26), 0.055);
  {
    const [sx, sz] = rig.star.near, y = rig.star.height, t = [SEA[1], -SEA[0]];
    const P = (a, b) => [sx + t[0] * a, y + b, sz + t[1] * a];
    for (let k = 0; k < 8; k++) { const a0 = k * Math.PI / 4, a1 = a0 + Math.PI / 8, a2 = a0 - Math.PI / 8, R = k % 2 ? 0.9 : 1.9; B.tri('star', P(0, 0), P(Math.cos(a2) * 0.45, Math.sin(a2) * 0.45), P(Math.cos(a0) * R, Math.sin(a0) * R)); B.tri('star', P(0, 0), P(Math.cos(a0) * R, Math.sin(a0) * R), P(Math.cos(a1) * 0.45, Math.sin(a1) * 0.45)); }
    // Tail of the comet.
    for (let i = 0; i < 26; i++) for (const up of [-1, 0, 1]) bulb(...P(-2 - i * 0.5, 0.3 + i * 0.07 * (1 + up * 0.6) + up * i * 0.05), 0.06, 'star');
  }
  for (const mesh of B.meshes(materials)) lights.add(mesh);
  scene.add(lights);
  let count = 0; lights.traverse(o => { if (o.isLight) count++; });
  return { lights: count, exposure: rig.exposure, sky: rig.sky };
}

export const NIGHT = rig;
void hex;
