import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import sharp from 'sharp';
import { VIEW, VARIANTS, THEMES, HOME_FRAME, frameAzimuths } from '../src/lib/atrani/view.mjs';
import { LIMITS, IMAGE_DIR } from '../src/lib/atrani/delivery.mjs';
import { frameName } from '../src/lib/atrani/turn.mjs';
import { SCENE_DATE, DAY_HOUR } from '../src/lib/atrani/sun.mjs';

const dir = new URL(`../${IMAGE_DIR}/`, import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8'));

test('manifest records the view, the fan of angles and the sun', () => {
  assert.equal(manifest.version, 1);
  assert.deepEqual(manifest.azimuths, frameAzimuths());
  assert.equal(manifest.home, HOME_FRAME);
  assert.deepEqual(manifest.view, { azimuthDeg: VIEW.azimuthDeg, elevationDeg: VIEW.elevationDeg, vfovDeg: VIEW.vfovDeg, spanDeg: VIEW.spanDeg });
  assert.deepEqual(manifest.sun, { date: SCENE_DATE, hour: DAY_HOUR });
  assert.deepEqual(Object.keys(manifest.sets).sort(), THEMES.flatMap(t => VARIANTS.map(v => `${t}-${v}`)).sort());
});

for (const theme of THEMES) for (const variant of VARIANTS) {
  test(`${theme} ${variant}: poster and eleven frames, path-traced, in both formats and within the limits`, async () => {
    const set = manifest.sets[`${theme}-${variant}`];
    const entries = [['poster', set.poster, VIEW[variant].poster, frameName(theme, variant), HOME_FRAME], ...Array.from({ length: VIEW.frames }, (_, i) => ['frame', set.frames[i], VIEW[variant].frame, frameName(theme, variant, i), i])];
    assert.equal(set.frames.length, VIEW.frames);
    for (const [kind, entry, size, name, index] of entries) {
      assert.ok(entry, name);
      assert.equal(entry.file, name);
      assert.deepEqual([entry.width, entry.height], [...size], name);
      assert.equal(entry.azimuthDeg, manifest.azimuths[index], name);
      assert.equal(entry.raster, false, `${name} is a raster stand-in`);
      assert.ok(entry.spp >= 300 && entry.denoised, `${name}: ${entry.spp} spp`);
      for (const ext of ['avif', 'webp']) assert.ok(existsSync(new URL(`${name}.${ext}`, dir)), `${name}.${ext}`);
      const avif = statSync(new URL(`${name}.avif`, dir)).size;
      assert.equal(avif, entry.avifBytes, name);
      assert.ok(avif <= LIMITS[variant][kind], `${name}.avif is ${avif} bytes, limit ${LIMITS[variant][kind]}`);
    }
    // Decode the poster and the two extreme frames: real size, an alpha channel, clear corners, an opaque town.
    for (const name of [frameName(theme, variant), frameName(theme, variant, 0), frameName(theme, variant, VIEW.frames - 1)]) {
      for (const ext of ['avif', 'webp']) {
        const { data, info } = await sharp(new URL(`${name}.${ext}`, dir).pathname).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const size = name.endsWith('poster') ? VIEW[variant].poster : VIEW[variant].frame;
        assert.deepEqual([info.width, info.height], [...size], `${name}.${ext}`);
        const alpha = (x, y) => data[(y * info.width + x) * 4 + 3];
        assert.ok(alpha(2, 2) <= 2 && alpha(info.width - 3, 2) <= 2, `${name}.${ext}: top corners are transparent`);
        assert.ok(alpha(Math.round(info.width / 2), Math.round(info.height * 0.5)) >= 250, `${name}.${ext}: the town is opaque`);
      }
    }
  });
}
