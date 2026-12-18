# Realism patch list for `scripts/atrani-gaku/style2.py` (Judge R, round 1)

Not applied. Judge G owns `style2.py` now; these go in when the file is handed over. Each item names the function,
what it does today, and the change. Facts are from `realism-sheet.md`. Colours stay inside the approved Amalfi
palette: no brown, no black; darker tones are deep ochre, terracotta or navy ink.

Geometry these patches rely on is built by round 1 into `blender/Atrani-gaku-r1.blend` (see the end of this file).

## 1. Tower: `tower_tint()` and the class assignment near `TOWER_BOX`

Today: a procedural window grid (`cwid = 3.0`, z period 5.0, `open_m`) paints 2 dark windows per face in every 5 m,
over one flat yellow (`#E9B547`).

Change:

1. Delete the window grid: remove `rect`, `cap`, `open_m` and the last `mixc(open_m, ...)` in `build()`. Every
   opening is now real geometry with a dark plate behind it (objects `gk_belfry_dark_t2`, `gk_belfry_dark_t4`,
   `gk_belfry_dark_t5`, material `gaku_dark_tower`, class DARK by the `'dark'` rule in `cls_of_material`). Paint
   that class navy ink (`#27356B`) on these three objects, not the grey of the west arcade backs.
2. Two tones instead of one. Frame colour: deep ochre `#D29A3C` (lit) on corner strips, string courses and
   cornices. Panel colour: cream `#F6E7C4` on the field of every face. Masks, all multiplied by `vert`:
   - square shaft (axis `84.65, 40.45`, faces at x 80.26 / 88.99 and y 36.06 / 44.79): panel where the distance
     along the face from its centre is under 3.3 m (face half width 4.35), frame outside it;
   - bands (frame colour) at z 35.2-35.8, 44.6-45.5, 55.7-56.6, 65.3-65.8, 72.4-72.9;
   - octagon tier 4 (z 56.6-65.3) and tier 5 (z 65.8-72.4): panel everywhere except the bands; the proud frames
     `gk_tower_t4_frames`, `gk_tower_t5_frames`, `gk_tower_t2_frames` take the frame colour.
   The face-centre distance can be taken as `abs(s_ - s_centre)` with `s_ = Px * -Ny + Py * Nx`, where the centre
   is the same expression evaluated at the axis.
3. Keep `course` (thin horizontal lines) at half its strength, drop `quo` (the quoin dashes fight the panels).
4. `gk_tower_t5_cap` is the flat cap and the cross: frame colour, cross in navy ink.
5. Check 2 in `style2_check.py` (`rb[:, int(0.64 * W):int(0.72 * W)] = 0`, "tower cupola may pass the margin")
   still holds; the tower top is now z 73.8 with the cross to 78.0, lower than before (was 80.0).

## 2. Church walls: `church()`

Today: one bay rhythm (`cwid = 5.4`) paints a tall arched window in every bay of every church wall, every 8 m in
height, on cream.

Change, by position (church box x 50-82, y -8-32):

| Part | Where (world) | Wall colour | Openings |
|---|---|---|---|
| Base house | z under 27.2 | weathered white `#F4EEE0` | none painted: the 2 x 5 windows are modelled (`glass`) |
| Apse block, polygonal | z 27.2-45, y under 8 | cream `#F3E2BF` | **none painted**. The two modelled windows on the oblique faces stay. Keep `pil` (pilaster strips) so the 5 blank panels read |
| Nave end wall above the apse | z 27.2-47, y 5-9, facing the sea | cream, same as the apse | **none**. Blank wall with `pil` only |
| Nave flanks | z 27.2-47, faces looking west (Nx < -0.5) or east (Nx > 0.5) | **pink `#EDB7A4`**, trim `#FBF3E6` | **lunettes**: half circle, radius 1.1, flat side down, one per bay, 4 bays per flank, two rows with the flat side at z 33.0 and z 40.5 |
| Dome drum | z 47-53, around `DOME_PAR` axis | cream | none painted: 8 windows are modelled |

Lunette mask: reuse `arch()`'s `cap` term only (drop `rect`), with `z1` = the flat-side height. `corn` and `course`
stay as they are. The pink is the owner's own word for the church ("розовая церковь") and matches every photo.

## 3. Dome: `dome_tint()`

Today: green and yellow checker of equal weight, 16% random cobalt cells (`cob`), dark green edges.

Change: yellow field `#F1CB45`, a **green diamond lattice** on it and nothing else.

- Remove `cob` and its `mixc`.
- Replace the checker by lattice lines: `col = mixc(edge, yellow, green '#2E9A6B')`, with `edge` widened to
  `mapr(min(ea, ec), 0.10, 0.16, 1, 0)`, so the lines take about a quarter of the area.
- A small green dot in the middle of each diamond (distance from the cell centre under 0.12) matches the tiles in
  `_CNR0825` and is optional.
- Cell size: set the divisor so that about 8 diamonds span the visible half (today `0.9` m; use 1.25 m).

## 4. Cliff behind the tower: `slope_tint()` / `build_land()`

Today: all hillside is green terraces. In every photo the tower and dome stand against a bare limestone wall.

Change: a rock class on steep terrain. Where the terrain normal has `Nz < 0.55` and the point lies behind the church
(x 40-200, y 45-260, z 30-220) or on the west headland (x under -90, y 60-300, z 40-250), mix to rock: light
`#EAD9B8`, shade `#C9B894` with a blue-grey cast in shadow, a few vertical strokes, no shrubs (`SHRUBC` density 0
there, 15% on ledges with `Nz > 0.8`). Terraces stay green everywhere else.

## 5. New and renamed materials: `cls_of_material()`

| Material | Object | Wanted |
|---|---|---|
| `gaku_anchor_rust` | `gk_anchor` | new accent class: flat rust-terracotta `#B5553A`, navy ink outline, line art on (put it in the focus line set with `gk_tower_*`). Add `'anchor'` before the `WALL` fallback |
| `gaku_rock` | `gk_anchor_rock` | already STONE; paint this one pale (`#EFE7D6`), lighter than the grey boulders, as in `_CNR2096` |
| `gaku_dark_tower` | `gk_belfry_dark_t2/t4/t5` | DARK, navy ink (item 1.1) |

## 6. Houses: `facade()` / wall colour by object

- `gk_white_house` (the building between the west and central arcades, K1 at 945-1025, 870-945): force white wall
  `#F6F1E6`, flat pale roof. It already has 2 storeys and 7 window columns in the mesh; today the seed gives it
  ochre.
- Pink palazzo (`town` body around x -30..10, y 85..100, z to 47): wall pink `#EFC0B0`, roof flat pale, not salmon.
- Bastion wall and arcade piers (`Muratura delle arcate`, `stone_tint()`): darker than the sand and the church
  base, blue-grey `#9FA9B8`, with terracotta `#C9785A` on the arch rims. Today wall, sand and rock are the same
  pale tone and the three bastion arches do not read from K1.

## What round 1 changed in geometry (for reference)

Built into `blender/Atrani-gaku-r1.blend` by `build_stage1.py`; `Atrani-gaku.blend` is untouched.

- `t_church.py`: old square tier 3 removed; tier 4 is an octagon (z 56.6-65.3) with 8 arched openings standing
  inside the existing balustrade; tier 5 is an octagon (z 65.8-72.4) with 8 round oculi; flat cap, thin cross to
  z 78.0; no dome cap, no ball. One framed arch added on the south and west faces of the upper shaft storey.
- `t_rocks.py`: pale rock (crest 6.6) at the pier between bastion niches 1 and 2, anchor on it (`gk_anchor`,
  1.5 times life, top z 10.0).
- `t_fix3.py`: Christmas comet on that pier removed; two thin shafts in `town` that read as extra towers pressed
  down to stair-head boxes; 7 hillside-material terrain faces in the piazza set to paving.
- `clay.py`: views TOWER, ANCHOR, PIAZZA added.
