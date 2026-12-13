import { chromium } from 'playwright';
const out = process.argv[2] || '/tmp/w', url = process.argv[3] || 'http://localhost:4343/preview/hero-jp-diorama';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [n, w, h, q] of [['desktop-1440x810', 1440, 810, '?t=20&cam=0.3,0.1'], ['mobile-390x844', 390, 844, '?t=20&cam=0,0'], ['desktop-camL', 1440, 810, '?t=20&cam=-0.9,-0.3&still'], ['desktop-camR', 1440, 810, '?t=20&cam=0.9,0.3&still']]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: n.startsWith('mobile') ? 2 : 1 });
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(n, m.text().slice(0, 300)); });
  p.on('pageerror', (e) => console.log(n, 'pageerror', e.message));
  await p.goto(url + q); await p.waitForSelector('.is-live, .is-still', { timeout: 20000 }); await p.waitForTimeout(2500);
  await p.screenshot({ path: `${out}/${n}.png` }); await p.close();
}
await b.close();
