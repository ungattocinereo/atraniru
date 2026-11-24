// Task 10 acceptance run for the Atrani Blender hero.
//
//   npm run build && npm run atrani-blender:verify
//
// Starts `astro preview` on a free port (the production build in dist/), opens
// /concept-atrani-blender in Playwright Chromium with GPU acceleration (ANGLE/Metal),
// and
//   - shoots 20 preview frames: docs/concepts/previews/atrani-blender/{theme}-{view}-{screen}.webp
//     theme day|night, view center|left|right|low|high|zoom16|zoom24, screen wide (1440x900) | phone (390x844);
//     round 3: the camera is held at the start pose (window.__atraniHoldCamera, the default travel would move it) and
//     the views are set through the debug hooks: center = the exact start pose, left / right = the azimuth limits,
//     low / high = the elevation limits, zoom16 / zoom24 = zoom levels 2 and 3 at the centre of the town;
//   - writes build/atrani-blender/measurements.json:
//     { fpsIdle, fpsFireworks, drawCalls, readyMs, transferBytes: { initial, night } }.
//
// Options: ATRANI_URL=http://localhost:4321 uses a running server instead of the preview
// (numbers are then not production numbers); --posters also writes the four posters to
// public/images/atrani-blender/ (wide 1440x800 = the 1440x820-viewport stage, phone 780x858 = the 390x429 stage at
// DPR 2, day and night): the exact first ready frame (start pose, camera held, life at its start), AVIF at the
// highest tested quality at which the four fit 150 KB;
// --only-measure / --only-frames skip the other half; --only-posters does just the posters.
// --round4 NAME captures the audit matrix from an existing build in PREVIEWS/NAME.
// Reuse --round4 round4-baseline for the original build or a fresh name for any later build.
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
//   fpsIdle: frame rate by day at the start of the page's own default travel: the camera is not held and the
//            travel runs (continuous rendering at the full rate), no interaction; measured 12 times 250 ms apart
//            once the travel is running. With the camera held / at rest the page drops to ~30 fps (only the water moves).
//   fpsFireworks: frame rate at night during a volley (button).
//   drawCalls: the largest renderer.info.render.calls seen in the run (incl. a volley).
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import net from 'node:net';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { captureRound4, SCENE_SCREENSHOT_STYLE } from './verify-round4.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PREVIEWS = resolve(ROOT, 'docs/concepts/previews/atrani-blender');
const POSTERS = resolve(ROOT, process.env.ATRANI_POSTER_DIR || 'public/images/atrani-blender');
const MEASURE = resolve(ROOT, process.env.ATRANI_MEASURE_FILE || 'build/atrani-blender/measurements.json');
const argv = process.argv.slice(2);
const round4Flag = argv.indexOf('--round4');
const round4 = round4Flag === -1 ? null : argv[round4Flag + 1];
if (round4Flag !== -1 && !/^round4-[a-z0-9-]+$/.test(round4 ?? ''))
  throw new Error('--round4 requires a folder name such as round4-baseline');
const onlyPosters = argv.includes('--only-posters');
const wantFrames = !round4 && !argv.includes('--only-measure') && !onlyPosters;
const wantMeasure = !round4 && !argv.includes('--only-frames') && !onlyPosters;
const wantPosters = argv.includes('--posters') || onlyPosters;
const SCREENS = { wide: { width: 1440, height: round4 ? 820 : 900, dpr: 1 }, phone: { width: 390, height: 844, dpr: 2 } };
const VIEWS = ['center', 'left', 'right', 'low', 'high', 'zoom16', 'zoom24'];
const COMPRESSED = /\.(html?|css|m?js|svg|json|xml|woff2?|glb)(\?|$)|\/[^./?]*(\?|$)/i;
const brotli = promisify(zlib.brotliCompress);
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
  const child = spawn('npx', ['astro', 'preview', '--ignore-lock', '--port', String(port), '--host', '127.0.0.1'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  const base = `http://127.0.0.1:${port}`;
  const stop = async () => {
    // The foreground preview has its own process group. Leave other previews running.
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

async function keepRequestsLocal(context) {
  await context.route('**/*', route =>
    new URL(route.request().url()).origin === new URL(url).origin ? route.continue() : route.abort());
}

function recordPageErrors(page) {
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    // The request interceptor intentionally blocks third-party resource loads.
    if (m.type() === 'error' && !/net::ERR_FAILED/.test(m.text())) errors.push(m.text());
  });
}

async function open(screen, theme, { css, initScript } = {}) {
  const s = SCREENS[screen];
  const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr, isMobile: screen === 'phone', hasTouch: screen === 'phone' });
  await keepRequestsLocal(context);
  const page = await context.newPage();
  recordPageErrors(page);
  await page.addInitScript(t => { try { localStorage.setItem('atrani-theme', t); } catch { /* private */ } window.__atraniHoldCamera = true; }, theme === 'night' ? 'dark' : 'light');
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

// Views through the debug hooks (camera held at the start pose): the start pose, the azimuth and elevation
// limits, and two zoom levels at the centre of the town.
async function goView(page, view) {
  await page.evaluate(async view => {
    const d = window.__atraniBlender, L = d.limits;
    d.holdCamera(true); // snaps to the start pose and zoom level 1
    const p0 = d.startPolar;
    if (view === 'left') d.setView(L.azimuthDeg[0], p0);
    else if (view === 'right') d.setView(L.azimuthDeg[1], p0);
    else if (view === 'low') d.setView(0, L.polarDeg[0]);
    else if (view === 'high') d.setView(0, L.polarDeg[1]);
    else if (view === 'zoom16' || view === 'zoom24') { d.cam.setZoom(view === 'zoom16' ? 1 : 2); d.cam.setPan(-0.04); }
  }, view);
  await wait(500);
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
  const png = await page.locator('.atrani-hero .model').screenshot({ style: SCENE_SCREENSHOT_STYLE });
  const img = sharp(png);
  if (size) {
    const { width, height } = await img.metadata();
    if (width !== size.width || height !== size.height) {
      throw new Error(`Poster frame size for ${path}: ${width}×${height}, expected ${size.width}×${size.height}`);
    }
    posterFrames.push({ path, png });
    return;
  }
  await img.webp({ quality: 86, effort: 6 }).toFile(path);
}

let maxDraw = 0;
if (round4) {
  await captureRound4({ destination: resolve(PREVIEWS, round4), screens: SCREENS, open, quiet });
}

const views = {};
const posterFrames = [];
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

// One sheet per theme: the wide frames in a column on the left, the phone frames in a grid on the right.
async function contactSheets() {
  const W = 720, PH = 300;
  for (const theme of ['day', 'night']) {
    const wide = await Promise.all(VIEWS.map(v => sharp(`${PREVIEWS}/${theme}-${v}-wide.webp`).resize({ width: W }).png().toBuffer({ resolveWithObject: true })));
    const phone = await Promise.all(VIEWS.map(v => sharp(`${PREVIEWS}/${theme}-${v}-phone.webp`).resize({ height: PH * 2 }).png().toBuffer({ resolveWithObject: true })));
    const wh = wide[0].info.height, pw = phone[0].info.width;
    const rows = Math.ceil(VIEWS.length / 3);
    const width = W + 16 + 3 * (pw + 8), height = Math.max(VIEWS.length * (wh + 8), rows * (PH * 2 + 8));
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
    // Capture the same 9:5 stage the live desktop hero renders.
    {
      const { page, context } = await openSized({ width: 1440, height: 820, dpr: 1 }, theme, '.atrani-hero .view-controls{visibility:hidden !important}');
      await shoot(page, `${POSTERS}/poster-${theme}.avif`, { width: 1440, height: 800 });
      await context.close();
    }
    // phone: a 390 x 429 stage at DPR 2 = 780 x 858
    {
      const { page, context } = await openSized({ width: 390, height: 844, dpr: 2, mobile: true }, theme, '.atrani-hero .view-controls{visibility:hidden !important}');
      await shoot(page, `${POSTERS}/poster-${theme}-mobile.avif`, { width: 780, height: 858 });
      await context.close();
    }
  }
  // Keep all four unblurred and select the highest tested AVIF quality under the byte cap.
  let chosen = 0, total = 0;
  for (let q = 52; q >= 20; q -= 2) {
    const bufs = await Promise.all(posterFrames.map(f => sharp(f.png).avif({ quality: q, effort: 5 }).toBuffer()));
    total = bufs.reduce((t, b) => t + b.length, 0);
    if (total <= 150_000) { chosen = q; await Promise.all(bufs.map((b, i) => writeFile(posterFrames[i].path, b))); break; }
  }
  if (!chosen) throw new Error('Posters exceed the 150 KB budget');
  console.log(`posters: AVIF quality ${chosen}, ${total} bytes in all`);
}

async function openSized(s, theme, css) {
  const context = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr, isMobile: !!s.mobile, hasTouch: !!s.mobile });
  await keepRequestsLocal(context);
  const page = await context.newPage();
  recordPageErrors(page);
  await page.addInitScript(([t, c]) => {
    try { localStorage.setItem('atrani-theme', t); } catch { /* private */ }
    window.__atraniHoldCamera = true; // the first ready frame is the start pose
    // the stage size must be right before the scene measures it
    document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = c; document.head.append(st); });
  }, [theme === 'night' ? 'dark' : 'light', css]);
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('[data-blender-viewport]')?.dataset.state === 'ready', null, { timeout: 90000 });
  await page.waitForFunction(t => Math.abs((window.__atraniBlender.mix ?? 0) - t) < 1e-3, theme === 'night' ? 1 : 0, { timeout: 30000 });
  // a poster is the first ready frame, life at its start: only the loader fade (0.5 s) is waited out
  await wait(650);
  return { page, context };
}

let measurements;
if (wantMeasure) {
  // ---- cold load, wide, day: readyMs and the transfer of the initial load and of night ----
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await keepRequestsLocal(context);
  const page = await context.newPage();
  recordPageErrors(page);
  await page.addInitScript(() => {
    try { localStorage.setItem('atrani-theme', 'light'); } catch { /* private */ }
    // Count actual WebGL draws, including nested reflection passes that can reset
    // renderer.info before its counters reach the main render loop.
    window.__verify = { readyAt: 0, drawPeak: 0, countedFrames: 0, samplePhase: null, frameIntervals: {travel: [], volley: []} };
    let draws = 0;
    const gl = window.WebGL2RenderingContext?.prototype;
    if (gl) {
      for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
        const original = gl[name];
        if (!original) continue;
        gl[name] = function (...args) {
          if (this.canvas.hasAttribute?.('data-blender-canvas')) draws++;
          return original.apply(this, args);
        };
      }
      let previousTime = 0, previousPhase = null;
      const countFrame = time => {
        if (draws) {
          window.__verify.drawPeak = Math.max(window.__verify.drawPeak, draws);
          window.__verify.countedFrames++;
          let phase = window.__verify.samplePhase;
          if (phase === 'volley' && !window.__atraniBlender?.fireworks?.active) phase = null;
          if (phase && phase === previousPhase) window.__verify.frameIntervals[phase].push(time - previousTime);
          previousPhase = phase;
          previousTime = time;
          draws = 0;
        }
        requestAnimationFrame(countFrame);
      };
      requestAnimationFrame(countFrame);
    }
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
  const pendingBodies = [];
  const requestPhases = new Map();
  let phase = 'initial';
  page.on('request', request => requestPhases.set(request, phase));
  const readResponse = async r => {
    if (r.status() >= 300 && r.status() < 400) return;
    const entry = { url: r.url(), phase: requestPhases.get(r.request()) ?? phase, bytes: 0 };
    responses.push(entry);
    try {
      const body = await r.body();
      const pathname = new URL(r.url()).pathname;
      const compressible = COMPRESSED.test(pathname);
      entry.bytes = compressible && body.length > 256
        ? (await brotli(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: body.length } })).length
        : body.length;
      entry.raw = body.length;
    } catch (e) { entry.bodyError = e.message; }
  };
  const captureResponse = r => pendingBodies.push(readResponse(r));
  page.on('response', captureResponse);
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('[data-blender-viewport]')?.dataset.state === 'ready', null, { timeout: 90000 });
  phase = 'after-ready';
  const timing = await page.evaluate(() => {
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
    const poster = performance.getEntriesByType('resource').find(e => /\/poster-day\.(avif|webp)(\?|$)/.test(e.name));
    return { readyAt: window.__verify.readyAt, fcp, posterEnd: poster ? poster.responseEnd : 0 };
  });
  const posterShown = Math.max(timing.fcp, timing.posterEnd);
  const readyMs = Math.round(timing.readyAt - posterShown);
  await wait(300);
  phase = 'night';
  await page.locator('.atrani-hero [data-blender-theme]').click();
  await page.waitForFunction(() => window.__atraniBlender.mix === 1, null, { timeout: 30000 });
  await wait(500);
  // Close the sample before the FPS interactions. A browser can deliver image
  // request events to Playwright after the ready hook; day atlases are always required
  // to reach ready. Late non-atlas requests still contribute to the combined total.
  page.off('response', captureResponse);
  await Promise.all(pendingBodies);
  const isNightAtlas = e => /light-(night|flood)-/.test(e.url);
  const isDayLoad = e => !isNightAtlas(e) && (e.phase !== 'night' || /(?:light-day-|town\.glb)/.test(e.url));
  const initial = responses.filter(isDayLoad).reduce((s, e) => s + e.bytes, 0);
  const night = responses.filter(e => !isDayLoad(e)).reduce((s, e) => s + e.bytes, 0);

  // ---- fps: day, the default travel running (continuous rendering), nothing touched ----
  await page.locator('.atrani-hero [data-blender-theme]').click();
  await page.waitForFunction(() => window.__atraniBlender.mix === 0, null, { timeout: 30000 });
  await page.evaluate(() => document.querySelector('.model-stage').scrollIntoView({ block: 'center' }));
  await page.waitForFunction(() => window.__atraniBlender.cam.travelState().traveling, null, { timeout: 30000 });
  await wait(1500);
  const idle = [];
  await page.evaluate(() => { window.__verify.samplePhase = 'travel'; });
  for (let i = 0; i < 12; i++) { await wait(250); const d = await dbg(page); idle.push(d.fps); maxDraw = Math.max(maxDraw, d.drawCalls); }
  await page.evaluate(() => { window.__verify.samplePhase = null; });
  const fpsIdle = idle.reduce((a, b) => a + b, 0) / idle.length;

  // ---- fps: night volley ----
  await page.locator('.atrani-hero [data-blender-theme]').click();
  await page.waitForFunction(() => window.__atraniBlender.mix === 1, null, { timeout: 30000 });
  await quiet(page);
  await page.locator('.atrani-hero [data-moment="fireworks"]').click();
  await wait(700);
  const fw = [];
  await page.evaluate(() => { window.__verify.samplePhase = 'volley'; });
  for (let i = 0; i < 16; i++) {
    await wait(250);
    const d = await dbg(page);
    maxDraw = Math.max(maxDraw, d.drawCalls);
    if (d.fw > 0) fw.push(d.fps);
  }
  await page.evaluate(() => { window.__verify.samplePhase = null; });
  const fpsFireworks = fw.length ? fw.reduce((a, b) => a + b, 0) / fw.length : 0;
  const geometry = await page.evaluate(() => {
    const totals = { triangles: 0, vertices: 0, terrainTriangles: 0 };
    const town = window.__atraniBlender.town;
    town.traverse(node => {
      // The terrain depth prepass reuses the original GLB geometry.
      if (!node.geometry || node.userData.edgePrepass) return;
      const { attributes, index } = node.geometry;
      const positions = attributes.position.count;
      const triangles = (index?.count ?? positions) / 3;
      totals.vertices += positions;
      totals.triangles += triangles;
      if (node.name === 'terrain' || node.parent?.name === 'terrain') totals.terrainTriangles += triangles;
    });
    return totals;
  });
  const actualDraws = await page.evaluate(() => ({
    peak: window.__verify.drawPeak, frames: window.__verify.countedFrames,
  }));
  const framePacing = await page.evaluate(() => Object.fromEntries(Object.entries(window.__verify.frameIntervals).map(([phase, samples]) => {
    const sorted = samples.slice().sort((a,b)=>a-b);
    if (!sorted.length) return [phase, null];
    const at = fraction => +sorted[Math.floor((sorted.length-1)*fraction)].toFixed(2);
    const elapsed = sorted.reduce((sum,dt)=>sum+dt,0);
    return [phase, { intervals:sorted.length, deliveredFps:+(1000*sorted.length/elapsed).toFixed(2),
      medianMs:at(.5), p95Ms:at(.95), p99Ms:at(.99), longestMs:at(1) }];
  })));
  if (!actualDraws.frames) throw new Error('The WebGL draw counter saw no rendered frames');
  maxDraw = Math.max(maxDraw, actualDraws.peak);
  await context.close();

  measurements = {
    fpsIdle: +fpsIdle.toFixed(1),
    fpsFireworks: +fpsFireworks.toFixed(1),
    drawCalls: maxDraw,
    geometry,
    readyMs,
    transferBytes: { initial, night },
    detail: {
      server: process.env.ATRANI_URL ? 'supplied origin (ATRANI_URL)' : 'astro preview of dist/',
      actualWebGLDraws: actualDraws,
      framePacing,
      posterShownMs: Math.round(posterShown), readyAtMs: Math.round(timing.readyAt),
      fpsSamples: { idle: idle.map(v => +v.toFixed(1)), fireworks: fw.map(v => +v.toFixed(1)) },
      transferModel: 'Brotli q11 for html/css/js/svg/json/xml/woff/glb (Caddy precompressed br), raw for images',
      scope: 'Same-origin assets only. External requests are blocked. Browser request routing disables the HTTP cache.',
      responses: responses.map(e => ({ ...e, url: new URL(e.url).pathname })),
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
