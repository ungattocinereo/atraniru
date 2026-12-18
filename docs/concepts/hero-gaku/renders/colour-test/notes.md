# Colour tests on CHURCH (owner: "всё равно выглядит плоско", details get lost)

Switch: `GK_VARIANT=A|B|C|D` in `scripts/atrani-gaku/style2.py`. Without the switch, the render is the signed-off style 3. Each variant builds on the previous one.

- **0**: current style 3 (`CHURCH-0-crop.jpg`).
- **A, light and shade**: sun at azimuth 252°, elevation 30°. Each face of the apse has its own value, shaded walls are clearly darker, and cast shadows are 25 % stronger.
- **B, A plus warm and cool**: a golden glaze in the light and cobalt in the shadows. Shadows are blue, not grey or purple.
- **C, B plus depth and detail protection**: aerial perspective, soft occlusion in corners and windows, and up to 85 % fewer strokes over detail.
- **D, C plus broken colour (optical mixing)**: each colour is laid as 2–3 semi-transparent strokes of neighbouring hues (±18°, chroma ×1.25), with scattered touches of pale cobalt and pale rose. Strokes follow the form and have soft edges, 30–50 % opacity.

`compare-0-A-B-C-D.jpg` shows the same apse and dome crop for 0, A, B, C and D side by side.

Known flaws:
- The shadow from the dome on the roof is a pinkish-grey patch with a ragged edge.
- In D, one stroke on the roof is too yellow, and the strokes on the dense facades on the left are a little busy.
