// Screenshot of the live hero page with headless Chrome over the DevTools protocol (no npm packages).
// node live_shot.mjs OUT.png WIDTH HEIGHT [az=0] [time=45] [zoom=1] [url]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [out, w, h, az = '0', t = '45', zoom = '1', url = 'http://localhost:4361/hero-gaku-live.html?always=1&force=1'] = process.argv.slice(2);
const port = 9333 + Math.floor(Math.random() * 500);
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--use-angle=metal', '--enable-gpu',
  '--ignore-gpu-blocklist', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'liveshot-'))}`,
  'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let list;
for (let i = 0; i < 50; i++) { await sleep(200); try { list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (list.length) break; } catch {} }
const ws = new WebSocket(list.find(x => x.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result || m); pend.delete(m.id); } });
const cdp = (method, params = {}) => new Promise(r => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const mobile = +w < 600;
await cdp('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 2, mobile });
if (mobile) await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
await cdp('Page.navigate', { url });
const ev = async expr => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.value;
for (let i = 0; i < 80; i++) { await sleep(250); if (await ev('!!(window.__atraniLive && window.__atraniLive.stats && window.__atraniLive.stats().triangles > 0)')) break; }
await sleep(4500);                       // intro
await ev(`__atraniLive.setAz(${az}); __atraniLive.setZoom(${zoom}); __atraniLive.setTime(${t}); 1`);
await sleep(2500);                       // camera easing
await ev(`__atraniLive.setTime(${t}); __atraniLive.renderNow && __atraniLive.renderNow(); 1`);
await sleep(400);
const shot = await cdp('Page.captureScreenshot', { format: 'png' });
writeFileSync(out, Buffer.from(shot.data, 'base64'));
console.log(out, await ev('JSON.stringify(__atraniLive.stats())'));
ws.close(); chrome.kill();
