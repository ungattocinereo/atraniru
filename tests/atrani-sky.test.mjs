import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skyRadiance, skyEquirect } from '../src/lib/atrani/sky.mjs';
import { sunAt, DAY_HOUR } from '../src/lib/atrani/sun.mjs';

const sun = sunAt(DAY_HOUR).dir;
const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const norm = v => { const l = Math.hypot(...v); return v.map(c => c / l); };

test('the sky glows around the sun and is darker opposite it', () => {
  const near = skyRadiance(norm([sun[0], sun[1] + 0.15, sun[2]]), sun);
  const away = skyRadiance(norm([-sun[0], sun[1] + 0.15, -sun[2]]), sun);
  assert.ok(lum(near) > lum(away) * 2, `${lum(near)} vs ${lum(away)}`);
  for (const c of [...near, ...away]) assert.ok(Number.isFinite(c) && c >= 0);
});

test('away from the sun the zenith is a deeper blue than the horizon', () => {
  const zenith = skyRadiance([0, 1, 0], sun);
  const horizon = skyRadiance(norm([-sun[0], 0.05, -sun[2]]), sun);
  assert.ok(zenith[2] > zenith[0], 'zenith is blue');
  assert.ok(zenith[2] / zenith[0] > horizon[2] / horizon[0], 'horizon is paler');
});

test('the equirect map is RGBA, finite, normalised and warm-grey under the horizon', () => {
  const W = 64, H = 32;
  const map = skyEquirect(W, H, sun);
  assert.equal(map.length, W * H * 4);
  let upper = 0;
  for (let j = H / 2; j < H; j++) for (let i = 0; i < W; i++) upper += lum(map.slice((j * W + i) * 4, (j * W + i) * 4 + 3));
  upper /= (W * H) / 2;
  assert.ok(upper > 0.3 && upper < 1.2, `mean sky ${upper}`);
  for (const v of map) assert.ok(Number.isFinite(v) && v >= 0);
  const ground = map.slice(0, 3);
  assert.ok(ground[0] >= ground[2], 'ground is warm');
});
