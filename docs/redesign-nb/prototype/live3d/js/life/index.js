// Life layer for the live 3D hero (day). create(ctx) -> { update(time, dt), setQuality(level), setVisible(k), dispose() }
// Draw calls: sprites 1 (gulls, cars, people, swimmers, boats, wake), foam 1, light bands 1, cloud 1 = 4.
import { buildAtlas } from './atlas.js';
import { SpritePool } from './sprites.js';
import { adapt } from './data.js';
import { Gulls } from './gulls.js';
import { Cars } from './cars.js';
import { Beach } from './beach.js';
import { Boats } from './boats.js';
import { Water } from './water.js';
import { Cloud } from './cloud.js';

const COUNTS = {
  desktop: { gulls: 8, near: 4, perch: 2, cars: 9, walkers: 14, swim: 4, child: 1, moored: 3, cross: 1, cloud2: 1, bands: 1 },
  tablet:  { gulls: 6, near: 3, perch: 2, cars: 7, walkers: 10, swim: 3, child: 1, moored: 3, cross: 1, cloud2: 0, bands: 1 },
  phone:   { gulls: 2, near: 2, perch: 1, cars: 3, walkers: 5, swim: 2, child: 0, moored: 1, cross: 1, cloud2: 0, bands: 0 },
  low:     { gulls: 2, near: 1, perch: 0, cars: 2, walkers: 3, swim: 1, child: 0, moored: 1, cross: 0, cloud2: 0, bands: 0 },
};

export async function create(ctx) {
  const { THREE, scene, camera, tier } = ctx;
  // the foreground gulls hover 100-300 m from the eye; the view camera's near plane is 300 m in the manifest, so pull it in
  // (only near/far terms of the projection change, the lens shift stays) and put it back on dispose
  const nearOld = camera.near;
  function setNear(n) {
    const e = camera.projectionMatrix.elements, f = camera.far; camera.near = n;
    e[10] = -(f + n) / (f - n); e[14] = -2 * f * n / (f - n); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }
  if (camera.near > 60) setNear(60);
  const data = adapt(ctx.life);
  const atlas = buildAtlas(THREE);
  const pool = new SpritePool(THREE, atlas, 128);
  const gulls = new Gulls(pool, atlas.cells, data, 8, 2, [0, 3, 5, 6, 2, 7, 8, 9]);
  const cars = new Cars(pool, atlas.cells, data);
  const beach = new Beach(pool, atlas.cells, data);
  const boats = new Boats(pool, atlas.cells, data);
  const water = new Water(THREE, data, {});
  const cloud = new Cloud(THREE, camera, { second: true });
  scene.add(water.bands, water.foam, pool.mesh, cloud.pool.mesh);

  // per-frame camera basis, reused (no allocation in update)
  const cam = { ex: 0, ey: 0, ez: 0, p0: 1, p5: 1, p8: 0, p9: 0, hw: 700, z07: 1, az: 0, rx: 1, ry: 0, rz: 0, ux: 0, uy: 0, uz: 1, fx: 0, fy: 1, fz: 0 };

  function setQuality(l) {
    // the viewer passes quality levels (high / medium / low); map them onto the count tables by device tier
    const base = tier === 'phone' || tier === 'tablet' || tier === 'low' ? tier : 'desktop';
    if (l === 'high') l = base; else if (l === 'medium') l = base === 'desktop' ? 'tablet' : base;
    if (!COUNTS[l]) l = base;
    const c = COUNTS[l];
    gulls.setCount(c.gulls, c.perch); gulls.setNear(c.near, l === 'phone' || l === 'low'); cars.setCount(c.cars);
    beach.setCount(c.walkers, c.swim, c.child); boats.setCount(c.moored, c.cross);
    cloud.on[1] = c.cloud2; if (l === 'phone' || l === 'low') cloud.setLayout(0.07, 0.7); else cloud.setLayout(0.16, 0.46); water.setBands(!!c.bands);
  }
  setQuality(tier || 'desktop');

  function update(time, dt) {
    const e = camera.matrixWorld.elements;
    cam.rx = e[0]; cam.ry = e[1]; cam.rz = e[2]; cam.ux = e[4]; cam.uy = e[5]; cam.uz = e[6];
    cam.fx = -e[8]; cam.fy = -e[9]; cam.fz = -e[10];
    cam.ex = e[12]; cam.ey = e[13]; cam.ez = e[14];
    const pe = camera.projectionMatrix.elements; cam.p0 = pe[0]; cam.p5 = pe[5]; cam.p8 = pe[8]; cam.p9 = pe[9];
    cam.hw = (ctx.renderer.domElement.clientWidth || 1000) * 0.5;
    cam.az = ctx.getAz ? ctx.getAz() : 0; cam.z07 = Math.pow(Math.max(0.5, ctx.getZoom ? ctx.getZoom() : 1), 0.7);
    gulls.update(time, cam); cars.update(time, cam); beach.update(time, cam); boats.update(time, cam);
    pool.flush();
    water.update(time);
    cloud.update(time, ctx);
  }
  function setVisible(k) { k = Math.max(0, Math.min(1, k)); pool.uniforms.uVis.value = k; water.setVisible(k); cloud.setVisible(k); }
  function dispose() {
    if (camera.near !== nearOld) setNear(nearOld);
    scene.remove(water.bands, water.foam, pool.mesh, cloud.pool.mesh);
    pool.dispose(); water.dispose(); cloud.dispose(); atlas.tex.dispose();
  }
  return { update, setQuality, setVisible, dispose, debug: { data, atlas, pool, gulls, cars, beach, boats, water, cloud } };
}
