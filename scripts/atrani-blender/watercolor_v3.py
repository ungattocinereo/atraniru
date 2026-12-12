"""Draft v3 of the watercolour hero frame: four variants from strong textures to soft. Never saves the .blend.

Blender -b --factory-startup blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_v3.py -- \
    [--variant 1,2,3,4] [--size 2560x1440] [--textures DIR] [--out DIR] [--keep]

Passes in build/watercolor/v3/ (reused with --keep):
    colour    flat pigments with the baked light as one wash per side
    texture   the paintings divided by their mean (strength is chosen per variant)
    mask      town / sea / opening
    position  world position, for the focus on the bell tower and the painted contours
    normal    world normal * .5 + .5, for the painted contours
The sheet (strokes, contours, focus, wash-out) is composed in screen space.
"""
import argparse
import sys
import time
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import watercolor_lib as W  # noqa: E402
from common import BUILD_DIR  # noqa: E402
from watercolor_sheet import blur, field, sample, splash  # noqa: E402
from watercolor_textures import step  # noqa: E402

# --- knobs -------------------------------------------------------------------------------
# Lengths are pixels of a 2560 px wide frame unless metres are named.

BASE = {
    'PASTEL': 0.14,            # share of paper white mixed into every wash
    'STROKE_TOWN': 8.0,        # Kuwahara size on the town
    'STROKE_HILLS': 24.0,      # Kuwahara size on the hills and the sea
    'STROKE_FOCUS': 4.0,       # Kuwahara size on the bell tower
    'TEXTURE': 0.15,           # strength of the painted textures
    'TEXTURE_HILLS': 0.10,     # the same on the hills
    'WOBBLE': 2.2,             # how far the hand misses the straight line
    'BLEED_TOWN': 0.08,        # washes running into each other, on the town
    'BLEED_HILLS': 0.45,       # the same on the hills
    'GAPS': 0.30,              # paper gaps left between two washes
    'TURBULENCE': 0.30,        # uneven pigment density
    'BLOOMS': 0.45,            # water blooms on the hills
    'GRAIN': 0.14,             # paper grain in the pigment
    'CONTOUR': 0.0,            # strength of the contours painted with the brush, everywhere
    'CONTOUR_WIDTH': 2.6,      # their mean width
    'ACCENT': 0.45,            # the same contours and dark openings, only at the church and the front row
    'FOCUS_WARM': 0.85,        # yellow light on the tower and the centre
    'FOCUS_COOL': 0.34,        # how far the outer houses go to the colour of the mountain
    'VIVID': 1.12,             # chroma of the town
    'FADE': (0.70, 1.10),      # wash-out starts / ends (1 = the ellipse RADIUS around CENTRE)
    'FADE_NOISE': 0.30,
    'TOWN_HOLD': 0.34,         # how much later the town fades than the hills
    'SKY': 0.45,               # warm wash on the paper above the hills
    'SPLASH': 60,
}
VARIANTS = {
    '1': {'TEXTURE': 0.75, 'TEXTURE_HILLS': 0.42, 'STROKE_TOWN': 4.5, 'STROKE_HILLS': 11.0, 'STROKE_FOCUS': 3.0, 'GRAIN': 0.30,
          'TURBULENCE': 0.46, 'PASTEL': 0.08, 'BLEED_HILLS': 0.2, 'VIVID': 1.2, 'FADE': (0.78, 1.18)},
    '2': {'CONTOUR': 0.95, 'CONTOUR_WIDTH': 2.9, 'ACCENT': 0.9, 'STROKE_TOWN': 7.0, 'TEXTURE': 0.25, 'PASTEL': 0.12},
    '3': {},
    '4': {'PASTEL': 0.30, 'STROKE_TOWN': 11.0, 'STROKE_HILLS': 34.0, 'STROKE_FOCUS': 5.0, 'TEXTURE': 0.0, 'TEXTURE_HILLS': 0.0,
          'ACCENT': 0.22, 'FADE': (0.58, 1.02), 'BLOOMS': 0.6, 'SPLASH': 90, 'TURBULENCE': 0.24},
}
CENTRE, RADIUS = (0.50, 0.50), (0.49, 0.53)     # share of width and height, from the top left
TOWER = (2086, 585)                             # pixel of the bell tower, its world point is the focus
MIDDLE = (1440, 640)                            # pixel of the middle of the town, the second focus
TOWER_REACH, MIDDLE_REACH = 48.0, 50.0          # metres
PIGMENT = {  # sRGB
    'roofs': '#E8AC80', 'roofs_alt': '#EFC79A', 'stone': '#EBDCC4', 'paving': '#F1E7DA', 'beach': '#E9E0D6',
    'rocks': '#DDD8D0', 'terraces': '#FBF4E8', 'majolica': '#7DB795', 'glass': '#8FA3B2', 'shutters': '#97B3AC',
    'pale': '#E2DDD6', 'leaf': '#AFC196', 'sage': '#AEC0AC', 'hill': '#9DB5C0', 'rock': '#B7C4CE',
    'hill_far': '#CFDAE2', 'sea_shore': '#D9E8F0', 'sea_mid': '#A6C8E0', 'sea_deep': '#86AED2',
}
LIT = (1.0, 0.992, 0.972)                   # sunlit paper
SHADE_TOWN = (0.83, 0.755, 0.745)           # peach-grey side of a house, one wash
SHADE_HILLS = (0.86, 0.90, 0.95)
LIGHT_EDGE = (0.50, 0.30)                   # linear light: above = sunlit, below = shadow side
FACADE = (0.62, 0.30)                       # chroma kept, distance to white kept
YELLOW = (1.02, 0.955, 0.79)                # light on the focus
COOL = '#B3C6CF'                            # colour the outer houses drift to
CONTOUR_INK = '#6B4630'                     # warm umber
ACCENT_INK = '#5A4A48'
SKY = '#F8E2B4'
# file stamps in 3dTextures, scale in metres per tile, projection
TEXTURES = {'roofs': ('10_25AM', 13.0, 'uv'), 'stone': ('10_27AM', 11.0, 'box'), 'rocks': ('10_26AM-3', 16.0, 'box'),
            'hills': ('10_26AM-2', 60.0, 'box'), 'vegetation': ('10_26AM-2', 24.0, 'box')}
WASH, PAPER = '10_24AM-2', '10_24AM'

# --- set-up ----------------------------------------------------------------------------------

ap = argparse.ArgumentParser(prog='watercolor_v3.py')
ap.add_argument('--variant', default='1,2,3,4')
ap.add_argument('--size', default='2560x1440')
ap.add_argument('--textures', type=Path)
OUT = W.WC_BUILD / 'v3'
ap.add_argument('--out', type=Path, default=OUT)
ap.add_argument('--keep', action='store_true')
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if __name__ == '__main__' and '--' in sys.argv else [])
if args.textures is None:
    args.textures = next(d / '3dTextures' for d in (W.ROOT, W.ROOT.parent) if (d / '3dTextures').is_dir())
for d in (OUT, args.out):
    d.mkdir(parents=True, exist_ok=True)
SIZE = tuple(int(v) for v in args.size.split('x'))
T0, TIMES = time.time(), {}
scene = bpy.context.scene


def timed(name, t):
    TIMES[name] = round(time.time() - t, 1)
    print(f'[v3 {time.time() - T0:6.1f}s] {name} {TIMES[name]} s', flush=True)


def srgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


P = {k: srgb(v) for k, v in PIGMENT.items()}
classes, means = {}, {}


def painted(stamp):
    return W.load(next(args.textures.glob(f'*{stamp}.jpg')))


def mean_of(stamp):
    if stamp not in means:
        means[stamp] = tuple(map(float, W.pixels(painted(stamp))[..., :3].mean((0, 1))))
    return means[stamp]


# --- passes --------------------------------------------------------------------------------------

def pigment(o, cls):
    f = W.face_data(o)
    k = np.repeat(cls, f['total'])
    base = W.corner_albedo(o)[:, :3]
    v = np.maximum(base.max(1, keepdims=True), 1e-4)
    chroma, lift = FACADE
    out = np.clip((1 - (1 - v) * lift) * (1 - (1 - base / v) * chroma), 0, 1)
    for name in ('stone', 'paving', 'beach', 'rocks', 'terraces', 'majolica'):
        out[k == W.CLS[name]] = P[name]
    roof = k == W.CLS['roofs']
    r = W.corner_rand(o)[roof][:, None]
    out[roof] = P['roofs'] * (1 - r) + P['roofs_alt'] * r
    out[k == W.CLS['vegetation']] = P['sage'] if o.name == 'terrain' else P['leaf']
    out[k == W.CLS['sea']] = P['sea_mid']
    for name in ('shutters', 'glass'):                 # every window a little different, some nearly gone
        w = k == W.CLS[name]
        t = np.clip(W.corner_rand(o)[w] * 1.15, 0, 1)[:, None] ** 1.3
        out[w] = P[name] * (1 - t) + P['pale'] * t
    return out


def relief_green():
    a = W.pixels(W.load(BUILD_DIR / 'terrain-albedo.png'))[..., :3]
    h, w = a.shape[:2]
    hue, s, _ = W.hsv(a.reshape(-1, 3))
    green = np.clip((hue - 50) / 16, 0, 1) * np.clip((s - 0.12) / 0.15, 0, 1)
    return green.reshape(h, w)


def noise(n, scale, detail=2.0):
    x = n.node('ShaderNodeTexNoise', noise_dimensions='3D')
    n.put(n.position(), x.inputs['Vector'])
    x.inputs['Scale'].default_value, x.inputs['Detail'].default_value = scale, detail
    return x.outputs[0]


def off(n, scale, amount, detail=2.0):
    return n.m('MULTIPLY', n.m('SUBTRACT', noise(n, scale, detail), 0.5), amount)


def light_value(n, o):
    grey = (0.2126, 0.7152, 0.0722)
    far = o.name == 'terrain'
    light = n.v('DOT_PRODUCT', n.image(W.load(BUILD_DIR / f'light-day-{"far" if far else "near"}.exr'), n.uv('light')), grey, out=1)
    if far:                              # the far atlas holds albedo x light on the relief
        albedo = n.image(W.load(BUILD_DIR / 'terrain-albedo.png').copy(), n.uv('light'))
        albedo.node.image.colorspace_settings.name = 'sRGB'
        light = n.m('DIVIDE', light, n.m('MAXIMUM', n.v('DOT_PRODUCT', albedo, grey, out=1), 0.02))
    return light


def is_hill(o, name):
    return o.name == 'terrain' and name in ('hills', 'vegetation')


def combine(n, *xyz):
    c = n.node('ShaderNodeCombineXYZ')
    for i, v in enumerate(xyz):
        n.put(v, c.inputs[i])
    return c.outputs[0]


def axis(n, i):
    s = n.node('ShaderNodeSeparateXYZ')
    n.put(n.position(), s.inputs[0])
    return s.outputs[i]


def colour(n, o, name, lit=True):
    """Pigment of a class; `lit` adds the baked light as one wash (watercolor_v4.py brings its own sun)."""
    if is_hill(o, name):
        col = n.vcol('wc_v3')
        if name == 'hills':
            g = n.node('ShaderNodeSeparateXYZ')
            n.put(n.image(green_img, n.uv('light')), g.inputs[0])
            share = n.m('ADD', g.outputs[0], off(n, 0.016, 1.6, 3.0))
            col = n.mix(n.smooth(share, 0.2, 0.5), tuple(P['rock']), tuple(P['hill']))
            col = n.mix(n.smooth(share, 0.75, 1.1), col, tuple(P['sage']))
        # three layers: each ridge is lighter than the one in front and dissolves in mist at its foot
        z = n.m('ADD', axis(n, 2), off(n, 0.012, 46.0, 3.0))
        far = n.m('ADD', n.m('MULTIPLY', n.smooth(z, 46.0, 58.0), 0.36), n.m('MULTIPLY', n.smooth(z, 104.0, 120.0), 0.34))
        mist = n.m('ADD', n.m('SUBTRACT', n.smooth(z, 46.0, 58.0), n.smooth(z, 58.0, 92.0)),
                   n.m('SUBTRACT', n.smooth(z, 104.0, 120.0), n.smooth(z, 120.0, 165.0)))
        col = n.mix(n.m('ADD', far, n.m('MULTIPLY', mist, 0.22), clamp=True), col, tuple(P['hill_far']))
        if not lit:
            return col
        s = n.m('SUBTRACT', 1.0, n.smooth(light_value(n, o), 0.18, 0.6))
        return n.v('MULTIPLY', col, n.mix(s, (1, 1, 1), SHADE_HILLS))
    col = n.vcol('wc_v3')
    if lit and 'light' in o.data.uv_layers:
        light = n.m('MULTIPLY', light_value(n, o), n.m('ADD', 1.0, off(n, 0.10, 0.4, 3.0)))
        s = n.m('SUBTRACT', 1.0, n.smooth(light, LIGHT_EDGE[1], LIGHT_EDGE[0]))
        # the wash thins towards the foot of the wall
        col = n.v('MULTIPLY', col, n.mix(n.m('MULTIPLY', s, n.m('ADD', 0.92, off(n, 0.06, 0.5))), LIT, SHADE_TOWN))
    return col


def texture(n, o, name):
    stamp, scale, proj = TEXTURES.get(name, (WASH, 34.0, 'box'))
    tex = n.image(painted(stamp), n.v('DIVIDE', n.uv('wc') if proj == 'uv' else n.position(), (scale,) * 3), box=proj == 'box')
    ratio = n.v('DIVIDE', tex, mean_of(stamp))
    if name in ('hills', 'vegetation'):          # only the strokes, not the green of the painting
        ratio = combine(n, *[n.v('DOT_PRODUCT', ratio, (1 / 3,) * 3, out=1)] * 3)
    return ratio


def render_exr(path):
    s = scene.render.image_settings
    s.file_format, s.color_mode, s.color_depth = 'OPEN_EXR', 'RGB', '32'
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def render_passes():
    t = time.time()
    W.show_all()
    W.repair_points()
    objs = W.near_objects() + [bpy.data.objects[n] for n in ('terrain', 'glass', 'lamps')]
    for o in objs:
        classes[o.name] = W.classify(o)
        W.projection(o)
        pig = pigment(o, classes[o.name])
        a = o.data.color_attributes.new('wc_v3', 'FLOAT_COLOR', 'CORNER')
        a.data.foreach_set('color', np.column_stack([pig, np.ones(len(pig))]).astype(np.float32).ravel())
    W.set_cycles(32)
    W.set_camera('site', SIZE)
    sea = W.add_sea()

    def sea_colour(n):
        d = n.m('ADD', W.shore_lookup(n, shore), off(n, 0.015, 40.0, 3.0))
        col = n.mix(n.smooth(d, 1.0, 30.0), tuple(P['sea_shore']), tuple(P['sea_mid']))
        return n.mix(n.smooth(d, 40.0, 130.0), col, tuple(P['sea_deep']))

    shore = W.image_from('shore', W.shore_distance())
    opening = ('glass', 'shutters')

    def half_normal(n, *_):
        g = n.node('ShaderNodeNewGeometry').outputs['True Normal']
        return n.v('ADD', n.v('MULTIPLY', g, (0.5,) * 3), (0.5,) * 3)

    passes = {
        'colour': (colour, sea_colour, 32),
        'texture': (texture, lambda n: (1, 1, 1), 32),
        'mask': (lambda n, o, c: (0.0 if is_hill(o, c) or c in ('beach', 'sea') else 1.0, 0.0,
                                  1.0 if c in opening else 0.0), lambda n: (0, 1, 0), 32),
        'thing': (lambda n, o, c: (1.0 if o.name in ('props', 'lamps') or o.name.startswith('boat.') else 0.0,) * 3,
                  lambda n: (0, 0, 0), 32),
        'position': (lambda n, o, c: n.position(), lambda n: n.position(), 1),
        'normal': (half_normal, half_normal, 1),
    }
    for key, (build, build_sea, samples) in passes.items():
        for o in objs:
            me, cls = o.data, classes[o.name]
            me.materials.clear()
            slot = np.zeros(len(W.CLASSES), np.int32)
            for i, c in enumerate(np.unique(cls)):
                n = W.Nodes(f'v3-{key}-{o.name}-{W.CLASSES[c]}')
                alpha = n.m('LESS_THAN', n.attr('_GLOW', 'Alpha'), 0.05) if o.name == 'lamps' else None
                me.materials.append(n.emit(build(n, o, W.CLASSES[c]), alpha))
                slot[c] = i
            me.polygons.foreach_set('material_index', slot[cls])
        n = W.Nodes(f'v3-{key}-sea')
        W.assign(sea, n.emit(build_sea(n)))
        scene.cycles.samples = samples
        render_exr(OUT / f'pass-{key}.exr')
    timed('render', t)


# --- strokes ------------------------------------------------------------------------------------------

def kuwahara(rgb, size, name, sharp=0.8):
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
    for key, value in (('Size', size), ('Uniformity', 3), ('Sharpness', sharp), ('Eccentricity', 1.4)):
        k.inputs[key].default_value = value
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


def contour_source(position, normal, town, k, smooth=4.0, jump_at=(1.4, 3.0), turn_at=(0.45, 0.8)):
    """0..1 where two faces meet or one building stands in front of another; windows are too shallow."""
    n = kuwahara(normal, smooth * k, 'normal', 1.0) * 2 - 1
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-4)
    jumps, turns = np.zeros(town.shape, np.float32), np.zeros(town.shape, np.float32)
    r = max(1, round(1.5 * k))
    for ax in (0, 1):
        a, b = np.roll(position, r, ax), np.roll(position, -r, ax)
        na, nb = np.roll(n, r, ax), np.roll(n, -r, ax)
        jump = np.minimum(np.abs((n * (a - position)).sum(2)), 9) + np.minimum(np.abs((n * (b - position)).sum(2)), 9)
        turn = 1 - (na * nb).sum(2)
        jumps, turns = np.maximum(jumps, step(jump, *jump_at)), np.maximum(turns, step(turn, *turn_at) * 0.75)
    # one stroke per border: a turn next to a jump belongs to the same edge
    e = np.maximum(jumps, turns * (1 - step(blur(jumps, 3.5 * k)[..., 0], 0.03, 0.12)))
    return e * step(blur(town, 3 * k)[..., 0], 0.1, 0.5)


def brush_lines(e, width, k, seed):
    """Contours with pressure: width and strength vary, the brush lifts now and then."""
    h, w = e.shape
    broad = width * k * np.clip(1 + 0.45 * field(h, w, 70 * k, seed), 0.35, 2.0)
    thin, thick = blur(e, 0.9 * k)[..., 0], blur(e, 2.6 * k)[..., 0]
    t = np.clip((broad / k - 1.2) / 2.6, 0, 1)
    line = step(thin, 0.18, 0.55) * (1 - t) + step(thick, 0.16, 0.42) * t
    lift = step(field(h, w, 46 * k, seed + 1, 2), -1.0, -0.25)
    dry = np.clip(0.80 + 0.22 * field(h, w, 9 * k, seed + 2, 2, 2.0), 0.3, 1)
    return np.clip(line * lift * dry, 0, 1)


# --- the sheet -------------------------------------------------------------------------------------------

def sheet(h, w):
    p = W.pixels(painted(PAPER))[..., :3]
    p = np.tile(p, (h // p.shape[0] + 1, w // p.shape[1] + 1, 1))[:h, :w]
    return np.clip(p * (np.array((1.0, 0.992, 0.975)) / p.mean((0, 1))), 0, 1)


def compose(name, c, ps):
    t0 = time.time()
    h, w = ps['colour'].shape[:2]
    k = w / 2560
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dy = field(h, w, 120 * k, 1) * 0.75 + field(h, w, 28 * k, 3) * 0.4
    dx = field(h, w, 120 * k, 2) * 0.75 + field(h, w, 28 * k, 4) * 0.4
    hand = lambda a: sample(a if a.ndim == 3 else a[..., None], yy + dy * c['WOBBLE'] * k, xx + dx * c['WOBBLE'] * k)
    raw = ps['mask'][..., :1]
    tex = np.clip(ps['texture'], 0.3, 1.6)
    src = ps['colour'] * tex ** (c['TEXTURE'] * raw + c['TEXTURE_HILLS'] * (1 - raw))
    # focus: yellow light on the tower and the middle, the outer houses drift to the mountain
    f, thing = ps['focus'], ps['thing'][..., :1]
    cool = np.clip((1 - f) * c['FOCUS_COOL'] * (1 - thing), 0, 1)
    lum = src.mean(2, keepdims=True)
    mountain = np.clip(srgb(COOL) * (lum / srgb(COOL).mean()) ** 0.75, 0, 1)
    tinted = (src * (1 - cool) + mountain * cool) * (1 + (np.array(YELLOW) - 1) * f * c['FOCUS_WARM'] * (1 - thing))
    grey = tinted.mean(2, keepdims=True)
    tinted = grey + (tinted - grey) * (1 + (c['VIVID'] - 1) * np.maximum(f, 0.5))
    tinted = 1 - (1 - tinted) * (1 + 0.22 * ps['tower'])                # more contrast on the tower
    src = np.clip(src * (1 - raw) + tinted * raw, 0, 1)
    col, msk = hand(src), hand(ps['mask'])
    focus, front, church = (hand(ps[q]) for q in ('focus', 'front', 'church'))

    town = kuwahara(col, c['STROKE_TOWN'] * k, f'{name}-town')
    fine = kuwahara(col, c['STROKE_FOCUS'] * k, f'{name}-fine')
    hill = kuwahara(col, c['STROKE_HILLS'] * k, f'{name}-hill')
    m = step(blur(msk[..., 0], 1.6 * k), 0.3, 0.7)
    sea = step(blur(msk[..., 1], 3 * k), 0.3, 0.7)
    town = town * (1 - church) + fine * church
    col = hill * (1 - m) + town * m
    share = np.clip(0.6 + 0.4 * field(h, w, 90 * k, 6)[..., None], 0, 1.4)
    share = np.clip(share * (c['BLEED_HILLS'] * (1 - m) + c['BLEED_TOWN'] * m * (1 - church)), 0, 0.9)
    col = col * (1 - share) + blur(col, 14 * k) * share

    # paper gaps on the light side of a border
    lum = col.mean(2)
    dog = lum - blur(lum, 4 * k)[..., 0]
    gap = np.clip(dog * 14, 0, 1) * np.clip(0.5 + 0.6 * field(h, w, 40 * k, 7), 0, 1) * c['GAPS']
    col = col * (1 - gap[..., None]) + gap[..., None]

    # density: clouds on the hills, calm horizontal strokes on the sea, little on the town
    m1, s1 = m[..., 0], sea[..., 0]
    cloud = field(h, w, 210 * k, 8, 3) * 0.6 + field(h, w, 50 * k, 9, 2, 2.0) * 0.4
    streak = field(h, w, 15 * k, 13, 2, 14.0)
    swell = field(h, w, 60 * k, 14, 2, 9.0)
    b = field(h, w, 150 * k, 10, 4)
    bloom = step(b, 0.75, 1.0) * -0.5 + np.exp(-((b - 0.75) / 0.07) ** 2) * 0.5
    land = cloud * c['TURBULENCE'] * (1 - 0.6 * m1) + bloom * c['BLOOMS'] * (1 - m1)
    water = (streak * 0.5 + swell * 0.7) * c['TURBULENCE'] * 0.8
    dens = land * (1 - s1) + water * s1
    glint = step(field(h, w, 5 * k, 15, 1, 16.0) + 0.5 * streak, 1.75, 2.1) * s1 * 0.75      # dry paper on the water
    dens = np.minimum(dens, 0.4) * (1 - 0.8 * church[..., 0])

    # wash-out
    cx, cy = CENTRE[0] * w, (1 - CENTRE[1]) * h
    d = ((np.abs(xx - cx) / (RADIUS[0] * w)) ** 2.4 + (np.abs(yy - cy) / (RADIUS[1] * h)) ** 2.4) ** (1 / 2.4)
    near_town = step(blur(msk[..., 0], 45 * k)[..., 0], 0.15, 0.75) * (1 - step(d, 0.88, 1.12))
    d = d - c['TOWN_HOLD'] * near_town - 0.25 * church[..., 0]
    n1 = field(h, w, 130 * k, 11, 4, 1.5)
    amount = 1 - step(d + n1 * c['FADE_NOISE'] * 0.30, *c['FADE'])
    rag = amount + field(h, w, 60 * k, 12, 3) * 0.07
    top = step(h - 1 - yy + n1 * 14 * k, 4 * k, 46 * k)                # nothing is cut by the frame
    amount = (np.clip(amount * 1.05, 0, 1) * step(rag, 0.10, 0.16) + np.exp(-((rag - 0.16) / 0.03) ** 2) * 0.10) * top
    amount *= 1 - glint
    drops = splash(h, w, k, c['SPLASH']) * (1 - step(amount, 0.05, 0.4)) * 0.8

    g = sheet(h, w).mean(2)
    grain = -(g - blur(g, 12)[..., 0]) / 0.05
    power = np.clip((1 + dens) * (1 + grain * c['GRAIN'] * 2.0 * (1 - 0.5 * church[..., 0])), 0.25, 2.2)
    power *= 1 - c['PASTEL'] * (1 - 0.6 * church[..., 0])
    out = np.clip(col, 0.02, 1) ** (power * amount)[..., None]
    out = out * np.clip(blur(col, 60 * k), 0.02, 1) ** (drops * 1.1)[..., None]

    # contours painted with the brush; accents at the church and the front row
    edge = hand(ps['edge'])[..., 0]
    lines = brush_lines(edge, c['CONTOUR_WIDTH'], k, 30) * c['CONTOUR'] * (0.62 + 0.38 * focus[..., 0])
    place = np.clip(church[..., 0] + 0.55 * front[..., 0], 0, 1)
    thin = brush_lines(edge, 1.3, k, 40) * c['ACCENT'] * place * 0.8
    dark = step(blur(msk[..., 2], 1.2 * k)[..., 0], 0.35, 0.75) * c['ACCENT'] * place * 0.55
    visible = step(amount, 0.1, 0.6)
    for a, ink in ((lines, CONTOUR_INK), (np.maximum(thin, dark), ACCENT_INK)):
        a = np.clip(a * visible, 0, 1)[..., None]
        out = out * (1 - a + a * srgb(ink))

    # warm morning wash on the paper behind the hills
    up = step(yy / h + n1 * 0.06, 0.55, 1.05) * step(field(h, w, 200 * k, 16, 3, 1.6), -1.3, 1.6)
    sky = c['SKY'] * up * (1 - np.clip(amount * 1.3, 0, 1))
    out = out * srgb(SKY) ** sky[..., None] * sheet(h, w)

    img = W.image_from(f'v3-{name}', np.clip(out, 0, 1).astype(np.float32), is_float=False)
    img.filepath_raw, img.file_format = str(args.out / f'v3-{name}.png'), 'PNG'
    img.save()
    timed(f'variant-{name}', t0)


def prepare():
    """Passes plus the derived maps: focus, church, front row, contour source."""
    ps = {p: W.pixels(W.load(OUT / f'pass-{p}.exr'))[..., :3].copy() for p in ('colour', 'texture', 'mask', 'thing', 'position', 'normal')}
    h, w = ps['colour'].shape[:2]
    k = w / 2560
    pos, town = ps['position'], ps['mask'][..., 0]
    at = lambda p: np.median(pos[h - 1 - round(p[1] * k) - 3:h - 1 - round(p[1] * k) + 4,
                                 round(p[0] * k) - 3:round(p[0] * k) + 4].reshape(-1, 3), 0)
    tower, middle = at(TOWER), at(MIDDLE)
    print('[v3] tower', tower.round(1), 'middle', middle.round(1), flush=True)
    flat = lambda p: np.linalg.norm((pos - p)[..., :2], axis=2)
    near = np.exp(-(flat(tower) / TOWER_REACH) ** 2)
    ps['focus'] = blur(np.maximum(near, 0.80 * np.exp(-(flat(middle) / MIDDLE_REACH) ** 2)), 12 * k)
    ps['tower'] = blur((flat(tower) < 7.0) * (pos[..., 2] > tower[2] - 22) * town, 2 * k)
    ps['church'] = blur((1 - step(flat(tower), 24.0, 36.0)) * town, 2 * k)
    sea_row = np.percentile(pos[..., 1][town > 0.5], 2)
    ps['front'] = blur((1 - step(pos[..., 1], sea_row + 30, sea_row + 55)) * town, 4 * k)
    ps['edge'] = contour_source(pos, ps['normal'], town * (1 - blur(ps['thing'][..., 0], 2 * k)[..., 0]), k)[..., None]
    return ps


# --- run --------------------------------------------------------------------------------------------------------

green_img = W.image_from('relief-green', relief_green())
if __name__ == '__main__':
    if not args.keep:
        render_passes()
    t = time.time()
    ps = prepare()
    timed('prepare', t)
    for v in args.variant.split(','):
        compose(v, {**BASE, **VARIANTS[v]}, ps)
    TIMES['total'] = round(time.time() - T0, 1)
    W.write_json(OUT / 'report.json', {'seconds': TIMES, 'variants': {v: {**BASE, **VARIANTS[v]} for v in args.variant.split(',')}})
    print('[v3] done', TIMES)
