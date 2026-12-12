---
name: atrani-redesign
description: Use when building, restyling or reviewing any page or component of atrani.ru in the watercolor design (2026-12) - tokens, type, shapes, components, motion, pictures, and the rules the owner set.
---

# Atrani.ru: the watercolor design

Started 2026-12-12. It replaces «Ночной Атрани» (2026-11) on every page. The source of truth is the code:
open `/`, `/tours-car`, `/apartments` and `/weather` in the dev server and copy what they do.

## What must not change

- Texts, URLs, anchors, meta tags, JSON-LD and form endpoints. `scripts/verify-dist.mjs` cancels a release on a broken link.
- Contacts in menu and footer: Telegram `@cinereo`. No WhatsApp number in menu or footer.
- Language is Russian. Latin brand names carry `translate="no"`.
- Liquid buttons, the sliding navigation pill, the circle of the theme change and the scroll reveals.

## Tokens

`src/styles/night-tokens.css` is the only file with colour values; `tests/redesign-palette.test.mjs` enforces it.
The names come from the previous design: `--night` is the ink, `--lantern` the accent (cobalt by day, pale blue at
night), `--terracotta` / `--text-accent` the small labels, `--lemon` the tickets,
`--wash` the paper, `--print` the border of photos (white by day, dark blue at night; captions on it use `--print-ink`, white text uses `--white`), `--shade` the base of every shadow.

## Type

- Headings: Noto Serif Display (`--font-heading`), weight 300 to 400. Titles of cards: `--font-title`, 500. Body: Manrope.
- The legal line at the bottom of the footer is JetBrains Mono (`--font-mono`). Nothing else is.
- Sentence case. Capitals only on the titles of the home cards and tickets. No italics. No letter-spaced eyebrows.

## Shape and components

- Corners 2 to 3 px; buttons and chips are capsules. Icons are filled Phosphor through `Icon.astro`.
- Photos are prints: white border, turned by a degree or two (`.wc-print`, `.section-hero__media`, `.guide-hero__media`).
- Painted pictures stand without a frame: `.guide-hero__media--art`.
- Prices are yellow tickets `.n-tag`; tours are paper tickets `.wh-ticket` (`src/styles/tickets.css`).
- Emphasised sections use the wash band `.wc-band`, not a dark slab. No brown anywhere.
- Content width 1320px, in line with the header.

## Pictures

Generated watercolors live in `public/images/wc/`. Prompts name Atrani, never Amalfi, and say that the town has one
bell tower, one majolica dome and a dark grey beach. Compare each result with real photos. Every picture needs a version, or a blend, that works on the dark ground.

- Pictures in a fixed frame are painted to all four edges (`travel-*`): the owner does not want empty paper at the sides.
- The blot in the corner of a card (`blot-*`) is light and made of many small spots in the colours of the picture above it.
- The Telegram banner hangs between two lemon branches (the channel is «Меж двух лимонов») over `lemon-sea-day/night`.
  Its heading is a very large «Между двух лимонов», as the owner dictated.
- The panorama in the footer is cropped hard at the left, right and bottom; only its top fades.
- No paper or noise texture over a finished picture. Paper is part of the picture (`stamp-paper.webp`), not a mask or a blend mode.
- Every apartment has its own stamp picture, `stamp-<apartment id>.webp`; a new apartment needs one too.

## Hero

- The frame is the one of the site before the watercolor: on a desktop the bell tower stands at about 81 % of the width, the town runs from about 21 % to 88 %,
  the arches at 60 % of the height, the sea under them (`towerX`, `wideStep`, `wideRise` in `PAINTED_VIEW`). Check 1280x665, 1440x765 and 1512x830.
- The title is the logo picture `public/images/wc/atrani-lettering-{day,night}-*`, at the bottom left on wide screens and at the top on upright ones. The h1 keeps the word «Атрани» for readers and search.
- The night is the Christmas illumination of Atrani 2026-2027: flooded houses in saturated colours, garlands along eaves, road and bell tower (`christmas.ts`), gold stars
  on the blue wall of the church, the red apse, the sign «La Magia del Natale», coloured stripes in the water. Light is added on top of the paint, it is not only a colour.
  `christmas-strings.ts` is generated from the edges of the model: do not edit it by hand.
- Smoothness: the painted canvas has a pixel budget, the brush works on a smaller sheet, `STEADY` mixes in the last frame so that strokes and ink lines do not blink,
  and `pace.ts` keeps an even 60 fps. After a change measure a camera pass: no late frames.
- The mountain wash lies on a sheet behind the town (`backdropAt` in `watercolor-a.ts`), so it moves with the scene.
  Do not tie paint or grain to screen pixels: it jerks while the camera turns.
- After a change of the scene, capture the posters in `public/images/atrani-blender/poster-*.avif` again.

## Motion

- Blots on the travel cards turn by a few degrees; on hover two brush strokes draw themselves under the icon and it turns white.
- The row of trips stops twice while the page scrolls: hold, short move, hold, run to the end (`stops` in `paper-home.ts`).

Animate `transform` and `opacity`, use `--ease-out`. One slow ambient effect per page. Everything respects
`prefers-reduced-motion: reduce`.

## Check

1440 and 390 px, light and dark theme, reduced motion. No horizontal scroll, touch targets from 44 px, visible focus.
Scroll and take viewport screenshots: full-page ones misrepresent the pinned sections of the home page.

## Run it locally

`ATRANI_BLOG_SNAPSHOT=/path/to/posts.json npm run dev` shows the blog from a saved sample.
`node scripts/check-availability.mjs` writes the apartment calendar, which git ignores.
