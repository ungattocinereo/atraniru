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
