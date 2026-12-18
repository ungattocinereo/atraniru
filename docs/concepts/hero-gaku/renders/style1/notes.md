# Style 1: final frames (Gaku Tada manner, our palette)

The work order is in `style1-task.md`, written by the Fable agent.
Scripts are in `scripts/atrani-gaku/style1.py` (render) and `style1_check.py` (checks for spec sections 6–7).
Settings: Blender 5.3, EEVEE, Standard view transform, 128 samples, 2560×1440. Paper, grain and JPEG are done in numpy.

## K1 (`K1.jpg`)

Measured results are in `check-K1.txt`.

- Composition: the church is the focus. Ink density there is 22 times the rest of the frame, paint density 3 times.
- Paper: 58 % of the frame is clean paper, and the outer 6 % of the edges is pure paper.
- Line: one ink colour #14203A, with no black and no brown outlines.
- Shadows: lilac-blue, hue 225–260.
- Sea: pale strokes, hue 198–208.
- Colour: no red outside the umbrellas.

Known weaknesses, to fix in the next pass:
- The sea strokes are too even, laid out like bands.
- The hill on the right is almost bare paper.
- The top right has stray patches and a pale ghost of the breakwater at the bottom.
- The ink around the church is a little dense: 13.3 % against a target of about 12 %.
- The brown check counts 4 pixels; I have not found where they are.
