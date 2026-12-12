# Draft v4: zoomed view on the bell tower, four lights, three camera angles

Built on variant 3 of v3. 2560×1440, rendered from `blender/Atrani-web.blend` (the file is not changed).
Overview: `v4-sheet.webp` (rows = variants, columns = angles). Frames: `draft-watercolor-v4-{A..D}-{1..3}.webp`.

## Camera

Field of view 12°, tilt 20°, distance 918.5 m / 1.6 = 574 m: the second zoom level of the site.
Angles from the start view (azimuth 14°): 1 = 0°, 2 = −25°, 3 = +30°. The site allows −40°..+55°.

The pivot is the scene point (74, 42, −20), between the bell tower and the coast road, so the camera turns around
the tower. The pan path of the site (`camrig.ts`) ends about 20 m further west and nearer to the sea. The live hero
needs a pivot of its own for this view.

## Variants

| | Sun from (compass, height) | Shadows | Contours (strength, share of the borders) |
| --- | --- | --- | --- |
| A | 240°, 38°, from the left | soft, light | 0.45, 22 % |
| B | 212°, 56°, high | crisp, darker | 0.62, 42 % |
| C | 118°, 29°, low from the right | long, strongest volume | 0.62, 50 %, only on the shadow side |
| D | 226°, 21°, golden hour | long and soft, warm light | 0.38, 30 % |

The share is the part of the sheet where the brush comes down. The sun in A follows the art direction ("from the
left", which is west); real morning light in Atrani comes from the right, as in C.

## How it works

- The sun is ray-traced in Cycles for every variant and angle. Two transparent washes lie over the colour: a lilac-blue
  one for cast shadows (`SHADE`) and a lighter one for sides turned away from the sun (`SIDE`). `AO` darkens corners.
- Contours are sienna (`#8E5B3C`), weaker on shadow washes so that they never turn black.
- Strokes, contours and paper grain have the same size in pixels at every angle.
- The festival lights (`lamps`) are hidden: by day their cards left marks of the letters "La Magia del Natale" on the hill.

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_v4.py
```

`-- --keep` reuses the passes in `build/watercolor/v4/`. Changes of the camera, `SUN` or `SUN_SIZE` need a new render.

## Known limits

- These are stills. Paper, blots and the choice of contour strokes are fixed to the screen, so in motion they would
  stay still while the town moves. Not tested in the browser.
- Cast shadows move with the sun only here; on the site they would have to be baked or use a shadow map.
- D-3 and A-3: the houses on the left lie in shadow and look heavy.
