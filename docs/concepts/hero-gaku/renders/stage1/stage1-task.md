# Stage 1 work order: geometry of `blender/Atrani-gaku.blend`

Author and reviewer: Fable agent. Executor: modelling session. Clay renders only, no materials or style.
Spec: `.gaku-worktree/docs/concepts/hero-gaku/blender-tz.md` sections 4.1-4.7, 10.
Units: world metres, x east, y north, sea z = 0. All numbers below were measured in the scene by ray casts
and island dumps (`build/atrani-gaku/fable/measure.py`, `measure2.py`, outputs `*.txt` next to them).

## 0. Measured baseline (what is really in the file)

The spec counted arches from `manifest.json festival.arches` (lit arches only, y sign flipped). The mesh says:

| Part | Spec says "now" | Measured in `shore` mesh |
| --- | --- | --- |
| West arcade | 3 | **5 bays**, 65-vert islands, on a line from (-62,-42) to (-45,-12), facade faces ESE, crowns z 13.3-14.2 |
| Central | 8 + narrow | **8 + narrow**: arch heads x -36.7..31.0 (width 7.6 m, pitch 8.7 m, crown 12.7), narrow x 32.0..37.0 |
| Bastion | 2 small | **3 bays**: (39.9,2.4)-(48.0,-5.5) 11.3 m; (49.8,-7.3)-(61.1,-14.0) 13.1 m; (63.9,-13.7)-(76.9,-14.6) 13.0 m; crowns 12.9-13.5; no. 1 and 2 are open through, no. 3 is blind |
| Total | 14 | **16 + 1 narrow** already; faults are placement, openness, missing house |

- Viaduct facade length: west 47 m + central 76 m + bastion 40 m = 163 m.
- Beach: waterline (-45,-108) (-22,-98) (0,-75) (10,-60) (20,-45) (30,-33) (45,-30): 124 m along, chord 119 m.
  The spec's "about 200 m" is not true for this scene. Do not rescale. West half is 90 m deep, east half 49 m (wrong way round).
- West sand (x -52..-22, y -100..-55, z 2) is `terrain`. Sand mesh proper is a `shore` island x -32..107, y -54..20.
  A separate `shore` island (4031 faces, x -21..14, y -99..-46, z -1.2..2.4) is the old delta tongue.
- Flat foreland z 1-8, 30-40 m wide, lies seaward of the z 10 contour from y -100 to y -175. In life this is sea.
- SS163 deck z 13.6-14 over the centre, 15-16 in the west. It stops at (-75,-96) in the west and (106,113) in the east.
- `Strada inferiore` (in `shore`, 1689-vert island + two 146-vert walls): car park (-28,-10, z 3.1) to a fork at
  (-66,-91, z 16). Solid walls, no arches, no quay.
- Old Dragone boulders: about 60 islands of 42-43 verts in x -28..0, y -72..-31. No culvert opening.
- Breakwater: `shore` islands with y < -150, x -45..40, centre (-2,-170).
- Roofs in `town`: 25 tile-roof islands (1767 m2) against 178 flat roof islands (24742 m2). The town is 88 % flat
  already, the opposite of what the spec assumed.
- Church (`landmarks`): one main dome on a 16-sided drum, axis (70,13.45), drum z 44-55, dome to 62, lantern to 68: correct.
  A **second small dome turret exists**: x 51.6..60.4, y 16.8..25.7, z 31.5..48.2, cap centre (56.0,21.3).
  Bell tower axis (84.65,40.45): square z 24-45.6 (half-side 4.3), square 45.6-55.75 (4.3), square 56.6-65 (3.5),
  square 65.9-71 (2.85), thin spire 71.5-80. **All tiers square, no octagonal tier.**
- Left side: terrain is present everywhere (the "town floats" look came from the old paper mask), but it is a
  17-30 degree slope, not a cliff, and it carries no houses west of x -95.

## 1. Rules

1. Edit only `blender/Atrani-gaku.blend`. `Atrani.blend` and `Atrani-web.blend`: mtime and size must stay
   (11501112 bytes Nov 24 02:38:04; 13771839 bytes Nov 19 11:06:08).
2. New geometry: separate mesh objects named `gk_*` in a collection `gaku_stage1`. Do not rename the nine merged meshes.
3. Deletions inside merged meshes: by connected island and bounding box as given. Log each deletion (island count) in the report.
4. Fixed seed 20261218 for anything random. New geometry budget: 80k faces.
5. Add three views to `clay.py` (same tuple format):
   `'WEST': (50.0, 8.0, 600, (-65, -70, 8), 14.0, (1600, 900))`,
   `'LEFT': (14.0, 20.0, 1200, (-120, -90, 40), 14.0, (1600, 900))`,
   `'CHURCH': (20.0, 12.0, 500, (70, 15, 40), 10.0, (1600, 900))`.
   Render `before-WEST/LEFT/CHURCH` from the untouched copy first, then all ten views as `after-*`.
6. Deliver: `build/atrani-gaku/clay/after-*.jpg` and `build/atrani-gaku/fable/stage1-report.md` (object list, counts, deviations).
   I will rerun `measure.py` modes `grid`, `church`, `isl` on the saved file, so coordinates must hold within 1.5 m unless a tolerance is stated.

## 2. Tasks

### T1. West arcade: 5 arches plus the white house (spec 4.1 C, D)

- Keep bays 1-4 (65-vert islands with x-min -66.8, -64.3, -60.8, -56.0) and their arch heads.
- Bay 5 (island x -49.6..-40.4, y -16.3..-7.0; arch head x -45.2..-40.1, y -16.6..-12.1; floor island of 38 verts):
  delete the arch head and close the opening with a plain wall flush with the facade. The deck above stays.
- New bay 0, `gk_west_bay0`: extend the facade line 9 m south-west of bay 1, from (-66.8,-46.3) to (-71.5,-54.5).
  One low arch: width 6.0 m, sill z 7.0, springing z 9.5, crown z 12.8. Fill behind it up to the SS163 deck.
- White house `gk_white_house`: footprint corners (-49.0,-20.0) (-39.65,-11.7) (-35.7,-16.2) (-45.0,-24.5)
  (12.5 x 6 m, back wall on the closed bay 5). Base z 3.1, flat roof z 14.0, parapet 0.9 m. Two storeys.
  Sea facade: 5 window axes per storey, door on the ground floor, one balcony. Clearance to the lower road deck at least 2 m.
- Pass (`after-WEST`, `after-SEA-W`): exactly 5 open west arches countable, the south-west one clearly lowest;
  one flat-roofed box between them and the first central arch, roof level with the road; central arch 1 not hidden in `after-K1`.

### T2. Central arcade (4.1 E)

- Do not touch the 8 + 1 arch heads. Arches stay open through.
- Pass (`after-SEA`): 8 equal arches + 1 narrow; something visible through at least 6 of them.

### T3. Bastion: 3 blind niches (4.1 I)

- Keep the three bays and their widths. Do not flatten the wall: at least 3 facets between x 40 and x 77.
- `gk_bastion_niches`: close each bay with a back wall 2.5 m behind the facade plane.
  Inside each: rough rock from the floor up to 50 % (no. 1), 60 % (no. 2), 35 % (no. 3) of the opening height,
  coursed masonry above. Rock in no. 2 and 3 joins the rocks of T6.
- Delete what stands inside niche 1 (umbrella, table: `props` islands inside x 40..48, y -6..3).
- Pass (`after-SEA-E`): three niches, each at least 1.4 x the width of a central arch, none see-through, rock visible in each.
  Total on `after-K2`: 5 + 8 + 1 narrow + 3.

### T4. Roads (4.4 A, B, K)

**T4a. SS163 west extension**, `gk_ss163_west`: deck 7 m wide, both parapets, centreline (x, y, z):
(-75,-96,16.0) (-88,-104,16.5) (-100,-116,17.0) (-112,-128,17.5) (-128,-141,18.0) (-145,-143,18.5)
(-163,-150,19.0) (-178,-164,19.5) (-181,-185,20.0) (-181,-225,20.0), then on along the z 20 contour to y = -260.
Snap z to terrain by ray cast (within 1.5 m), cut into the slope on the uphill side, retaining wall on the sea side.

**T4b. SS163 east extension**, `gk_ss163_east`: from (106,113,17) along the z 17 +/- 2 contour:
(120,121) (135,131) (160,140) (185,150) (205,152). Same section.

**T4c. Lower road**, `gk_lower_road`: delete the old `Strada inferiore` islands south of y = -45 (deck and both
146-vert walls there); keep the car-park end. New deck 6 m wide, parapets 0.9 m, centreline:
fork (-128,-141,18.0) (-112,-134,15.5) (-96,-124,13.0) (-82,-111,11.0) (-70,-97,9.5) (-59,-82,8.0) (-55,-66,6.2)
(-52,-52,4.6) (-46,-41,3.6) (-38,-33,3.2) (-30,-24,3.1) (-28,-15,3.1). Gradient about 12 %. The last five points are the S-curve.
Between SS163 and the lower road: a retaining wall. Close the old junction gap in the SS163 parapet at (-68,-92).

**T4d. Sea wall and bridge**, `gk_bridge`: the sea face of the lower road follows the cliff-foot line
C: (-51,-66) (-55,-80) (-60,-94) (-72,-108) (-89,-128) (-101,-137) (-126,-151), vertical masonry down to z -2.
- Big arch on segment (-72,-108)-(-89,-128): span 20 m, centred (-80.5,-118), springing z 4.0, crown z 9.0 (flat segmental).
- Small arch on segment (-60,-94)-(-72,-108): span 6 m, centred (-65,-100), springing z 2.5, crown z 5.5, semicircular.
- Behind both: a cove 7 m deep, floor z -2, back wall rough rock. Water must be visible under the big arch.
- Do not build the third low arch (spec 4.4 last bullet: unconfirmed).

**T4e. Quay**, `gk_quay`: polygon (-55,-80) (-60,-94) (-72,-108) (-67,-112) (-55,-98) (-50,-82), top z 1.2,
vertical sides to z -2, two bollards, one stair to the water.

- Pass (`after-WEST`): one big flat arch with water under it, one small arch right of it, low quay in front of the small arch,
  road descending in an S to the car park without a gap.
- Pass (`after-K1`, `after-K2`, `after-TOP`): SS163 with parapet runs unbroken from the left frame edge, over
  west + central arches, round the bastion, and leaves by the right edge or behind the cape. No free end of road in any frame.

### T5. Shoreline, beach, Dragone (4.2 G)

- Foreland to sea: all `terrain` seaward of line C (T4d) and of its continuation
  (-126,-151) (-148,-155) (-166,-163) (-170,-172) (-172,-190) (-172,-240), between y -66 and y -240, goes to z <= -3.
- New beach waterline (z = 0): (-50,-68) (-36,-58) (-22,-60) (-8,-70) (2,-75) (10,-62) (20,-46) (30,-34) (44,-30).
  Lower `terrain` and trim the delta-tongue island south of it. Sand slopes from z 2.0 to 0 over the last 6 m. No foam strip.
  Result: about 120 m of waterline, west depth about 42 m, east about 43 m, mouth tip 8-10 m proud of the arc.
- Dragone, `gk_dragone`: delete the old boulders (islands of 42-43 verts in x -28..0, y -72..-31) and any zigzag stream faces.
  Culvert in the sea face of the car-park platform at (-8,-18): 4.0 m wide, z 1.0..2.5, dark recess 3 m deep.
  Straight bed 4 m wide from (-8,-18, z 1.0) to (4.5,-74, z -0.3), cut 0.6-1.0 m into the sand.
  West ridge from (-2.6,-58) to (1.4,-78), east ridge from (4.4,-58) to (8.4,-78): 14-18 boulders each,
  size 1.2-2.5 m, crest z 1.5-2.8, ridge length 18-20 m.
- Umbrellas and sunbeds (`props`): delete those within 3.5 m of the bed axis and all west of the bed. Keep the east field.
- `boat.004` and `boat.005` end up in water: move them onto sand at (-44,-52) and (-40,-46), z as `boat.003`.
- Breakwater: move its islands (`shore`, y < -150) by (-35, +5). New centre about (-37,-165).
- Pass (`after-TOP`): bed is a straight line from the platform to the sea at 12 degrees east of due south, two ridges
  flank its last third, sand on both sides; breakwater centre west of x = -25; no land seaward of the lower road.
  Pass (`after-K2`): dark culvert opening visible below the car park.

### T6. Rocks, platform, spit (4.3 H)

- Keep the big rock mass (x 53..67, y -36..-22, top z 8). Join it to the bastion: fill the gap up to the wall foot
  (y -14..-9) with rock reaching into niches 2 and 3. Nothing may lie as a separate heap with water or sand between it and the wall.
- Platform `gk_platform`: concrete slab x 69..83, y -27..-15, top z 1.6, thickness to z -1, back edge on the wall foot rock.
  Six sunbeds, a rail on the sea side, a ladder at (83,-26) down to z -1.0, three steps up to the rock on the west side.
- Spit `gk_spit`: 10-14 boulders, 1.5-3 m, crest z 0.8-2.2, from (53,-32) to (38,-42).
- East of x = 85: at most 8 boulders in 2-3 irregular groups at the wall foot. Delete the regular row of equal blocks;
  the wall drops straight into water there.
- Pass (`after-SEA-E`, `after-TOP`): rocks touch the wall; flat slab with ladder right of the big rock; boulder line
  from the rock towards the beach end; no even row of blocks.

### T7. Left side (4.5 A, M)

- Cliff `gk_cliff_w`: face from the sea-side road edge (SS163 west of the fork, lower road east of it) down to the
  cliff-foot line of T5 at z -2. Slope at least 70 degrees, surface displaced +/- 1.5 m, facets 4-8 m. No gap to terrain.
- Grottoes: three dark recesses at the waterline, 6-9 m wide, 4-5 m high, 5 m deep, at (-113,-144), (-140,-154), (-169,-181).
- White houses `gk_left_houses`, 7 boxes, bases snapped to terrain, flat roofs with 0.8 m parapets, window rows on sea facades:

  | Id | Centre (x, y) | Footprint | Height | Note |
  | --- | --- | --- | --- | --- |
  | H1 | (-86,-92) | 11 x 9 | 13 m | terrace on roof |
  | H2 | (-96,-102) | 12 x 9 | 16 m | hipped tile roof, the only one |
  | H3 | (-106,-113) | 10 x 8 | 10 m | |
  | H4 | (-117,-123) | 11 x 9 | 13 m | arched loggia on top floor |
  | H5 | (-96,-88) | 10 x 8 | 10 m | upper row |
  | H6 | (-107,-99) | 12 x 9 | 13 m | upper row |
  | H7 | (-118,-110) | 9 x 8 | 10 m | upper row |

  Long side parallel to the road. Row 1 (H1-H4) stands on the uphill edge of SS163. No box may overlap the deck.
- Terraces `gk_terraces`: 5 retaining walls, 2 m high, on contours z 32, 38, 44, 50, 56 inside x -160..-95, y -125..-60,
  each with a flat strip 4-6 m wide behind it. Walls only, no trees.
- Chapel `gk_bando`: at (-150,-20), base on terrain (z about 93). Nave 7 x 10 x 6 m, gable roof, small bell gable on
  the sea front, on a walled terrace 12 x 14 m.
- Keep this side simple: boxes, no small ornaments.
- Pass (`after-LEFT`, `after-K1`): cliff reaches the water along the whole left part; 3 grottoes; 7 houses above the road
  with one tiled roof; 5 terrace lines above them; chapel visible high up; nothing ends in mid-air.

### T8. Town detail (4.6, items 1, 4, 5 only)

- Parapet posts `gk_parapet_posts`: 0.35 x 0.35 x 1.0 m on the sea-side parapet, every 2.0 m, along the whole SS163
  including T4a and T4b, and along the lower road. Remove or merge any older rail that would double the line.
- Roofs: do not convert more roofs to flat. Add 0.8 m parapets to at least 60 flat roofs, starting with the rows nearest the sea.
  Convert 45 flat roofs to pitched for variety: 25 low hipped tile roofs (pitch 18 degrees) and 20 light barrel vaults,
  picked by the seed, none within the first row above the road. Target mix: 60-70 % flat.
  This departs from the spec text because the measured start is 88 % flat; say so in the report.
- Long house `gk_long_house`: on the north side of the piazza above the central arches, x -25..10, y 44..54,
  one unbroken sea facade at least 30 m long, 3 storeys, eave z at least 24, flat roof with parapet, 9-10 window axes.
  If volumes already stand there, unify them to one facade plane and one cornice instead of adding a box.
- Pass (`after-SEA`): at least 30 posts countable over the central arches. Pass (`after-K2`): one long facade above the
  parapet over arches 2-6. Pass (`after-TOP`): parapets on roofs, mix of flat, hipped and vaulted.

### T9. Church (4.7 J)

- Delete the second dome: every `landmarks` island whose bounding box lies wholly inside x 51..61, y 16.3..26.2, z > 31
  (about 40 islands: cap, drum, lantern, 4 corner piers, windows). Do not delete the nave roof (larger island, z 45-49).
  Patch the hole flush with the adjoining wall and roof.
- Bell tower, same axis and total height (top z 80):
  tiers 1-3 stay square (z 24-45.6, 45.6-55.75, 56.6-65), each ending in a cornice;
  tier 4 `gk_tower_t4`: replace the square z 65.9-71 with an octagonal prism, circumradius 3.1, an arched opening on each face;
  tier 5 `gk_tower_t5`: replace the thin spire with an octagonal drum z 71.5-76, circumradius 2.3, a small ribbed
  cap to z 78.5 and a cross to z 80. No clock face on any tier.
- Main dome, drum and the faceted apse with pilasters: leave as they are.
- Pass (`after-CHURCH`, `after-K3`): one dome only; tower reads 3 square + 2 octagonal; no clock.
  Pass (my rerun of `measure.py -- church`): top-down z at (56,21.5) is at most 45; tower radial max/min ratio at
  z 68 and z 74 at most 1.10, at z 50 and z 61 at least 1.35.

## 3. Order and stop rule

T9, T1, T3 (small, local), then T5, T4, T7 (they share the cliff-foot line), then T6, T8, T2 check.
If a coordinate collides with existing geometry by more than 3 m, keep the intent (count, order, level) and report the shift.
Do not start materials, lines or cameras for the final frame.

## 4. Acceptance summary (spec section 10, geometry)

| Spec check | Task | Render |
| --- | --- | --- |
| Source files untouched | rule 1 | file sizes and dates |
| West 5 arches, white house | T1 | WEST, SEA-W |
| Centre 8 + 1 | T2 | SEA |
| Bastion 3 blind niches | T3 | SEA-E |
| 16 + 1 countable | T1-T3 | K2 |
| Bridge big + small arch, quay, road to car park | T4 | WEST |
| SS163 unbroken edge to cape | T4 | K1, TOP |
| Stream straight between two ridges | T5 | TOP, K2 |
| Rocks on bastion, spit, platform | T6 | SEA-E, TOP |
| Breakwater opposite west half | T5 | TOP |
| Cliff, white houses, terraces, nothing floats | T7 | LEFT, K1 |
| One dome, tower 3 + 2, no clock, apse | T9 | CHURCH, K3 |
| Flat roofs share, parapet posts | T8 | TOP, SEA |
