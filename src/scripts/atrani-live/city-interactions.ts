import * as T from 'three';
import { rng } from './build';
import { coastZ, shoreY } from './plan';

export type CityAction = 'smoke' | 'fireworks';
export const cityActionDuration = { smoke: 5.9, fireworks: 6.9 };
const stillAge = { smoke: 2.55, fireworks: 2.48 };
const smooth = T.MathUtils.smoothstep;

type Effect = {
  object: T.Object3D;
  draw: (age: number) => void;
};

function colouredSmoke(): Effect {
  const quad = new T.PlaneGeometry(1, 1);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(quad.index);
  geometry.setAttribute('position', quad.getAttribute('position'));
  geometry.setAttribute('uv', quad.getAttribute('uv'));
  const random = rng(179), parameters: number[] = [];
  const puffs = 150;
  for (let i = 0; i < puffs; i++) {
    parameters.push((i % 5 - 2) / 2, 2.7 * Math.floor(i / 5) / (puffs / 5 - 1), random(), random());
  }
  geometry.setAttribute('puff', new T.InstancedBufferAttribute(new Float32Array(parameters), 4));
  geometry.instanceCount = puffs;
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { age: { value: 0 } },
    vertexShader: `
      attribute vec4 puff;
      uniform float age;
      varying vec2 localUv;
      varying vec3 tint;
      varying float density, noiseSeed;
      void main() {
        float t = age - puff.y;
        float drift = clamp(t, 0., 3.2);
        float angle = puff.x * .85;
        float travel = 8.6 * drift - .85 * drift * drift;
        vec3 centre = vec3(sin(angle) * travel, cos(angle) * travel, 0.);
        centre.x += .27 * drift * drift + sin(drift * 1.8 + puff.z * 6.28) * drift * .32;
        centre.y += (puff.z - .5) * drift * .65;
        centre.z += (puff.w - .5) * (.22 + drift * .72);
        vec4 view = modelViewMatrix * vec4(centre, 1.);
        float size = (.6 + drift * 1.65) * (.82 + puff.w * .45);
        view.xy += position.xy * size;
        gl_Position = projectionMatrix * view;
        localUv = uv;
        tint = puff.x < -.25 ? mix(vec3(.018,.32,.17),vec3(.11,.59,.34),puff.z)
             : puff.x > .25 ? mix(vec3(.86,.052,.085),vec3(1.,.24,.16),puff.z)
             : vec3(1.,.95,.81);
        density = smoothstep(-.04,.18,t) * (1. - smoothstep(1.95,3.2,t));
        noiseSeed = puff.z * 13. + drift * .37;
      }`,
    fragmentShader: `
      varying vec2 localUv;
      varying vec3 tint;
      varying float density, noiseSeed;
      float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main() {
        vec2 p=localUv*2.-1.;
        float billow=noise(p*3.+noiseSeed)*.22 + noise(p*8.-noiseSeed)*.09;
        float a=(1.-smoothstep(.37,.97,length(p)+.13-billow)) * density * .5;
        if(a < .004) discard;
        gl_FragColor=vec4(tint*(.90+.13*p.y+billow),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const object = new T.Mesh(geometry, material);
  // Keep the origin on the narrow strip of sand between the lido and the water.
  const x = 7, z = coastZ(x) - .93;
  object.position.set(x, shoreY(x, z) + .08, z);
  object.rotation.y = .22;
  object.frustumCulled = false;
  object.renderOrder = 4;
  return { object, draw(age) { material.uniforms.age.value = age; } };
}

// Draw each shell with one buffer of tapered-in-colour trails, including the rising comet.
function nightFireworks(): Effect {
  const object = new T.Group(), random = rng(611);
  const shells = [
    { x: -19, y: 33, z: -8, delay: 0, radius: 9, color: '#ffc67b' },
    { x:  10, y: 40, z: -12, delay: .45, radius: 13, color: '#ffae9d' },
    { x:  37, y: 35, z: -6, delay: .98, radius: 10.5, color: '#9ae8db' },
    { x:  -5, y: 36, z: -10, delay: 2.38, radius: 11, color: '#f9c4de' },
    { x:  22, y: 41, z: -11, delay: 3.35, radius: 13.5, color: '#ffde8c' },
  ];
  const renderShells = shells.map(({ x, y, z, delay, radius: shellRadius, color }) => {
    const sparks = 64, segments = 6;
    const count = sparks * segments * 2;
    const directions: T.Vector3[] = [], colors: number[] = [];
    for (let i = 0; i < sparks; i++) {
      const height = 1 - 2 * (i + 0.5) / sparks, radius = Math.sqrt(1 - height * height);
      const theta = i * 2.399963 + random() * 0.1;
      directions.push(new T.Vector3(radius * Math.cos(theta), height, radius * Math.sin(theta))
        .multiplyScalar(shellRadius * (0.8 + 0.2 * random())));
      const tint = new T.Color(i % 8 === 0 ? '#fff0d0' : color);
      for (let j = 0; j < segments; j++) {
        for (const k of [j, j + 1]) {
          const light = .32 + 3.6 * (1 - k / segments) ** 1.5;
          colors.push(tint.r * light, tint.g * light, tint.b * light);
        }
      }
    }
    const geometry = new T.BufferGeometry();
    const vertices = new T.Float32BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position', vertices);
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    const material = new T.LineBasicMaterial({
      transparent: true, vertexColors: true, blending: T.AdditiveBlending, depthWrite: false,
    });
    const lines = new T.LineSegments(geometry, material);
    lines.position.set(x, y, z);
    lines.frustumCulled = false;
    lines.renderOrder = 5;
    object.add(lines);

    const tips = new T.BufferGeometry();
    const stars = new T.Float32BufferAttribute(new Float32Array(sparks * 3), 3).setUsage(T.DynamicDrawUsage);
    tips.setAttribute('position', stars);
    const glow = new T.PointsMaterial({
      color: new T.Color(color).multiplyScalar(4.6),
      size: 1.35, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    });
    glow.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_particle_fragment>', `
        #include <map_particle_fragment>
        float radial = length(gl_PointCoord - .5) * 2.;
        diffuseColor.a *= 1. - smoothstep(.15, 1., radial);
      `);
    };
    const heads = new T.Points(tips, glow);
    heads.position.copy(lines.position);
    heads.frustumCulled = false;
    heads.renderOrder = 6;
    object.add(heads);
    return (age: number) => {
      const t = age - delay, burst = t - .77;
      heads.visible = lines.visible = t >= 0 && burst < 2.67;
      if (!lines.visible) return;
      if (burst < 0) {
        const rise = t / .77, height = -13 * (1 - rise) ** 1.22;
        vertices.setXYZ(0, -.26 * (1 - rise), height, 0);
        vertices.setXYZ(1, -.28 * (1 - rise), height - 1.4, 0);
        geometry.setDrawRange(0, 2);
        stars.setXYZ(0, vertices.getX(0), height, 0);
        tips.setDrawRange(0, 1);
        glow.opacity = material.opacity = .9;
      } else {
        geometry.setDrawRange(0, count);
        tips.setDrawRange(0, sparks);
        glow.opacity = material.opacity = 1 - smooth(burst, 1.5, 2.67);
        let out = 0;
        for (let spark = 0; spark < directions.length; spark++) {
          const direction = directions[spark];
          const first = out;
          for (let j = 0; j < segments; j++) {
            for (let end = j; end <= j + 1; end++) {
              const a = Math.max(0, burst - end / segments * (.35 + burst * .34));
              const travel = 1 - Math.exp(-a * 1.95);
              vertices.setXYZ(out++, direction.x * travel + .27 * a * a,
                direction.y * travel - .96 * a * a, direction.z * travel);
            }
          }
          stars.setXYZ(spark, vertices.getX(first), vertices.getY(first), vertices.getZ(first));
        }
      }
      stars.needsUpdate = true;
      vertices.needsUpdate = true;
    };
  });
  return { object, draw(age) { renderShells.forEach(render => render(age)); } };
}

export function cityInteractions() {
  const group = new T.Group();
  const effects: Record<CityAction, Effect> = {
    smoke: colouredSmoke(), fireworks: nightFireworks(),
  };
  const starts = new Map<CityAction, number>();
  for (const [name, {object}] of Object.entries(effects)) {
    object.name = name;
    object.visible = false;
    group.add(object);
  }

  function update(elapsed: number) {
    for (const [action, start] of starts) {
      const effect = effects[action], age = elapsed - start;
      if (age < cityActionDuration[action]) {
        effect.draw(Math.max(0, age));
      } else {
        effect.object.visible = false;
        starts.delete(action);
      }
    }
  }

  function trigger(action: CityAction, elapsed: number, still: boolean) {
    const effect = effects[action];
    starts.set(action, elapsed - (still ? stillAge[action] : 0));
    effect.object.visible = true;
    update(elapsed);
  }

  function clear() {
    for (const action of starts.keys()) effects[action].object.visible = false;
    starts.clear();
  }

  function dispose() {
    clear();
    group.removeFromParent();
    const geometries = new Set<T.BufferGeometry>(), materials = new Set<T.Material>();
    group.traverse(child => {
      if (child instanceof T.Mesh || child instanceof T.LineSegments || child instanceof T.Points) {
        geometries.add(child.geometry);
        materials.add(child.material as T.Material);
      }
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
    group.clear();
  }

  return { group, trigger, update, clear, dispose };
}
