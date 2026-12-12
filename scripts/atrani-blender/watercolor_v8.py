"""Draft v8 of the watercolour hero: between v6 and W1 of v7. Never saves the .blend.

Blender -b --factory-startup blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_v8.py -- \
    [--share 30,50,70] [--angle 1] [--out DIR]

`share` is the way from v6 (0) to W1 (100). Nothing is cross-faded: the sheet of watercolor_v7.py is painted with
parameters between V6 (what v6 looks like in the terms of that sheet) and W1. Needs the passes of watercolor_v5.py.
"""
import argparse
import sys
from pathlib import Path

ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
sys.argv = sys.argv[:1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import watercolor_lib as W  # noqa: E402
import watercolor_v5 as V5  # noqa: E402
import watercolor_v7 as V7  # noqa: E402

W1 = {**V7.BASE, **V7.VARIANTS['W1']}
V6 = {
    **W1,
    'VIVID': 1.5, 'FOCUS_COOL': 0.28, 'PUNCH': 0.8,
    'STROKE_TOWN': 3.4, 'STROKE_FOCUS': 2.0, 'STROKE_HILLS': 22.0,
    'TREMBLE': 0.45, 'LOST': 0.0, 'WET': 0.0, 'WHITE': 0.10, 'RIMS': 0.35, 'BLOOM': 0.5, 'POOLS': 0.55,
    'TEXTURE_V7': 0.28, 'PAINT': 1.15, 'PAINT_HILLS': 0.30, 'PAINT_TIP': 1.5, 'PAINT_TONE': 0.75, 'EVEN': 0.85, 'DABS': 0.95,
    'SIDE_D': 0.15, 'CAST_D': 0.26, 'SHIFT': (0.0, 0.0), 'SOFT': 1.0, 'APART': 1.0,
    'GRAN': 0.14, 'TOOTH': 0.30, 'LINES_V6': 1.0,
}


def between(t):
    def mix(a, b):
        if isinstance(a, tuple):
            return tuple(mix(x, y) for x, y in zip(a, b))
        return a + (b - a) * t if isinstance(a, (int, float)) else a
    return {**{key: mix(V6[key], W1[key]) for key in W1}, 'SPLASH': W1['SPLASH'], 'SAND': 1.0}


if __name__ == '__main__':
    ap = argparse.ArgumentParser(prog='watercolor_v8.py')
    ap.add_argument('--share', default='30,50,70')
    ap.add_argument('--angle', default='1')
    ap.add_argument('--out', type=Path, default=W.WC_BUILD / 'v8')
    args = ap.parse_args(ARGV)
    args.out.mkdir(parents=True, exist_ok=True)
    V7.args.out = args.out
    for a in args.angle.split(','):
        sheet = V7.Sheet(V5.prepare(a), W.pixels(W.load(V5.OUT / f'pass-{a}-sunA5.exr'))[..., :3])
        for share in args.share.split(','):
            V7.compose(f'{share}-{a}', 'W1', between(int(share) / 100), sheet)
