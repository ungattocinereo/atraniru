import * as T from 'three';
import type { Buf, P3 } from './build';
import { BRIDGE, ROAD_HALF, roadAt, roadEnd, roadY } from './plan';
import { shared } from './materials';
import type { Bufs } from './town';

/** Strength of the paper wash, measured on the model so that the drawing follows the orbit. */
function margin(x: number, _y: number, z: number) {
  const smooth = T.MathUtils.smoothstep;
  if (x < 0) {
    const church = smooth(z, -25, -21) * (1 - smooth(z, -11, -7));
    const edge = -8.8 - 3.9 * church - 3.6 * smooth(z, -7, 2);
    return smooth(edge - x, 0, 5.4);
  }
  const edge = 36.8 - 6.4 * smooth(-z, 22, 41);
  return smooth(x - edge, 0, 6.3);
}

export function architecturalSketch(b: Bufs) {
  const strokes: number[] = [], strengths: number[] = [];
  const frame: T.Vector3[] = [];
  const cornices: { end: T.Vector3; direction: T.Vector3; length: number }[] = [];
  const weights = new Map<Buf, Float32Array>();
  function stroke(a: P3, b: P3, from: number, to = from) {
    strokes.push(...a, ...b);
    strengths.push(from, to);
  }

  // Extract creases from only the margin of the model. Shared coplanar triangles
  // disappear here, leaving roof rims, window reveals, cornices and jambs.
  for (const buf of [b.plaster, b.stone, b.ground, b.glass]) {
    const wash = new Float32Array(buf.len / 3);
    weights.set(buf, wash);
    const faces: number[] = [];
    for (let i = 0; i < buf.len; i += 9) {
      for (let j = i; j<i + 9; j += 3) wash[j / 3] = margin(buf.p[j], buf.p[j + 1], buf.p[j + 2]);
      if (buf === b.glass || buf === b.ground || Math.max(wash[i / 3], wash[i / 3 + 1], wash[i / 3 + 2]) < .015) continue;
      for (let j = i; j<i + 9; j++) faces.push(buf.p[j]);
    }
    if (!faces.length) continue;
    const surface = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(faces, 3));
    const crease = new T.EdgesGeometry(surface, 38), p = crease.getAttribute('position');
    for (let i = 0; i < p.count; i += 2) {
      const a: P3 = [p.getX(i), p.getY(i), p.getZ(i)], c: P3 = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)];
      const length = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      if (length < .46 || Math.min(a[1], c[1]) < .06) continue;
      stroke(a, c, .65 * margin(...a), .65 * margin(...c));
      // Only long, horizontal edges can extend beyond the western facades.
      const [end, inner] = a[0] < c[0] ? [a, c] : [c, a];
      if (end[0] < -10.4 && end[1] > 8 && end[2] < -8 && length > 1.6
          && Math.abs(a[1] - c[1]) < .04 && inner[0] - end[0] > .84 * length) {
        const direction = new T.Vector3(...end).sub(new T.Vector3(...inner)).normalize();
        cornices.push({ end: new T.Vector3(...end), direction, length });
      }
    }
    crease.dispose();
    surface.dispose();
  }

  // The parapet continues along the surveyed western bend. At the far end of
  // the eastern road, three pen strokes follow its last tangent into the margin.
  for (const west of [true, false]) {
    const start = west ? BRIDGE.from - .6 : roadEnd;
    const guides = [
      [ROAD_HALF + .15, .04, 8.6],
      [-ROAD_HALF - .15, .06, 5.9],
      [ROAD_HALF + .11, west ? .5 : .42, 7.2],
    ];
    for (const [offset, lift, reach] of guides) {
      let previous: P3 | undefined;
      for (let i = 0; i <= 16; i++) {
        const t = i / 16, s = west ? start - t * reach : start, p = roadAt(s, offset);
        const extra = west ? 0 : t * reach;
        const point: P3 = [p.x + p.tx * extra, roadY(s) + lift, p.z + p.tz * extra];
        if (previous) stroke(previous, point, .71 * (1 - (i - 1) / 16), .71 * (1 - t));
        if (i === 12) frame.push(new T.Vector3(...point));
        previous = point;
      }
    }
  }

  // Pull a few actual cornice edges out into the paper. Two parallel nib strokes
  // start on each ledge and end at different distances, like an elevation sketch.
  const selected: T.Vector3[] = [];
  for (const { end, direction, length } of cornices.sort((a, b) => a.end.x - b.end.x || b.length - a.length)) {
    if (selected.some(p => Math.abs(p.z - end.z) < 8 || Math.abs(p.y - end.y) < 1.65)) continue;
    selected.push(end);
    const reach = T.MathUtils.clamp(length * 1.35, 3.8, 7.5);
    for (const [drop, run, ink] of [[0, reach, .66], [.18, reach * .58, .31]]) {
      const a = end.clone(), tip = end.clone().addScaledVector(direction, run);
      a.y -= drop;
      tip.y -= drop;
      stroke([a.x, a.y, a.z], [tip.x, tip.y, tip.z], ink, 0);
    }
    if (selected.length === 4) break;
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(strokes, 3));
  geometry.setAttribute('strength', new T.Float32BufferAttribute(strengths, 1));
  const material = new T.ShaderMaterial({
    uniforms: { uNight: shared.uNight }, transparent: true, depthWrite: false,
    vertexShader: `attribute float strength; varying float vInk;
      void main(){vInk=strength;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z-=.00004*gl_Position.w;}`,
    fragmentShader: `uniform float uNight; varying float vInk;
      void main(){
        gl_FragColor=vec4(mix(vec3(.17,.13,.095),vec3(.80,.65,.44),uNight),vInk);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const lines = new T.LineSegments(geometry, material);
  lines.renderOrder = 3;
  return {
    lines, frame,
    attach(buf: Buf, mesh: T.Mesh<T.BufferGeometry, T.Material>) {
      const wash = new Float32Array(buf.len / 3);
      wash.set(weights.get(buf)!);
      mesh.geometry.setAttribute('paperWash', new T.BufferAttribute(wash, 1));
      const mat = mesh.material, compile = mat.onBeforeCompile.bind(mat), key = mat.customProgramCacheKey();
      mat.onBeforeCompile = (shader, renderer) => {
        compile(shader, renderer);
        shader.vertexShader='attribute float paperWash; varying float vWash;\n'+shader.vertexShader
          .replace(/void\s+main\s*\(\s*\)\s*\{/, '$&\n vWash=paperWash;');
        shader.fragmentShader='varying float vWash;\n'+shader.fragmentShader
          .replace(/}\s*$/, 'gl_FragColor *= 1.-.92*vWash;\n}');
      };
      mat.customProgramCacheKey = () => key+'-paper';
    },
  };
}
