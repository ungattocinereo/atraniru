"""Draft v5 of the watercolour hero: variant A of v4 with more texture and more detail, two levels.
Never saves the .blend.

Blender -b --factory-startup blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_v5.py -- \
    [--variant A,A+,v6] [--angle 1,2,3] [--size 2560x1440] [--out DIR] [--keep]

Camera, sun, colours and the sheet come from watercolor_v4.py. New here:
    paint     the paintings of 3dTextures (tiles, masonry, rock, shrubs, plaster) as a second layer over the dry wash
    opening   windows and shutters, painted as dabs in the colours of the model (pass `dab`)
    front     smaller strokes on the row of houses, the arches and the road
    fine      hints of cornices, railings and frames with a thin brown brush
"""
import argparse
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import watercolor_lib as W  # noqa: E402
import watercolor_v3 as V3  # noqa: E402
import watercolor_v4 as V4  # noqa: E402
from watercolor_sheet import blur  # noqa: E402
from watercolor_textures import step  # noqa: E402

# --- look: additions to variant A of v4 ------------------------------------------------------------

A = {
    **V4.BASE, **V4.VARIANTS['A'],
    'STROKE_TOWN': 5.0, 'STROKE_FRONT': 3.4, 'STROKE_FOCUS': 2.8, 'STROKE_HILLS': 20.0,
    'STROKE_PAINT': 2.2,             # Kuwahara size of the second layer
    'PAINT': 0.75,                   # strength of the paintings on the town
    'PAINT_HILLS': 0.38,
    'PAINT_HUE': 0.55,               # how much of their own colour variation stays
    'PAINT_LIFT': 0.12,              # lighter first wash, so that the second does not make the picture darker
    'VIVID': 1.8,
    'DABS': 0.55,                    # windows and shutters
    'GRAIN': 0.20, 'GRANULES': 0.07, 'RIM': 0.10,
    'SHADOW_FAR': 0.62, 'FOCUS_COOL': 0.28,
    'FINE': {'LINES': 0.34, 'LINES_WIDTH': 1.0, 'LINES_SHARE': 0.34, 'LINES_SIDE': 0.2, 'FAR': 0.25},
}
VARIANTS = {
    'A': A,
    'A+': {**A, 'STROKE_TOWN': 3.6, 'STROKE_FRONT': 2.4, 'STROKE_FOCUS': 2.0, 'STROKE_HILLS': 14.0, 'STROKE_PAINT': 1.5,
           'PAINT': 1.15, 'PAINT_HILLS': 0.52, 'PAINT_HUE': 0.75, 'PAINT_LIFT': 0.16, 'DABS': 0.8, 'GRAIN': 0.25, 'GRANULES': 0.10, 'RIM': 0.16,
           'LINES': 0.5, 'LINES_SHARE': 0.30,
           'FINE': {'LINES': 0.5, 'LINES_WIDTH': 1.1, 'LINES_SHARE': 0.55, 'LINES_SIDE': 0.1, 'FAR': 0.45}},
}
# v6: the town of A+ with more punch, the hills of A, the sea cropped by the frame
VARIANTS['v6'] = {**VARIANTS['A+'], 'STROKE_HILLS': 22.0, 'PAINT_HILLS': 0.30, 'HILLS_CLEAN': 1.0, 'SEA_EDGE': 1.0, 'PAINT': 1.0,
                  'POP': 0.42, 'POP_SAT': 0.42, 'PAINT_LIFT': 0.22}
FRONT = (14.0, 48.0)                 # metres inland (Blender y) where the small strokes end
# class: (painting, metres per tile, projection, exponent)
PAINTINGS = {
    'roofs': ('10_25AM', 9.0, 'uv', 0.9), 'stone': ('10_27AM', 8.5, 'box', 1.1), 'paving': ('10_27AM', 15.0, 'box', 0.35),
    'rocks': ('10_26AM-3', 12.0, 'box', 1.1), 'vegetation': ('10_26AM-2', 12.0, 'box', 0.35),
    'facades': (V3.WASH, 15.0, 'uv', 1.3), 'terraces': (V3.WASH, 12.0, 'uv', 1.1), 'majolica': (V3.WASH, 9.0, 'box', 1.2),
    'beach': (V3.WASH, 13.0, 'box', 1.1),
}
SHRUBS, CLIFF = ('10_26AM-2', 46.0), ('10_26AM-3', 60.0)

ap = argparse.ArgumentParser(prog='watercolor_v5.py')
ap.add_argument('--variant', default='A,A+')
ap.add_argument('--angle', default='1,2,3')
ap.add_argument('--size', default='2560x1440')
OUT = W.WC_BUILD / 'v5'
ap.add_argument('--out', type=Path, default=OUT)
ap.add_argument('--keep', action='store_true')
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
for d in (OUT, args.out):
    d.mkdir(parents=True, exist_ok=True)
V4.OUT, V4.args.out, V4.SIZE = OUT, args.out, tuple(int(v) for v in args.size.split('x'))
V4.VARIANTS['A5'] = V4.VARIANTS['A']                     # the sun of A
T0 = time.time()


# --- extra passes -----------------------------------------------------------------------------------

def ratio(n, stamp, scale, proj):
    uv = n.uv('wc') if proj == 'uv' else n.position()
    return n.v('DIVIDE', n.image(V3.painted(stamp), n.v('DIVIDE', uv, (scale,) * 3), box=proj == 'box'), V3.mean_of(stamp))


def streaks(n, across, down, amount):
    """Noise stretched along the height: rain marks on plaster and masonry."""
    x = n.node('ShaderNodeTexNoise', noise_dimensions='3D')
    n.put(n.v('MULTIPLY', n.position(), (across, across, down)), x.inputs['Vector'])
    x.inputs['Scale'].default_value, x.inputs['Detail'].default_value = 1.0, 3.0
    return n.m('ADD', 1.0, n.m('MULTIPLY', n.m('SUBTRACT', x.outputs[0], 0.5), amount))


def paint(n, o, name):
    if V3.is_hill(o, name) and name == 'hills':
        g = n.node('ShaderNodeSeparateXYZ')
        n.put(n.image(V3.green_img, n.uv('light')), g.inputs[0])
        share = n.smooth(n.m('ADD', g.outputs[0], V3.off(n, 0.016, 1.2, 3.0)), 0.3, 0.6)
        return n.mix(share, ratio(n, *CLIFF, 'box'), ratio(n, *SHRUBS, 'box'))
    if name not in PAINTINGS:
        return (1, 1, 1)
    stamp, scale, proj, power = PAINTINGS[name]
    out = n.vpow(ratio(n, stamp, scale, proj), (power,) * 3)
    if name in ('facades', 'stone', 'majolica'):
        out = n.v('MULTIPLY', out, V3.combine(n, *[streaks(n, 0.9, 0.10, 0.45)] * 3))
    if name == 'beach':                                  # pebbles and footprints
        spots = n.m('SUBTRACT', 1.0, n.m('MULTIPLY', n.smooth(V3.noise(n, 1.1, 1.0), 0.56, 0.68), 0.28))
        out = n.v('MULTIPLY', out, V3.combine(n, spots, spots, spots))
    return out


def dab(n, o, name):
    if name == 'glass':
        tone = n.smooth(V3.noise(n, 0.35, 1.0), 0.35, 0.65)
        return n.mix(tone, tuple(V3.srgb('#62788C')), tuple(V3.srgb('#A9B9C2')))
    if name == 'shutters':                               # the colour of the model, a little lighter
        return n.vpow(n.vcol('albedo'), (0.85 / 2.2,) * 3)        # linear to display value
    return (1, 1, 1)


def opening(n, o, name):
    return ({'glass': 0.85, 'shutters': 1.0}.get(name, 0.0),) * 3


WHITE, NONE = (lambda n: (1, 1, 1)), (lambda n: (0, 0, 0))
EXTRA = [('paint', (paint, WHITE, 32)), ('dab', (dab, WHITE, 32)), ('opening', (opening, NONE, 32))]


def prepare(a):
    ps = V4.prepare(a)
    for p in ('paint', 'dab', 'opening'):
        ps[p] = W.pixels(W.load(OUT / f'pass-{a}-{p}.exr'))[..., :3].copy()
    k = ps['colour'].shape[1] / 2560
    town, thing = ps['mask'][..., 0], ps['mask'][..., 2]
    ps['front'] = blur((1 - step(ps['position'][..., 1], *FRONT)) * town, 6 * k)
    ps['fine'] = V3.contour_source(ps['position'], ps['normal'], town * (1 - 0.6 * blur(thing, 2 * k)[..., 0]), k,
                                   1.5, (0.25, 0.7), (0.3, 0.6))[..., None]
    return ps


if __name__ == '__main__':
    angles, variants = args.angle.split(','), args.variant.split(',')
    if not args.keep:
        V4.render_passes(angles, ['A5'], EXTRA)
        print(f'[v5 {time.time() - T0:6.1f}s] passes', flush=True)
    for a in angles:
        ps = prepare(a)
        light = W.pixels(W.load(OUT / f'pass-{a}-sunA5.exr'))[..., :3]
        for v in variants:
            V4.compose(f'{v}-{a}', VARIANTS[v], ps, light)
    W.write_json(OUT / 'report.json', {'seconds': round(time.time() - T0, 1), 'variants': {v: VARIANTS[v] for v in variants}})
    print(f'[v5 {time.time() - T0:6.1f}s] done', flush=True)
