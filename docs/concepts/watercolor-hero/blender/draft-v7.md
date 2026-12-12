# Draft v7: less cartoon, more watercolour

Greg on v6: nearly done, but a little cartoonish; he asked for a few alternatives to compare. v6 stays untouched as the
fallback. Camera, sun, passes and composition are those of v6, only the sheet is composed anew
(`scripts/atrani-blender/watercolor_v7.py`).

Why v6 reads as a cartoon: every form has a line, every tile and window is finished to the same degree, colours fill their
shapes exactly, and all edges are equally sharp. All three variants remove that. Colour is handled as density, so layers add
up like glazes. The contours of v6 are gone (W1 and W2 keep a few thin sienna touches at the church).

- **W1, wet watercolour.** Borders between close values dissolve, in patches neighbouring washes run together; hard edges stay
  at the bell tower and the church. Sunlit walls are mostly paper. Blooms on the hills, pigment at dried borders. Shadows are
  two transparent blue-violet glazes, shifted a few pixels from the form. The hand trembles, no line is ruler-straight.
- **W2, six pigments.** Every colour is unmixed into yellow ochre, burnt sienna, quinacridone rose, ultramarine, cerulean and
  sap green. Each pigment drifts and granulates on its own, so one wash moves between warm and cool. Fuller cover, quieter
  colour, deeper sea.
- **W3, artist's sketch.** Graphite drawing with double lines and hatching; finished at the bell tower, one loose wash further
  out, bare paper at the edge, splatter.

Common changes against v6: the ground between the houses is stone-coloured instead of hill blue, lone walls on the mountain
melt into it.

For the live scene: most of W1 and W2 can move to the browser (glazes and pigments in the atlases; wet borders, tremble,
rims and grain in the screen pass). Paper effects that stay fixed to the screen need a check in motion. W3 is the hardest: the
borders of the unfinished washes have to travel with the town, otherwise they swim when the camera turns. Not tested yet.

Files: `draft-watercolor-v7-{W1,W2,W3}-1.webp`, `draft-watercolor-v7-W1-2.webp` (second angle), `v7-sheet.webp`.
Render: passes of `watercolor_v5.py` first, then `watercolor_v7.py -- --variant W1 --angle 1,2`.

The web phase is paused. `watercolor_web.py` (the atlas bake of v6) is work in progress: it runs, but its result has not been
checked in the browser.
