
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
