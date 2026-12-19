
## Judge G — style

Round 4, 2026-12-18. Frames: `build/atrani-gaku/review/style3/{K1,K2,K3,CHURCH}.jpg` (2560x1440), rendered by
`scripts/atrani-gaku/style2.py` on `blender/Atrani-gaku.blend`. Judged against `gaku-notes.md` and the owner's brief:
a breathing painting, multicolour semi-transparent strokes, a firm hand-drawn line, no black contours, an Amalfi
palette that is brighter but not loud.

### Verdict per frame

| Frame | Verdict | Why |
|---|---|---|
| K1 | PASS | Solid house blocks with visible value steps, cobalt and navy line that breaks and changes weight, sea and sand built from separate translucent strokes. The white clock gable and the paved piazza now read. |
| K2 | PASS | Same qualities; the bastion, the anchor and the arcades are clear. Two pale ovals on the hill remain (see below). |
| K3 | PASS with notes | Floating windows, ledges and roof slabs are gone and the brown blot is gone. The west houses are pale but sit in blue shadow, so they read blue-white rather than cream. |
| CHURCH | PASS | Closest to the artist's manner: bare paper on lit walls, glazes on the apse, firm tower and dome. Drum windows are small rectangles, the nave flank has lunettes, cast shadow on the tile roof is rose, not brown. |

### Against the brief

- **Breathing painting, semi-transparent multicolour strokes:** met on sea, sand, roofs and shadowed walls (glaze
  dabs, cool and warm drift inside one wall, paper streaks). Weaker on the far slope, which is still more textured
  than painted.
- **Firm hand-drawn line, clear house outlines:** met. Line follows real edges only, tapers, breaks, and is thicker
  near the focus.
- **No black contours:** met. Ink is navy `#14203A`, cobalt, terracotta and green-blue; the check finds zero pixels
  with all channels under 16, and no brown.
- **Amalfi palette, brighter but unobtrusive:** met. Saturation median 0.29-0.34.

### Automatic check (`style2_check.py`), last run

Pass on every frame: border, black, brown, lavender, saturation, luminance, ink share, holes, cast area.
Fail: cast hue share on all four (0.25-0.29, target 0.40; it also failed in the old style2 set); paper share on K3
(0.251, limit 0.25) and CHURCH (0.218, limit 0.20); detail density on K3 (8.02, limit 8) and CHURCH (11.0, limit 8).
I accept these: the shadow colour drifts between blue and turquoise on purpose, and CHURCH is a close-up with a
plain hill behind a detailed church.

### What remains

1. Pale vertical streak on the hill above the town in K1 and K2, and a second pale oval at the top right of K2. Not
   fixed: it is not a hidden body and not the sheet mask; the cause is not found.
2. Grey terrace risers on the upper slope (K1 top right, K3 top right) read as hard wedges.
3. K3 west houses are blue-white in shadow, not cream.
4. The clock on the piazza gable is a small ring; from K1-K3 it is only a few pixels.
5. The cast-hue target in the check is not met and was not retuned.

## Judge R — realism

Final frames: `build/atrani-gaku/review/style3/{K1,K2,K3,CHURCH}.jpg` (style round 4, geometry
`blender/Atrani-gaku-r4.blend` scripts). Checked against `realism-sheet.md`. Likeness is my estimate from the photos
in `refs/` and the owner's library; it is not a measured number.

### Verdict

| Frame | Verdict | Likeness |
|---|---|---|
| K1 | PASS | about 84% |
| K2 | PASS | about 84% |
| K3 | PASS | about 82% |
| CHURCH | PASS | about 88% |

### Counts

| Item | Sheet | Frames |
|---|---|---|
| Bell tower tiers | 3 square + 2 octagonal | 3 + 2 on all four |
| Tower openings | 1 per face per tier | shaft arch 1, belfry arch with bell 1, octagon 1 arch per face (8), top 1 oculus per face (8) |
| Tower top | flat cap, thin cross, no dome | match |
| Balustrade | at the foot of the octagon | match |
| Clock on the bell tower | none (owner rule) | none |
| Main dome | 1, yellow field, green diamond lattice | 1, match |
| Drum windows | small rectangles, one per face | match (CHURCH) |
| Small side cupolas | 2 in reality | 0, by the owner's rule "one dome only" |
| Apse sea face | no windows | none |
| Nave flank | pink, lunettes | pink, lunettes (CHURCH) |
| Church base house | 2 rows x 5 | 2 rows, columns match where in view |
| Bastion niches | 3 | 3 (K1, K2); 2 in view in K3, the third is round the corner |
| Central arcade | 8 + road tunnel arch | 8 + 1 (K1, K2, K3) |
| West arcade | 5, the first smaller | 5, dark openings |
| Lower road bridge | 3 | 3 in K1; 2 in view in K2 and K3 |
| White house between arcades | 2 storeys x 7, flat roof | match |
| Piazza Umberto I | paved square, white gable with clock | paving and gable with a round clock are there; small in K1-K3 |
| Clock on San Salvatore de' Birecto | yes (owner's photo `_CNR3450`) | yes |
| Anchor | rust, on the rock between niche 1 and 2 | visible in K1, K2, K3 |

### Paving at the bottom-left of CHURCH

Correct. That ground lies between the seafront row and the church; in the photos it is lanes, steps and yards, not a
garden. Paving is closer to the place than grass. A small green patch is still left there and does no harm.

### What remains

1. Likeness is held at 82-88% mostly by colour, not by counts: the real town is about 80% white and cream, the
   frames have more ochre, pink and blue-grey. The palette is the owner's choice, so this is a note, not a defect.
2. Little bare rock behind the bell tower; the slope there is all green terraces. The west headland does show rock.
3. The piazza is hidden by the seafront row from K1-K3, so the square and its clock are only a few pixels there.
4. K3 and K1, top of the town: two or three thin stray lines (poles, a ledge) still stand free on the slope.
5. The anchor is drawn about 2.5 times life size on purpose, so it reads in the wide frames.
6. Houses 5, 6, 8-13 of the sheet were never pinned to single photos (confidence M/L); their storeys and window
   columns are plausible but not verified one by one.
7. Not built: the recessed attic of the pink palazzo; the thin white house beside it is a low box, not 5 storeys.

## Judge R — final hero

Checked on the three full-bleed renders in `build/atrani-gaku/review/final/` (desktop 6400x2743, tablet 3200x2400,
phone 1800x3200), at full resolution, against `realism-sheet.md`. These renders were made from the r4 geometry.

### Counts

| Item | Sheet | Desktop | Tablet | Phone |
|---|---|---|---|---|
| Bell tower | square shaft, belfry with 1 bell arch per face, balustrade, octagon with arches, top tier with oculi, flat cap, cross; no clock | match | match | match |
| Dome | one majolica dome on a drum with windows, no side cupolas | match | match | match |
| West arcade under the road | 5 | 5 | 5 | out of frame |
| Bridge over the cove | 3 arches | 3 | out of frame | out of frame |
| Central beach arcade | 8 + tunnel arch | 8 + 1 | 8 + 1 | right 4 + 1 in frame, the rest cut by the left edge |
| Bastion niches | 3 | 3 | 3 | 3 |
| Piazza clock | round clock on the white gable of San Salvatore de' Birecto, staircase, arched passage | present | present | out of frame |
| Anchor on the rocks under the bastion arch | present, red | present | present | present |

Verdict on counts: PASS on all three frames. Nothing is miscounted; the items marked "out of frame" are cut by the
crop, not missing.

### Geometry for the full-bleed frame (r5)

The sheet of paper used to hide the west slope and the west headland. Built into `blender/Atrani-gaku-r5.blend`
(`Atrani-gaku.blend` is not touched). The final renders do not show these changes yet: they need a re-render from r5.

1. West headland, bottom-left corner. The cliff faces were 30 m2 each and read as wedges: the cliff is now split
   9 times finer and relaxed (811 faces to about 11 000). The "dark opening" was a grotto cutter that came out of the
   back of the 7 m cliff shell, so the sea showed through it: the shell is 13 m thick now and the grotto is a closed
   dark vault with a clean arch. The cliff and the SS163 deck ended inside the frame (y -240 and -260): both now run
   to y -335, past the frame edge. A lump of the old headland that stood in the sea in front of the cliff is removed.
2. Left third. The loose boulders and standing slabs on the slope are removed (72 islands). The bare parts of the
   slope got dry-stone terrace walls on every 6 m contour (566 segments, only where the hillside had no carved
   terraces), six plain white houses (W1 to W6, one with a hipped tile roof) and 35 lemon pergolas on the benches
   next to them. Positions are plausible from the photos of that side, not surveyed. The walls and pergolas are in
   `gk_terraces`, the houses in `gk_left_houses`, so the style pass treats them as it treats the existing ones.
3. Top edge. The houses and the road cut by the top of the frame are complete solids with roofs and windows; nothing
   is half-built. The single house at the top right stands on a steep slope and shows its foundation wedge; it is a
   whole object.

Not changed: the wide carved terraces of the terrain itself at the far left (steps of 6 to 8 m). They read as
terraces, but coarser than the new walls beside them.

Clay checks from the hero cameras (same eye and aim rule as `GK_HERO` in `style2.py`):
`build/atrani-gaku/clay/r5-HERO-D.jpg`, `r5-HERO-T.jpg`, `r5-HERO-P.jpg`, `r5-HEADW.jpg` (headland close-up),
`r5-TOPW.jpg` (plan of the west slope), `r5-K1.jpg`, `r5-K3.jpg`; before: `r4-HERO-D.jpg`.

## Judge G — final hero

Renders on the r5 geometry, variant CD, full bleed, one sun (215°/30°), K1 eye:
`build/atrani-gaku/review/final/{desktop,tablet,phone}.{png,jpg,webp}` and `preview-*.jpg`.

- **No paper, no margins.** Paint reaches all four edges in all three frames; enclosed paper-white patches: 0.
  Grain and the reserved light streaks inside walls stay.
- **Stroke scale.** Line width and dab size are set in scene metres, so they are the same on the church in all
  three frames; the closer frames only show them larger. Ink share 0.018 / 0.018 / 0.013.
- **r5 additions.**
  - White houses W1–W6: cream-white like the town, not paper white, with a faint cooler side. Their windows are
    loose blue squares at 1:1; fine at hero size, crude in a zoom (geometry, Judge R).
  - Pergolas: canopy is now lemon green with leaf dabs and yellow dots on pale timber posts
    (new face attribute `gk_perg`, baked from the box sizes in `gk_terraces`). Before the fix the canopy had the
    same paint as the ground and read as a table.
  - Dry-stone terrace walls: pale calm stone bands, no ink scribble.
  - Coarse carved steps of the far-left terrain: the blotchy stone/green noise on the risers is replaced by one
    calm olive wash west of x = −85. The steps are still visible as large flat facets at 1:1.
  - West headland (`gk_cliff_w`): smooth shaded in memory at render time, the triangle pattern is gone.
- **Checks that still fail.** Paper share and border (by design in full bleed); cast hue 0.31 / 0.35 / 0.35
  (target 0.40); detail density 16.8 / 15.0 / 9.5 (limit 8) — the calm slope next to the dense town.
- **Not checked.** K1–K3 and CHURCH were not re-rendered on r5; the pergola and riser changes also apply there.

**Verdict: accept for the site hero.** Open items are geometry: window layout of W1–W6 and the facet size of
the far-left terrain.
