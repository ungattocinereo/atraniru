import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const page=readFileSync('src/local-pages/concept-atrani-live.astro','utf8');
test('live miniature has its own noindex page and accessible controls',()=>{
  assert.match(page,/<meta name="robots" content="noindex, nofollow"/);
  for(const text of ['data-time="day"','data-time="evening"','data-turn="left"','data-turn="right"','data-reset','data-live-canvas','poster-day.webp','poster-mobile.webp']) assert.ok(page.includes(text),text);
  assert.doesNotMatch(page,/atrani-3d\/|amalfi-gate-3d\.ts/);
});
test('live scene contains no external model, texture, video or demo loaders',()=>{
  const files=readdirSync('src/scripts/atrani-live').filter(f=>f.endsWith('.ts'));
  for(const file of files){const source=readFileSync(`src/scripts/atrani-live/${file}`,'utf8');
    assert.doesNotMatch(source,/(GLTFLoader|OBJLoader|FBXLoader|TextureLoader|VideoTexture|WebGPURenderer|\.load\(|fetch\(|https?:\/\/)/,file);
  }
});
test('only the public paper panorama ships in a site build', t => {
  const dir = 'dist/_astro';
  if (!existsSync(dir)) return t.skip('Build the site to check the shipped panorama');
  const scripts = readdirSync(dir).filter(name => name.endsWith('.js'));
  assert.ok(scripts.some(name => name.startsWith('PaperScene.')), 'Expected the paper panorama bootstrap');
  assert.ok(!scripts.some(name => name.startsWith('concept-atrani-live.')), 'The local miniature must stay outside the release');
  const scene = scripts.find(name => name.startsWith('scene.'));
  assert.ok(scene, 'Expected the lazy-loaded Blender scene');
  const bytes = gzipSync(readFileSync(`${dir}/${scene}`)).length;
  assert.ok(bytes <= 350_000, `Compressed Blender scene: ${bytes} bytes`);
});
test('same-scene fallback images fit the 150 KB auxiliary asset budget',()=>{
  const dir='public/images/atrani-live';const files=readdirSync(dir).filter(f=>f.endsWith('.webp'));
  for (const name of ['poster-day', 'poster-evening', 'poster-mobile', 'poster-mobile-evening']) assert.ok(files.includes(name + '.webp'), name);
  const workerDir='dist/_astro';const workerBytes=existsSync(workerDir)?readdirSync(workerDir).filter(f=>/^bake\.worker.*\.js$/.test(f)).reduce((n,f)=>n+statSync(`${workerDir}/${f}`).size,0):0;
  const bytes=workerBytes+files.reduce((sum,f)=>sum+statSync(`${dir}/${f}`).size,0);assert.ok(bytes<=150_000,`Posters: ${bytes} bytes`);
});
