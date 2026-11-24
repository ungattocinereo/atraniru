import * as THREE from 'three';

export const CLOUD_TRACKS = 6;

const TAU = Math.PI * 2;
const SURF_CYCLE_SECONDS = 6.6;
const SWELL_ORIENTATION = [new THREE.Vector2(0.25, 1).normalize(), new THREE.Vector2(-0.53, 0.85).normalize()];
const SWELL_PRIMARY_K = TAU / 40;
const SWELL_SECONDARY_K = TAU / 66;
const SWELL_SECONDARY_SPEED = 0.58;

export function sampleSwell(x: number, z: number, time: number): number {
  const [primary, secondary] = SWELL_ORIENTATION;
  const bend = 0.5 * Math.sin(x * 0.035) + 0.30 * Math.sin((x + z) * 0.021);
  const a = (x * primary.x + z * primary.y) * SWELL_PRIMARY_K + time * TAU / SURF_CYCLE_SECONDS + bend;
  const b = (x * secondary.x + z * secondary.y) * SWELL_SECONDARY_K + time * SWELL_SECONDARY_SPEED;
  return Math.cos(a) * (0.13 + 0.09 * Math.cos(b)) + 0.13 * Math.cos(b);
}

export const SWELL_GLSL = /* glsl */ `
  const vec2 SWELL_PRIMARY_DIR = vec2(${SWELL_ORIENTATION[0].x}, ${SWELL_ORIENTATION[0].y});
  const vec2 SWELL_SECONDARY_DIR = vec2(${SWELL_ORIENTATION[1].x}, ${SWELL_ORIENTATION[1].y});
  const float SWELL_PRIMARY_K = ${SWELL_PRIMARY_K};
  const float SWELL_SECONDARY_K = ${SWELL_SECONDARY_K};
  const float SWELL_SECONDARY_SPEED = ${SWELL_SECONDARY_SPEED};
  vec2 swellPhases(vec2 p, float time) {
    float bend = 0.5 * sin(p.x * 0.035) + 0.30 * sin((p.x + p.y) * 0.021);
    return vec2(dot(p, SWELL_PRIMARY_DIR) * SWELL_PRIMARY_K + time * TAU / SURF_CYCLE + bend,
      dot(p, SWELL_SECONDARY_DIR) * SWELL_SECONDARY_K + time * SWELL_SECONDARY_SPEED);
  }
`;

export const SURF_GLSL = /* glsl */ `
  const float SURF_CYCLE = ${SURF_CYCLE_SECONDS};
  const float TAU = 6.2831853;

  float shoreSand(vec2 p) {
    // The lido and the boat beach on either side of the Dragone.
    return smoothstep(-56.0, -45.0, p.x) * (1.0 - smoothstep(33.0, 43.0, p.x))
      * smoothstep(27.0, 37.0, p.y) * (1.0 - smoothstep(103.0, 117.0, p.y));
  }

  float surfPhase(vec2 p, float time) {
    return fract(time / SURF_CYCLE + 0.052 * sin(p.x * 0.23) + 0.028 * sin(p.x * 0.45) + 0.16);
  }

  float surfLine(float phase) {
    return mix(12.0, -0.8, smoothstep(0.03, 0.57, phase));
  }

  // Broad alternating tongues of swash, shared by the sea and the wet sand.
  float surfScallops(vec2 p) {
    return 0.5 + 0.5 * sin(p.x * 0.61 + 1.35 * sin(p.x * 0.21) + p.y * 0.39);
  }

  float surfLobes(vec2 p) {
    return 0.5 + 0.5 * sin(p.x * 0.44 - p.y * 0.63 + 0.68 * sin(p.x * 0.72));
  }

  // Same route and meander as dragone_path() in scripts/atrani-blender/style.py.
  vec2 dragone(vec2 p) {
    vec2 a = vec2(-19.5, 34.3);
    vec2 b = vec2(3.5, 77.0);
    vec2 d = normalize(b - a);
    vec2 q = p - a;
    float s = dot(q, d);
    float across = dot(q, vec2(d.y, -d.x));
    float taper = smoothstep(0.0, 1.0, clamp(s / 7.0, 0.0, 1.0) * clamp((48.5 - s) / 6.0, 0.0, 1.0));
    float meander = 1.2 * sin(TAU * s / 17.0 + 0.6) * taper;
    return vec2(s, across - meander);
  }
`;

type ShoreSurface = {
  time: THREE.IUniform<number>;
  chart: THREE.IUniform<THREE.Texture>;
  bounds: THREE.IUniform<THREE.Vector4>;
  seaLevel: number;
};

export function createShoreSurface(
  parent: THREE.Object3D,
  near: THREE.ShaderMaterial,
  { time, chart, bounds, seaLevel }: ShoreSurface,
): () => void {
  const shore = parent.getObjectByName('shore');
  if (!shore) return () => {};

  // The shore shares its original live atlas and lighting uniform objects with the town.
  const material = new THREE.ShaderMaterial({
    vertexShader: near.vertexShader,
    fragmentShader: near.fragmentShader.replace(
      '  void main() {',
      `
      ${SURF_GLSL}
      uniform float uSurfClock, uSeaLevel;
      uniform vec4 uSurfBounds;
      uniform sampler2D uSurfChart;
      void main() {`,
    ).replace(
      '    gl_FragColor = vec4(colour, alpha);',
      `
      vec2 p = vWorld.xz;
      vec2 channel = dragone(p);
      float inChannel = smoothstep(0.0, 3.0, channel.x) * (1.0 - smoothstep(45.0, 49.0, channel.x));
      // Preserve the modeled banks: only the sea-green centre of the authored stream flows.
      float river = smoothstep(0.04, 0.13, vColor.g - vColor.r) * inChannel
        * (1.0 - smoothstep(1.2, 2.5, abs(channel.y)));
      float drift = sin(channel.x * 1.24 - uSurfClock * 1.9 + sin(channel.y * 1.3));
      float driftAA = 1.0 - smoothstep(0.7, 2.4, fwidth(channel.x));
      colour *= 1.0 + 0.20 * river * drift * driftAA * mix(1.0, 0.44, uMix);

      float sand = shoreSand(p) * (1.0 - smoothstep(0.30, 0.49, vColor.r));
      if (sand > 0.0 && vWorld.y < uSeaLevel + 1.90) {
        vec2 uv = vec2((p.x - uSurfBounds.x) / uSurfBounds.z, (uSurfBounds.y - p.y) / uSurfBounds.w);
        float d = texture2D(uSurfChart, uv).r * 32.0 - 8.0;
        float phase = surfPhase(p, uSurfClock);
        float rel = surfScallops(p);
        float reach = mix(2.8, 6.4, rel);
        float flooded = smoothstep(0.32, 0.61, phase);
        float dries = 1.0 - smoothstep(0.69, 1.0, phase);
        float height = 1.0 - smoothstep(0.90, 1.90, vWorld.y - uSeaLevel);
        float wet = smoothstep(-reach - 1.1, -reach + 0.65, d) * flooded * dries;
        float damp = smoothstep(-2.1, 0.1, d);
        wet = max(wet, 0.23 * damp) * sand * height;
        colour *= 1.0 - mix(0.57, 0.43, uMix) * wet;
        vec3 sky = mix(vec3(0.68, 0.48, 0.32), vec3(0.027, 0.040, 0.09), uMix);
        colour += wet * sky * 0.08;
        // The breaker rides briefly onto the sand and disintegrates into short, soft flecks.
        float bubbles = smoothstep(0.38, 0.55, phase) * (1.0 - smoothstep(0.57, 0.68, phase));
        float edge = surfLine(phase) - 0.8 * rel;
        float foam = (1.0 - smoothstep(0.45, 1.35, abs(d - edge)))
          * smoothstep(0.39, 0.72, rel * surfLobes(p)) * bubbles * sand * height;
        colour = mix(colour, mix(vec3(0.75, 0.68, 0.57), vec3(0.053, 0.085, 0.13), uMix), 0.45 * foam);
      }
      gl_FragColor = vec4(colour, alpha);`,
    ),
    defines: { ...near.defines },
    uniforms: {
      ...near.uniforms,
      uSurfClock: time,
      uSurfBounds: bounds,
      uSurfChart: chart,
      uSeaLevel: { value: seaLevel },
    },
    vertexColors: true,
  });
  const meshes: THREE.Mesh[] = [];
  shore.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && mesh.material === near) {
      mesh.material = material;
      meshes.push(mesh);
    }
  });
  return () => {
    for (const mesh of meshes) mesh.material = near;
    material.dispose();
  };
}
