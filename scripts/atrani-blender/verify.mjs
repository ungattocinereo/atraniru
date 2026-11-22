// Task 10 acceptance run for the Atrani Blender hero.
//
//   npm run build && npm run atrani-blender:verify
//
// Starts `astro preview` on a free port (the production build in dist/), opens
// /concept-atrani-blender in Playwright Chromium with GPU acceleration (ANGLE/Metal),
// and
//   - shoots 20 preview frames: docs/concepts/previews/atrani-blender/{theme}-{view}-{screen}.webp
//     theme day|night, view center|left|right|low|high, screen wide (1440x900) | phone (390x844);
//     the views are reached with the keyboard (arrows, Home) and the reset button;
//   - writes build/atrani-blender/measurements.json:
//     { fpsIdle, fpsFireworks, drawCalls, readyMs, transferBytes: { initial, night } }.
//
// Options: ATRANI_URL=http://localhost:4321 uses a running server instead of the preview
// (numbers are then not production numbers); --posters also writes the four posters to
// public/images/atrani-blender/ (wide 1440x820, phone 780x1100, day and night);
// --only-measure / --only-frames skip the other half; --only-posters does just the posters.
//
// Definitions
//   readyMs: from the moment the poster is on screen (its image loaded and first paint done)
//            to data-state="ready", no network throttling, cold cache.
//   transferBytes.initial: bytes over the network from navigation to "ready"; night: bytes
//            after "ready" until the night scene is shown after the first theme switch.
//            Responses are counted as production serves them: Caddy `precompressed br`
//            (html, css, js, svg, json, xml, woff, glb are Brotli'd by `npm run compress`),
//            everything else as is. The preview server does not compress, so the Brotli size
//            is computed here from the response body (quality 11, like the compress step).
//   fpsIdle: frame rate at the start view while the scene renders continuously but nothing
//            happens (pointer held on the canvas without moving: the loop runs at full rate).
//            At rest the page deliberately drops to ~30 fps (only the water moves).
//   fpsFireworks: frame rate at night during a volley (button).
//   drawCalls: the largest renderer.info.render.calls seen in the run (incl. a volley).
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import net from 'node:net';
import zlib from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PREVIEWS = resolve(ROOT, 'docs/concepts/previews/atrani-blender');
const POSTERS = resolve(ROOT, 'public/images/atrani-blender');
const MEASURE = resolve(ROOT, 'build/atrani-blender/measurements.json');
const argv = process.argv.slice(2);
const onlyPosters = argv.includes('--only-posters');
const wantFrames = !argv.includes('--only-measure') && !onlyPosters;
const wantMeasure = !argv.includes('--only-frames') && !onlyPosters;
const wantPosters = argv.includes('--posters') || onlyPosters;
const SCREENS = { wide: { width: 1440, height: 900, dpr: 1 }, phone: { width: 390, height: 844, dpr: 2 } };
const VIEWS = ['center', 'left', 'right', 'low', 'high'];
const COMPRESSED = /\.(html?|css|m?js|svg|json|xml|woff2?|glb)(\?|$)|\/[^./?]*(\?|$)/i;
const wait = ms => new Promise(r => setTimeout(r, ms));

function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.unref();
    s.on('error', rej);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
  });
}

async function startPreview() {
  if (process.env.ATRANI_URL) return { base: process.env.ATRANI_URL, stop: async () => {} };
  if (!existsSync(resolve(ROOT, 'dist/concept-atrani-blender/index.html')) && !existsSync(resolve(ROOT, 'dist/concept-atrani-blender.html')))
    throw new Error('dist/ has no /concept-atrani-blender: run `npm run build` (or `npx astro build`) first');
  const port = await freePort();
  const child = spawn('npx', ['astro', 'preview', '--port', String(port), '--host', '127.0.0.1'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  const base = `http://127.0.0.1:${port}`;
  const stop = async () => {
    // Astro 7 may detach the preview into a background server (non-interactive shells): stop that too.
    spawnSync('npx', ['astro', 'preview', 'stop'], { cwd: ROOT, stdio: 'ignore' });
    try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ }
    await wait(300);
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ }
  };
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`${base}/concept-atrani-blender`);
      if (r.ok) return { base, stop };
    } catch { /* not yet */ }
    if (child.exitCode !== null) break;
    await wait(250);
  }
  await stop();
  throw new Error(`astro preview did not start:\n${out}`);
}

const server = await startPreview();
// Never leave the preview server behind, whatever fails below.
process.on('uncaughtException', async e => { console.error(e); await server.stop(); process.exit(2); });
process.on('unhandledRejection', async e => { console.error(e); await server.stop(); process.exit(2); });
const url = `${server.base}/concept-atrani-blender`;
const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const errors = [];

async function open(screen, theme, { css, initScript } = {}) {
  const s = SCREENS[screen];
  const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr, isMobile: screen === 'phone', hasTouch: screen === 'phone' });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(t => { try { localStorage.setItem('atrani-theme', t); } catch { /* private */ } }, theme === 'night' ? 'dark' : 'light');
  if (initScript) await page.addInitScript(initScript);
  await page.goto(url);
  if (css) await page.addStyleTag({ content: css });
  await page.waitForFunction(() => document.querySelector('[data-blender-viewport]')?.dataset.state === 'ready', null, { timeout: 90000 });
  await page.waitForFunction(t => Math.abs((window.__atraniBlender.mix ?? 0) - t) < 1e-3, theme === 'night' ? 1 : 0, { timeout: 30000 });
  await wait(800);
  return { page, context };
}

const dbg = page => page.evaluate(() => {
  const d = window.__atraniBlender;
  return { az: d.azimuth, pol: d.polar, fps: d.fps, drawCalls: d.drawCalls, mix: d.mix, fw: d.fireworks ? d.fireworks.active : 0 };
});

async function settle(page) {
  let prev = await dbg(page);
  for (let i = 0; i < 60; i++) {
    await wait(150);
    const cur = await dbg(page);
    if (Math.abs(cur.az - prev.az) < 1e-4 && Math.abs(cur.pol - prev.pol) < 1e-4) return cur;
    prev = cur;
  }
  return prev;
}

// Views through the controls: Home / reset button for the centre, arrows held to the limits.
async function goView(page, view) {
  await page.locator('canvas[data-blender-canvas]').focus();
  await page.keyboard.press('Home');
  const reset = page.locator('.atrani-hero [data-reset]');
  if (await reset.isVisible()) await reset.click();
  await settle(page);
  const key = { left: 'ArrowLeft', right: 'ArrowRight', low: 'ArrowDown', high: 'ArrowUp' }[view];
  if (key) {
    await page.locator('canvas[data-blender-canvas]').focus();
    for (let i = 0; i < 30; i++) { await page.keyboard.press(key); await wait(25); }
  }
  return settle(page);
}

async function quiet(page) {
  // never shoot a frame with an automatic volley in the air
  for (let i = 0; i < 40 && (await dbg(page)).fw > 0; i++) await wait(250);
}

async function shoot(page, path, size) {
  // the keyboard focus ring of the canvas (outline inset 4 px) must not end up in the picture
  await page.evaluate(() => document.activeElement?.blur?.());
  await wait(100);
  const png = await page.locator('.atrani-hero .model').screenshot();
  let img = sharp(png);
  if (size) {
    // drop the stage's 1 px border lines so the poster is scene only
    const m = await sharp(png).metadata(), k = Math.ceil(2 * (m.width / size.width));
    img = sharp(await img.extract({ left: k, top: k, width: m.width - 2 * k, height: m.height - 2 * k }).png().toBuffer());
    // Posters: all four must fit 150 KB. A slight blur (they show for a fraction of a second,
    // under the loader) saves a third of the bytes at the same quality setting.
    img = img.resize(size.width, size.height, { fit: 'cover', position: 'centre' }).blur(0.6);
    await img.webp({ quality: 62, effort: 6, smartSubsample: true }).toFile(path);
    return;
  }
  await img.webp({ quality: 86, effort: 6 }).toFile(path);
}

let maxDraw = 0;
const views = {};
if (wantFrames) {
  await mkdir(PREVIEWS, { recursive: true });
  for (const screen of Object.keys(SCREENS)) {
    for (const theme of ['day', 'night']) {
      const { page, context } = await open(screen, theme);
      for (const view of VIEWS) {
        const v = await goView(page, view);
        await quiet(page);
        await wait(400);
        const name = `${theme}-${view}-${screen}`;
        await shoot(page, `${PREVIEWS}/${name}.webp`);
        const d = await dbg(page);
        maxDraw = Math.max(maxDraw, d.drawCalls);
        views[name] = { azimuth: +v.az.toFixed(2), polar: +v.pol.toFixed(2) };
        console.log(`frame ${name}: az ${v.az.toFixed(1)} pol ${v.pol.toFixed(1)} draw ${d.drawCalls}`);
      }
      await context.close();
    }
  }
  await contactSheets();
}

// One sheet per theme: the five wide frames in a column on the left, the five phone frames in a row on the right.
async function contactSheets() {
  const W = 720, PH = 300;
  for (const theme of ['day', 'night']) {
    const wide = await Promise.all(VIEWS.map(v => sharp(`${PREVIEWS}/${theme}-${v}-wide.webp`).resize({ width: W }).png().toBuffer({ resolveWithObject: true })));
    const phone = await Promise.all(VIEWS.map(v => sharp(`${PREVIEWS}/${theme}-${v}-phone.webp`).resize({ height: PH * 2 }).png().toBuffer({ resolveWithObject: true })));
    const wh = wide[0].info.height, pw = phone[0].info.width;
    const width = W + 16 + 3 * (pw + 8), height = Math.max(5 * (wh + 8), 2 * (PH * 2 + 8));
    const comp = [];
    wide.forEach((b, i) => comp.push({ input: b.data, left: 0, top: i * (wh + 8) }));
    phone.forEach((b, i) => comp.push({ input: b.data, left: W + 16 + (i % 3) * (pw + 8), top: Math.floor(i / 3) * (PH * 2 + 8) }));
    await sharp({ create: { width, height, channels: 3, background: theme === 'day' ? '#f6f4ee' : '#000a27' } })
      .composite(comp).webp({ quality: 80 }).toFile(`${PREVIEWS}/sheet-${theme}.webp`);
  }
}
if (argv.includes('--sheets')) await contactSheets();

if (wantPosters) {
  await mkdir(POSTERS, { recursive: true });
  for (const theme of ['day', 'night']) {
    // wide: a 1440 x 1000 window gives the 1440 x 820 stage
    {
      const { page, context } = await openSized({ width: 1440, height: 1000, dpr: 1 }, theme, '.atrani-hero .model{height:820px !important} .atrani-hero .view-controls{visibility:hidden !important}');
      await goView(page, 'center'); await quiet(page); await wait(400);
      await shoot(page, `${POSTERS}/poster-${theme}.webp`, { width: 1440, height: 820 });
      await context.close();
    }
    // phone: a 390 x 550 stage at DPR 2 = 780 x 1100
    {
      const { page, context } = await openSized({ width: 390, height: 844, dpr: 2, mobile: true }, theme, '.atrani-hero .model{height:550px !important} .atrani-hero .view-controls{visibility:hidden !important}');
      await goView(page, 'center'); await quiet(page); await wait(400);
      await shoot(page, `${POSTERS}/poster-${theme}-mobile.webp`, { width: 780, height: 1100 });
      await context.close();
    }
  }
}

async function openSized(s, theme, css) {
  const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr, isMobile: !!s.mobile, hasTouch: !!s.mobile });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(([t, c]) => {
    try { localStorage.setItem('atrani-theme', t); } catch { /* private */ }
    // the stage size must be right before the scene measures it
    document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = c; document.head.append(st); });
  }, [theme === 'night' ? 'dark' : 'light', css]);
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('[data-blender-viewport]')?.dataset.state === 'ready', null, { timeout: 90000 });
  await page.waitForFunction(t => Math.abs((window.__atraniBlender.mix ?? 0) - t) < 1e-3, theme === 'night' ? 1 : 0, { timeout: 30000 });
  await wait(800);
  return { page, context };
}

let measurements;
if (wantMeasure) {
  // ---- cold load, wide, day: readyMs and the transfer of the initial load and of night ----
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => {
    try { localStorage.setItem('atrani-theme', 'light'); } catch { /* private */ }
    window.__verify = { readyAt: 0, posterAt: 0 };
    const watch = () => {
      const vp = document.querySelector('[data-blender-viewport]');
      if (!vp) { requestAnimationFrame(watch); return; }
      new MutationObserver(() => {
        if (vp.dataset.state === 'ready' && !window.__verify.readyAt) window.__verify.readyAt = performance.now();
      }).observe(vp, { attributes: true, attributeFilter: ['data-state'] });
    };
    watch();
  });
  const responses = [];
  let phase = 'initial';
  page.on('response', async r => {
    const entry = { url: r.url(), phase, bytes: 0 };
    responses.push(entry);
    try {
      const body = await r.body();
      const compressible = COMPRESSED.test(new URL(r.url()).pathname) && !/\.(webp|png|jpe?g|avif|mp4)$/i.test(r.url());
      entry.bytes = compressible && body.length > 256
        ? zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } }).length
        : body.length;
      entry.raw = body.length;
    } catch { /* redirects have no body */ }
  });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('[data-blender-viewport]')?.dataset.state === 'ready', null, { timeout: 90000 });
  phase = 'after-ready';
  const timing = await page.evaluate(() => {
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
    const poster = performance.getEntriesByType('resource').find(e => /poster-day\.webp/.test(e.name));
    return { readyAt: window.__verify.readyAt, fcp, posterEnd: poster ? poster.responseEnd : 0 };
  });
  const posterShown = Math.max(timing.fcp, timing.posterEnd);
  const readyMs = Math.round(timing.readyAt - posterShown);
  await wait(300);
  phase = 'night';
  await page.locator('.atrani-hero [data-blender-theme]').click();
  await page.waitForFunction(() => window.__atraniBlender.mix === 1, null, { timeout: 30000 });
  await wait(500);
  // The night atlas is fetched in idle time (possibly before "ready" on a slow start): the
  // night set is every light-night-* response plus whatever else came after "ready";
  // the initial set is everything before "ready" except the night atlas.
  const isNight = e => /light-night-/.test(e.url);
  const initial = responses.filter(e => e.phase === 'initial' && !isNight(e)).reduce((s, e) => s + e.bytes, 0);
  const night = responses.filter(e => isNight(e) || e.phase !== 'initial').reduce((s, e) => s + e.bytes, 0);

  // ---- fps: day, start view, pointer held (full-rate loop, nothing moving) ----
  await page.locator('.atrani-hero [data-blender-theme]').click();
  await page.waitForFunction(() => window.__atraniBlender.mix === 0, null, { timeout: 30000 });
  const box = await page.locator('canvas[data-blender-canvas]').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await wait(1200);
  const idle = [];
  for (let i = 0; i < 12; i++) { await wait(250); const d = await dbg(page); idle.push(d.fps); maxDraw = Math.max(maxDraw, d.drawCalls); }
  await page.mouse.up();
  const fpsIdle = idle.reduce((a, b) => a + b, 0) / idle.length;

  // ---- fps: night volley ----
  await page.locator('.atrani-hero [data-blender-theme]').click();
  await page.waitForFunction(() => window.__atraniBlender.mix === 1, null, { timeout: 30000 });
  await quiet(page);
  await page.locator('.atrani-hero [data-moment="fireworks"]').click();
  await wait(700);
  const fw = [];
  for (let i = 0; i < 16; i++) {
    await wait(250);
    const d = await dbg(page);
    maxDraw = Math.max(maxDraw, d.drawCalls);
    if (d.fw > 0) fw.push(d.fps);
  }
  const fpsFireworks = fw.length ? fw.reduce((a, b) => a + b, 0) / fw.length : 0;
  await context.close();

  measurements = {
    fpsIdle: +fpsIdle.toFixed(1),
    fpsFireworks: +fpsFireworks.toFixed(1),
    drawCalls: maxDraw,
    readyMs,
    transferBytes: { initial, night },
    detail: {
      server: process.env.ATRANI_URL ? 'dev server (ATRANI_URL)' : 'astro preview of dist/',
      posterShownMs: Math.round(posterShown), readyAtMs: Math.round(timing.readyAt),
      fpsSamples: { idle: idle.map(v => +v.toFixed(1)), fireworks: fw.map(v => +v.toFixed(1)) },
      transferModel: 'Brotli q11 for html/css/js/svg/json/xml/woff/glb (Caddy precompressed br), raw for images',
      responses: responses.filter(e => e.bytes > 20000).map(e => ({ url: new URL(e.url).pathname, phase: e.phase, bytes: e.bytes, raw: e.raw })),
      views,
      gpu: await browser.version(),
    },
  };
  await mkdir(dirname(MEASURE), { recursive: true });
  await writeFile(MEASURE, JSON.stringify(measurements, null, 2) + '\n');
  console.log(JSON.stringify({ ...measurements, detail: undefined }, null, 2));
}

await browser.close();
await server.stop();
if (errors.length) {
  console.log(`page errors (${errors.length}):\n  ${[...new Set(errors)].slice(0, 10).join('\n  ')}`);
}
process.exit(errors.length ? 1 : 0);
