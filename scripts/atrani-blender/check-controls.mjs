// Browser checks for the Atrani blender hero camera controls (Task 5).
// Needs a dev server: ATRANI_URL=http://localhost:4321 node scripts/atrani-blender/check-controls.mjs
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const base = process.env.ATRANI_URL || 'http://localhost:4321';
const url = `${base}/concept-atrani-blender`;
// Task 10: the limits come from the manifest (they were a fixed +-65 / 8..60 before).
const { limits } = await (await fetch(`${base}/models/atrani-blender/manifest.json`)).json();
const [AZ_MIN, AZ_MAX] = limits.azimuthDeg, [POL_MIN, POL_MAX] = limits.polarDeg;
const shots = 'build/atrani-blender/shots';
await mkdir(shots, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
let failed = 0;
const errors = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failed++;
};
const wait = ms => new Promise(r => setTimeout(r, ms));

async function open(context) {
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('[data-blender-viewport]')?.dataset.state === 'ready', null, { timeout: 60000 });
  await wait(600);
  return page;
}
const orbit = page => page.evaluate(() => ({ az: window.__atraniBlender.azimuth, pol: window.__atraniBlender.polar, time: window.__atraniBlender.time }));
const near = (a, b, tol = 0.6) => Math.abs(a - b) <= tol;
async function settled(page) {
  let prev = await orbit(page);
  for (let i = 0; i < 30; i++) {
    await wait(200);
    const cur = await orbit(page);
    if (cur.az === prev.az && cur.pol === prev.pol) return cur;
    prev = cur;
  }
  return prev;
}
async function stage(page, name) {
  await page.locator('.model-stage').screenshot({ path: `${shots}/task5-${name}.png` });
}

// ---- wide stage with a mouse ----
const wide = await browser.newContext({ viewport: { width: 1440, height: 820 }, deviceScaleFactor: 1 });
let page = await open(wide);
const box = await page.locator('canvas[data-blender-canvas]').boundingBox();
const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
const start = await orbit(page);
check('start azimuth is 0', near(start.az, 0, 0.01), `${start.az.toFixed(2)}`);
check('start elevation is the hero elevation (10-18 deg)', start.pol > 10 && start.pol < 18, `${start.pol.toFixed(2)}`);
const enabled = await page.evaluate(() => [...document.querySelectorAll('[data-turn],[data-reset]')].every(b => !b.disabled));
check('turn and reset buttons are enabled', enabled);
check('canvas has touch-action pan-y', await page.evaluate(() => getComputedStyle(document.querySelector('canvas[data-blender-canvas]')).touchAction) === 'pan-y');
await stage(page, 'start-wide');

// Rest: the camera does not move for 3 s. (Since Task 7 the water keeps the loop going at 30 fps,
// so the frames themselves are compared under reduced motion further down.)
const a = await orbit(page);
await wait(3000);
const b = await orbit(page);
check('camera at rest: azimuth and elevation unchanged over 3 s', a.az === b.az && a.pol === b.pol, `${a.az} ${a.pol} -> ${b.az} ${b.pol}`);
const restFps = await page.evaluate(() => window.__atraniBlender.fps);
check('camera at rest: the loop only runs at the low rate (water)', restFps < 40, `${restFps.toFixed(1)} fps`);

async function mouseDrag(dx, dy) {
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  const n = 20;
  for (let i = 1; i <= n; i++) { await page.mouse.move(cx + (dx * i) / n, cy + (dy * i) / n); await wait(8); }
  await wait(120);
}
// Azimuth limits: dragging left of the canvas turns the camera to the +azimuth side.
await mouseDrag(-1300, 0);
const overR = await orbit(page);
check('dragging past the right limit stretches at most 6 deg', overR.az > AZ_MAX && overR.az <= AZ_MAX + 6.01, `${overR.az.toFixed(2)}`);
await page.mouse.up();
let s = await settled(page);
check(`right azimuth limit: springs back to ${AZ_MAX}`, near(s.az, AZ_MAX, 0.1), `${s.az.toFixed(2)}`);
await stage(page, 'limit-azimuth-right');
await mouseDrag(2600, 0);
await page.mouse.up();
s = await settled(page);
check(`left azimuth limit: rests at ${AZ_MIN}`, near(s.az, AZ_MIN, 0.1), `${s.az.toFixed(2)}`);
await stage(page, 'limit-azimuth-left');
// Elevation limits: dragging down raises the camera (as the orbit controls of three.js do).
await page.click('[data-reset]');
await wait(900);
s = await orbit(page);
check('reset returns to the start view', near(s.az, 0, 0.05) && near(s.pol, start.pol, 0.05), `${s.az.toFixed(2)} ${s.pol.toFixed(2)}`);
await mouseDrag(0, 900);
await page.mouse.up();
s = await settled(page);
check(`upper elevation limit: rests at ${POL_MAX}`, near(s.pol, POL_MAX, 0.1), `${s.pol.toFixed(2)}`);
await stage(page, 'limit-elevation-high');
await mouseDrag(0, -1500);
await page.mouse.up();
s = await settled(page);
check(`lower elevation limit: rests at ${POL_MIN}`, near(s.pol, POL_MIN, 0.1), `${s.pol.toFixed(2)}`);
await stage(page, 'limit-elevation-low');
// No jerk after the release at the limit: the camera is quiet.
const q1 = await orbit(page);
await wait(700);
const q2 = await orbit(page);
check('camera stopped at the limit', q1.az === q2.az && q1.pol === q2.pol);

// Keyboard and buttons.
await page.click('[data-reset]');
await wait(900);
await page.locator('canvas[data-blender-canvas]').focus();
await page.keyboard.press('ArrowRight');
await wait(500);
s = await orbit(page);
check('ArrowRight turns by 6 deg', near(s.az, 6, 0.05), `${s.az.toFixed(2)}`);
await page.keyboard.press('ArrowUp');
await wait(500);
s = await orbit(page);
check('ArrowUp raises by 6 deg', near(s.pol, start.pol + 6, 0.05), `${s.pol.toFixed(2)}`);
await page.keyboard.press('Home');
await wait(900);
s = await orbit(page);
check('Home resets', near(s.az, 0, 0.05) && near(s.pol, start.pol, 0.05));
await page.click('[data-turn="left"]');
await wait(600);
s = await orbit(page);
check('left button turns by -12 deg', near(s.az, -12, 0.05), `${s.az.toFixed(2)}`);
await page.click('[data-turn="down"]');
await wait(600);
s = await orbit(page);
check(`down button lowers by 12 deg (clamped at ${POL_MIN})`, near(s.pol, Math.max(POL_MIN, start.pol - 12), 0.05), `${s.pol.toFixed(2)}`);
for (let i = 0; i < 8; i++) await page.click('[data-turn="right"]');
await wait(900);
s = await orbit(page);
check('buttons never pass the limit', near(s.az, AZ_MAX, 0.05), `${s.az.toFixed(2)}`);
await page.close();
await wide.close();

// ---- reduced motion: instant turns ----
const calm = await browser.newContext({ viewport: { width: 1440, height: 820 }, reducedMotion: 'reduce' });
page = await open(calm);
// With reduced motion the water and boats stand still: frames at rest are identical, loop idle.
const ra = await page.locator('canvas[data-blender-canvas]').screenshot();
const rt1 = (await orbit(page)).time;
await wait(3000);
const rb = await page.locator('canvas[data-blender-canvas]').screenshot();
const rt2 = (await orbit(page)).time;
check('reduced motion, camera at rest: frames 3 s apart are identical', ra.equals(rb));
check('reduced motion, camera at rest: loop is idle', rt1 === rt2, `${rt1} -> ${rt2}`);
await page.click('[data-turn="right"]');
await wait(80);
s = await orbit(page);
check('reduced motion: the button turn is instant', near(s.az, 12, 0.05), `${s.az.toFixed(2)}`);
await page.click('[data-reset]');
await wait(80);
s = await orbit(page);
check('reduced motion: reset is instant', near(s.az, 0, 0.05));
await calm.close();

// ---- phone with real touches ----
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
page = await open(phone);
await page.evaluate(() => document.querySelector('.model-stage').scrollIntoView({ block: 'center' }));
await wait(300);
await stage(page, 'start-phone');
const pb = await page.locator('canvas[data-blender-canvas]').boundingBox();
const px = pb.x + pb.width / 2, py = pb.y + pb.height / 2;
const cdp = await phone.newCDPSession(page);
async function swipe(dx, dy, steps = 12) {
  const pt = (x, y) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(px, py) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(px + (dx * i) / steps, py + (dy * i) / steps) });
    await wait(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(700);
}
const scrollY = () => page.evaluate(() => scrollY);
await page.evaluate(() => scrollTo(0, 0));
await wait(200);
const pb0 = await page.locator('canvas[data-blender-canvas]').boundingBox();
let y0 = await scrollY();
let o0 = await orbit(page);
await swipe(0, -140);
let y1 = await scrollY();
let o1 = await orbit(page);
check('phone: a vertical swipe scrolls the page', y1 > y0 + 20, `${y0} -> ${y1}`);
check('phone: a vertical swipe leaves the azimuth alone', near(o1.az, o0.az, 0.01) && near(o1.pol, o0.pol, 0.01));
await page.evaluate(() => document.querySelector('.model-stage').scrollIntoView({ block: 'center' }));
await wait(300);
y0 = await scrollY();
await swipe(-150, 0);
y1 = await scrollY();
o1 = await orbit(page);
check('phone: a horizontal swipe changes the azimuth', Math.abs(o1.az) > 10, `${o1.az.toFixed(1)}`);
check('phone: a horizontal swipe does not scroll', Math.abs(y1 - y0) < 2, `${y0} -> ${y1}`);
await stage(page, 'phone-turned');
await phone.close();

check('no console or page errors', errors.length === 0, errors.slice(0, 2).join(' | '));
await browser.close();
if (failed) { console.log(`${failed} check(s) failed`); process.exit(1); }
console.log('all checks passed');
