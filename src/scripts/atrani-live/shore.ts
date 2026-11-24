import { resident } from './statistics-figures';
import { car, type CarModel } from './waterfront-life';
import * as T from 'three';
import { Buf, Builder, rgb, mul, mix, rng, type RGB, type P3, PX, NX, PY, PZ, NZ, SIDES, ALL } from './build';
import { M, LANE, ROAD, ROAD_HALF, BRIDGE, PARKING, PARKING_Y, BREAKWATERS, ROCK, BAY, COAST, SAND_TIP, sandDistance, coastTable, road, roadAt, roadY, nearRoad, nearLower, lowerY, coastZ, shoreY, shoreEdge, inside, inFrame } from './plan';
import { tree, type Bufs, type CityPieceRange, type GlowLight, type Lamp } from './town';
import { shared } from './materials';

const SKIN = [rgb('#d9a17c'), rgb('#c68a62'), rgb('#e3b594'), rgb('#a8714d'), rgb('#eec3a4')];
const CLOTH = ['#e8503a', '#2f6fb0', '#f2c94c', '#f4f1ea', '#2f9c8f', '#1f2a44', '#e98fb0', '#ff8a3d', '#58b368'].map((h) => rgb(h));
const CARS = ['#e9e9e6', '#d8d9db', '#2a2d33', '#7d8791', '#b8322c', '#3a5f8a', '#c9c2b4', '#f0f0ee', '#55606b'].map((h) => rgb(h));
const pick = <V,>(rand: () => number, list: V[]) => list[Math.floor(rand() * list.length)];

/** Height of the open ground by the sea: sand, lane, car park. */
export function groundY(x: number, z: number) {
  return shoreY(x, z);
}

/** Rounded, split limestone blocks at the Dragone. Broad faces share normals across triangles. */
function rock(B: Builder, buf: Buf, rand: () => number, x: number, y: number, z: number, r: number, colour: RGB) {
  const sides = 10, bands = 5, turn = rand() * Math.PI, skew = (rand() - .5) * .38;
  const width = .82 + rand() * .42, height = .54 + rand() * .33, length = .73 + rand() * .45;
  const exponent = .41 + rand() * .27;
  const signedPow = (v: number, p: number) => Math.sign(v) * Math.pow(Math.abs(v), p);
  const split = .58 + rand() * .27, tilt = (rand()-.5)*.52;
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const vertex = (i: number, j: number) => {
    const a = i * 2 * Math.PI / sides, b = (j / bands - .5) * Math.PI;
    const dx = Math.cos(b) * Math.cos(a), dy = Math.sin(b), dz = -Math.cos(b) * Math.sin(a);
    const lx = width * Math.min(split, signedPow(dx, exponent)) + skew * dy;
    const ly = height * signedPow(dy, exponent), lz = length * signedPow(dz, exponent);
    const p: P3 = [x + r * (cos*lx - sin*lz), y + r*(ly + tilt*lz), z + r * (sin*lx + cos*lz)];
    const cut = signedPow(dx, exponent) > split;
    const nx = cut ? 1/width : signedPow(dx, 2-exponent)/width;
    const nz = cut ? 0 : signedPow(dz, 2-exponent)/length;
    const ny = ((cut ? 0 : signedPow(dy, 2-exponent)) - nx*skew)/height;
    const tiltedZ = nz-tilt*ny;
    const size = Math.hypot(nx,ny,tiltedZ);
    const n: P3 = [(cos*nx-sin*tiltedZ)/size, ny/size, (sin*nx+cos*tiltedZ)/size];
    return { p, n };
  };
  const rows = Array.from({length: bands+1}, (_,j) => Array.from({length: sides}, (_,i) => vertex(i,j)));
  for (let j=0; j<bands; j++) for (let i=0; i<sides; i++) {
    const next=(i+1)%sides, a=rows[j][i], b=rows[j][next], c=rows[j+1][next], d=rows[j+1][i];
    if (j>0) B.triN(buf,a.p,b.p,c.p,a.n,b.n,c.n,colour);
    if (j<bands-1) B.triN(buf,a.p,c.p,d.p,a.n,c.n,d.n,colour);
  }
}

function umbrella(B: Builder, buf: Buf, x: number, y: number, z: number, r: number, a: RGB, c: RGB, seg: number, turn: number) {
  const top: P3 = [x, y + 1.12, z], rim = y + 0.9;
  B.cyl(buf, x, y, y + 1.1, z, 0.022, 0.022, 5, rgb('#d8d4cc'), false);
  for (let i = 0; i < seg; i++) {
    const a0 = turn + (i / seg) * Math.PI * 2, a1 = turn + ((i + 1) / seg) * Math.PI * 2, col = i % 2 ? a : c;
    const p0: P3 = [x + Math.cos(a0) * r, rim, z - Math.sin(a0) * r], p1: P3 = [x + Math.cos(a1) * r, rim, z - Math.sin(a1) * r];
    B.tri(buf, p0, p1, top, mul(col, 0.9), mul(col, 0.9), col);
    B.quad(buf, [p0[0], rim - 0.07, p0[2]], [p1[0], rim - 0.07, p1[2]], p1, p0, mul(col, 0.82));
  }
}

function sunbed(B: Builder, buf: Buf, x: number, y: number, z: number, col: RGB) {
  B.box(buf, x, y + 0.13, z + 0.1, 0.3, 0.06, 0.62, col);
  B.box(buf, x, y + 0.2, z - 0.33, 0.3, 0.06, 0.26, col);
  B.box(buf, x, y + 0.05, z, 0.26, 0.1, 0.7, mul(col, 0.7), SIDES);
}

function person(B: Builder, buf: Buf, rand: () => number, x: number, y: number, z: number, pose: 'stand' | 'lie' | 'sit', dressed = false, residents?: CityPieceRange[]) {
  const skin = pick(rand, SKIN), cloth = pick(rand, CLOTH), turn = rand() * Math.PI * 2;
  if (pose === 'stand' && residents) {
    const start = buf.len;
    B.at(x, y, z, turn, .42);
    resident(B, buf, residents.length % 4);
    B.pop();
    residents.push({plaster: [start, buf.len], yaw: -turn});
    return;
  }
  B.at(x, y, z, turn);
  if (pose === 'lie') {
    B.box(buf, 0, 0.07, 0, 0.2, 0.1, 0.52, skin);
    B.box(buf, 0, 0.075, 0.02, 0.21, 0.105, 0.16, cloth);
    B.cyl(buf, 0, 0.02, 0.15, -0.33, 0.07, 0.07, 6, pick(rand, [rgb('#3a2a20'), rgb('#6b4a2e'), rgb('#c9a063'), skin]));
  } else {
    const h = pose === 'sit' ? 0.3 : 0.56;
    B.cyl(buf, 0, 0, h * 0.5, 0, 0.065, 0.075, 6, dressed ? pick(rand, CLOTH) : skin, false);
    B.cyl(buf, 0, h * 0.5, h, 0, 0.08, 0.07, 6, dressed || rand() < 0.5 ? cloth : skin, false);
    B.cyl(buf, 0, h * 0.42, h * 0.56, 0, 0.082, 0.082, 6, cloth, false);
    B.cyl(buf, 0, h + 0.01, h + 0.14, 0, 0.062, 0.062, 6, skin, false);
    B.dome(buf, 0, h + 0.14, 0, 0.066, 0.05, 6, 2, () => pick(rand, [rgb('#3a2a20'), rgb('#6b4a2e'), rgb('#c9a063'), rgb('#e9e4da')]));
  }
  B.pop();
}

export function shore(B: Builder, b: Bufs) {
  const rand = rng(2026);
  const figures: Record<'beach' | 'residents' | 'cars', CityPieceRange[]> = { beach: [], residents: [], cars: [] };
  const lights: GlowLight[] = [], lamps: Lamp[] = [], garlands: [number, number, number][][] = [];
  const sand = rgb('#786e65'), wet = rgb('#4d4741'), paved = rgb('#aaa294'), limestone = rgb('#dad5c9'), basalt = rgb('#6d6258');
  const OFF = ROAD_HALF + 0.15;
  const seaSide = (x: number, z: number) => { const r = nearRoad(x, z); return r.side > 0 || r.s < 0.6; };
  const crossing = nearRoad(...M(-20, -9.8)).s;
  const laneAt = (x: number, z: number) => { const r = nearRoad(x, z); return r.s > BRIDGE.from - 1 && r.s < BRIDGE.to + 6 && r.side < 6.6; };

  // --- Sand, the wet line and the paved lane under the arches --------------------------------
  const beachLevel = (x: number, z: number) => {
    const bank = T.MathUtils.smoothstep(z, 9, 15) * (1 - T.MathUtils.smoothstep(x - shoreEdge(z), 0, 1.0));
    return T.MathUtils.lerp(shoreY(x, z), -.18, bank);
  };
  const step = 0.5;
  const colour = (x: number, z: number): RGB => {
    if (laneAt(x, z)) return paved;
    const d = sandDistance(x, z);
    return mix(wet, sand, Math.min(1, Math.max(0, (d - 0.15) / 1.6)));
  };
  const normal = (x: number, z: number): P3 => {
    const e = 0.25, dx = beachLevel(x + e, z) - beachLevel(x - e, z), dz = beachLevel(x, z + e) - beachLevel(x, z - e), l = Math.hypot(dx, 2 * e, dz);
    return [-dx / l, (2 * e) / l, -dz / l];
  };
  for (let x = -34; x < 46; x += step) for (let z = -8; z < coastZ(x + step / 2) + .75; z += step) {
    if (!seaSide(x + step / 2, z + step / 2) && !seaSide(x + step / 2, z + step * 2)) continue;
    if (!inFrame(x + step / 2, z + step / 2)) continue;
    const west = shoreEdge(z), nextWest = shoreEdge(z + step);
    if (x + step <= Math.min(west, nextWest)) continue;
    const corners = [[Math.max(x, nextWest), z + step], [Math.max(x + step, nextWest), z + step],
      [Math.max(x + step, west), z], [Math.max(x, west), z]] as const;
    const p = corners.map(([px, pz]) => [px, beachLevel(px, pz), pz] as P3);
    const n = corners.map(([px, pz]) => normal(px, pz)), c = corners.map(([px, pz]) => colour(px, pz));
    B.triN(b.ground, p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2]);
    B.triN(b.ground, p[0], p[2], p[3], n[0], n[2], n[3], c[0], c[2], c[3]);
  }

  // IMG_3422 and IMG_0064: parallel spaces under the arches, then angled bays on the wider apron.
  const parking = rng(316), passage = nearRoad(...M(-1, -6)).s;
  const parallelBays = [1.7, 7.5, 10.1, 15.1, 17.6, 20.4, 23.1, 26.9];
  const angledBays = [6.3, 7.62, 8.94, 10.26, 11.58, 14.22, 15.54, 17.12, 18.44];
  const parkedModel = (): CarModel => {
    const r = parking();
    return r < .09 ? 'van' : r < .34 ? 'estate' : 'hatch';
  };
  function park(station: number, offset: number, turn: number, model: CarModel) {
    const p = roadAt(station, offset);
    if (!inFrame(p.x - .8, p.z) || nearLower(p.x, p.z).dist < 1.65 || Math.abs(station - crossing) < 1.5) return;
    const heading = Math.atan2(p.tx, p.tz) + turn;
    const dx = (beachLevel(p.x + .1, p.z) - beachLevel(p.x - .1, p.z)) / .2;
    const dz = (beachLevel(p.x, p.z + .1) - beachLevel(p.x, p.z - .1)) / .2;
    const up = new T.Vector3(-dx, 1, -dz).normalize();
    const front = new T.Vector3(Math.sin(heading), dx * Math.sin(heading) + dz * Math.cos(heading), Math.cos(heading)).normalize();
    const right = new T.Vector3().crossVectors(up, front).normalize();
    B.push(new T.Matrix4().makeBasis(right, up, front).setPosition(p.x, beachLevel(p.x, p.z) + .008, p.z));
    const start = b.plaster.len;
    car(B, b.plaster, pick(parking, CARS), model);
    figures.cars.push({plaster: [start, b.plaster.len], yaw: -.95 - heading});
    B.pop();
  }
  for (const bay of parallelBays) {
    const s = BRIDGE.from + bay;
    if (Math.abs(s - passage) < 1.65) continue;
    park(s, OFF + .72, parking() < .35 ? 0 : Math.PI, parkedModel());
  }
  for (const bay of angledBays) {
    const turn = -.99 + (parking() - .5) * .08 + (parking() < .21 ? Math.PI : 0);
    park(BRIDGE.from + bay, 5.85, turn, parkedModel());
  }

  // A few parallel-parked cars on the land side of the upper bend, clear of its hairpin.
  for (const distance of [4.5, 15, 24, 27.4]) {
    const at = BRIDGE.to + distance, p = roadAt(at, -(OFF - .28));
    const heading = Math.atan2(p.tx, p.tz) + Math.PI;
    B.at(p.x, roadY(at) + .065, p.z, heading);
    const start = b.plaster.len;
    car(B, b.plaster, pick(parking, CARS), parking() < .25 ? 'estate' : 'hatch');
    figures.cars.push({plaster: [start, b.plaster.len], yaw: -.95 - heading});
    B.pop();
  }
  // Fishing boats drawn up on the sand by the stream.
  for (let i = 0; i < 7; i++) {
    const [bx, bz] = BREAKWATERS[0][Math.min(BREAKWATERS[0].length - 1, 1 + (i % 2))], x = bx + 1.8 + (i % 3) * 0.9 + rand() * 0.3, z = bz - 1.5 + Math.floor(i / 3) * 1.9 + rand() * 0.4;
    if (sandDistance(x, z) < 0.8) continue;
    B.at(x, shoreY(x, z) + 0.04, z, 0.5 + (rand() - 0.5) * 0.3);
    B.box(b.plaster, 0, 0.12, 0, 0.5, 0.24, 1.6, pick(rand, [rgb('#f2efe8'), rgb('#3f8fb8'), rgb('#f2efe8'), rgb('#c8503a'), rgb('#3f7257')]), ALL, 0.2, rgb('#b9a27f'));
    B.pop();
  }

  // --- The white boulders: two long lines either side of the stream mouth ----------------------
  const stones = rng(4652);
  for (const line of BREAKWATERS) {
    for (let i = 0; i < line.length - 1; i++) {
      const [x0,z0] = line[i], [x1,z1] = line[i+1], length = Math.hypot(x1-x0,z1-z0);
      const nx = -(z1-z0)/length, nz = (x1-x0)/length;
      for (let t=0; t<length; t+=.68 + stones()*.35) {
        for (const side of [-1,1]) {
          const offset = side*(.23+stones()*.29), along = (t+stones()*.26)/length;
          const x = x0+(x1-x0)*along+nx*offset, z=z0+(z1-z0)*along+nz*offset;
          if (!inFrame(x-.6,z)) continue;
          const radius = .36 + stones()*.44;
          const chalk = mix(rgb('#ada79b'), limestone, stones());
          rock(B, b.rock, stones, x, Math.max(-.24, shoreY(x,z))+.22*radius, z, radius, chalk);
        }
      }
    }
  }
  // The rock under the great arches, and the scatter round the foot of the promontory.
  const [rx, rz] = [ROCK.reduce((t, p) => t + p[0], 0) / ROCK.length, ROCK.reduce((t, p) => t + p[1], 0) / ROCK.length];
  for (let i = 0; i < 26; i++) {
    const v = ROCK[Math.floor(rand() * ROCK.length)], k = rand(), x = rx + (v[0] - rx) * k, z = rz + (v[1] - rz) * k, big = k < 0.5;
    rock(B, b.rock, rand, x, 0.3 + rand() * (big ? 1.3 : 0.4), z, big ? 1.3 + rand() * 0.9 : 0.6 + rand() * 0.5, mul(rand() < 0.65 ? limestone : basalt, 0.9 + rand() * 0.2));
  }
  for (let at = BRIDGE.to + 2; at < BRIDGE.to + 46; at += 0.75) {
    const p = roadAt(at, OFF + 0.7 + rand() * 2.0), big = rand() < 0.2;
    rock(B, b.rock, rand, p.x, 0.15 + rand() * (big ? 0.9 : 0.4), p.z, big ? 1.1 + rand() * 0.6 : 0.5 + rand() * 0.4, rand() < 0.65 ? basalt : limestone);
  }
  const inArch = roadAt(BRIDGE.to + 5.65, OFF + .08);
  rock(B, b.rock, rand, inArch.x, LANE + .17, inArch.z, .78, mul(basalt, 1.15));

  // --- Lido: a few rows of white umbrellas, set out along the bridge ---------------------------
  const canvas = [rgb('#f3f0e8'), rgb('#ece6d8')], bedCols = [rgb('#f1eee6'), rgb('#3f8fb8'), rgb('#f1eee6')];
  let whiteCount = 0, colourCount = 0;
  const eastOfStream = (x: number, z: number) => BREAKWATERS[0].every(([bx, bz]) => Math.hypot(bx - x, bz - z) > 1.6) && x > BREAKWATERS[0][0][0] - 1 + (z - BREAKWATERS[0][0][1]) * 0.55;
  const taken: [number, number][] = [];
  const free = (x: number, z: number, gap: number) => taken.every(([tx, tz]) => Math.hypot(tx - x, tz - z) > gap);
  for (let at = BRIDGE.from + 8; at < BRIDGE.to - 0.5; at += 1.9) for (let out = 8.4; out < 24; out += 2.1) {
    const p = roadAt(at, OFF + out), x = p.x, z = p.z;
    if (sandDistance(x, z) < 2.0 || !eastOfStream(x, z) || inside(ROCK, x, z) || Math.hypot(x - rx, z - rz) < 4.5) continue;
    const y = shoreY(x, z), turn = Math.atan2(p.tx, p.tz);
    B.at(x, y, z, turn + Math.PI / 4);
    const start = b.plaster.len;
    umbrella(B, b.plaster, 0, 0, 0, 0.66, canvas[0], canvas[1], 4, 0);
    figures.beach.push({plaster: [start,b.plaster.len]});
    B.pop();
    B.at(x, y, z, turn + Math.PI / 2);
    const bed = pick(rand, bedCols);
    for (const dx of [-0.36, 0.36]) sunbed(B, b.plaster, dx, 0, 0.2, bed);
    B.pop();
    if (rand() < 0.45) person(B, b.plaster, rand, x + p.tx * 0.36, y + 0.2, z + p.tz * 0.36, 'lie');
    taken.push([x, z]);
    whiteCount++;
  }
  const ga = roadAt(BRIDGE.from + 9, OFF + 7.4), gb = roadAt(BRIDGE.to - 3, OFF + 7.4), gm = roadAt((BRIDGE.from + BRIDGE.to) / 2 + 3, OFF + 7.4);
  garlands.push([[ga.x, LANE + 1.4, ga.z], [gm.x, LANE + 1.4, gm.z]], [[gm.x, LANE + 1.4, gm.z], [gb.x, LANE + 1.4, gb.z]]);
  // A handful of coloured umbrellas on the free sand, with towels and people.
  for (let tries = 0; tries < 500 && colourCount < 14; tries++) {
    const x = -8 + rand() * 24, z = 2 + rand() * 22;
    if (!seaSide(x, z) || laneAt(x, z) || sandDistance(x, z) < 1.2 || !eastOfStream(x, z) || inside(ROCK, x, z) || !free(x, z, 1.5)) continue;
    taken.push([x, z]);
    const a = pick(rand, CLOTH), striped = rand() < 0.4;
    const start = b.plaster.len;
    umbrella(B, b.plaster, x, shoreY(x, z), z, 0.5 + rand() * 0.12, a, striped ? rgb('#f4f1ea') : a, 8, rand() * 0.6);
    figures.beach.push({plaster: [start,b.plaster.len]});
    const tx = x + 0.4, tz = z + 0.35;
    B.at(tx, shoreY(tx, tz) + 0.012, tz, (rand() - 0.5) * 0.5);
    B.box(b.plaster, 0, 0.01, 0, 0.3, 0.02, 0.62, pick(rand, CLOTH), ALL & ~8);
    B.pop();
    if (rand() < 0.75) person(B, b.plaster, rand, tx, shoreY(tx, tz) + 0.03, tz, rand() < 0.7 ? 'lie' : 'sit');
    colourCount++;
  }
  let people = 0;
  for (let tries = 0; tries < 400 && people < 26; tries++) {
    const x = -9 + rand() * 26, z = 1 + rand() * 24;
    if (!seaSide(x, z) || sandDistance(x, z) < -0.3 || !eastOfStream(x, z) || inside(ROCK, x, z) || !free(x, z, 0.6)) continue;
    taken.push([x, z]);
    person(B, b.plaster, rand, x, shoreY(x, z), z, rand() < 0.82 ? 'stand' : 'sit', false, figures.residents);
    people++;
  }
  // A couple waiting on the landward terrace, away from the walkers' routes by the sea rail.
  for (const [station, offset] of [[8.5, -3.35], [9.05, -3.55], [18.4, -3.36]]) {
    const p = roadAt(BRIDGE.from + station, offset);
    person(B, b.plaster, rand, p.x, ROAD + .06, p.z, 'stand', true, figures.residents);
  }

  return { lights, lamps, garlands, figures, counts: { white: whiteCount, coloured: colourCount } };
}

/** Sea: depth colour, moving wave normals, foam on the sand, a boat wake and evening reflections. */
export function sea(arches: { x: number; z: number; color: RGB }[], fullWidth: boolean) {
  const count = Math.min(12, arches.length);
  const positions = arches.slice(0, count).map((a) => new T.Vector2(a.x, a.z));
  const colors = arches.slice(0, count).map((a) => new T.Vector3(a.color[0], a.color[1], a.color[2]));
  const uniforms = {
    uTime: shared.uTime, uNight: shared.uNight,
    uCam: { value: new T.Vector3() }, uSun: { value: new T.Vector3(0, 1, 0) }, uView: { value: new T.Vector2(0, 1) },
    uBoat: { value: new T.Vector4(0, 40, 1, 0) },
    uLamp: { value: positions }, uLampCol: { value: colors },
    uCentre: { value: new T.Vector2(BAY.x, BAY.z) }, uExtent: { value: new T.Vector2(BAY.halfWidth, BAY.inlandDepth) },
    uCoast: { value: coastTable },
    tMirror: { value: null as T.Texture | null }, uMirror: { value: new T.Matrix4() }, uMirrorOn: { value: 0 },
  };
  const material = new T.ShaderMaterial({
    uniforms, defines: fullWidth ? { FULL_WIDTH_SEA: 1 } : {}, transparent: true, depthWrite: true,
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main(){
        vec4 w=modelMatrix*vec4(position,1.);
        vW=w.xyz;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: /* glsl */ `
      #define LAMPS ${count}
      uniform float uTime,uNight;uniform vec3 uCam,uSun;uniform vec2 uView,uCentre,uExtent;uniform vec4 uBoat;
      uniform vec2 uLamp[LAMPS];uniform vec3 uLampCol[LAMPS];uniform float uCoast[${COAST.count}];uniform sampler2D tMirror;uniform mat4 uMirror;uniform float uMirrorOn;
      varying vec3 vW;
      float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float vn(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
      float swell(vec2 p){
        float roll=sin(dot(p,vec2(.18,.62))-uTime*.55+vn(p*.2)*3.)*.5+.5;
        return roll*.4+vn(p*.42+vec2(uTime*.16,uTime*.09))*.34+vn(p*1.05+vec2(-uTime*.2,uTime*.14))*.18+vn(p*2.6+vec2(uTime*.3,-uTime*.22))*.08;}
      // Waterline from the surveyed coast, as a table of z over x.
      float coast(float x){
        float t=clamp((x-(${COAST.x0.toFixed(1)}))/${(COAST.x1 - COAST.x0).toFixed(1)},0.,1.)*${(COAST.count - 1).toFixed(1)};
        int i=int(floor(t));
        return mix(uCoast[i],uCoast[min(i+1,${COAST.count - 1})],fract(t));
      }
      void main(){
        vec2 p=vW.xz;
        float chartDistance=p.y-coast(p.x), d=chartDistance;
        // Match the sand mesh along the rounded stream mouth.
        float dz=p.y-${SAND_TIP.z}, rounded=-d;
        if (dz<0. && p.x<0.) rounded=(${SAND_TIP.radius}+p.x)*${SAND_TIP.scale};
        if (dz>=0. && p.x<=${SAND_TIP.slope}*dz) rounded=(${SAND_TIP.radius}-length(vec2(p.x,dz)))*${SAND_TIP.scale};
        d=mix(d,max(d,-rounded),smoothstep(21.4,23.8,p.y));
        // Sand only between the stream mouth and the rock; elsewhere the sea meets stone.
        float mouthX=mix(-6.24,-1.2,smoothstep(13.6,21.44,p.y));
        float sandSide=smoothstep(-1.2,.75,p.x-mouthX);
        float beach=sandSide*(1.-smoothstep(16.,19.5,p.x));
        // Long swell rolling in from the open sea plus a fine chop; the normal comes from finite differences.
        float h=swell(p),e=.16;
        vec2 g=vec2(swell(p+vec2(e,0.))-h,swell(p+vec2(0.,e))-h)/e;
        float chop=vn(p*5.5+vec2(uTime*.35,-uTime*.28));
        vec3 n=normalize(vec3(-g.x*.55-(chop-.5)*.10,1.,-g.y*.55-(vn(p*5.5+7.3+vec2(-uTime*.3,uTime*.33))-.5)*.10));
        vec3 v=normalize(uCam-vW);
        float fres=pow(1.-max(dot(n,v),0.),4.);
        vec2 bay=p-uCentre; bay.y=min(0.,bay.y+${BAY.shear}*bay.x);
        float edge=length(bay/uExtent)+(vn(p*.07)-.5)*.13;
        // Turquoise over the sand, azure in the bay, then down to the navy of the page.
        // Hue changes over the broad shoal; foam follows the much tighter sand edge.
        float offTip=length(vec2(p.x,dz))-${SAND_TIP.radius};
        float shoal=mix(chartDistance,max(chartDistance,offTip),
          smoothstep(14.,34.,p.y)*(1.-smoothstep(0.,4.,p.x)));
        float depth=smoothstep(0.,15.,shoal);
        vec3 shallow=mix(vec3(.075,.56,.46),vec3(.012,.07,.10),uNight);
        vec3 mid=mix(vec3(.022,.34,.49),vec3(.006,.03,.07),uNight);
        vec3 deep=mix(vec3(.009,.15,.30),vec3(.002,.008,.03),uNight);
        vec3 abyss=mix(vec3(.002,.016,.06),vec3(.0,.003,.014),uNight);
        vec3 col=mix(mid,deep,depth);
        col=mix(col,shallow,smoothstep(-10.,1.,p.x-mouthX)*(1.-smoothstep(16.,24.,p.x))*(1.-smoothstep(-.5,7.,shoal)));
        col=mix(col,mix(vec3(.028,.29,.39),abyss,uNight),smoothstep(.42,1.,edge)*.78);
        // Thin bands of refracted sunlight travel over the sand in the shallows.
        vec2 bed=p*vec2(1.35,2.8)+vec2(.23*uTime,-.17*uTime);
        float caustic=sin(bed.y+1.7*sin(bed.x*.85))+sin(bed.x*1.12+.65*sin(bed.y));
        float causticWidth=max(.07,fwidth(caustic));
        float lightLace=1.-smoothstep(0.,causticWidth,abs(caustic));
        col+=vec3(.075,.12,.075)*lightLace*beach*smoothstep(.4,1.8,d)*(1.-smoothstep(2.,7.,d))*(1.-uNight);
        // Light on the swell: sunlit slopes brighten, the far slopes fall into shade.
        float slope=dot(n,uSun);
        col*=mix(.84+.62*max(slope-.5,0.),.9+.2*h,uNight);
        vec3 sky=mix(vec3(.42,.6,.82),vec3(.012,.018,.05),uNight);
        col=mix(col,sky,fres*.5);
        // The town standing in the water: a true mirror image, broken up by the swell.
        vec2 wobble=g*1.1+vec2(chop-.5,vn(p*5.5+3.1)-.5)*.35;
        vec4 mc=uMirror*vec4(vW.x+wobble.x,0.,vW.z+wobble.y,1.);
        vec2 muv=mc.xy/mc.w,mpx=vec2(.004,.006);
        // A few taps down the image smear the mirror vertically, as ripples do.
        vec4 mirror=(texture2D(tMirror,muv)*2.+texture2D(tMirror,muv+vec2(0.,mpx.y))+texture2D(tMirror,muv-vec2(0.,mpx.y))+texture2D(tMirror,muv+vec2(mpx.x,mpx.y*2.))+texture2D(tMirror,muv-vec2(mpx.x,mpx.y*2.)))/6.;
        col=mix(col,mirror.rgb/max(mirror.a,1e-3),smoothstep(.1,.9,mirror.a)*uMirrorOn*mix(.2+.45*fres,.45+.4*fres,uNight));
        // Sun glitter: broad and soft, so it never sparkles from frame to frame.
        float spec=pow(max(dot(n,normalize(uSun+v)),0.),60.);
        col+=vec3(1.,.94,.82)*spec*.38*(1.-uNight);
        // A path of light towards the viewer: slow swell carries it, fine chop breaks it into sparks.
        vec3 low=normalize(vec3(-uView.x*.55,.34,-uView.y*.55)+v);
        float path=pow(max(dot(n,low),0.),140.);
        float sparks=smoothstep(.62,.9,vn(p*4.2+vec2(uTime*.22,-uTime*.17)))*smoothstep(.5,.8,vn(p*1.3-vec2(uTime*.1,uTime*.07)));
        col+=mix(vec3(1.,.95,.84),vec3(.55,.65,.9),uNight)*(path*1.6+sparks*path*5.+sparks*.05*(1.-depth))*mix(1.,.25,uNight);
        // Foam where the water meets the sand, breathing in and out.
        float breath=sin(uTime*.7+p.x*.28)*.5+.5;
        float reach=.12+.5*breath;
        float lace=vn(p*3.2+vec2(0.,uTime*.25));
        float foam=(1.-smoothstep(reach,reach+.5,d))*smoothstep(-.35,.02,d)*(.55+.45*lace);
        float second=(1.-smoothstep(.0,.3,abs(d-1.5-breath*.9)))*smoothstep(.3,.9,vn(p*1.3+vec2(uTime*.1,0.)))*.22;
        foam=(foam+second)*beach;
        // Wake of the passing boat.
        vec2 rel=p-uBoat.xy;float along=-dot(rel,uBoat.zw),across=dot(rel,vec2(-uBoat.w,uBoat.z));
        float wake=smoothstep(0.,.6,along)*exp(-along*.13)*(1.-smoothstep(.0,.3,abs(abs(across)-along*.26)));
        wake+=smoothstep(-.2,.4,along)*exp(-along*.5)*(1.-smoothstep(.1,.5,abs(across)));
        foam=clamp(foam+wake*(.5+.5*lace),0.,1.);
        col=mix(col,mix(vec3(.9,.95,.96),vec3(.25,.3,.42),uNight),foam*.85);
        // Evening: the coloured arches lie on the water as long trembling streaks.
        vec2 perp=vec2(-uView.y,uView.x);
        vec3 streaks=vec3(0.);
        for(int i=0;i<LAMPS;i++){
          vec2 r=p-uLamp[i];float a=dot(r,uView)-1.5,c=dot(r,perp)+(h-.5)*2.2+(chop-.5)*.8;
          streaks+=uLampCol[i]*exp(-c*c*.42)*exp(-max(a,0.)*.09)*smoothstep(-1.5,1.,a);
        }
        col+=streaks*uNight*.85*(.35+1.1*h)*(1.-smoothstep(-.2,.6,-d)*beach);
        #ifdef FULL_WIDTH_SEA
          // Fade inland across the back of the bay; open water spans the frame.
          float inlandDistance=p.y-uCentre.y+${BAY.shear}*clamp(bay.x,-${BAY.panoramaHalfWidth.toFixed(1)},${BAY.panoramaHalfWidth.toFixed(1)});
          float waterEdge=smoothstep(-uExtent.y,-.64*uExtent.y,inlandDistance);
        #else
          float waterEdge=1.-smoothstep(.72,1.,edge);
        #endif
        float apron=smoothstep(-3.,0.,chartDistance)*(1.-smoothstep(0.,7.5,max(chartDistance,0.)))*smoothstep(-5.,0.,p.x)*(1.-smoothstep(37.,47.,p.x));
        // Clear the water beneath the inland square without trimming the sea around the headland.
        float inland=(1.-smoothstep(-5.,10.,p.y))*(1.-smoothstep(22.,43.,p.x));
        float alpha=max(waterEdge,apron)*(1.-inland);
        if(alpha<.002) discard;
        gl_FragColor=vec4(col,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const geometry = new T.PlaneGeometry(fullWidth ? 1600 : 240, fullWidth ? 600 : 200).rotateX(-Math.PI / 2);
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(0, 0, 14);
  mesh.renderOrder = 2;
  return { mesh, uniforms };
}
