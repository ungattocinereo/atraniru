// Solves the camera pose of each reference photo against the figure's anchors and writes overlay previews.
// Exit code 1 when any photo has fewer than 8 landmarks or an RMS error above 2.5 % of its diagonal.
// Needs the dev server (npm run dev) on http://localhost:4321.
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { solvePhotoPose, projectPoint } from '../../src/lib/atrani/photo-solve.mjs';
import { toLocal } from '../../src/lib/atrani/frame.mjs';

const ROOT = resolve(new URL('../..', import.meta.url).pathname);
const BASE = process.env.ATRANI_URL ?? 'http://localhost:4321';
const OUT = resolve(ROOT, 'docs/concepts/previews/atrani-real');
const LIMIT = 0.025;
const { photos } = JSON.parse(readFileSync(resolve(ROOT, 'data/atrani-geo/photo-landmarks.json'), 'utf8'));

const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.error('page error:', e.message));
await page.goto(`${BASE}/concept-atrani-real?debug`);
await page.waitForFunction(() => window.__atrani, null, { timeout: 90_000 });
await page.evaluate(() => window.__atrani.ready);
const anchors = await page.evaluate(() => window.__atrani.anchors());

mkdirSync(OUT, { recursive: true });
let failed = false;
const rows = [];
for (const photo of photos) {
  const name = photo.file.split('/').pop().replace(/\.[^.]+$/, '');
  const missing = photo.landmarks.filter(l => !anchors[l.anchor]).map(l => l.anchor);
  const landmarks = photo.landmarks.filter(l => anchors[l.anchor]).map(l => ({ world: anchors[l.anchor], pixel: l.pixel, anchor: l.anchor }));
  if (missing.length) console.warn(`${name}: unknown anchors ${missing.join(', ')}`);
  if (landmarks.length < 8) { rows.push([name, landmarks.length, 'n/a']); failed = true; continue; }
  const [x, z] = toLocal(photo.prior.lat, photo.prior.lon);
  const pose = solvePhotoPose({ landmarks, width: photo.width, height: photo.height, prior: { position: [x, photo.prior.alt, z], headingDeg: photo.prior.headingDeg, focal35: photo.prior.focal35 } });
  rows.push([name, landmarks.length, pose.rmsRatio.toFixed(4), pose.rmsPx.toFixed(0), pose.position.map(v => v.toFixed(1)).join(','), pose.yawDeg.toFixed(1), pose.pitchDeg.toFixed(1), pose.vfovDeg.toFixed(1)]);
  if (pose.rmsRatio > LIMIT) failed = true;

  // Overlay: render the figure from the solved pose, photo at 50 %, marks: target (orange) → projected (cyan).
  await page.evaluate(([url, p, size]) => window.__atrani.photoMatch(url, p, size), [`/@fs${resolve(ROOT, photo.file)}`, pose, [photo.width, photo.height]]);
  await page.waitForTimeout(600);
  const viewport = await page.$('[data-city-viewport]');
  const shot = await viewport.screenshot();
  const meta = await sharp(shot).metadata();
  const k = meta.width / photo.width;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${meta.height}">`;
  for (const l of landmarks) {
    const q = projectPoint(pose, l.world, photo.width, photo.height);
    const [px, py] = l.pixel.map(v => v * k);
    svg += `<circle cx="${px}" cy="${py}" r="5" fill="none" stroke="#ff7a00" stroke-width="2"/>`;
    if (q) svg += `<line x1="${px}" y1="${py}" x2="${q[0] * k}" y2="${q[1] * k}" stroke="#00e5ff" stroke-width="1.5"/><circle cx="${q[0] * k}" cy="${q[1] * k}" r="3" fill="#00e5ff"/>`;
  }
  svg += `<text x="10" y="22" font-family="monospace" font-size="16" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${name} · rms ${(pose.rmsRatio * 100).toFixed(2)} % of diagonal · ${landmarks.length} landmarks</text></svg>`;
  await sharp(shot).composite([{ input: Buffer.from(svg) }]).webp({ quality: 80 }).toFile(resolve(OUT, `match-${name}.webp`));
  await page.evaluate(() => window.__atrani.photoMatch(null));
}
await browser.close();
console.log('photo\tlandmarks\trmsRatio\trmsPx\tposition\tyaw\tpitch\tvfov');
for (const r of rows) console.log(r.join('\t'));
process.exit(failed ? 1 : 0);
