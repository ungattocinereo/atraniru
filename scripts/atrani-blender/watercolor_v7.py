"""Draft v7 of the watercolour hero: three less cartoonish readings of v6. Never saves the .blend.

Blender -b --factory-startup blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_v7.py -- \
    [--variant W1,W2,W3] [--angle 1] [--out DIR]

Needs the passes that watercolor_v5.py keeps in build/watercolor/v5/. Camera, sun and passes are those of v6; only the
sheet is new. Colour is handled as density (D = -log of the display colour), so layers add up like glazes:
    W1  wet watercolour: lost edges, paper-white walls, blooms, dried rims, shadows as separate shifted glazes
    W2  six pigments: every colour is a mix of them, each pigment spreads and granulates in its own way
    W3  artist's sketch: graphite underdrawing, finished at the bell tower, loose and partly empty outside
"""
import argparse
import sys
import time
from pathlib import Path

import numpy as np

ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
sys.argv = sys.argv[:1]                                  # the older drafts read their own options
sys.path.insert(0, str(Path(__file__).resolve().parent))
import watercolor_lib as W  # noqa: E402
import watercolor_v3 as V3  # noqa: E402
import watercolor_v4 as V4  # noqa: E402
import watercolor_v5 as V5  # noqa: E402
from watercolor_sheet import blur, field, sample, splash  # noqa: E402
from watercolor_textures import step  # noqa: E402

ap = argparse.ArgumentParser(prog='watercolor_v7.py')
ap.add_argument('--variant', default='W1,W2,W3')
ap.add_argument('--angle', default='1')
ap.add_argument('--out', type=Path, default=W.WC_BUILD / 'v7')
args = ap.parse_args(ARGV)
args.out.mkdir(parents=True, exist_ok=True)
srgb, T0 = V3.srgb, time.time()

# --- look: lengths are pixels of a 2560 px wide frame ------------------------------------------------

BASE = {
    **V5.VARIANTS['v6'],
    'VIVID': 1.45, 'FOCUS_COOL': 0.22, 'FOCUS_WARM': 0.75,
    'STROKE_TOWN': 7.0, 'STROKE_FOCUS': 3.2, 'STROKE_HILLS': 26.0,
    'TREMBLE': 1.0,                  # how far the hand misses the ruler
    'PAINT': 0.55, 'PAINT_HILLS': 0.15, 'DABS': 0.75,
    'LOST': 0.8, 'WET': 0.8,         # borders that dissolve; patches where wet washes run into each other
    'WHITE': 0.0,                    # sunlit walls left as paper
    'RIMS': 0.8,                     # pigment at the dried border of a wash
    'BLOOM': 1.0,
    'SIDE_D': 0.27, 'CAST_D': 0.40,  # density of the two shadow glazes
    'SHIFT': (3.0, -2.5),            # the shadow glaze misses the form by so much
    'GRAN': 0.22, 'TOOTH': 0.35,     # granulation, pigment in the valleys of the paper
    'FADE': (0.60, 1.02),
    'SPLASH': 60,
    # only watercolor_v8.py moves these, towards v6
    'TEXTURE_V7': 0.22, 'EVEN': 0.45,    # tiles in the first wash; how finished the outer town is
    'PAINT_TIP': 2.0, 'PAINT_TONE': 0.6, # brush size and own colour of the second layer
    'SOFT': 0.0,                         # soft borders of the shadow glazes
    'APART': 0.0,                        # 1 = form side and cast shadow do not add up
    'POOLS': 1.0,                        # uneven pigment on the town
    'LINES_V6': 0.0,                     # share of the brown contours of v6
    'SAND': 0.0,                         # 1 = the beach keeps its own light sand, the courtyards get lighter
    'PUNCH': 0.0,                        # share of the contrast and chroma of v6 on the town
}
VARIANTS = {
    'W1': {'WHITE': 0.70, 'VIVID': 1.9, 'TREMBLE': 1.15, 'PAINT': 0.45, 'RIMS': 1.1, 'BLOOM': 1.2, 'LOST': 0.9, 'WET': 0.9},
    'W2': {'WHITE': 0.12, 'FADE': (0.72, 1.12), 'VIVID': 1.55, 'TREMBLE': 0.8, 'PAINT': 0.65, 'RIMS': 0.7, 'BLOOM': 0.7, 'LOST': 0.55, 'WET': 0.5,
           'GRAN': 0.0, 'SIDE_D': 0.30, 'CAST_D': 0.46, 'SHIFT': (1.5, -1.0)},
    'W3': {'WHITE': 0.55, 'VIVID': 1.8, 'TREMBLE': 0.9, 'PAINT': 0.6, 'RIMS': 1.0, 'BLOOM': 0.8, 'LOST': 0.5, 'WET': 0.7,
           'SHIFT': (5.0, -4.0), 'SPLASH': 130, 'FADE': (0.62, 1.10)},
}
# masstone of a strong wash
PIGMENTS = {'ochre': '#E3AE42', 'sienna': '#C0612F', 'rose': '#CF5673', 'ultramarine': '#4557A8', 'cerulean': '#5AA3C9', 'sap': '#4C8A5C'}
GRANULATES = {'ochre': 0.10, 'sienna': 0.34, 'rose': 0.04, 'ultramarine': 0.46, 'cerulean': 0.30, 'sap': 0.14}
GRAPHITE = '#6E6A68'
COURT = '#D8CBB0'                                         # ground between the houses, hill-blue in v6
# centre from the top left as share of the frame, radius in pixels
BLOOMS = [(.61, .17, 190), (.80, .40, 150), (.45, .11, 110), (.72, .55, 90), (.86, .80, 175), (.70, .93, 95), (.10, .83, 80),
          (.30, .10, 70), (.175, .33, 55), (.46, .68, 45), (.22, .58, 42), (.965, .68, 80)]


def lift(d):
    return np.exp(-d)


def dens(col):
    return -np.log(np.clip(col, 0.03, 1)).astype(np.float32)


class Sheet:
    """Passes, masks and noise of one angle, shared by the three readings."""

    def __init__(self, ps, light):
        self.ps, self.light = ps, light
        self.h, self.w = ps['colour'].shape[:2]
        self.k = self.w / 2560
        self.yy, self.xx = np.mgrid[0:self.h, 0:self.w].astype(np.float32)
        self.paper = V3.sheet(self.h, self.w)
        g = self.paper.mean(2)
        self.grain = np.clip(-(g - blur(g, 12)[..., 0]) / 0.05, -2, 2)      # > 0 in the valleys

    def f(self, cell, seed, octaves=1, stretch=1.0):
        return field(self.h, self.w, cell * self.k, seed, octaves, stretch)

    def tremble(self, amount, seed=100):
        calm = 1 - 0.5 * self.ps['church'][..., 0]
        s = amount * self.k * calm
        dy, dx = ((self.f(170, seed + i, 1) * 2.0 + self.f(52, seed + 2 + i) * 1.5 + self.f(15, seed + 4 + i) * 0.28) * s for i in (0, 1))
        return lambda a, oy=0.0, ox=0.0: sample(a if a.ndim == 3 else a[..., None], self.yy + dy + oy * self.k, self.xx + dx + ox * self.k)


def local_colour(c, s):
    """Pigments of v6 without its punch; the ground between the houses is stone, not hill."""
    ps, k = s.ps, s.k
    raw, thing, f = ps['mask'][..., :1], ps['mask'][..., 2:3], ps['focus']
    land = np.clip(1 - raw - ps['mask'][..., 1:2], 0, 1)
    court = land * step(blur(raw, 70 * k), 0.16, 0.42) * (1 - step(ps['position'][..., 2:3], 30.0, 44.0)) * (1 - step(ps['position'][..., :1], 92.0, 104.0))
    court = court * (1 - c['SAND'] * (1 - step(ps['position'][..., 2:3], 4.0, 8.0)))
    stone = srgb(COURT) * (1 - c['SAND']) + srgb('#EBE0CC') * c['SAND']
    base = ps['colour'] * (1 - 0.8 * court) + stone * 0.8 * court
    src = base * np.clip(ps['texture'], 0.3, 1.6) ** (c['TEXTURE_V7'] * raw + 0.08 * (1 - raw))
    cool = np.clip((1 - f) * c['FOCUS_COOL'] * (1 - thing), 0, 1)
    mountain = np.clip(srgb(V3.COOL) * (src.mean(2, keepdims=True) / srgb(V3.COOL).mean()) ** 0.75, 0, 1)
    tint = (src * (1 - cool) + mountain * cool) * (1 + (np.array(V3.YELLOW) - 1) * f * c['FOCUS_WARM'] * (1 - thing))
    grey = tint.mean(2, keepdims=True)
    tint = grey + (tint - grey) * (1 + (c['VIVID'] - 1) * np.maximum(f, 0.45))
    tint = 1 - (1 - tint) * (1 + 0.25 * ps['tower'])
    return np.clip(src * (1 - raw) + tint * raw, 0.03, 1).astype(np.float32)


def shadow_shapes(name, c, s, hand):
    """(form side, cast shadow, corners), 0..1, with a hard border like a wash that dried by itself."""
    ps, k = s.ps, s.k
    facing = np.clip((ps['normal'] * 2 - 1) @ V4.sun_vector(c), 0, 1)
    sunny = np.clip(s.light.mean(2), 0, 1)
    away = 1 - step(facing, 0.04, 0.42)
    cast = np.clip(1 - sunny / np.maximum(facing, 0.05), 0, 1) * step(facing, 0.02, 0.14)
    buf = np.stack([np.maximum(away, cast), cast, 1 - ps['ao'].mean(2)], 2).astype(np.float32)
    buf = V3.kuwahara(hand(buf, *c['SHIFT']), (5.0 - c['SOFT']) * k, f'{name}-shadow')
    edge, a = s.f(26, 140, 2) * 0.05, 0.34 * c['SOFT']
    return (step(blur(buf[..., 0], 1.2 * k)[..., 0] + edge, 0.42 - a, 0.58 + a), step(blur(buf[..., 1], 1.2 * k)[..., 0] + edge, 0.42 - a, 0.56 + a),
            np.clip((buf[..., 2] - 0.12) * 1.25, 0, 1))


def dried_rim(a, k, width=4.0):
    """Pigment carried to the inner border of a wash."""
    return np.clip(a - blur(a, width * k)[..., 0], 0, 1) * 2


def blooms(s, seed=150):
    """Backruns: water pushed the pigment outwards; a pale middle and a dark cauliflower rim."""
    pale, rim = np.zeros((s.h, s.w), np.float32), np.zeros((s.h, s.w), np.float32)
    rough, lobes = s.f(11, seed, 3), s.f(48, seed + 1, 2)
    for i, (x, y, r) in enumerate(BLOOMS):
        r = r * s.k
        a = np.arctan2(s.yy - (1 - y) * s.h, s.xx - x * s.w)
        d = np.hypot(s.yy - (1 - y) * s.h, (s.xx - x * s.w) / 1.25) / r
        t = d * (1 + 0.10 * np.sin(3 * a + i * 2.1)) + lobes * 0.13 + rough * 0.055
        pale = np.maximum(pale, 1 - step(t, 0.45, 1.0))
        rim = np.maximum(rim, np.where(t < 1, np.exp(np.minimum(t - 1, 0) / 0.09), np.exp(-np.maximum(t - 1, 0) / 0.022)))
    return pale, rim


def wet_borders(D, c, s, free, tone, seed=160):
    """Borders between close values get lost; in some patches neighbouring washes run together."""
    k = s.k
    contrast = blur(np.abs(blur(tone, 1.5 * k)[..., 0] - blur(tone, 8 * k)[..., 0]), 6 * k)[..., 0]
    lost = (1 - step(contrast, 0.018, 0.055)) * np.clip(0.7 + 0.4 * s.f(90, seed, 2), 0, 1)
    pool = step(s.f(125, seed + 1, 3), 0.55, 1.05)
    soft = blur(D, 8 * k)
    run = sample(blur(D, 3 * k), s.yy + (s.f(34, seed + 2, 4) * 15 - 8) * k, s.xx + s.f(34, seed + 3, 4) * 13 * k)
    a = np.clip(free * c['LOST'] * lost, 0, 0.9)[..., None]
    D = D * (1 - a) + soft * a
    b = np.clip(free * c['WET'] * pool, 0, 0.9)[..., None]
    return D * (1 - b) + (0.35 * soft + 0.65 * run) * b


def wash_area(c, s, m1, s1, church):
    """Where pigment lies: hills and houses dissolve, sea and beach are cropped by the frame (as in v6)."""
    h, w, k, ps = s.h, s.w, s.k, s.ps
    ax, ay = np.abs(s.xx - 0.5 * w) / (0.5 * w), np.abs(s.yy - 0.5 * h) / (0.54 * h)
    d = (ax ** 2.4 + ay ** 2.4) ** (1 / 2.4)
    d = d - 0.30 * step(blur(m1, 45 * k)[..., 0], 0.15, 0.75) * (1 - step(d, 0.86, 1.08)) - 0.2 * church
    n1 = s.f(130, 11, 4, 1.5)
    amount = 1 - step(d + n1 * 0.10, *c['FADE'])
    rag = amount + s.f(60, 12, 3) * 0.08 + s.f(12, 17, 2) * 0.015
    rim_y, rim_x = np.minimum(s.yy, h - 1 - s.yy), np.minimum(s.xx, w - 1 - s.xx)
    frame = step(np.minimum(rim_x, rim_y) + n1 * 14 * k, 4 * k, 50 * k)
    amount = (np.clip(amount * 1.05, 0, 1) * step(rag, 0.12, 0.16) + np.exp(-((rag - 0.16) / 0.022) ** 2) * 0.22) * frame
    beach = step(blur((ps['mask'][..., 1] < 0.5) * (ps['position'][..., 2] < 6.0), 45 * k)[..., 0], 0.04, 0.5)
    side = 1 - step(ax + n1 * 0.05, 0.94, 1.12)
    low = np.clip(1 - (s.yy / h - 0.28) / 0.14, 0, 1)
    return np.maximum(amount, np.maximum(s1, beach * low * side))


def graphite(s, edge, seed, amount, width=0.75):
    """A pencil line: thin, broken by the tooth of the paper, sometimes drawn twice."""
    out = np.zeros((s.h, s.w), np.float32)
    for i, (shift, weight) in enumerate(((1.0, 1.0), (1.9, 0.55))):
        e = s.tremble(shift * 0.9, seed + 20 * i)(edge)[..., 0]
        line = step(blur(e, width * s.k)[..., 0], 0.30, 0.75)
        press = np.clip(0.62 + 0.38 * s.f(70, seed + 9 + i, 2), 0.05, 1) * weight
        out = np.maximum(out, line * press)
    return np.clip(out * np.clip(0.8 - 0.42 * s.grain, 0.15, 1.2) * amount, 0, 1)


def unmix(D):
    """Non-negative amounts of the six pigments for every pixel, few at a time (projected gradient)."""
    K = np.stack([dens(srgb(v)) for v in PIGMENTS.values()])              # 6 x 3
    G = K @ K.T + 0.006 * np.eye(6, dtype=np.float32)
    rate = 1 / np.linalg.eigvalsh(G)[-1]
    b = D.reshape(-1, 3) @ K.T - 0.004                                   # a small price for every pigment
    x = np.maximum(b * rate, 0)
    y, t = x, 1.0
    for _ in range(60):
        nx = np.maximum(y - rate * (y @ G - b), 0)
        nt = (1 + (1 + 4 * t * t) ** 0.5) / 2
        y, x, t = nx + (t - 1) / nt * (nx - x), nx, nt
    return x.reshape(*D.shape[:2], 6), K


def compose(name, kind, c, s):
    ps, k = s.ps, s.k
    hand = s.tremble(c['TREMBLE'])
    msk, church3, focus = hand(ps['mask']), hand(ps['church']), hand(ps['focus'])[..., 0]
    church = church3[..., 0]
    m1 = step(blur(msk[..., 0], 1.6 * k)[..., 0], 0.3, 0.7)
    s1 = step(blur(msk[..., 1], 3 * k)[..., 0], 0.3, 0.7)
    reach = np.linalg.norm((ps['position'] - np.array(V4.TOWER))[..., :2], axis=2)
    lone = m1 * (1 - step(blur(m1, 45 * k)[..., 0], 0.10, 0.28)) * step(reach, 55.0, 80.0)
    m1 = m1 * (1 - 0.85 * lone)
    m, sea = m1[..., None], s1[..., None]
    front = hand(ps['front'])[..., 0]
    # finish: 1 = worked out, 0 = first wash only
    finish = blur(1 - step(reach + s.f(90, 170, 2) * 8, 26.0, 112.0), 10 * k)[..., 0]
    if kind != 'W3':
        finish = c['EVEN'] + (1 - c['EVEN']) * finish

    # first wash
    src = hand(local_colour(c, s))
    town = V3.kuwahara(src, c['STROKE_TOWN'] * k, f'{name}-town')
    fine = V3.kuwahara(src, c['STROKE_FOCUS'] * k, f'{name}-fine')
    hill = blur(V3.kuwahara(src, c['STROKE_HILLS'] * k, f'{name}-hill'), 5 * k)
    near = np.maximum(church, 0.6 * front * finish)[..., None]
    D = dens(hill) * (1 - m) + dens(town * (1 - near) + fine * near) * m

    soft = blur(dens(hill), 14 * k)
    D = D * (1 - 0.8 * lone[..., None]) + soft * 0.8 * lone[..., None]

    form, cast, corner = shadow_shapes(name, c, s, hand)
    shade = np.maximum(form, cast)
    up = hand(ps['normal'])[..., 2] * 2 - 1
    wall = (1 - step(np.abs(up), 0.25, 0.5)) + step(up, 0.93, 0.98)        # walls and flat terraces, not pitched roofs
    roof = m1 * step(up, 0.5, 0.7) * (1 - step(up, 0.95, 0.985))
    tower = hand(ps['tower'])[..., 0]
    white = c['WHITE'] * wall * (1 - shade) * m1 * (1 - 0.45 * church) * (1 - 0.55 * tower)
    white = blur(white, 1.5 * k)[..., 0] * np.clip(0.86 + 0.28 * s.f(60, 171, 3), 0.25, 1.08)
    D = D * (np.clip(1 - white, 0.06, 1) * (1 + 0.35 * roof * np.maximum(finish, 0.4)))[..., None]

    free = (1 - church) * (1 - 0.65 * front * finish) * (1 - 0.9 * s1)
    D = wet_borders(D, c, s, free, lift(D).mean(2) * (1 - 0.25 * shade))
    tone = D.mean(2)
    rims = np.clip(tone - blur(tone, 3.2 * k)[..., 0], 0, 0.25) * (1 - s1)
    D = D * (1 + c['RIMS'] * 4.0 * rims[..., None] * (0.4 + 0.6 * m))

    # second layer: paintings and windows, only where the painter looked twice
    paint = V3.kuwahara(hand(np.clip(ps['paint'], 0.3, 1.7)), c['PAINT_TIP'] * k, f'{name}-paint', 0.9)
    grey = paint.mean(2, keepdims=True)
    paint = grey + (paint - grey) * c['PAINT_TONE'] * m
    skip = np.clip(0.62 + 0.55 * s.f(75, 172, 3), 0, 1.2)
    worked = (c['PAINT'] * m1 * finish * (1 - 0.7 * np.clip(white, 0, 1)) + c['PAINT_HILLS'] * (1 - m1)) * skip * (1 - s1)
    D = np.maximum(D - np.log(np.clip(paint, 0.25, 1.6)) * worked[..., None], 0)
    loose = s.tremble(c['TREMBLE'] * 1.3, 180)
    opening = blur(loose(ps['opening'][..., :1]), 1.0 * k)[..., 0]
    present = np.clip(0.75 + 0.5 * s.f(40, 173, 2) + 0.4 * church, 0.1, 1) * (0.35 + 0.65 * finish)
    dab = dens(V3.kuwahara(loose(ps['dab']), 3.0 * k, f'{name}-dab'))
    grey = dab.mean(2, keepdims=True)
    D = D + (grey + (dab - grey) * 0.7) * (step(opening, 0.22, 0.6) * present * c['DABS'])[..., None] * 0.85

    # uneven water
    cloud = s.f(230, 8, 4) * 0.55 + s.f(60, 9, 3) * 0.35
    swell, streak = s.f(75, 14, 3, 7.0), s.f(13, 13, 2, 12.0)
    water = 0.30 * swell + 0.16 * streak + 0.18 * s.f(260, 15, 2, 2.0)
    pool = cloud * 0.34 * (1 - m1) * (1 - s1) + (s.f(46, 18, 3) * 0.24 + s.f(14, 19, 2) * 0.08) * c['POOLS'] * m1 * (1 - 0.4 * church) + water * s1
    D = D * np.clip(1 + pool, 0.2, 1.9)[..., None]
    pale, brim = blooms(s)
    where = c['BLOOM'] * (1 - church) * (1 - 0.45 * m1) * (1 - 0.5 * s1)
    D = D * (1 - 0.48 * np.clip(pale * where, 0, 1.2) + 0.60 * brim * where)[..., None]

    # shadows: two transparent glazes laid over the dry picture, each with its own border
    hush = blur(np.stack([form, cast], 2), 16 * k)                  # no hard shapes on the mountain
    form = form * m1 + hush[..., 0] * (1 - m1)
    cast = cast * m1 + hush[..., 1] * (1 - m1)
    bulk = 0.22 + 0.78 * step(blur(cast, 7 * k)[..., 0], 0.25, 0.65)     # slivers under eaves must not read as ink lines
    side = form * (1 - c['APART'] * cast) * (1 - 0.65 * s1) * (0.30 + 0.70 * m1)
    dark = cast * bulk * (1 - 0.65 * s1) * (0.35 + 0.65 * m1)
    vary = np.clip(1 + 0.30 * s.f(80, 21, 3) + 0.10 * s.f(13, 22, 2), 0.35, 1.7)
    side = (side * c['SIDE_D'] + dried_rim(side, k) * 0.10) * vary
    dark = (dark * c['CAST_D'] + dried_rim(dark, k) * 0.20) * vary
    depth = corner * (0.25 + 0.5 * np.clip(shade, 0, 1)) * m1 * 0.42
    ground = blur(step(up, 0.75, 0.95) * m1, 2 * k)[..., 0]               # sky light fills the shadow on the road
    keep = (0.62 + 0.38 * np.maximum(focus, front)) * (1 - 0.34 * ground * shade)
    D = D * (1 - 0.30 * ground * shade)[..., None]
    side, dark, depth = side * keep, dark * keep, depth * keep

    area = wash_area(c, s, m1, s1, church)
    glint = step(s.f(4.5, 25, 1, 11.0) * 0.75 - 0.42 * s.grain + 0.45 * streak, 1.15, 1.75) * s1 * 0.7       # dry brush
    area = area * (1 - glint)
    if kind == 'W3':                                     # the outer town gets one thin wash that ignores the drawing, or none
        blot = s.f(105, 190, 4) * 0.5 + s.f(22, 191, 3) * 0.09
        dry = step(s.f(80, 192, 2), -0.5, 0.6)                   # one border dried hard, the next ran out in water
        laid = step(blot + finish * 2.6 + 0.10, 0.02, 0.10) * dry + step(blot + finish * 2.6 + 0.10, -0.35, 0.55) * (1 - dry)
        brim2 = np.exp(-((blot + finish * 2.6) / 0.05) ** 2) * 0.45 * dry
        loosen = ((1 - finish) * (1 - s1))[..., None]
        spill = blur(sample(D, s.yy - 7 * k, s.xx + 9 * k), 11 * k)
        D = D * (1 - loosen) + spill * 0.85 * loosen
        land = 1 - s1
        level = (0.62 + 0.38 * finish) * np.clip(laid + brim2, 0, 1.4)
        area = area * (level * land + (1 - land) * 0.85)
        side, dark, depth = (v * (0.25 + 0.75 * finish) for v in (side, dark, depth))

    tooth = np.clip(1 + c['TOOTH'] * s.grain * (1 - 0.4 * church), 0.3, 1.8)
    fleck = s.f(3.4, 30, 1) * 0.28 + s.f(9, 31, 2) * 0.28 + s.grain * 0.42                # pigment grains lie in the valleys
    drops = splash(s.h, s.w, k, c['SPLASH']) * (1 - step(area, 0.05, 0.4)) * (1 - s1)
    if kind == 'W2':
        x, K = unmix(D)
        for i, p in enumerate(PIGMENTS):                           # each pigment floats on its own
            part = x[..., i]
            spread = blur(part, (4 + 2.5 * i) * k)[..., 0]
            free1 = 0.30 * (1 - 0.7 * church)
            part = part * (1 - free1) + spread * free1
            drift = s.f(95, 200 + i, 3) * 0.30 + s.f(30, 210 + i, 2) * 0.14
            x[..., i] = part * np.clip(1 + drift * (1 - 0.35 * church), 0.15, 2)
        # warm and cool breathe inside one wash
        body = x.sum(2)
        turn = s.f(70, 220, 3)
        land = (1 - s1) * m1
        x[..., 0] += 0.10 * np.clip(turn, 0, 2) * body * land
        x[..., 2] += 0.12 * np.clip(s.f(80, 221, 3), 0, 2) * body * land
        x[..., 4] += 0.12 * np.clip(-turn, 0, 2) * body * land
        # shadow mix: ultramarine and burnt sienna separate on the paper, rose near the light
        split = np.clip(0.5 + 0.26 * s.f(42, 222, 3), 0, 1)
        total = side + dark + depth * 0.8
        x[..., 3] += total * (0.42 + 0.40 * split)
        x[..., 1] += total * (0.34 - 0.26 * split)
        x[..., 2] += side * 0.24
        grain = np.stack([np.clip(1 + GRANULATES[p] * fleck * 1.25, 0.25, 2.4) for p in PIGMENTS], 2)
        D = (x * grain) @ K
        D = D * (tooth ** 0.5 * area)[..., None]
    else:
        split = np.clip(0.5 + 0.28 * s.f(48, 222, 3), 0, 1)[..., None]
        violet, warm = dens(srgb('#8A90D2')), dens(srgb('#C79AA4'))
        ink = violet * (0.35 + 0.65 * split) + warm * 0.65 * (1 - split)
        ink = ink / ink.mean(2, keepdims=True)
        total = (side + dark)[..., None] * ink + depth[..., None] * dens(srgb('#A98A86')) / dens(srgb('#A98A86')).mean()
        D = (D * np.clip(1 + c['GRAN'] * 0.5 * fleck, 0.4, 1.8)[..., None] + total * np.clip(1 + c['GRAN'] * 1.6 * fleck, 0.2, 2.2)[..., None])
        D = D * (tooth * area)[..., None]
    stain = blur(dens(src), 60 * k)
    D = D + stain * (drops * 1.1)[..., None]
    if kind == 'W3':                                     # flicked brush
        specks = splash(s.h, s.w, k * 0.42, 260, 31) + 0
        rng = np.random.default_rng(41)
        for _ in range(230):
            a, r = rng.uniform(0, 2 * np.pi), np.abs(rng.normal(0.62, 0.22))
            cx, cy, q = s.w * (0.52 + 0.42 * r * np.cos(a)), s.h * (0.55 + 0.45 * r * np.sin(a)), k * np.exp(rng.normal(0.9, 0.5))
            x0, y0 = int(cx - 4 * q), int(cy - 4 * q)
            if x0 < 0 or y0 < 0 or cx + 4 * q >= s.w or cy + 4 * q >= s.h:
                continue
            t = (slice(y0, int(cy + 4 * q) + 1), slice(x0, int(cx + 4 * q) + 1))
            specks[t] = np.maximum(specks[t], step(q - np.hypot(s.yy[t] - cy, s.xx[t] - cx), -0.6, 0.6) * rng.uniform(0.3, 0.8))
        D = D + stain * (specks * 1.3 * (1 - church))[..., None]

    out = lift(D)
    if c['PUNCH']:
        t = c['PUNCH'] * (m * np.clip(area * 1.2, 0, 1)[..., None]) * (0.75 + 0.25 * np.maximum(focus, church))[..., None]
        grey = out.mean(2, keepdims=True)
        out = np.clip(grey + (out - grey) * (1 + c['POP_SAT'] * t), 0.02, 1) ** (1 + c['POP'] * t)
    edge, thin = ps['edge'], ps['fine']
    if kind == 'W3':
        lines = graphite(s, edge, 300, 0.85)
        lines = np.maximum(lines, graphite(s, thin, 340, 0.55, 0.6) * (0.45 + 0.55 * finish))
        openings = np.abs(blur(ps['opening'][..., 0], 0.8 * k)[..., 0] - blur(ps['opening'][..., 0], 2.2 * k)[..., 0]) * 3
        lines = np.maximum(lines, graphite(s, np.clip(openings, 0, 1)[..., None], 360, 0.5, 0.6))
        # verticals run on past the corner, as when setting up a drawing
        tall = ps['edge'][..., 0] * (np.abs(np.roll(ps['edge'][..., 0], 3, 1) - np.roll(ps['edge'][..., 0], -3, 1)) < 0.5)
        long = np.mean([np.roll(tall, int(v * k), 0) for v in range(-32, 33, 4)], axis=0)
        lines = np.maximum(lines, graphite(s, step(long, 0.42, 0.75)[..., None], 380, 0.38, 0.6))
        # hatching where no wash explains the shadow
        lean = s.xx * 0.80 + s.yy * 0.60 + s.f(90, 390, 2) * 5 * k
        hatch = step(np.cos(lean * 2 * np.pi / (9.5 * k)), 0.55, 0.95) * np.clip(0.55 + 0.45 * s.f(40, 391, 2), 0, 1)
        plain = hand(np.maximum(ps['mask'][..., :1], 0))[..., 0]
        lines = np.maximum(lines, hatch * shade * plain * (1 - finish) * 0.42 * np.clip(0.8 - 0.4 * s.grain, 0.1, 1.2))
        d = np.maximum(np.abs(s.xx / s.w - 0.5) / 0.5, np.abs(s.yy / s.h - 0.5) / 0.5)
        lines *= 1 - step(d + s.f(120, 392, 3) * 0.05, 0.84, 1.0)
        lines *= 0.85 - 0.6 * finish * np.clip(area, 0, 1)
        out = out * (1 - lines[..., None] * (1 - srgb(GRAPHITE)))
    else:                                                # a few touches of the brush tip, sienna, at the church
        line = V4.contours(hand(thin)[..., 0], shade, church, {'LINES_SHARE': 0.30, 'LINES_SIDE': 0.3, 'LINES_WIDTH': 1.0}, k, 60)
        line = line * 0.30 * np.maximum(church, 0.35 * front) * step(area, 0.1, 0.6)
        out = out * (1 - line[..., None] * (1 - srgb(V4.INK)))
    if c['LINES_V6']:
        line = V4.contours(hand(edge)[..., 0], shade, church, c, k, 50) * c['LINES']
        small = V4.contours(hand(thin)[..., 0], shade, church, {**c, **c['FINE']}, k, 60) * c['FINE']['LINES']
        small = small * np.maximum(np.maximum(church, front), c['FINE']['FAR'])
        line = np.maximum(line, small) * (1 - 0.45 * shade) * step(area, 0.1, 0.6) * c['LINES_V6']
        out = out * (1 - line[..., None] * (1 - srgb(V4.INK)))
    above = step(s.yy / s.h + s.f(130, 11, 4, 1.5) * 0.06, 0.6, 1.05) * step(s.f(200, 16, 3, 1.6), -1.0, 1.8)
    out = out * srgb(V3.SKY) ** (0.30 * above * (1 - np.clip(area * 1.3, 0, 1)))[..., None] * s.paper
    img = W.image_from(f'v7-{name}', np.clip(out, 0, 1).astype(np.float32), is_float=False)
    img.filepath_raw, img.file_format = str(args.out / f'v7-{name}.png'), 'PNG'
    img.save()
    print(f'[v7 {time.time() - T0:6.1f}s] {name}', flush=True)


if __name__ == '__main__':
    for a in args.angle.split(','):
        sheet = Sheet(V5.prepare(a), W.pixels(W.load(V5.OUT / f'pass-{a}-sunA5.exr'))[..., :3])
        for v in args.variant.split(','):
            compose(f'{v}-{a}', v, {**BASE, **VARIANTS[v]}, sheet)
