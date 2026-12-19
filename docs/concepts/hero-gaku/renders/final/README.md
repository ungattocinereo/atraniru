# Final hero render (watercolour Gaku, C + soft D, full bleed)

One camera position (the K1 eye), three frames. As the screen narrows, the view moves in towards the church: 17° → 8° → 4.4°.

| File | Size | Use |
|---|---|---|
| desktop.webp / .jpg | 6400×2743 (21:9) | wide screens, church at x 0.72, y 0.45 |
| tablet.webp / .jpg | 3200×2400 (4:3) | tablet, church at x 0.60, y 0.45 |
| phone.webp / .jpg | 1800×3200 (9:16) | phone, church at x 0.55, y 0.43 |
| preview-*.jpg | 2560×1440 fit | for viewing |

- Church anchors (dome centre, bell-tower top) in pixels and fractions: `anchors.json`.
- WebP is q90, JPEG is q92. PNG masters stay on the Mac in `build/atrani-gaku/review/final/`.
- Geometry: r5 (west slope with terraces, houses and lemon pergolas; reworked headland), built with `scripts/atrani-gaku/t_*.py`.
- Style: `GK_VARIANT=CD GK_FULLBLEED=1 GK_HERO=desktop|tablet|phone` in `scripts/atrani-gaku/style2.py`.
- Sign-offs from both judges: `../../judge-signoff.md`, sections "final hero".

Open (does not block the site):
- the windows of the six new houses on the west slope are simple;
- the far-left terraces are large flat steps at 1:1.
