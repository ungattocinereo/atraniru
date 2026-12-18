# Realism review 2 (Judge R)

Frames: `build/atrani-gaku/review/style3/{K1,K2,K3,CHURCH}.jpg`, style round 3. Checked against `realism-sheet.md`
and `realism-review-1.md`. Likeness figures are my estimate from the photos, not a measurement.

No geometry was changed in this round: nothing I found in these frames comes from the mesh. `Atrani-gaku-r4.blend`
stays the latest geometry build; there is no r5.

## Fixed since review 1

- Belfry storey has its dark arch and bell on every frame.
- Dome reads yellow with a green lattice.
- K3: the unfilled wire outlines on the hillside are gone.
- Anchor is a clean rust shape in K1, K2, K3.
- K2: bare rock shows on the west headland.

## Clock

- Piazza: yes. Owner's photo `01_Places/Atrani/Atrani-Amalfi-walk_2026-03/_CNR3450.jpg` shows San Salvatore de'
  Birecto from the square: a white gable with a round clock face, one bell arch above it, the arched passage below
  and the wide staircase on the right. The model has exactly this and it stays.
- Bell tower: no clock in the mesh and none in the four frames. The belfry faces carry a bell in an arch, nothing
  else.

## STYLE items for Judge G

1. **Floating house parts near the top edge (K3 top-left, K1 top centre).** A roof slab, rows of windows and thin
   ledges hang in the air with green slope behind them. K3 at 2560 px: around (870, 220), (990, 255), (995, 335);
   K1 at 2560 px: around (1265, 230), (1185, 295).
   Cause, traced by ray casting from the K3 camera: the house body is there in the mesh (`town` island of 190
   vertices, x -104..-59, y 136..167, top z 57.7; solid in clay `build/atrani-gaku/clay/r4-K3UP.jpg`). The style
   pass hides that body (the `HideBody` input, bodies outside the paper shape) but keeps what stands on it: the
   window frames and ledges of `town` (8-vertex islands at z 47-57), `glass` islands 683-707, `gk_roof_parapets`
   islands 475, 481, 483 and the roof slabs. Hide these together with their owner body, or keep the body.
2. **Dark blot on a facade in K3** at 2560 px about (790, 310) (and K1 about (830, 415)): a brown-black patch on an
   ochre wall. No brown or black in the palette.
3. **K3, houses on the far left** are still redder and darker than the rest; the real west side is white and cream.
4. **Piazza** still does not read from K1-K3; the clock gable is not picked out. A white gable with a visible clock
   dot would settle it.
5. **CHURCH: drum windows** are tall blue arches; the sheet has small rectangular ones. Minor.
6. **CHURCH: nave flank** is pink with small square windows; the sheet has lunettes. Minor.
7. **K1, K2: pale vertical streak** on the slope above the town is still there.

## Per frame

| Frame | Verdict | Likeness | What holds it back |
|---|---|---|---|
| K1 | PASS with notes | about 82% | items 1, 4, 7 |
| K2 | PASS with notes | about 83% | items 4, 7 |
| K3 | FIX | about 78% | items 1, 2, 3; with item 1 fixed it clears 80% |
| CHURCH | PASS | about 87% | items 5, 6 |

Counts (tower tiers and openings, dome, apse, arcades 5 / 8 + tunnel / 3, bridge, white house, base house, anchor)
match the sheet on every frame where the item is in view.
