// Packs the watercolour atlases of watercolor_web.py for `?wc=a`:
//   build/watercolor/web/wc-*.png -> public/models/atrani-blender/wc-*[.m].{webp,avif} and the `watercolor` block of manifest.json
// Every other file and every other field of the manifest stays as it is.
// Usage: node scripts/atrani-blender/watercolor_web.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const IN = join(ROOT, 'build/watercolor/web');
const OUT = join(ROOT, 'public/models/atrani-blender');
// Colour, not light: the second set is for phones. The shade map only serves small parts.
const JOBS = [
  ['wc-day-near', [['', 4096, 80, 58], ['.m', 2048, 80, 58]]],
  ['wc-day-far', [['', 2048, 80, 52], ['.m', 1024, 80, 55]]],
  ['wc-shade-near', [['', 1024, 80, 55]]],
  ['wc-paper', [['', 1024, 92, 78]]],
];

const files = {}, versions = {};
for (const [name, sizes] of JOBS) {
  for (const [suffix, size, webp, avif] of sizes) {
    // Blender rows start at the bottom; its PNGs are written top down, like the light atlases.
    const image = () => sharp(join(IN, `${name}.png`)).removeAlpha().resize(size, size, { kernel: 'lanczos3' });
    for (const [ext, data] of [
      ['webp', await image().webp({ quality: webp, effort: 5 }).toBuffer()],
      ['avif', await image().avif({ quality: avif, effort: 4, chromaSubsampling: '4:4:4' }).toBuffer()],
    ]) {
      const file = `${name}${suffix}.${ext}`;
      writeFileSync(join(OUT, file), data);
      files[file] = data.length;
      versions[file] = createHash('sha256').update(data).digest('hex').slice(0, 16);
      console.log(file, data.length);
    }
  }
}
const path = join(OUT, 'manifest.json');
const manifest = JSON.parse(readFileSync(path, 'utf8'));
manifest.watercolor = { look: 'v8-30', sun: JSON.parse(readFileSync(join(IN, 'sun.json'), 'utf8')), files, versions };
writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n');
