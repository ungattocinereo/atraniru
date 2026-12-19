# Live 3D hero: realism review 1 (Judge R)

19 Dec 2026. Page `http://localhost:4361/hero-gaku-live.html?always=1`, checkpoint 1 build (desktop set 424 000
triangles, phone set 230 000). Checked against `realism-sheet.md`, `judge-signoff.md`, the photos in `refs/` and
previews from the owner's library (`_CNR1032`, `_CNR1969`, `_CNR1820`, `_CNR3528`, `_CNR3557`, `_CNR1687`).

How it was checked: desktop 1440x900 at az 0, -8, +8, zoom 0.9 / 1 / 1.5; phone 390x844 at az 0, -5, +5, zoom 0.9 / 1 /
1.4 (the phone clamps zoom at 1.4); life frozen at t = 0, 3, 20, 45, 60, 75, 80, 120, 130 s. Close looks were made by
magnifying the canvas 2-3.5 times. Life paths (road centre lines, walker paths, shoreline, moorings) were projected
onto the picture as dots from the page's own data. Sizes are measured on screen at desktop zoom 1, where 1 m at the
beach is 4.27 px. Positions are given "on the picture" at az 0, zoom 1, 1440x900 unless said otherwise.

Not measured: motion itself (flap rhythm, smoothness) was judged from frozen frames and the code, not from video.

## Verdict table

| # | Item | Verdict | One line |
|---|---|---|---|
| 1a | Bell tower: 3 square + 2 octagonal, no clock | pass | Holds at az 0, ±8 and phone 0, ±5; belfry arch with bell, 8 arches, 8 oculi, flat cap, cross |
| 1b | One dome | pass | One yellow dome with green lattice at every angle; no second dome or tower appears |
| 1c | Arcades 5 / 8 + tunnel / 3 | pass | West 5 (first small), central 7 full + 1 narrow, tunnel arch, lower bridge 3; bastion as in the signed-off still (niche 2 clear, niche 1 behind the anchor rock, niche 3 round the corner at every allowed angle) |
| 1d | Anchor under the bastion | pass | Rust anchor on the rock between niche 1 and 2 at all angles, desktop and phone |
| 1e | San Salvatore with clock on the piazza | pass | White gable with clock ring seen at az 0 and -8; small, as in the still |
| 1f | Turning: holes, missing backs | fix (must) | az +8: a house on the west edge of town has a bite out of it (green hill shows through an arch-shaped gap) |
| 1g | Turning: smeared facades | fix | az +8: the west valley block is a blue blur without ink; az ±8: dark jagged shards on the west ridge, top-left |
| 1h | Turning: end of terrain or sea | pass | No edge of land or sea in frame at az ±8, zoom 0.9 |
| 2 | Phone framing | pass | Church and tower are the subject, fully in frame at az 0, ±5, zoom 0.9-1.4; title sits above the tower with a clear gap |
| 3a | Gulls | fix (must) | Right places, wrong size: wingspan reads 7-8 m, perched gulls 3 m; they look like huge birds standing on the beach |
| 3b | Cars | fix | On the road, right-hand lane, plausible speed and bus; but they vanish along the open west arcade deck and drive over grass past the church |
| 3c | Beach people | fix | Walkers are 3.3 m tall, 2.5 times the painted bathers beside them; two paths cross boulders, one runs under the bastion where nobody walks |
| 3d | Boats | pass | Moorings in open water, crossing boat 2.6 m/s with a 20 m wake; side-view sprites next to top-view painted boats (polish) |
| 3e | Foam line | fix | Uses a hand-made shoreline: 4-6 m off in the cove east of the stream, cut off at the groyne tips; hardly visible next to the painted foam |
| 3f | Cloud | fix | Second cloud sits on the roofs and reads as smoke; main cloud drops onto the upper town at zoom 0.9 and slides over it at az -8; no shadow |
| 4 | Scale | fix | Gulls 5 times too big, perched gulls and walkers 2.5-3 times; cars, bus, boats fine |
| 5 | Local eye | polish | Near-empty car park at the arcade foot, break in SS163 east of the church, box-shaped parked cars, people under the bastion |

## Evidence

### 1. Counts and turning

- Tower (magnified 3x at az 0, -8, +8; phone at 0, ±5, zoom 1.4): square shaft, square belfry with one arch and a bell,
  balustrade at the foot of the octagon, octagon with one arch per face, upper octagon with one oculus per face, flat
  cap, thin cross. No clock on any face. The lowest square tier is hidden by the church, as in life.
- Dome: one, at every angle. The thin white box behind the church with pinnacles stays small and does not read as a
  tower.
- West arcade: 5 dark openings, the first one small. Central arcade: 7 equal arches and a narrow eighth, then the dark
  tunnel arch on the curve. Lower road bridge: wide arch, small arch, medium arch.
- Bastion: same as the approved still (`renders/final/desktop.jpg`): niche 2 is a clear dark arch, niche 1 is half
  hidden by the anchor rock and its outline is weaker than in the still, niche 3 never comes into view inside ±8°.
- Hole (must fix): az +8, zoom 1, about (330-500, 180-400) on the 1440x900 picture, the pale house at the far west
  edge of the town, just right of the dark green slope. Its lower body is missing: the wall makes an arch over bare
  green hill. Also visible at az +8 zoom 0.9. Not visible at az 0.
- Smear: az +8, about (400-650, 150-330): ten or so houses of the west valley are blue-grey, blurred, with doubled
  window rows and almost no ink. At az 0 the same houses are sharp.
- Shards: az -8 about (0-300, 0-400) and az +8 about (130-300, 0-200): dark green and grey jagged strips on the west
  ridge, stretched paint on terrace steps.
- Phone, zoom 1.4, az ±5: the apse wall and the tower show a faint second contour (ink a few pixels off the paint).
- No floating roofs, windows or ledges found at any angle.

### 2. Phone

Church, dome and tower fill the middle of the frame at az 0, -5, +5 and at zoom 0.9, 1, 1.4. The tower top stays at
least 60 px below the title. The pale scrim behind the title covers only the hill. Anchor, tunnel arch and the last
three arcade arches stay in view on the left.

### 3. Life layers

Gulls
- Places are right. Photos: gulls fly low over the water just off the rock spit under the bastion and along the
  waterline (`_CNR1032`, about ten birds), and pass over the anchor platform (`_CNR1969`). The scene has them over the
  shoreline, the stream mouth, the spit, the east rocks, the water in front and the offshore breakwater.
- Size is wrong. A spread gull is 33 px wide = 7.7 m at the beach (life: 1.3-1.4 m). The umbrella next to it is 17 px.
  The walker is 14 px tall. Because the birds are only 20-70 m nearer the camera than the beach and cast no shadow,
  they read as giant birds standing on the sand (t = 0: on the green patch by the stream; t = 20: same; t = 80: among
  the umbrellas).
- Perched gulls on the offshore breakwater are 13 px = 3 m tall, as tall as the boulders they stand on.
- Over walls: t = 0, a gull sits in front of the bastion niche 2 and reads as painted on the wall (desktop and phone);
  t = 130, a gull with spread wings touches the foot of the arcade next to the white house. No gull goes behind or
  through a building (they are always nearer the camera).
- Number (7 flying + 2 perched desktop, 3 on phone) and speed (5-10 m/s on the loops) are plausible.

Cars
- Route is on the road surface over the central arcade, round the church and on the two west roads. Lane offset is to
  the right of travel (right for Italy). Speed 18-19 km/h on SS163, 13 km/h on the lower road: slow but believable in
  town. Bus 12.4 m long, blue, on SS163 only: plausible for SITA.
- Vanishing: the route is marked "covered" for about 110 m from the west fork to the white house. That stretch is the
  open deck on top of the west arcade, in plain view (about (300-560, 570-690) on the picture). Cars fade out at the
  fork and reappear at the white house.
- Off the road: past the church the last 40 m of the route, about (1220-1250, 460-500), runs over green slope to the
  right of the paved bend, then cars cross a 10 m green gap to reach the cliff deck further east.
- Meeting cars overlap: t = 130, two cars pass each other on the arcade deck and the sprites stack.
- No moving car on the beach or in the sea.
- Static cars of the bake are plain coloured boxes (teal, yellow, red) with no wheels or outline; moving cars are
  outlined side views with wheels. Side by side on the lower road they look like two different things.

Beach people
- Walkers: 14 px = 3.3 m tall (code: 1.5 x 3.3 m). Painted bathers next to them are about 5 px = 1.2-1.5 m. The child
  is 2.2 m.
- Paths: west beach, shoreline, umbrella rows, ramp: fine. The shoreline path east of the umbrellas and the next one
  run at sand level straight across the boulders of the spit (people stand on rock tops, about (900-960, 680)).
  The last path is at the foot of the bastion east of the sun platform, about (1090-1150, 670): in life that is
  rock and water under a wall.
- Two paths go straight through the umbrella rows; with 3.3 m figures they tower over the umbrellas.
- Swimmers: four heads with ripples, 3-8 m off the waterline. Fine. Nobody walks on water.

Boats
- Five moored sprites in open water 60-120 m off the beach, none on the swimming beach or on rocks. Painted boats of
  the bake: some lie 15 m off the beach. Acceptable.
- Crossing boat: 7.2 m, 2.6 m/s (5 knots), wake 20 m, passes south of the offshore breakwater. Plausible.
- Sprite boats are side views; painted boats are ovals seen from above.

Foam
- The live foam uses the hand-made fallback polyline (`data.js` `shore`); `life.json` has no `shoreline` key. The
  polyline was drawn onto the picture and compared with the painted waterline:
  - west beach, quay to the west groyne: within 2 m. Fine.
  - between the two groynes and at both groyne tips (stream mouth): the line cuts 5 m inland of the sand tongue, so
    the foam is hidden under the sand there.
  - cove from the east groyne to the rock spit: the line is 4-6 m out in the water; the foam breaks off the beach, not
    on it.
  - rock spit and platform: the line runs through the rock tops; foam shows only on the seaward side. Acceptable.
  - east of the platform to the frame edge: within 2 m. Fine.
  - no live foam on the quay, the lower bridge or the offshore breakwater (painted foam only). Fine.
- With the foam layer switched off the picture hardly changes: the live band is about one 16 px cell high and only
  between the stream mouth and the east rocks. The "breathing" is close to invisible.

Cloud
- Main cloud: about 155 m wide, 550 m in front of the town at roughly 320 m altitude. As a low scrap of fair-weather
  cloud it is possible. It shifts about 270 px between az 0 and az ±8, which is right for that distance.
- At zoom 1, az 0 it stays in the menu band. At zoom 0.9 (t = 120) it lies on the upper town, about (400-770, 80-260).
  At az -8 (t = 45) it lies over the upper town too. Houses show through it.
- Second cloud: lower (a quarter of the way down the frame) and paler. At t = 0 it lies over the west houses, at
  az -8 over the upper-left town. It reads as smoke or fog on the roofs.
- No cloud shadow. Not needed, but if added it must fall to the left and away from the viewer (the painted shadows of
  the town fall to the left).

### 4. Scale

Measured at the beach, desktop zoom 1 (4.27 px per metre). Known sizes in the model: central arcade bay 9 m centre to
centre (opening about 7 m), painted umbrella 4 m across, painted bather 1.2-1.5 m.

| Sprite | Reads as | Life | Verdict |
|---|---|---|---|
| Flying gull | 7.7 m wingspan (33 px) | 1.3-1.4 m | too big, 5.5 times |
| Perched gull | 3.0 m tall (13 px) | 0.6 m | too big, 5 times |
| Walker | 3.3 m tall (14 px) | 1.7 m | too big, 2 times; 2.5 times the painted bathers |
| Child | 2.2 m | 1.1 m | too big, 2 times |
| Swimmer head | about 0.7 m | 0.25 m | fine at this scale |
| Car | 5.1 m long, 2.4 m high | 4.2 x 1.5 m | fine (1.3 times) |
| Scooter | 3.1 x 2.7 m | 1.9 x 1.7 m with rider | a little big (1.6 times) |
| Bus | 12.4 x 4.1 m | 10.5-12 x 3.3 m | fine |
| Moored boat | 6.5 m | 5-7 m | fine |
| Crossing boat, wake | 7.2 m, 20 m | 6-8 m, 15-25 m | fine |
| Main cloud | 155 m wide | any | fine |

### 5. What a local would call wrong

- The car park at the foot of the west arcade and the white building is nearly empty (three or four boxes). In life it
  is full: about 15 cars in one photo (`_CNR3528`).
- SS163 breaks east of the church: about 10 m of green slope between the paved bend and the cliff deck.
- A pale sand strip and walkers under the east bastion wall; in life rock and water.
- Gulls the size of small planes.
- A cloud lying on the roofs.
- The beach is golden; in life it is dark grey volcanic sand. Palette approved by the owner, so only a note.

## Fix list, by importance

1. **Life agent, gulls: size (must).** Flying gull wingspan 3.5-4 m (now 12 m in the code, 7.7 m on screen): wing
   quad 2.0 x 0.8 m instead of 6.0 x 2.3, body 1.3 x 0.7 m instead of 3.8 x 2.1. That is 15-17 px on desktop, still
   readable. Perched gull 1.2 x 1.3 m instead of 3.0 x 3.3. If 15 px is too small for the owner, do not scale the
   sprite up: move three of the birds 250-400 m towards the camera (`d` 250-400, height raised so they still project
   over the shore and the water in front) so that they are large because they are near, and they slide against the
   town when it turns.
2. **Bake agent, hole at az +8 (must).** The house at the far west edge of the town (seen at az +8 about
   (330-500, 180-400)) has no lower body or is cut by a terrain triangle. Keep its body in the export, or lower the
   terrain there. Re-check at az +8, zoom 0.9 and 1.
3. **Life agent, walkers: size.** Walker 1.0 x 2.2 m (now 1.5 x 3.3), child 0.7 x 1.4 m (now 1.0 x 2.2). That is 9 px
   on desktop, 1.5 times the painted bathers, which is enough to read as the moving ones.
4. **Life agent, cars vanish on the west arcade.** In `data.js` `gap`, the first five points carry `covered = 1`.
   Only the part actually behind buildings should be covered. Set covered to 0 for the deck on top of the west arcade
   and keep at most the short piece behind the white house, or take the flags from `life.json` if the bake provides
   them.
5. **Bake agent, shoreline in `life.json`.** Export the real waterline (sea level z = 0 against the sand, quay, rocks
   and platform) as `shoreline`, west to east, a point every 2 m, with the two groynes and the rock spit followed
   round. The life agent's `adapt()` already reads this key.
6. **Life agent, foam.** Use the exported shoreline. Until then move the fallback points: stream-mouth points
   `[4,-64] [12,-70] [17,-68]` 5 m seaward, cove points `[21,-60] [28,-46] [38,-42]` 5 m landward. Raise the foam
   strength by about half so the breathing is visible against the painted foam; keep it white-turquoise.
7. **Life agent, cloud position.** Main cloud: keep its lower edge above the top row of houses at every zoom and
   angle (at zoom 0.9 it now drops 150 px into the town): tie its height to the frame, not to the world, or raise it
   to `ndcY` 0.85 and scale the drift band with zoom. Second cloud: raise from `ndcY` 0.52 to at least 0.8, or remove
   it; at its present height it is smoke on the roofs.
8. **Bake agent, smear at az +8.** West valley houses (az +8 about (400-650, 150-330)) and the west ridge shards
   (az ±8, top-left): the side frames do not cover these faces well. Add the two extra frames at ±4° foreseen in the
   plan, or render the left and right frames at the centre frame's resolution, and export the ink for the west valley
   from the right camera.
9. **Life agent with bake agent, SS163 east of the church.** Life: end the east route at the paved bend, about world
   (99, 32), and fade out there, or follow the pavement exactly; no driving over the green slope. Bake: close the 10 m
   gap between the bend and the cliff deck so the road reads as one.
10. **Life agent, walker paths.** Remove the path under the east bastion (`[88,-10] [96,-6] [102,-2]`). Move the two
    paths that cross the spit so they stop at its landward edge (end the shoreline path at x = 34; start the next one
    on the sun platform, x 68-83, y -26..-16, at platform height 2.7 m). Shift the two umbrella-row paths into the
    aisles between rows.
11. **Life agent, gulls over walls.** Keep every gull's screen position below the arcade deck and off the bastion
    face: move the "east rocks" loop 12 m seaward (`ty` -20 to -32) and the "left beach" loop 10 m seaward (`ty` -46
    to -56). Add two or three more low birds over the water just off the rock spit, where the photos show the flock.
12. **Life agent, meeting cars.** Offset the two lanes by 2.2 m instead of 1.75, or lift the far-lane sprite 1 px, so
    passing cars do not stack into one blob.
13. **Bake agent or life agent, parked cars.** Either draw the static cars with the same outlined side-view sprite as
    the moving ones (life agent, from `life.json` `cars`), or restyle them in the bake. Put 10-12 parked cars on the
    square at the foot of the west arcade and the white building.
14. **Viewer agent, double contour on the phone.** At zoom 1.4, az ±5 the ink on the apse and tower is a few pixels
    off the paint. Either lower the phone zoom limit to 1.3 or check the ink depth offset at high zoom.
15. **Life agent, boats (polish).** Draw the sprite boats as seen from above and behind, like the painted ones, or
    drop two of the five moored sprites nearest to painted boats.
16. **Bake agent, bastion niche 1 (polish).** Its arch outline is weaker in the live scene than in the still; make
    sure its ink stroke is in the exported set.

## To confirm after the fixes

- az +8 and az -8 at zoom 0.9 and 1, whole frame, for holes and smear.
- Gull and walker sizes next to an umbrella and an arcade bay.
- Cars on the west arcade deck at three different times.
- Foam against the waterline at t = 0 and t = 3 (half a cycle apart).
- Cloud at zoom 0.9, az -8, 0, +8.

---

# Second pass (Judge R, 19 Dec 2026)

Rebuilt page, hard reload. Desktop 1440x900 (427 698 triangles) at az -8, 0, +8, zoom 0.9 and 1; phone 390x844
(230 043 triangles) at az 0, ±5, zoom 0.9, 1 and 1.3 (the new limit); life frozen at t = 0, 3, 20, 45, 80, 130 s.
Close looks by magnifying the canvas 1.7-3.2 times.

Not checked in this pass: desktop zoom 1.5; motion from video; the crossing boat and the cloud shadow were not caught
in the sampled frames, and no car was on the east bend in them, so "east route ends at the paved bend" is taken from
the change list, not seen.

## Verdict table, second pass

| # | Item | First pass | Now | One line |
|---|---|---|---|---|
| 1a | Bell tower 3 + 2, no clock | pass | pass | Unchanged at all angles, desktop and phone |
| 1b | One dome | pass | pass | |
| 1c | Arcades 5 / 8 + tunnel / 3 | pass | pass | Counts unchanged after the rebake |
| 1d | Anchor | pass | pass | |
| 1e | San Salvatore clock gable | pass | pass | |
| 1f | Hole in the west house at az +8 | fix (must) | polish | The green gap under the house is closed; the house now stands on a slanted base, with a small notch left at its foot. Not noticeable at normal size |
| 1g | Smear at az ±8 | fix | polish | West valley at az +8 now has ink and readable houses, still blue because it is in shadow. Jagged dark strips on the west ridge, top-left, are still there at az -8 and +8 (hill only, not town) |
| 1h | End of terrain or sea | pass | pass | Nothing at az ±8, zoom 0.9 |
| 2 | Phone framing | pass | pass | Church and tower are the subject at az 0, ±5, zoom 0.9-1.3; title clear of the tower |
| 3a | Gulls | fix (must) | pass | Now V-shaped flying marks with no standing body. Large ones read about 3.5-5.5 m, small ones about 3 m; they read as gulls in the air in front of the shore, not birds on the sand. Flock sits off the rock spit and the east rocks, where the photos show it |
| 3b | Cars | fix | pass | Bus seen on the west arcade deck at t = 45 (no longer vanishing); cars on the central deck and the church bend. Soft blue blocks: light, but a little hard to read as cars (polish, style judge) |
| 3c | Beach people | fix | pass | Two-dab figures about 2 m, in scale with the painted bathers; seen on the sand, at the umbrella edge and on the sun platform; none on boulders or under the bastion |
| 3d | Boats | pass | pass | Seen from above like the painted ones |
| 3e | Foam | fix | pass | Follows the waterline in the cove, round the groynes and along the east rocks; the change between t = 0 and t = 3 is visible |
| 3f | Cloud | fix | pass | Stays in the top band at zoom 0.9 and 1, az -8, 0, +8; no second cloud on the roofs. At zoom 0.9, t = 130 it brushes the topmost houses (polish) |
| 4 | Scale | fix | pass | Gulls are larger than life by choice and read as near birds; everything else in scale |
| 5 | Local eye | polish | polish | Car park at the foot of the west arcade is now empty (painted cars removed); the 10 m break in SS163 east of the church remains |

"To confirm" list from the first pass: az ±8 whole frame: done, no holes; gull and walker sizes: done; cars on the
west arcade deck: seen at one time (t = 45), not three; foam at t = 0 and 3: done; cloud at zoom 0.9, three angles:
done.

## Must-fixes

None.

## Polish, in order

1. Bake agent: 8-10 parked cars on the square at the foot of the west arcade and the white building (it is full in
   life, `_CNR3528`), in the same wash-block style as the moving cars.
2. Bake agent: close the 10 m gap in SS163 between the church bend and the cliff deck.
3. Bake agent: jagged dark strips on the west ridge, top-left, at az ±8.
4. Bake agent: small notch at the foot of the far-west house at az +8.
5. Life agent: cloud 20-30 px higher at zoom 0.9 so it never touches the topmost houses.
6. Life agent with the style judge: give the car blocks a hint of a window or two wheels so they read as cars at
   zoom 1.3-1.5.
7. Viewer agent: faint second contour on the church at phone zoom 1.3, az ±5 (weaker than at 1.4).

## Fit to show

Yes: the day version is fit to show the owner on desktop and phone; what is left is polish.

# Third pass (Judge R, 19 Dec 2026): r6 geometry, "Italian look"

Build: state f80d847, desktop set 466 308 triangles. Looked at: desktop 1440x900 at az 0 (zoom 1), az −8 and +8 (zoom 0.9 and 1), time 20 s, with magnified views of the tower, the dome, the central town, the west quarter and the arcade; phone 390x844 at az 0, zoom 1.3; `before-desktop-1440x900.png` against the live page. Light and shadow direction were not judged (owner's decision). Not checked this round: phone az ±5, life layers at other times, desktop zoom 1.5, the `live_shot.mjs` script.

## Verdict

Fit to show the owner: **yes, with one open question for the owner (facade colour share) and one small must-fix (tower top).** The church, the tower, the arcade, the anchor and the beach are intact and the town is still Atrani from the waterline up to the piazza. Above the piazza the houses now read more like a generic colourful Italian town than like Atrani.

| Item | Verdict | One line |
|---|---|---|
| Tower: 3 square + 2 octagonal tiers | pass | Holds at az −8, 0, +8 and on the phone. |
| Tower: no clock | fix (must, small) | Top octagon: a pale disc with an ink ring and dark marks inside. On the phone it reads as an opening. On desktop, magnified, it reads as a clock face with hands. |
| One church dome | pass | Yellow dome with green lattice, alone. House domes are small, white and low; none reads as a second church dome at any angle. |
| Arcade, tunnel, anchor, clock gable | pass | Central arcade 7 full + narrow + tunnel arch; anchor on its rock; San Salvatore gable with the clock on the piazza. West arcade and bridge unchanged from the second pass (not recounted arch by arch; a white house still stands in front of the west arcade). |
| Turning ±8 | pass | No holes, floating parts or new towers. New roof parts have backs. |
| Vault roofs, house domes, terraces | pass, with polish | The form is right for Atrani and the share is believable. Colour is warm sand, not white; two vaults are far too large. |
| Facade colours | fix (owner to decide) | Too much salmon, rose and coral, in big blocks. Real Atrani is about 80 % white and cream (realism sheet). Here the upper and west quarters are mostly pink. |
| Slopes | pass | Olive-yellow terraces read better than the former green. |
| Phone framing | pass | Church and tower are the subject, title above them, nothing covered. |
| Cloud | polish (as before) | At az 0 zoom 1 and az −8 zoom 0.9 the cloud lies on the top row of houses. |

## Must-fixes

1. **Tower top storey, the round mark (bake agent).** Paint each oculus as a plain dark round opening about 1 m across, with no ring and no marks inside, the same way as the arched openings below. Now: pale disc, ink ring, 3-4 dark flecks inside, on the faces seen at az −8, 0 and +8.
2. **Facade colour share (bake agent; owner's call).** Bring white and cream to about 60 % of the facade area (now stated as about 38 %) and keep the colours as accents. Concretely: repaint to white or cream the four or five large salmon blocks at the top of the town (picture at az 0, zoom 1, 1280-wide screenshot: x 330-720, y 100-250) and the salmon and rose group on the west edge (x 170-330, y 240-330), leaving one pink house in each group. Keep ochre, lemon and the one mint house as they are. If the owner prefers the present colour, this item is closed; it is a likeness cost, not an error.

## Nice-to-haves

1. Vault roofs and flat roofs: lighten towards white-grey (lime plaster). Now they share the sand tone of the beach and the cream facades, so the roofscape merges into one warm mass; in photos the white roofs are the lightest thing in the town.
2. Two oversized barrel vaults: the one in the centre of the upper town (az 0, about x 590-680, y 180-250) spans about 25 m, and the long one in the west part (about x 330-400, y 330-390) about 15 m. A house vault in Atrani spans 4-6 m. Split each into 3-4 parallel vaults or lower them.
3. Cloud: 20-30 px higher at zoom 0.9-1 so it does not lie on the top houses.
4. Earlier polish items still open: parked cars on the square at the arcade foot, ridge strips on the west slope.
