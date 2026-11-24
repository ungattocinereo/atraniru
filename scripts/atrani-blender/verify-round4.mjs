// Stable filenames and camera coordinates for comparing the same views across builds.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

// Keep the sticky header's layout space and suppress the entire composited subtree.
export const SCENE_SCREENSHOT_STYLE = '.coastal-header { opacity: 0 !important; }';

const themes = ['day', 'night'];
const zooms = [1, 1.6, 2.4];

function auditViews({ panQ: [west, east], azimuthDeg: [left, right], polarDeg: [low, high] }, startPolar) {
  const sectors = [
    { sector: 'west', q: west },
    { sector: 'center', q: 0 },
    { sector: 'east', q: east },
  ];
  return [
    ...zooms.flatMap((zoom, index) => sectors.map(({ sector, q }) => ({
      name: `zoom${zoom * 10}-${sector}`, index, q,
    }))),
    { name: 'turn-left', az: left },
    { name: 'turn-right', az: right },
    { name: 'tilt-low', pol: low },
    { name: 'tilt-high', pol: high },
    ...[['low', low], ['center', startPolar], ['high', high]].flatMap(([row, pol]) =>
      Array.from({ length: 5 }, (_, column) => ({
        name: `grid-${row}-${column + 1}`, index: 2, pol, q: west + (east - west) * column / 4,
      }))),
  ];
}

const camera = page => page.evaluate(() => ({
  ...window.__atraniBlender.rig(),
  travelSeconds: window.__atraniBlender.cam.travelState().tau,
}));

async function pose(page, view) {
  await page.evaluate(({ index, q, az, pol }) => {
    const d = window.__atraniBlender;
    d.holdCamera(true);
    if (index !== undefined) d.cam.setZoom(index);
    if (q !== undefined) d.cam.setPan(q);
    d.setView(az ?? 0, pol ?? d.startPolar);
    document.activeElement?.blur();
    // The rig updates during rendering. At rest the renderer can skip animation frames.
    return new Promise(done => setTimeout(done, 150));
  }, view);
}

async function captureScreen({ destination, screen, theme, open, quiet }) {
  const dir = join(destination, screen, theme);
  await mkdir(dir, { recursive: true });
  const { page, context } = await open(screen, theme);
  const manifest = [];
  const writes = [];
  const stage = page.locator('.atrani-hero .model');
  async function capture(name) {
    const rig = await camera(page);
    const png = await stage.screenshot({ style: SCENE_SCREENSHOT_STYLE });
    writes.push(sharp(png).webp({ quality: 93, effort: 3 }).toFile(join(dir, `${name}.webp`)));
    manifest.push({ frame: `${screen}/${theme}/${name}.webp`, ...rig });
  }
  try {
    await quiet(page);
    await capture('start');
    await page.evaluate(() => window.__atraniBlender.holdCamera(false));
    // Sample the actual running camera at eight prescribed times along its outward pass.
    for (const [i, seconds] of [5, 9, 13, 17, 21, 25, 29, 34].entries()) {
      await page.waitForFunction(tau => window.__atraniBlender.cam.travelState().tau >= tau, seconds, { timeout: 90000 });
      await capture(`travel-${String(i + 1).padStart(2, '0')}`);
    }
    await page.evaluate(() => window.__atraniBlender.holdCamera(true));
    const { limits, startPolar } = await page.evaluate(() => ({
      limits: window.__atraniBlender.limits, startPolar: window.__atraniBlender.startPolar,
    }));
    for (const view of auditViews(limits, startPolar)) {
      await pose(page, view);
      await quiet(page);
      await capture(view.name);
    }
    await Promise.all(writes);
    console.log(`${screen}/${theme}: ${manifest.length} frames`);
    return manifest;
  } finally {
    await context.close();
  }
}

export async function captureRound4({ destination, screens, open, quiet }) {
  await mkdir(destination, { recursive: true });
  const frames = [];
  for (const screen of Object.keys(screens)) {
    for (const theme of themes) {
      frames.push(...await captureScreen({ destination, screen, theme, open, quiet }));
    }
  }
  await writeFile(join(destination, 'frames.json'), JSON.stringify({ screens, frames }, null, 2) + '\n');
}
