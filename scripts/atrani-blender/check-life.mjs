// Browser checks for the gulls, clouds and fireworks (Task 9).
// Needs a dev server: ATRANI_URL=http://localhost:4321 node scripts/atrani-blender/check-life.mjs [--quick]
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
  return { state: d.state, drawCalls: d.drawCalls, fps: d.fps, time: d.time, mix: d.mix, fw: d.fireworks && { active: d.fireworks.active, flash: d.fireworks.flash, bursts: d.fireworks.bursts } };
});

async function open(context, theme = 'light', size) {
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text().split('\n')[0]}`); });
  await page.addInitScript(t => { try { localStorage.setItem('atrani-theme', t); } catch {} }, theme);
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('[data-blender-viewport]')?.dataset.state === 'ready', null, { timeout: 60000 });
  await page.evaluate(() => document.querySelector('.model-stage').scrollIntoView({ block: 'center' }));
  await wait(1000);
  return page;
}
const waitTime = (page, t) => page.waitForFunction(t0 => window.__atraniBlender.time >= t0, t, { timeout: 20000 });
const stage = page => page.locator('.model-stage');
const status = page => page.evaluate(() => document.querySelector('[data-moment-status]')?.textContent ?? '');
async function raw(buf) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}
// Pixels that differ by more than 40 levels in some channel, inside a region (fractions).
function changed(a, b, [x0, y0, x1, y1]) {
  let n = 0;
  for (let y = Math.floor(y0 * a.h); y < Math.floor(y1 * a.h); y++) {
    for (let x = Math.floor(x0 * a.w); x < Math.floor(x1 * a.w); x++) {
      const i = (y * a.w + x) * 3;
      if (Math.abs(a.data[i] - b.data[i]) > 40 || Math.abs(a.data[i + 1] - b.data[i + 1]) > 40 || Math.abs(a.data[i + 2] - b.data[i + 2]) > 40) n++;
    }
  }
  return n;
}
function meanRegion(a, [x0, y0, x1, y1]) {
  let s = 0, n = 0;
  for (let y = Math.floor(y0 * a.h); y < Math.floor(y1 * a.h); y++) for (let x = Math.floor(x0 * a.w); x < Math.floor(x1 * a.w); x++) {
    const i = (y * a.w + x) * 3; s += a.data[i] + a.data[i + 1] + a.data[i + 2]; n += 3;
  }
  return s / n;
}

async function checkPlacement(page, tag) {
  const r = await page.evaluate(() => {
    const c = document.querySelector('canvas[data-blender-canvas]');
    const d = window.__atraniBlender;
    return { w: c.clientWidth, h: c.clientHeight, p: d.fireworks.bursts.map(b => d.project(b.x, b.y, b.z)) };
  });
  const rU = (0.13 * r.h) / r.w;
  const ok = r.p.length >= 5 && r.p.every(([u, v]) => v >= 0.12 && v <= 0.45 && u >= rU && u <= 1 - rU);
  check(`${tag}: ${r.p.length} burst centres in the sky band, inside the margins`, ok, r.p.map(([u, v]) => `${u.toFixed(2)},${v.toFixed(2)}`).join(' '));
}

// Launch with the button, grab a frame `at` scene seconds later. Returns the debug state and the picture.
async function volley(page, at, file) {
  const t0 = (await dbg(page)).time;
  await page.click('[data-moment="fireworks"]');
  await waitTime(page, t0 + at);
  const d = await dbg(page);
  const buf = await stage(page).screenshot({ path: file });
  return { d, buf, t0 };
}

// ---------------------------------------------------------------------------------------------
for (const [label, viewport, dpr] of [['wide', { width: 1440, height: 820 }, 1], ['phone', { width: 390, height: 844 }, 2]]) {
  if (quick && label === 'phone') continue;
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: dpr });
    const page = await open(context, theme);
    const tag = `${theme === 'dark' ? 'night' : 'day'} ${label}`;
    const start = await dbg(page);
    check(`${tag}: ready, draw calls <= 60`, start.state === 'ready' && start.drawCalls <= 60, `${start.drawCalls}`);
    check(`${tag}: button enabled`, await page.locator('[data-moment="fireworks"]').isEnabled());
    // Gulls and clouds are alive: two frames 1.2 s apart differ somewhere in the sky/hill area.
    if (label === 'wide' && theme === 'light') {
      const a = await raw(await stage(page).screenshot());
      await wait(1200);
      const b = await raw(await stage(page).screenshot({ path: `${shots}/task9-day-start-wide.png` }));
      check('gulls and clouds move', changed(a, b, [0, 0, 1, 0.8]) > 50, `${changed(a, b, [0, 0, 1, 0.8])} px`);
    }
    const before = await raw(await stage(page).screenshot());
    await wait(1000);
    const calm = await raw(await stage(page).screenshot());
    const noise = changed(before, calm, [0, 0, 1, 0.55]);
    const { d, buf } = await volley(page, theme === 'dark' ? 1.7 : 2.4, `${shots}/task9-${theme === 'dark' ? 'night' : 'day'}-${label}-burst.png`);
    check(`${tag}: volley active`, d.fw.active > 0, `${d.fw.active} particles`);
    check(`${tag}: status text set`, (await status(page)).length > 10, await status(page));
    const frame = await raw(buf);
    const diff = changed(calm, frame, [0, 0, 1, 0.65]);
    check(`${tag}: bursts visible in the upper area`, diff > noise + 400, `${diff} changed px vs ${noise} idle`);
    // Burst centres: in the sky band (upper 45 %), a burst radius (13 % of the height) from the edges.
    await checkPlacement(page, `${tag}, start view`);
    if (theme === 'dark') {
      // Water reflection and facade flash: a bright frame near the first burst vs the quiet one.
      const water = [0.45, 0.7, 1, 1];
      const town = [0.33, 0.35, 0.72, 0.75];
      check('night: water flash', meanRegion(frame, water) > meanRegion(calm, water) + 1.5, `${meanRegion(calm, water).toFixed(1)} -> ${meanRegion(frame, water).toFixed(1)}`);
      check('night: facade flash', meanRegion(frame, town) > meanRegion(calm, town) + 2, `${meanRegion(calm, town).toFixed(1)} -> ${meanRegion(frame, town).toFixed(1)}`);
      // fps during the volley
      const samples = [];
      await page.click('[data-moment="fireworks"]');
      for (let i = 0; i < 8; i++) { await wait(400); const s = await dbg(page); if (s.fw.active > 0) samples.push(s.fps); }
      const min = Math.min(...samples), avg = samples.reduce((x, y) => x + y, 0) / samples.length;
      check('night: fps >= 55 during a volley', samples.length > 4 && avg >= 55, `avg ${avg.toFixed(1)} min ${min.toFixed(1)} over ${samples.length}`);
      const dc = await dbg(page);
      check('night: draw calls during a volley', dc.drawCalls <= 60, `${dc.drawCalls}`);
    }
    // After the show everything is gone again.
    await waitTime(page, (await dbg(page)).time + 9);
    check(`${tag}: volley ends`, (await dbg(page)).fw.active === 0);
    if (theme === 'dark') {
      // After turning the town by +40 degrees the sky band follows the camera.
      await page.evaluate(() => window.__atraniBlender.setView(40, 13.38));
      await wait(700);
      await page.click('[data-moment="fireworks"]');
      await wait(300);
      await checkPlacement(page, `${tag}, azimuth +40`);
      await waitTime(page, (await dbg(page)).time + 9);
      await page.evaluate(() => window.__atraniBlender.setView(0, 13.38));
      await wait(700);
    }
    if (!quick && label === 'wide') {
      // Sequence for review: 6 frames 0.3 s apart from the first burst.
      await page.click('[data-moment="fireworks"]');
      const t0 = (await dbg(page)).time;
      for (let i = 0; i < 6; i++) {
        await waitTime(page, t0 + 1.0 + i * 0.3);
        await stage(page).screenshot({ path: `${shots}/task9b-${theme === 'dark' ? 'night' : 'day'}-seq-${i}.png` });
      }
    }
    await context.close();
  }
}

// Hidden tab: the clock stops, the particles do not jump when the tab returns.
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 820 } });
  const page = await open(context, 'dark');
  const t0 = (await dbg(page)).time;
  await page.click('[data-moment="fireworks"]');
  await waitTime(page, t0 + 1.9);
  const before = await dbg(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wait(quick ? 4000 : 20000);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wait(60);
  const after = await dbg(page);
  check('hidden tab: scene time advanced < 0.2 s over the gap', after.time - before.time < 0.2, `${(after.time - before.time).toFixed(2)} s`);
  check('hidden tab: particle count did not jump', Math.abs(after.fw.active - before.fw.active) < 500 && after.fw.active > 0, `${before.fw.active} -> ${after.fw.active}`);
  await context.close();
}

// Reduced motion: still gulls and clouds, one still burst for 1.5 s, no auto launch.
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 820 }, reducedMotion: 'reduce' });
  const page = await open(context, 'dark');
  const a = await raw(await stage(page).screenshot());
  await wait(1200);
  const b = await raw(await stage(page).screenshot());
  check('reduced motion: gulls and clouds stand still', changed(a, b, [0, 0, 1, 1]) < 30, `${changed(a, b, [0, 0, 1, 1])} px`);
  await page.click('[data-moment="fireworks"]');
  await wait(250);
  const d1 = await dbg(page);
  const f1 = await raw(await stage(page).screenshot({ path: `${shots}/task9-reduced-burst.png` }));
  await wait(500);
  const f2 = await raw(await stage(page).screenshot());
  check('reduced motion: a still burst appears', d1.fw.active > 0 && changed(a, f1, [0, 0, 1, 0.7]) > 200, `${d1.fw.active} particles`);
  check('reduced motion: the burst does not move', changed(f1, f2, [0, 0, 1, 0.7]) < 30, `${changed(f1, f2, [0, 0, 1, 0.7])} px`);
  check('reduced motion: status text set', (await status(page)).length > 10);
  await wait(1500);
  check('reduced motion: the burst is gone after 1.5 s', (await dbg(page)).fw.active === 0);
  await context.close();
}

check('no console errors or warnings', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
