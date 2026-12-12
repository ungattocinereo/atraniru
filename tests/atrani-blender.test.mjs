import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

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
  for (const suffix of ['', '.m']) {
    const near = s(`light-day-near${suffix}.avif`);
    const far = s(`light-day-far${suffix}.avif`);
    assert.ok(near > 0 && far > 0);
    const fallback = s(`light-day-near${suffix}.webp`) + s(`light-day-far${suffix}.webp`);
    assert.ok(near + far < fallback, `AVIF day atlas bytes exceed WebP at ${suffix || 'desktop'}`);
    assert.ok(s('town.glb') + near + far <= (suffix ? 3_000_000 : 3_450_000));
  }
  // Task 10: light-map islands per flat patch, clustered point UVs, welded corner colours
  assert.ok(s('town.glb') <= 2_000_000, `town.glb brotli: ${s('town.glb')}`);
});

test('glb stays under 450k vertices (task 10 unwrap)', t => {
  const p = 'build/atrani-blender/pack.json';
  if (!existsSync(p)) { t.skip('Run npm run atrani-blender:pack'); return; }
  const v = JSON.parse(readFileSync(p, 'utf8')).glb.vertices;
  assert.ok(v <= 450_000, `vertices: ${v}`);
});

// A visitor downloads one of the four. Painted paper grain compresses worse than the old render.
test('each poster fits 90 KB', () => {
  const d = 'public/images/atrani-blender';
  const names = ['poster-day','poster-night','poster-day-mobile','poster-night-mobile'].map(n => `${n}.avif`);
  for (const n of names) assert.ok(statSync(`${d}/${n}`).size <= 90_000, n);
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
  const page = readFileSync('src/local-pages/concept-atrani-blender.astro', 'utf8');
  const hero = readFileSync('src/components/BlenderHero.astro', 'utf8');
  assert.match(page, /noindex/); assert.match(page, /layouts\/Layout\.astro/);
  for (const t of ['data-blender-viewport','data-blender-canvas','data-turn="left"','data-turn="right"',
    'data-turn="up"','data-turn="down"','data-reset','data-moment="fireworks"','data-theme-toggle','aria-describedby'])
    assert.ok(hero.includes(t), t);
  assert.doesNotMatch(hero, /PanoramaStatistics|data-statistics-toggle/);
});
test('the scene has baked light only: no realtime lights or shadow maps', () => {
  for (const f of readdirSync('src/scripts/atrani-blender')) {
    const s = readFileSync(`src/scripts/atrani-blender/${f}`, 'utf8');
    assert.doesNotMatch(s, /(DirectionalLight|PointLight|AmbientLight|shadowMap)/, f);
  }
});
test('scene uses an unlit baked-light material and decodes sqrt atlases', () => {
  const m = readFileSync('src/scripts/atrani-blender/materials.ts', 'utf8');
  for (const u of ['uDay','uNight','uMix','uLightScale','uNightScale','uGlintDir','uGlintPos','uGlintStrength']) assert.ok(m.includes(u), u);
  assert.match(m, /dFdx/);
  const h = readFileSync('src/components/BlenderHero.astro', 'utf8');
  for (const p of ['poster-day','poster-night','poster-day-mobile','poster-night-mobile']) assert.ok(h.includes(p) || existsSync(`public/images/atrani-blender/${p}.avif`), p);
});

// ---- v2 festival night 2026 (scripts/atrani-blender/festival.py, src/scripts/atrani-blender/festival.ts)
test('festival night: flood atlas shipped and the whole night set fits its budget', () => {
  const m = manifest();
  assert.equal(typeof m.floodScale, 'number');
  assert.ok(m.floodScale > 0 && m.floodScale <= 8, `floodScale ${m.floodScale}`);
  for (const s of ['webp', 'm.webp']) assert.ok(m.files[`light-flood-near.${s}`] > 0, s);
  const t = n => m.transfer[n];
  const night = t('light-night-near.webp') + t('light-night-far.webp') + t('light-flood-near.webp');
  assert.ok(night <= 3_000_000, `night with floods: ${night}`);
  const nightM = t('light-night-near.m.webp') + t('light-night-far.m.webp') + t('light-flood-near.m.webp');
  assert.ok(nightM <= 1_500_000, `mobile night with floods: ${nightM}`);
  // what the browser needs: arches (west to east), the tree, the apse
  const f = m.festival;
  assert.ok(f && f.arches.length >= 8, 'arches');
  assert.ok(f.arches.every(a => a.centre.length === 2 && a.half > 1 && a.crown > 8 && typeof a.colour === 'string'));
  assert.ok(f.tree.height >= 10 && f.tree.radius > 1 && f.tree.base.length === 3);
  assert.ok(f.archCycle.length >= 4);
});

test('festival night: lamps carry _GLOW (colour + kind) and the festival kinds are present', async () => {
  const { NodeIO } = await import('@gltf-transform/core');
  const { EXTMeshoptCompression, KHRMeshQuantization } = await import('@gltf-transform/extensions');
  const { MeshoptDecoder } = await import('meshoptimizer');
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(`${dir}/town.glb`);
  const lamps = doc.getRoot().listNodes().find(n => n.getName() === 'lamps').getMesh().listPrimitives()[0];
  const g = lamps.getAttribute('_GLOW');
  assert.ok(g, '_GLOW on lamps');
  assert.equal(g.getElementSize(), 4);
  const kinds = new Set();
  const el = [];
  for (let i = 0; i < g.getCount(); i++) { g.getElement(i, el); kinds.add(Math.round(el[3] * 10)); }
  for (const k of [0, 1, 2, 3]) assert.ok(kinds.has(k), `kind ${k} in ${[...kinds]}`);
  for (const n of ['glass', 'town', 'terrain']) {
    const p = doc.getRoot().listNodes().find(x => x.getName() === n).getMesh().listPrimitives()[0];
    assert.equal(p.getAttribute('_GLOW'), null, n);
  }
});

// ---- round 3: the hills (scripts/atrani-blender/hills.py) ---------------------------------
test('hills: the far atlas carries the hills\' colour (albedo x light) and the plant strip', async () => {
  // Round 3: relief texels of light-{day|night}-far = terrain albedo x baked light; the top rows hold
  // one light-only 4 x 4 block per plant piece (bake.py far_combine / plant_strip_blocks).
  const { data, info } = await sharp(`${dir}/light-day-far.webp`).raw().toBuffer({ resolveWithObject: true });
  let green = 0, n = 0;
  for (let y = 40; y < info.height; y += 3) for (let x = 0; x < info.width; x += 3) {
    const i = (y * info.width + x) * info.channels;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    n++; if (g > r * 1.06 && g > b * 1.12) green++;
  }
  assert.ok(green / n > 0.15, `greenish texels ${(100 * green / n).toFixed(1)} %`);
  const src = readFileSync('scripts/atrani-blender/bake.py', 'utf8');
  assert.match(src, /def far_combine/); assert.match(src, /PLANT_STRIP/);
});

test('hills: relief corners carry alpha 0 (albedo atlas), plants alpha 1, no extra attributes', async () => {
  const { NodeIO } = await import('@gltf-transform/core');
  const { EXTMeshoptCompression, KHRMeshQuantization } = await import('@gltf-transform/extensions');
  const { MeshoptDecoder } = await import('meshoptimizer');
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(`${dir}/town.glb`);
  const p = doc.getRoot().listNodes().find(n => n.getName() === 'terrain').getMesh().listPrimitives()[0];
  assert.deepEqual(p.listSemantics().sort(), ['COLOR_0', 'POSITION', 'TEXCOORD_0']);
  const c = p.getAttribute('COLOR_0');
  assert.equal(c.getElementSize(), 4);
  let relief = 0, plants = 0;
  const el = [];
  for (let i = 0; i < c.getCount(); i++) { c.getElement(i, el); if (el[3] < 0.5) relief++; else plants++; }
  assert.ok(relief > 10_000 && plants > 5_000, `relief ${relief}, plants ${plants} vertices`);
  for (const n of ['town', 'landmarks', 'shore']) {
    const q = doc.getRoot().listNodes().find(x => x.getName() === n).getMesh().listPrimitives()[0].getAttribute('COLOR_0');
    let low = 0;
    for (let i = 0; i < q.getCount(); i += 7) { q.getElement(i, el); if (el[3] < 0.5) low++; }
    assert.equal(low, 0, `${n}: no alpha-0 corners outside the terrain`);
  }
});

test('hills: prepare report has real terrace steps and structured vegetation', t => {
  const p = 'build/atrani-blender/prepare.json';
  if (!existsSync(p)) { t.skip('Run npm run atrani-blender:prepare'); return; }
  const r = JSON.parse(readFileSync(p, 'utf8'));
  assert.ok(r.hills && r.hills.levels > 50 && r.hills.ledge_levels > 20, 'terrace and ledge levels');
  const k = r.vegetation.pieces;
  for (const kind of ['lemon', 'macchia', 'olive', 'cypress']) assert.ok(k[kind] > 10, `${kind}: ${k[kind]}`);
});

test('the shipped scene stays lazy-loaded and within its budget', t => {
  const dir = 'dist/_astro';
  if (!existsSync(dir)) return t.skip('Build the site to check the shipped panorama');
  const scripts = readdirSync(dir).filter(name => name.endsWith('.js'));
  assert.ok(scripts.some(name => name.startsWith('PaperScene.')), 'Expected the paper panorama bootstrap');
  const scene = scripts.find(name => name.startsWith('scene.'));
  assert.ok(scene, 'Expected the lazy-loaded Blender scene');
  const bytes = gzipSync(readFileSync(`${dir}/${scene}`)).length;
  assert.ok(bytes <= 350_000, `Compressed Blender scene: ${bytes} bytes`);
});
