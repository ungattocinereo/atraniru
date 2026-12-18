# Gaku notes (Judge G, phase 1)

Source: `gaku-refs/reel1-1..8.jpg` (vase with flowers), `gaku-refs/reel2-1..8.jpg` (courtyard with blue door and
bicycle). We take the manner only. The palette stays Amalfi (approved); no black, no brown.

The courtyard reel is the closer model for us (architecture, white walls, sun). The vase reel shows his line and his
multicolour layering at full strength.

## 1. How he paints

### 1.1 Paper is the lightest colour, and there is a lot of it
- Sunlit walls are not painted at all: they are bare paper. In reel2-3 and reel2-6 about 60-70% of the wall area is
  paper; the wall exists only through its shadows, its door, its eave and the plants in front of it.
- Highlights are reserved paper, never white paint on top: tile ridges (reel2-6), tops of the steps (reel2-4,
  reel2-5), dapples of light inside a shadow (reel2-3, reel2-8), glints on the vase (reel1-4).
- The picture has no frame edge: paint thins to isolated dabs and then to paper (cobbles in reel2-1 and reel2-4,
  wall top in reel2-2).

### 1.2 Stroke shapes, sizes, direction
- **Flat-brush dabs** for foliage and flowers: angular, chisel-ended patches, 1.5-5% of the frame width long,
  about 2:1 to 3:1 long. They overlap by a third, and paper shows between them (bougainvillea in reel2-1..3).
- **Long dry-brush streaks** for cast shadows on walls: parallel diagonal strokes 15-30% of frame width, 1-2% wide,
  with broken, hairy ends and gaps between them (pergola shadow in reel2-3, reel2-7, reel2-8).
- **Wet blooms**: a soft mottled patch with a darker granulated rim, used for the shadow under the eave and at the
  foot of the steps (reel2-6 top left, reel2-5 bottom left).
- **Form-following smears** on round objects: strokes bend around the vase and change hue along the way (reel1-4,
  reel1-7).
- Direction is always tied to the object: vertical on door planks, along the slope on tiles, along the light on
  shadows, radial in petals. There is no direction-less noise anywhere.
- Tiny repeated things (tiles, cobbles, wicker of the basket) are each one separate dab with its own value, not a
  texture (reel2-6 tiles: orange, yellow-orange, pale peach, paper, in a row).

### 1.3 Transparency and glazes
- Everything is transparent. Where two dabs overlap, the overlap is visibly darker and more saturated (bougainvillea
  reel2-2, petals reel1-6). That overlap pattern is most of the "breathing".
- Shadows are a glaze over what is underneath: the door, the pot and the cobbles keep their own colour under the
  blue (reel2-4, reel2-5).
- Two or three passes are readable on one surface: a pale first wash, a mid-tone pass that leaves parts of the
  first uncovered, then a few dark accents (door in reel2-3: pale cobalt, mid cobalt, ultramarine panel edges).
- Dry-brush lets the lower layer or the paper sparkle through as speckle (cyan over ultramarine on the vase in
  reel1-4, chain guard of the bicycle in reel2-8).

### 1.4 Colour shifts inside one surface
- One surface is never one colour. A shadow goes ultramarine, cerulean, grey-blue, a touch of turquoise within one
  wall (reel2-3, reel2-6). The vase goes ultramarine, cyan, pink-violet, a drop of orange (reel1-4).
- The shifts are large and soft (a third to a half of the object), plus a few small hard-edged dabs of a neighbour
  hue on top. Two scales, not uniform noise.
- Neighbouring colours bleed in: the red of the flowers appears as small dabs in the blue window frame and on the
  wall next to it (reel2-7, reel2-8); green appears inside the pink mass.
- Value range inside one wash is wide: from nearly paper to full strength. The dark end is saturated colour, never
  grey or black.

### 1.5 Line
- **In the courtyard there is almost no outline on architecture.** Walls, door, eave, steps and window are
  defined by a colour edge against paper or against a different colour (reel2-3, reel2-6). Where a line exists on a
  painted object it is the same hue, darker: ultramarine lines for the door panels, not a neutral ink.
- **Dark ink is reserved for thin hard objects**: the railing, spokes, the lamp bracket, the wire, handlebars
  (reel2-4, reel2-5, reel2-8). It is a single confident stroke: long, slightly bowed, not wobbly.
- **Weight varies a lot inside one stroke**: hairline to 4-5 times thicker, swelling at joints and ends (the
  diamond-shaped blobs on the railing bars in reel2-5, the curl at its end), tapering to nothing.
- **Lines break and overshoot**: spokes run past the rim, railing bars stop short of the ground, a contour is dropped
  on the sunlit side and picked up again (reel2-1, reel2-8).
- **Lines do not sit exactly on the fill**: in the vase reel the contour is drawn loosely and is offset from the
  colour patch by a few pixels, sometimes a full petal has line and no fill or fill and no line (reel1-3, reel1-8).
  Line colours there are red, blue, orange, yellow and dark; each flower gets its own.
- Density is uneven on purpose: a few objects carry line, most carry none. Never a line on every edge.

### 1.6 Edges
- Hard edge where a form turns against the light or against paper (door frame, eave underside, step risers).
- Lost edge on the sunlit side: the wall top and the lit side of the steps just dissolve into paper (reel2-4).
- Shadow edges: crisp on the side of the casting object, feathered and broken on the far side (reel2-3).
- So the object reads through 3-4 firm edges and the rest is left open. This is what "firmly built but hand-made"
  looks like in his work: firm silhouettes, open interiors.

### 1.7 Detail falloff and focus
- One focal object gets full detail (door ironwork, lamp, basket weave). Around it the detail drops quickly:
  second window is three strokes (reel2-7), far chairs are a few blue lines.
- Off-focus areas are softer and lighter, not greyer (reel2-7, reel2-8 background).
- Ground detail is concentrated near the subject and thins to single stones.

### 1.8 Accents
- Spatter: a few round blots, 0.3-1.5% of frame width, plus fine spray near a dark wash (reel1-1, reel1-4, reel2-5
  bottom left). Used sparingly, next to the subject, never evenly.
- Small complementary accents: a terracotta pot against the blue, a yellow seat, a red flower in the window.

## 2. Current frames against this (K1, K2, K3, CHURCH in `build/atrani-gaku/review/style2/`)

What already works: paper sheet with a soft edge, Amalfi palette, blue cast shadows, the sea (it has directional
strokes and value changes), the tiled dome.

What reads as CG and not as his hand:

1. **Flat fills.** Every wall face is one flat colour with a faint grain (K1 town, CHURCH nave and apse). No
   variation inside a wall, no glaze overlap, no direction. This is the main reason it does not breathe.
2. **Sunlit walls are fully painted.** No reserved paper inside the town; paper appears only outside the sheet
   edge. Cream walls sit at an even 100% coverage.
3. **Line is a wireframe.** Uniform thin dark line on every contour plus crease lines: the inner rectangles on the
   apse and tower (CHURCH), the heavy dark stack on the arcade and road parapet (K1, K3). Weight is constant, there
   are no breaks, and the line sits exactly on the geometry. On small houses the line is too faint to hold the shape,
   on the arcade it is nearly black.
4. **Windows are identical navy rectangles**, same value, hard CG edge, in a perfect grid.
5. **Roofs are a flat orange plane** (church roof in CHURCH), tiles do not exist as dabs. The dome shadow on that
   roof is a near-black maroon blob.
6. **The slope is uniform green noise** with no direction and equal density everywhere; terraces are thin white
   lines. It is the biggest area of the picture and has the least painting in it.
7. **Blind spots**: unpainted white block houses with windows at the left edge (K1, K3), white tree balls in the
   piazza (CHURCH, K1), white cubes on the slope.
8. **Shadows are one flat blue-grey** with a mechanically sharp edge all round; no dapple, no hue shift.
9. **Mush spot**: umbrellas and the arcade front are the only dense area, and there the density is ink, not paint.

## 3. Changes for `scripts/atrani-gaku/style2.py`, ranked by visual impact

Rule for all of them: variation is keyed to world position or baked attributes (`gk_seed`, `gk_t`, body box), never
to screen position or camera name, so a house looks the same in K1, K2, K3 and CHURCH.

### 1. Two-scale colour variation inside every wall (shader, `build_group` / `wall_tint` / `roof_tint`)
- In `GK_WASH`, before `warm`/`c1`: mix `Tint` toward two neighbour hues with a low-frequency world-space noise
  (scale about 1/8 m, different seed per body via `gk_seed` offset): one warm (peach `#F3B08A` or lemon `#F6D860`),
  one cool (cerulean `#8FBEDD`), strength 10-18% on sunlit faces, 20-30% on own-shadow faces.
- Add a vertical gradient per body: stronger and slightly warmer at the base, lighter toward the roofline (needs a
  baked 0..1 height attribute in `bake_bodies`, e.g. `gk_h` from the body `zmin`/`zmax`).
- Per-face value offset of about ±4% from a hash of `gk_seed` and the face normal, so adjacent faces of one house
  separate by colour and not only by line.
- New group inputs: `VarWarm`, `VarCool`, `VarAmt`, so classes can be tuned in `mk_mat`.

### 2. Reserved paper and visible brush direction (shader, `build_group`)
- `wash` now maps 1.0..0.82; widen to 1.0..0.55 so the wash has a real value range.
- Make the `brush` mask bite on sunlit faces too: on faces with `facing` near 1 let 12-20% of the area drop to paper
  in streaks. Use `StrokeScale` anisotropy per class: walls vertical streaks (fine in X/Y, coarse in Z), roofs along
  the slope, ground along the contour lines, sea horizontal (already close).
- Keep `Building` coverage per house, but stop treating it as all-or-nothing: `paint = max(bld * streak, ...)` so a
  painted house still has paper gaps at its lit top edge (lost edge, 1.6).

### 3. Transparent multicolour dab layer in numpy post (new function between `raw` and `grain_for`)
- New `paint_dabs(raw, pnt, cast, name)`: 2500-4000 dabs at 2560 px, flat-brush rectangles with rough ends,
  length 18-70 px, width 6-22 px, alpha 0.06-0.16.
- 70% multiply (glaze, darkens and saturates), 30% lift toward paper (reserved highlight). Overlaps add up, which
  gives the darker overlap pattern of 1.3.
- Colour of each dab: local mean of `raw` under it, hue shifted ±12 degrees and saturation x1.15-1.4, with about 15%
  of dabs taken from the Amalfi accent set (cerulean `#5FA8D3`, turquoise `#49B6B0`, lemon `#F6D860`, peach
  `#F3B08A`, coral `#EE8C6E`, bougainvillea `#E77FA0`, leaf `#8DB86B`) at alpha no more than 0.10.
- Direction: from the structure tensor of blurred `raw` (along the local edge), so dabs follow walls, roofs and
  terraces. Alpha multiplied by `1 - edge strength` so a dab never crosses a strong silhouette: shapes stay firm.
- Dab centres come from world-anchored points (fixed-seed samples on the meshes, projected with `project`), so the
  same wall gets the same dabs in every camera.
- Dry-brush: multiply each dab's alpha by thresholded noise stretched along its length.
- Limit to `pnt > 0.3` (painted paper only) and scale density down with distance from `FOCUS` (1.7).

### 4. Line: fewer, firmer, varied (`lineart_strokes`, `bake_ink`, `_rad`)
- Remove interior wireframe: in `bake_ink`, sample `raw`/paint on both sides of each stroke (±3 px along the normal)
  and drop strokes where both sides have nearly the same colour and there is no depth step. Raise
  `crease_threshold` for the `focus` layer or turn crease off for the apse and tower panels.
- Weight inside a stroke: replace the flat radius in `_rad` with a pressure profile: taper `sin(pi*t)^0.6` times slow
  noise 0.6-1.4, with a swell at one end. Base widths in `px` pcurve: 2.6 at focus, 1.8 town, 1.2 far (now 1.9 to
  1.4, nearly constant).
- Breaks: in strokes longer than 80 px cut 1-2 gaps of 6-20 px, preferring the sunlit side (use the `cast`/facing
  info or local luminance). Let 30% of strokes overshoot their end by 3-6 px.
- Confident hand: `smooth_noise` amplitude 0.5 to 0.9 px but `win` 9 to 25, so the wobble is slow and bowed rather
  than nervous.
- Colour: keep navy `#14203A` only for thin hard objects and main silhouettes of the focus group, at opacity
  0.75-0.9. For house contours in the town use a second ink material in cobalt `#2B4A7A`; for roof eaves a
  terracotta `#B5553A` line; for vegetation edges a deep green-blue `#3F7A6E`. No black, no brown.
- Arcade and parapet: the double-line filter (`cell = 3 * S`, hit ratio 0.6) lets stacks through. Use `cell = 5 * S`
  and ratio 0.4 for strokes within the beach/arcade box.
- Offset: shift 20% of the focus strokes by 1.5-3 px from the geometry (1.5, line does not sit on the fill).

### 5. Shadows as glazes (`build_group`: `scol`, `sstr`, `aodark`)
- `scol`: mix `SHADOW_A` with cerulean `#6FA6CF` and turquoise-grey `#7FB3BC` by world noise, not only by distance.
- Dapple: inside `cast`, let 6-10% drop back to the lit colour in small spots (noise threshold), stronger near the
  far edge of the shadow.
- Cap the darkening: the dome shadow on the church roof and the AO term (`#2B4470` at 0.6) go near black-maroon.
  Use AO colour `#4A6FA8` at 0.35 and limit `sstr` on ROOF so luminance stays above about 0.45.

### 6. Windows as brush marks (`facade`, `church`, `window_tint`)
- Per-window colour from a position hash: cobalt `#3F5FA8`, cerulean `#5B8FC4`, sea-green shutter `#5E9C8A`,
  a few pale ones with a paper highlight in the upper corner.
- Soften and roughen the rectangle: wider `inrange` `w` plus small noise on the threshold, so the edge is a dab edge.
- Value range inside a window: darker at the bottom, lighter at the top.

### 7. Roofs and dome (`roof_tint`, `dome_tint`)
- Tiled roofs: rows along the slope with per-row and per-tile value jitter (orange, yellow-orange, peach) and 8-12%
  paper gaps on the lit ridge, as in reel2-6. `stripe` mix 0.18 is invisible at this scale; raise to about 0.4 and
  add noise across the rows.
- Flat roofs: pale wash with a blue-grey pooled patch, not a flat cream.

### 8. Slope and vegetation (`slope_tint`, `ground_tint`, SHRUBC, tree objects)
- Replace uniform noise with three dab scales along the terraces: leaf green, olive-yellow, blue-green shadow
  dabs, with 15-25% paper between them, denser near the town and thinning to single dabs at the sheet edge.
- Terrace lines: short broken cobalt strokes instead of continuous white lines.
- Paint the white tree balls and white cubes (green dabs; houses get a wall tint) or remove them.

### 9. Detail falloff and blind areas (`apply_cam_params`, cover maps, `isolated_patches`)
- Left-edge white block houses in K1 and K3: either give them a pale wash plus two or three window dabs, or drop
  their windows and let them be paper. White box with a full window grid is the worst of both.
- Far houses: windows reduced to a few dabs, ink only on the silhouette.

### 10. Accents (`add_spatters`, final grade)
- Spatters: add cerulean and coral to `SP_MATS`, 20-40 blots total, clustered near the focus and one sheet edge.
- Final grade: saturation x1.15 is fine after items 1-3; apply it to mid-tones only so paper stays clean.

## 4. Order for round 1

Items 1, 2, 3 and 4 give most of the result. Items 5-7 are quick shader edits and can go in the same render. Items
8-10 for round 2. After each render, check for the owner's two failure cases: no mush (ink density at the beach and
arcade) and no blind areas (flat untouched surfaces larger than about 5% of the frame).
