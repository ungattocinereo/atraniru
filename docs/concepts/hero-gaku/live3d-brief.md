# Live 3D hero in the approved Gaku style: owner's brief (Greg, 19 Dec 2026, 11:24 Italy time)

Turn the approved painted hero (renders/final/, style4 look "C + soft D", K1 camera) into a real, live 3D scene in the
browser. A Fable planning agent splits this across agents and writes the plan (live3d-plan.md) first.

## What the owner wants

1. **Real 3D:** the town can be turned with the mouse left/right (limited orbit around the church), and zoomed in/out a
   little. It must look like the approved renders, with all the small details.
2. **Alive (day version first):**
   - seagulls flying in the foreground over the beach, where gulls really hang out (around the umbrellas, the shoreline,
     the breakwater; check photos);
   - a soft, fluffy, blurred cloud drifting slowly across the top (where the menu sits), adding mood and depth;
   - movement on the beach (people, umbrellas, small boats rocking, foam at the shore);
   - small lightly drawn cars driving along the road (SS163 and the ramp);
   - generally the picture is fully alive.
3. **A bit more contrast**, so objects separate from each other; slightly stronger shadows.
4. **Loading animation:** very beautiful; ideally the contours draw themselves quickly out of watercolour (wash first,
   then the lines appear), then the scene settles.
5. **Phone:** the same 3D model, well optimised, focus on the bell tower/church, some animation too but cut down; the
   mobile load gets its own lighter assets and settings. Excellent performance in all browsers.
6. **Title:** remove the subtitle «самый маленький город Италии». Above «Атрани» write «добро пожаловать в», placed
   right over the «трани» part (small, elegant, same serif family). Desktop: title block bottom-left (already done).

## Standing rules (from earlier work)

- Keep the Gaku look approved on 18-19 Dec: Amalfi palette, broken-colour strokes at half strength, cobalt shadows,
  firm navy hand line, no black, no brown, no paper mask (full bleed). Realism counts stay (tower 3 square + 2 octagonal,
  no clock; one dome; arches 5 / 8 + tunnel / 3; anchor under the bastion arch; San Salvatore with clock on the piazza).
- Smoothness: textures anchored in world/image space, never screen space; NO animated noise overlay; nothing jitters.
- Do NOT rebuild the town from code primitives (an earlier "town in pure code" WebGL attempt was rejected). Use the
  Blender model (blender/Atrani-gaku.blend) and its existing web pipeline: scripts/atrani-blender (prepare/bake/export,
  branch claude/project-thread-cy2v87), town.glb + baked light atlases, the Three.js scene in
  src/scripts/atrani-blender/ (branches claude/project-thread-28g1wz / yfwsk7, debug hooks window.__atraniBlender).
  Most likely route: bake the painted Gaku shading (colour, strokes, lines, shadows) from the new .blend into atlases /
  textures for a new GLB, so the browser only shows baked paint plus light live layers (gulls, cloud, cars, people,
  water) as sprites; but the planner decides.
- Work only inside ~/Documents/Code/Atraniru on the owner's Mac; originals Atrani.blend / Atrani-web.blend untouched.
  Push to claude/project-thread-whlcwl only. Do not deploy anything.
- Judges keep authority: realism judge (counts, likeness to photos) and Gaku style judge (strokes, line, colour)
  review checkpoints and may fix.

## Deliverable

A preview page that runs locally on the Mac (and the same page published for the owner to open), first the day
version on desktop and phone, with checkpoints reported to the thread.
