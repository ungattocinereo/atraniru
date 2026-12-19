# Live 3D hero: progress

Plan: `live3d-plan.md`. Preview server: `python3 -m http.server 4361` in `docs/redesign-nb/prototype/`.

## Summary of the plan

- Route: the approved painted frames from three cameras (centre, left, right) are projected back onto the real
  Blender geometry in the browser; the ink is drawn as 3D strokes; life is a layer of small sprites.
- Orbit ±8° (phone ±5°), zoom 0.9–1.5×, church stays at its place in the frame.
- Agents: bake (assets), viewer (page, camera, intro, title), life (gulls, cloud, cars, beach, boats, water),
  realism judge, style judge.
- Budgets: desktop about 5.5 MB in total, phone about 2.5 MB; 60 fps; still picture as fallback.

## Checkpoint 0 (19 Dec, 11:40 Italy time)

- Route prototype works: http://localhost:4361/live3d/proto.html (drag to turn, wheel to zoom). Low-resolution
  test frames; no life, no intro, old title.
- Measured: 424 000 triangles, 120 fps on the Mac; one 2048 px frame renders in 20 s.
- Next: checkpoint 1 at about 12:45 (desktop assets, real page with the new title).

## Checkpoint 1 (19 Dec, 12:00 Italy time)

- Live page: http://localhost:4361/hero-gaku-live.html (drag to turn, Ctrl/⌘ + wheel or the +/− buttons to zoom).
- Done: desktop and phone asset sets, page with orbit, zoom, intro, new title, first version of all life layers
  (gulls, cloud, cars, beach people, boats, foam).
- Measured on the Mac at 1440×900: 6 draw calls, 424 000 triangles, 61 fps. Desktop set 5.2 MB (paint 3.2 MB,
  geometry 0.65 MB, ink 0.34 MB), phone set 1.5 MB.
- Known weak points: the cloud is bubbly and sits too low; contrast level not picked yet; judges have not reviewed.
- Next: judges' reviews, contrast pick, phone check.

## Checkpoint 2 (19 Dec, 12:10 Italy time)

- Both judges reviewed the first version: `live3d-style.md`, `live3d-realism.md`.
- Pass: counts (tower, dome, arcades, anchor, San Salvatore), centre look on desktop and phone, zoom, phone framing.
- Contrast picked by the style judge: shadows ×1.45, final curve 1.20.
- Must fix (in work): cloud (rings, too low), gulls and walkers too big, cars drawn side-on, stepped seams and smears
  at the ends of the turn, a hole in one west house at +8°, intro (line must be the event), phone title haze.
- In work now: rebake with the new contrast and five frames on desktop, viewer and life fixes.

## Checkpoint 3 (19 Dec, 12:25 Italy time)

- Rebake in: shadows ×1.45, final curve 1.18 (1.20 pushed the lights over the judge's limit), painted cars removed
  (moving ones replace them), the hole in the west house closed, five frames on desktop (centre, ±4°, ±8°), extra
  ink for walls that only show when the town turns.
- Viewer: soft blend between frames (no stepped seams), frames chosen by how well a wall faces them, intro reordered
  (pale wash, then fast contours, then full colour), phone title haze cut, title in navy.
- Life: cloud redrawn and moved to the top band behind the menu; cars as wash blocks seen from above; people as two
  dabs; boats from above; foam on the real waterline when the data is there.
- Checked by the lead at 1440×900, azimuth −8 / 0 / +8: clean, 61 fps, 6 draw calls.
- Sizes: desktop set 4.9 MB (paint 3.8, geometry 0.65, ink 0.37), phone set 1.7 MB (paint 1.2, geometry 0.34, ink 0.18).
- Open: gulls are not readable at normal zoom (fix in work); second pass of the judges.

## Checkpoint 4 (19 Dec, 12:29 Italy time): day version ready for a first look

- Page: http://localhost:4361/hero-gaku-live.html
- Gulls fixed: four readable gulls in the foreground over the shore on desktop (26–42 px wingspan), two on phone,
  plus a small flock near the town. Phone now really runs the reduced life set (it was running the desktop one).
- Checked by the lead after the last changes: desktop 1440×900 and phone 390×844 at the centre view; console clean.
- Not done yet: second pass of both judges on the fixed version; test on a real phone; tablet check; the old SS163
  through the town has no exported centre line (cars use a hand-made one); cloud shadow on the hill.

## Checkpoint 5 (19 Dec, 13:57 Italy time)

- Decisions: turn stays ±8° / ±5°; plain wheel scrolls the page; everything is anchored in the world.
- Gulls: every gull flies a fixed loop in the world; four in the foreground over the shore on desktop, two on phone,
  in frame across the whole turn. They are drawn larger than life (10 m and 6.5 m span) to read at this distance.
- Cloud: redrawn with heads and layers, now a real cloud in the world above the bay; its soft cobalt shadow slides
  over the slope. At full zoom it leaves the frame.
- Umbrellas sway slightly (canopies tilt, poles stay planted). Title space is reserved from first paint (no shift).
- Checked by the lead at 1440×900 and 390×844, centre view: 61 fps, 6 draw calls on desktop; console clean.
- Next: second pass of both judges.

## Checkpoint 6 (19 Dec, 14:04 Italy time): judges' second pass

- Realism judge: no must-fixes; fit to show the owner. Counts, phone framing, gulls, cars, people, boats, foam and
  cloud all pass.
- Style judge: fit to show; one must-fix (cars too small and pale), now fixed: cars 6 m in full colour with cobalt
  shadows, bus with roof stripe and windscreen, 12 vehicles on desktop and 4 on phone. The fix was checked by the lead
  at 1440×900 (−8° / 0 / +8°), not re-judged.
- Polish left (not blocking): parked cars on the square under the west arcade; 10 m break in SS163 east of the
  church; jagged strips on the west ridge at the ends of the turn; stray ink ticks on the slope by the tower; faint
  double contour on the tower at −8° and on phone at full zoom; phone small title line needs a soft paper glow;
  desktop paint could be sharper; cloud clipped at the top at +8°.
- Not tested: a real phone or tablet; motion judged from frozen frames only.

## Checkpoint 7 (2026-12-19): Italian look on r6 geometry

Owner-approved round: roofs and vaults on houses, small details, Italian colours with less green, graphic light.

- Geometry `Atrani-gaku-r6.blend` (built by `scripts/atrani-gaku/t_r6.py` from r5): 57 barrel-vault roofs, 18 small house domes (none near the church dome), flat terraces with parapets, 40 chimney caps, 666 shutters, 13 laundry lines, 98 pots, 9 pergolas, awnings, 8 majolica panels, 17 bougainvillea blots, 8 stair flights. +35 632 triangles.
- Look `GK_LOOK=italy` in `style2.py` (unset = previous look): high even sun (el 62, az 200), terrain and cliffs cast no shadow, short blue/lilac cast glaze, town not in shadow; facades about 38 % white/cream plus peach, ochre, rose, lemon, coral, mint; slopes less saturated with silvery olive, dry ochre grass and limestone patches; umbrellas and boat hulls in coral/cobalt/lemon. Defaults GK_SHADOW 1.05, GK_CONTRAST 1.12 (replaces the 1.45 / 1.18 darkness approach).
- Rebake command: `GK_LOOK=italy LIVE_BLEND=<repo>/blender/Atrani-gaku-r6.blend scripts/atrani-gaku/live_bake.sh desktop|phone`.
- Measured: desktop paint 3.70 MB, geometry 0.71 MB (423 368 triangles), ink 0.40 MB (1785 strokes), 6 draw calls. Phone paint 1.18 MB, geometry 0.37 MB (231 179 triangles, 5 % over the 220k target), ink 0.19 MB (996 strokes), 5 draw calls.
- Before/after screenshots: `docs/concepts/hero-gaku/live3d-shots/{before,after}-desktop-1440x900.png`, `{before,after}-phone-390x844.png`.
- Known weak points: hills still olive-yellow overall; white vaults separate weakly from white facades at this distance; west terraces flatter without the blue shadow mass. Judges' pass on this look: pending.
- Preview: http://localhost:4361/hero-gaku-live.html
