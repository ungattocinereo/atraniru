import test from 'node:test';
import assert from 'node:assert/strict';
import { aces, srgbEncode, finishFrame } from '../src/lib/atrani/post.mjs';

test('the tone curve is monotonic, keeps black and saturates to white', () => {
  assert.deepEqual(aces(0, 0, 0).map(v => Math.round(v * 1000)), [0, 0, 0]);
  let last = -1;
  for (const v of [0.01, 0.05, 0.18, 0.5, 1, 2, 4, 16]) { const [r] = aces(v, v, v); assert.ok(r > last && r <= 1, `${v} → ${r}`); last = r; }
  assert.ok(aces(100, 100, 100).every(v => v > 0.97));
  assert.ok(aces(0.18, 0.18, 0.18, 2)[0] > aces(0.18, 0.18, 0.18, 1)[0], 'exposure brightens');
  assert.ok(Math.abs(srgbEncode(1) - 1) < 1e-9); assert.equal(srgbEncode(0), 0);
});

const frame = (w, h, fill) => {
  const color = new Float32Array(w * h * 4), coverage = new Float32Array(w * h), matte = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) fill(i % w, Math.floor(i / w), (r, g, b, a, m) => { color.set([r * a, g * a, b * a, a], i * 4); coverage[i] = a; matte[i] = m; });
  return { width: w, height: h, color, coverage, matte };
};

test('soft edges keep the colour of the figure: no dark rim from premultiplied input', () => {
  // A grey figure whose right edge is half covered.
  const out = finishFrame(frame(8, 4, (x, y, put) => put(0.4, 0.4, 0.4, x < 4 ? 1 : x === 4 ? 0.5 : 0, x < 4 ? 255 : x === 4 ? 128 : 0)));
  const at = (x, y) => [...out.slice((y * 8 + x) * 4, (y * 8 + x) * 4 + 4)];
  const inside = at(1, 1), edge = at(4, 1), outside = at(7, 1);
  assert.equal(inside[3], 255); assert.equal(edge[3], 128); assert.equal(outside[3], 0);
  assert.ok(Math.abs(edge[0] - inside[0]) <= 1, `edge ${edge[0]} vs inside ${inside[0]}`);
});

test('pixels the tracer missed borrow a neighbouring colour for the matte to show', () => {
  const out = finishFrame(frame(8, 4, (x, y, put) => put(0.5, 0.2, 0.1, x < 4 ? 1 : 0, x < 5 ? 255 : 0)));
  const hole = [...out.slice((1 * 8 + 4) * 4, (1 * 8 + 4) * 4 + 4)], inside = [...out.slice((1 * 8 + 2) * 4, (1 * 8 + 2) * 4 + 4)];
  assert.equal(hole[3], 255);
  assert.ok(Math.abs(hole[0] - inside[0]) <= 1 && Math.abs(hole[2] - inside[2]) <= 1);
});

test('bloom spreads light past the silhouette and lifts the alpha there', () => {
  const lamp = (x, y, put) => { const on = x >= 30 && x < 34 && y >= 30 && y < 34; put(on ? 60 : 0, on ? 50 : 0, on ? 30 : 0, on ? 1 : 0, on ? 255 : 0); };
  const plain = finishFrame({ ...frame(64, 64, lamp), bloom: null });
  const glow = finishFrame({ ...frame(64, 64, lamp), bloom: { threshold: 1, strength: 0.6, radius: 0.05 } });
  const a = (buf, x, y) => buf[(y * 64 + x) * 4 + 3];
  assert.equal(a(plain, 38, 32), 0);
  assert.ok(a(glow, 38, 32) > 0, 'halo next to the lamp');
  assert.ok(a(glow, 38, 32) > a(glow, 46, 32), 'the halo falls off');
  assert.equal(a(glow, 63, 0), 0, 'far corner stays clear');
  assert.ok(glow[(32 * 64 + 38) * 4] > 0, 'the halo has the lamp colour');
});
