# The whole town in watercolour, live (`?wc=a`)

The approved look v8-30 (`../blender/draft-v8.md`) as a live scene on the home page. Open `/?wc=a` on a dev server of this branch.
Without the parameter the site is unchanged; `?wc`, `?wc=paper` and `?wc=ink` still work.

## Files

- `web-close-{1,2,3}.webp`, `web-wide-{1,2,3}.webp`: angles 0, −25 and +30 degrees at the starting zoom and one step back.
- `web-detail.webp`, `web-detail-west.webp`: the closest zoom at the church and in the west of the town.
- `web-orbit.mp4`: 18 s of orbit from the starting view, with the moving sea.
- `page-desktop.webp`, `page-phone.webp`: the page itself at 1440 × 810 and 390 × 844.
- `web-smoke.webp`, `web-night.webp`, `web-night-fireworks.webp`: day smoke, festival night and fireworks in this mode.

## How it works

1. `scripts/atrani-blender/watercolor_web.py` paints per texel what belongs to the object: pigments, tiles and masonry, windows,
   warm focus and cool outskirts, light from the left, violet shadow glazes, uneven pigment, broad strokes on the hills.
   `--keep` repaints from saved passes in half a minute.
2. `scripts/atrani-blender/watercolor_web.mjs` packs it into `public/models/atrani-blender/wc-*` and adds the `watercolor` block to
   `manifest.json`. No other file there changes. Download: 1.7 MB (AVIF) on a computer, 0.85 MB on a phone, on top of the model.
3. `src/scripts/atrani-blender/watercolor-a.ts` paints on the sheet: brush filter, lost edges, dried rims, partial brown contours,
   paper and grain, ragged border, washed-out mountains, drops, sea.

The tremble of the hand, the contours and the pigment are tied to places in the world, so they travel with the houses when the
camera turns. Paper, grain and the border of the wash belong to the screen.

The camera starts in the frame of v8-30 and swings 26 degrees round the bell tower. One zoom step back is the site's own frame with
the whole town, one step in goes along the streets.

Pictures and film: `node scripts/atrani-blender/watercolor_capture.mjs <origin> <folder>` with a dev server running; `full`, `pages`,
`films`, `speed` and `survey` (`SURVEY=night`) as a third argument for the whole scene.


## The whole scene (`full/`)

Greg, 12 December 2026: this variant is good, make the whole 3D design in this style.

- **Every angle.** 63 views at the limits of zoom, travel and orbit were looked at by day and by night. Where the hill in front cuts
  the houses the edge is now soft, and the sea ends behind the mountain instead of showing up again in a corner.
- **Moving life.** Boats, ferry, cars, bus and gulls get uneven pigment, a light and a shadow side and brown accents (`paintToy`).
  Clouds are lifted out of the wash on the sheet and drift; the old cloud sprites are hidden in this mode.
- **Night.** The day pigment stays and gets an indigo glaze where no lamp shines. Sky and mountain are one wash, ultramarine to
  dusky blue-green, with the same fade as by day. Lamps bleed into the wet paint as warm blooms. The moon path is paper the brush
  went round. The festival lighting of the houses and arches is the site's own.
- **Fireworks and smoke.** The particles are drawn into their own half-size layer as wet colour (`paintedFragment` in
  `fireworks.ts`), still one draw call. A burst opens into a ring with a dried line, pales and breaks up along the paper grain. On a
  wide screen the bursts open over the bay beside the bell tower, on a phone above the roofs.

Files: `full/*.webp` stills, `orbit-day.mp4`, `orbit-night.mp4`, `fireworks-night.mp4`, `smoke-day.mp4`.

## Frame cost

Apple M4 Pro, Chromium, scene and all passes, every frame finished on the GPU before the next one starts:

| Canvas | Site, day / night | `?wc=a`, day / night | with smoke / fireworks |
|---|---|---|---|
| 2385 × 1341 | 4.2 / 6.0 ms | 10.1 / 10.9 ms | 10.6 / 9.8 ms |
| 780 × 1688 (canvas size of a phone, not a phone) | 3.7 / 4.2 ms | 5.7 / 6.2 ms | 3.5 / 4.1 ms |

The live page ran at 58 to 60 frames per second in all of these.

## Not checked

A real phone, a weak laptop, Safari and Firefox.

## The hinted mountain (`&mt=`)

Greg, 12 December 2026: the green mountain mass with its blotches and the left side read as dirt; show that the mountain is there
without putting it there. Three options next to the unchanged `?wc=a`, pictures in `mountain/`, all side by side in
`mountain/mt-sheet.webp`:

- `?wc=a&mt=paper` (M1): bare paper, loose green dabs within 26 m of the houses.
- `?wc=a&mt=wash` (M2): one flat blue-grey to sage wash with a drawn ridge, lighter towards the top, running down to the sea.
- `?wc=a&mt=line` (M3): the ridge and four terrace lines with the tip of the brush.

The ridge is drawn on an upright sheet behind the town, so it moves calmly with the camera and ignores the steps of the relief.
All three share a calm border without islands, tide marks, drops or yellow sky, pale stone ground between the houses instead of the
mountain blue, and no mule track behind the tower. Night is the same as without `mt`.

Pictures: `watercolor_capture.mjs <origin> <folder> mountain`, `MT=wash` for one option.

### Soft mountain (`&mt=soft&fade=1|2|3`)

Greg, 12 December 2026: M1 is the closest, but the mountain should be there over the whole height, without a blot, its right side
fading out very softly into a greenish almost-nothing, so that the bell tower gets contrast.

`soft` is `paper` plus one sage tone without an outline behind the houses. It is deepest at the bell tower, calmer on the left,
and thins out to the right down to 15 % of its strength, never to white. The fade starts at the tower as projected on the sheet, so
it holds in every angle and on a phone. Houses, the ground between them, beach and sea are not tinted.

- `fade=1`: lightest, gone at the right edge. `fade=2` (default): middle. `fade=3`: strongest and widest, still green at the edge.

Pictures: `mountain/mt-soft-{1,2,3}-*.webp`, next to M1 in `mountain/mt-soft-sheet.webp`.

### Texture in the green (`&tex=0|1|2`)

Greg, 12 December 2026: take `fade=2` and give the green a little texture so that it is not boring. `mt=soft&fade=2` is now what
plain `?wc=a` shows, with `tex=2` (approved, see `../APPROVED.md`). The mountain of v8-30, the former default described above, is `?wc=a&mt=full`.

The texture only changes the tone of the wash, so it has no edges of its own: broad strokes along the fall of the hill to the sea,
soft pools, a slight shift between warm and cool green, more paper grain, and a trace of level terraces beside the town. Beside the
bell tower the wash never gets thinner than the plain one. The pattern is tied to the tower and moves with it.

- `tex=0`: the plain wash. `tex=1`: subtle. `tex=2`: the strokes are easy to see.

Pictures: `mountain/mt-soft-2-tex-{1,2}-*.webp`, side by side in `mountain/mt-soft2-tex-sheet.webp`.
