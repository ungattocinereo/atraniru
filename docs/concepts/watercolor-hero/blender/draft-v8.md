# Draft v8: between v6 and W1

Greg on v7: "something in between v6 and W1". Three steps: 30, 50 and 70 % of the way from v6 to W1. Nothing is cross-faded:
the sheet of `watercolor_v7.py` is painted with parameters between the two (`watercolor_v8.py`, `V6` and `between()`).

- From v6: warm saturated town, tiles and masonry, crisp windows, contrast.
- From W1: borders that dissolve away from the focus, washes running together, sunlit walls closer to paper, shadows as
  transparent glazes a little off the form, a trembling hand, blooms, far fewer brown contours.
- The bell tower and the church stay sharp and bright at every step; the sea runs off the frame.
- The beach keeps the light sand of v6 and the ground between the houses is light stone.

At 0 % the sheet comes close to v6 but is not identical to it: the hills are softer, the path on the mountain melts away and the
roofs are a little stronger in colour. W1 itself renders pixel-identical to v7 after the new parameters were added.

Files: `draft-watercolor-v8-{30,50,70}-1.webp`, `draft-watercolor-v8-50-{2,3}.webp`, `v8-sheet.webp` (with v6 and W1).
Render: `watercolor_v8.py -- --share 30,50,70 --angle 1`, with the passes of `watercolor_v5.py` in place.

## Approved look: v8-30

Greg, 12 December 2026: "V8-30 идеально. давай начинаем делать весь город таким образом". The reference frame is
`draft-watercolor-v8-30-1.webp`. These are the exact values of `between(0.30)`; lengths are pixels of a frame 2560 px wide.
The live version of this look is described in `../web/README.md`.

| Parameter | Value |
|---|---|
| `ACCENT` | 0.45 |
| `AO` | 0.42 |
| `APART` | 0.7 |
| `BLEED_HILLS` | 0.45 |
| `BLEED_TOWN` | 0.08 |
| `BLOOM` | 0.71 |
| `BLOOMS` | 0.45 |
| `CAST_D` | 0.302 |
| `CONTOUR` | 0.0 |
| `CONTOUR_WIDTH` | 2.6 |
| `DABS` | 0.89 |
| `EVEN` | 0.73 |
| `FADE` | 0.6, 1.02 |
| `FADE_NOISE` | 0.3 |
| `FINE` | {'LINES': 0.5, 'LINES_WIDTH': 1.1, 'LINES_SHARE': 0.55, 'LINES_SIDE': 0.1, 'FAR': 0.45} |
| `FOCUS_COOL` | 0.262 |
| `FOCUS_WARM` | 0.75 |
| `GAPS` | 0.3 |
| `GRAIN` | 0.25 |
| `GRAN` | 0.164 |
| `GRANULES` | 0.1 |
| `HILLS_CLEAN` | 1.0 |
| `LINES` | 0.5 |
| `LINES_SHARE` | 0.3 |
| `LINES_SIDE` | 0.4 |
| `LINES_V6` | 0.7 |
| `LINES_WIDTH` | 1.9 |
| `LOST` | 0.27 |
| `PAINT` | 0.94 |
| `PAINT_HILLS` | 0.255 |
| `PAINT_HUE` | 0.75 |
| `PAINT_LIFT` | 0.22 |
| `PAINT_TIP` | 1.65 |
| `PAINT_TONE` | 0.705 |
| `PASTEL` | 0.1 |
| `POOLS` | 0.685 |
| `POP` | 0.42 |
| `POP_SAT` | 0.42 |
| `PUNCH` | 0.56 |
| `RIM` | 0.16 |
| `RIMS` | 0.575 |
| `SAND` | 1.0 |
| `SEA_EDGE` | 1.0 |
| `SHADE` | #C3BFDB |
| `SHADOW` | 0.8 |
| `SHADOW_FAR` | 0.62 |
| `SHADOW_STROKE` | 4.0 |
| `SHIFT` | 0.9, -0.75 |
| `SIDE` | #E0D0D6 |
| `SIDE_D` | 0.186 |
| `SKY` | 0.45 |
| `SOFT` | 0.7 |
| `SPLASH` | 60 |
| `STROKE_FOCUS` | 2.36 |
| `STROKE_FRONT` | 2.4 |
| `STROKE_HILLS` | 23.2 |
| `STROKE_PAINT` | 1.5 |
| `STROKE_TOWN` | 4.48 |
| `SUN` | 240.0, 38.0 |
| `SUN_SIZE` | 3.0 |
| `SUN_TINT` | 1.0, 0.985, 0.94 |
| `TEXTURE` | 0.28 |
| `TEXTURE_HILLS` | 0.1 |
| `TEXTURE_V7` | 0.262 |
| `TOOTH` | 0.315 |
| `TOWN_HOLD` | 0.32 |
| `TREMBLE` | 0.66 |
| `TURBULENCE` | 0.3 |
| `VIVID` | 1.62 |
| `WET` | 0.27 |
| `WHITE` | 0.28 |
| `WOBBLE` | 2.2 |
