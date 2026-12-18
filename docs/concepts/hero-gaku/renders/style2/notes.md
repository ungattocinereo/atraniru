# Style 2: brighter, denser, more detail

Owner's feedback on style 1:
- "слишком слепо, больше деталей ярче и интереснее"
- "каша в одном месте, слепо в другом, нужно уравновесить"

The work order is in `style2-task.md`, written by the Fable agent. The scripts are `scripts/atrani-gaku/style2.py` and `style2_check.py`.

## K1, first pass (2560×1440)

The whole town is painted, and paper shows only as a margin of about 17 % at the edges. Each house has its own saturated colour with windows and shutters. Roofs have rows of tiles, and the single dome has a majolica pattern. The sea runs from turquoise at the shore to cobalt, with foam and ripples. The slopes are green with terraces.

Still to do:
- Church detail: pilasters, apse windows, stone corners.
- Round umbrellas and sunbeds, boats, people and cars.
- Calmer rocks.
- Detail on the slopes, to even out how dense the frame is.
- The shape of the paper edge at the corners.
- The breakwater.

## K1-amalfi: Amalfi tone (owner: "меняем тон на амальфитанский")

Palette switch: `GK_PALETTE=amalfi` by default; `gaku` gives the previous palette.

What changed:
- Walls are mostly warm white and cream, with ochre, lemon, salmon and peach accents.
- Roofs are terracotta, and the flat roofs are whitewashed.
- Rock is grey-beige limestone. Greens are olive and lemon-tree green, with cypresses.
- The sea is deep blue, turquoise near the shore, with foam. Shadows are cool blue-grey.
- The dome has a majolica pattern in green, yellow and cobalt.
- The paper edge is smooth, without notches.
- Windows vary from house to house.
- The church has pilasters, windows and stone courses.
- The beach has round umbrellas with sunbeds. There are boats, people, cars and bougainvillea.

Still open:
- Boats are flat ovals.
- The ink at the foot of the church is dense.
- The slopes still need mid-level detail.
- The greens are a bit too acidic.

## Full set in Amalfi tone: K1, K2, K3, CHURCH (2560×1440)

`K1.jpg` is the latest K1, and `K1-amalfi.jpg` is the same frame.

What this pass adds:
- Boats are small white hulls with a stripe and a wake, and a few are pulled up on the beach.
- The greens are moved toward olive and sage.
- The church has fewer, larger arched windows. Its apse has real windows.
- The slopes have terrace walls, vegetation and lemon pergolas.

Automatic checks are in `check.txt`. These still fail:
- Saturation and contrast are below the targets.
- Shadows on the green read greenish.
- Detail is uneven across the frame: the densest area has 4–6 times the detail of the emptiest, against a target of 2.5.

Visible flaws:
- CHURCH has a stray scribble at the bottom left.
- On CHURCH, the windows on the tower and the side wall sit too evenly.
- The green blobs on the apse roof look out of place.

## After the Fable review (`style2-review.md`): all 8 fixes applied

- Walls: half white and cream, the rest lemon, peach, salmon and ochre, with no lilac.
- Windows: rows start at each house's base, and each house has one shutter colour.
- Slopes: limestone broken by greenery, 32 cypresses, 12 small white houses, lemon pergolas.
- Flat roofs: whitewashed, about 30% terracotta.
- Shadows: deeper, with darkening in crevices.
- CHURCH: the tower cupola is whole, and the drawn bell is gone.
- Ink: the tangle on the road by the church is gone.

Still to fix:
- K1 has a white hole on the left slope and a floating house at the top right.
- K3 has white unpainted houses at the left edge.
- CHURCH has white tree balls by the dome and a stray stroke at the bottom left.
- Shadows on green still read greenish.
