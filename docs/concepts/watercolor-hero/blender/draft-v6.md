# Draft v6: more punch on the town, the sea runs off the frame

Greg on v5: textures and forms are good; the town should be a little more saturated and contrasty, hills and sea are fine
as they are, and the sea must not fade out: the frame crops it.

- Town: A+ of v5 with `POP` 0.42 (darker darks, the paper stays white) and `POP_SAT` 0.42 (chroma). Nothing of this
  touches the hills or the sea.
- Hills: the calmer level of A with the clean first wash of v4 (`HILLS_CLEAN`).
- Sea and beach reach the bottom and side edges (`SEA_EDGE`). Only hills and houses still dissolve into the paper.

Files: `draft-watercolor-v6-{1..3}.webp`, `draft-watercolor-v6-1-crop.webp` (pixels enlarged twice).
Parameters: `VARIANTS['v6']` in `scripts/atrani-blender/watercolor_v5.py`; render with `-- --variant v6`.
