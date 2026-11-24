"""Atrani atlases: EXR -> raw float32 files that pack.mjs can read.

Run (by pack.mjs):  Blender -b --factory-startup --python atlas_raw.py -- <build dir>

For every build/atrani-blender/light-{day|night}-{near|far}.exr it writes
`<name>.f32`: width*height*3 little-endian float32, rows top to bottom
(image convention, glTF UV with V flipped), already encoded as
    stored = sqrt(clamp(linear / scale, 0, 1))
with scale = lightScale (day), nightScale (night) or floodScale (flood) from bake.json. The EXR is
read as Non-Color, so no colour-management step touches the values.
`atlas-raw.json` holds sizes, scales and a few flat mid-grey reference texels
(linear values straight from the EXR) for the end-to-end check in pack.mjs.
"""
import json
import sys
from pathlib import Path

import bpy
import numpy as np

build = Path(sys.argv[sys.argv.index('--') + 1])
bake = json.loads((build / 'bake.json').read_text())
report = {'encoding': 'sqrt', 'atlases': {}}
JOBS = [('day', 'near'), ('day', 'far'), ('night', 'near'), ('night', 'far')]
if 'floodScale' in bake:                    # v2 festival: coloured floods + arch glows (near only)
    JOBS.append(('flood', 'near'))
for when, k in JOBS:
    scale = {'day': bake['lightScale'], 'night': bake['nightScale'], 'flood': bake.get('floodScale')}[when]
    if True:
        name = f'light-{when}-{k}'
        img = bpy.data.images.load(str(build / f'{name}.exr'), check_existing=False)
        img.colorspace_settings.name = 'Non-Color'
        w, h = img.size
        px = np.empty(w * h * 4, np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(h, w, 4)[::-1, :, :3]          # Blender is bottom-up
        enc = np.sqrt(np.clip(px / scale, 0, 1)).astype('<f4')
        (build / f'{name}.f32').write_bytes(enc.tobytes())
        # reference texels: the centre of 9x9 blocks that are flat and mid-range
        lum = px.mean(axis=2)
        b = 9
        samples = []
        if w >= 8 * b:
            bh, bw = h // b, w // b
            blk = lum[:bh * b, :bw * b].reshape(bh, b, bw, b)
            mean, sd = blk.mean(axis=(1, 3)), blk.std(axis=(1, 3))
            ok = (mean > 0.1 * scale) & (mean < 0.7 * scale) & (sd < 0.03 * mean)
            ys, xs = np.nonzero(ok)
            if len(ys):
                for i in np.linspace(0, len(ys) - 1, 3).astype(int):
                    by, bx = ys[i], xs[i]
                    cy, cx = by * b + b // 2, bx * b + b // 2
                    samples.append({'x': int(bx * b), 'y': int(by * b), 'block': b,
                                    'linear': [float(v) for v in px[by * b:(by + 1) * b, bx * b:(bx + 1) * b].mean(axis=(0, 1))]})
        report['atlases'][name] = {'width': int(w), 'height': int(h), 'scale': scale,
                                   'max': float(px.max()), 'samples': samples}
        bpy.data.images.remove(img)
        print(f'[atlas_raw] {name} {w}x{h} scale {scale} max {px.max():.3f} samples {len(samples)}')
(build / 'atlas-raw.json').write_text(json.dumps(report, indent=2) + '\n')
