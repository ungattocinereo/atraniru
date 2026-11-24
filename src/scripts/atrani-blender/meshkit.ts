import * as THREE from 'three';

// Tiny geometry kit for the toy vehicles and boats: lofted boxes (a stack of trapezoid cross-sections
// along z), cylinders on the x axis, flat-shaded, one `aPart` id per face. Merged into one geometry.

export type Section = { z: number; wb: number; wt: number; y0: number; y1: number; cx?: number };
export type Faces = { side?: number; top?: number; bottom?: number; front?: number; rear?: number };

export class Kit {
  pos: number[] = [];
  nor: number[] = [];
  part: number[] = [];

  private tri(a: number[], b: number[], c: number[], part: number) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(nx, ny, nz); this.part.push(part); }
  }
  // Quad with vertices in counter-clockwise order seen from outside.
  quad(a: number[], b: number[], c: number[], d: number[], part: number) {
    this.tri(a, b, c, part); this.tri(a, c, d, part);
  }

  // Sections along +z; every section is a trapezoid (wb at y0, wt at y1), centred on cx.
  loft(sections: Section[], f: Faces = {}) {
    const side = f.side ?? 0, top = f.top ?? side, bottom = f.bottom ?? 2, front = f.front ?? side, rear = f.rear ?? side;
    const v = (s: Section) => {
      const cx = s.cx ?? 0;
      return { bl: [cx - s.wb, s.y0, s.z], br: [cx + s.wb, s.y0, s.z], tr: [cx + s.wt, s.y1, s.z], tl: [cx - s.wt, s.y1, s.z] };
    };
    for (let i = 0; i < sections.length - 1; i++) {
      const a = v(sections[i]), b = v(sections[i + 1]);
      this.quad(a.br, a.tr, b.tr, b.br, side); // +x
      this.quad(a.tl, a.bl, b.bl, b.tl, side); // -x
      this.quad(a.tl, b.tl, b.tr, a.tr, top);
      this.quad(a.bl, a.br, b.br, b.bl, bottom);
    }
    const a = v(sections[0]), z = v(sections[sections.length - 1]);
    this.quad(a.bl, a.tl, a.tr, a.br, rear);
    this.quad(z.br, z.tr, z.tl, z.bl, front);
  }

  // A box centred at (cx, cy, cz) with full sizes; optional inset of the top face (soft, rounded look).
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, f: Faces | number = 0, inset = 0, insetEnds = 0) {
    const faces = typeof f === 'number' ? { side: f } : f;
    const hx = sx / 2, hz = sz / 2;
    this.loft([
      { z: cz - hz, wb: hx, wt: hx - inset, y0: cy - sy / 2, y1: cy + sy / 2, cx },
      { z: cz - hz + insetEnds, wb: hx, wt: hx - inset, y0: cy - sy / 2, y1: cy + sy / 2, cx },
      { z: cz + hz - insetEnds, wb: hx, wt: hx - inset, y0: cy - sy / 2, y1: cy + sy / 2, cx },
      { z: cz + hz, wb: hx, wt: hx - inset, y0: cy - sy / 2, y1: cy + sy / 2, cx },
    ].filter((_, i, arr) => insetEnds > 0 || (i === 0 || i === arr.length - 1)), faces);
  }

  // Cylinder with its axis along x (a wheel).
  wheel(cx: number, cy: number, cz: number, r: number, w: number, part = 2, seg = 10) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a: number, x: number) => [cx + x, cy + Math.sin(a) * r, cz + Math.cos(a) * r];
      this.quad(p(a1, w / 2), p(a1, -w / 2), p(a0, -w / 2), p(a0, w / 2), part);
      this.tri([cx + w / 2, cy, cz], p(a1, w / 2), p(a0, w / 2), part);
      this.tri([cx - w / 2, cy, cz], p(a0, -w / 2), p(a1, -w / 2), part);
    }
  }

  // Cylinder with a vertical axis (funnel, mast, lamp).
  post(cx: number, y0: number, cz: number, r: number, h: number, part: number, seg = 8, rTop = r) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const b = (a: number): number[] => [cx + Math.cos(a) * r, y0, cz + Math.sin(a) * r];
      const t = (a: number): number[] => [cx + Math.cos(a) * rTop, y0 + h, cz + Math.sin(a) * rTop];
      this.quad(b(a1), b(a0), t(a0), t(a1), part);
      this.tri([cx, y0 + h, cz], t(a1), t(a0), part);
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    return g;
  }
}

// Part ids shared by the toy shaders.
export const PART = {
  tint: 0, glass: 1, dark: 2, trim: 3, head: 4, tail: 5, tint2: 6, helmet: 7, roof: 8, light: 9, window: 10, deck: 11, funnel: 12, hull: 13,
} as const;

// Shared GLSL: clay colours by part, flat soft shading, night factor. `uMix` 0 day .. 1 night.
export const toyChunk = /* glsl */ `
  vec3 toyColour(float part, vec3 tint, vec3 tint2, float mix_) {
    vec3 c = tint;
    if (part > 0.5) c = vec3(0.19, 0.24, 0.32);              // 1 glass: dusty slate
    if (part > 1.5) c = vec3(0.12, 0.105, 0.11);             // 2 tyres, dark trim
    if (part > 2.5) c = vec3(0.62, 0.57, 0.52);              // 3 warm grey trim
    if (part > 3.5) c = mix(vec3(0.93, 0.86, 0.68), vec3(1.0, 0.8, 0.45), mix_); // 4 headlight
    if (part > 4.5) c = mix(vec3(0.66, 0.2, 0.17), vec3(1.0, 0.16, 0.1), mix_);  // 5 tail light
    if (part > 5.5) c = tint2;                                // 6
    if (part > 6.5) c = vec3(0.93, 0.87, 0.78);              // 7 helmet / skin, cream
    if (part > 7.5) c = vec3(0.93, 0.88, 0.8);               // 8 roof, cream
    if (part > 8.5) c = vec3(0.46, 0.58, 0.64);              // 9 light stripe, muted teal
    if (part > 9.5) c = mix(vec3(0.25, 0.3, 0.38), vec3(1.0, 0.78, 0.42), mix_); // 10 windows: lit warm at night
    if (part > 10.5) c = vec3(0.72, 0.62, 0.52);             // 11 deck, warm sand
    if (part > 11.5) c = tint2;                               // 12 funnel
    if (part > 12.5) c = vec3(0.34, 0.31, 0.33);             // 13 dark hull
    return c;
  }
  // Soft clay shading: light top, slightly darker and warmer-lilac sides, no hard contrast.
  vec3 toyShade(vec3 n) {
    float up = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
    float side = clamp(dot(n, normalize(vec3(-0.4, 0.2, 0.85))) * 0.5 + 0.5, 0.0, 1.0);
    vec3 shadow = vec3(0.74, 0.69, 0.80);
    vec3 lit = vec3(1.04, 1.0, 0.94);
    float k = clamp(0.25 + 0.5 * up + 0.35 * side, 0.0, 1.0);
    return mix(shadow, lit, k);
  }
  vec3 toyNight(vec3 c, float mix_) { return mix(c, c * vec3(0.05, 0.065, 0.12), mix_); }
`;
