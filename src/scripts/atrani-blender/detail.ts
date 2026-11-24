import * as THREE from 'three';

// Two seamless grain frequencies in one tiny RG texture, generated once from
// a fixed integer seed. Mipmaps average the grain as the camera pulls back.
export function createClayGrain(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 2);
  let state = 287301;
  const grid = (size: number) => Float32Array.from({ length: size * size }, () => {
    state = Math.imul(state, 1664525) + 1013904223 | 0;
    return (state >>> 0) / 0xffffffff;
  });
  const coarse = grid(8), fine = grid(32);
  function noise(values: Float32Array, side: number, x: number, y: number) {
    const sx = x * side / size, sy = y * side / size;
    const ix = Math.floor(sx), iy = Math.floor(sy);
    const tx = sx - ix, ty = sy - iy;
    const wx = tx * tx * (3 - 2 * tx), wy = ty * ty * (3 - 2 * ty);
    const a = iy * side, b = ((iy + 1) % side) * side, next = (ix + 1) % side;
    const top = values[a + ix] * (1 - wx) + values[a + next] * wx;
    const bottom = values[b + ix] * (1 - wx) + values[b + next] * wx;
    return top * (1 - wy) + bottom * wy;
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = 2 * (y * size + x);
      data[i] = Math.round(255 * noise(fine, 32, x, y));
      data[i + 1] = Math.round(255 * noise(coarse, 8, x, y));
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGFormat);
  texture.name = 'Creta clay grain';
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// Matches detail.py. Phase widths are in cycles, with the footprint measured
// from world-space derivatives so mortar and tile relief fade before aliasing.
export const CLAY_DETAIL_GLSL = /* glsl */ `
  uniform sampler2D uClayGrain;
  uniform float uClaySeaLevel;
  varying float vClaySurface;
  varying vec3 vClayLocal;

  float detailVisibility(float footprint) {
    return 1.0 - smoothstep(0.30, 0.66, footprint);
  }

  float seam(float coordinate, float width, float footprint) {
    float a = abs(fract(coordinate + 0.5) - 0.5);
    return 1.0 - smoothstep(width, width + max(0.045, 0.48 * footprint), a);
  }

  vec2 phaseWidth(vec2 dx, vec2 dy) {
    return abs(dx) + abs(dy);
  }

  // Soft, rounded joints, alternating half bond. On shallow facades, the
  // vertical row can remain visible after the far smaller perpends fade out.
  float laidSurface(vec2 cell, vec2 width, float rowWidth, float endWidth) {
    float row = seam(cell.y, rowWidth, width.y) * detailVisibility(width.y);
    float end = seam(cell.x + 0.5 * floor(cell.y), endWidth, width.x)
      * detailVisibility(max(width.x, width.y));
    return max(row, end);
  }

  vec3 clayDetail(vec3 base, vec3 p, float ground) {
    vec3 dx = dFdx(p), dy = dFdy(p);
    vec3 dlx = dFdx(vClayLocal), dly = dFdy(vClayLocal);
    float footprint = max(length(dx), length(dy));
    float tag = 255.0 - floor(vClaySurface * 255.0 + 0.5);
    if (tag < 1.0 || tag > 9.0) return base;

    vec3 n = normalize(cross(dx, dy));
    vec3 across = vec3(n.z, 0.0, -n.x);
    across = length(across) > 0.12 ? normalize(across) : vec3(0.919, 0.0, 0.394);
    vec3 slope = normalize(cross(n, across));
    vec2 wall = vec2(dot(p, across), p.y);
    vec2 wallDx = vec2(dot(dx, across), dx.y);
    vec2 wallDy = vec2(dot(dy, across), dy.y);

    if (tag == 1.0 || tag == 9.0) {
      // Patches of limewash, low chalk relief and dampness at the foot.
      vec2 grains = textureGrad(uClayGrain, wall / 9.0, wallDx / 9.0, wallDy / 9.0).rg;
      float textureTone = (grains.r - 0.5) * 0.115 * detailVisibility(footprint * 2.0);
      float wash = (grains.g - 0.5) * 0.11;
      float foot = ground > -1e4 ? 1.0 - smoothstep(0.6, 4.7 + grains.g * 2.0, p.y - ground) : 0.0;
      float trimShade = tag == 9.0 ? 0.045 * (1.0 - abs(n.y)) : 0.0;
      float patina = foot * (0.065 + 0.09 * grains.g) + trimShade;
      return base * (1.0 + textureTone + wash) * mix(vec3(1.0), vec3(0.72, 0.62, 0.51), patina);
    }

    if (tag == 2.0) {
      // Barrel tiles: the roll follows the pitch of each section; the darker
      // head-lap runs across the roof. Broad glaze avoids razor-thin speculars.
      vec2 scale = vec2(2.16, 1.67);
      vec2 tile = vec2(dot(p, across), dot(p, slope)) * scale;
      vec2 width = phaseWidth(vec2(dot(dx, across), dot(dx, slope)) * scale,
                              vec2(dot(dy, across), dot(dy, slope)) * scale);
      float curved = 1.0 - abs(fract(tile.x) * 2.0 - 1.0);
      curved = curved * curved * detailVisibility(width.x);
      float overlap = seam(tile.y, 0.06, width.y) * detailVisibility(width.y);
      return base * (1.0 + 0.20 * curved - 0.22 * overlap - 0.042 * detailVisibility(width.x));
    }

    if (tag == 3.0) {
      // Travertine and limestone on the arcade and retaining walls.
      vec2 scale = vec2(0.71, 1.70);
      vec2 uv = wall * scale;
      vec2 width = phaseWidth(wallDx * scale, wallDy * scale);
      vec2 grain = textureGrad(uClayGrain, wall / 10.0, wallDx / 10.0, wallDy / 10.0).rg;
      uv.x += 0.15 * (grain.g - 0.5);
      float joints = laidSurface(uv, width, 0.045, 0.025);
      float lip = seam(uv.y - 0.15, 0.058, width.y) * detailVisibility(width.y);
      return base * (1.0 + 0.15 * (grain.g - 0.5) + lip * 0.065 - 0.27 * joints);
    }

    vec2 plan = vec2(0.946 * p.x + 0.324 * p.z, 0.946 * p.z - 0.324 * p.x);
    vec2 planDx = vec2(0.946 * dx.x + 0.324 * dx.z, 0.946 * dx.z - 0.324 * dx.x);
    vec2 planDy = vec2(0.946 * dy.x + 0.324 * dy.z, 0.946 * dy.z - 0.324 * dy.x);
    if (tag == 4.0 || tag == 8.0) {
      vec2 scale = tag == 8.0 ? vec2(1.08, 1.46) : vec2(1.33, 1.90);
      vec2 uv = plan * scale;
      vec2 width = phaseWidth(planDx * scale, planDy * scale);
      vec2 grain = textureGrad(uClayGrain, plan / 10.0, planDx / 10.0, planDy / 10.0).rg;
      uv.x += (grain.g - 0.5) * 0.22;
      float joints = laidSurface(uv, width, 0.040, 0.024);
      float stone = (grain.r - 0.5) * 0.14 * detailVisibility(max(width.x, width.y));
      return base * (1.0 + stone - (tag == 8.0 ? 0.14 : 0.24) * joints);
    }

    if (tag == 5.0) {
      vec2 grain = textureGrad(uClayGrain, plan / 7.0, planDx / 7.0, planDy / 7.0).rg;
      float powder = (grain.r - 0.5) * 0.2 * detailVisibility(footprint * 2.0);
      // The white wash covers the last few decimetres. Extend the damp
      // gradient up the beach so the wet strip stays visible above the foam.
      float wet = 1.0 - smoothstep(0.25, 1.48 + 0.20 * grain.g, p.y - uClaySeaLevel);
      return base * (0.94 + 0.17 * (grain.g - 0.5) + powder * (1.0 - 0.7 * wet))
        * mix(vec3(1.0), vec3(0.63, 0.70, 0.75), wet);
    }

    if (tag == 6.0) {
      vec2 plank = vClayLocal.xz * vec2(2.2, 0.23);
      vec2 ax = dlx.xz * vec2(2.2, 0.23), ay = dly.xz * vec2(2.2, 0.23);
      float width = abs(ax.x) + abs(ay.x);
      float tight = detailVisibility(width);
      float grain = textureGrad(uClayGrain, plank * 0.6, ax * 0.6, ay * 0.6).r;
      float join = seam(plank.x, 0.07, width) * tight;
      return base * mix(vec3(1.0), vec3(0.91, 0.74, 0.56), 0.24 * smoothstep(0.45, 0.9, n.y))
        * (1.0 + (grain - 0.5) * tight * 0.21 - join * 0.23);
    }

    // The broad canopy stripes come from the existing pigment sectors.
    // Layer fine woven dimples and softly shade the sloping canvas.
    vec2 grain = textureGrad(uClayGrain, plan * 0.43, planDx * 0.43, planDy * 0.43).rg;
    float canvas = (grain.r - 0.5) * 0.20 * detailVisibility(footprint * 3.0);
    return base * (0.94 + 0.06 * abs(n.y) + canvas + 0.12 * (grain.g - 0.5));
  }
`;
