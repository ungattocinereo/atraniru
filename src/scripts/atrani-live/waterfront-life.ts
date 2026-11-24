import * as T from 'three';
import { Buf, Builder, mul, rgb, rng, type P3, type RGB } from './build';
import { shared } from './materials';
import { BRIDGE, UNIT, roadAt, roadY } from './plan';

/** Free-standing drying racks outside a few upper-storey windows. */
export function collectClothesline(lines: T.Matrix4[], B: Builder, u: number, v: number) {
  const origin = B.m.elements;
  const seed = Math.round(origin[12] * 47 + origin[14] * 73);
  if (rng(seed)() > 0.25) return;
  lines.push(B.m.clone().multiply(new T.Matrix4().makeTranslation(u, v, 0)));
}

export function laundry(lines: T.Matrix4[]) {
  const B = new Builder(), fabric = new Buf(), wind: number[] = [];
  const wire = rgb('#625c51'), peg = rgb('#b9884e');
  const linen = [rgb('#fff7e4'), rgb('#8cb8c6'), rgb('#edb39d'), rgb('#e6d59f'), rgb('#faf4df')];
  const towelStripe = rgb('#578c99');
  lines.forEach((frame, line) => {
    B.push(frame);
    const width = 1.54, depth = 0.48;
    for (const side of [-1, 1]) B.box(fabric, side * width / 2, 0, depth / 2, .027, .035, depth, wire);
    B.box(fabric, 0, 0, depth, width, .016, .016, wire);
    const towels = [[-.54, .34, .42], [-.03, .55, .64], [.51, .31, .37]];
    towels.forEach(([centre, w, h], index) => {
      for (const side of [-1, 1]) B.box(fabric, centre + side * w * .42, .014, depth + .015, .025, .065, .025, peg);
      while (wind.length < fabric.len) wind.push(0, 0, 0);
      const phase = line * 1.7 + index * .42;
      const color = linen[(line + index) % linen.length];
      const weave = (u: number, v: number): P3 => [
        centre + w * (u - .5),
        -v * h - Math.sin(u * Math.PI) * .028,
        depth + .006 + Math.sin(u * Math.PI * 4 + phase) * (.014 + v * .035),
      ];
      const vertexWind = (u: number, v: number) => {
        const freedom = v * v;
        wind.push(frame.elements[8] * freedom, frame.elements[10] * freedom, phase + u * .95 + v * .45);
      };
      for (let strip = 0; strip < 5; strip++) {
        const a = strip / 5, b = (strip + 1) / 5;
        const rows = [0, .79, .87, 1];
        for (let row = 1; row < rows.length; row++) {
          const top = rows[row - 1], hem = rows[row];
          const tint = index === 0 && row === 2 ? towelStripe : color;
          B.quad(fabric, weave(a, hem), weave(b, hem), weave(b, top), weave(a, top),
            mul(tint, .91), mul(tint, .94), tint, tint);
          vertexWind(a, hem); vertexWind(b, hem); vertexWind(b, top);
          vertexWind(a, hem); vertexWind(b, top); vertexWind(a, top);
        }
      }
    });
    B.pop();
  });
  const geometry = fabric.geometry({ clothWind: new Float32Array(wind) });
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .97, side: T.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.uTime = shared.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 clothWind; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float breeze = .045 * sin(uTime * 1.4 + clothWind.z) + .019 * sin(uTime * 2.5 - clothWind.z * 1.7);
        transformed.xz += clothWind.xy * breeze;
        transformed.y += length(clothWind.xy) * abs(breeze) * .22;`);
  };
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'Balcony linen';
  mesh.receiveShadow = true;
  return mesh;
}

export const wheelRadius = .125;
const tyre = rgb('#252a2a'), rim = rgb('#b4b4ad'), chrome = rgb('#d6d9d3');

/** Axle along X. Both outer faces are visible when the road bends around the church. */
export function wheel(B: Builder, buf: Buf) {
  const segments = 8, half = .046;
  const point = (x: number, angle: number, radius: number): P3 =>
    [x, Math.cos(angle) * radius, Math.sin(angle) * radius];
  for (let i = 0; i < segments; i++) {
    const a = Math.PI * 2 * i / segments, b = Math.PI * 2 * (i + 1) / segments;
    B.quad(buf, point(-half, a, wheelRadius), point(-half, b, wheelRadius), point(half, b, wheelRadius), point(half, a, wheelRadius), tyre);
    for (const side of [-1, 1]) {
      const x = side * half, start = side > 0 ? a : b, end = side > 0 ? b : a;
      B.quad(buf, point(x, start, wheelRadius), point(x, end, wheelRadius), point(x, end, .069), point(x, start, .069), tyre);
      B.tri(buf, [x, 0, 0], point(x, start, .069), point(x, end, .069), i % 2 ? chrome : rim);
    }
  }
}

export type CarModel = 'hatch' | 'estate' | 'van';

// Real-world envelope and wheelbase in metres, independent of the direction a car is parked.
const fleet = {
  hatch: { length: 3.78, width: 1.70, height: 1.51, wheelbase: 2.39 },
  estate: { length: 4.36, width: 1.79, height: 1.48, wheelbase: 2.63 },
  van: { length: 4.42, width: 1.84, height: 1.86, wheelbase: 2.75 },
};

export function wheelOffsets(model: CarModel) {
  const spec = fleet[model], axle = spec.wheelbase / (2 * UNIT), track = spec.width / (2 * UNIT) - .036;
  return [[-track, -axle], [track, -axle], [-track, axle], [track, axle]] as const;
}

export function bumperZ(model: CarModel) { return fleet[model].length / (2 * UNIT); }

/** Local +Z points toward the bonnet, X is the axle. All cars use uniform world scale. */
export function car(B: Builder, buf: Buf, paint: RGB, model: CarModel, wheels = true) {
  const spec = fleet[model], half = bumperZ(model), van = model === 'van';
  const bodyWidth = spec.width / (2 * UNIT), roofWidth = bodyWidth * (van ? .88 : .80);
  const roof = spec.height / UNIT, wheelbase = spec.wheelbase / UNIT;
  const ring = (y: number, w: number, l: number): P3[] => [
    [-w + .08, y, l], [w - .08, y, l], [w, y, l - .11], [w, y, -l + .10],
    [w - .08, y, -l], [-w + .08, y, -l], [-w, y, -l + .1], [-w, y, l - .11],
  ];
  const sill = ring(.105, bodyWidth - .018, half - .030), waist = ring(.282, bodyWidth, half), hood = ring(.339, bodyWidth - .015, half - .045);
  for (let i = 0; i < waist.length; i++) {
    const j = (i + 1) % waist.length;
    if (i === 2 || i === 6) {
      // Cut wheel arches out of the rocker panel. The upper quarter of the tyre stays visible.
      const side = i === 2 ? 1 : -1;
      const cut: [number, number][] = [[-half + .1, .105]];
      for (const axle of [-wheelbase / 2, wheelbase / 2]) {
        for (let k = 0; k <= 6; k++) {
          const angle = Math.PI - k * Math.PI / 6;
          cut.push([axle + .141 * Math.cos(angle), wheelRadius + .141 * Math.sin(angle)]);
        }
      }
      cut.push([half - .11, .105]);
      for (let k = 1; k < cut.length; k++) {
        const [a, b] = side === 1 ? [cut[k], cut[k - 1]] : [cut[k - 1], cut[k]];
        B.quad(buf, [side * bodyWidth, a[1], a[0]], [side * bodyWidth, b[1], b[0]],
          [side * bodyWidth, .282, b[0]], [side * bodyWidth, .282, a[0]], mul(paint, .65), mul(paint, .65), paint, paint);
      }
    } else {
      B.quad(buf, sill[i], sill[j], waist[j], waist[i], mul(paint, .61), mul(paint, .61), paint, paint);
    }
    B.quad(buf, waist[i], waist[j], hood[j], hood[i], paint);
    B.tri(buf, [0, .339, 0], hood[i], hood[j], paint);
  }

  const back = -half * (van ? .90 : .83), front = half * (van ? .63 : .57);
  const roofBack = back + (van ? .057 : model === 'estate' ? .103 : .158), roofFront = front - (van ? .21 : .237);
  const glazing = rgb('#374c56'), sky = rgb('#809aa1'), inside = rgb('#202c32');
  const sillWidth = bodyWidth - .021;
  B.quad(buf, [-sillWidth,.339,front], [sillWidth,.339,front], [roofWidth,roof,roofFront], [-roofWidth,roof,roofFront], inside, glazing, sky, sky);
  B.quad(buf, [sillWidth,.339,back], [-sillWidth,.339,back], [-roofWidth,roof,roofBack], [roofWidth,roof,roofBack], van ? paint : inside, van ? paint : glazing, van ? paint : sky, van ? paint : sky);
  B.quad(buf, [-roofWidth,roof,roofFront], [roofWidth,roof,roofFront], [roofWidth,roof,roofBack], [-roofWidth,roof,roofBack], paint);

  for (const side of [-1, 1]) {
    const glazingPoint = (u: number, v: number): P3 => [
      side * (sillWidth + (roofWidth - sillWidth) * v),
      .339 + (roof - .339) * v,
      T.MathUtils.lerp(T.MathUtils.lerp(back, front, u), T.MathUtils.lerp(roofBack, roofFront, u), v),
    ];
    const divisions = [0, .071, .52, .58, .94, 1];
    for (let i = 0; i < divisions.length - 1; i++) {
      let a = divisions[i], b = divisions[i + 1];
      if (side < 0) [a, b] = [b, a];
      const isGlass = (i === 1 && !van) || i === 3;
      B.quad(buf, glazingPoint(b, 0), glazingPoint(a, 0), glazingPoint(a, 1), glazingPoint(b, 1),
        isGlass ? inside : paint, isGlass ? glazing : paint, isGlass ? sky : paint, isGlass ? glazing : paint);
    }
    B.box(buf, side * (bodyWidth + .019), .36, front - .105, .052, .042, .075, paint);
    B.box(buf, side * bodyWidth, .306, -.045, .016, .018, .075, mul(paint, .51));
    B.box(buf, side * .195, .266, half - .003, .113, .054, .017, rgb('#fff3cf'));
    B.box(buf, side * .214, .272, -half + .003, .084, .067, .016, rgb('#a42b27'));
  }
  B.box(buf, 0, .19, half - .012, .233, .051, .035, rgb('#333937'));
  B.box(buf, 0, .226, -half + .001, .158, .050, .021, rgb('#efede1'));
  if (wheels) for (const [x, z] of wheelOffsets(model)) {
    B.at(x, wheelRadius, z);
    wheel(B, buf);
    B.pop();
  }
}

/** Locals walking along the narrow sea-side pavement, with a pause to look over the rail. */
export function promenade(mobile: boolean) {
  const routes = [
    { a: 1.0, b: 8.2, speed: .36, phase: .16, shirt: '#e7e1d3', trousers: '#526877', skin: '#e0ac8d' },
    { a: 10.1, b: 15.5, speed: .41, phase: .67, shirt: '#708c91', trousers: '#393e44', skin: '#c78b68' },
    { a: 18.6, b: 25.6, speed: .37, phase: .92, shirt: '#b15c49', trousers: '#dccdb8', skin: '#c89372' },
    { a: 27.8, b: 33.2, speed: .43, phase: .31, shirt: '#f3e2bb', trousers: '#596965', skin: '#dbac89' },
    { a: 34.6, b: 40.4, speed: .35, phase: .57, shirt: '#ede8df', trousers: '#7b6b53', skin: '#b78160' },
    { a: 42.1, b: 47.3, speed: .38, phase: .09, shirt: '#708795', trousers: '#504746', skin: '#d2a382' },
  ].slice(0, mobile ? 4 : 6);
  const group = new T.Group(), count = routes.length;
  group.name = 'Walkers along the sea rail';
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .94 });
  const white = rgb('#ffffff'), hair = rgb('#372d27');
  function instances(name: string, amount: number, build: (B: Builder, buf: Buf) => void) {
    const buf = new Buf();
    build(new Builder(), buf);
    const mesh = new T.InstancedMesh(buf.geometry(), material, amount);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  }
  const shirts = instances('Summer shirts', count, (B, b) => {
    B.cyl(b, 0, .32, .48, 0, .070, .093, 8, white, false);
    B.cyl(b, 0, .48, .535, 0, .093, .049, 8, white);
    for (const side of [-1, 1]) B.cyl(b, side * .080, .453, .501, 0, .033, .035, 6, white);
  });
  const heads = instances('Heads', count, (B, b) => {
    B.cyl(b, 0, .52, .576, 0, .031, .031, 6, white, false);
    B.cyl(b, 0, .565, .63, .008, .040, .052, 8, white, false);
    B.dome(b, 0, .627, .003, .055, .046, 8, 2, () => hair);
  });
  const legs = instances('Stepping legs', count * 2, (B, b) => {
    B.cyl(b, 0, -.29, .012, 0, .033, .045, 7, white);
    B.box(b, 0, -.301, .023, .066, .041, .116, rgb('#4d4842'));
  });
  const arms = instances('Swinging arms', count * 2, (B, b) => {
    B.cyl(b, 0, -.177, 0, .005, .022, .028, 6, white);
    B.cyl(b, 0, -.212, -.173, .013, .020, .022, 5, white);
  });
  routes.forEach((r, i) => {
    shirts.setColorAt(i, new T.Color(r.shirt));
    heads.setColorAt(i, new T.Color(r.skin));
    for (let j = 0; j < 2; j++) {
      legs.setColorAt(i * 2 + j, new T.Color(r.trousers));
      arms.setColorAt(i * 2 + j, new T.Color(r.skin));
    }
  });
  const person = new T.Object3D(), limb = new T.Object3D(), world = new T.Matrix4();
  function update(time: number) {
    routes.forEach((r, i) => {
      const walk = (r.b - r.a) / r.speed, rest = 2.8 + i * .27, half = walk + rest;
      const clock = (time + r.phase * half * 2) % (half * 2);
      const returning = clock >= half;
      const phase = clock % half;
      const progress = Math.min(phase / walk, 1);
      const station = BRIDGE.from + T.MathUtils.lerp(r.a, r.b, returning ? 1 - progress : progress);
      const p = roadAt(station, 1.255);
      const gaze = T.MathUtils.smoothstep(phase - walk, .15, rest - .15) * Math.PI;
      const heading = Math.atan2(p.tx, p.tz) + (returning ? Math.PI + gaze : -gaze);
      const cadence = time * (8.2 + r.speed) + i * 1.7;
      const weight = T.MathUtils.smoothstep(phase, 0, .3) * (1 - T.MathUtils.smoothstep(phase, walk - .35, walk));
      const stride = Math.sin(cadence) * weight;
      person.position.set(p.x, roadY(station) + .061 - .008 * Math.cos(cadence * 2) * weight, p.z);
      person.rotation.y = heading;
      person.scale.setScalar(.96 + (i % 3) * .045);
      person.updateMatrix();
      shirts.setMatrixAt(i, person.matrix);
      heads.setMatrixAt(i, person.matrix);
      for (let j = 0; j < 2; j++) {
        const side = j ? 1 : -1;
        limb.position.set(.045 * side, .323, 0);
        limb.rotation.x = stride * side * .38;
        limb.updateMatrix();
        legs.setMatrixAt(i * 2 + j, world.multiplyMatrices(person.matrix, limb.matrix));
        limb.position.set(.088 * side, .457, .003);
        limb.rotation.x = -stride * side * .26 - .08;
        limb.updateMatrix();
        arms.setMatrixAt(i * 2 + j, world.multiplyMatrices(person.matrix, limb.matrix));
      }
    });
    for (const mesh of [shirts, heads, legs, arms]) mesh.instanceMatrix.needsUpdate = true;
  }
  return { group, update };
}
