# Stage 1 review: `blender/Atrani-gaku.blend` (built 18 Dec 2026 13:19)

Reviewer: Fable agent. Method: reran `measure.py` modes `church` and `grid` on the saved file (read-only, outputs
`after-church.txt`, `after-grid.txt`), listed all mesh objects, looked at all ten `after-*` renders.
Not rerun: mode `isl` (arch islands are now partly in new `gk_*` objects; arches were counted on renders instead).

## 1. Checks

| # | Check (work order / spec 10) | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Source files untouched | PASS | `Atrani-web.blend` 11501112 bytes Nov 24 02:38:04; `Atrani.blend` 13771839 bytes Nov 19 11:06:08 |
| 2 | T1: 5 open west arches, south-west one lowest | PASS | `after-WEST`: five arches left of the house, the first one short |
| 3 | T1: white house between west and centre, roof at road level | PARTIAL | present, 2 storeys, roof level with road; only 8.4 m long (order: 12.5 m), reads as a narrow block |
| 4 | T1: west arch interiors clean | PARTIAL | `after-WEST`, `after-SEA-W`: sloping terrain wedges and small pyramids show inside bays 2-4 and in front of them |
| 5 | T2: centre 8 + 1 narrow, open through | PASS | `after-SEA`, `after-SEA-W`: 8 equal + narrow, facades visible through |
| 6 | T3: 3 blind bastion niches with rock | PASS | `after-SEA-E`: three niches, masonry backs, rock in each, none see-through |
| 7 | 16 + 1 countable on K1 or K2 | PARTIAL | centre and bastion count on `after-K2`; west five are too small and dark there, they count only on `after-WEST` |
| 8 | T4: SS163 unbroken to both frame edges | PASS | `after-K2`: road reaches the left edge; `after-K1`, `after-K3`: runs round the bastion and off the right edge |
| 9 | T4: old junction gap at (-68,-92) closed | FAIL | executor reports it open; `after-SEA-W` shows a dark hanging slab between x 280 and 560 px where SS163 meets the west arcade |
| 10 | T4: big flat arch over water, small arch, quay | PASS | `after-WEST`: water under the big arch, small arch right of it, quay in front |
| 11 | T4: lower road reaches the car park in an S | PARTIAL | continuous on `after-TOP` and `after-LEFT`; fork at (-128,-141) and the S-curve are rough (executor's own note, visible steps on `after-LEFT`) |
| 12 | T5: foreland is sea, new waterline | PASS | `after-grid.txt`: z -3 seaward of the road for y <= -80; waterline near y -60 for x -40..-20; mouth tip at (0,-75) |
| 13 | T5: beach surface | PARTIAL | `after-K1`, `after-K3`: a raised strip and lumps on the sand west of the stream bed |
| 14 | T5: stream straight from a dark opening, two ridges, splits the beach | PASS | `after-TOP`: straight bed, two ridges at the sea end; `after-SEA`: dark opening under the car park; sand on both sides |
| 15 | T5: umbrellas only east of the bed, boats on sand | PASS | `after-K3`; `boat.004` at y -54..-50, `boat.005` at y -48..-44, z 2..3 |
| 16 | T5: breakwater opposite the west half | PASS | `after-TOP`: centre about (-43,-167) |
| 17 | T6: rocks joined to the bastion | PASS | `after-SEA-E`: rock continuous from the big mass to the wall and into niches 2-3 |
| 18 | T6: platform with ladder, spit | PASS | `after-SEA-E`: slab with rail right of the big rock (`gk_platform` x 68..83, y -27..-15); boulder line towards the beach |
| 19 | T6: no even row of blocks east | PASS | `after-SEA-E`: three large blocks plus a few small ones at the east corner |
| 20 | T7: cliff to the water, nothing in mid-air | PASS | `after-LEFT`: faceted face from both roads down to the sea along the whole left part |
| 21 | T7: three grottoes | FAIL | none can be made out on `after-LEFT`, `after-K1` or `after-WEST` |
| 22 | T7: 7 white houses, one tiled roof | PASS | `after-LEFT`: seven boxes above the road, one hipped; taller than ordered (roofs z 27-39), accepted |
| 23 | T7: 5 terrace walls | PASS | `after-LEFT`: stepped lines above the houses (`gk_terraces` z 29..57) |
| 24 | T7: chapel high up | PARTIAL | `gk_bando` exists at x -159..-141, y -29..-11, z 85..104; on `after-K1` it is a 20 px lump, not readable as a chapel; outside `after-LEFT` |
| 25 | T8: parapet posts along the whole road | PARTIAL | present everywhere (`gk_parapet_posts`, 3354 faces); on the new roads they read as castle battlements (`after-SEA-W`, `after-WEST`) |
| 26 | T8: long house above the central arches | PASS | `after-SEA`: one long facade behind the road over the centre (`gk_long_house` x -25..10, y 43..54, z to 28) |
| 27 | T8: roof mix and parapets | PARTIAL | hipped, vaults and parapets present; several barrel vaults show a dark open end (`after-SEA-W`, top centre) |
| 28 | T9: one dome only | PASS | `after-church.txt`: z 36-37 at (56,21.5), was 47; `after-CHURCH`: single dome on drum |
| 29 | T9: tower 3 square + 2 octagonal | PASS | radial max/min: z 50 1.40, z 62 1.37, z 66 1.10, z 70 1.07, z 73 1.10 |
| 30 | T9: no clock on the tower | PASS | `after-CHURCH`, `after-K3`: bell relief and balcony only |
| 31 | T9: faceted apse with pilasters | PARTIAL | faceted with framed panels; no projecting pilasters (unchanged from before) |
| 32 | `after-CHURCH` view frames the tower | FAIL | the view cuts the tower above tier 2; the top was judged from `after-SEA` and `after-K3` |

## 2. Must fix (ranked)

1. West junction: close the SS163 parapet gap at (-68,-92) and remove or wall up the dark hanging slab between the
   SS163 extension and bay 0 (`after-SEA-W`).
2. West arcade foreground: remove the terrain wedges and pyramids inside and in front of bays 1-4 so all five
   openings are clean (`after-WEST`).
3. Grottoes: three recesses at the waterline that read as dark holes, at about (-113,-144), (-140,-154), (-169,-181).
4. Beach west of the stream: flatten the raised strip and lumps left by the terrain edit.
5. Fork and S-curve of the lower road: smooth deck and walls, no steps or gaps.
6. Parapet posts on the new roads: thinner posts (about 0.25 m) on a continuous low wall, so they stop reading as battlements.
7. White house: lengthen to about 12 m by building forward of bay 5 as ordered, or accept 8.4 m with the owner.
8. Barrel vaults: cap the open ends.

## 3. Acceptable for this stage

- Bay 0 on the measured arcade curve instead of my coordinates.
- Tower tier 4 arches as relief frames.
- Second-dome deletion from z > 27.
- Lower road centreline 3 m inland of line C; small-arch cove floor at z 1.2.
- Left houses taller and pushed uphill.
- Chapel as a small far volume (it gets a silhouette in the style stage).
- Apse panels without projecting pilasters.
- West arches not countable on K2: they count on `after-WEST`; revisit when the final camera is chosen.
- `CHURCH` clay view: change target z to 50 or fov to 13 before the next round.
