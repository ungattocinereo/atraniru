// Quick raster previews of the render scene (seconds, no path tracing): `node scripts/atrani-geo/preview.mjs out.png
// [--theme night] [--variant narrow] [--az 18] [--clay] [--w 1480 --h 800]`.
import { chromium } from 'playwright';
import { startRenderServer } from '../../tools/atrani-render/serve.mjs';

const args = process.argv.slice(2);
const out = args.find(a => !a.startsWith('--') && /\.(png|webp)$/.test(a)) ?? 'preview.png';
const opt = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
const query = new URLSearchParams();
for (const key of ['theme', 'variant', 'az', 'w', 'h']) if (opt(key)) query.set(key, opt(key));
if (args.includes('--clay')) query.set('clay', '1');
const server = await startRenderServer();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan'] });
const page = await browser.newPage({ viewport: { width: Number(opt('w') ?? 1480), height: Number(opt('h') ?? 800) } });
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[page ${m.type()}]`, m.text().slice(0, 400)); });
page.on('pageerror', e => console.log('[page error]', e.message));
try {
  await page.goto(`${server.url}/?${query}`);
  await page.waitForFunction(() => window.__atrani || window.__atraniError, null, { timeout: 120_000 });
  const error = await page.evaluate(() => window.__atraniError);
  if (error) throw new Error(error);
  await page.evaluate(() => { window.__atrani.raster(); });
  await page.waitForTimeout(700);
  await page.evaluate(() => { window.__atrani.raster(); });
  console.log(await page.evaluate(() => document.getElementById('log').textContent));
  await page.locator('#view').screenshot({ path: out, omitBackground: false });
  console.log('wrote', out);
} finally {
  await browser.close(); await server.close();
}
