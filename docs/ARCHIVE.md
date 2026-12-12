# Archive

Files that the site no longer uses were removed from the working tree on 2026-12-12. Nothing is lost: the last commit
that holds all of them is `3c932ed55487544fc752333bb981c5eacced7568`.

Look at a file: `git show 3c932ed:<path>`. Bring something back: `git checkout 3c932ed -- <path>`.

| Removed | What it was |
|---|---|
| `src/scripts/atrani-live/`, `src/local-pages/concept-atrani-live.astro`, `src/styles/atrani-live.css`, `src/styles/concept-fonts.css`, `public/images/atrani-live/`, `tests/atrani-live.test.mjs` | «Концепт 3GS»: the live miniature of Atrani built in code |
| `docs/redesign/` | The «Ночной Атрани» design: prototype, spec, progress |
| `docs/redesign-nb/` | The first concept of the watercolor design |
| `docs/concepts/` (pictures and video), `docs/qa/`, `docs/plans/`, `docs/superpowers/` | Drafts of the watercolor hero, old checks and plans |
| `pages/` | Texts and photos copied from the first website |
| `demo/` | A separate demo build that no longer compiled |
| `public/images/coast/`, `public/images/paper-preview/` (part), `public/index/*.mp4`, `public/meta.png`, `public/fonts/unbounded-*`, `public/fonts/onest-*` and single pictures | Media that no page shows |
| `Experiences`, `Marquee`, `PaperGallery`, `SpeedboatIcon` components | Not used by any page |
| `.claude/skills/atrani-static-page`, `.claude/skills/atrani-blog-article` | Skills of the design before «Ночной Атрани» |

## Kept because the hero needs it

- `public/models/atrani-blender/`: the 3D town and its painted textures that the site loads.
- `src/scripts/atrani-blender/` and `scripts/atrani-blender/`: the scene and the Blender pipeline that makes the model.
- `docs/concepts/watercolor-hero/`: notes on the approved painting style.
- `src/local-pages/concept-atrani-blender.astro`: local page that `npm run atrani-blender:verify` opens.

The Blender sources `blender/Atrani.blend` and `blender/Atrani-web.blend` are not in git. They exist only on the owner's
computer, so copy them before deleting a working folder.
