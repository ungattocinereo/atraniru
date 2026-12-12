# Draft v3: four variants, from strong textures to soft

Same camera as the site hero, 2560×1440, rendered from `blender/Atrani-web.blend` (the file is not changed).
Overview: `v3-sheet.webp`.

| File | Idea |
| --- | --- |
| `draft-watercolor-v3-1.webp` | Textured: tiles, stone and foliage from `3dTextures` show through, strong paper grain |
| `draft-watercolor-v3-2.webp` | Brush contours: broken umber strokes of varying width around buildings, roofs, arches and the church |
| `draft-watercolor-v3-3.webp` | Balanced: v2 with the fixes from `v3-notes.md` |
| `draft-watercolor-v3-4.webp` | Pastel: the largest strokes, the most paper white, the widest wash-out |

Common to all four:

- Yellow light on the bell tower and the middle of the town; houses further away drift to the colour of the mountain.
- The bell tower and the church have the finest strokes, more contrast and no bleeding. The dome stays green.
- Sunlit walls are near white, shaded walls get one peach-grey wash.
- Blue sea with horizontal strokes, blue-grey mountains that get lighter with height, warm wash on the paper above.
- Small dark accents only at the church and the front row, stronger in variant 2.

Render:

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_v3.py
```

All knobs are in `BASE` and `VARIANTS` of `watercolor_v3.py`. `-- --keep` reuses the rendered passes; changes of
`PIGMENT`, `LIT`, `SHADE_*`, `LIGHT_EDGE` or `FACADE` need a new render.

Known limits: the strokes and contours are made in screen space for one still frame. They have not been tested
in the browser or with a moving camera.
