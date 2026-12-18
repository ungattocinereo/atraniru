# Realism review 1 (Judge R)

Frames: `build/atrani-gaku/review/style3/{K1,K2,K3,CHURCH}.jpg` (2560 px, style round 2, r2 geometry).
Checked against `realism-sheet.md`. GEOMETRY items are fixed in `blender/Atrani-gaku-r4.blend` (built from the
current scripts, not committed). STYLE items are for Judge G (`style2.py`).

Likeness is my estimate from the photos in `refs/` and the owner's library, not a measurement.

## Counts

| Item | Sheet | K1 | K2 | K3 | CHURCH |
|---|---|---|---|---|---|
| Tower tiers | 3 square + 2 octagonal | ok | ok | ok | ok |
| Tower openings | 1 per face per tier | belfry storey blank | blank | blank | shaft arch, octagon arches and oculi ok; belfry storey blank |
| Tower cap, cross, balustrade | flat cap, thin cross, balustrade at the foot of the octagon | ok | ok | ok | ok |
| Main dome | 1, yellow field, green lattice | 1; reads green | same | same | 1; lattice so dense that green wins |
| Apse sea face | no windows | ok | ok | ok | ok |
| Nave flank | pink, lunettes 4 per row | not seen | not seen | pink strip, no lunettes | pink strip with small square windows, no lunettes |
| Base house | 2 rows x 5 | 2 rows, columns ok | ok | ok | cut by the frame |
| Central arcade | 8 + tunnel arch | 8 + 1 | 8 + 1 | 8 + 1 | - |
| West arcade | 5, first smaller | 5, pale and weak | 5 | 5 | - |
| Lower bridge | 3 | 3 (the third is small, at the beach end) | 2 seen | 1 seen | - |
| Bastion niches | 3 | 3 | 3 | 2 seen, the third round the corner | - |
| White house between arcades | white, 2 x 7, flat roof | ok | ok | ok | - |
| Piazza | open paved square, clock gable | not readable; grass patches east of it | same | same | - |
| Anchor | rust, on the rock between niche 1 and 2 | visible | visible | visible | - |

## K1 — FIX (likeness about 80%)

- GEOMETRY, done: belfry storey of the tower had no opening (see CHURCH).
- GEOMETRY, done: grass patches between the seafront row and the church. That ground is streets and yards in the
  photos. 22 terrain faces there now carry the lane paving material.
- STYLE: the piazza still does not read. The clock gable is lost among the facades: give it a white gable and a
  visible clock face, and keep the roofs around the square lighter than the paving.
- STYLE: west arcade bays are pale blue-grey, the openings do not read as dark. The dark material is
  `gaku_dark_west`; it should be painted as deep as the central arcade openings.
- STYLE: no bare rock behind the tower and on the west headland (patch list item 4). Everything is green terrace.
- STYLE: dome reads green. Widen the yellow cells or thin the green lattice lines.
- STYLE: a pale vertical streak on the hillside above the town (top centre-left) and thin stray outline squiggles
  near the top edge. Nothing like them in the photos.

## K2 — FIX (likeness about 80%)

- Same items as K1.
- STYLE: the ink around the anchor is heavy and dark; the anchor turns into a blot. Keep the rust fill, use a thin
  navy line.
- STYLE: the grey-white band on the slope above the upper houses reads as a waterfall or a concrete chute.

## K3 — FIX (likeness about 75%)

- Same items as K1.
- STYLE: top-left quarter has many thin outlines of boxes with no fill on the hillside (wire rectangles, poles).
  They read as a construction drawing. Either fill those objects or drop their lines.
- STYLE: houses on the far left are darker and more saturated (red-brown, grey-violet) than the rest of the town;
  the real west side is white and cream.

## CHURCH — FIX (likeness about 80%, about 85% once the belfry opening is painted)

- GEOMETRY, done: the belfry storey (between the upper shaft window and the balustrade) was a blank panel. In the
  mesh the bell arch was only a flat inset with the wall material. Added a framed dark arch on all four faces
  (`gk_tower_t3_frames`, `gk_belfry_dark_t3`), behind the bell relief. Clay: `build/atrani-gaku/clay/r4-TOWER.jpg`.
- STYLE: drum windows are tall blue arches; the sheet has small rectangular windows on a low drum.
- STYLE: nave flank: pink is there, but the windows are small squares. Should be lunettes, 4 per row.
- STYLE: no rock cliff behind the tower; white horizontal lines run across the green slope.
- STYLE: dome, as in K1.
- Good: tower proportions, two-tone frame and panels, octagon with arches, oculi, flat cap and cross, balustrade,
  blank cream apse, terracotta roof, pink palazzo with a flat roof.

## Geometry changed in r4

| File | Change |
|---|---|
| `scripts/atrani-gaku/t_church.py` `build_shaft_arches()` | belfry arch: frame + dark plate on 4 faces, z 47.5-53.5, half-width 1.2 |
| `scripts/atrani-gaku/t_fix3.py` `piazza_paving()` | paving region extended east: x 8..45, y 10..42, z < 17 (22 faces in all, was 7) |

Not checked in a painted frame: both changes are verified in clay only.
