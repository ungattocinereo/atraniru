// Frame-exact capture: the software GL in this sandbox gives ~7 fps, so real-time recording would misrepresent the motion.
import { chromium } from 'playwright';
const out = process.argv[2], url = process.argv[3] || 'http://localhost:4343/preview/hero-jp-diorama';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1440, height: 810 } });
await p.goto(url + '?still&t=30'); await p.waitForSelector('.is-live'); await p.waitForTimeout(1500);
for (let i = 0; i < 180; i++) {
  await p.evaluate((t) => { window.__diorama.draw(t); }, 30 + i / 30);
  await p.screenshot({ path: `${out}/f${String(i).padStart(3, '0')}.jpg`, quality: 92 });
}
await b.close();
