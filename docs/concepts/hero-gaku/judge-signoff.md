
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
