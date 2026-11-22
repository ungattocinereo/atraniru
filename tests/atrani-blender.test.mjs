import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';

test('prepare report keeps the scene inside its budget', t => {
  const p = 'build/atrani-blender/prepare.json';
  if (!existsSync(p)) { t.skip('Run npm run atrani-blender:prepare'); return; }
  const r = JSON.parse(readFileSync(p, 'utf8'));
  assert.deepEqual(Object.keys(r.triangles).sort(),
    ['boats','glass','gull','lamps','landmarks','props','shore','terrain','town']);
  assert.ok(r.total <= 350_000, `triangles: ${r.total}`);
  assert.ok(r.triangles.terrain <= 60_000);
  assert.ok(r.bounds.max[0] - r.bounds.min[0] <= 1400);
  assert.ok(r.boats >= 6);
});
test('the source blend is never written', () => {
  const src = readFileSync('scripts/atrani-blender/prepare.py', 'utf8');
  assert.match(src, /save_as_mainfile/);
  assert.doesNotMatch(src, /save_mainfile\(\s*\)/);
});
test('bake produces four linear atlases', t => {
  const p = 'build/atrani-blender/bake.json';
  if (!existsSync(p)) { t.skip('Run npm run atrani-blender:bake'); return; }
  const b = JSON.parse(readFileSync(p, 'utf8'));
  assert.equal(b.atlases.near, 4096); assert.equal(b.atlases.far, 2048);
  assert.ok(b.lightScale >= 1 && b.lightScale <= 4);
  for (const f of ['day-near','day-far','night-near','night-far'])
    assert.ok(statSync(`build/atrani-blender/light-${f}.exr`).size > 100_000, f);
});

// ---- task 3: export and pack -------------------------------------------------
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';
import zlib from 'node:zlib';
const dir = 'public/models/atrani-blender';
const manifest = () => JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8'));

test('manifest matches the artifact contract', () => {
  const m = manifest();
  assert.equal(m.version, 1);
  assert.ok(m.triangles <= 350_000);
  // Task 10: chosen by looking (docs/concepts/atrani-blender.md): west of -45 the real western
  // headland stands between the camera and the town; east the view holds to 65; 8..60 tilt.
  assert.deepEqual(m.limits, { azimuthDeg: [-45, 65], polarDeg: [8, 60] });
  for (const f of Object.keys(m.files)) assert.equal(statSync(`${dir}/${f}`).size, m.files[f], f);
  assert.equal(m.lightEncoding, 'sqrt');
  const br = zlib.brotliCompressSync(readFileSync(`${dir}/town.glb`), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
  assert.ok(Math.abs(m.transfer['town.glb'] - br) / br <= 0.01, `brotli ${m.transfer['town.glb']} vs ${br}`);
  for (const f of Object.keys(m.files)) assert.ok(m.transfer[f] > 0, f);
  assert.equal(typeof m.nightScale, 'number');
  assert.equal(typeof m.lightScale, 'number');
  assert.ok(['draft', 'final'].includes(m.quality));
  // glTF coordinates: Y up
  assert.ok(m.bounds.max[1] > m.bounds.min[1] && m.bounds.max[1] > 300);
  assert.ok(m.bounds.min[2] < m.bounds.max[2]);
  assert.deepEqual(m.heroCamera.target, m.focus);
  assert.ok(m.heroCamera.fovDeg > 10 && m.heroCamera.fovDeg < 60);
  assert.ok(m.heroCamera.position[1] > 0 && m.heroCamera.position[2] > 0);
  for (const when of ['day', 'night']) for (const k of ['near', 'far'])
    for (const s of ['webp', 'm.webp']) assert.ok(m.files[`light-${when}-${k}.${s}`] > 0);
});

test('network budgets hold', () => {
  const s = n => manifest().transfer[n];
  const day = s('town.glb') + s('light-day-near.webp') + s('light-day-far.webp');
  const night = s('light-night-near.webp') + s('light-night-far.webp');
  assert.ok(day <= 4_150_000, `day: ${day}`);          // 4.5 МБ минус 350 КБ кода
  assert.ok(night <= 3_000_000, `night: ${night}`);
  const dayM = s('town.glb') + s('light-day-near.m.webp') + s('light-day-far.m.webp');
  assert.ok(dayM <= 3_000_000, `mobile day: ${dayM}`);
  // Task 10: light-map islands per flat patch, clustered point UVs, welded corner colours
  assert.ok(s('town.glb') <= 2_000_000, `town.glb brotli: ${s('town.glb')}`);
});

test('glb stays under 450k vertices (task 10 unwrap)', t => {
  const p = 'build/atrani-blender/pack.json';
  if (!existsSync(p)) { t.skip('Run npm run atrani-blender:pack'); return; }
  const v = JSON.parse(readFileSync(p, 'utf8')).glb.vertices;
  assert.ok(v <= 450_000, `vertices: ${v}`);
});

test('posters fit 150 KB', () => {
  const d = 'public/images/atrani-blender';
  const names = ['poster-day','poster-night','poster-day-mobile','poster-night-mobile'].map(n => `${n}.webp`);
  assert.ok(names.reduce((s, n) => s + statSync(`${d}/${n}`).size, 0) <= 150_000);
});
test('final bake is shipped', () => {
  assert.equal(JSON.parse(readFileSync('public/models/atrani-blender/manifest.json', 'utf8')).quality, 'final');
});
test('measured scene meets the spec', t => {
  const p = 'build/atrani-blender/measurements.json';
  if (!existsSync(p)) { t.skip('Run npm run atrani-blender:verify'); return; }
  const m = JSON.parse(readFileSync(p, 'utf8'));
  assert.ok(m.drawCalls <= 60); assert.ok(m.fpsIdle >= 58); assert.ok(m.fpsFireworks >= 55);
  assert.ok(m.readyMs <= 3000);
  assert.ok(m.transferBytes.initial <= 4_500_000); assert.ok(m.transferBytes.night <= 3_000_000);
  assert.ok(m.transferBytes.initial + m.transferBytes.night <= 8_000_000);
});

test('glb exposes the nine named groups', async () => {
  const { NodeIO } = await import('@gltf-transform/core');
  const { EXTMeshoptCompression, KHRMeshQuantization } = await import('@gltf-transform/extensions');
  const { MeshoptDecoder } = await import('meshoptimizer');
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(`${dir}/town.glb`);
  const names = doc.getRoot().listScenes()[0].listChildren().map(n => n.getName()).sort();
  assert.deepEqual(names, ['boats','glass','gull','lamps','landmarks','props','shore','terrain','town']);
  const glass = doc.getRoot().listNodes().find(n => n.getName() === 'glass').getMesh().listPrimitives()[0];
  assert.ok(glass.getAttribute('_PHASE')); assert.ok(glass.getAttribute('COLOR_0'));
  // attribute contract per group
  const byName = n => doc.getRoot().listNodes().find(x => x.getName() === n);
  for (const g of ['terrain', 'town', 'landmarks', 'shore', 'props']) {
    const p = byName(g).getMesh().listPrimitives()[0];
    assert.equal(p.getAttribute('NORMAL'), null, g);
    for (const a of ['POSITION', 'COLOR_0', 'TEXCOORD_0']) assert.ok(p.getAttribute(a), `${g} ${a}`);
    assert.equal(p.getAttribute('_PHASE'), null, g);
  }
  for (const g of ['glass', 'lamps', 'gull']) assert.equal(byName(g).getMesh().listPrimitives()[0].getAttribute('TEXCOORD_0'), null, g);
  assert.ok(byName('lamps').getMesh().listPrimitives()[0].getAttribute('_PHASE'));
  const boats = byName('boats').listChildren();
  for (const b of boats) { const p = b.getMesh().listPrimitives()[0]; assert.ok(p.getAttribute('TEXCOORD_0') && p.getAttribute('COLOR_0') && !p.getAttribute('NORMAL')); }
  assert.ok(boats.length >= 6 && boats.every(b => /^boat\.\d{3}$/.test(b.getName()) && b.getMesh()));
  // _PHASE keeps its 0..1 range and more than one value after compression
  const ph = glass.getAttribute('_PHASE');
  const vals = new Set(); let lo = 1, hi = 0;
  for (let i = 0; i < ph.getCount(); i++) { const v = ph.getScalar(i); vals.add(v.toFixed(3)); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  assert.ok(lo >= 0 && hi <= 1.0001 && vals.size > 20, `phase ${lo}..${hi}, ${vals.size} values`);
});

test('atlas encoding is sqrt with no gamma step', async () => {
  const { encodeAtlas } = await import('../scripts/atrani-blender/pack.mjs');
  const scale = 2, w = 4;
  const lin = [0, 0.01, 0.25, 0.5, 1, 1.9, 2, 5];       // linear light, incl. over-range
  const f32 = new Float32Array(w * w * 3);
  lin.forEach((v, i) => f32.fill(Math.sqrt(Math.min(1, v / scale)), i * 6, i * 6 + 6)); // 2 px = 1 value
  const webp = await encodeAtlas(f32, w, w, w, 100);
  const { data, info } = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
  lin.forEach((v, i) => {
    const px = i * 2, stored = data[px * info.channels] / 255;
    const back = stored * stored * scale;
    assert.ok(Math.abs(back - Math.min(v, scale)) < 0.03 + 0.03 * v, `${v} -> ${back}`);
  });
});

test('build wrapper validates --quality before running anything', () => {
  const r = spawnSync('node', ['scripts/atrani-blender/build.mjs', '--quality', 'bogus'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  const src = readFileSync('scripts/atrani-blender/build.mjs', 'utf8');
  assert.match(src, /'--quality', quality/);
});
test('concept page is noindex and carries every control', () => {
  const page = readFileSync('src/pages/concept-atrani-blender.astro', 'utf8');
  const hero = readFileSync('src/components/BlenderHero.astro', 'utf8');
  assert.match(page, /noindex/); assert.match(page, /layouts\/Layout\.astro/);
  for (const t of ['data-blender-viewport','data-blender-canvas','data-turn="left"','data-turn="right"',
    'data-turn="up"','data-turn="down"','data-reset','data-moment="fireworks"','data-theme-toggle','aria-describedby'])
    assert.ok(hero.includes(t), t);
  assert.doesNotMatch(hero, /PanoramaStatistics|data-statistics-toggle/);
});
test('3GS files are not imported for anything but copy and icons', () => {
  for (const f of readdirSync('src/scripts/atrani-blender')) {
    const s = readFileSync(`src/scripts/atrani-blender/${f}`, 'utf8');
    assert.doesNotMatch(s, /atrani-live\/(?!copy)/, f);
    assert.doesNotMatch(s, /(DirectionalLight|PointLight|AmbientLight|shadowMap)/, f);
  }
});
test('scene uses an unlit baked-light material and decodes sqrt atlases', () => {
  const m = readFileSync('src/scripts/atrani-blender/materials.ts', 'utf8');
  for (const u of ['uDay','uNight','uMix','uLightScale','uNightScale','uGlintDir','uGlintPos','uGlintStrength']) assert.ok(m.includes(u), u);
  assert.match(m, /dFdx/);
  const h = readFileSync('src/components/BlenderHero.astro', 'utf8');
  for (const p of ['poster-day','poster-night','poster-day-mobile','poster-night-mobile']) assert.ok(h.includes(p) || existsSync(`public/images/atrani-blender/${p}.webp`), p);
});
