# Draft v5: variant A with more texture and detail

Greg chose v4-A-1 and asked for more texture and more detail. Two levels, the same three camera angles, the same
morning light. Overview: `v5-sheet.webp` (columns = v4 A, v5 A, v5 A+; rows = angles).

| File | Content |
| --- | --- |
| `draft-watercolor-v5-A-{1..3}.webp` | moderate: texture visible, washes still lead |
| `draft-watercolor-v5-Aplus-{1..3}.webp` | rich: every roof and wall has its painting, more brush hints |
| `draft-watercolor-v5-{A,Aplus}-1-crop.webp` | bell tower and road of angle 1, pixels enlarged twice (not a new render) |

## What is new against v4

- **Second layer on the dry wash** from `3dTextures`: tiles on the roofs, masonry on the viaduct and the sea wall,
  rock and shrubs on the hills and boulders, uneven wash and rain streaks on plaster, pebbles on the beach.
  It is uneven on purpose, so the same tile does not repeat everywhere.
- **Windows and shutters** are dabs in the colours of the model.
- **Thin brown brush** hints cornices, railings, balconies and frames near the church and the road. No full outlines, no black.
- **Stroke size** is smallest on the church, then the front row and the road, then the town, then the hills.
- **Pigment**: granules in the washes, a slightly darker rim where a wash dried.
- **Shadows away from the focus** are at 62 %, which lightens the houses on the left at angle 3.

Parameters: `A` and `VARIANTS['A+']` in `scripts/atrani-blender/watercolor_v5.py`. Camera, sun and sheet come from
`watercolor_v4.py`, whose own output did not change (A-1 rendered again is identical pixel for pixel).

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_v5.py
```

## Known limits

- Stills only, nothing is tested in the browser yet.
- The shrubs on the hills are large for their distance in A+.
- Small text and figures of the model (clock, people) stay blurred.
