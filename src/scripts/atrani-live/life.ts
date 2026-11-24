import * as T from 'three';
import { Buf, Builder, rgb, mul, rng, type RGB, SIDES, PY } from './build';
import { BRIDGE, roadAt, roadY, roadEnd, coastZ } from './plan';
import { bulbs as bulbMaterial, prop } from './materials';
import { bumperZ, car, laundry, promenade, wheel, wheelOffsets, wheelRadius, type CarModel } from './waterfront-life';
import type { Lamp } from './town';

const dummy = new T.Object3D();

function meshFrom(build: (B: Builder, buf: Buf) => void) {
  const buf = new Buf();
  build(new Builder(), buf);
  return buf.geometry();
}

/** Small open boat, bow towards +z. */
function boatGeometry(cabin: boolean) {
  return meshFrom((B, buf) => {
    const hull = rgb('#f2efe8'), inside = rgb('#b9a27f'), stripe = rgb('#ffffff');
    const outline: [number, number][] = [[0, 1.05], [0.3, 0.55], [0.36, -0.1], [0.33, -0.85], [-0.33, -0.85], [-0.36, -0.1], [-0.3, 0.55]];
    for (let i = 0; i < outline.length; i++) {
      const [x0, z0] = outline[i], [x1, z1] = outline[(i + 1) % outline.length];
      B.quad(buf, [x0 * 0.82, -0.08, z0 * 0.9], [x1 * 0.82, -0.08, z1 * 0.9], [x1, 0.24, z1], [x0, 0.24, z0], mul(hull, 0.8), mul(hull, 0.8), stripe, stripe);
      B.tri(buf, [0, 0.16, 0], [x0 * 0.86, 0.16, z0 * 0.9], [x1 * 0.86, 0.16, z1 * 0.9], inside);
      B.quad(buf, [x0 * 0.86, 0.24, z0 * 0.9], [x0, 0.24, z0], [x1, 0.24, z1], [x1 * 0.86, 0.24, z1 * 0.9], hull);
    }
    if (cabin) {
      B.box(buf, 0, 0.36, -0.1, 0.5, 0.3, 0.7, hull, SIDES | PY);
      B.box(buf, 0, 0.42, 0.262, 0.44, 0.14, 0.02, [0.04, 0.06, 0.08]);
    } else {
      B.box(buf, 0, 0.2, -0.3, 0.6, 0.04, 0.14, rgb('#8a6f55'));
      B.box(buf, 0, 0.2, 0.3, 0.5, 0.04, 0.14, rgb('#8a6f55'));
    }
  });
}

export type Life = ReturnType<typeof life>;

export function life(lampList: Lamp[], garlands: [number, number, number][][], water: { uBoat: { value: T.Vector4 } }, mobile: boolean, clotheslines: T.Matrix4[]) {
  const rand = rng(77);
  const group = new T.Group();
  const lit = prop(0.8), litColoured = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.1 });
  // --- Boats at their moorings and one crossing the bay ---------------------------------------
  const mooredCount = mobile ? 5 : 8;
  const moored = new T.InstancedMesh(boatGeometry(false), litColoured, mooredCount);
  const moorings = Array.from({ length: mooredCount }, (_, i) => {
    const x = 3 + i / (mooredCount - 1) * 33 + rand() * 1.25;
    return { x, z: coastZ(x) + 7.5 + rand() * 2, turn: rand() * 6.28, phase: rand() * 6.28 };
  });
  const paint = [rgb('#ffffff'), rgb('#dbe9f2'), rgb('#f6e3c4'), rgb('#f2c9c0'), rgb('#ffffff'), rgb('#cfe6da'), rgb('#ffffff'), rgb('#8fc3e0'), rgb('#f3d98a')];
  moorings.forEach((_, i) => moored.setColorAt(i, new T.Color().setRGB(...paint[i % paint.length])));
  const launch = new T.Mesh(boatGeometry(true), litColoured);
  launch.scale.setScalar(1.45);
  group.add(moored, launch);

  // --- Swimmers and the buoy line of the bathing zone -----------------------------------------
  const swimmerCount = mobile ? 12 : 22;
  const swimmers = new T.InstancedMesh(new T.SphereGeometry(0.075, 6, 5), lit, swimmerCount);
  const swim = Array.from({ length: swimmerCount }, () => {
    const x = -.5 + rand() * 18;
    return { x, z: coastZ(x) + 0.8 + rand() * 5.5, phase: rand() * 6.28, drift: 0.2 + rand() * 0.5 };
  });
  const skin = ['#d9a17c', '#c68a62', '#3a2a20', '#6b4a2e', '#e3b594'];
  swim.forEach((_, i) => swimmers.setColorAt(i, new T.Color(skin[i % skin.length])));
  const buoyCount = 26;
  const buoys = new T.InstancedMesh(new T.SphereGeometry(0.09, 6, 5), lit, buoyCount);
  const buoyAt = Array.from({ length: buoyCount }, (_, i) => {
    const x = -.7 + (i / (buoyCount - 1)) * 19;
    return { x, z: coastZ(x) + 7, phase: i * 0.9 };
  });
  buoyAt.forEach((_, i) => buoys.setColorAt(i, new T.Color(i % 4 === 0 ? '#ff7a3d' : '#f4f1ea')));
  group.add(swimmers, buoys);

  // --- Traffic on the coast road ---------------------------------------------------------------
  const models: { paint: string; model: CarModel; count: number }[] = [
    { paint: '#e9d5a7', model: 'hatch', count: 2 },
    { paint: '#a8493d', model: 'hatch', count: 1 },
    { paint: '#648891', model: 'estate', count: 2 },
    { paint: '#ece7d8', model: 'van', count: 1 },
  ];
  const vehicles = models.map(({ paint, model, count }) => {
    const geometry = meshFrom((B, buf) => car(B, buf, rgb(paint), model, false));
    const mesh = new T.InstancedMesh(geometry, litColoured, count);
    mesh.name = model === 'van' ? 'Delivery van' : 'Town cars';
    return mesh;
  });
  const cars = models.flatMap(({ count, model }, index) =>
    Array.from({ length: count }, (_, instance) => ({ mesh: vehicles[index], instance, axles: wheelOffsets(model), bumper: bumperZ(model) })));
  const wheels = new T.InstancedMesh(meshFrom(wheel), litColoured, cars.length * 4);
  wheels.name = 'Rolling tyres and hubs';
  const walkers = promenade(mobile);
  group.add(...vehicles, wheels, laundry(clotheslines), walkers.group);

  // Cars keep the same order within each lane and slow together around the headland.
  const start = BRIDGE.from + .35, finish = roadEnd - 1.3;
  const travel = [0], step = .5;
  for (let s = start; s < finish; s += step) {
    const ahead = roadAt(s + .6), behind = roadAt(s - .6);
    const turn = Math.abs(ahead.tx * behind.tz - ahead.tz * behind.tx);
    const speed = 1.85 / (1 + turn * 5);
    travel.push(travel[travel.length - 1] + Math.min(step, finish - s) / speed);
  }
  const duration = travel[travel.length - 1];
  const vehiclePose = new T.Object3D(), wheelPose = new T.Object3D(), wheelMatrix = new T.Matrix4();
  const headlights: Lamp[] = Array.from({ length: cars.length * 2 }, () => ({
    x: 0, y: 0, z: 0, color: [1, .88, .63], size: .6,
  }));

  // Lamps and the strings of lights along the promenade.
  type Bulb = { x: number; y: number; z: number; color: RGB; size: number; mode: number };
  const bulbList: Bulb[] = lampList.map((l) => ({ x: l.x, y: l.y, z: l.z, color: l.color, size: l.size ?? 1.5, mode: 0 }));
  const festive: RGB[] = [[1, 0.82, 0.5], [1, 0.82, 0.5], [1, 0.3, 0.3], [0.35, 0.9, 0.5], [1, 0.82, 0.5], [0.45, 0.6, 1]];
  for (const [a, c] of garlands) {
    const length = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]), n = Math.max(3, Math.round(length / 0.42));
    for (let i = 1; i < n; i++) {
      const t = i / n, sag = Math.sin(t * Math.PI) * length * 0.07;
      bulbList.push({
        x: a[0] + (c[0] - a[0]) * t, y: a[1] + (c[1] - a[1]) * t - sag, z: a[2] + (c[2] - a[2]) * t,
        color: festive[Math.floor(rand() * festive.length)], size: 0.72, mode: rand() < 0.3 ? 1 : 0,
      });
    }
  }
  const headlightStart = bulbList.length;
  headlights.forEach((h) => bulbList.push({ x: h.x, y: h.y, z: h.z, color: h.color, size: h.size ?? 1, mode: 2 }));
  const bulbGeometry = new T.IcosahedronGeometry(0.06, 1);
  const seeds = new Float32Array(bulbList.length * 2);
  bulbList.forEach((bulb, i) => { seeds[i * 2] = rand(); seeds[i * 2 + 1] = bulb.mode; });
  bulbGeometry.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 2));
  const bulbMesh = new T.InstancedMesh(bulbGeometry, bulbMaterial(), bulbList.length);
  bulbList.forEach((bulb, i) => {
    dummy.position.set(bulb.x, bulb.y, bulb.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(bulb.size); dummy.updateMatrix();
    bulbMesh.setMatrixAt(i, dummy.matrix);
    bulbMesh.setColorAt(i, new T.Color().setRGB(bulb.color[0], bulb.color[1], bulb.color[2]));
  });
  bulbMesh.frustumCulled = false;
  group.add(bulbMesh);

  for (const mesh of [moored, swimmers, buoys, ...vehicles, wheels]) mesh.frustumCulled = false;
  for (const mesh of [moored, launch, ...vehicles, wheels]) mesh.castShadow = false;

  const place = (mesh: T.InstancedMesh, i: number, x: number, y: number, z: number, ry: number, rx = 0, rz = 0, scale = 1) => {
    dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz, 'YXZ'); dummy.scale.setScalar(scale); dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  };

  function update(time: number, night: number) {
    walkers.update(time);
    moorings.forEach((m, i) => {
      place(moored, i, m.x, 0.02 + Math.sin(time * 0.9 + m.phase) * 0.035, m.z, m.turn + Math.sin(time * 0.2 + m.phase) * 0.15, Math.sin(time * 0.8 + m.phase) * 0.04, Math.sin(time * 1.1 + m.phase) * 0.05);
    });
    moored.instanceMatrix.needsUpdate = true;

    // A wide, continuous turn in open water, clear of the buoy line and the moorings.
    const course = time * .068 + 2.7;
    const bx = 21 + 10 * Math.cos(course), bz = 27 - 2.1 * Math.cos(course) + 2.8 * Math.sin(course);
    const dx = -10 * Math.sin(course), dz = 2.1 * Math.sin(course) + 2.8 * Math.cos(course);
    const dl = Math.hypot(dx, dz);
    launch.position.set(bx, 0.05 + Math.sin(time * 2.2) * 0.02, bz);
    launch.rotation.set(-0.05, Math.atan2(dx, dz), 0, 'YXZ');
    water.uBoat.value.set(bx - (dx / dl) * 1.2, bz - (dz / dl) * 1.2, dx / dl, dz / dl);

    swim.forEach((s, i) => {
      place(swimmers, i, s.x + Math.sin(time * 0.1 * s.drift + s.phase) * 1.4, 0.02 + Math.sin(time * 1.3 + s.phase) * 0.02, s.z + Math.cos(time * 0.13 * s.drift + s.phase) * 0.8, 0, 0, 0, night > 0.5 && i % 3 ? 0 : 1);
    });
    swimmers.instanceMatrix.needsUpdate = true;
    buoyAt.forEach((p, i) => place(buoys, i, p.x, 0.02 + Math.sin(time * 1.1 + p.phase) * 0.025, p.z, 0));
    buoys.instanceMatrix.needsUpdate = true;

    cars.forEach((c, i) => {
      const dir = i % 2 ? -1 : 1;
      const clock = T.MathUtils.euclideanModulo(time * dir + (i + .26) * duration / cars.length, duration);
      let lo = 0, hi = travel.length - 1;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (travel[mid] <= clock) lo = mid; else hi = mid;
      }
      const segment = T.MathUtils.inverseLerp(travel[lo], travel[hi], clock);
      const s = T.MathUtils.lerp(start + lo * step, Math.min(start + hi * step, finish), segment);
      const p = roadAt(s, dir > 0 ? .53 : -.47), heading = Math.atan2(p.tx * dir, p.tz * dir);
      const grade = Math.atan2(roadY(s + .45) - roadY(s - .45), .9);
      vehiclePose.position.set(p.x, roadY(s) + .009, p.z);
      vehiclePose.rotation.set(-grade * dir, heading, 0, 'YXZ');
      vehiclePose.updateMatrix();
      c.mesh.setMatrixAt(c.instance, vehiclePose.matrix);
      c.axles.forEach(([x, z], axle) => {
        wheelPose.position.set(x, wheelRadius, z);
        wheelPose.rotation.set(s * dir / wheelRadius, 0, 0);
        wheelPose.updateMatrix();
        wheels.setMatrixAt(i * 4 + axle, wheelMatrix.multiplyMatrices(vehiclePose.matrix, wheelPose.matrix));
      });
      for (let lamp = 0; lamp < 2; lamp++) {
        dummy.position.set(lamp ? .195 : -.195, .265, c.bumper + .003).applyMatrix4(vehiclePose.matrix);
        dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(.54); dummy.updateMatrix();
        bulbMesh.setMatrixAt(headlightStart + i * 2 + lamp, dummy.matrix);
      }
    });
    vehicles.forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; });
    wheels.instanceMatrix.needsUpdate = true;
    bulbMesh.instanceMatrix.needsUpdate = true;
  }

  return { group, update, bulbCount: bulbList.length };
}
