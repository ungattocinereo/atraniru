# Atrani.ru Project

Website for atrani.ru — travel and tourism services on the Amalfi Coast, Italy. Astro site.

## Design: «Ночной Атрани»

Every page and component follows the «Ночной Атрани» design (2026-11 redesign). Before building,
restyling or reviewing anything visual, load the project skill **`atrani-redesign`**
(`.claude/skills/atrani-redesign/SKILL.md`). It holds the tokens, type, shapes, components, motion
and the rules the owner set.

- Tokens: `src/styles/night-tokens.css` (the only place with colour values, light and dark theme).
- Shared components: `src/styles/night-components.css` (`n-` classes: buttons, chips, price tag, cards, arch, headings).
- Visual source of truth: the canvas prototype in `docs/redesign/prototype/*.dc.html`.
- Spec and status of the redesign: `docs/redesign/TZ.md`, `docs/redesign/PROGRESS.md`.

The older skills `atrani-static-page` and `atrani-blog-article` describe the previous design;
do not use them for new work.

## Language

All content is in Russian. Brand name: **АМАЛЬФИГЕТЬ** (wordplay on Amalfi + Russian expression).

Headline format: **АМАЛЬ-ФИГЕТЬ!** (with hyphen, split on two lines).
