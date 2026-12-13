// `?wc=jp`: the painted town of watercolor-a.ts as a sheet of ink and wash (docs/concepts/hero-jp/concept-sumie.jpg).
//
// It is the same model, the same atlases and the same passes. This file only holds what differs, as pieces of GLSL that
// watercolor-a.ts puts into its shaders behind the uniform `uJp`, and the frame of the camera:
//   - walls lose most of their pigment and come out as paper with a pale wash, the violet shadows turn to a light slate;
//   - a thin slate line from the edges of the model and of the paint, pressed and lifted by a noise fixed to the world;
//   - the real relief of the mountain as an ink wash that dissolves with the distance from the houses (world space);
//   - a pale aqua sea.
// Nothing here is tied to the pixels of the screen, so nothing slides while the camera moves.
// This file must not import watercolor-a.ts (that one imports this).

// Walls, roofs, shutters: `v` is the display colour of the bake.
export const JP_NEAR = /* glsl */ `
      if (uJp > 0.5) v = jpWash(v);`;

export const JP_HEAD = /* glsl */ `
  uniform float uJp;
  vec3 jpWash(vec3 v) {
    float top = max(v.r, max(v.g, v.b)), low = min(v.r, min(v.g, v.b));
    float chroma = (top - low) / max(top, 0.01), grey = dot(v, vec3(0.30, 0.56, 0.14));
    // The violet of the cast shadows becomes a cool light slate: ink thinned with water.
    float lilac = smoothstep(0.0, 0.06, v.b - v.g) * smoothstep(-0.10, 0.0, v.b - v.r);
    v = mix(v, grey * vec3(0.955, 0.985, 1.03), 0.80 * lilac);
    // Plaster keeps a breath of its colour, tiles, shutters and the dome keep most of theirs, darks stay dark.
    float keep = mix(0.40, 0.82, smoothstep(0.10, 0.46, chroma));
    keep = mix(keep, 0.34, lilac * (1.0 - smoothstep(0.30, 0.50, chroma)));
    keep = max(keep, 0.88 * (1.0 - smoothstep(0.34, 0.60, top)));
    v = 1.0 - (1.0 - v) * keep;
    // Greens lean to the cool green of the shutters of the sheet.
    float leaf = smoothstep(0.02, 0.10, v.g - max(v.r, v.b * 0.96));
    v = mix(v, v * vec3(0.90, 1.0, 0.95), leaf);
    // Grey darks (the bake's shadow under the arches, soot on plaster) are mottled at the size of a texel of the atlas.
    // On this sheet they are one flat pale wash of slate; the pen says the rest.
    float top2 = max(v.r, max(v.g, v.b)), grey2 = 1.0 - smoothstep(0.10, 0.24, (top2 - min(v.r, min(v.g, v.b))) / max(top2, 0.01));
    v = mix(v, max(v, vec3(0.735, 0.752, 0.785) + 0.22 * (v - 0.5)), 0.9 * grey2);
    return v;
  }
`;

// Window panes: grey-green touches.
export const JP_GLASS = /* glsl */ `
      if (uJp > 0.5) {
        v = mix(vec3(0.33, 0.47, 0.44), vec3(0.52, 0.64, 0.60), smoothstep(0.1, 0.9, fract(vPhase * 7.31)));
        if (vWorld.y < 14.0) v *= 0.80;
      }`;

// The mountain: needs `place`, `away`, `off`, `v` of HINT_PAINT and writes `hint`.
// One grey-green wash over the real relief: denser on the slopes that face away from the sun and in a few pools,
// thin on the lit ones, gone with the distance from the houses, with the height and towards the open sea.
export const JP_MOUNTAIN = /* glsl */ `
          float broad = nFbm(place, 46.0), pool = nFbm2(place * vec2(0.7, 1.0) + 500.0, 30.0), tooth = nFine(place, 2.4);
          // The light of the bake, not the faces of the relief: those would show as facets.
          float form = smoothstep(0.10, 0.50, 1.0 - dot(texture2D(uWcFar, vWcUv).rgb, vec3(0.3333)));
          vec2 from = (vWorld.xz - vec2(-30.0, -95.0)) / vec2(300.0, 250.0);
          float reach = (1.0 - smoothstep(0.62, 1.12, length(from) + 0.13 * broad + 0.05 * pool))
            * (1.0 - smoothstep(110.0, 215.0, vWorld.y + 20.0 * broad + 8.0 * pool))
            * smoothstep(1.5, 9.0, vWorld.y + 1.5 * pool);
          // East of the coast road the low ground is not part of the sheet (HINT_PAINT cuts the model there): the wash
          // runs out before that line, in tongues, like it does at the left of the town.
          reach *= mix(1.0 - smoothstep(98.0, 120.0, vWorld.x + 9.0 * broad + 5.0 * pool), 1.0, smoothstep(30.0, 48.0, vWorld.y + 5.0 * pool));
          // Wet in wet: the wash runs in tongues, and leaves the paper bare where the brush was lifted.
          float lifted = smoothstep(0.75, 1.55, nFbm(place * vec2(0.55, 1.0) + 900.0, 60.0) + 0.35 * pool);
          float body = (0.30 + 0.52 * form + 0.24 * smoothstep(-0.4, 1.3, pool) + 0.16 * broad) * (1.0 - 0.72 * lifted);
          // Ridges behind one another: each is dark at its crest and thins downwards into the mist of the next one.
          float crest = fract((vWorld.y + 0.16 * vWorld.z + 13.0 * broad + 5.0 * pool) / 44.0);
          body *= mix(0.74, 1.30, crest * crest * (1.0 - smoothstep(0.90, 1.0, crest)));
          body *= 1.0 + 0.07 * tooth;
          // Close to the houses the hill is greener, farther off it is ink.
          vec3 ink = mix(vec3(0.47, 0.36, 0.50), vec3(0.50, 0.44, 0.47), smoothstep(20.0, 70.0, away + 10.0 * broad));
          ink = mix(ink, vec3(0.52, 0.33, 0.60), smoothstep(0.5, 1.4, nFbm2(place + 77.0, 22.0)) * 0.55);
          hint = exp(-ink * max(body, 0.0) * 1.9 * reach * (1.0 - off));`;

// The sea: `d0` is the distance to the shore in metres with a little noise.
export const JP_SEA = /* glsl */ `
      if (uJp > 0.5) {
        v = mix(vec3(0.905, 0.958, 0.946), vec3(0.745, 0.890, 0.872), smoothstep(1.0, 34.0, d0));
        v = mix(v, vec3(0.690, 0.862, 0.858), smoothstep(40.0, 150.0, d0));
      }`;

// The pen. `edge` = fine and deep edges of the model, share of town, edges of the paint; `place` is fixed to the world.
// Writes `col`. Thin, slate, never a closed outline: the pressure changes along the line and the tip lifts now and then.
export const JP_LINES = /* glsl */ `
      float pressure = 0.50 + 0.50 * smoothstep(-0.9, 0.9, nFbm(place + 40.0, 6.0));
      float lifts = smoothstep(-1.75, -0.85, nOne(place + 13.0, 2.2)) * (0.72 + 0.28 * smoothstep(-0.6, 0.6, nOne(place, 0.7)));
      // The line comes finished from INK_PASS (watercolor-a.ts): one pixel and a half wide, with its coverage.
      float pen = max(max(edge.g * 0.84, edge.r * 0.72), edge.a * 0.44);
      pen *= pressure * lifts * (1.0 - 0.35 * dark) * (1.0 - 0.45 * dusk) * smoothstep(0.1, 0.6, area) * edge.b * uLines;
      pen *= smoothstep(8.0, 60.0, min(rimPx.x, rimPx.y));
      col *= 1.0 - min(pen, 0.94) * (1.0 - mix(vec3(0.21, 0.25, 0.33), vec3(0.50, 0.58, 0.72), dusk));`;

// The frame of the concept: from the sea, well above the town, the road with its arches across the middle, church and
// bell tower at the right, the beach in front. Degrees and the numbers of PAINTED_VIEW (watercolor-a.ts).
export const JP_START = { azimuthDeg: 19, polarDeg: 23 };
export const JP_VIEW = {
  // A wide screen: the camera stands well back and looks lower, and the lens is shifted so that the town is the right
  // and upper part of the sheet (houses from a third of the width, bell tower at 87 %, clear of the header). The left
  // third is paper and hill wash, the lower quarter open sea: the title stands there at the left, the controls at the
  // right, on one line (paper-scene.css, `data-sheet="jp"`).
  // The town is seven tenths of the width. At that size the breakwater would lie under the title, so the wide view
  // looks from 14 degrees further south: the breakwater then lies right of the seal and below it, in open water, and
  // the drift swings the other way, which takes it further from the title, not across it.
  towerX: 0.875, wideStep: 1.25, wideRise: -42, deskRise: 10,
  wideAzDeg: -14, wideTravel: { dq: 0, dazDeg: -3, dpolDeg: 2, polEndDeg: 0 },
  width: 116, phoneDrop: -3,                   // a phone sees the church with the road and the rocks under it, below the title
  // The idle drift: a slow swing about the tower and back.
  travel: { dq: 0, dazDeg: 9, dpolDeg: 2, polEndDeg: 0 },
};

type Numbers = Record<string, unknown>;
let saved: { start: Numbers; view: Numbers } | undefined;
// Puts the frame of the sheet into the two view records of the scene, or takes it out again (the records are shared
// by every visit of the page, and the next one may be `?wc=a`).
export function setJpView(on: boolean, start: Numbers, view: Numbers) {
  if (on && !saved) {
    saved = { start: { ...start }, view: { ...view } };
    Object.assign(start, JP_START);
    Object.assign(view, JP_VIEW);
  } else if (!on && saved) {
    Object.assign(start, saved.start);
    Object.assign(view, saved.view);
    saved = undefined;
  }
}
