// Bakes the Atrani hero picture: posters and turn frames for both themes and both layouts, path-traced locally in
// Google Chrome (WebGPU, Metal) and encoded to AVIF + WebP with alpha.
//
//   npm run atrani:bake                                     everything (about an hour)
//   npm run atrani:bake -- --only-poster --spp 200          a quick poster for look iterations
//   npm run atrani:bake -- --theme night --variant narrow   one set
//   npm run atrani:bake -- --raster [--clay]                raster stand-ins in seconds (composition checks)
//
// Options: --theme day|night|all, --variant wide|narrow|all, --frames 0,5,10 (indices), --only-poster, --only-frames,
// --spp N (frames; posters get ×1.5; default 500 / 900 by day, 700 / 1200 by night), --out DIR, --headed.
import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { startRenderServer, ROOT } from '../../tools/atrani-render/serve.mjs';
import { VIEW, VARIANTS, THEMES, HOME_FRAME, frameAzimuths } from '../../src/lib/atrani/view.mjs';
import { SCENE_DATE, DAY_HOUR } from '../../src/lib/atrani/sun.mjs';
import { LIMITS, IMAGE_DIR } from '../../src/lib/atrani/delivery.mjs';

const args = process.argv.slice(2);
const flag = name => args.includes(`--${name}`);
const opt = (name, fallback = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const pick = (value, all) => (value && value !== 'all' ? value.split(',') : all);

const themes = pick(opt('theme'), THEMES), variants = pick(opt('variant'), VARIANTS);
const raster = flag('raster'), clay = flag('clay');
// Samples per pixel: enough for OIDN to finish cleanly; measured on this machine the whole set takes about an hour.
const SPP = { day: 500, night: 700 }, POSTER_SPP = { day: 900, night: 1200 };
const OUT = resolve(ROOT, opt('out', IMAGE_DIR));
const azimuths = frameAzimuths();
const frameList = opt('frames') ? opt('frames').split(',').map(Number) : azimuths.map((_, i) => i);

mkdirSync(OUT, { recursive: true });
const buffers = new Map();
const server = await startRenderServer({ onBuffer: (name, data) => buffers.set(name, data) });
const browser = await chromium.launch({ channel: 'chrome', headless: !flag('headed'), args: ['--enable-unsafe-webgpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });

async function encode(name, rgba, width, height, limit) {
  const image = () => sharp(rgba, { raw: { width, height, channels: 4 } });
  const webp = await image().webp({ quality: 84, alphaQuality: 90, effort: 6 }).toBuffer();
  writeFileSync(resolve(OUT, `${name}.webp`), webp);
  // AVIF: step the quality down until the file fits its limit.
  let avif, quality = 62;
  for (; quality >= 30; quality -= 4) {
    avif = await image().avif({ quality, effort: 6, chromaSubsampling: '4:2:0' }).toBuffer();
    if (avif.length <= limit) break;
  }
  writeFileSync(resolve(OUT, `${name}.avif`), avif);
  return { avif: avif.length, webp: webp.length, quality };
}

const manifestPath = resolve(OUT, 'manifest.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
Object.assign(manifest, {
  version: 1,
  generator: 'scripts/atrani-geo/bake.mjs',
  view: { azimuthDeg: VIEW.azimuthDeg, elevationDeg: VIEW.elevationDeg, vfovDeg: VIEW.vfovDeg, spanDeg: VIEW.spanDeg },
  azimuths, home: HOME_FRAME,
  sun: { date: SCENE_DATE, hour: DAY_HOUR },
  sets: manifest.sets ?? {},
});

const started = Date.now();
try {
  for (const theme of themes) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    // A WebGPU validation error would leave the tracer waiting for ever: fail the bake at once instead.
    let fail;
    const broken = new Promise((_, reject) => { fail = reject; });
    broken.catch(() => {});
    page.on('console', m => { if (m.type() === 'error') { console.log('[page error]', m.text().slice(0, 400)); if (/GPUValidationError|out of memory/i.test(m.text())) fail(new Error(`bake: ${m.text().slice(0, 300)}`)); } });
    page.on('pageerror', e => { console.log('[page error]', e.message); fail(e); });
    await page.goto(`${server.url}/?theme=${theme}${clay ? '&clay=1' : ''}`);
    await page.waitForFunction(() => window.__atrani || window.__atraniError, null, { timeout: 180_000 });
    const failure = await page.evaluate(() => window.__atraniError);
    if (failure) throw new Error(failure);
    const spp = raster ? 0 : Number(opt('spp', SPP[theme])), posterSpp = raster ? 0 : opt('spp') ? Math.round(Number(opt('spp')) * 1.5) : POSTER_SPP[theme];
    for (const variant of variants) {
      const key = `${theme}-${variant}`, orbit = VIEW[variant];
      const set = manifest.sets[key] ?? { poster: null, frames: [] };
      const jobs = [];
      if (!flag('only-frames')) jobs.push({ name: `${key}-poster`, kind: 'poster', index: HOME_FRAME, size: orbit.poster, spp: posterSpp });
      if (!flag('only-poster')) for (const index of frameList) jobs.push({ name: `${key}-${String(index).padStart(2, '0')}`, kind: 'frame', index, size: orbit.frame, spp });
      for (const job of jobs) {
        const t0 = Date.now();
        const info = await Promise.race([page.evaluate(o => window.__atrani.bake(o), { name: job.name, variant, azimuthDeg: azimuths[job.index], width: job.size[0], height: job.size[1], spp: job.spp }), broken]);
        const rgba = buffers.get(job.name); buffers.delete(job.name);
        if (!rgba || rgba.length !== info.width * info.height * 4) throw new Error(`bake: ${job.name} returned ${rgba?.length} bytes`);
        const sizes = await encode(job.name, rgba, info.width, info.height, LIMITS[variant][job.kind]);
        const entry = { file: job.name, width: info.width, height: info.height, azimuthDeg: azimuths[job.index], spp: Math.round(info.samples), seconds: Math.round((Date.now() - t0) / 100) / 10, denoised: info.denoised, raster, avifBytes: sizes.avif, webpBytes: sizes.webp, avifQuality: sizes.quality };
        if (job.kind === 'poster') set.poster = entry; else set.frames[job.index] = entry;
        console.log(`${job.name}  ${info.width}×${info.height}  ${entry.spp} spp  ${entry.seconds} s  avif ${(sizes.avif / 1024).toFixed(0)} KB (q${sizes.quality})  webp ${(sizes.webp / 1024).toFixed(0)} KB`);
        manifest.sets[key] = set;
        writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
      }
    }
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(`done in ${((Date.now() - started) / 60000).toFixed(1)} min → ${OUT}`);
void statSync;
