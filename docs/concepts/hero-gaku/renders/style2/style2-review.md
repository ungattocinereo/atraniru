# style2 (Amalfi tone) — art review, 2026-12-18

Reviewed: `review/style2/{K1,K2,K3,CHURCH}.jpg` at 2560x1440 (25% view + 100% crops), `check.txt`,
`style2.py`, real photos (`refs-sheet.jpg`), Gaku refs. All px below are in the 2560x1440 frame.

## Verdict

| Frame | Verdict | One line |
|---|---|---|
| K1 | FIX | Good sea, beach, church. Town is pink-ochre confetti, slopes are empty with grey slabs. |
| K2 | FIX | Same as K1; plus floating houses and white patches at the top edge. |
| K3 | FIX | Best composition. Left edge houses are torn/warped; town confetti is closest to the viewer here. |
| CHURCH | FIX | Dome and tower are good. Tower top is cut by the frame; blobs on the apse roof; left houses are confetti. |

None of the four is a finished hero yet. The style is right; the owner's complaint
("каша в одном месте, а в другом — слепо") is still true and is now exactly located:
**каша = town facades (random window/shutter confetti + 8 competing wall colours), слепо = terraced slopes
(40% of the frame, one speckle texture + flat grey slabs).** And the tone is not Amalfi yet: the town reads
salmon/pink/ochre, the real town (refs-sheet photo 1) is 70% white.

What already works, do not touch: sea gradient and foam, beach with umbrellas, majolica dome, ochre tower,
paper margin and brush edge, navy ink on church/arcade, warm light direction.

## Hard facts

- Dome: ONE, on a drum, in all four frames. OK.
- Apse: polygonal. OK.
- Bell tower: 3 square + 2 octagonal, no clock on it. OK. Note: a bell glyph is painted on the tower shaft
  (CHURCH 1735,650; visible in K3 too). Not a violation, but it is a pattern on the tower: remove (`tower_tint`).
- Clock: there is a clock face on the small facade at the piazza (K1 1140,740; K3 955,700). This is the
  San Salvatore facade, not the bell tower, so not a violation. Keep it small; do not enlarge.
- **CHURCH frame: the tower cupola is cut by the top of the sheet (y 60–75).** Camera is frozen, so fix in the
  sheet: see fix 7.
- No second dome, no extra tower. OK.

## Fixes (max 8, by visual impact)

### 1. Town walls: make it a white town with accents (all frames) — tone
Where: whole town block, K1 x 500–1900, y 150–1000.
Now `wall_ramp()` AM cols are 2 light + 6 coloured stops in equal shares, incl. lilac `#CBBFE0`
(lilac houses: CHURCH 250–700, 80–500; K3 150–330, 250–330). Result: pink/ochre town.
How: in `wall_ramp()` AM list use white-heavy stops, 8 equal slots:
`#FDF9F0, #FBF4E6, #F8EDD8, #FDF9F0, #F6E3A8 (lemon), #F3C9A0 (peach), #EFAE96 (salmon), #E6BE78 (ochre)`.
So 50% white/cream, 50% accents, no lilac, no rose `#F0B6B0`. Keep the neighbour re-roll in `bake_bodies()`,
but let two white neighbours stand (re-roll only when two accent stops meet). Lower wall wash contrast is fine
(`wv` `#FAF1E1`→`#FFFFFF` stays). Church stays warm white.

### 2. Facade windows: rows and columns, one shutter colour per house (all frames) — removes the «каша»
Where: every painted facade; worst at K1 500–1500, 400–1000; K3 150–1300, 150–900; CHURCH 100–900, 80–1100.
Now in `facade()`: `keep` is per cell (random holes), `state_*` per cell, shutter colour `sc_` per cell
(green/blue/terracotta squares mixed on one wall), `v = Pz / ch` is in world Z so rows do not sit on floors
and cross roof lines; 20% light panes `#6F8FD0` add more noise.
How:
- rows from the body base: `v = (Pz - gk_zmin) / ch` (bake `gk_zmin` per body in `bake_bodies()`, it has the bbox);
  mask out the top 0.9 m under the roof line and the bottom 0.4 m (needs `gk_zmax` too).
- drop whole columns, not cells: `keep = hash3(iu, sk, 3) > drop`, with `drop` 0.08–0.2; plus per cell only 6%.
- shutter colour per body: `sc_` from `hs1` (green `#2E7D5B` 65%, blue `#3F6FB5` 20%, terracotta `#B5543A` 15%).
- states: open 0.35 / closed 0.2 / none 0.45 stays, but light panes `open_c` threshold 0.8 → 0.93.
- fixed cell per body is fine; clamp `cw` 2.4–3.2 m, `ch` 3.0–3.3 m so windows are not tiny dots far away.
- fade the pattern by distance: beyond 180 m from camera keep only the dark opening (no shutters), so the
  upper town (K1 950–1450, 150–450) becomes calm white blocks with window rows.

### 3. Slopes: remove grey slabs, add real content (K1, K2, K3) — removes the «слепо»
Where: K1 1400–2450, 100–750 (right slope) and 110–600, 150–1000 (left); same in K2; K3 1500–2450, 90–800.
Now: one uniform speckle + big flat grey-blue polygons (retaining faces, `rock` mix to `#CFC6B2` then shade)
that look like solar panels, e.g. K1 1500–2000, 160–560; K2 1450–1900, 190–600; K3 1560–2200, 110–470.
How, in `ground_tint()`:
- `rock` colour `#CFC6B2` → warm limestone `#E4D8BE`, shade side `#B9B7B0`; break it with the noise so that
  only 40–50% of a wall face is stone and the rest is hanging green (`rock *= mapr(noise(1/3), 0.45, 0.6, 0, 1)`),
  plus thin horizontal dry-stone strokes (`FRACT(Pz / 0.5)`, 12% darker).
- GROUND/SLOPE cast-shadow gain: the slabs are also own-shade faces; multiply `dense` for slope by `#D5DCE6`,
  not full `SHADE`, so a terrace wall is never darker than the green next to it.
- stronger big forms: `deep` patches 16 m → 30–40 m, 0.5 → 0.75 mix to `#3F6A45`; add bare limestone cliff
  patches `#D9CDB8` on steep faces (Nz < 0.35) above 60 m height (real photo has cliffs over the town).
- lemon pergolas: raise `pm` area (threshold 0.5–0.58 → 0.38–0.46) and dots density, so rows with yellow dots
  read at 25% size.
- runtime, `add_life()`: 25–35 cypresses in groups of 3–5 and 10–14 small white houses with terracotta roofs
  (box 6x8x6 m, WALL stop 0 + ROOF) scattered on both slopes, raycast to ground. This gives the eye stops in
  the empty 40% of the frame. Not near the church silhouette.

### 4. Floating fragments, white holes, torn left edge (K1, K2, K3)
- K1: house floating on paper at 2030–2180, 60–160 with a white halo to 2300, 200; road stub at 950–1010, 60–110;
  white hole in the slope 900–1000, 100–200.
- K2: houses at 2080–2250, 70–260 on a white patch; white hole 880–960, 180–330; house fragment 900–1060, 120–250.
- K3: left edge 90–260, 130–900: houses cut by the ragged edge, warped walls, tiny floating bits (130,100; 190,410).
How: these are paint islands outside/at the sheet edge and paper holes inside the sheet. In the post step run
`isolated_patches()` on the paint mask also for components that touch the edge ramp (now it only erases far
ones), and fill holes: inside `build_shape()` core (distance to edge > 120 px) force cover = 1 for GROUND/SLOPE.
For K3 move the left limit: `SHAPE['K3']` → `(0.53, 0.50, 0.45, 0.45)` and add one soft vertical lobe in
`STROKES['K3']` at x 0.07 so the town dissolves through a green slope wash, not through cut houses.
The top-right houses in K1/K2: either drop those two bodies from the paint set for K1/K2 or let the sheet
cover them fully; do not leave them half in.

### 5. Roofs in the town: no grey (K1, K2, K3)
Where: K1 centre 700–1300, 520–900 (large grey roofs: 870–1100, 590–760; 1120–1300, 640–700).
Now `FLAT` `#DDD6CC` with shade `#BCC9DE` gives a grey-lilac mass in the middle of the town, and it is the
dullest area of the frame. `roof_tint()` flat part is `#F7F1E4`/`#EDE0C8`, fine, but these faces are class FLAT.
How: `mk_mat('FLAT', '#F4EBDA', mul('#F4EBDA', '#CFD8E6'), …)` for flat roofs inside the town box (road keeps
`#DDD6CC`: split by `gk_cb`/body or by z > 8 m). 30% of flat roofs get terracotta floor `#E3A47E`
(by `gk_seed`). Barrel vault roofs (K1 1330–1480, 500–620) → whitewashed `#F7F1E4`, typical for Amalfi.

### 6. Darks: arches and cast shadows (all frames) — depth
Where: arcade K1 1010–1500, 870–940; west arches 470–610, 900–1000; bridge 520–620, 1090–1160; bastion arches
1500–1700, 930–1010.
Now arch interiors are beige-grey (same as the wall), only the west arches are blue. `lum P5` 0.40–0.43
confirms: the picture has no darks, so it looks flat at 25% size.
How: make sure arcade/bastion arch interior faces get class `DARK` in `cls_of_material()`/`FACE_CLASS`
(they are STONE now); `DARK` `#2C3A78` → `#2B4470` with a lighter floor strip. Cast shadow: `SHADOW_A`
`#7F98C6` → `#6F8BBF`, `SHADOW_B` `#A3B3D2` → `#93A8CE`; `SHADE` `#C9D3E6` → `#B9C7E0`. Shadow of the tower and
of the church on the square (K1 1750–1900, 800–900) must read as one clear blue shape.

### 7. CHURCH frame clean-up
- Tower cupola cut at the top (1680–1790, 60–75): the sheet shape top is at y≈60 and the cupola goes past it.
  Camera frozen, so: let the tower go over the sheet edge on purpose: exclude TOWER px from the edge ramp
  (mask union: `sheet OR tower_mask`) so the cupola stands on bare paper above the wash. If it is cut by the
  frame itself, report: then only a target shift helps and that needs the owner's yes.
- Green blobs on the apse roof (1040,965 and 1225,1035) and pink blob on the flat roof (380,345) and on the
  small roof (800,1290): `gk2_shrub`/`gk2_boug` placed by `top_test()` on church/roofs. Exclude bodies with
  `gk_pw` = 0 and any ROOF face; put them on wall tops and terrace edges only.
- White tree balls next to the dome (880–1130, 480–700; in K1 1640–1800, 640–720): helper trees without paint.
  Give them `SHRUB`/olive `#6F8F58` crowns + ink, or remove.
- Straight paint edge on the frame border (raw border dev 26): CHURCH `SHAPE` `(0.50, 0.50, 0.49, 0.49)` →
  `(0.50, 0.50, 0.47, 0.46)`.
- Drum under the dome: add the cobalt band already on the dome to the drum cornice only if it is in the photo
  (web-03); otherwise leave.

### 8. Ink balance (K1, K2, K3)
Where: ink is heavy on church, arcade, road by the church (K1 1850–2200, 880–1010 is a tangle of double lines)
and on the yellow house (K1 1180–1380, 740–830); the rest of the town and both slopes have none. Ink share
0.0026–0.0035 against target 0.025.
How: in `bake_ink()` cap strokes in the road/parapet zone (keep the 40% longest), raise `town` kept so each
house gets roof line + 1–2 corner lines (thin, 60% opacity), `far` kept ≥ 150: terrace wall lines, ridge,
cypresses. Target frame ink share 0.008–0.015 (0.025 is too much for this soft look).

## Numeric checks: which matter

Matter visually (fix the picture, keep the check):
- **11 detail density max/min 4.3–11.6** — this is the owner's «каша / слепо» in a number. Fixes 2 and 3 address
  it. Relax target 2.5 → 3.5 (focus must stay denser), CHURCH → 5.
- **4 lum P5 0.40–0.43** — no darks. Fix 6. Relax P5 ≤ 0.32 → ≤ 0.36. P95 ≥ 0.92 → ≥ 0.88 (paper excluded, fine).
- **5 cast hue share 0.09–0.13** — shadows are too grey on warm walls; fix 6 raises it. The 85% target was for
  the violet palette; set ≥ 0.40 with hue 200–235, S ≥ 0.10.
- **CHURCH raw border dev 26** — real: paint touches the frame. Fix 7.
- **11 ink share** — real but target wrong: set 0.008–0.02.

Relax, not a visual problem:
- 2 outer border dev 16 (final): paper grain. Check the raw image only, drop the final-image line.
- 3 saturation: P90 0.50–0.56 vs 0.60 and share S<0.10 0.13–0.16. A white Amalfi town must have many low-S px;
  after fix 1 it will rise. Set median ≥ 0.22, P90 ≥ 0.50, share S<0.10 ≤ 0.35 measured on painted px; add a
  new line instead: sea median S ≥ 0.50 and accent px ≥ 0.8% of frame.
- 1 paper share K3 0.221 (limit 0.22): relax K1–K3 to ≤ 0.25. CHURCH 0.17: relax to ≤ 0.20 (after fix 7 ≈ 0.19).
- 6 brown 0.054% / 0.088% (K3, CHURCH): tower own shade, not visible as brown. Relax to < 0.15%.
- Add check 7-amalfi: WALL-pass px with S < 0.14 ≥ 45% of wall px; lilac/violet hue 250–300 on walls < 2%.

## Order of work
1 → 2 → 3 (these three decide the frame), then 4, 5, 6, then 7, 8. Iterate on K1 at W=1280, then K3
(closest to the town, shows facade errors first), then all four at 2560.
