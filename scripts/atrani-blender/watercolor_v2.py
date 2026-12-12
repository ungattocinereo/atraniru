"""Draft v2 of the watercolour hero frame: pastel wet washes, no ink. Never saves the .blend.

Blender -b --factory-startup blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_v2.py -- \
    [--variant v2,v2a,v2b] [--size 2560x1440] [--textures DIR] [--out DIR] [--keep]

1. Cycles renders flat pigments (warm town, cool hills) with light shadow washes from the baked light,
   and a mask pass (town, sea, height of the relief).
2. The compositor's anisotropic Kuwahara filter turns both into brush strokes, larger on the hills.
3. Screen-space part: wobble, paper gaps, pigment density, blooms, wash-out to the paper, granulation.
`--keep` reuses the two rendered passes in build/watercolor/v2/ (for tuning steps 2 and 3).
"""
import argparse
import sys
import time
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hills  # noqa: E402
import watercolor_lib as W  # noqa: E402
import watercolor_textures as TX  # noqa: E402
from common import BUILD_DIR  # noqa: E402

# --- knobs -------------------------------------------------------------------------------
# Lengths are pixels of a 2560 px wide frame.

BASE = {
    'PASTEL': 0.26,            # share of paper white mixed into every wash
    'STROKE_TOWN': 9.0,        # Kuwahara size on the town
    'STROKE_HILLS': 24.0,      # Kuwahara size on the hills and the sea
    'WOBBLE': 2.4,             # how far the hand misses the straight line
    'BLEED': 0.35,             # share of a blurred copy: wet washes running into each other
    'GAPS': 0.35,              # strength of the paper gaps left between two washes
    'EDGE': 0.10,              # pigment gathered at the border of a wash (0 = none)
    'TURBULENCE': 0.38,        # uneven pigment density inside a wash
    'BLOOMS': 0.5,             # strength of the water blooms on the hills
    'GRAIN': 0.14,             # strength of the paper grain in the pigment
    'VIVID': 1.16,             # chroma of the town after the strokes
    'CENTRE': (0.50, 0.50),    # focus of the sheet, share of width and height from the top left
    'RADIUS': (0.49, 0.53),    # half axes of the wash-out, share of width and height
    'FADE': (0.72, 1.12),      # wash-out starts / ends at this distance (1 = the ellipse above)
    'FADE_NOISE': 0.30,        # raggedness of the wash-out
    'TOWN_HOLD': 0.34,         # how much later the town fades than the hills
    'SPLASH': 70,              # number of loose drops around the picture
}
VARIANTS = {
    'v2': {},
    'v2a': {'STROKE_TOWN': 6.0, 'STROKE_HILLS': 16.0, 'FADE': (0.84, 1.24), 'SPLASH': 40, 'BLOOMS': 0.35},
    'v2b': {'STROKE_TOWN': 14.0, 'STROKE_HILLS': 36.0, 'FADE': (0.58, 1.00), 'SPLASH': 110, 'PASTEL': 0.32,
            'BLEED': 0.5, 'WOBBLE': 3.5, 'BLOOMS': 0.7},
}
PIGMENT = {  # sRGB
    'roofs': '#F1AC92', 'roofs_alt': '#F4BE9E', 'stone': '#F0DEC2', 'paving': '#F3E6D6', 'beach': '#EDE3DA',
    'rocks': '#E6DACD', 'terraces': '#FBEFDF', 'majolica': '#8FC9AE', 'glass': '#C3CCD2', 'shutters': '#B9D2C6',
    'leaf': '#B5CFA0', 'hill_green': '#A5C9C3', 'hill_rock': '#C6D3DC', 'hill_far': '#CDDFEA',
    'sea_shore': '#D3EFE9', 'sea_mid': '#8ED3D8', 'sea_deep': '#82B3DD',
}
WARM = (1.0, 0.982, 0.945)                  # tint of the sunlit town
SHADE_TOWN = (0.91, 0.86, 0.96)             # full shadow wash on the town
SHADE_HILLS = (0.84, 0.90, 0.96)            # full shadow wash on the hills
LIGHT_EDGE = (0.62, 0.22)                   # linear light: above = sunlit, below = full shadow wash
FACADE = (0.66, 0.38)                       # chroma kept, distance to white kept
PAPER = '10_24AM'                           # Greg's paper, name as the generator saved it
WASH = '10_24AM-2'                          # Greg's neutral wash
SEA = '10_25AM-2'                           # Greg's turquoise sea

# --- set-up ----------------------------------------------------------------------------------

ap = argparse.ArgumentParser(prog='watercolor_v2.py')
ap.add_argument('--variant', default='v2,v2a,v2b')
ap.add_argument('--size', default='2560x1440')
ap.add_argument('--textures', type=Path)
ap.add_argument('--out', type=Path, default=W.WC_BUILD / 'v2')
ap.add_argument('--keep', action='store_true')
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
if args.textures is None:
    args.textures = next(d / '3dTextures' for d in (W.ROOT, W.ROOT.parent) if (d / '3dTextures').is_dir())
OUT = W.WC_BUILD / 'v2'
for d in (OUT, args.out):
    d.mkdir(parents=True, exist_ok=True)
SIZE = tuple(int(v) for v in args.size.split('x'))
T0, TIMES = time.time(), {}
scene = bpy.context.scene


def timed(name, t):
    TIMES[name] = round(time.time() - t, 1)
    print(f'[v2 {time.time() - T0:6.1f}s] {name} {TIMES[name]} s', flush=True)


def srgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


P = {k: srgb(v) for k, v in PIGMENT.items()}


def painted(stamp):
    return W.load(next(args.textures.glob(f'*{stamp}.jpg')))


# --- pass 1: pigments ---------------------------------------------------------------------------

def pigment(o, cls):
    """Per-loop colour of everything but the relief and the sea."""
    f = W.face_data(o)
    k = np.repeat(cls, f['total'])
    base = W.corner_albedo(o)[:, :3]
    v = np.maximum(base.max(1, keepdims=True), 1e-4)
    chroma, lift = FACADE
    out = (1 - (1 - v) * lift) * (1 - (1 - base / v) * chroma)          # facades, umbrellas, boats
    out = np.clip(out, 0, 1)
    for name in ('stone', 'paving', 'beach', 'rocks', 'terraces', 'majolica'):
        out[k == W.CLS[name]] = P[name]
    roof = k == W.CLS['roofs']
    t = np.clip((base[roof].min(1) - 0.2) / 0.4, 0, 1)[:, None]
    out[roof] = P['roofs'] * (1 - t) + P['roofs_alt'] * t
    out[k == W.CLS['vegetation']] = P['hill_green'] * 0.94 if o.name == 'terrain' else P['leaf']
    out[k == W.CLS['sea']] = P['sea_mid']
    # openings are dabs, close to the wall they sit in
    for name in ('shutters', 'glass'):
        out[k == W.CLS[name]] = P[name]
    return out


def relief_green():
    a = W.pixels(W.load(BUILD_DIR / 'terrain-albedo.png'))[..., :3]
    h, w = a.shape[:2]
    hue, s, v = W.hsv(a.reshape(-1, 3))
    green = np.clip((hue - 50) / 16, 0, 1) * np.clip((s - 0.12) / 0.15, 0, 1)
    return np.stack([green.reshape(h, w), np.clip((v.reshape(h, w) - 0.2) / 0.5, 0, 1), np.zeros((h, w))], 2)


def noise(n, scale, detail=2.0, stretch=(1, 1, 1)):
    x = n.node('ShaderNodeTexNoise', noise_dimensions='3D')
    n.put(n.v('MULTIPLY', n.position(), stretch), x.inputs['Vector'])
    x.inputs['Scale'].default_value, x.inputs['Detail'].default_value = scale, detail
    return x.outputs[0]


def light_value(n, o):
    grey = (0.2126, 0.7152, 0.0722)
    far = o.name == 'terrain'
    col = n.image(W.load(BUILD_DIR / f'light-day-{"far" if far else "near"}.exr'), n.uv('light'))
    light = n.v('DOT_PRODUCT', col, grey, out=1)
    if far:                              # the far atlas holds albedo x light on the relief
        albedo = n.image(W.load(BUILD_DIR / 'terrain-albedo.png').copy(), n.uv('light'))
        albedo.node.image.colorspace_settings.name = 'sRGB'
        light = n.m('DIVIDE', light, n.m('MAXIMUM', n.v('DOT_PRODUCT', albedo, grey, out=1), 0.02))
    return light


def height(n):
    s = n.node('ShaderNodeSeparateXYZ')
    n.put(n.position(), s.inputs[0])
    return s.outputs[2], s.outputs[1]


def town_colour(n, o, name):
    col = n.vcol('wc_v2')
    tex = n.image(painted(WASH), n.v('DIVIDE', n.position(), (46.0,) * 3), box=True)
    col = n.v('MULTIPLY', col, n.mix(0.55, (1, 1, 1), n.v('DIVIDE', tex, wash_mean)))
    # neighbouring washes drift between peach and ochre
    col = n.v('MULTIPLY', col, n.mix(n.smooth(noise(n, 0.035), 0.35, 0.65), (1.0, 0.955, 0.93), (1.0, 0.985, 0.945)))
    if 'light' in o.data.uv_layers:
        light = n.m('MULTIPLY', light_value(n, o), n.m('ADD', 0.75, n.m('MULTIPLY', noise(n, 0.12, 3.0), 0.5)))
        s = n.m('SUBTRACT', 1.0, n.smooth(light, LIGHT_EDGE[1], LIGHT_EDGE[0]))
        col = n.v('MULTIPLY', col, n.mix(s, WARM, SHADE_TOWN))
    return col


def hill_colour(n, o, name):
    if name == 'vegetation':
        col = n.vcol('wc_v2')
    elif name == 'hills':
        share = n.node('ShaderNodeSeparateXYZ')
        n.put(n.image(green_img, n.uv('light')), share.inputs[0])
        g = n.m('ADD', share.outputs[0], n.m('MULTIPLY', n.m('SUBTRACT', noise(n, 0.018, 3.0), 0.5), 1.2))
        col = n.mix(n.smooth(g, 0.25, 0.75), tuple(P['hill_rock']), tuple(P['hill_green']))
        tone = n.m('ADD', 0.90, n.m('MULTIPLY', share.outputs[1], 0.14))         # terraces, just hinted
        col = n.v('MULTIPLY', col, n.node_vec(tone))
    else:
        return n.vcol('wc_v2')
    z, y = height(n)
    far = n.m('MULTIPLY', n.smooth(n.m('ADD', z, n.m('MULTIPLY', n.m('SUBTRACT', noise(n, 0.01), 0.5), 60.0)), 25.0, 190.0), 0.75)
    col = n.mix(far, col, tuple(P['hill_far']))
    s = n.m('SUBTRACT', 1.0, n.smooth(light_value(n, o), LIGHT_EDGE[1] * 0.8, LIGHT_EDGE[0]))
    return n.v('MULTIPLY', col, n.mix(n.m('MULTIPLY', s, 0.9), (1, 1, 1), SHADE_HILLS))


def sea_colour(n):
    d = W.shore_lookup(n, W.image_from('shore', W.shore_distance()))
    d = n.m('ADD', d, n.m('MULTIPLY', n.m('SUBTRACT', noise(n, 0.02, 3.0, (0.6, 1.6, 1)), 0.5), 70.0))
    col = n.mix(n.smooth(d, 2.0, 38.0), tuple(P['sea_shore']), tuple(P['sea_mid']))
    col = n.mix(n.smooth(d, 40.0, 140.0), col, tuple(P['sea_deep']))
    tex = n.image(painted(SEA), n.v('DIVIDE', n.position(), (240.0, 240.0, 1.0)))
    lum = n.m('DIVIDE', n.v('DOT_PRODUCT', tex, (1 / 3,) * 3, out=1), float(sea_mean.mean()))
    streak = n.smooth(noise(n, 0.05, 2.0, (0.25, 1.5, 1)), 0.50, 0.68)           # dry paper between strokes
    col = n.v('MULTIPLY', col, n.node_vec(n.m('POWER', lum, 0.35)))
    return n.mix(n.m('MULTIPLY', streak, 0.55), col, (0.98, 0.99, 0.98))


def node_vec(self, value):
    c = self.node('ShaderNodeCombineXYZ')
    for i in range(3):
        self.put(value, c.inputs[i])
    return c.outputs[0]


W.Nodes.node_vec = node_vec


def render_exr(path):
    s = scene.render.image_settings
    s.file_format, s.color_mode, s.color_depth = 'OPEN_EXR', 'RGB', '32'
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def materials(objs, build):
    for o in objs:
        me, cls = o.data, classes[o.name]
        me.materials.clear()
        slot = np.zeros(len(W.CLASSES), np.int32)
        for i, c in enumerate(np.unique(cls)):
            n = W.Nodes(f'v2-{o.name}-{W.CLASSES[c]}')
            alpha = n.m('LESS_THAN', n.attr('_GLOW', 'Alpha'), 0.05) if o.name == 'lamps' else None
            me.materials.append(n.emit(build(n, o, W.CLASSES[c]), alpha))
            slot[c] = i
        me.polygons.foreach_set('material_index', slot[cls])


def is_hill(o, name):
    return o.name == 'terrain' and name in ('hills', 'vegetation')


def render_passes():
    t = time.time()
    W.show_all()
    W.repair_points()
    objs = W.near_objects() + [bpy.data.objects[n] for n in ('terrain', 'glass', 'lamps')]
    for o in objs:
        classes[o.name] = W.classify(o)
        W.write_face_attr(o, 'wc_class', classes[o.name])
        pig = pigment(o, classes[o.name])
        a = o.data.color_attributes.new('wc_v2', 'FLOAT_COLOR', 'CORNER')
        a.data.foreach_set('color', np.column_stack([pig, np.ones(len(pig))]).astype(np.float32).ravel())
    W.set_cycles(32)
    W.set_camera('site', SIZE)
    sea = W.add_sea()
    materials(objs, lambda n, o, c: hill_colour(n, o, c) if is_hill(o, c) else town_colour(n, o, c))
    n = W.Nodes('v2-sea')
    W.assign(sea, n.emit(sea_colour(n)))
    render_exr(OUT / 'pass-colour.exr')

    def mask(n, o, c):
        z, _ = height(n)
        c3 = n.node('ShaderNodeCombineXYZ')
        n.put(0.0 if is_hill(o, c) or c in ('beach', 'sea') else 1.0, c3.inputs[0])
        n.put(n.smooth(z, 0.0, 200.0), c3.inputs[2])
        return c3.outputs[0]

    materials(objs, mask)
    W.assign(sea, W.Nodes('v2-sea-mask').emit((0, 1, 0)))
    render_exr(OUT / 'pass-mask.exr')
    timed('render', t)


# --- pass 2: strokes ---------------------------------------------------------------------------------

def kuwahara(rgb, size, name):
    """Anisotropic Kuwahara through the compositor; `rgb` is bottom row first like Blender images."""
    h, w = rgb.shape[:2]
    img = W.image_from(f'k-{name}', rgb)
    img.filepath_raw, img.file_format = str(OUT / 'k-in.exr'), 'OPEN_EXR'
    img.save()
    img = bpy.data.images.load(str(OUT / 'k-in.exr'), check_existing=False)
    img.colorspace_settings.name = 'Non-Color'
    tree = bpy.data.node_groups.new(f'k-{name}', 'CompositorNodeTree')
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    src, k, out = (tree.nodes.new(t) for t in ('CompositorNodeImage', 'CompositorNodeKuwahara', 'NodeGroupOutput'))
    src.image = img
    k.inputs['Size'].default_value = size
    k.inputs['Uniformity'].default_value = 3
    k.inputs['Sharpness'].default_value = 0.75
    k.inputs['Eccentricity'].default_value = 1.4
    tree.links.new(src.outputs[0], k.inputs['Image'])
    tree.links.new(k.outputs[0], out.inputs[0])
    scene.compositing_node_group = tree
    scene.render.use_compositing = True
    scene.render.resolution_x, scene.render.resolution_y = w, h
    render_exr(OUT / 'k-out.exr')
    scene.compositing_node_group = None
    res = bpy.data.images.load(str(OUT / 'k-out.exr'), check_existing=False)
    res.colorspace_settings.name = 'Non-Color'
    return W.pixels(res)[..., :3].copy()


# --- pass 3: the sheet ------------------------------------------------------------------------------------

def blur(a, sigma):
    """Gaussian blur with mirrored borders."""
    a = a if a.ndim == 3 else a[..., None]
    pad = int(sigma * 3) + 1
    p = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), 'reflect')
    fy = np.fft.fftfreq(p.shape[0])[:, None, None]
    fx = np.fft.rfftfreq(p.shape[1])[None, :, None]
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))
    r = np.fft.irfft2(np.fft.rfft2(p, axes=(0, 1)) * g, s=p.shape[:2], axes=(0, 1))[pad:-pad, pad:-pad]
    return r.astype(np.float32)


def field(h, w, cell, seed, octaves=1, stretch=1.0):
    """Smooth noise, mean 0, standard deviation 1; features of about `cell` px, `stretch` x wider."""
    rng, out, amp = np.random.default_rng(seed), np.zeros((h, w), np.float32), 1.0
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None]
    for _ in range(octaves):
        g = np.exp(-((fx * stretch) ** 2 + fy ** 2) * (cell ** 2) * 2.0)
        n = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((h, w))) * g, s=(h, w))
        out += (amp * n / n.std()).astype(np.float32)
        cell, amp = cell / 2.2, amp * 0.5
    return out / out.std()


def sample(img, y, x):
    h, w = img.shape[:2]
    y, x = np.clip(y, 0, h - 1.001), np.clip(x, 0, w - 1.001)
    j, i = y.astype(int), x.astype(int)
    a, b = (y - j)[..., None], (x - i)[..., None]
    return ((img[j, i] * (1 - b) + img[j, i + 1] * b) * (1 - a)
            + (img[j + 1, i] * (1 - b) + img[j + 1, i + 1] * b) * a)


def splash(h, w, k, count, seed=5):
    """Loose drops around the picture: amount of pigment per pixel, with a darker tide line."""
    rng, out = np.random.default_rng(seed), np.zeros((h, w), np.float32)
    for _ in range(count):
        a = rng.uniform(0, 2 * np.pi)
        r = rng.uniform(0.90, 1.12)
        cx, cy = w * (0.5 + 0.48 * r * np.cos(a)), h * (0.5 + 0.48 * r * np.sin(a))
        s = k * np.exp(rng.normal(1.6, 0.75))
        x0, x1, y0, y1 = int(cx - 2 * s - 2), int(cx + 2 * s + 3), int(cy - 2 * s - 2), int(cy + 2 * s + 3)
        x0, y0 = max(x0, 0), max(y0, 0)
        if x0 >= min(x1, w) or y0 >= min(y1, h):
            continue
        yy, xx = np.mgrid[y0:min(y1, h), x0:min(x1, w)]
        t = np.arctan2(yy - cy, xx - cx)
        rad = s * (1 + 0.12 * np.sin(3 * t + a * 5) + 0.07 * np.sin(5 * t + a * 9))
        d = np.hypot(yy - cy, xx - cx)
        drop = TX.step(rad - d, -0.8, 0.8) * (0.55 + 0.45 * np.exp(-np.maximum(rad - d, 0) / (1.5 * k + 0.1 * s)))
        tile = out[y0:min(y1, h), x0:min(x1, w)]
        np.maximum(tile, drop * rng.uniform(0.35, 0.9), out=tile)
    return out


def paint(name, c, colour, mask):
    t = time.time()
    h, w = colour.shape[:2]
    k = w / 2560
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # the hand: a slow sway and a small shake, before the strokes are laid
    dy = field(h, w, 120 * k, 1) * 0.75 + field(h, w, 28 * k, 3) * 0.4
    dx = field(h, w, 120 * k, 2) * 0.75 + field(h, w, 28 * k, 4) * 0.4
    col = sample(colour, yy + dy * c['WOBBLE'] * k, xx + dx * c['WOBBLE'] * k)
    msk = sample(mask, yy + dy * c['WOBBLE'] * k, xx + dx * c['WOBBLE'] * k)
    town = kuwahara(col, c['STROKE_TOWN'] * k, f'{name}-town')
    hill = kuwahara(col, c['STROKE_HILLS'] * k, f'{name}-hill')
    m = TX.step(blur(msk[..., 0], 2.5 * k), 0.25, 0.75)
    col = hill * (1 - m) + town * m
    # wet-in-wet: part of the colour runs over the borders, more on the hills
    wet = blur(col, 14 * k)
    share = c['BLEED'] * (1.4 - 0.9 * m) * np.clip(0.6 + 0.4 * field(h, w, 90 * k, 6)[..., None], 0, 1.4)
    col = col * (1 - np.clip(share, 0, 0.9)) + wet * np.clip(share, 0, 0.9)
    # borders of the washes: a paper gap on one side, a little gathered pigment on the other
    lum = col.mean(2)
    dog = lum - blur(lum, 5 * k)[..., 0]
    broken = np.clip(0.5 + 0.6 * field(h, w, 40 * k, 7), 0, 1)
    gap = np.clip(dog * 14, 0, 1) * broken * c['GAPS']
    edge = np.clip(-dog * 14, 0, 1) * broken * c['EDGE']
    col = col * (1 - gap[..., None]) + gap[..., None]
    col = col * (1 - edge[..., None] * np.array((0.9, 1.0, 0.8)))
    grey = col.mean(2, keepdims=True)
    vivid = np.clip(grey + (col - grey) * c['VIVID'], 0, 1)
    col = col * (1 - m) + (1 - (1 - vivid) * 0.94) * m
    # density of the pigment, blooms where clean water pushed it away
    dens = (field(h, w, 210 * k, 8, 3) * 0.6 + field(h, w, 50 * k, 9, 2, 2.0) * 0.4) * c['TURBULENCE']
    soft = 1 - 0.55 * m[..., 0]
    b = field(h, w, 150 * k, 10, 4)
    bloom = TX.step(b, 0.75, 1.0)
    tide = np.exp(-((b - 0.75) / 0.07) ** 2)
    dens = dens * soft + (tide * 0.55 - bloom * 0.5) * c['BLOOMS'] * (1 - 0.85 * m[..., 0])
    dens = np.minimum(dens, 0.45 + 0.3 * np.minimum(dens - 0.45, 1))             # no heavy puddles
    # wash-out: distance from the focus, sooner on the high hills, later on the town
    cx, cy = c['CENTRE'][0] * w, (1 - c['CENTRE'][1]) * h
    d = ((np.abs(xx - cx) / (c['RADIUS'][0] * w)) ** 2.4 + (np.abs(yy - cy) / (c['RADIUS'][1] * h)) ** 2.4) ** (1 / 2.4)
    near_town = TX.step(blur(msk[..., 0], 45 * k)[..., 0], 0.15, 0.75)
    near_town = near_town * (1 - TX.step(d, 0.88, 1.12))          # the sheet still ends somewhere
    d = d - c['TOWN_HOLD'] * near_town + 0.10 * blur(msk[..., 2], 20 * k)[..., 0] * (1 - m[..., 0])
    n1 = field(h, w, 130 * k, 11, 4, 1.5)
    lo, hi = c['FADE']
    amount = 1 - TX.step(d + n1 * c['FADE_NOISE'] * 0.30, lo, hi)
    top = TX.step(h - 1 - yy + n1 * 14 * k, 4 * k, 46 * k)                        # nothing is cut by the frame
    # the thin end of the wash breaks into blots with a tide line
    blot = TX.step(amount + field(h, w, 60 * k, 12, 3) * 0.07, 0.10, 0.16)
    line = np.exp(-((amount + field(h, w, 60 * k, 12, 3) * 0.07 - 0.16) / 0.03) ** 2)
    amount = (np.clip(amount * 1.05, 0, 1) * blot + line * 0.10) * top
    drops = splash(h, w, k, c['SPLASH'])
    fill = blur(col, 60 * k)
    amount_drops = drops * (1 - TX.step(amount, 0.05, 0.4)) * 0.8
    # pigment as an amount: colour ^ density, thinned by the paper share
    grain = paper_grain(h, w)
    power = np.clip((1 + dens) * (1 + grain * c['GRAIN'] * 2.0), 0.25, 2.2) * (1 - c['PASTEL'])
    out = np.clip(col, 0.02, 1) ** (power * amount)[..., None]
    out = out * np.clip(fill, 0.02, 1) ** (amount_drops * 1.1)[..., None]
    out = out * sheet(h, w)
    img = W.image_from(f'v2-{name}', np.clip(out, 0, 1).astype(np.float32), is_float=False)
    img.filepath_raw, img.file_format = str(args.out / f'{name}.png'), 'PNG'
    img.save()
    timed(name, t)


def sheet(h, w):
    p = W.pixels(painted(PAPER))[..., :3]
    p = np.tile(p, (h // p.shape[0] + 1, w // p.shape[1] + 1, 1))[:h, :w]
    return np.clip(p * (np.array((0.995, 0.988, 0.972)) / p.mean((0, 1))), 0, 1)


def paper_grain(h, w):
    g = sheet(h, w).mean(2)
    return -(g - blur(g, 12)[..., 0]) / 0.05


# --- run --------------------------------------------------------------------------------------------------------

classes = {}
wash_mean = tuple(map(float, W.pixels(painted(WASH))[..., :3].mean((0, 1))))
sea_mean = W.pixels(painted(SEA))[..., :3].mean((0, 1))
green_img = W.image_from('relief-green', relief_green())
if not args.keep:
    render_passes()
passes = [W.pixels(W.load(OUT / f'pass-{p}.exr'))[..., :3].copy() for p in ('colour', 'mask')]
for v in args.variant.split(','):
    paint(v, {**BASE, **VARIANTS[v]}, *passes)
TIMES['total'] = round(time.time() - T0, 1)
W.write_json(OUT / 'report.json', {'seconds': TIMES, 'variants': {v: {**BASE, **VARIANTS[v]} for v in args.variant.split(',')}})
print('[v2] done', TIMES)
