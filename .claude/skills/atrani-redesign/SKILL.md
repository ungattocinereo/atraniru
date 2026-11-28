---
name: atrani-redesign
description: Use when building, restyling or reviewing any page or component of atrani.ru in the new "Ночной Атрани" design (2026-11 redesign) - tokens, type, shapes, components, motion, and the rules the owner set.
---

# Atrani.ru redesign: «Ночной Атрани»

The owner approved this design on a canvas prototype. The prototype files are in
`docs/redesign/prototype/` (`*.dc.html`, one per artboard). They are the visual
source of truth: open the matching file and copy sizes, spacing and markup
structure from it. The spec that maps the prototype onto the real site is
`docs/redesign/TZ.md`.

This design replaces both the "Navy Brutalist" skills (`atrani-static-page`,
`atrani-blog-article`) and the "paper" design in `src/components/preview/`.

## What must not change

- All texts, URLs, anchors, meta tags, JSON-LD and form endpoints stay as they are.
  `scripts/verify-dist.mjs` cancels a release on any broken link or anchor.
- Photos stay the same files the site uses today. Do not add stock or generated photos.
- The home hero is the existing live 3D scene of Atrani. Restyle around it, do not replace it.
- Language is Russian. Latin brand names carry `translate="no"`.
- Contacts in menu and footer: Telegram `@cinereo`. No WhatsApp number in menu or footer.

## Tokens

Define once in `src/styles/night-tokens.css`; never hard-code hex values in components.

| Token | Value | Use |
|---|---|---|
| `--night` | `#000A27` | dark sections, footer, text on light |
| `--night-sea` | `#0A1628` | panels on dark |
| `--night-deep` | `#00061A` | footer bottom strip |
| `--lantern` | `#FF5722` | the one primary action, price tags, active state |
| `--lantern-soft` | `#FF8A50` | orange text on dark (counters, hints) |
| `--lemon` | `#FFD84D` | Telegram channel banner, footer headings and arch baseline only |
| `--wash` | `#F3F5F9` | light page ground |
| `--panel` | `#FFFFFF` | cards on light |
| `--terracotta` | `#B8380F` | small accent text on light (dates, kind labels, errors) |
| `--ink-muted` | `#4A5670` | secondary text on light |
| `--ink-muted-dark` | `#A9B4CC` / `#C5CDDF` / `#E4E9F5` | secondary text on dark, weakest to strongest |
| `--rule` | `#D5DBE8` | borders and dividers on light |
| `--photo-ground` | `#D9DFEA` | placeholder behind photos |

Dark theme (`:root[data-theme='dark']`): ground `--night`, panels `--night-sea`,
text `#E4E9F5`, muted `#A9B4CC`, rules `rgba(255,255,255,.16)`. Orange and lemon stay.

## Rules the owner set (do not break)

1. **Text and icons on orange are white**, with `text-shadow: 0 1px 2px rgba(110,28,0,.35)`. Never navy on orange.
2. **No yellow on navy for controls** (active chips, counters). Use the orange gradient
   `linear-gradient(120deg,#FF8A3D,#FF5722 55%,#E63E0C)` or `--lantern-soft`. Yellow on navy is allowed only in the footer.
3. **Price tags look like real tags**: a rectangle with a pointed left edge and a punched hole, rotated -3deg (see `.tag` below).
4. **Apartment photos are a stack of three cards** that shuffle on hover (desktop) or tap (phone). No arch frame on apartment photos.
5. **Arch frames** are for experience photos and the host portrait only.
6. **Home hero** is full-bleed with a single word «АТРАНИ» and a control cluster for the scene. No «Написать в Telegram» button there.
7. **Lemons in the Telegram banner are huge and break out of the card** (top and bottom), clipped only at the card's side edge.
8. **Footer has a ceramic craquelure texture** with a slow glint; the arch logo's legs end exactly on the lemon baseline.
9. **Dropdown navigation is compact** (about 860-980 px wide, at most ~530 px tall) and drops in with a short animation.

## Type

- Display: **Unbounded** 700/800 (local files in `public/fonts/`). Tight tracking: `-0.04em` for the hero word, `-0.03em` for h2, `-0.025em` for h3.
- Body: **Manrope** 400-700 (local variable font). Body 17px/1.55 desktop, 16px phone.
- Scale (desktop / phone): hero word 168 / 62, page h1 104-112 / 33-54, h2 56 / 32, card title 24-32 / 22-24, small label 14 bold.
- Sentence case everywhere except the single hero word. No letter-spaced uppercase eyebrows.
- `text-wrap: balance` on headings; non-breaking spaces after short prepositions (`в&nbsp;Атрани`).
- Numbers that change or align use `font-variant-numeric: tabular-nums`.

## Shape

- Buttons, chips, menu bars: capsule (`border-radius: 999px`). Primary button height 56, secondary 44-52.
- Cards: radius 20-28. Dropdown panels 26-30. Inputs 16.
- Arch: `border-radius: <half-width> <half-width> 20px 20px`.
- Header: two glass capsules `rgba(0,10,39,.72)` + `backdrop-filter: blur(14px)`: wordmark with three orange arches on the left, nav on the right (Впечатления, Апартаменты, orange «Меню»).
- Phone: wordmark capsule + round orange menu button; sticky bottom dock (Туры, Жильё, Меню).

## Components (copy from the prototype)

| Component | Prototype file | Notes |
|---|---|---|
| Header, footer, experiences cards, apartments scrolly, host, blog 1+7, lemon banner | `Main.dc.html`, `Mobile.dc.html` | |
| Dropdown navigation, compact | `Menu.dc.html` (tiles) and `Nav.dc.html` (rows with details card) | apartments rows carry the per-apartment icon and colour |
| Phone menu | `MenuMobile.dc.html` | full-screen, three tabs |
| Apartments page: photo slider hero, «Десять ключей», filter, shuffle stack, month calendar | `Apartments.dc.html`, `ApartmentsMobile.dc.html` | calendar data stays from the real availability feed |
| Contacts: hero, service chips, form, success state | `Contacts.dc.html`, `ContactsMobile.dc.html` | |
| Palette, type, icons, buttons, tag | `Style.dc.html` | |

Price tag:

```css
.tag{display:inline-flex;align-items:center;height:42px;padding:0 18px 0 40px;
  font:700 15px/1 Unbounded,sans-serif;letter-spacing:-.01em;color:#fff;
  text-shadow:0 1px 2px rgba(110,28,0,.35);background:var(--lantern);
  clip-path:polygon(16px 0,100% 0,100% 100%,16px 100%,0 50%);
  mask:radial-gradient(circle 6px at 24px 50%,transparent 5px,#000 5.5px);
  transform:rotate(-3deg);transform-origin:left center}
```

Shuffle stack: three absolutely positioned cards with a 6px white border; slots
`rotate(-2deg)`, `translate(30px,6px) rotate(5deg) scale(.96)`,
`translate(-22px,14px) rotate(-8deg) scale(.93)`; the top card leaves with the
`toBack` keyframes (to the left, then under the pile). Hover cycles every 1.7s.

Craquelure and glint: the `.craq` and `.glint` rules in the `<style>` of
`Main.dc.html` (an inline SVG Voronoi net as background and as mask).

Per-apartment icon and colour (from the owner's booking manager):

| Apartment | Icon (Phosphor) | Colour | Tint |
|---|---|---|---|
| Casa Carina | heart | `#e11d48` | `#fff1f2` |
| Apartments with an awesome view | sparkle | `#8b5cf6` | `#f5f3ff` |
| Harmony Suite | music-notes | `#059669` | `#ecfdf5` |
| Royal Suite | crown | `#ca8a04` | `#fefce8` |
| Vintage Room | wine | `#be185d` | `#fdf2f8` |
| Central Room | door-open | `#2563eb` | `#eff6ff` |
| Orange Room | orange | `#ea580c` | `#fff7ed` |
| Solo Room | user | `#4f46e5` | `#eef2ff` |
| Bunkbed Room | lightning | `#0891b2` | `#ecfeff` |
| Villa in Ravello | buildings | `#0f766e` | `#f0fdfa` |

## Icons

Phosphor Regular only, through the project's `Icon.astro` (`@phosphor-icons/core`).
Sizes 16-28. Icon colour follows text; orange only inside badges and arrows.
Decorative icons get `aria-hidden="true"`; icon-only buttons get `aria-label`.

## Motion

**Keep the site's existing motion. The owner asked for it explicitly, above all for buttons and the menu.**
The prototype's hover and dropdown motion is only a placeholder; the real code wins:

| Effect | Where it lives | What to do |
|---|---|---|
| Liquid buttons: ink wave that fills from the pointer, mirrored glyphs, ripple ring on press | `src/styles/liquid-buttons.css`, `src/styles/liquid-motion.css`, `data-liquid*` attributes and their script | Keep the mechanics and markup hooks. Re-map only the `--liquid-*` colour variables to the new tokens (resting face, ink, active text). On orange the type is white. |
| Navigation pill: the highlight slides between items on two springs (fast leading edge, soft trailing edge) | `src/components/preview/PaperNavigationPill.ts`, `PaperNavigationClient.tsx` | Keep as is. Restyle the bar as the navy glass capsule; the pill is white, orange under «Меню». |
| Header docking on scroll, menu popup open/close, switch track | `src/components/preview/PaperNavigation.css` (`paper-header-dock`, `.paper-menu-popup`, `.paper-switch-track`) | Keep timings and easing. New panel look and compact size go on top. |
| Theme change: the new palette expands as a circle from the theme button | `src/styles/theme-transition.css` | Keep. |
| Scroll reveal, smooth anchors, easing token `--ease-out` | `src/styles/motion.css` | Keep; use `--ease-out` for all new transitions. |
| Shared button geometry and press states | `src/styles/interactions.css` | Keep behaviour, restyle to capsule shape. |

New motion from the prototype is added next to these, not instead of them:

- Card photos scale 1.03 on hover, 500ms. Animate `transform` and `opacity` only; never `transition: all`.
- Shuffle stack, footer glint, hero slider, compact dropdown drop-in (if the existing popup transition is weaker, keep the existing one).
- One slow ambient effect per page at most (footer glint, hero slider).
- Everything respects `prefers-reduced-motion: reduce`: no shuffle animation, no glint, no auto slider.

## Quality floor

- Phone first check at 390px: no horizontal scroll, touch targets at least 44px.
- Visible focus: `outline: 3px solid var(--lantern); outline-offset: 3px` via `:focus-visible`.
- Semantic HTML: `<a>` for navigation, `<button>` for actions, labelled inputs, `aria-live` for async updates, heading order h1 -> h2 -> h3.
- Images keep explicit `width` and `height`; below-the-fold images are lazy.
- White on `--lantern` is about 3.1:1. The owner chose it; keep such text bold and at least 14px.

## Workflow for a page

1. Read the page's section in `docs/redesign/TZ.md` and the matching prototype file.
2. Keep the page's data, texts, schema and scripts; replace markup and styles.
3. Use tokens and shared components from the foundation task; add page CSS in the page's own file.
4. Check at 1440 and 390 in `npm run dev`, in light and dark theme, with reduced motion.
5. Report what was verified and what was not.
