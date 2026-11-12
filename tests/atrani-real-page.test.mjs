import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const page = read('src/pages/concept-atrani-real.astro');
const figure = read('src/components/AtraniFigure.astro');
const entry = read('src/scripts/atrani-real.ts');
const script = read('src/scripts/atrani-figure.ts');
const turn = read('src/lib/atrani/turn.mjs');

test('page is a noindex copy of the concept with the figure component', () => {
  assert.match(page, /<meta name="robots" content="noindex, nofollow"/);
  assert.match(page, /<AtraniFigure\b/);
  assert.doesNotMatch(page, /data-city-viewport/);
  assert.match(page, /<h1[^>]*>\s*<span>АМАЛЬ<\/span>\s*<span>ФИГЕТЬ<\/span>\s*<\/h1>/);
  assert.match(page, /© OpenStreetMap contributors/);
  assert.doesNotMatch(page, /TINITALY/, 'the terrain model is no longer drawn');
  assert.match(page, /href="\/concept-amalfi-gate-3d"[^>]*>\s*Сравнить с миниатюрой/);
  assert.match(page, /\.\.\/scripts\/atrani-real\.ts/);
  for (const css of ['fonts.css', 'amalfi-gate-concept.css', 'amalfi-gate-3d.css', 'atrani-real.css']) assert.ok(page.includes(`styles/${css}`), css);
  for (const time of ['day', 'night']) assert.match(page, new RegExp(`data-city-time="${time}"`));
});

test('figure keeps the markup the hero layout styles, with the poster as the picture', () => {
  for (const needle of ['ag3-viewport', 'data-city-viewport', '<picture', 'class="ag3-poster', 'class="ag3-caption"', 'class="ag3-view-controls"', 'data-city-base', 'data-city-frames', 'data-city-home']) assert.ok(figure.includes(needle), needle);
  const poster = figure.match(/<img class="ag3-poster[^>]*>/)?.[0] ?? '';
  for (const attr of ['data-city-poster', 'fetchpriority="high"', 'width=', 'height=', 'alt=']) assert.ok(poster.includes(attr), `poster ${attr}`);
  assert.doesNotMatch(poster, /loading="lazy"/);
  assert.match(figure, /<source media="\(max-width: 600px\)" type="image\/avif"/);
  assert.match(figure, /<source type="image\/avif"/);
  assert.equal([...figure.matchAll(/data-city-frame\b/g)].length, 2, 'two blending layers');
  assert.match(figure, /data-city-veil/);
  assert.doesNotMatch(figure, /<canvas/);
  const frames = [...figure.matchAll(/<img class="atr-frame[^>]*>/g)].map(m => m[0]);
  assert.equal(frames.length, 3);
  for (const img of frames) { assert.doesNotMatch(img, /\ssrc=/, 'frames load from script only'); assert.match(img, /aria-hidden="true"/); }
});

test('controls are just left, reset, right — dead until the script arrives', () => {
  const buttons = [...figure.matchAll(/<button[^>]*>/g)].map(m => m[0]);
  const want = [['data-city-turn="left"', 'Повернуть город влево'], ['data-city-reset', 'Вернуть исходный ракурс'], ['data-city-turn="right"', 'Повернуть город вправо']];
  assert.equal(buttons.length, want.length);
  for (const [attr, label] of want) {
    const b = buttons.find(tag => tag.includes(attr));
    assert.ok(b, attr); assert.ok(b.includes(' disabled'), `${attr} disabled`); assert.ok(b.includes(`aria-label="${label}"`), label);
  }
  const css = read('src/styles/atrani-real.css');
  assert.match(css, /\.atr-city:not\(\[data-ready\]\) \.ag3-view-controls/);
  assert.match(css, /\.atr-city\[data-save\] \.ag3-view-controls/);
  assert.match(css, /touch-action: pan-y/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('no sliders, no Google material, no fps counter in the public markup', () => {
  for (const src of [page, figure]) {
    assert.doesNotMatch(src, /\brange\b/);
    assert.doesNotMatch(src, /Google/);
    assert.doesNotMatch(src, /\bfps\b/i);
  }
});

test('the page script has no 3D engine in it and stays small', () => {
  for (const [name, src] of [['atrani-real.ts', entry], ['atrani-figure.ts', script], ['turn.mjs', turn]]) {
    const imports = [...src.matchAll(/from\s+'([^']+)'|import\s+'([^']+)'|import\(\s*'([^']+)'/g)].map(m => m[1] ?? m[2] ?? m[3]);
    for (const spec of imports) {
      assert.doesNotMatch(spec, /three|pathtracer|oidn|webgpu|atrani-3d/, `${name} imports ${spec}`);
      assert.ok(spec.startsWith('.'), `${name}: bare import ${spec}`);
    }
  }
  assert.deepEqual([...script.matchAll(/from\s+'([^']+)'/g)].map(m => m[1]), ['../lib/atrani/turn.mjs']);
  const bytes = gzipSync(Buffer.from(script + turn)).length;
  assert.ok(bytes <= 6144, `figure code is ${bytes} bytes gzipped as source`);
  assert.doesNotMatch(script, /navigator\.gpu|getContext\(/);
  for (const needle of ['saveData', 'prefers-reduced-motion', 'setPointerCapture', 'requestAnimationFrame', "root.dataset.scene"]) assert.ok(script.includes(needle), needle);
});

test('the live scene of the first attempt is gone from the site sources', () => {
  assert.ok(!existsSync(new URL('../src/scripts/atrani-real', import.meta.url)));
  const lib = readdirSync(new URL('../src/lib/atrani', import.meta.url));
  assert.ok(!lib.includes('ao.mjs'));
  // The render scene lives outside src/, so Astro never bundles it.
  assert.ok(existsSync(new URL('../tools/atrani-render/src/main.js', import.meta.url)));
});

// The old miniature is untracked in git, so its files are pinned by content hash taken before this work started.
const PROTECTED = [
  ['src/scripts/atrani-3d/architecture.ts', '705e8a826f854d06f43ec38cf00ea9811bc0da0ce750e06a513e5fb09d43bf79'],
  ['src/scripts/atrani-3d/coast.ts', 'e4b89297282fcbcca659469469b1e8130c84d6a8370ab3b09ec37c05ee6a56b6'],
  ['src/scripts/atrani-3d/scene.ts', '0dc45ea9607a864e6862982d076a6dce22b78b276084b3b4d71cd3ce3808385c'],
  ['src/scripts/atrani-3d/shoreline.ts', 'bbb3e3fd13f7c2d01c468dceb2b734048b2cf9fdf27d9e7beca4b0b1f380643b'],
  ['src/scripts/atrani-3d/water.ts', '54c804217c7a7df6164d8c76208559181ce989a6db61fcf949ef19ddbd995b75'],
  ['src/scripts/amalfi-gate-3d.ts', '039fbd8911bee4ed668c16b46b52fb6cb1112d97b0311c83615987e2b9271238'],
  ['src/pages/concept-amalfi-gate-3d.astro', '2b410b0cb0fa6a6b4a83bad65ac54ee802e3768a6797651b6a7dbb8e0a74ca44'],
  ['src/styles/amalfi-gate-3d.css', 'ac58e074f3f615451ac4bbfef084f48919e7890192f34c5a953f0956e21d7d3d'],
  ['src/styles/amalfi-gate-concept.css', 'aee86ebb12a8659e9bee07293500aeba1e08e56d409bf9ec3245ff47c33fae3e'],
];

test('the old miniature and its styles are untouched', () => {
  for (const [path, sha] of PROTECTED) assert.equal(createHash('sha256').update(readFileSync(new URL(`../${path}`, import.meta.url))).digest('hex'), sha, path);
  execFileSync('git', ['diff', '--quiet', '--', ...PROTECTED.map(([p]) => p)], { cwd: new URL('..', import.meta.url) });
});
