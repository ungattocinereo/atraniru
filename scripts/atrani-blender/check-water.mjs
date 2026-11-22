// Browser checks and screenshots for the sea, the soft scene edge and the boats (Task 7).
// Needs a dev server: ATRANI_URL=http://localhost:4321 node scripts/atrani-blender/check-water.mjs [--quick]
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const base = process.env.ATRANI_URL || 'http://localhost:4321';
const url = `${base}/concept-atrani-blender`;
const shots = 'build/atrani-blender/shots';
const quick = process.argv.includes('--quick');
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
let failed = 0;
const errors = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failed++;
};
const wait = ms => new Promise(r => setTimeout(r, ms));
const dbg = page => page.evaluate(() => {
  const d = window.__atraniBlender;
  return { state: d.state, drawCalls: d.drawCalls, fps: d.fps, time: d.time, mix: d.mix, az: d.azimuth, pol: d.polar, boats: d.boats, shore: d.shore };
});

async function open(context, theme) {
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  if (theme) await page.addInitScript(t => { try { localStorage.setItem('atrani-theme', t); } catch {} }, theme);
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('[data-blender-viewport]')?.dataset.state === 'ready', null, { timeout: 60000 });
  await page.evaluate(() => document.querySelector('.model-stage').scrollIntoView({ block: 'center' }));
  await wait(800);
  return page;
}

async function setTheme(page, theme) {
  await page.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
  await page.waitForFunction(t => window.__atraniBlender.mix === (t === 'dark' ? 1 : 0), theme, { timeout: 20000 });
  await wait(300);
}

const views = quick
  ? [['start', null, null], ['az-35', -35, null], ['az+55', 55, null]]
  : [['start', null, null], ['az-35', -35, null], ['az+55', 55, null], ['el8', 0, 8], ['el45', 0, 45], ['az-45', -45, null], ['az+65', 65, null]];

for (const [size, vp, scale] of [['wide', { width: 1440, height: 820 }, 1], ['phone', { width: 390, height: 844 }, 2]]) {
  const context = await browser.newContext({ viewport: vp, deviceScaleFactor: scale });
  const page = await open(context, 'light');
  const start = await dbg(page);
  if (size === 'wide') {
    check('ready with the sea', start.state === 'ready');
    check('draw calls <= 60', start.drawCalls <= 60, `${start.drawCalls}`);
    console.log('shore map', JSON.stringify(start.shore), 'boats', JSON.stringify(start.boats));
  }
  for (const theme of ['day', 'night']) {
    if (theme === 'night') await setTheme(page, 'dark');
    for (const [name, az, pol] of views) {
      await page.evaluate(([a, p]) => {
        const d = window.__atraniBlender;
        d.setView(a ?? 0, p ?? d.startPolar ?? 13.38);
      }, [az, pol]);
      await wait(350);
      await page.locator('.model-stage').screenshot({ path: `${shots}/task7-${size}-${theme}-${name}.png` });
    }
    await page.evaluate(() => window.__atraniBlender.setView(0, 13.38));
  }
  if (size === 'wide') {
    // Idle in the day: the water keeps the loop at the low rate (about 30 fps), not 60.
    await setTheme(page, 'light');
    await wait(1500);
    const t0 = (await dbg(page)).time;
    await wait(2000);
    const idle = await dbg(page);
    check('idle: water animates', idle.time > t0 + 1.5, `time +${(idle.time - t0).toFixed(2)}`);
    check('idle: low rate (fps 24-40)', idle.fps > 24 && idle.fps < 40, `${idle.fps.toFixed(1)} fps`);
    // Burst of 10 frames 0.5 s apart for the motion review.
    // Slow and broad = small mean change, and almost no pixel jumps by more than 24 levels
    // in half a second (sparkle or flicker would show up there).
    if (!quick) {
      // Task 8: the sun band sweeps the town and the bay and legitimately changes a lot in 0.5 s;
      // this burst measures the water alone, so the band is pinned off stage (check-glint.mjs has the
      // glint's own frame-to-frame flicker check).
      // Task 10: the closer framing makes the gulls big enough to dominate this count (their wing
      // beats are meant to be seen); they are shrunk away for the burst, as the band is pinned.
      await page.evaluate(() => { window.__atraniBlender.setGlint?.(-1); window.__atraniBlender.gullScale?.(1e-4); });
      await wait(200);
      const frames = [];
      for (let i = 0; i < 10; i++) {
        const path = `${shots}/task7-burst-${String(i).padStart(2, '0')}.png`;
        await page.locator('.model-stage').screenshot({ path });
        frames.push(await sharp(path).raw().toBuffer({ resolveWithObject: true }));
        await wait(500);
      }
      let worstMean = 0, worstJump = 0;
      for (let i = 1; i < frames.length; i++) {
        const a = frames[i - 1].data, b = frames[i].data, ch = frames[i].info.channels;
        let sum = 0, jumps = 0, n = 0;
        for (let k = 0; k < a.length; k += ch) {
          const d = (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2])) / 3;
          sum += d; n++; if (d > 24) jumps++;
        }
        worstMean = Math.max(worstMean, sum / n);
        worstJump = Math.max(worstJump, jumps / n);
      }
      check('burst: water moves', worstMean > 0.02, `worst mean change ${worstMean.toFixed(3)}`);
      check('burst: slow and broad, no flicker (< 0.3 % of pixels jump > 24 levels per 0.5 s)', worstJump < 0.003, `${(100 * worstJump).toFixed(3)} %`);
      await page.evaluate(() => { window.__atraniBlender.setGlint?.(null); window.__atraniBlender.gullScale?.(1); });
    }
  }
  await context.close();
}

// Reduced motion: the water and the boats stand still, the loop idles.
const calm = await browser.newContext({ viewport: { width: 1440, height: 820 }, reducedMotion: 'reduce' });
const page = await open(calm, 'light');
await wait(1000);
const ra = await page.locator('canvas[data-blender-canvas]').screenshot();
const rt = (await dbg(page)).time;
await wait(2000);
const rb = await page.locator('canvas[data-blender-canvas]').screenshot();
check('reduced motion: static water (frames identical, loop idle)', ra.equals(rb) && (await dbg(page)).time === rt);
await calm.close();

check('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log('all checks passed');
