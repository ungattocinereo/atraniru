// Solves the camera pose of each reference photo against the landmarks of the render scene and writes overlay
// previews (the customer's own photos at 50 % over a raster view from the solved pose).
// Exit code 1 when a photo has fewer than 8 landmarks, an RMS error above 2.5 % of its diagonal, or — for the two
// photos with a trustworthy EXIF altitude — a solved camera more than 5 m off that altitude.
import { readFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { solvePhotoPose, projectPoint } from '../../src/lib/atrani/photo-solve.mjs';
import { toLocal } from '../../src/lib/atrani/frame.mjs';
import { startRenderServer, ROOT } from '../../tools/atrani-render/serve.mjs';

const OUT = resolve(ROOT, 'docs/concepts/previews/atrani-real');
const LIMIT = 0.025, ALTITUDE_LIMIT = 5;
const ALTITUDE_CHECKED = new Set(['atrani-01', 'IMG_0408']);
const verbose = process.argv.includes('--verbose');
const { photos } = JSON.parse(readFileSync(resolve(ROOT, 'data/atrani-geo/photo-landmarks.json'), 'utf8'));

const server = await startRenderServer();
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
page.on('pageerror', e => console.error('page error:', e.message));
let failed = false;
const rows = [];
try {
  await page.goto(`${server.url}/?clay=1`);
  await page.waitForFunction(() => window.__atrani || window.__atraniError, null, { timeout: 120_000 });
  const anchors = await page.evaluate(() => window.__atrani.anchors());
  mkdirSync(OUT, { recursive: true });
  for (const photo of photos) {
    const name = photo.file.split('/').pop().replace(/\.[^.]+$/, '');
    const missing = photo.landmarks.filter(l => !anchors[l.anchor]).map(l => l.anchor);
    const landmarks = photo.landmarks.filter(l => anchors[l.anchor]).map(l => ({ world: anchors[l.anchor], pixel: l.pixel, anchor: l.anchor }));
    if (missing.length) console.warn(`${name}: unknown anchors ${missing.join(', ')}`);
    if (landmarks.length < 8) { rows.push([name, landmarks.length, 'n/a']); failed = true; continue; }
    const [x, z] = toLocal(photo.prior.lat, photo.prior.lon);
    const pose = solvePhotoPose({ landmarks, width: photo.width, height: photo.height, prior: { position: [x, photo.prior.alt, z], headingDeg: photo.prior.headingDeg, focal35: photo.prior.focal35 } });
    const dAlt = pose.position[1] - photo.prior.alt;
    const altitudeOk = !ALTITUDE_CHECKED.has(name) || Math.abs(dAlt) <= ALTITUDE_LIMIT;
    rows.push([name, landmarks.length, (pose.rmsRatio * 100).toFixed(2) + ' %', pose.rmsPx.toFixed(0), pose.position.map(v => v.toFixed(1)).join(', '), `${photo.prior.alt.toFixed(1)} (${dAlt >= 0 ? '+' : ''}${dAlt.toFixed(1)})${altitudeOk ? '' : ' !'}`, pose.yawDeg.toFixed(1), pose.pitchDeg.toFixed(1), pose.vfovDeg.toFixed(1)]);
    if (pose.rmsRatio > LIMIT || !altitudeOk) failed = true;
    if (verbose) for (const l of landmarks) { const q = projectPoint(pose, l.world, photo.width, photo.height); console.log(`  ${name} ${l.anchor.padEnd(26)} dx ${(q[0] - l.pixel[0]).toFixed(0).padStart(5)} dy ${(q[1] - l.pixel[1]).toFixed(0).padStart(5)}`); }

    // Overlay: the scene from the solved pose, the photo at 50 %, marks from target (orange) to projection (cyan).
    const w = 1200, h = Math.round(w * photo.height / photo.width), k = w / photo.width;
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(([pose, w, h]) => { window.__atrani.setView({ width: w, height: h, pose }); window.__atrani.raster(); }, [pose, w, h]);
    await page.waitForTimeout(400);
    await page.evaluate(() => window.__atrani.raster());
    const shot = await sharp(await page.locator('#view').screenshot()).resize(w, h).flatten({ background: '#dfe6ee' }).toBuffer();
    const faded = await sharp(resolve(ROOT, photo.file)).rotate().resize(w, h, { fit: 'fill' }).ensureAlpha(0.5).png().toBuffer();
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">`;
    for (const l of landmarks) {
      const q = projectPoint(pose, l.world, photo.width, photo.height);
      const [px, py] = l.pixel.map(v => v * k);
      svg += `<circle cx="${px}" cy="${py}" r="5" fill="none" stroke="#ff7a00" stroke-width="2"/>`;
      if (q) svg += `<line x1="${px}" y1="${py}" x2="${q[0] * k}" y2="${q[1] * k}" stroke="#00e5ff" stroke-width="1.5"/><circle cx="${q[0] * k}" cy="${q[1] * k}" r="3" fill="#00e5ff"/>`;
    }
    svg += `<text x="10" y="22" font-family="monospace" font-size="15" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">${name} · rms ${(pose.rmsRatio * 100).toFixed(2)} % of diagonal · camera ${pose.position[1].toFixed(1)} m (EXIF ${photo.prior.alt.toFixed(1)} m)</text></svg>`;
    await sharp(shot).composite([{ input: faded }, { input: Buffer.from(svg) }]).webp({ quality: 80 }).toFile(resolve(OUT, `match-${name}.webp`));
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(['photo', 'landmarks', 'rms', 'px', 'position x, y, z', 'EXIF altitude (Δ)', 'yaw', 'pitch', 'vfov'].join('\t'));
for (const r of rows) console.log(r.join('\t'));
process.exit(failed ? 1 : 0);
