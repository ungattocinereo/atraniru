// Screenshots and browser checks for the realistic Atrani figure (needs the dev server on :4321).
//   node scripts/atrani-geo/shoot.mjs --round <name> [--samples 256]
//       five review shots × day/night + the full hero at 1440×900 and 390×844 in both themes
//       → docs/concepts/previews/atrani-real/<name>-*.webp
//   node scripts/atrani-geo/shoot.mjs --check-pt | --check-controls | --check-fallbacks
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { REVIEW_SHOTS } from '../../src/lib/atrani/view.mjs';

const ROOT = resolve(new URL('../..', import.meta.url).pathname);
const BASE = process.env.ATRANI_URL ?? 'http://localhost:4321';
const OUT = resolve(ROOT, 'docs/concepts/previews/atrani-real');
const argv = process.argv.slice(2);
const arg = name => { const i = argv.indexOf(`--${name}`); return i >= 0 ? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true) : undefined; };

export async function openFigure(browser, { width = 1440, height = 900, query = '?debug', context = {} } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...context });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${BASE}/concept-atrani-real${query}`);
  return { ctx, page, errors };
}

async function ready(page) {
  await page.waitForFunction(() => window.__atrani, null, { timeout: 90_000 });
  await page.evaluate(() => window.__atrani.ready);
}

async function save(buffer, name) {
  await sharp(buffer).webp({ quality: 84 }).toFile(resolve(OUT, `${name}.webp`));
  console.log(`  ${name}.webp`);
}

async function settle(page, night, samples) {
  await page.evaluate(n => window.__atrani.setNight(n, true), night);
  await page.waitForTimeout(500);
  if (!night && samples) await page.evaluate(n => window.__atrani.waitSamples(n).catch(() => undefined), samples);
  await page.waitForTimeout(300);
}

async function round(name, samples) {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const { ctx, page, errors } = await openFigure(browser);
  await ready(page);
  await page.evaluate(() => document.querySelector('.atr-debug-fps')?.remove());
  const viewport = await page.$('[data-city-viewport]');
  for (const shot of REVIEW_SHOTS) for (const night of [false, true]) {
    await page.evaluate(id => window.__atrani.setReviewShot(id), shot.id);
    await settle(page, night, samples);
    await save(await viewport.screenshot(), `${name}-${shot.id}-${night ? 'night' : 'day'}`);
  }
  await ctx.close();
  for (const [variant, width, height] of [['wide', 1440, 900], ['narrow', 390, 844]]) {
    const hero = await openFigure(browser, { width, height });
    await ready(hero.page);
    await hero.page.evaluate(() => document.querySelector('.atr-debug-fps')?.remove());
    for (const night of [false, true]) {
      if (night) await hero.page.click('[data-city-time="night"]');
      await settle(hero.page, night, samples);
      await save(await hero.page.screenshot(), `${name}-hero-${variant}-${night ? 'night' : 'day'}`);
    }
    errors.push(...hero.errors);
    await hero.ctx.close();
  }
  await browser.close();
  if (errors.length) { console.error('page errors:\n' + errors.join('\n')); process.exitCode = 1; }
}

const name = arg('round');
if (typeof name === 'string') await round(name, Number(arg('samples') ?? 0));
else if (!argv.some(a => a.startsWith('--check-'))) {
  console.error('usage: shoot.mjs --round <name> [--samples N] | --check-pt | --check-controls | --check-fallbacks');
  process.exitCode = 2;
}
