// Task 3: build/atrani-blender -> public/models/atrani-blender
//   export.py        -> town.raw.glb, export.json   (Blender)
//   atlas_raw.py     -> light-*.f32, atlas-raw.json (Blender, sqrt-encoded floats)
//   gltf-transform   -> town.glb (weld exact only, quantize, meshopt)
//   sharp            -> light-{day|night}-{near|far}[.m].webp and selected AVIF variants
//   manifest.json
// Usage: node scripts/atrani-blender/pack.mjs [--skip-blender]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BUILD = join(ROOT, 'build/atrani-blender');
const OUT = join(ROOT, 'public/models/atrani-blender');
const BLENDER = process.env.BLENDER || '/Applications/Blender.app/Contents/MacOS/Blender';

export const SIZES = { near: 4096, far: 2048 };          // contract; `.m` is half
export const DEFAULT_LIMITS = { azimuthDeg: [-45, 65], polarDeg: [8, 60] };
const QUALITY = 82;
// Round 3: the day far atlas carries the hills' colour (albedo x light, bake.py far_combine), so it
// holds real detail now; q76 keeps the initial day transfer inside the 4.5 MB page budget.
const FAR_DAY_QUALITY = 76;
// Preserve atlas dimensions and UVs. AVIF 4:4:4 preserves the raw RGB light
// channels better on dark texels, while WebP remains available as fallback.
const AVIF_QUALITY = {
  'light-day-near': { desktop: 45, mobile: 58 },
  'light-day-far': { desktop: 45, mobile: 45 },
  'light-night-near': { desktop: 45, mobile: 45 },
};
// ATRANI_NIGHT_MAX only exercises the fallback below (test runs); the budget is 3 MB.
const NIGHT_MAX = Number(process.env.ATRANI_NIGHT_MAX) || 3_000_000;
const WELD_TOL = 0;       // exact merge of position + COLOR_0 + TEXCOORD_0 + _PHASE
const UV_BITS = 13;       // 16 bits cost ~80 KB (brotli) more, 14 ~35 KB, 12 would be a full texel of a 4096 atlas

// Blender (x, y, z), Z up -> glTF (x, z, -y), Y up
const toGltf = ([x, y, z]) => [x, z, -y].map(v => +(v + 0).toFixed(4));

function runBlender(args, label) {
  const r = spawnSync(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', ...args],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) { process.stderr.write(r.stdout + r.stderr); throw new Error(`${label} failed`); }
  return r.stdout;
}

// ---- atlases ---------------------------------------------------------------

/** 16-bit RGB PNG from a Uint16Array (no colour chunks: values stay as they are). */
export function png16(u16, w, h) {
  const row = w * 6;
  const raw = Buffer.alloc((row + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (row + 1) + 1;
    for (let i = 0; i < w * 3; i++) raw.writeUInt16BE(u16[y * w * 3 + i], o + i * 2);
  }
  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8);
    b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 16; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * sqrt-encoded float RGB (already `sqrt(clamp(linear/scale))`) -> WebP or AVIF.
 * 16-bit PNG in, resize in 16 bit, 8-bit out: no gamma step anywhere.
 */
export async function encodeAtlas(f32, w, h, outSize, quality = QUALITY, format = 'webp') {
  const u16 = new Uint16Array(f32.length);
  for (let i = 0; i < f32.length; i++) u16[i] = Math.round(Math.min(1, Math.max(0, f32[i])) * 65535);
  let img = sharp(png16(u16, w, h));
  if (outSize !== w) img = img.resize(outSize, outSize, { kernel: outSize > w ? 'cubic' : 'lanczos3', fit: 'fill' });
  const encoded = format === 'avif'
    ? img.avif({ quality, effort: 4, chromaSubsampling: '4:4:4' })
    : img.webp({ quality, effort: 5 });
  return encoded.toBuffer();
}

function readF32(path) {
  const b = readFileSync(path);
  return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
}

/** Decode a packed atlas and compare reference texels with the EXR values. */
async function texelCheck(name, file, meta, scale) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const k = info.width / meta.width;
  const rows = [];
  for (const s of meta.samples) {
    const sum = [0, 0, 0]; let n = 0;
    for (let y = Math.round(s.y * k); y < Math.round((s.y + s.block) * k); y++)
      for (let x = Math.round(s.x * k); x < Math.round((s.x + s.block) * k); x++) {
        for (let c = 0; c < 3; c++) sum[c] += data[(y * info.width + x) * info.channels + c];
        n++;
      }
    const decoded = sum.map(v => (v / n / 255) ** 2 * scale);     // linear = stored^2 * scale
    rows.push({ file: name, x: s.x, y: s.y, exr: s.linear.map(v => +v.toFixed(5)),
      webp: decoded.map(v => +v.toFixed(5)),
      relErr: +Math.max(...decoded.map((v, c) => Math.abs(v - s.linear[c]) / Math.max(s.linear[c], 1e-6))).toFixed(4) });
  }
  return rows;
}

async function packAtlases(bake, raw) {
  const files = [];
  const checks = [];
  const log = [];
  const build = async (when, k, opts = {}) => {
    const name = `light-${when}-${k}`;
    const meta = raw.atlases[name];
    const f32 = readF32(join(BUILD, `${name}.f32`));
    const full = opts.full ?? SIZES[k];
    const scale = meta.scale;
    let quality = opts.quality ?? QUALITY;
    const outs = {};
    for (const [suffix, size] of [['webp', full], ['m.webp', full / 2]]) {
      const buf = await encodeAtlas(f32, meta.width, meta.height, size, quality);
      outs[suffix] = buf;
      writeFileSync(join(OUT, `${name}.${suffix}`), buf);
      files.push(`${name}.${suffix}`);
      const avifQuality = AVIF_QUALITY[name]?.[suffix === 'webp' ? 'desktop' : 'mobile'];
      if (avifQuality !== undefined) {
        const avifFile = `${name}.${suffix.replace('webp', 'avif')}`;
        const avif = await encodeAtlas(f32, meta.width, meta.height, size, avifQuality, 'avif');
        writeFileSync(join(OUT, avifFile), avif);
        files.push(avifFile);
        log.push(`${avifFile}: ${size}px q${avifQuality} ${avif.length} B`);
      }
    }
    log.push(`${name}: ${full}px q${quality} ${outs['webp'].length} B, mobile ${outs['m.webp'].length} B`);
    checks.push(...await texelCheck(name, join(OUT, `${name}.webp`), meta, scale));
    return outs['webp'].length;
  };
  await build('day', 'near'); await build('day', 'far', { quality: FAR_DAY_QUALITY });
  // the night set (near + far + the festival flood atlas) must fit the budget:
  // quality 82 -> 70 -> near at 2048
  const flood = raw.atlases['light-flood-near'] ? (bake.atlases?.flood ?? SIZES.far) : 0;
  const steps = [{}, { quality: 70 }, { quality: 70, full: SIZES.near / 2 }];
  for (const [i, st] of steps.entries()) {
    const a = await build('night', 'near', st);
    const b = await build('night', 'far', st.quality ? { quality: st.quality } : {});
    const c = flood ? await build('flood', 'near', { full: flood, ...(st.quality ? { quality: st.quality } : {}) }) : 0;
    if (a + b + c <= NIGHT_MAX) break;
    if (i === steps.length - 1) log.push('WARNING: night atlases exceed the budget');
  }
  return { files: [...new Set(files)], checks, log };
}

// ---- glb -------------------------------------------------------------------

async function packGlb() {
  await MeshoptEncoder.ready; await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(join(BUILD, 'town.raw.glb'));
  const count = () => doc.getRoot().listMeshes().reduce((n, m) =>
    n + m.listPrimitives().reduce((k, p) => k + p.getAttribute('POSITION').getCount(), 0), 0);
  const verticesBefore = count();
  // The browser material is unlit and derives flat normals from derivatives: no NORMAL.
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) p.setAttribute('NORMAL', null);
  await doc.transform(
    dedup(),
    // no normals any more: merge vertices that share position, colour, UV and _PHASE
    weld({ tolerance: WELD_TOL }),
    prune(),
    // meshopt() = reorder + quantize (with the octahedral-filter-friendly pattern) + extension
    meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeColor: 8, quantizeTexcoord: UV_BITS, quantizeGeneric: 16 }),
  );
  await io.write(join(OUT, 'town.glb'), doc);
  let triangles = 0;
  const attrs = {};
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    for (const p of mesh.listPrimitives()) {
      triangles += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
      attrs[node.getName()] = p.listSemantics();
    }
  }
  return { triangles, attrs, verticesBefore, vertices: count() };
}

// ---- festival night (v2, scripts/atrani-blender/festival.py) ------------------

/** What the browser needs of the festival night, in glTF coordinates (Y up). */
function festivalBlock(bake) {
  const p = join(BUILD, 'festival.json');
  if (!existsSync(p) || !bake.floodScale) return null;
  const f = JSON.parse(readFileSync(p, 'utf8'));
  const r = v => +v.toFixed(2);
  const t = f.tree;
  return {
    // LED cone tree: base centre (x, y of the cone foot, z), height and foot radius of the cone
    tree: { base: toGltf([t.base[0], t.base[1], t.body_z]), height: t.height, radius: t.radius },
    // arches west to east: front-face centre (x, z), half width, opening ends, crown height,
    // fixed colour, cycle (false = the static blue arch under the church bastion)
    arches: f.arches.map(a => ({ centre: [r(a.centre[0]), r(-a.centre[1])], half: r(a.width / 2),
      ends: [[r(a.ends[0][0]), r(-a.ends[0][1])], [r(a.ends[1][0]), r(-a.ends[1][1])]],
      crown: r(a.crown), colour: a.colour, cycle: a.cycle !== false })),
    apse: { centre: toGltf([70.0, 7.2, 34.0]) },
    archCycle: ['viola', 'rosa', 'blu', 'ambra', 'magenta', 'ciano', 'bianco', 'verde'],
  };
}

// ---- main ------------------------------------------------------------------

export async function pack({ skipBlender = false } = {}) {
  const t0 = Date.now();
  mkdirSync(OUT, { recursive: true });
  const prepare = JSON.parse(readFileSync(join(BUILD, 'prepare.json'), 'utf8'));
  const bake = JSON.parse(readFileSync(join(BUILD, 'bake.json'), 'utf8'));
  if (!skipBlender) {
    runBlender([join(ROOT, 'blender/Atrani-web.blend'), '--python', 'scripts/atrani-blender/export.py'], 'export.py');
    runBlender(['--python', 'scripts/atrani-blender/atlas_raw.py', '--', BUILD], 'atlas_raw.py');
  }
  const exp = JSON.parse(readFileSync(join(BUILD, 'export.json'), 'utf8'));
  const raw = JSON.parse(readFileSync(join(BUILD, 'atlas-raw.json'), 'utf8'));
  const glb = await packGlb();
  const atlas = await packAtlases(bake, raw);

  const manifestPath = join(OUT, 'manifest.json');
  let limits = DEFAULT_LIMITS;
  if (existsSync(manifestPath)) {
    try { limits = JSON.parse(readFileSync(manifestPath, 'utf8')).limits ?? DEFAULT_LIMITS; } catch { /* rewrite */ }
  }
  const focus = toGltf(prepare.focus);
  const files = {};
  for (const f of ['town.glb', ...atlas.files].sort())
    files[f] = statSync(join(OUT, f)).size;
  // over the network: town.glb is served as precompressed Brotli, WebP does not shrink further
  const transfer = {};
  const atlasVersions = {};
  for (const f of Object.keys(files)) {
    const b = readFileSync(join(OUT, f));
    if (f !== 'town.glb') atlasVersions[f] = createHash('sha256').update(b).digest('hex').slice(0, 16);
    transfer[f] = f.endsWith('.glb')
      ? zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length } }).length
      : b.length;
  }
  const bmin = prepare.bounds.min, bmax = prepare.bounds.max;
  const festival = festivalBlock(bake);
  const manifest = {
    version: 1,
    quality: bake.quality,
    lightScale: bake.lightScale,
    nightScale: bake.nightScale,
    ...(bake.floodScale ? { floodScale: bake.floodScale } : {}),
    lightEncoding: 'sqrt',
    bounds: { min: toGltf([bmin[0], bmax[1], bmin[2]]), max: toGltf([bmax[0], bmin[1], bmax[2]]) },
    focus,
    heroCamera: { position: toGltf(prepare.heroCamera.position), target: focus, fovDeg: exp.camera.fovDeg },
    seaLevel: prepare.seaLevel ?? 0,
    limits,
    triangles: Math.round(glb.triangles),
    ...(festival ? { festival } : {}),
    files,
    transfer,
    atlasVersions,
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  const result = { manifest, glb, atlas, seconds: +((Date.now() - t0) / 1000).toFixed(1) };
  writeFileSync(join(BUILD, 'pack.json'), JSON.stringify({ ...result, manifest: undefined }, null, 2) + '\n');
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const r = await pack({ skipBlender: process.argv.includes('--skip-blender') });
  console.log(r.atlas.log.join('\n'));
  console.log('texel check (linear = stored^2 * scale):');
  for (const c of r.atlas.checks) console.log(' ', JSON.stringify(c));
  console.log(`town.glb ${r.manifest.files['town.glb']} B, ${r.manifest.triangles} triangles, ${r.seconds} s`);
}
