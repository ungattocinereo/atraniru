# Live 3D hero: Gaku style review 1 (19 Dec 2026)

Judge: Gaku style judge. Page: `http://localhost:4361/hero-gaku-live.html?always=1`, desktop 1440×900 and phone
390×844 (pixel ratio 2), driven through `window.__atraniLive`. Compared with `renders/final/desktop.jpg`,
`phone.jpg` and `gaku-refs/`. Evidence was taken as 1:1 device-pixel crops of the WebGL canvas (no page overlays),
plus whole-page screenshots. Positions below are CSS pixels of the 1440×900 view unless "phone" is written.

## 1. Verdicts

| # | Item | Verdict | One line |
|---|---|---|---|
| 1a | Centre view, desktop | pass, with polish | Palette, cobalt shadows, broken colour and the navy line all hold. Paint is softer than the still and the line is about a quarter lighter. |
| 1b | Centre view, phone | pass (canvas) | The canvas matches `preview-phone.jpg` well. The page lays a white haze over it: see 6b. |
| 2a | Turning ±8° / ±5° | fix (must) | Saw-tooth seams along silhouettes, a smear and a dark patch at the church at −8°, boat outlines that split from the boats. |
| 2b | Zoom 0.9 and 1.5 | pass | No model edge at 0.9. At 1.5 the paint is soft but still reads as watercolour; ink scales correctly. |
| 3 | Contrast | decision below | `GK_SHADOW=1.45`, `GK_CONTRAST=1.20`. |
| 4a | Cloud | fix (must) | Rings are real, it hangs in front of the town like fog, and it swings across 40% of the screen when the town turns. |
| 4b | Cars | fix (must) | Side-view clip-art with wheels and a uniform outline on a scene seen from above. Wrong drawing, wrong view. |
| 4c | Beach people | fix (must) | "Pawn" figures with a ring head and full outline, about 20% too tall. The baked people next to them are plain dabs. |
| 4d | Gulls | polish | Good shape and placement. Too big near the umbrellas, outline too dark and too even. |
| 4e | Boats | polish | Baked boats are fine. The two live boats are drawn in another manner (one is a flat side view). |
| 4f | Foam and sea bands | pass | Belongs to the painting. Movement is very quiet: two frames 2 s apart look the same. |
| 5 | Intro | fix (must) | Reads as fog clearing, then a finished picture. The lines drawing themselves are hardly seen; part of the frame flashes to white first. |
| 6a | Title, desktop | pass, with polish | Size, place and weight are right. Colour is near-black, the scrim behind it is too heavy. |
| 6b | Title, phone | fix (must) | The white scrim covers the top 40% of the picture and bleaches the hill and the bell tower top. |

## 2. Contrast decision

**Bake with `GK_SHADOW=1.45` and `GK_CONTRAST=1.20`** (shadow between medium and strong, curve of medium).

Why:
- Base (1.0 / 1.13, what the live page shows now): sunlit blocks merge, the owner's complaint stands.
- Medium (1.3 / 1.20): the gorge and the cast shadows deepen and stay cobalt (cast shadow on the gorge buildings goes
  from `#7A8FAF` to `#5E81B1`: bluer and more saturated, not greyer). Sunlit town changes too little.
- Strong (1.6 / 1.28): separation in the sunlit town is right, shadows stay cobalt (`#597EB2`), but the curve bleaches
  the lights. Near-white area doubles (2.4% of the frame in base, 5.0% in strong), the church wall goes from warm
  `#F5E5C0` towards paler `#F7F0C6`, and the church's cast shadow on the east slope becomes a large flat blue patch.
- So: take the shadow strength almost from strong, keep the curve of medium. Lights stay warm, no clipping.

Checks the bake agent must run on the result before shipping it (centre frame):
- no pixel darker than `#14203A` in the paint (ink is separate); darkest shadows stay in the hue range 210–230°;
- near-white share (grey level above 94%) stays under 4% of the frame;
- the sunlit church wall stays warm: around `#F5E6C0`, blue channel at least 45 below red.
If the near-white share is above 4%, lower `GK_CONTRAST` to 1.18 and keep the shadow value.
The live contrast uniform (`setContrast`) stays at neutral; do not use it to add contrast on top.

## 3. Fix list, by importance

### Must

1. **Life agent: cloud.** Seen: at centre the cloud covers the upper town (x 420–1100, y 80–390), the houses show
   through it, each lobe has a visible darker ring; at −8° it is at x 850–1270, at +8° at x 0–420, so it crosses 40%
   of the screen when the town turns. The second cloud sits on the gorge houses (−8°, x 80–300, y 220–290) and on the
   east terraces (time 47, x 1030–1250, y 170–250).
   - Rings: they come from the colour stops at 0.8 and 0.93 of each lobe's radial gradient
     (`rgba(218,224,246,.68)`, `rgba(188,200,236,.4)`). Give each lobe one colour and a monotonic alpha falloff only
     (0.9 at the centre, smooth to 0 at the edge, no intermediate colour stop). Use 14–18 lobes of mixed radius
     instead of a row of equal circles.
   - Colour by height over the whole cloud, not per lobe: top `#FFFDF6`, middle `#F6EFE6`, a peach touch `#FFE2C4`
     at 35% on the sunny left third, underside `#B9C6EC` (cobalt-lilac) on the lowest quarter only.
   - Softness: blur the finished texture by 12–14 px at 1024 px width. Keep one or two harder wet edges on the upper
     left lobes (a rim 6–8% darker, 2–3 px), so it reads as a watercolour bloom and not as an airbrush.
   - Opacity of the core 0.92. It must not look like fog over houses.
   - Position, desktop: the cloud's lower edge never below 16% of the hero height; its centre in the menu band (now
     `ndcY 0.74`, use about 0.88). Width 0.46 of the frame, flatter: about 3.2 : 1.
   - Parallax: move it back from 1050 m to about 1480 m from the eye (the town pivot is at 1650 m). Target: the cloud
     shifts no more than 8% of the frame width between −8° and +8°.
   - Second cloud: same height band (`ndcY` about 0.9), 55% of the size, opacity 0.5, farther (about 1560 m). If it
     cannot stay clear of the houses, remove it.
   - Phone: one cloud only, behind the menu pills (top 0–9% of the height), width 0.7 of the frame, never over the
     title or the bell tower.

2. **Viewer agent: saw-tooth seams between projector frames.** Seen at +8°: stepped edges on the gorge houses
   (x 180–420, y 150–400), on the dark arches of the left viaduct (x 380–520, y 580–620), down the right edge of the
   church (x 1090, y 540–570). At −8°: gorge houses (x 180–210, y 320–410), left of the dome. Steps are 4–8 device
   pixels. Cause: the visibility test uses a 2048 px depth map with nearest filtering and a hard switch. Fix: depth
   map at 4096 px on desktop (2048 on phone is enough), and blend between frames over 2–3 depth texels (bilinear
   weights of 4 taps, or a smooth step on the depth difference) so the border is a soft wet edge. The ink line
   should cover the border where one exists.

3. **Viewer agent + bake agent: church at −8°.** Seen in a crop at x 850–1330, y 290–590: (a) a dark navy patch with
   yellow dotted steps left of the dome (x 975–1010, y 415–440); (b) the house right of the bell tower is squeezed
   into a vertical white-blue streak with stretched windows (x 1125–1150, y 400–480); (c) vertical stripes of
   stretched paint on the newly seen left wall of the church block (x 1050–1075, y 460–540). The church is the focus
   of the hero, so this must be clean. Fix order: prefer the side frame wherever the surface faces it better than
   the centre frame (not only where the centre frame is blind); if streaks remain, bake two more frames at ±4° as the
   plan allows. The dark patch is a hole fill picking the wrong surface: check the mask there.

4. **Life agent: cars.** Seen at x 40–360, y 620–820 (time 10) and x 40–440, y 560–810 (time 47): a pink saloon, a
   yellow car and a white outline-only car in pure side view with two round wheels, a blue bus with a row of round
   windows, a scooter with a rider; all with an even 1.5 px outline. The camera looks down at about 20°, and the
   baked parked cars beside them are plain colour blocks (`teal`, `red`, `yellow`) with no outline. Redraw:
   - view: three-quarter from above (roof plus one side), no wheels as circles, no window row;
   - body: one soft-edged wash block with a lighter roof dab and a cobalt shadow dab under it
     (`#5E81B1` at 45%), no full outline; at most one broken navy `#14203A` stroke on the shadow side, 0.6–1.2 px,
     tapered;
   - colours from the picture: cream `#F3E7C8`, rose `#E7A8A0`, lemon `#F2D66B`, mint `#8FCFB8`, cobalt `#5B86C8`,
     bus cobalt `#4F7FC2` with a paper-white roof stripe;
   - size: car 4.4 × 2.0 m (now 5.5 × 2.45), bus 11 × 3.4 m (now 13 × 4.1), scooter 2.0 × 1.4 m;
   - live cars must not pass through the baked parked cars on the SS163 bend (red and teal blocks at
     x 250–330, y 720–740 at centre): keep the lane clear of them or take those blocks out of the bake.

5. **Viewer agent: intro.** Seen: `intro(0)` is a blurred pale copy of the picture (fine). At 0.12–0.15 colour is
   sharp at the church while the left half of the frame is whiter than at 0: the placeholder fades (0.1–0.8 s) before
   the colour arrives, so there is a flash towards white. The bloom edge is a wide smooth gradient: fog, not wet
   paint. At 0.3 the paint is complete and sharp; from 0.3 to 0.8 the only change is ink that the eye does not
   notice, because the finished paint already carries every shape. A real `replay()` at 1.0 s already looks final.
   It runs smoothly (352 frames in 3.2 s, one 42 ms hitch). Change the order so the line is the event:
   - 0–0.6 s: pale wash only. Paint at about 55% strength and soft (sample a low mip or blur about 6 px), spreading
     from the church with a wet edge: a narrow band (30–50 px) with a slightly darker pigment rim and a noisy,
     fingered front fixed to the picture. Never whiter than the placeholder: keep the placeholder until the wash
     has covered that spot.
   - 0.4–1.4 s: the navy contours draw themselves fast over the pale wash, church and tower first (done by 0.8 s),
     then town, beach, hills. During this phase draw the ink 1.3× wider and at full `#14203A`, so it is clearly the
     thing that moves.
   - 1.2–2.0 s: colour deepens to full strength and sharpens, ink settles to normal width.
   - 1.8–2.4 s: title, cloud, gulls, as now.
   Total stays about 2.4 s.

6. **Viewer agent: phone scrim.** Seen on phone at centre and ±5°: a white haze from y 75 to y 340 (of 844) over the
   hill; the upper two tiers of the bell tower lose contrast, the terraces vanish. The canvas under it is clean
   (checked without the page overlay). The scrim is `.hero-scrim`, 150vw wide and 50vh high at 62–86% paper. On
   phone: height no more than 150 px, ending above y 230; strength 55% at the centre falling to 0; it must not touch
   the bell tower (tower top is at about y 275). Better: drop the scrim and give the title a soft paper glow
   (`text-shadow` 0 0 18 px paper at 70%, twice).

7. **Life agent: beach people.** Seen at x 600–920, y 600–800: figures are a ring head with a dark outline on a
   rounded outlined body, like game pawns; a walker is about 11 px tall next to umbrellas 15 px wide. The baked
   sunbathers around them are small capsules of pure colour without outline. Redraw as two dabs: a skin dot
   (`#E9B79A`) and a body dab in a picture colour (teal `#3FB5A8`, coral `#E8674F`, lemon `#F2D66B`, cobalt
   `#4F7FC2`), no outline, a 40% cobalt shadow dab at the feet pointing the same way as the umbrella shadows.
   Height 1.9 m (now about 2.4 m). Swimmers (head dot with a pale ring) are fine as they are.

### Polish

8. **Bake agent: paint sharpness on desktop.** The 4096 px centre frame is softer than the 6400 px still: window
   dabs and tile strokes lose their chisel edges (church crop x 800–1280, y 250–550 against the same crop of
   `desktop.jpg`). Either render the centre frame so the 2D dab pass runs at the size of the still and is then
   scaled down, or add a light unsharp step (radius 1 px, 35%) after the dab pass. Do not sharpen in the shader.

9. **Viewer agent: ink weight on desktop.** The line has the right character: navy, tapered, uneven, not too crisp.
   It is lighter than in the still: main outlines are about 2% of the tower width against 2.7% in the still, and
   the thinnest strokes at 1 px nearly disappear on light walls. Scale ink width by 1.25 on desktop and raise the
   minimum from 1.0 to 1.4 px. Phone ink is right; leave it.

10. **Viewer agent + bake agent: boat outlines when turned.** At +8° (x 380–860, y 700–790) the ink ellipses of the
    moored boats sit beside the painted boats, shifted by a third of a boat. At centre they fit. Either put the
    boats' paint on their own geometry at the water level so paint and ink turn together, or leave the boats' ink
    out of the 3D ink and keep it in the paint.

11. **Life agent: gulls.** Good drawing. Wing sprite is 6.0 m, so a gull spans about 12 m: next to the umbrellas
    (x 720–760, y 610–640 at time 10; over the sand at time 49) one gull is as big as two umbrellas. Wing quad
    3.4 m for flying gulls, perched or low gulls over the sand 2.4 m. Outline: `#14203A`, not black, 0.6–1.2 px with
    a taper, broken on the sunny side; wing tips `#2B3A63` instead of black; body shadow side `#C9D3EE`.

12. **Life agent: live boats.** At time 47, x 610–650, y 850–880: a brown-and-white boat in flat side view and a teal
    boat in three-quarter view. The baked boats are white ovals with a colour stripe seen from above. Draw the live
    ones the same way (white oval, one colour stripe, a loose navy ellipse 0.8 px), 5–6 m long.

13. **Viewer agent: desktop title.** Good: Noto Serif Display 400, 151 px at 1440, bottom-left; «добро пожаловать
    в» at 22 px starts at «т» and ends over «н», readable. Changes: colour from `#12161D` (reads black beside the
    navy line) to `#14203A` for both lines; the bottom-left scrim is too heavy, it whitens the cliff and road from
    x 0–620, y 620–900: cut its strength from 90/66% to 60/35% and its height to 36vh. Phone: 64 px title and 15 px
    small line are fine; keep the small line at least 15 px.

14. **Viewer agent: dome contour at the orbit ends.** At −8° and zoom 1.5 a yellow strip of dome paint shows left of
    the inked dome contour (about 6 px). Known risk in the plan; acceptable now, fix with the left/right contour
    export if time allows.

15. **Life agent: water.** Foam and bands are in the palette. Check by eye that the foam line visibly breathes
    (about 0.5 m in and out over 4–5 s); in stills 2 s apart no change could be seen.

## 4. What is already right (do not change)

- Palette at centre: Amalfi lights, cobalt and lilac shadows, orange roof, lemon dome; no black and no brown in the
  paint.
- The ink as 3D ribbons: it stays attached to walls at every angle tested, no floating or doubling on buildings.
- Paint is fixed to the world: nothing swims between −8° and +8°.
- Zoom range 0.9–1.5 and the framing on both screens.
- Phone canvas: closest to the approved still of all views.

---

# Second pass (19 Dec 2026, after the fixes)

Same method: 1440×900 and 390×844, pixel ratio 2, hard reload, canvas crops at device pixels plus whole-page
screenshots. Checked az −8, −4, 0, +4, +8 (phone −5, 0, +5), zoom 0.9 and 1.5, times 0, 20, 45, 63, 80,
`intro(0, .15, .3, .45, .6, .8, 1)` and one `replay()` on desktop, `intro(.4)` on phone.
"Must" here means: the owner would see it as wrong at normal use.

## 1. Verdicts

| # | Item | First pass | Now | One line |
|---|---|---|---|---|
| 1a | Centre view, desktop | pass, polish | **pass** | Ink weight now matches the still. Contrast separates the blocks, shadows cobalt, lights warm. |
| 1b | Centre view, phone | pass (canvas) | **pass** | Clean, no haze; closest view to the approved still. |
| 2a | Turning ±8° / ±5° | fix (must) | **pass, with polish** | Saw-tooth seams gone, church clean at −8° and +8°, boat outlines stay on the boats. A few stray ink ticks float on the slope by the tower. |
| 2b | Zoom 0.9 / 1.5 | pass | **pass** | No model edge; at 1.5 soft but painterly. |
| 3 | Contrast | decision | **pass** | 1.45 / 1.18 accepted (1.18 was my stated fallback). No grey, black or brown seen. |
| 4a | Cloud | fix (must) | **pass, with polish** | Soft, fluffy, flat cobalt base, sits in the menu band, moves little when turning. Still see-through over the top houses. |
| 4b | Cars | fix (must) | **fix (must), small** | Right drawing now (wash blocks from above), but too small and pale: at each time sampled only one or two faint dabs were on the visible road. |
| 4c | Beach people | fix (must) | **pass** | Two-dab figures, same hand as the baked sunbathers, right scale. |
| 4d | Gulls | polish | **pass, with polish** | Navy line, good shapes, clearly the foreground. The largest are 2.7 umbrellas wide. |
| 4e | Boats | polish | **pass** | Live boats now top-view ovals like the baked ones. |
| 4f | Foam, sea bands | pass | **pass** | Unchanged in look. Movement not judged from stills. |
| 5 | Intro | fix (must) | **pass** | Pale soft wash, then navy contours draw from the church outwards, then colour deepens, then the title. No white flash. 382 frames in 3.2 s, one 42 ms hitch. |
| 6a | Title, desktop | pass, polish | **pass** | Navy, lighter scrim, cliff and road visible behind it. |
| 6b | Title, phone | fix (must) | **pass, with polish** | Scrim gone, tower and terraces clear. The small line is thin over the striped terraces. |

## 2. Remaining must-fix (one)

1. **Life agent: cars must be seen.** Evidence, desktop az 0, crop x 0–720, y 520–970: at time 0 one scooter
   (x 85, y 730) and one lemon car (x 150, y 735); at time 80 one cobalt car (x 75, y 705) and one lemon car
   (x 325, y 715); at time 45 one pale car and one scooter; at time 20 only the bus. Each car is about 15 px long
   and cream, lemon or pale blue on a cream road, so it disappears. The owner asked for cars driving along the road
   and will look for them.
   - Size: draw them larger than life, as was done for the gulls: car 6.0 × 2.7 m, scooter 2.6 × 1.6 m, bus
     12.5 × 3.6 m.
   - Colour: full-strength bodies only. Use rose `#E7A8A0` → `#E27F78`, mint `#5FC2A6`, cobalt `#4F7FC2`,
     coral `#E8674F`, lemon `#F0C93C`. Drop the cream car. Keep the paper-white roof dab.
   - Shadow: cobalt dab `#5E81B1` at 55% under and to the side of each vehicle (same direction as the building
     shadows), so the car lifts off the road.
   - Count: at every moment at least three vehicles on the visible stretches (SS163 west bend x 0–560, y 690–760,
     and the arcade road x 560–1010, y 560–580). Add vehicles or re-phase them; 12 in the fleet on desktop,
     4 on phone.
   - Bus: now a rounded blue lozenge with a white top, which reads as a tub. Make it a rectangle with slightly
     rounded corners, white roof stripe along its length, one dark-cobalt windscreen dab at the front.

## 3. Polish (not blocking)

2. **Life agent: cloud opacity.** At az 0, time 20 (crop x 240–960, y 0–450) the upper houses show through the
   cloud body at about 40%. Raise the core opacity to 0.9; keep the soft edge.
3. **Viewer agent: stray ink by the tower.** Five to six short ticks and one diagonal stroke float on the green
   slope left of the tower (az 0: about x 970–1090, y 300–370; similar at ±8°). They come from the extra
   side-camera ink. Drop strokes shorter than about 3 m that have no building surface within 1 m, or limit the
   side-camera ink to building objects.
4. **Viewer agent: double contour on the bell tower at −8°.** Centre and side strokes both show on the lantern and
   the shaft edges. It reads as a sketchy line and is acceptable; if cleaned, fade the centre-camera silhouette
   strokes of the tower beyond ±5°.
5. **Life agent: gull size.** Largest gulls are about 40 px wide beside 15 px umbrellas (time 63, x 555–600,
   y 660–690). Cap the foreground group at about 30 px at zoom 1 (25% smaller); keep the count.
6. **Viewer agent: phone small title line.** «добро пожаловать в» (15 px) crosses pale terrace stripes at az −5°.
   Add a soft paper glow: `text-shadow: 0 0 10px` paper at 80%, twice. No scrim.
7. **Bake agent: desktop paint sharpness** (first-pass item 8) is unchanged; still only polish.

## 4. Fit to show

Yes: the day version is fit to show the owner now. The one must-fix (cars too small and pale) takes a short
life-layer change and is better done before the showing, because cars are a thing the owner asked for by name.
Not judged: smoothness of motion by eye for gulls, walkers, foam and umbrella sway (only frozen frames and the
timed intro replay were checked).

---

# Third pass: "Italian look" on r6 geometry (state f80d847)

Checked: `live3d-shots/before-*.png` against `after-*.png` (desktop 1440×900, phone 390×844), the live page at
az −8, 0, +8 and zoom 1.5 on desktop. Phone was judged from the shot only. Positions are CSS px of the 1440×900
view at az 0.

## Verdict

**Fit to show the owner as a direction; two things should be fixed first (items 1 and 2), because he will see
them at once.** It is still the Gaku look: broken colour, lilac-cobalt short shadows, navy `#14203A` hand line,
no black, no brown in the town. The town no longer sinks into shadow; houses separate by facade colour (coral,
rose, lemon, mint, white) and it reads as an Italian coast town. Green is clearly reduced. Turning ±8° holds:
no seams, no smears, ink stays on the walls.

Measured, before → after: east slope `#C4C57F` → `#CCC489`, west slope `#ABBB67` → `#C7BB6B`, mid slope
`#ABAE5E` → `#D3C184`; sea `#457AB8` → `#527DA2`; church wall `#DDD5BD` → `#C2C6BA`. Dark share (below 25%
grey) unchanged at 0.4%.

## Must-fix (bake agent unless noted)

1. **Beach arcade arches are lime green inside.** Five of the eight arches (x 500–760, y 495–520) are filled
   yellow-green with window dabs of the houses behind showing in them. Before they were peach walls in lilac
   shade. Make the arch interiors a shaded recess again: back wall peach `#E9C9A8` under a lilac-cobalt glaze
   `#8FA0D6` at about 50%, no window pattern, no green. This is the most recognisable piece of Atrani in the
   frame.

2. **The piazza quarter merges into one yellow mass.** At x 430–760, y 400–500 the lemon building, the flat and
   vault roofs, the ground and the sand are all the same ochre-yellow (about `#F2D79A`). Roofs carry the houses'
   separation now that shadows are short, so they must differ from walls:
   - vault, dome and terrace roofs: whitewash, near paper `#FBF4E4` with a pale lilac `#C9CDEB` shade side
     (this is also the true Atrani roof);
   - keep facades coloured; move the large piazza building from lemon to a paler cream or to rose so two lemon
     blocks do not touch;
   - piazza ground a shade cooler and paler than the sand (`#F3E6CC`).

3. **Sea has gone grey.** `#457AB8` → `#527DA2`: less saturated and greener; at ±8° the lower sea reads
   grey-teal. With a brighter town the sea must stay the strongest cool colour. Bring the deep water back to
   about `#3F78C0` and the shallows to `#35C2C6`; keep the foam.

4. **Slopes drift from green to khaki.** Less green is right, but the mid slope is now `#D3C184` (ochre) and on
   the phone shot there is an orange-brown blotch on the hill above the church (phone x 280–320, y 400–440).
   That is the edge of the "no brown" rule. Keep the slopes pale but on the green side of yellow: base about
   `#C9CC86`, terrace walls pale lilac-grey, no ochre patches. Also remove the smeared band along the west gorge
   edge (x 150–230, y 230–380), where the terraces dissolve into blurred streaks, and the acid-lime bar at the
   left frame edge (x 0–35, y 295).

5. **Church has turned cool grey** (`#DDD5BD` → `#C2C6BA`). It is the focus and is now the dullest object in a
   coloured town. Return it to warm paper, about `#F6EBCF`, with the lilac shade side; roof and dome are fine.

## Nice-to-have

- Bougainvillea is violet (about `#8F55D0`) and reads as grapes. Use magenta `#D6338A` with a few `#F06AA8`
  dabs; two or three larger masses on walls, fewer single blobs.
- Pergola and awning discs on roofs are acid lime; tone to leaf green `#8FBF5A`.
- Eaves in the centre carry two or three parallel ink lines each; at zoom 1 the piazza quarter gets dense.
  Thin the roof-edge strokes there by about a third (drop the innermost line).
- West terrace houses (x 30–230, y 470–590): now rose and white, good; give two of them green shutters or a
  laundry line so they belong to the same town.
- Shutters, laundry, striped umbrellas and bright boats read well; no change.
