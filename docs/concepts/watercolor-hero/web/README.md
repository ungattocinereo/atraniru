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

## Frame cost

Apple M4 Pro, Chromium, scene and all passes: 8 ms at 2385 × 1341, 3.4 ms at 780 × 1520 (the canvas size of a phone, not a real phone).

## Not done yet

- Night is the existing festival night with brush and grain over it, not a painted night. Fireworks and smoke keep their old shapes.
- Not measured on a real phone or a weak laptop. Not checked in Safari or Firefox.

Pictures and film: `node scripts/atrani-blender/watercolor_capture.mjs <origin> <folder>` with a dev server running.
