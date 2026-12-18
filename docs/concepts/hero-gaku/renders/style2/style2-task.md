# style2 — delta work order (Gaku hero, Blender 5.3 headless)

Owner rejected style1: "нет. слишком слепо. больше деталей ярче и интереснее".
Measured in style1: paper share 0.58–0.64, sea max S 0.28, walls nearly white, windows fade to paper.
style2 = same pipeline, **full-colour painted town**, paper only as an outer margin. Where this order
conflicts with the "pale" guidance of blender-tz.md §7 or style1-task.md, this order wins.

Setup: copy `scripts/atrani-gaku/style1.py` → `style2.py`, `style1_check.py` → `style2_check.py`.
OUT = `build/atrani-gaku/review/style2/`. Iterate at W=1280, finals 2560x1440, 128 samples.
Frozen: CAMS K1–K3 (azimuth, target, lens), CHURCH camera, SEED, ink colour `#14203A`, paper `#FBF8F1`.
Not allowed: saving/editing any `.blend`; un-hiding `gaku_festival`. Runtime helper objects are allowed.

## 1. Coverage: paint everything, paper = margin only
- `SHAPE`: K1/K2 `(0.50, 0.50, 0.46, 0.45)`, K3 `(0.52, 0.50, 0.46, 0.45)`, CHURCH `(0.50, 0.50, 0.49, 0.49)`; superellipse `ex` 2.6 → 3.2.
- `edge_ramp()`: `top` 86 → 56, `side` 154 → 90 (px at 2560). Keep the 40 px ramp and the blurred brush-stroke lobes
  in `STROKES` (move them outward so they still poke past the new shape: y 0.04/0.96, x 0.05/0.95). The edge must
  stay a deliberate ragged brush dissolve, not a rectangle and not a vignette.
- `bake_sheet()`: `inner` margins 260/300 → 70/70; `gk_cb` = 1.0 for every body (no distance culling of buildings).
- All `mk_mat(...)` calls: `c0` = 1.0, `c1` ≥ 0.85 (WALL, ROOF, STONE, GROUND, SLOPE, SAND, FLAT, SEA, CYP).
  `CAM_PARAMS`: drop K3 `far: 150`; drop CHURCH `quiet_hills` (hills and cypresses painted in CHURCH too).
- `build_group()`: wash map `mapr(wbw, 0.55, 0.95, 1.0, 0.55)` → `(…, 1.0, 0.82)`; brush threshold so that inside
  the sheet ≤ 6% of a painted surface is bare paper (small sparkle gaps only).
- Remove the "erase stray small patches" post step for anything inside the sheet.

## 2. Light and shadow (forms must read)
- `SUN_AZ` 240 keep, `SUN_EL` 38 → 30 (late afternoon, longer shadows). If the church facade facing K1 falls
  fully into own shade, use 32–34 and say so in notes.
- Sunlit faces: mix tint 12% toward `#FFE7A6` (warm). Own-shade side: `dense` = tint × `#A9A4EA` for all classes
  (replace every `#E4E2F4` multiplier).
- Cast shadows: `SHADOW_A` `#9AA6DE` → `#5466CF`, `SHADOW_B` `#C3BFDB` → `#8479D2`; `sstr` factor 0.85 → 1.0;
  distance falloff `mapr(dist, 60, 400, 1.0, 0.45)` → `(…, 1.0, 0.8)`; `ShadowMaxD` no limit; GROUND/SLOPE gain 0.55/0.5 → 0.9.
  Shadow edge crisp (keep sun angle 2.5°). Shadows also fall on sand, road, sea next to the wall and boats.
- `DARK` (arch interiors, openings): `#9AA6DE` → `#2C3A78`, cover 1.0; arches of the arcade, the bridge vault and
  the west arches must show a deep blue-violet interior with a lighter floor strip.

## 3. Palette (sRGB hex; all noticeably saturated)
- WALL, `wall_tint()`: no paper mix (`mixc(0.35, PAPER, …)` removed). `gk_t` ramp CONSTANT, 8 stops, equal-ish shares:
  cream `#F7E3B4`, pale yellow `#F8D66B`, peach `#F5B585`, rose `#EE9AA8`, lavender `#B7A5E3`, warm white `#FCF3E0`,
  apricot `#F2A765`, pink-lilac `#DDA6D6`. Neighbouring bodies must differ: re-roll `gk_t` in `bake_bodies()` when the
  nearest body (centre distance < 12 m) got the same stop. Church body + drum + apse: warm white `#FCF3E0` fixed.
- ROOF `#E2673B`, dense `#B94A3C`; add tile rows: stripes along the slope every 0.45 m, 18% darker (shader, from Position).
  Flat roofs/terraces (WALL faces with normal z > 0.9): pale terracotta `#EBC1A2` or grey-lilac `#CFC8DE` by seed 50/50.
- TOWER `#EBB548`, own shade `#C48A4E` → after ×violet it must stay ochre-violet, not brown (see check 6).
- STONE `#D9CDBE` sunlit / `#9C94C4` shade; SAND `#F4DDA9`; road/FLAT `#DAD3DE`; breakwater `#CFC9D6`.
- SLOPE/GROUND, `slope_tint()`: sage `#8FB37E`, deep green `#4C8A5A` (noise patches 8–20 m, 40% deep), rock
  `#CDBFCB`; green threshold on albedo unchanged. CYP `#2F6B4F`, cover 1.0.
- Terraces (`gk_terraces`, faces with normal z > 0.7): voronoi tree crowns Ø 3–4 m `#4C8A5A` on `#A9C77F` ground,
  lemon dots `#F6D83C` Ø 0.5 m inside crowns (second voronoi, ~6 per crown); retaining walls `#E6D6BA` with shade.
- WINDOW, `window_tint()`: no distance fade; opening `#27356B` everywhere, 10% random panes `#7FB6E6` (sky glint).
- Umbrellas ACC: `#F0483E`, `#17AFAE`, `#F6C12F` + add `#2F6FD0`, `#FFFFFF`-with-`#F0483E` stripes (radial 8 sectors).
- Ink stays `#14203A`. No black, no grey-brown line anywhere.

## 4. Sea (rich, painted, not pale blots)
- `sea_tint()`: by distance from shore: 0–10 m turquoise `#49C6D8`, 10–80 m cerulean `#1F8FD3`, > 80 m cobalt `#1B4FAE`.
  Shore distance: at start render/rasterise a top-down land mask (z > 0.05) to a 1024² image over the scene XY
  bounds, blur in numpy, load as image texture mapped by Position XY (same trick as `MASK_IMG`).
- Foam: bare paper band 0.6–1.8 m wide along the shore (noise-broken), second broken band at 4–6 m, foam around rocks
  and the breakwater.
- Ripples: noise stretched along X (`StrokeScale` ≈ (0.02, 0.22, 1)), thresholded: 25% of area darker strokes
  `#17479C` at 45% mix, 6% paper-white glints; strokes shorter and denser near shore, long and sparse far.
- Sea fills the sheet down to the bottom/left/right dissolve (cover 1.0/0.9); no separate floating blobs below the
  main sea mass (style1 K1/K2 bottom blots: remove).

## 5. Detail (shader level first, then runtime helpers)
5a. Facades, in `wall_tint()` / new group `GK_FACADE`, vertical WALL faces only (|normal z| < 0.3):
- wall coords u = dot(P, normalize(cross(N, Z))), v = P.z; cell 2.7 m × 3.1 m; cell hash drops 20% of cells.
- opening 0.95 × 1.5 m `#27356B`; shutters two 0.38 m leaves, green `#2E7D5B` 60% / blue `#3F6FB5` 15% /
  terracotta `#B5543A` 10% / none 15% (per body, from `gk_seed`); white surround 0.08 m on 30% of bodies.
- ground row (v − body zmin < 3.2 m): doors/arches 1.3 × 2.3 m, dark `#27356B`, some green.
- balcony on 30% of cells: dark navy rail band 0.9 m high under the opening + 2 pot dots (`#3F8F5B`, `#E0457B`).
- laundry on 8% of cells: 3–4 small rects under the sill, white / `#EE9AA8` / `#49C6D8` / `#F8D66B`.
- stain/patina: low-frequency wash ±10% value, darker 1 m band at the foot of walls.
- Apply only to bodies without modelled windows: bake face attr `gk_pw` in `bake_bodies()` (1 if no `glass` /
  WINDOW face lies within the body bbox + 0.3 m). Church, tower, bastion: `gk_pw` = 0 (own geometry only).
5b. Paint what was LINEONLY: `boat*` (hull `#FDFBF5`, gunwale stripe `#F0483E`/`#2F6FD0`/`#17AFAE`, inside `#F6C12F`
  or `#7FB6E6`), sunbeds (white `#FDFBF5` + turquoise `#17AFAE`), `lamps` (navy post, warm `#F8D66B` head),
  figures (skin `#F2B48C`, clothes from ACC), wood `#C98A5A`. Keep them as shadow casters.
5c. Dome (`DOME` class, `tint_nodes=dome_tint`): majolica scales. Axis = DOME faces bbox centre; θ = atan2 around
  axis, h = (z − zmin)/(zmax − zmin). u = θ·24/2π, v = h·9; diamond = |frac(u + 0.5·floor(v)) − 0.5| + |frac(v) − 0.5| < 0.34
  → yellow `#F4C531`, else green `#1E9E6C`; thin navy-green `#157A5A` outline of each scale (0.34–0.40). Lantern
  green, ball/cross ink. ONE dome only; do not touch the dome-toggle half/full setting unless full looks better in
  all four views (then say so).
5d. Runtime helpers, new function `add_life()` (objects prefixed `gk2_`, emission-free, use GK_WASH mats, cast shadows):
- bougainvillea: 30–40 squashed icosphere clusters (0.8–2.5 m), `#D9357F` / `#EE5C9E` / 20% `#F08A3C`, on wall
  tops, terrace edges, by the arcade and along the road parapet (place by downward/sideways raycast); 20 green
  shrubs/vines `#3F8F5B` hanging from balconies and walls; 6 palms/pines near the square if space allows.
- boats: 8–12 on the water (within 15–90 m of the beach, random heading, short paper wake), 5–7 pulled up on sand;
  reuse an existing `boat*` mesh (linked duplicate) rather than new geometry.
- people: 30–40 capsules 1.7 m on beach, square, arcade, road; cars/scooters: 5 boxes 4 × 1.8 × 1.4 m
  (`#FDFBF5`, `#F0483E`, `#2F6FD0`, `#F6C12F`, `#17AFAE`) and 4 scooters on the coast road, positions from the road
  curve in `t_roads.py`; none floating, none inside walls (raycast-verify, drop on fail).
- umbrellas: if fewer than 40 umbrella islands are found, duplicate rows to reach 45–60 in 3–4 regular rows with a
  sunbed pair under each.
- No second dome, no clock, no extra tower, nothing on the church silhouette.

## 6. Ink and post
- Ink colour and taper unchanged. Raise kept strokes outside the focus: `town` kept ×1.6, `far` kept ≥ 150 per view
  (terrace walls, ridge line, cypresses). Whole-frame ink share target 0.025–0.05; focus still the densest (in/out ≥ ×3).
- Inner contours of facade details are paint, not ink (no Line Art on helper dots/laundry); people/cars/boats get ink.
- Post (numpy): no desaturation, no global paper mix. Add pigment pooling: 8% darker 3 px rim at paint mask edges and
  at shadow edges. Keep paper grain. Final saturation boost only if check 3 fails (×1.1 max).

## 7. Acceptance checks (`style2_check.py`; replaces style1 checks 1, 2, 5, 6, 7, 10)
Run on K1, K2, K3, CHURCH at 2560x1440; write `review/style2/check.txt`.
1. paper: px within 3/255 of paper — K1–K3 between 0.10 and 0.22; CHURCH ≤ 0.12. (style1: 0.58–0.64.)
2. margin: outer 2.5% frame border max deviation from paper ≤ 2/255; no straight paint edge longer than 300 px.
3. vividness, painted px (not paper, not ink): median S ≥ 0.30, P90 S ≥ 0.60, share with S < 0.10 ≤ 0.15.
4. contrast: luminance P5 ≤ 0.32 and P95 ≥ 0.92; mean lit-wall luminance / mean cast-shadow luminance ≥ 1.45.
5. shadows: cast mask (> 0.5) area ≥ 0.10 of painted area; ≥ 85% of those px hue 225–270 and S ≥ 0.30.
6. no brown / no black: px with hue 15–45, S > 0.35, V < 0.50 → < 0.05% of frame; px with all channels < 16 → 0;
   darkest px = ink (20, 32, 58) ± 3.
7. walls: in the town box, hue histogram of WALL-pass px shows ≥ 5 clusters each ≥ 7% of wall px
   (yellow 42–58, cream/apricot 28–42, peach 15–28, rose 330–358, lavender/lilac 250–300, warm white S < 0.12).
8. sea: sea px median S ≥ 0.55; hue P5–P95 inside 185–225; V P5 ≤ 0.70 (cobalt present) and V P95 ≥ 0.95 (foam/glints);
   foam (paper px) 3–12% of sea px; no sea component detached from the main sea mass.
9. dome box: green (hue 140–170) 0.45–0.75 and yellow (hue 40–55) 0.15–0.40 of painted px; exactly one dome
   component in the DOME pass.
10. detail: (a) dark openings (V < 0.45, 6–600 px components) inside the town box: K1 ≥ 450, K2 ≥ 400, K3 ≥ 350;
    (b) Sobel edge share (grad > 0.10) in the town box ≥ 2.2 × the same metric on the style1 frame (print both);
    (c) accent px (S > 0.7, hue red/magenta/turquoise/yellow, outside dome box) ≥ 0.8% of frame;
    (d) counts from the script log: umbrellas ≥ 45, boats ≥ 13, people ≥ 30, cars+scooters ≥ 8, bougainvillea ≥ 30.
11. ink: frame ink share 0.025–0.05; focus circle (400 px) ink share ≥ 3 × outside.
12. facts (print from scene, not pixels): DOME components = 1; bell tower storeys 3 square + 2 octagonal;
    `gaku_festival` hidden; no `.blend` mtime changed (compare before/after for Atrani*.blend).

## 8. Deliverables
`review/style2/{K1,K2,K3,CHURCH}.jpg`, `check.txt`, `notes.md` (deviations, counts, time per frame), plus
`K1-vs-style1.jpg` (side by side, 2560 wide) and three 100% crops of K1: church+tower, arcade+beach, upper town.
Commit `style2.py` + `style2_check.py`; do not overwrite style1 files.

## 9. What I will check on review (by eye, before numbers)
1. First glance at 25% size: reads as a colourful sunny town on blue sea, not a white sheet with a sketch.
2. Every house has its own colour; no two adjacent bodies the same; shade sides clearly blue-violet.
3. Windows/shutters sit on facades in plausible rows, do not cross corners, roofs or arches; no pattern on the
   church, tower or rocks; no obvious tiling repeat.
4. Church: one majolica dome (green with yellow scales) on a drum, polygonal apse, tower 3 + 2 storeys, no clock.
5. Sea: turquoise → cobalt gradient, foam line on the beach, ripple strokes; no floating blobs.
6. Beach: umbrella rows + sunbeds readable at full size; boats on sand and on water; people and cars on the road.
7. Arches: deep interior shadow in arcade, bridge vault, west arches.
8. Slopes: green, lemon terraces readable as rows of trees with yellow dots; cypresses dark.
9. Edge: paper margin ~10–15% of each side with a brush dissolve; nothing cut by a straight line.
10. Still watercolour: wash variation, pooling rims, paper grain; not flat vector fills, not neon.
11. No brown or black lines; ink is navy and sparser than paint.
12. K2/K3/CHURCH hold the same quality as K1 (no bare far side, no helper objects floating or clipping).
