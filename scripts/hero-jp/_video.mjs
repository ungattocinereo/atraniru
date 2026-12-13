import { chromium } from 'playwright';
const out = process.argv[2], url = process.argv[3] || 'http://localhost:4343/preview/hero-jp-diorama';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 810 }, recordVideo: { dir: out, size: { width: 1440, height: 810 } } });
const p = await ctx.newPage();
await p.goto(url + '?t=30'); await p.waitForSelector('.is-live'); await p.waitForTimeout(1500);
const t0 = Date.now();
while (Date.now() - t0 < 7500) { const f = (Date.now() - t0) / 7500; await p.mouse.move(720 + Math.sin(f * 6.283) * 520, 405 + Math.cos(f * 6.283) * 220); await p.waitForTimeout(40); }
const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const s = performance.now(); (function f() { n++; performance.now() - s < 1000 ? requestAnimationFrame(f) : r(n); })(); }));
console.log('raf per second under swiftshader:', fps);
await ctx.close(); console.log(await p.video().path()); await b.close();
