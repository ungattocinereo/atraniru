// Packs the diorama preview into one self-contained HTML file (fonts, sheets and script inlined).
// Usage: node scripts/hero-jp/build-standalone.mjs <out.html>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const out = process.argv[2] || 'docs/concepts/hero-jp/diorama.html';
const b64 = (p) => readFileSync(p).toString('base64');
const page = readFileSync('src/pages/preview/hero-jp-diorama.astro', 'utf8');
const css = page.match(/<style is:global>([\s\S]*?)<\/style>/)[1];
const js = readFileSync('src/scripts/hero-jp/diorama.js', 'utf8').replace('export async function', 'async function');
const names = { far: 'far', mid: 'mid', upper: 'upper', town: 'town', church: 'church', ground: 'ground', front: 'front', auxSea: 'aux-sea', auxPaint: 'aux-paint' };
const assets = Object.fromEntries(Object.entries(names).map(([k, f]) => [k, `data:image/webp;base64,${b64(`public/images/hero-jp/${f}.webp`)}`]));
const font = (f, range) => `@font-face{font-family:'Atrani Title';font-weight:300 600;font-stretch:62.5% 100%;font-display:swap;src:url(data:font/woff2;base64,${b64(`public/fonts/${f}`)}) format('woff2');unicode-range:${range}}`;
const html = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Атрани — живая диорама (проба hero)</title>
<style>${font('atrani-title-cyrillic.woff2', 'U+0400-04FF')}${font('atrani-title-latin.woff2', 'U+0000-00FF')}${css}</style></head>
<body>
<section class="jd" id="jd">
<img class="jd__still" src="data:image/webp;base64,${b64('public/images/hero-jp/still.webp')}" alt="Атрани: акварель в духе суми-э" width="1344" height="756">
<canvas class="jd__canvas" aria-hidden="true"></canvas>
<div class="jd__wash" aria-hidden="true"></div>
<div class="jd__cap"><h1>Атрани<i class="jd__seal" aria-hidden="true">А</i></h1><p>самый маленький город Италии</p></div>
</section>
<section class="jd-after"><p>Ниже — обычная страница: прокрутите, чтобы проверить, что картина стоит на месте и останавливается за экраном.</p></section>
<script>
${js}
mountDiorama(document.getElementById('jd'), ${JSON.stringify(assets)}).then((api) => { window.__diorama = api; });
</script></body></html>`;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(out, Math.round(html.length / 1024), 'KB');
