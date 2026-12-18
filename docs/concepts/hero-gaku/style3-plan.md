# Style 3: realism + painterly finish (plan for the 18 Dec afternoon window)

Owner's brief (Greg, 18 Dec 15:08 local, Italy time), in short:

1. **The bell tower became unreal.** Everything must match the photos: exact number of windows, storeys, arches,
   openings. Where there is a piazza there must be a piazza. Arches counted correctly.
2. **Foreground right, under the arch: rocks and an anchor.** Must be shown (find it in photos).
3. **Colour palette is already very good.** Keep it. Colours unobtrusive but a bit brighter, a pleasant Italian,
   Amalfi combination.
4. **Make it breathe like a real painting:** more multicoloured strokes, semi-transparent strokes, layered glazes,
   visible brush direction, small colour shifts inside one wall, so it reads as a painting, not a CG render.
5. **Line: hand-drawn but firm and confident ("крепко сбитая"),** not smeared, so the outlines of every house read
   clearly. No strong black contours anywhere (ink stays dark navy, thin, varied).
6. **Houses stay the same houses** as modelled: same storeys, windows, colours in every frame (anchored to the
   geometry, not re-randomised per camera).
7. Two judge agents with authority to make fixes:
   - **Judge R (realism):** at least 80% likeness to the photos overall, and EXACT counts: windows, storeys,
     arches, tower storeys and openings, church facade, piazza, rocks + anchor.
   - **Judge G (Gaku Tada style):** trained on the artist's work (docs/concepts/hero-gaku/gaku-refs/: 16 stills of
     the two reels the owner sent + contact sheets), looks at the frames and corrects small details: stroke
     quality, transparency, colour breathing, line weight, edges, focus and falloff.

## Roles

- **Builder** (main Mac session): owns scripts/atrani-gaku/*, renders, commits.
- **Judge R** (Fable): first writes `realism-sheet.md`: a counted inventory from the photos
  (docs/concepts/hero-gaku/refs/ plus any more it finds on the web): bell tower storeys / openings per storey /
  balcony / lantern; church facade, apse windows, dome drum windows; arcade arches west / central / bastion;
  Piazza Umberto I and the arch into it; rocks and anchor under the arch on the right; the 15-20 most visible houses
  in K1 with storeys and window columns. Then compares each render to the sheet and EDITS the build scripts itself
  to fix mismatches (geometry and window layout). Signs off only when counts are exact and likeness >= 80%.
- **Judge G** (Fable): writes `gaku-notes.md` from the stills (what his strokes, transparency, colour mixing, line
  and edges look like, concretely, with which still shows it). Then reviews each render against it and EDITS the
  style/compositing settings itself (stroke textures, glaze layers, line art settings, colour jitter). Never changes
  the palette direction (Amalfi, approved) and never adds black or brown.
- Conflicts: realism wins on counts and shapes, style wins on how it is painted.

## Timeline (Italy time; window ends ~20:00, aim to finish by 19:30)

| When | What | Output |
|---|---|---|
| 15:15-15:45 | Judges write realism-sheet.md and gaku-notes.md in parallel; builder fixes the leftovers from the last pass (hole on left slope, floating house, white houses at K3 left, white tree balls in CHURCH, green shadows on vegetation) | two notes files |
| 15:45-16:45 | Round 1: Judge R fixes tower, church, arches, piazza, rocks + anchor, top houses; builder adds the painterly layer (multicolour semi-transparent strokes, glazes) and firms up the line | K1 checkpoint render, pushed, owner sees it ~16:45 |
| 16:45-17:45 | Round 2: both judges review K1, K2, K3, CHURCH and fix; builder applies owner feedback if any | all 4 frames, pushed ~17:45 |
| 17:45-19:00 | Round 3: polish, final renders at 2560x1440, both judges sign off in writing (judge-signoff.md) | final set |
| 19:00-19:30 | Buffer: owner's last remarks | |

Report to the thread at each checkpoint (16:45, 17:45, final). Keep the same rules: only inside
~/Documents/Code/Atraniru, Atrani-web.blend untouched, don't commit .blend, push to claude/project-thread-whlcwl
(merge if rejected, never force).

Owner's crops of what was wrong earlier: greg-note-beach-mush.jpg (too many nervous lines), greg-note-church-blind.jpg
(empty surfaces). Keep balance: no mush, no blind areas.
