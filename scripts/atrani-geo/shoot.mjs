// Screenshots of the hero of /concept-atrani-real for review: 1440 × 900 and 390 × 844, day and night.
//   npm run atrani:shoot -- <label> [--out DIR] [--theme day|night|all]
// Needs the dev server (npm run dev) on http://localhost:4321; always Google Chrome.
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const ROOT = resolve(new URL('../..', import.meta.url).pathname);
const BASE = process.env.ATRANI_URL ?? 'http://localhost:4321';
const args = process.argv.slice(2);
const opt = (name, fallback = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const label = args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1]?.startsWith('--') !== true) ?? 'hero';
const OUT = resolve(ROOT, opt('out', 'docs/concepts/previews/atrani-real'));
const themes = opt('theme', 'all') === 'all' ? ['day', 'night'] : [opt('theme')];
const SIZES = [['wide', 1440, 900], ['narrow', 390, 844]];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (const [name, width, height] of SIZES) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.goto(`${BASE}/concept-atrani-real`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('[data-city-poster]')?.complete && document.fonts.status === 'loaded');
  for (const theme of themes) {
    if (theme === 'night') {
      await page.click('[data-city-time="night"]');
      await page.waitForFunction(() => document.querySelector('[data-city-viewport]').dataset.theme === 'night', null, { timeout: 20_000 }).catch(() => {});
      await page.waitForTimeout(1200);
    } else {
      await page.waitForTimeout(400);
    }
    const file = resolve(OUT, `${label}-${name}-${theme}.webp`);
    await sharp(await page.screenshot()).resize(width).webp({ quality: 86 }).toFile(file);
    console.log('wrote', file);
  }
  await page.close();
}
await browser.close();
