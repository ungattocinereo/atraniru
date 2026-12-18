# Style stage — work order for the finished frames (`style1`)

Author/reviewer: Fable agent. Implementer: you. Scope: finished, viewable hero frames of Atrani in the manner of
Gaku Tada: K1, K2, K3 at final quality 2560×1440 plus a 2× crop of the church. The owner wants a result he can
look at now, not test frames. Order of work: **K1 first, complete and checked**, then K2 and K3 with the same
script. Spec: `.gaku-worktree/docs/concepts/hero-gaku/blender-tz.md` §5–7, §10 (style list). This order wins where
it is more specific.

## 0. Rules

- Work only inside `/Users/greg/Documents/Code/Atraniru`. Never save over any `blender/*.blend`. The script opens
  `blender/Atrani-gaku.blend`, changes it in memory, may save a copy as `blender/Atrani-gaku-style.blend`.
- Do not edit geometry (another agent owns `build_stage1.py`). The dome is decided ("slightly bigger than life",
  already in the geometry): do not judge or change it. If geometry blocks you, report it.
- Manner from Gaku, colours never. Only the palette in §3. No brown, no black, no Gaku blue/red/green.
- The owner's complaint about the last attempt (`refs/model-now-cam-a.jpg`): it looks crumpled, edges are ragged,
  green blobs hang in the air, the background swirls. Every decision below is aimed at that. When in doubt:
  fewer, larger, calmer shapes and more clean paper.
- Look at these before starting: `build/atrani-gaku/gaku-ref/reel1-sheet.jpg`, `reel2-last.jpg` (manner),
  `.gaku-worktree/docs/concepts/hero-gaku/renders/stage1b/after-K1.jpg`, `after-K3.jpg` (geometry now),
  `build/atrani-gaku/fable/style/proto2-K3.jpg` and `proto.py` (my 3-second feasibility render: proves the
  pipeline and shows what NOT to ship — amoeba holes in sea and hills, CAD-dense line, shadow on the sea,
  white tower).
- Iterate at 1280×720 with 16 samples (3–7 s per frame). Render final quality only when the checks in §10 pass.

## 1. Deliverables

- Script `.gaku-worktree/scripts/atrani-gaku/style1.py`. Run:
  `/Applications/Blender.app/Contents/MacOS/Blender -b blender/Atrani-gaku.blend --python .gaku-worktree/scripts/atrani-gaku/style1.py -- OUTDIR [views] [width]`
  All pixel sizes in the script derive from one constant `W` (2560 final), so the draft size needs no other edits.
- Check script `.gaku-worktree/scripts/atrani-gaku/style1_check.py` (numpy inside Blender Python; system python
  has no PIL; `magick` and `ffmpeg` exist in `/opt/homebrew/bin`).
- In `build/atrani-gaku/review/style1/`: `K1.jpg`, `K2.jpg`, `K3.jpg` (2560×1440, JPEG q93) and the same as
  `K*.png`; `church-2x.jpg` (§9); `K*-raw.png` (before paper grain); `K*-paint.png`, `K*-cast.png` (AOV masks);
  `sheet-mask-K*.png`; `check.txt` (output of the check script); `notes.md` (what was done, parameters, seeds,
  render time, what failed, which frames are final).
- All random values come from fixed seeds written at the top of the script (`SEED = 20261218`).

## 2. Facts verified in Blender 5.3.0 headless (do not re-discover)

- Engine id is `'BLENDER_EEVEE'` (`'BLENDER_EEVEE_NEXT'` does not exist). Cycles is available but not needed.
- The file opens in AgX. Set `scene.view_settings.view_transform = 'Standard'`, `look = 'None'`, or colours shift.
- Shader nodes that work in EEVEE: `ShaderNodeShaderToRGB`, `ShaderNodeOutputAOV` (an AOV fed from Shader-to-RGB
  math works and appears as a Render Layers output), `ShaderNodeTexImage` with `projection='BOX'`,
  `ShaderNodeAttribute`. Material `surface_render_method` is `'DITHERED'` or `'BLENDED'`.
- Compositor: `scene.compositing_node_group = bpy.data.node_groups.new(name, 'CompositorNodeTree')`; the output is
  a `NodeGroupOutput` with `ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')`.
  `CompositorNodeComposite`, `CompositorNodeMixRGB`, `CompositorNodeMath`, `CompositorNodeColorRamp` are gone: use
  `ShaderNodeMix` (`data_type='RGBA'`, inputs 6/7, output 2), `ShaderNodeMath`, `ShaderNodeValToRGB`.
  `CompositorNodeAlphaOver` inputs are `Background`, `Foreground`.
- Grease Pencil v3: `bpy.data.grease_pencils.new()` gives an object of type `'GREASEPENCIL'`. Layer →
  `layer.frames.new(1).drawing`; `drawing.add_strokes([n_points, ...])`; point fields `position`, `radius`
  (world units), `opacity`, `vertex_color`; stroke fields `material_index`, `cyclic`, `softness`, `start_cap`.
  GP material: `bpy.data.materials.create_gpencil_data(mat)`, `mat.grease_pencil.color`, `show_fill`.
- Line Art: modifier type `'LINEART'` on the GP object; `source_type='COLLECTION'`, `source_collection`,
  `target_layer` (layer name), `target_material`, `radius`, `use_contour/use_crease/use_intersection/use_material/
  use_edge_mark/use_loose`, `crease_threshold`, `chaining_image_threshold`. It evaluates headless:
  `gp.evaluated_get(depsgraph).data.layers[name].frames[0].drawing.strokes` is readable (1329 strokes for
  collection `landmarks` in under a second). It renders in EEVEE with `film_transparent`. A radius of 0.2 m gave
  about 2.3 px at K3, 1920 wide: GP radius is in metres.
- GP modifiers exist (`GREASE_PENCIL_OPACITY/THICKNESS/NOISE/SIMPLIFY/LENGTH/VERTEX_WEIGHT_PROXIMITY`), but the
  baked route in §6 is simpler and deterministic. Use it.
- Sun convention, checked against the clay shadows: `to_sun = (sin az·cos el, cos az·cos el, sin el)` with az 240°
  from north clockwise, el 38° → `(-0.682, -0.394, 0.616)`: sun in the south-west, shadows fall to the north-east
  (to the right and back in K1–K3). Sun object: `rotation_euler = to_sun.to_track_quat('Z','Y').to_euler()`.
  South and west faces are lit; the east faces of the church seen from K3 are in own shade. That is correct.
- With sun `energy = π` and a black world, Shader-to-RGB of a white Diffuse BSDF equals `max(N·S,0) × visibility`.
- Scene: merged meshes `terrain`, `town` (137 k faces), `landmarks`, `shore`, `props`, `glass`, `lamps`, `boats.*`,
  `gull`, plus 36 `gk_*` objects in collection `gaku_stage1`; `gaku_festival` is hidden (keep hidden). There is no
  sea object and no `FOCUS` empty: create both. 82 point lights `Luce architettonica*`: hide in render.
  Old meshes carry colour attributes `albedo`/`Pigmento` (the old atlas colours). Never output them; you may read
  `albedo` only to classify faces (green vs rock, saturated umbrella vs other).
- Textures (`3dTextures/Generated Image December 12, 2026 - …jpg`, read only): `10_24AM` paper grain (cream, its
  mean is not white); `10_24AM-2` grey cloudy wash; `10_25AM-2` turquoise sea; `10_26AM` cobalt sea; `10_25AM`
  tiles; `10_26AM-2` foliage; `10_26AM-3` rock; `10_27AM` masonry; `10_23AM` a reference painting (not a texture).
  Use textures as **luminance only** (RGB→BW → density of the wash). Their own hues (beige, brown, Gaku-like blue)
  must not reach the frame.

## 3. Scene setup

- Cameras: copy the K1–K3 tuples and the eye formula from `clay.py` `VIEWS` exactly (K1 az 14 el 19.5 d 1650 target
  (0,30,30) fov 15; K2 az 14 el 10 same target fov 14; K3 az 27 el 16.5 d 1500 target (30,25,30) fov 12.5).
  Azimuth, target and elevation are frozen. 2560×1440, `sensor_fit='HORIZONTAL'`, clip 5…6000.
- `FOCUS` empty at the apse: start at (58, 6, 22), then snap it by a ray cast from the K3 eye to the centre of the
  apse wall and write the result in `notes.md`. `d = distance(world position, FOCUS)` drives everything below.
- Sun `gk_sun`: energy π, `angle = radians(2.5)`, shadows on, `use_shadow_jitter=True`.
  Final: `taa_render_samples = 128`, `eevee.shadow_ray_count = 3`, `shadow_step_count = 8`. `use_raytracing=False`,
  `use_fast_gi=False`. World: Background strength 0 (black); `film_transparent=True`.
- Sea `gk_sea`: plane 3000 m at z = 0.
- Palette (sRGB hex → convert to linear for node values):
  paper `#FBF8F1`; walls lavender `#E6E1F2`, rose `#F4DCDC`, cream `#F8EFD9`; roof `#EFA677`; dome `#3FA27F` +
  `#F0CF52`; tower `#EDC25E`; sea `#9FD3E6` → `#5E8FD0`; sage `#A9BFA0`; stone `#D9D6E3`; sand `#EFEAE2`;
  shadow `#9AA6DE` → `#C3BFDB`; ink `#14203A`; umbrellas `#F0655A`, `#2FB3B0`, `#F6C445`.

## 4. Fills: one node group `GK_WASH`, one material per class

All materials are Emission only (no physical light reaches the camera). Build one group and instance it.
Inputs: `Tint` (lit colour), `Dense` (own-shade colour), `Cover0`, `Cover1` (painted share at d = 25 m and at
d = 260 m), `ShadowGain` (0…1), `StrokeScale` (vector). Numbers are starting values that rendered correctly in
`proto.py`:

1. `L` = RGBtoBW(ShaderToRGB(Diffuse white)). `ns` = dot(Geometry.Normal, to_sun).
2. `facing` = smoothstep(ns, 0.04, 0.14). `own` = 1 − facing.
3. `vis` = clamp(L / max(ns, 0.08)); `cast` = facing × (1 − smoothstep(vis, 0.35, 0.65)). The sun angle gives a
   sharp edge at the object and a softer one farther away; do not blur it afterwards.
4. `cover` = map range(d, 25 → 260, Cover0 → Cover1), clamped.
5. `paint` (0…1 with a soft edge). Two sources, multiplied:
   - per building: 1 when `gk_seed < gk_cb`, both baked face attributes (§5). A building is painted whole or not
     at all. No noise edge may cross a facade.
   - brush mask for large continuous surfaces (terrain, sea, sand, long walls): 3D Noise on
     `Position × StrokeScale`, `Detail 0`, `Roughness 0`, remapped 0.28…0.72 → 0…1, then
     `smoothstep(cover − n, −0.10, 0.10)`. The noise must be **stretched** so holes read as brush strokes, never
     as amoebas: sea `StrokeScale = (0.004, 0.05, 0.05)` (strokes ~250 m long, ~20 m wide, horizontal on screen);
     terrain `(0.012, 0.012, 0.004)`; sand and stone `(0.01, 0.03, 0.03)`. Isotropic noise is forbidden.
6. Wash density: `10_24AM-2` box-projected, `Position / 40`, blend 0.3, RGB→BW, map 0.55…0.95 → 1.0…0.45.
   `density = paint × wash`. Brush marks 1–3 m on the model; adjust the divisor, never the hue.
7. `base` = mix(paper, mix(Tint, Dense, own), density).
8. Shadow colour = mix(`#9AA6DE`, `#C3BFDB`, map range(d, 30 → 300)). Shadow strength =
   `cast × ShadowGain × map range(d, 60 → 400, 1.0 → 0.45)`. `out` = mix-multiply(base, shadow colour, strength).
   Shadow ignores `paint`: an unpainted far house may keep only its cast shadow (spec §6.4).
9. Sheet margin (§7): multiply `density` and shadow strength by the sheet mask sampled at Window coordinates.
10. Emission ← `out`. AOV outputs (type VALUE): `gk_paint` ← density, `gk_cast` ← shadow strength.

Classes (assign by material name, then by region; keep the table in the script as data):

| Class | Source | Tint (lit) | Dense (own shade) | Cover0 / Cover1 | ShadowGain |
| --- | --- | --- | --- | --- | --- |
| WALL | `Calce e colori del borgo`, `gaku_facade`, `gaku_white_house`, `gaku_parapet`, `gaku_vault`, `gaku_terrace_wall` | mix(paper, building tint, 0.35) | building tint × `#E4E2F4` | 0.95 / 0.30 | 1 |
| ROOF | `Coppi della Maddalena…`, `gaku_roof_tile` | `#EFA677` | `#E79A7C` | 0.95 / 0.40 | 1 |
| DOME | `Maiolica delle cupole` | `#3FA27F` | `#3A9584` | 1 / 1 | 0.6 |
| TOWER | faces of `landmarks` and `gk_tower_*` with centroid in box x 79…91, y 34.5…46.5, z ≥ 26 (verify the box in a top view) | mix(paper, `#EDC25E`, 0.75) | `#E3BB78` | 1 / 1 | 1 |
| STONE | `Muratura delle arcate`, `gaku_masonry`, `Scoglio calcareo`, `gaku_rock`, `gaku_cliff_rock`, `Pietra dei vicoli`, `Basamento…`, `gaku_concrete` | mix(paper, `#D9D6E3`, 0.6) | `#C9C6DD` | 0.90 / 0.25 | 1 |
| DARK | `gaku_grotto_dark`, `gaku_dark_west` | `#9AA6DE` | `#9AA6DE` | 1 / 0.6 | 0 |
| SAND | `Pietra, sabbia e selciato`, `Ghiaia vulcanica` | `#EFEAE2` | `#E3E0E6` | 0.85 / 0.2 | 1 |
| SLOPE | `Monte Aureo…` | sage `#A9BFA0` where `albedo` is green, else stone | Tint × `#E4E2F4` | 0.55 / 0.10 | 0.5, and 0 beyond d = 220 m |
| SEA | `gk_sea` | mix(`#9FD3E6`, `#5E8FD0`, map range(−y, 60 → 320)) | same | 0.80 / 0.15 | 0 |
| WINDOW | `Vetri delle finestre`, `gaku_glass`, `gaku_window` | mix(paper, shadow colour, map range(d, 40 → 140, 0.8 → 0)) | same | 1 / 1 | 0 |
| ACCENT | saturated faces of `props` (umbrellas): one of the three accent colours per mesh island, by seed | accent | accent × 0.9 | 1 / 1 | 0 |
| LINEONLY | `lamps`, `boats.*`, `gk_parapet_posts`, `gaku_metal`, `gaku_sunbed`, all other `props` (figures, chairs, panels) | Transparent BSDF, no fill | — | — | — |

Building tint by seed: cream 40 %, lavender 35 %, rose 25 %. Saturated colour is allowed only on DOME and ACCENT.
The sea gets no cast shadow and no foam line. Check every Dense value on screen: none may read brown or
grey-black. `gull`: hide. LINEONLY objects still cast shadows (umbrellas and boats must shade the sand).

## 5. Baked per-building attributes (town is one mesh)

For `town`, `landmarks`, `shore`, `gk_left_houses`, `gk_roof_*`: compute connected components (numpy union-find
over edges). A component whose bbox volume ≥ 150 m³ is a building body. Every smaller component (window frame,
cornice, parapet) takes the id of the body whose XY bbox (grown by 0.5 m) contains its centroid, else its own id.
Write face-domain float attributes `gk_seed` = hash(id, SEED) in 0…1 and `gk_cb` = cover at the body centroid
(the §4.4 ramp), and a face-corner colour `gk_tint`. The shader reads them with `ShaderNodeAttribute`. Roofs take
the seed of the body under them, so a painted house has a painted roof. Print the body count per object.
Fallback if bodies cannot be separated (count < 40 in `town`): quantise the seed on a 14 m world XY grid and say
so in `notes.md`.

## 6. Ink line

Colour `#14203A`, GP material `gk_ink`, no fill. One GP object `gk_ink`, three layers.

1. Create collections `LA_focus`, `LA_town`, `LA_far` by **linking** objects (do not move them):
   `LA_focus`: `landmarks`, `gk_tower_*`, `gk_bastion_niches`, `shore`;
   `LA_town`: `town`, `gk_roof_*`, `gk_long_house`, `gk_white_house`, `gk_west_*`, `gk_lower_road`, `gk_bridge`,
   `gk_ss163_*`, rocks, `props`, `lamps`, `boats.*`, `gk_parapet_posts`, `gk_platform`;
   `LA_far`: `terrain`, `gk_cliff_w`, `gk_left_*`, `gk_terraces`, `gk_bando`.
   `shore` is one mesh: do not split it; the distance rules in step 3 thin its far parts.
2. One temporary Line Art modifier per collection, evaluate, read the strokes (§2):
   focus: contour + crease (`crease_threshold = radians(140)`), no intersections;
   town: contour only; far: contour only. `chaining_image_threshold = 0.01`.
3. Bake into static strokes in Python, then remove the modifiers. Per stroke, with `d` = distance of its midpoint
   to `FOCUS`, `mpp` = metres per pixel at the target = `2·D·tan(fov/2)/W` (at W = 2560: K1 0.170, K2 0.158,
   K3 0.128) and a seeded random number:
   - keep probability: d < 40 m → 1; 40…120 m → 1 → 0.45; 120…300 m → 0.45 → 0.12; beyond 300 m → 0.05.
     Strokes shorter than 8 px are dropped beyond 60 m. Far layer: keep only strokes longer than 110 px, then cut
     20–40 % of each stroke's length from random ends (the broken ridge contour).
   - width at W = 2560: 2.5 px at d < 40 m → 1.8 px at 150 m → 1.5 px beyond; `radius = px × mpp / 2`. Taper the
     two end points of every stroke to 40 %.
   - opacity: 1.0 at focus → 0.55 at 300 m.
   - jitter: seeded offset ≤ 0.5 px per point, smoothed along the stroke (no fine tremor).
   - multiply opacity by the ink sheet mask (§7) at the point's screen position; drop strokes whose mean is < 0.1.
4. Double lines: project all kept points to screen, rasterise into a 3 px grid, process strokes longest first, and
   drop a stroke when more than 60 % of its points fall in cells already taken. Report how many were dropped.
5. Target density: the church crop must read as a drawing, not as CAD. If more than ~12 % of the crop is ink,
   raise the crease threshold or the drop rate. A line on every second window near the focus is enough.
6. Line Art depends on the camera: rebuild the ink for each of K1, K2, K3.

## 7. Sheet margin (the owner's main complaint)

One mask per camera, built with numpy at W × H, saved as `sheet-mask-K*.png`, loaded as an image, sampled in
`GK_WASH` at Window coordinates (so it does not touch the line) and separately in §6.3 for the ink.
Sizes below are for W = 2560; scale with W.

- Shape = union of a superellipse (exponent 2.6) and 5–8 broad strokes. Superellipse centre at 54 % of width,
  50 % of height; half-axes 39 % of width, 36 % of height (K3: centre at 58 %, so the left dissolves earlier).
- Strokes: capsules 160–290 px wide, 530–1200 px long, each tilted ≤ 12° from horizontal (sea, bottom) or from
  the slope direction (hills, top); ends tapered like a dry brush (width falls to 30 % over the last 25 % of the
  length). Lower strokes may run off the bottom edge. The left cliff gets 2 near-vertical strokes (spec §6.7).
- Edge: Gaussian blur σ = 18 px, then smoothstep 0.35…0.65. No noise and no texture of any kind in the mask.
- Hard constraint: mask = 0 in the outer 6 % at the top (86 px), left and right (154 px). Multiply by a clamp
  ramp to guarantee it. The bottom is free.
- Ink mask = the same shape dilated by 80 px (line outlives colour a little), same 6 % constraint.
- The margin is the safety net. The main fading is done in 3D by `d` (§4, §6). If a house is cut by the mask edge,
  move a stroke; do not add noise.
- Slopes: at most 2–3 pale washes and a sparse ridge line. Nothing green may float detached from the hill mass:
  bias the SLOPE `cover` by +0.2 within 120 m of the town so the washes stay attached to it.
- Lower-left quarter stays calm for the site headline: paper and a few long sea strokes, nothing else.

## 8. Paper, grain, spatters, compositor

- Compositor: Render Layers → Alpha Over on a solid `#FBF8F1` → save `K*-raw.png` → multiply by grain → output.
- Grain: load `10_24AM`, scale so it covers the frame and crop (do not stretch) in numpy, divide by its own mean
  colour, then `grain = mix(1, grain, 0.7)`. Paper areas of the final frame must average within 2/255 of
  `#FBF8F1`. Same grain image, same sheet coordinates, for all cameras. Nothing else in the compositor: no blur,
  no filters.
- Spatters: 22 single-point GP strokes on the camera-facing plane through `FOCUS`, fixed seed, radius 0.15–0.7 m
  (2 large, 6 medium, 14 small), placed 18–70 m from `FOCUS` in a loose diagonal cluster to the lower right and
  upper left, none over the dome, the tower or the lower-left quarter. 17 ink, 3 `#9AA6DE`, 2 `#EFA677`.

## 9. Render and save

- Per camera, K1 first: build mask → set camera → build ink → render → save `K*.png`, `K*.jpg`, raw, AOV masks
  (second compositor output, or a multilayer EXR read back with `bpy.data.images.load`). Run the check script and
  fix failures before moving to the next camera. If time runs short, a fully passing K1 with its church crop is
  worth more than three half-done frames: say in `notes.md` which frames are final.
- `church-2x.jpg`: render K1 again at 5120×2880 (same camera; ink radius is in metres, so the line scales by
  itself; upscale the mask and the grain ×2) and crop 2560×1440 centred on the projected `FOCUS` with `magick`.
  If 5120×2880 fails on memory, render the crop region with a render border at the same scale.
- At the end optionally `bpy.ops.wm.save_as_mainfile(filepath='blender/Atrani-gaku-style.blend', copy=True)`.
  Write in `notes.md` the size and mtime of `Atrani-gaku.blend` you rendered from (another agent may rebuild it),
  and confirm that `Atrani-web.blend` and `Atrani.blend` are unchanged.

## 10. Acceptance (I check each line; `style1_check.py` prints the numbers per camera)

| # | Spec §10 item | Pass when |
| --- | --- | --- |
| 1 | One focus | Ink pixel share and mean `gk_paint` inside a 400 px circle around `FOCUS` are ≥ 3× those in the rest of the frame; by eye the church is the first thing seen |
| 2 | Paper ≥ 1/3 | In `K*-raw.png` the share of pixels within 3/255 of `#FBF8F1` is ≥ 0.36 (K3 ≥ 0.40); lit walls near the focus are mostly paper |
| 3 | Shadows | `gk_cast` > 0.5 covers visible areas under the arches, on the roofs right of the tower and on the sand under the umbrellas; those pixels have hue 225°…260°; no cast shadow on the sea |
| 4 | Line | Darkest pixels are `#14203A` ± 6; no pixel with all channels < 16; no parallel line pairs at cornices in the church crop |
| 5 | No brown | 0 pixels with hue 10°…45°, S > 0.35, V < 0.70. Pixels with S > 0.55 lie only inside the dome and umbrella screen boxes (print the boxes) |
| 6 | Small things as line | Lamps, railings, boats, posts have no fill: their screen boxes hold only paper, shadow and ink |
| 7 | Edges | Outer 6 % top/left/right of `K*-raw.png`: max deviation from paper ≤ 2/255. The mask has no detail finer than 50 px. No detached colour patch smaller than 80×80 px outside the town. No house crossed by a paint edge (I check 2× crops of the left and top town edges) |
| 8 | No foam line | No white or paper band following the shore between sea colour and sand |
| 9 | Calm lower-left quarter | Lower-left 50 % × 50 %: ink pixels < 0.4 %; only paper, sea strokes and the breakwater line |
| 10 | No Gaku colours | Sea hue 195°…222° with S ≤ 0.55; no red outside the umbrellas; no green outside dome and sage |
| 11 | Not crumpled (owner) | No isotropic noise visible in any mask; every paint boundary is a building edge, a brush-stroke edge or the sheet margin |
| 12 | Final quality | 2560×1440, 128 samples, no dither grain in fills, no aliasing on the line, shadow edges clean |

Also report: render time per frame, body counts (§5), stroke counts per layer before and after thinning, seeds.

## 11. Optional (only after K1–K3 pass; each is risky or slow)

- GP brush strokes in space: tiles along the roof slope, majolica rows and yellow meridian bands on the dome,
  tree blobs, dry sea strokes, masonry rows (spec §6.6). Fills that overshoot the silhouette.
- Wires, cars, bougainvillea. Per-island umbrella colours if the saturation test on `albedo` proves unreliable
  (then colour all umbrella islands by seed and report it).
- Separate GP render pass (`view_layer.use_pass_grease_pencil` exists, not tested).
- Two paper-density variants (spec §9 step 5).
- Deep Paint add-on: do not install or buy.

## 12. If something does not work

Report the exact failure and the smallest change that would fix it. Do not swap the method silently (for example
a screen-space filter instead of 3D ink, or isotropic noise instead of strokes): those are the two things the
owner rejected.
