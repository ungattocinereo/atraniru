# Live 3D hero in the Gaku look: plan (19 Dec 2026, 11:40 Italy time)

Brief: `live3d-brief.md`. Progress and the preview address: `live3d-progress.md`.

## 1. Route: the painted frames are projected back onto the real model

The approved look is made in two places: Blender materials, and a 2D pass on the finished frame (broken-colour dabs,
shadow glazes, grain). A normal texture bake would lose the second half. So the browser does this instead:

1. **Paint.** `style2.py` renders the approved style (C + soft D) from three cameras on the orbit: centre (the K1 eye),
   left and right ends. The ink is left out of these frames.
2. **Geometry.** The same Blender session exports exactly what the camera rendered (r5 model, all props), with no
   UVs and no materials.
3. **In the browser** each point of the model takes its colour from the centre frame if the centre camera sees it,
   otherwise from the left or right frame. The choice depends only on the point, never on the current view, so the
   paint is fixed to the world: nothing swims, crossfades or jitters when the town turns.
4. **Ink.** Line Art already gives the navy hand line as 3D strokes (about 1400 strokes, 19 000 points). They are
   exported and drawn as flat ribbons with real depth testing. Each stroke knows its own length, which gives the
   "contours draw themselves" intro for free.
5. **Life** (gulls, cloud, cars, people, boats, foam) is a separate layer of small sprites and one water shader.

Why this route:
- at the centre view the picture equals a `style2.py` render of the same camera, so the look stays approved;
- texels are spent only on what the limited orbit can see (a UV atlas of 390 000 triangles would need several times more);
- no change to the Blender model, no town built from code.

Prototype (done before this plan, `docs/redesign-nb/prototype/live3d/proto.html`): three 2048 px frames, orbit ±8°,
zoom, ink ribbons. Result: picture matches the render, holes behind buildings are filled from the side frames,
120 fps on the Mac at 424 000 triangles. One frame of 2048 px takes 20 s to render, so a full asset set takes minutes.

Rejected:
- UV atlas bake: loses the 2D pass, needs unwrapping, much heavier;
- real-time watercolour shader: cannot reproduce the dabs and glazes, would look different from the approved frames;
- ink baked into the paint: outlines would stick to the wall behind and split off when the town turns;
- screen-space edge detection for ink: loses the hand line.

## 2. Camera

- Orbit left/right around the vertical axis through the dome: ±8° on desktop and tablet, ±5° on phone (to be confirmed
  by the realism judge at the ends). Drag with mouse or finger; a slow idle sway of ±1.5° until the first touch.
- Zoom 0.9× to 1.5×: pinch, Ctrl/⌘ + wheel (trackpad pinch), and two small buttons. A plain wheel scrolls the page.
- Phone: horizontal drag turns the town, vertical drag scrolls the page. No pinch zoom on the page itself is blocked.
- Framing as in `renders/final/anchors.json`: the dome stays at the same fraction of the frame; horizontal angle
  17° (desktop), 8° (tablet), 4.4° (phone). In between the angle changes smoothly with the screen width.

## 3. Modules and file ownership

All web files live in `docs/redesign-nb/prototype/`. No bundler: ES modules, `three` 0.187.0 copied from the project's
`node_modules` into `live3d/vendor/`. Agents do not commit; the lead commits at checkpoints.

| Agent | Model | Owns (nobody else writes these) | Task |
|---|---|---|---|
| **bake** | sonnet | `scripts/atrani-gaku/style2.py` (hooks only), `live_export.py`, `live_bake.sh`, `live3d/assets/desktop/`, `live3d/assets/phone/`, `build/atrani-gaku/live3d/` | Asset sets, compressed geometry, `manifest.json`, `life.json`, contrast and shadow variants |
| **viewer** | sonnet | `hero-gaku-live.html`, `live3d/js/main.js`, `town.js`, `ink.js`, `camera.js`, `quality.js`, `intro.js`, `live3d/live.css` | Page, projection material, ink, controls, responsive framing, quality tiers, fallback, intro, title |
| **life** | sonnet | `live3d/js/life/*.js`, `live3d/assets/sprites/` | Gulls, cloud, cars, beach people, boats, water and foam |
| **realism judge** | fable | `docs/concepts/hero-gaku/live3d-realism.md` | Counts and likeness against the photos and `realism-sheet.md`, at centre and both orbit ends, desktop and phone |
| **style judge** | fable | `docs/concepts/hero-gaku/live3d-style.md` | Gaku look against `gaku-refs/` and `renders/final/`; picks the contrast variant; reviews life sprites and intro |
| **lead** | fable | `live3d-plan.md`, `live3d-progress.md`, `proto.html`, commits | Route, contracts, integration, checkpoints |

Contracts:
- `assets/<set>/manifest.json`: projector cameras (matrix, angle, size), paint files, geometry file, ink file, pivot
  (dome centre), tower top, sun, limits (orbit, zoom).
- `assets/<set>/life.json`: world coordinates for the life layer: road centre lines (SS163, ramp), beach sand
  polygon, shoreline, umbrella field box, moored boat positions, breakwater, parked-car spots taken out of the bake.
- Life modules: `create(ctx)` returns `{ update(time, dt), setQuality(level), dispose() }`; `ctx` gives `THREE`,
  scene, camera, manifest, life data, quality level. The viewer calls them; a missing module must not break the page.
- Debug hook `window.__atraniLive`: `setAz(deg)`, `setZoom(x)`, `setTime(t)`, `intro(0..1)`, `stats()`,
  `quality(level)`; used by the judges and for measurements.

## 4. Assets and budgets

| | Desktop | Phone |
|---|---|---|
| Paint frames | centre 4096×2048 + left/right 3072×1536, WebP | centre 1536×2732 + left/right 1024×1820, WebP |
| Paint transfer | ≤ 3.5 MB | ≤ 1.2 MB |
| Geometry | ≤ 400 000 triangles, ≤ 1.5 MB compressed | ≤ 220 000 triangles (far terrain and hidden backs reduced), ≤ 0.9 MB |
| Ink | ≤ 0.4 MB (binary) | ≤ 0.25 MB (shortest strokes dropped) |
| JavaScript | ≤ 260 KB gzip (three 0.187 + viewer + life) | same |
| Draw calls | ≤ 16 | ≤ 10 |
| Frame rate | 60 | 60 on recent phones, never below 30; pixel ratio capped at 2 |
| Life | 7 gulls, 9 cars, 14 walkers, 6 boats, cloud, foam | 3 gulls, 3 cars, 5 walkers, 2 boats, cloud, foam |
| First picture | pale wash placeholder ≤ 20 KB in the HTML request, under 1 s | same |
| Live scene starts | ≤ 2.5 s on cable | ≤ 4 s on fast 4G |

Rules: the animation loop stops when the hero is off screen or the tab is hidden; with `prefers-reduced-motion` no
sway and no intro; without WebGL2, with Save-Data, or after a failed load the approved still (`img/hero-gaku-*.webp`)
stays. Everything is local except Google Fonts.

## 5. Intro (about 2.4 s after the assets are ready)

1. First paint: paper with a pale blurred wash of the picture (the placeholder).
2. 0–0.9 s: colour blooms like wet watercolour, spreading from the church outwards (soft noise edge fixed to the
   picture, no flicker).
3. 0.5–1.9 s: the navy contours draw themselves stroke by stroke, church first, then town, then hills.
4. 1.6–2.4 s: the cloud drifts in, gulls arrive, the title rises. Then the idle sway starts.

## 6. Life layers (day)

- **Gulls:** foreground over the beach, near the umbrellas, the shoreline and the breakwater (places confirmed on the
  photos by the realism judge). White body, navy line, two-part wings that flap and glide on looped paths; one or two
  sit on the breakwater.
- **Cloud:** one soft, fluffy, blurred cloud drifting slowly across the top where the menu sits; warm white with a
  cobalt underside, slight parallax when the town turns; its faint shadow may pass over the hill.
- **Cars:** small lightly drawn cars and a bus on SS163 and the ramp, slow, hidden correctly behind buildings and
  inside the tunnel. The parked cars of the bake stay.
- **Beach:** a few walkers along the shore, swimmers' heads bobbing, two or three umbrellas swaying a little.
- **Boats:** moored boats rock; one small boat crosses slowly.
- **Water:** foam line breathing at the shore, slow light bands on the sea. No noise overlay anywhere.

## 7. Contrast and shadows

Done in the bake, not as a filter: `style2.py` gets two knobs (cast and own shadow strength, final contrast curve).
The bake agent renders three levels of the centre frame; the style judge picks one that separates the buildings
without leaving the Gaku palette (cobalt shadows, no black, no brown). A small live contrast uniform stays for tuning.

## 8. Title

Remove «самый маленький город Италии». Above «Атрани» a small line «добро пожаловать в», same serif family, set
over the «трани» part (left edge at the start of «т», baseline just above the caps). Desktop: block bottom-left.

## 9. Checkpoints (Italy time, 19 Dec)

| # | When | What |
|---|---|---|
| 0 | 11:40 | Route prototype works, plan pushed |
| 1 | 12:45 | Desktop asset set v1, page with orbit and zoom, new title, preview on port 4361 |
| 2 | 13:45 | Life layers v1 and intro; contrast variant picked |
| 3 | 14:45 | Phone set and quality tiers; both judges' first reviews |
| 4 | 16:00 | Fixes from the judges, measured budgets, day version ready for the owner |

Later (not today): night version, move into the Astro site (`src/scripts/`), publishing.

## 10. Risks

- **Stretched paint on walls seen edge-on from the centre.** The shader may prefer a side frame where the wall faces
  it better; if still visible, add two more frames at ±4°.
- **Paint of a front object spilling onto the surface behind it** along outlines when turned. Fix: shrink the
  visibility mask of each frame by a pixel or two; the ink line covers most of it.
- **Contour lines of round shapes (dome, hills)** are right only for the centre view; at ±8° they sit slightly inside.
  If the judges object: export the left and right contours too and fade between them.
- **Model edge.** At the orbit ends the frame may reach the end of the terrain or sea. The judge checks; the orbit
  limit or the terrain is adjusted.
- **Phone memory and decode time** for three frames. Fallback tier: centre frame only with a smaller orbit.
- **Tablet sharpness.** The tablet uses the desktop set at a tighter angle; if soft, it gets its own centre frame.
- **Spatter dots** of the still picture are tied to the frame, not the world; they are left out of the live scene.
