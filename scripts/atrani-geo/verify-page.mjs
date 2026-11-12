// Behaviour checks of the Atrani figure on /concept-atrani-real in Google Chrome: what loads and when, the buttons,
// dragging, day / night, reduced motion, Save-Data and no JavaScript. With --dist it also inspects the production
// build: no 3D engine in the page's scripts and how much script the page ships.
//   npm run atrani:verify            (dev server on http://localhost:4321, or ATRANI_URL)
//   npm run atrani:verify -- --dist  (after `npx astro build`)
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';

const ROOT = resolve(new URL('../..', import.meta.url).pathname);
const BASE = process.env.ATRANI_URL ?? 'http://localhost:4321';
const URL_ = `${BASE}/concept-atrani-real`;
const results = [];
const check = (name, ok, detail = '') => { results.push([ok, name, detail]); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`); };
const images = requests => requests.filter(u => u.includes('/images/atrani-real/') && /\.(avif|webp)/.test(u)).map(u => u.split('/').pop().replace(/\?.*$/, ''));

const browser = await chromium.launch({ channel: 'chrome', headless: true });
async function open(options = {}, init = null) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const requests = [];
  page.on('request', r => requests.push(r.url()));
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL_, { waitUntil: 'load' });
  return { context, page, requests, errors };
}
const state = page => page.evaluate(() => {
  const v = document.querySelector('[data-city-viewport]'), poster = v.querySelector('[data-city-poster]'), [under, over] = v.querySelectorAll('[data-city-frame]');
  const name = el => (el.getAttribute('src') ?? '').split('/').pop();
  return { poster: name({ getAttribute: () => poster.currentSrc }), posterOpacity: getComputedStyle(poster).opacity, under: name(under), underOpacity: under.style.opacity, over: name(over), overOpacity: over.style.opacity, frames: v.dataset.frames ?? '', scene: document.documentElement.dataset.scene, left: document.querySelector('[data-city-turn="left"]').disabled, right: document.querySelector('[data-city-turn="right"]').disabled, reset: document.querySelector('[data-city-reset]').disabled, controls: getComputedStyle(document.querySelector('.ag3-view-controls')).visibility };
});
const settle = page => page.waitForTimeout(900);

try {
  // 1. Load: only the poster of the current theme, then the day frames two seconds later.
  {
    const { context, page, requests, errors } = await open();
    await page.waitForTimeout(900);
    const early = images(requests);
    check('before interaction only the day poster is requested', early.length === 1 && /^day-wide-poster\.(avif|webp)$/.test(early[0]), early.join(', '));
    const lcp = await page.evaluate(() => new Promise(resolve => { new PerformanceObserver(list => resolve(list.getEntries().at(-1)?.url ?? '')).observe({ type: 'largest-contentful-paint', buffered: true }); setTimeout(() => resolve(''), 1500); }));
    check('the poster is the LCP element', /day-wide-poster/.test(lcp), lcp.split('/').pop());
    await page.waitForFunction(() => document.querySelector('[data-city-viewport]').dataset.frames === 'ready', null, { timeout: 30_000 });
    const all = images(requests);
    check('two seconds after load the eleven day frames arrive, and no night file', all.filter(n => /^day-wide-\d\d\./.test(n)).length === 11 && !all.some(n => n.startsWith('night')), `${all.length} files`);
    await page.waitForTimeout(2600); // the intro nudge and its return
    let s = await state(page);
    check('at rest on the home frame the poster shows', s.posterOpacity === '1' && s.underOpacity === '0', JSON.stringify([s.posterOpacity, s.underOpacity]));
    check('controls are live', s.controls === 'visible' && !s.left && !s.right && s.reset);

    // 2. Buttons.
    await page.click('[data-city-turn="right"]'); await settle(page);
    s = await state(page);
    check('→ turns three frames', s.under === s.poster.replace('poster', '08') && s.posterOpacity === '0' && s.underOpacity === '1', s.under);
    await page.click('[data-city-turn="right"]'); await settle(page);
    s = await state(page);
    check('→ again stops at the last frame and switches itself off', /-10\./.test(s.under) && s.right && !s.left, s.under);
    await page.click('[data-city-reset]'); await settle(page);
    s = await state(page);
    check('«Ракурс» returns to the poster', s.posterOpacity === '1' && s.reset);
    for (let i = 0; i < 2; i++) { await page.click('[data-city-turn="left"]'); await settle(page); }
    s = await state(page);
    check('← twice reaches the first frame', /-00\./.test(s.under) && s.left, s.under);
    await page.click('[data-city-reset]'); await settle(page);

    // 3. Dragging: horizontal moves the town, vertical leaves it alone.
    const box = await page.locator('[data-city-viewport]').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height * 0.6;
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx - box.width * 0.3, cy, { steps: 8 });
    s = await state(page);
    check('dragging left turns towards higher frames, blending two', s.posterOpacity === '0' && /-0[6-9]\./.test(s.under), `${s.under} + ${s.over} @ ${s.overOpacity}`);
    await page.mouse.up(); await settle(page);
    s = await state(page);
    check('releasing snaps to a whole frame', s.overOpacity === '0' || s.overOpacity === '', s.under);
    await page.click('[data-city-reset]'); await settle(page);
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx + 3, cy + 120, { steps: 6 }); await page.mouse.up(); await settle(page);
    s = await state(page);
    check('a vertical drag does not turn the town', s.posterOpacity === '1');

    // 4. Day / night.
    await page.click('[data-city-turn="right"]'); await settle(page);
    const before = images(requests).length;
    await page.click('[data-city-time="night"]');
    await page.waitForFunction(() => document.documentElement.dataset.scene === 'night');
    await page.waitForFunction(() => /night-wide-08\./.test(document.querySelector('[data-city-frame]').getAttribute('src') ?? ''), null, { timeout: 30_000 });
    await settle(page);
    s = await state(page);
    const nightFiles = images(requests).slice(before);
    check('«Ночь» shows the same angle of the night set and sets html[data-scene]', s.scene === 'night' && /night-wide-08\./.test(s.under), s.under);
    check('night files are requested only now', nightFiles.length > 0 && nightFiles.every(n => n.startsWith('night-wide')), `${nightFiles.length} files`);
    check('the night button is pressed', await page.getAttribute('[data-city-time="night"]', 'aria-pressed') === 'true');
    await page.click('[data-city-time="day"]');
    await page.waitForFunction(() => /day-wide-08\./.test(document.querySelector('[data-city-frame]').getAttribute('src') ?? ''), null, { timeout: 30_000 });
    check('«День» comes back', (await state(page)).scene === 'day');
    check('no script errors', errors.length === 0, errors.join(' | '));
    await context.close();
  }

  // 5. Narrow layout.
  {
    const { context, page, requests } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    await page.waitForTimeout(900);
    const early = images(requests);
    check('390 px: only the narrow day poster at first', early.length === 1 && /^day-narrow-poster\./.test(early[0]), early.join(', '));
    await page.waitForFunction(() => document.querySelector('[data-city-viewport]').dataset.frames === 'ready', null, { timeout: 30_000 });
    check('390 px: narrow frames follow', images(requests).filter(n => /^day-narrow-\d\d\./.test(n)).length === 11);
    check('390 px: the viewport keeps touch scrolling', await page.evaluate(() => getComputedStyle(document.querySelector('[data-city-viewport]')).touchAction) === 'pan-y');
    await context.close();
  }

  // 6. Reduced motion: no intro, no blending.
  {
    const { context, page } = await open({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => document.querySelector('[data-city-viewport]').dataset.frames === 'ready', null, { timeout: 30_000 });
    await page.waitForTimeout(600);
    let s = await state(page);
    check('reduced motion: no intro nudge', s.posterOpacity === '1' && await page.evaluate(() => document.querySelector('.atr-city').dataset.introduced === undefined));
    await page.click('[data-city-turn="right"]'); await page.waitForTimeout(120);
    s = await state(page);
    check('reduced motion: frames switch at once, without blending', /-08\./.test(s.under) && (s.overOpacity === '0' || s.overOpacity === ''), `${s.under} @ ${s.overOpacity}`);
    await context.close();
  }

  // 7. Save-Data: the poster only.
  {
    const { context, page, requests } = await open({}, () => { Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' }, configurable: true }); });
    await page.waitForTimeout(3200);
    const s = await state(page);
    check('Save-Data: no frames are requested', images(requests).length === 1, images(requests).join(', '));
    check('Save-Data: the turn buttons are hidden', s.controls === 'hidden');
    await page.click('[data-city-time="night"]');
    await page.waitForFunction(() => document.querySelector('[data-city-viewport]').dataset.theme === 'night', null, { timeout: 20_000 });
    await page.waitForTimeout(900);
    const files = images(requests);
    check('Save-Data: night still works, with its poster alone', files.length === 2 && /^night-wide-poster\./.test(files[1]), files.join(', '));
    await context.close();
  }

  // 8. No JavaScript: the poster stays, nothing pretends to work.
  {
    const { context, page } = await open({ javaScriptEnabled: false });
    await page.waitForTimeout(500);
    const poster = page.locator('[data-city-poster]');
    check('no JavaScript: the poster is there', await poster.isVisible() && (await poster.getAttribute('alt')).length > 20);
    check('no JavaScript: the turn buttons are hidden', await page.locator('.ag3-view-controls').evaluate(el => getComputedStyle(el).visibility) === 'hidden');
    await context.close();
  }
} finally {
  await browser.close();
}

// 9. Production build: what the page ships.
if (process.argv.includes('--dist')) {
  const dist = resolve(ROOT, 'dist');
  const html = readFileSync(resolve(dist, 'concept-atrani-real/index.html'), 'utf8');
  const seen = new Map();
  const visit = url => {
    const file = resolve(dist, url.replace(/^\//, ''));
    if (seen.has(file) || !existsSync(file)) return;
    const src = readFileSync(file, 'utf8');
    seen.set(file, src);
    for (const m of src.matchAll(/(?:from|import)\s*["'](\.{1,2}\/[^"']+\.js)["']|import\(\s*["'](\.{1,2}\/[^"']+\.js)["']\s*\)/g)) visit('/' + resolve(dirname(file), m[1] ?? m[2]).slice(dist.length + 1));
  };
  for (const m of html.matchAll(/<script[^>]+src="([^"]+)"/g)) visit(m[1]);
  const inline = [...html.matchAll(/<script(?![^>]+src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  const all = [...seen.values()].join('\n') + inline;
  check('build: the page scripts contain no 3D engine', !/WebGPURenderer|WebGLRenderer|BufferGeometry|three-gpu-pathtracer|oidn/i.test(all), `${seen.size} script file(s)`);
  const bytes = gzipSync(Buffer.from(all)).length;
  check('build: all page script (figure, menu, reveal) is under 6 KB gzipped', bytes <= 6144, `${bytes} bytes`);
  check('build: the poster is in the HTML with fetchpriority', /<img[^>]+data-city-poster[^>]+fetchpriority="high"/.test(html));
}

const failed = results.filter(r => !r[0]).length;
console.log(`\n${results.length - failed} / ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
