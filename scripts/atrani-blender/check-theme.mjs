// Browser checks for the Atrani blender hero day/night theme (Task 6).
// Needs a dev server: ATRANI_URL=http://localhost:4321 node scripts/atrani-blender/check-theme.mjs
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const base = process.env.ATRANI_URL || 'http://localhost:4321';
const url = `${base}/concept-atrani-blender`;
const shots = 'build/atrani-blender/shots';
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
let failed = 0;
const errors = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failed++;
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const dbg = page => page.evaluate(() => ({ ...window.__atraniBlender }));
const theme = page => page.evaluate(() => document.documentElement.dataset.theme);

async function open(context, { waitReady = true } = {}) {
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  if (waitReady) {
    await page.waitForFunction(() => document.querySelector('[data-blender-viewport]')?.dataset.state === 'ready', null, { timeout: 60000 });
    await wait(400);
  }
  return page;
}
const stage = (page, name) => page.locator('.model-stage').screenshot({ path: `${shots}/task6-${name}.png` });

// Luminance statistics of the canvas area as the user sees it.
async function stats(page) {
  const buf = await page.locator('canvas[data-blender-canvas]').screenshot();
  return page.evaluate(async b64 => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let sum = 0, bright = 0, warm = 0, dark = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 4) {
      const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      sum += l; n++;
      if (l > 70) bright++;
      if (l < 25) dark++;
      if (d[i] > 200 && d[i] > d[i + 2] + 60 && d[i + 1] > 120) warm++;
    }
    return { mean: sum / n, bright: bright / n, warm: warm / n, dark: dark / n };
  }, buf.toString('base64'));
}
const clickTheme = page => page.locator('.atrani-hero [data-blender-theme]').click();
const settleMix = async (page, target, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if ((await dbg(page)).mix === target) return true; await wait(100); }
  return false;
};

// ---- 1. three transition frames (day -> night), plus the way back ----
const ctx1 = await browser.newContext({ viewport: { width: 1440, height: 820 }, deviceScaleFactor: 1 });
let page = await open(ctx1);
check('page opens in day theme with mix 0', (await theme(page)) !== 'dark' && (await dbg(page)).mix === 0);
await wait(2600); // the night atlas arrives in idle time
const day = await stats(page);
await stage(page, 'day');
await clickTheme(page);
const t0 = Date.now();
await wait(Math.max(0, 1250 - (Date.now() - t0)));
const midMix = (await dbg(page)).mix;
await stage(page, 'transition-50');
check('mid-transition frame has 0.2 < mix < 0.8', midMix > 0.2 && midMix < 0.8, `mix ${midMix.toFixed(2)}`);
// (Screenshots stall the page while the water animates, and the clock drops stalls over 0.1 s, so
// wall time runs a little longer than 2.5 s here; the check holds the 4 s of its name.)
check('the transition lasts about 2.5 s (not instant, done by 4 s)', await settleMix(page, 1, 4000 - (Date.now() - t0)));
await wait(300);
await stage(page, 'night');
const night = await stats(page);
check('night frame is darker than day', night.mean < day.mean * 0.6, `mean ${day.mean.toFixed(0)} -> ${night.mean.toFixed(0)}`);
check('night shows warm lit windows and lamps', night.warm > 0.0003, `warm fraction ${night.warm.toFixed(5)}`);
check('night is not a black frame', night.bright > 0.0008 || night.warm > 0.0003, `bright ${night.bright.toFixed(5)}`);
const skyNight = await page.evaluate(() => getComputedStyle(document.querySelector('.atrani-hero')).backgroundColor);
const skyRgb = (skyNight.match(/[\d.]+/g) || []).map(Number);
const sky255 = skyNight.startsWith('color(') ? skyRgb.slice(-3).map(v => v * 255) : skyRgb;
check('night sky is deep navy', sky255.length >= 3 && sky255[2] > 25 && sky255[2] < 70 && sky255[0] < 12, skyNight);
// first frame of the transition (0 %) is the day frame; capture it on the way back too
await page.evaluate(() => { document.querySelector('.atrani-hero [data-blender-theme]').click(); });
await wait(1250);
await stage(page, 'transition-back-50');
check('way back: mid-transition mix between 0.2 and 0.8', (await dbg(page)).mix > 0.2 && (await dbg(page)).mix < 0.8, `mix ${(await dbg(page)).mix.toFixed(2)}`);
check('way back: day again', await settleMix(page, 0, 3500));
// By day at rest only the water moves (Task 7): 30 fps, never full rate. Idle = reduced motion, below.
await wait(1500);
const quietD = await dbg(page);
check('steady day runs at the low rate only (water)', quietD.fps > 15 && quietD.fps < 40, `fps ${quietD.fps.toFixed(1)}`);
await clickTheme(page);
await settleMix(page, 1, 5000);
await wait(1500);
const nightA = (await dbg(page)).time;
await wait(1000);
const nightD = await dbg(page);
check('night keeps rendering (lamps blink)', nightD.time > nightA + 0.5, `time +${(nightD.time - nightA).toFixed(2)}`);
check('night rendering is throttled to about 30 fps', nightD.fps > 15 && nightD.fps < 40, `fps ${nightD.fps.toFixed(1)}`);
check('theme button not busy once night is ready', await page.evaluate(() => !document.querySelector('[data-blender-theme]').hasAttribute('aria-busy')));
await ctx1.close();

// ---- 2. night atlas delayed by 6 s, five rapid toggles ----
// (6 s since Task 7: with the water animating, each luminance sample takes longer, and with 3 s the
// atlas could arrive before the five toggles were done.)
const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 820 }, deviceScaleFactor: 1 });
await ctx2.route('**/light-night-*.webp', async route => { await wait(6000); await route.continue(); });
page = await open(ctx2);
let samples = [];
const sample = async () => {
  const s = await stats(page);
  const d = await dbg(page);
  samples.push({ ...s, mix: d.mix });
};
// five toggles of the site theme: through the button (the site script ignores clicks mid-switch) and directly
for (let i = 0; i < 5; i++) {
  await page.evaluate(() => {
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  });
  await wait(120);
  await sample();
}
// five is odd: the site is now dark
check('after five toggles the site theme is dark', (await theme(page)) === 'dark');
const busy = await page.evaluate(() => document.querySelector('[data-blender-theme]').getAttribute('aria-busy'));
check('theme button is aria-busy while the night atlas loads', busy === 'true', String(busy));
for (let i = 0; i < 6; i++) { await wait(300); await sample(); }
const waiting = samples.filter(s => s.mix < 0.02);
check('while the atlas is delayed the town stays in daylight (mix 0), never black',
  waiting.length >= 3 && waiting.every(s => s.dark < 0.4), `${waiting.length} samples, max dark fraction ${Math.max(...waiting.map(s => s.dark)).toFixed(3)}`);
await stage(page, 'delayed-atlas-wait');
check('final state matches the site theme (night) after the atlas arrives', await settleMix(page, 1, 9000));
check('aria-busy is cleared', await page.evaluate(() => !document.querySelector('[data-blender-theme]').hasAttribute('aria-busy')));
// the same through the real button, quickly, ending light
for (let i = 0; i < 5; i++) { await page.evaluate(() => document.querySelector('.atrani-hero [data-blender-theme]').click()); await wait(90); }
await wait(4500);
const site = await theme(page);
const fin = await dbg(page);
check('after rapid button clicks the scene matches the site theme', fin.mix === (site === 'dark' ? 1 : 0), `site ${site}, mix ${fin.mix}`);
await ctx2.close();

// ---- 3. opened directly in dark theme ----
const ctx3 = await browser.newContext({ viewport: { width: 1440, height: 820 }, deviceScaleFactor: 1 });
await ctx3.addInitScript(() => { try { localStorage.setItem('atrani-theme', 'dark'); } catch { /* ignore */ } });
const reqs = [];
ctx3.on('request', r => { if (/light-(day|night)/.test(r.url())) reqs.push(r.url().match(/light-(day|night)/)[1]); });
page = await open(ctx3, { waitReady: false });
await page.waitForFunction(() => document.querySelector('[data-blender-viewport]')?.dataset.state === 'ready', null, { timeout: 60000 });
const first = await dbg(page);
check('dark theme: site is dark and the first ready frame is already night', (await theme(page)) === 'dark' && first.mix === 1, `mix ${first.mix}`);
check('dark theme: both atlases were requested', reqs.includes('day') && reqs.includes('night'), reqs.length ? [...new Set(reqs)].join(',') : 'none');
check('dark theme: button is not busy', await page.evaluate(() => !document.querySelector('[data-blender-theme]').hasAttribute('aria-busy')));
await wait(500);
await stage(page, 'dark-direct');
const dd = await stats(page);
check('dark theme: lit windows are visible', dd.warm > 0.0003, `warm ${dd.warm.toFixed(5)}`);
await clickTheme(page);
check('dark theme: toggling to light returns to day', await settleMix(page, 0, 5000));
await ctx3.close();

// ---- 4. reduced motion ----
const ctx4 = await browser.newContext({ viewport: { width: 1440, height: 820 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
page = await open(ctx4);
await wait(2600);
await clickTheme(page);
await wait(350);
check('reduced motion: the switch is instant', (await dbg(page)).mix === 1, `mix ${(await dbg(page)).mix}`);
await wait(500);
const ra = await page.locator('canvas[data-blender-canvas]').screenshot();
const rt = (await dbg(page)).time;
await wait(1500);
const rb = await page.locator('canvas[data-blender-canvas]').screenshot();
check('reduced motion: no blinking (frames identical, loop idle)', ra.equals(rb) && (await dbg(page)).time === rt);
await ctx4.close();

check('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(failed ? `${failed} check(s) FAILED` : 'all checks passed');
process.exit(failed ? 1 : 0);
