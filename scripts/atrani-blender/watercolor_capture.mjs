// Pictures and an orbit film of the live watercolour (?wc=a) from a running dev server.
// Time is stepped by hand, so the film is smooth however long a frame takes to save.
// Usage: node scripts/atrani-blender/watercolor_capture.mjs [origin] [out] [stills|night|film|page|default ...]
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [origin = 'http://127.0.0.1:4321', out = 'build/watercolor/capture', ...jobs] = process.argv.slice(2);
const want = job => !jobs.length || jobs.includes(job);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

async function open(query, { width = 1600, height = 900, scale = 1, dark = false, pixels, calm = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, isMobile: width < 600, hasTouch: width < 600, reducedMotion: calm ? 'reduce' : 'no-preference' });
  const page = await context.newPage();
  page.problems = [];
  page.on('console', m => { if (m.type() === 'error' || /WebGL/.test(m.text())) page.problems.push(m.text().slice(0, 300)); });
  page.on('pageerror', e => page.problems.push(String(e)));
  if (pixels) await page.addInitScript(n => { window.__atraniPixels = n; }, pixels);
  await page.addInitScript(dark => {
    window.__atraniHoldCamera = true;
    if (dark) localStorage.setItem('atrani-theme', 'dark');
    const raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window), now = performance.now.bind(performance);
    let queue = new Map(), id = 1e6, time = 0, manual = false;
    performance.now = () => (manual ? time : now());
    window.requestAnimationFrame = f => { if (!manual) return raf(f); queue.set(++id, f); return id; };
    window.cancelAnimationFrame = i => { queue.delete(i); caf(i); };
    window.__manual = () => { time = now(); manual = true; };
    window.__step = ms => { time += ms; const q = queue; queue = new Map(); for (const f of q.values()) f(time); };
    window.__still = (type = 'image/png', q) => document.querySelector('canvas[data-blender-canvas]').toDataURL(type, q).split(',')[1];
  }, dark);
  await page.goto(origin + '/' + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__atraniBlender?.state === 'ready' || window.__atraniBlender?.state === 'live', null, { timeout: 60000 });
  const consent = page.getByRole('button', { name: 'Без аналитики' });
  if (await consent.isVisible().catch(() => false)) await consent.click();
  await page.waitForTimeout(1500);
  return page;
}
// The frame that is already on its way still runs in real time, the next ones wait for __step().
async function handTime(page) {
  await page.evaluate(() => { window.__manual(); window.__atraniBlender.setView(0, 20); });
  await page.waitForTimeout(200);
}
// Renders one view.
async function still(page, name, { az = 0, pol = 20, zoom = 1, q = 0.7, seconds = 0.3 } = {}) {
  const data = await page.evaluate(async o => {
    const d = window.__atraniBlender;
    d.cam.setZoom(o.zoom); d.cam.setPan(o.q); d.setView(o.az, o.pol);
    for (let i = 0; i < Math.ceil(o.seconds * 30); i++) { window.__step(1000 / 30); d.setView(o.az, o.pol); }
    window.__step(1000 / 30);
    return window.__still();
  }, { az, pol, zoom, q, seconds });
  writeFileSync(join(out, `${name}.png`), Buffer.from(data, 'base64'));
  console.log(name);
}
const done = async page => { if (page.problems.length) console.log('PROBLEMS', [...new Set(page.problems)].slice(0, 5)); await page.context().close(); };

if (want('page')) {
  for (const [name, size] of [['page-desktop', { width: 1440, height: 810 }], ['page-phone', { width: 390, height: 844, scale: 3 }]]) {
    const page = await open('?wc=a', size);
    await page.screenshot({ path: join(out, `${name}.png`) });
    console.log(name, await page.evaluate(() => { const c = document.querySelector('canvas[data-blender-canvas]'); return `${c.width}x${c.height}`; }));
    await done(page);
  }
}
if (want('stills')) {
  const page = await open('?wc=a');
  await handTime(page);
  for (const [name, az] of [['1', 0], ['2', -25], ['3', 30]]) {
    await still(page, `web-close-${name}`, { az });
    await still(page, `web-wide-${name}`, { az, zoom: 0 });
  }
  await still(page, 'web-detail', { zoom: 2, q: 0.5 });
  await still(page, 'web-detail-west', { zoom: 2, q: -0.6, az: 15 });
  await done(page);
}
if (want('night')) {
  let page = await open('?wc=a');
  await handTime(page);
  await page.evaluate(() => window.__atraniBlender.fireworks.launch('day'));
  await still(page, 'web-smoke', { zoom: 0, seconds: 3.5 });
  await done(page);
  page = await open('?wc=a', { dark: true });
  await handTime(page);
  await still(page, 'web-night', { seconds: 4 });
  await page.evaluate(() => window.__atraniBlender.fireworks.launch('night'));
  await still(page, 'web-night-fireworks', { zoom: 0, seconds: 3.5 });
  await done(page);
}
if (want('default')) {
  for (const [name, query] of [['default', ''], ['wc', '?wc'], ['wc-ink', '?wc=ink']]) {
    const page = await open(query);
    await page.screenshot({ path: join(out, `check-${name}.png`) });
    await done(page);
  }
}
// The hinted mountain: the page and three angles for every option.
if (want('mountain')) {
  const only = process.env.MT?.split(',') ?? ['full', 'paper', 'wash', 'line'];
  for (const mt of only) {
    const query = `?wc=a&mt=${mt.replace('soft-', 'soft&fade=').replace('-tex-', '&tex=')}`;      // soft-2-tex-1 is mt=soft&fade=2&tex=1
    let page = await open(query, { width: 1440, height: 810 });
    await page.waitForTimeout(3500);                // the consent note leaves
    await page.screenshot({ path: join(out, `mt-${mt}-page.png`) });
    await done(page);
    page = await open(query, { width: 390, height: 844, scale: 2 });
    await page.waitForTimeout(3500);
    await page.screenshot({ path: join(out, `mt-${mt}-phone.png`) });
    await done(page);
    page = await open(query, { dark: true });
    await handTime(page);
    await still(page, `mt-${mt}-night`, { seconds: 4 });
    await done(page);
    page = await open(query);
    await handTime(page);
    for (const [name, az] of [['1', 0], ['2', -25], ['3', 30]]) await still(page, `mt-${mt}-close-${name}`, { az });
    for (const [name, az] of [['1', 0], ['2', -25], ['3', 30]]) await still(page, `mt-${mt}-wide-${name}`, { az, zoom: 0 });
    await done(page);
  }
}
// Every zoom step at the limits of the orbit and of the pan path, small: for a contact sheet. SURVEY=night for the dark theme.
if (jobs.includes('where')) {
  const page = await open('?wc=a', { width: 960, height: 540 });
  await handTime(page);
  for (const [pol, az, u, v] of [[12, -40, 0.985, 0.3], [20, -40, 0.97, 0.1], [12, 55, 0.02, 0.05]]) {
    await still(page, 'rest', { az, pol, zoom: 0, q: 0, seconds: 0.7 });
    console.log(pol, az, JSON.stringify(await page.evaluate(([u, v]) => {
      const c = document.querySelector('canvas[data-blender-canvas]'), w = c.clientWidth, h = c.clientHeight;
      let best = [1e9], one;
      for (let x = -900; x < 900; x += 10) for (let z = -900; z < 500; z += 10) {
        const p = one = window.__atraniBlender.project(x, 0, z), d = Math.hypot(p[0] - u, p[1] - v);
        if (d < best[0]) best = [d, x, z];
      }
      return [best, one, w, h];
    }, [u, v])));
  }
  await done(page);
}
if (jobs.includes('survey')) {
  const dark = process.env.SURVEY === 'night', page = await open('?wc=a', { width: 960, height: 540, dark });
  await handTime(page);
  for (const zoom of [0, 1, 2]) for (const q of zoom ? [-0.78, 0, 0.7] : [0]) for (const pol of [12, 20, 55]) for (const az of [-40, 0, 55]) {
    await still(page, `survey-${dark ? 'night' : 'day'}-z${zoom}-q${q}-p${pol}-a${az}`, { az, pol, zoom, q, seconds: 0.7 });
  }
  await done(page);
}
// The approved start view without any page around it, 2880 x 1620.
if (jobs.includes('clean')) {
  const page = await open('?wc=a', { width: 1440, height: 810, scale: 2, pixels: 2880 * 1620 });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: join(out, 'hero-page.png') });
  await handTime(page);
  await still(page, 'hero-clean', { seconds: 1 });
  console.log(await page.evaluate(() => { const c = document.querySelector('canvas[data-blender-canvas]'); return `${c.width}x${c.height}`; }));
  await done(page);
}
// The whole scene: day and night, near and wide, fireworks as they open and dry.
if (jobs.includes('full')) {
  for (const dark of [false, true]) {
    const page = await open('?wc=a', { dark }), tag = dark ? 'night' : 'day';
    await handTime(page);
    await still(page, `full-${tag}-close`, { seconds: 4 });
    await still(page, `full-${tag}-wide`, { zoom: 0 });
    for (const zoom of [1, 0]) {
      await still(page, 'rest', { zoom, seconds: 1 });
      await page.evaluate(mode => window.__atraniBlender.fireworks.launch(mode), tag);
      let last = 0;
      for (const at of [1.6, 2.6, 3.8, 5.2]) { await still(page, `full-${tag}-fire-z${zoom}-${at}`, { zoom, seconds: at - last }); last = at; }
      await still(page, 'rest', { zoom, seconds: 8 });
    }
    await done(page);
  }
}
if (want('film')) {
  const page = await open('?wc=a', { width: 1280, height: 720 }), frames = join(out, 'frames'), seconds = 18, rate = 30;
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames);
  await handTime(page);
  await page.evaluate(() => window.__atraniBlender.cam.setZoom(1));
  for (let i = 0; i < seconds * rate; i++) {
    // from the approved frame to the east, to the west and back
    const t = (i / (seconds * rate)) * Math.PI * 2, az = 2.5 * (1 - Math.cos(t)) / 2 + 27.5 * Math.sin(t);
    const data = await page.evaluate(([az, ms]) => { window.__atraniBlender.setView(az, 20); window.__step(ms); return window.__still('image/jpeg', 0.96); }, [az, 1000 / rate]);
    writeFileSync(join(frames, `${String(i).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(rate), '-i', join(frames, '%04d.jpg'), '-vf', 'scale=1280:-2:flags=lanczos', '-c:v', 'libx264',
    '-preset', 'slow', '-b:v', '3900k', '-maxrate', '6000k', '-bufsize', '9000k', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, 'web-orbit.mp4')]);
  console.log('film');
  await done(page);
}
// Three short recordings of the whole scene: a turn by day, a turn by night, fireworks by night.
if (jobs.includes('films')) {
  const rate = 30;
  for (const [name, seconds, dark] of [['orbit-day', 16, false], ['orbit-night', 16, true], ['fireworks-night', 14, true], ['smoke-day', 10, false]]) {
    const page = await open('?wc=a', { width: 1280, height: 720, dark }), frames = join(out, `frames-${name}`), orbit = name.startsWith('orbit');
    rmSync(frames, { recursive: true, force: true });
    mkdirSync(frames);
    await handTime(page);
    await page.evaluate(() => window.__atraniBlender.cam.setZoom(1));
    for (let i = 0; i < 30; i++) await page.evaluate(() => { window.__step(33); window.__atraniBlender.setView(0, 20); });
    for (let i = 0; i < seconds * rate; i++) {
      const t = (i / (seconds * rate)) * Math.PI * 2, az = orbit ? 2.5 * (1 - Math.cos(t)) / 2 + 27.5 * Math.sin(t) : 0;
      const fire = !orbit && [15, 165, 285].includes(i);
      const data = await page.evaluate(([az, ms, fire]) => {
        if (fire) window.__atraniBlender.fireworks.launch(fire);
        window.__atraniBlender.setView(az, 20); window.__step(ms); return window.__still('image/jpeg', 0.96);
      }, [az, 1000 / rate, fire && (dark ? 'night' : 'day')]);
      writeFileSync(join(frames, `${String(i).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
    }
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(rate), '-i', join(frames, '%04d.jpg'), '-vf', 'scale=1280:-2:flags=lanczos', '-c:v', 'libx264',
      '-preset', 'slow', '-b:v', '3900k', '-maxrate', '6000k', '-bufsize', '9000k', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, `${name}.mp4`)]);
    console.log(name);
    await done(page);
  }
}
// The page itself: desktop and phone, day and night, with a volley, and with reduced motion.
if (jobs.includes('pages')) {
  for (const [size, o] of [['desktop', { width: 1440, height: 810 }], ['phone', { width: 390, height: 844, scale: 3 }]]) for (const dark of [false, true]) for (const calm of [false, true]) {
    const page = await open('?wc=a', { ...o, dark, calm }), tag = `full-page-${size}-${dark ? 'night' : 'day'}${calm ? '-calm' : ''}`;
    await page.screenshot({ path: join(out, `${tag}.png`) });
    await page.evaluate(mode => window.__atraniBlender.fireworks.launch(mode), dark ? 'night' : 'day');
    await page.waitForTimeout(calm ? 600 : 3000);
    await page.screenshot({ path: join(out, `${tag}-fire.png`) });
    console.log(tag);
    await done(page);
  }
}
// Cost of a frame: forty frames one after another, the GPU has to finish before the clock is read.
if (jobs.includes('speed')) {
  for (const [size, o] of [['desktop 2x', { width: 1440, height: 810, scale: 2 }], ['phone 3x', { width: 390, height: 844, scale: 3 }]]) for (const query of ['', '?wc=a']) for (const mode of ['day', 'night']) {
    const page = await open(query, { ...o, dark: mode === 'night' });
    const live = await page.evaluate(() => new Promise(end => { let n = 0, t0; const f = t => { t0 ??= t; if (t - t0 > 3000) end(n / (t - t0) * 1000); else { n++; requestAnimationFrame(f); } }; requestAnimationFrame(f); }));
    await handTime(page);
    const cost = fire => page.evaluate(async fire => {
      const c = document.querySelector('canvas[data-blender-canvas]'), gl = c.getContext('webgl2'), px = new Uint8Array(4);
      if (fire) { window.__atraniBlender.fireworks.launch(fire); for (let i = 0; i < 80; i++) window.__step(33); }
      const real = Date.now;
      window.__step(33); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const t = real();
      for (let i = 0; i < 40; i++) { window.__atraniBlender.setView(i * 0.2, 20); window.__step(16); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
      return [(real() - t) / 40, c.width, c.height];
    }, fire);
    const [plain, w, h] = await cost(), [fire] = await cost(mode);
    console.log(`${size} ${w}x${h} ${query || 'site'} ${mode}: ${plain.toFixed(1)} ms, with ${mode === 'day' ? 'smoke' : 'fireworks'} ${fire.toFixed(1)} ms, live ${live.toFixed(0)} fps`);
    await done(page);
  }
}
await browser.close();
