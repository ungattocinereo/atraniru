// Browser checks and screenshots for the sun glint (Task 8).
// Needs a dev server: ATRANI_URL=http://localhost:4321 node scripts/atrani-blender/check-glint.mjs [--quick]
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
  return { state: d.state, drawCalls: d.drawCalls, fps: d.fps, time: d.time, mix: d.mix, az: d.azimuth, glint: d.glint };
});
const HERO_POLAR = 13.38;

async function open(context, theme = 'light') {
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
  await page.addInitScript(t => { try { localStorage.setItem('atrani-theme', t); } catch {} }, theme);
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

const stage = page => page.locator('.model-stage');
async function grey(buf) {
  const { data, info } = await sharp(buf).removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}
// Mean grey level in a rectangle given as fractions of the image.
function regionMean(img, [x0, y0, x1, y1]) {
  let s = 0, n = 0;
  for (let y = Math.floor(y0 * img.h); y < Math.floor(y1 * img.h); y++) {
    for (let x = Math.floor(x0 * img.w); x < Math.floor(x1 * img.w); x++) { s += img.data[y * img.w + x]; n++; }
  }
  return s / n;
}
function meanAbsDiff(a, b) {
  let s = 0;
  for (let i = 0; i < a.data.length; i++) s += Math.abs(a.data[i] - b.data[i]);
  return s / a.data.length;
}
// Crop of the stage (fractions), scaled up 2x for review.
async function crop(buf, [x0, y0, x1, y1], path) {
  const m = await sharp(buf).metadata();
  const left = Math.round(x0 * m.width), top = Math.round(y0 * m.height);
  const width = Math.round((x1 - x0) * m.width), height = Math.round((y1 - y0) * m.height);
  await sharp(buf).extract({ left, top, width, height }).resize(width * 2, height * 2, { kernel: 'nearest' }).toFile(path);
}

// Flicker probe: grab 20 consecutive rendered frames from the canvas (in the page, after each
// render) and count pixels whose brightness jumps more than 24 levels between adjacent frames.
async function flicker(page, frames = 20) {
  return page.evaluate(async n => {
    const src = document.querySelector('canvas[data-blender-canvas]');
    const w = src.width, h = src.height;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    let prev = null, lastT = window.__atraniBlender.time, got = 0, worst = 0, sum = 0, blank = 0;
    const times = [];
    await new Promise(resolve => {
      const step = () => {
        const t = window.__atraniBlender.time;
        if (t !== lastT) {
          lastT = t;
          g.clearRect(0, 0, w, h);
          g.drawImage(src, 0, 0);
          const d = g.getImageData(0, 0, w, h).data;
          const l = new Uint8ClampedArray(w * h);
          let alpha = 0;
          for (let i = 0, j = 0; j < l.length; i += 4, j++) { l[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; alpha += d[i + 3]; }
          if (alpha === 0) blank++;
          if (prev) {
            let jumps = 0;
            for (let j = 0; j < l.length; j++) if (Math.abs(l[j] - prev[j]) > 24) jumps++;
            const f = jumps / l.length;
            worst = Math.max(worst, f); sum += f;
          }
          prev = l; got++; times.push(t);
        }
        if (got >= n) resolve(); else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    return { frames: got, worst, mean: sum / (got - 1), blank, span: times[times.length - 1] - times[0] };
  }, frames);
}

// ---------------------------------------------------------------------------------------------
// Day, normal motion, 1440 x 820.
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 820 } });
  const page = await open(context);
  const start = await dbg(page);
  check('ready', start.state === 'ready');
  check('draw calls <= 60', start.drawCalls <= 60, `${start.drawCalls}`);
  check('glint on by day', start.glint && start.glint.strength >= 0 && start.mix === 0);

  // 8 frames 2 s apart at the start view.
  const positions = [];
  for (let i = 0; i < (quick ? 3 : 8); i++) {
    const d = await dbg(page);
    positions.push(d.glint.pos);
    await stage(page).screenshot({ path: `${shots}/task8-start-${i}.png` });
    await wait(2000);
  }
  console.log('band positions at 2 s steps:', positions.map(p => p.toFixed(2)).join(' '));
  check('band moves with time', Math.max(...positions) - Math.min(...positions) > 0.8);

  // Idle cadence: the band (with the sea) keeps the loop at the low rate.
  await wait(1200);
  const idle = await dbg(page);
  check('idle at the low rate (fps 24-40)', idle.fps > 24 && idle.fps < 40, `${idle.fps.toFixed(1)} fps`);

  // Flicker at rest while the band crosses the town (window catches and all).
  await page.waitForFunction(() => {
    const g = window.__atraniBlender.glint;
    return g && g.pos > -0.55 && g.pos < -0.35;
  }, null, { timeout: 20000 });
  const f = await flicker(page, 20);
  console.log('flicker', JSON.stringify(f));
  check('flicker: 20 frames captured, none blank', f.frames === 20 && f.blank === 0);
  check('flicker: < 0.3 % of pixels jump > 24 levels between adjacent frames', f.worst < 0.003,
    `worst ${(100 * f.worst).toFixed(3)} %, mean ${(100 * f.mean).toFixed(3)} % over ${f.span.toFixed(2)} s`);

  // Turning from -30 to +50 while the band runs.
  for (const az of quick ? [-30, 50] : [-30, -10, 10, 30, 50]) {
    await page.evaluate(a => window.__atraniBlender.setView(a, 13.38), az);
    await wait(400);
    await stage(page).screenshot({ path: `${shots}/task8-orbit-${az >= 0 ? '+' : ''}${az}.png` });
  }
  await page.evaluate(() => window.__atraniBlender.setView(0, 13.38));
  await context.close();
}

// ---------------------------------------------------------------------------------------------
// Reduced motion: time stands still, so the band can be measured on frozen frames.
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 820 }, reducedMotion: 'reduce' });
  const page = await open(context);
  const pin = async p => { await page.evaluate(v => window.__atraniBlender.setGlint(v), p); await wait(250); return stage(page).screenshot(); };

  // Static: the band only depends on the turn.
  await page.evaluate(() => window.__atraniBlender.setGlint(null));
  await wait(300);
  const s0 = await dbg(page);
  const a = await stage(page).screenshot();
  await wait(3000);
  const s1 = await dbg(page);
  const b = await stage(page).screenshot();
  check('reduced motion: band still (frames identical, position unchanged)', a.equals(b) && s0.glint.pos === s1.glint.pos,
    `pos ${s0.glint.pos.toFixed(3)}`);

  // Present by day: luminance of the mid-town region with the band on it vs. the same region with
  // the band elsewhere (on the water). Fix round 1: at least +12 %.
  const town = [0.47, 0.3, 0.59, 0.65];
  const elsewhere = await grey(await pin(0.62));
  const on = await grey(await pin(0));
  const gain = regionMean(on, town) / regionMean(elsewhere, town) - 1;
  check('band present by day (luminance gain >= 12 % where it is)', gain >= 0.12, `+${(100 * gain).toFixed(1)} %`);
  const left = [0.33, 0.25, 0.52, 0.75], right = [0.58, 0.35, 0.76, 0.75];
  const atLeft = await grey(await pin(-0.45)), atRight = await grey(await pin(0.45));
  const dl = regionMean(atLeft, left) - regionMean(atRight, left);
  const dr = regionMean(atRight, right) - regionMean(atLeft, right);
  check('two phases differ where the band is (left/right of the town)', dl > 2 && dr > 2, `left +${dl.toFixed(2)}, right +${dr.toFixed(2)}`);

  // The turn moves it: same camera, band position with the azimuth term vs. without.
  await page.evaluate(() => window.__atraniBlender.setGlint(null));
  await page.evaluate(() => window.__atraniBlender.setView(-30, 13.38));
  await wait(400);
  const pMinus = (await dbg(page)).glint.pos;
  await page.evaluate(() => window.__atraniBlender.setView(30, 13.38));
  await wait(400);
  const pPlus = (await dbg(page)).glint.pos;
  const turned = await grey(await stage(page).screenshot());
  await page.evaluate(() => window.__atraniBlender.setView(0, 13.38));
  await wait(400);
  const p0 = (await dbg(page)).glint.pos;
  await page.evaluate(() => window.__atraniBlender.setView(30, 13.38));
  const unshifted = await grey(await pin(p0));
  const shiftDiff = meanAbsDiff(turned, unshifted);
  check('turning shifts the band (position -30 vs +30)', Math.abs(pPlus - pMinus) > 0.2, `${pMinus.toFixed(3)} -> ${pPlus.toFixed(3)}`);
  check('turning shifts the band (visible at a fixed view)', shiftDiff > 0.3, `mean change ${shiftDiff.toFixed(2)} levels`);
  // Turning with time frozen: only the turn moves the band ("a highlight on a glossy object").
  await page.evaluate(() => window.__atraniBlender.setGlint(null));
  for (const az of quick ? [-30, 50] : [-30, -10, 10, 30, 50]) {
    await page.evaluate(a => window.__atraniBlender.setView(a, 13.38), az);
    await wait(350);
    await stage(page).screenshot({ path: `${shots}/task8-turn-still-${az >= 0 ? '+' : ''}${az}.png` });
  }
  await page.evaluate(() => window.__atraniBlender.setView(0, 13.38));
  await wait(300);

  // Close crops while the band passes: church, dome and bell tower; waterfront windows.
  const church = [0.6, 0.42, 0.78, 0.76], front = [0.36, 0.5, 0.64, 0.8];
  const seq = quick ? [-0.2, 0.3] : [-0.6, -0.3, 0, 0.15, 0.3, 0.45, 0.6];
  for (const p of seq) {
    const buf = await pin(p);
    await crop(buf, church, `${shots}/task8-church-${p}.png`);
    await crop(buf, front, `${shots}/task8-waterfront-${p}.png`);
  }
  // Night: no band at all (pinned on the town or off, the frames are the same), only the moon path.
  await setTheme(page, 'dark');
  const n0 = await pin(0), n1 = await pin(-1);
  const nd = meanAbsDiff(await grey(n0), await grey(n1));
  check('no sun band at night', nd < 0.01 && (await dbg(page)).glint.strength === 0, `mean change ${nd.toFixed(4)}`);
  await page.evaluate(() => window.__atraniBlender.setGlint(null));
  await context.close();
}

// ---------------------------------------------------------------------------------------------
// Night frame and phone frame (normal motion).
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 820 } });
  const page = await open(context, 'dark');
  await wait(500);
  await stage(page).screenshot({ path: `${shots}/task8-night.png` });
  // The moon path does not move with time.
  await page.evaluate(() => window.__atraniBlender.setView(0, 13.38));
  await context.close();
}
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await open(context);
  await page.waitForFunction(() => Math.abs(window.__atraniBlender.glint.pos) < 0.2, null, { timeout: 20000 });
  await stage(page).screenshot({ path: `${shots}/task8-phone.png` });
  await context.close();
}

check('no console or page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log('all checks passed');
