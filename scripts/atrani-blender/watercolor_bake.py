"""Watercolour atlases, ink-line geometry and a draft hero frame. Never saves the .blend.

Blender -b --factory-startup blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_bake.py -- \
    [--stage bake,lines,frame] [--textures DIR] [--near 2048] [--far 2048] [--samples 1] \
    [--view site|manifest] [--size 2560x1440] [--crop x0,y0,x1,y1] [--out FILE] [--surface atlas|direct]

Needs the baked day light of the last final bake in build/atrani-blender/
(light-day-near.exr, light-day-far.exr, terrain-albedo.png, bake.json).

How a pixel is made (values in sRGB-like 0..1, multiplied as transparent washes):
    pigment ^ density  x  texture / mean(texture)  x  shadow wash(baked light)  x  dark rim of the wash
- pigment:  the existing albedo (COLOR_0) moved to a lighter, cleaner palette (PALETTE below).
- texture:  the painted file of PAINTED or <class>.png|jpg|webp from --textures (read only), else the
            placeholder of watercolor_textures.py. `hue` 1 takes the colour from the painting.
- shadow:   the light atlas decides where a blue-violet wash lies, with a soft, uneven border.
- rim:      pigment gathered at the borders of each light-UV island (edges of walls and roofs).

Output in build/watercolor/:
    wc-day-near.exr, wc-day-far.exr   linear factor for COLOR_0 (near) / full colour (relief, whose
                                      COLOR_0 is white), same UVs and layout as light-day-*.exr
    lines.glb, lines.json             feature edges as GL lines, for fat lines in the browser
    report-<stages>.json              settings and timings
`--surface atlas` renders what the site would show with those atlases; `--surface direct` samples the
textures at full resolution in the material, which is what a browser shader with tiling textures does.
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

T0 = time.time()
TIMES = {}

ap = argparse.ArgumentParser(prog='watercolor_bake.py')
ap.add_argument('--stage', default='bake,lines,frame')
ap.add_argument('--textures', type=Path, help='default: 3dTextures/ of the repository or of the checkout around this worktree')
ap.add_argument('--near', type=int, default=2048)
ap.add_argument('--far', type=int, default=2048)
ap.add_argument('--samples', type=int, default=32)
ap.add_argument('--view', choices=tuple(W.VIEWS), default='site')
ap.add_argument('--size', default='2560x1440')
ap.add_argument('--crop')
ap.add_argument('--surface', choices=('atlas', 'direct'), default='atlas')
ap.add_argument('--out', type=Path, default=W.DOCS / 'draft-watercolor.png')
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
STAGES = args.stage.split(',')
if args.textures is None:
    args.textures = next((d / '3dTextures' for d in (W.ROOT, W.ROOT.parent) if (d / '3dTextures').is_dir()), None)
W.WC_BUILD.mkdir(parents=True, exist_ok=True)


def log(*a):
    print(f'[wc {time.time() - T0:6.1f}s]', *a, flush=True)


def timed(name, t):
    TIMES[name] = round(time.time() - t, 1)
    log(name, TIMES[name], 's')


# --- tunables ----------------------------------------------------------------------

# scale: metres per texture tile. strength: exponent on texture / mean. hue: 0 keeps our pigment,
# 1 moves the mean colour of the class to the mean colour of the texture (for painted textures).
# proj: 'wall' = along the wall and up, 'roof' = along the house, 'box' = box projection (world axes).
CONFIG = {
    'facades': {'scale': 30.0, 'strength': 0.9, 'hue': 0.0, 'proj': 'wall'},
    'terraces': {'scale': 24.0, 'strength': 0.9, 'hue': 0.0, 'proj': 'roof', 'texture': 'facades'},
    'roofs': {'scale': 13.0, 'strength': 0.9, 'hue': 0.9, 'proj': 'roof'},
    'stone': {'scale': 11.0, 'strength': 0.9, 'hue': 0.8, 'proj': 'box'},
    'paving': {'scale': 26.0, 'strength': 0.8, 'hue': 0.0, 'proj': 'box', 'texture': 'facades'},
    'beach': {'scale': 40.0, 'strength': 0.9, 'hue': 0.0, 'proj': 'box', 'texture': 'facades'},
    'rocks': {'scale': 16.0, 'strength': 0.9, 'hue': 0.6, 'proj': 'box', 'texture': 'cliff'},
    'hills': {'scale': 52.0, 'strength': 1.0, 'hue': 1.0, 'proj': 'box'},
    'cliff': {'scale': 64.0, 'strength': 1.0, 'hue': 1.0, 'proj': 'box'},
    'vegetation': {'scale': 20.0, 'strength': 0.55, 'hue': 0.0, 'proj': 'box', 'texture': 'hills'},
    'majolica': {'scale': 12.0, 'strength': 1.0, 'hue': 0.0, 'proj': 'box', 'texture': 'facades'},
    'other': {'scale': 12.0, 'strength': 0.6, 'hue': 0.0, 'proj': 'box', 'texture': 'facades'},
    'shutters': {'scale': 12.0, 'strength': 0.6, 'hue': 0.0, 'proj': 'box', 'texture': 'facades'},
    'glass': {'scale': 12.0, 'strength': 0.6, 'hue': 0.0, 'proj': 'box', 'texture': 'facades'},
    'sea': {'scale': 16.0, 'strength': 0.6, 'hue': 0.0, 'proj': 'box', 'texture': 'facades'},   # the stream
}
# The paintings Greg made on 12 December 2026 (names as the generator saved them).
PAINTED = {'facades': '10_24AM-2', 'paper': '10_24AM', 'sea-a': '10_25AM-2', 'roofs': '10_25AM',
           'hills': '10_26AM-2', 'cliff': '10_26AM-3', 'sea-b': '10_26AM', 'stone': '10_27AM'}
PALETTE = {  # sRGB
    'beach': '#B9ABA0', 'leaf': '#93AB55', 'leaf_dark': '#557A48', 'glass': '#6E86A0', 'stream': '#9CCFD0',
    'sea_foam': '#F4FAF6',
}
SHADOW = (0.70, 0.70, 0.88)          # full shadow wash, sRGB factor
DEEP = (0.74, 0.70, 0.80)            # second wash in the darkest corners
LIGHT_EDGE = (0.62, 0.26)            # linear light: above = sunlit paper, below = full shadow wash
RIM = {'texels': 1.6, 'amount': 0.16}
ENCODE = 2.2                         # display-like value -> linear


def srgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


# --- pigment ------------------------------------------------------------------------

def recolour(rgb, chroma, lift):
    """Scales the saturation and lifts the value towards white paper."""
    v = np.maximum(rgb.max(1, keepdims=True), 1e-4)
    v2 = 1 - (1 - v) * lift
    return np.clip(v2 * (1 - (1 - rgb / v) * chroma), 0.02, 1)


# class: (chroma, lift)
TONE = {'facades': (0.82, 0.35), 'roofs': (1.0, 0.75), 'terraces': (0.9, 0.4), 'majolica': (0.9, 0.62), 'stone': (1.15, 0.62),
        'paving': (1.1, 0.5), 'rocks': (0.8, 0.5), 'vegetation': (0.85, 0.62), 'shutters': (0.9, 0.75),
        'other': (1.05, 0.8)}


def pigment(o, cls):
    """Per-loop sRGB pigment of an object (the new COLOR_0)."""
    total = W.face_data(o)['total']
    base = W.corner_albedo(o)[:, :3]
    loop_cls = np.repeat(cls, total)
    out = base.copy()
    for name, (chroma, lift) in TONE.items():
        k = loop_cls == W.CLS[name]
        if k.any():
            out[k] = recolour(base[k], chroma, lift)
    k = loop_cls == W.CLS['vegetation']                       # sap green to olive, by the old value
    if k.any():
        v = np.clip((base[k].max(1) - 0.3) / 0.45, 0, 1)[:, None]
        out[k] = srgb(PALETTE['leaf_dark']) * (1 - v) + srgb(PALETTE['leaf']) * v
    out[loop_cls == W.CLS['beach']] = srgb(PALETTE['beach'])
    out[loop_cls == W.CLS['glass']] = srgb(PALETTE['glass'])
    out[loop_cls == W.CLS['sea']] = srgb(PALETTE['stream'])
    if o.name == 'terrain':
        out[np.repeat(hills.relief_faces(o.data), total)] = 1.0      # colour comes from the far atlas
    return np.clip(out, 0, 1)


def relief_maps():
    """Far-atlas images of the relief, from the terrain albedo: tone around 1 (terrace shadows, paths)
    and the share of greenery (1) against limestone (0)."""
    a = W.pixels(W.load(BUILD_DIR / 'terrain-albedo.png'))[..., :3]
    h, w = a.shape[:2]
    hue, s, v = W.hsv(a.reshape(-1, 3))
    green = np.clip((hue - 50) / 16, 0, 1) * np.clip((s - 0.12) / 0.15, 0, 1)
    tone = np.clip(0.84 + (v - 0.38) * 1.1, 0.58, 1.10)
    return tone.reshape(h, w), green.reshape(h, w)


# --- projection ------------------------------------------------------------------------

def components(me):
    """Connected part per face (label propagation over the edges)."""
    ev = np.empty(len(me.edges) * 2, np.int64)
    me.edges.foreach_get('vertices', ev)
    a, b = ev.reshape(-1, 2).T
    lab = np.arange(len(me.vertices))
    while True:
        new = lab.copy()
        np.minimum.at(new, a, lab[b])
        np.minimum.at(new, b, lab[a])
        new = new[new]
        if np.array_equal(new, lab):
            break
        lab = new
    lv = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', lv)
    ls = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get('loop_start', ls)
    return np.unique(lab[lv[ls]], return_inverse=True)[1]


def projection(o):
    """UV layer `wc` in metres (walls: along the wall / height; flat faces: aligned with the house)
    and the corner attribute `wc_rand` (one random number per connected part)."""
    me, f = o.data, W.face_data(o)
    n = f['normal']
    part = components(me)
    count = part.max() + 1
    vertical = np.abs(n[:, 2]) < 0.4
    th = np.arctan2(n[:, 1], n[:, 0]) * 4
    weight = f['area'] * vertical
    angle = np.arctan2(np.bincount(part, weight * np.sin(th), count),
                       np.bincount(part, weight * np.cos(th), count)) / 4
    rng = np.random.default_rng(1837)
    rand, shift = rng.random(count), rng.random((count, 2)) * 97
    lv = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', lv)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    face = np.repeat(np.arange(len(part)), f['total'])
    p = co.reshape(-1, 3)[lv]
    length = np.maximum(np.hypot(n[:, 0], n[:, 1]), 1e-6)
    tx, ty = (-n[:, 1] / length)[face], (n[:, 0] / length)[face]
    wall = np.column_stack([p[:, 0] * tx + p[:, 1] * ty, p[:, 2]])
    c, s = np.cos(angle[part])[face], np.sin(angle[part])[face]
    roof = np.column_stack([p[:, 0] * c + p[:, 1] * s, -p[:, 0] * s + p[:, 1] * c])
    uv = np.where((np.abs(n[:, 2]) < 0.6)[face][:, None], wall, roof) + shift[part][face]
    layer = me.uv_layers.get('wc') or me.uv_layers.new(name='wc', do_init=False)
    layer.data.foreach_set('uv', uv.astype(np.float32).ravel())
    a = me.attributes.get('wc_rand') or me.attributes.new('wc_rand', 'FLOAT', 'CORNER')
    a.data.foreach_set('value', rand[part][face].astype(np.float32))


# --- textures ------------------------------------------------------------------------------

def texture(name, used={}):
    """(image, mean sRGB, 'file' | 'placeholder') of a class texture, read as plain values."""
    if name not in used:
        files = []
        if args.textures:
            names = [name] + ([f'*{PAINTED[name]}'] if name in PAINTED else [])
            files = [p for stem in names for e in ('png', 'jpg', 'jpeg', 'webp')
                     for p in sorted(args.textures.glob(f'{stem}.{e}'))]
        if files:
            img = W.load(files[0])
            rgb = W.pixels(img)[..., :3]
        else:
            rgb = TX.make(name)[::-1]
            img = W.image_from(f'placeholder-{name}', rgb, is_float=False)
        used[name] = (img, rgb.reshape(-1, 3).mean(0), files[0].name if files else 'placeholder')
    return used[name]


def textured(n, name, class_mean=None):
    """Socket: (texture / mean) ^ strength, with the hue shift of CONFIG."""
    cfg = CONFIG[name]
    img, mean, _ = texture(cfg.get('texture', name))
    if cfg['proj'] == 'box':
        col = n.image(img, n.v('DIVIDE', n.position(), (cfg['scale'],) * 3), box=True)
    else:
        col = n.image(img, n.v('DIVIDE', n.uv('wc'), (cfg['scale'],) * 3))
    ratio = n.vpow(n.v('DIVIDE', col, tuple(map(float, mean))), (cfg['strength'],) * 3)
    if cfg['hue'] and class_mean is not None:
        shift = (mean / np.maximum(class_mean, 0.05)) ** cfg['hue']
        ratio = n.v('MULTIPLY', ratio, tuple(map(float, shift)))
    return ratio


# --- the wash --------------------------------------------------------------------------------

def light_value(n, atlas, relief=False):
    col = n.image(W.load(BUILD_DIR / f'light-day-{atlas}.exr'), n.uv('light'))
    light = n.v('DOT_PRODUCT', col, (0.2126, 0.7152, 0.0722), out=1)
    if relief:
        # the far atlas holds albedo x light on the relief (bake.py far_combine): take the albedo out
        albedo = n.image(W.load(BUILD_DIR / 'terrain-albedo.png').copy(), n.uv('light'))
        albedo.node.image.colorspace_settings.name = 'sRGB'
        light = n.m('DIVIDE', light, n.m('MAXIMUM', n.v('DOT_PRODUCT', albedo, (0.2126, 0.7152, 0.0722), out=1), 0.02))
    return light


def shadow_wash(n, light):
    """Factor of the blue-violet shadow washes; the border wanders a little like a wet edge."""
    noise = n.node('ShaderNodeTexNoise', noise_dimensions='3D')
    n.put(n.position(), noise.inputs['Vector'])
    noise.inputs['Scale'].default_value = 0.22
    noise.inputs['Detail'].default_value = 3.0
    wander = n.m('MULTIPLY', n.m('SUBTRACT', noise.outputs[0], 0.5), 0.45)
    light = n.m('MULTIPLY', light, n.m('ADD', 1.0, wander))
    s = n.m('SUBTRACT', 1.0, n.smooth(light, LIGHT_EDGE[1], LIGHT_EDGE[0]))
    d = n.m('SUBTRACT', 1.0, n.smooth(light, 0.03, 0.16))
    return n.v('MULTIPLY', n.mix(s, (1, 1, 1), SHADOW), n.mix(d, (1, 1, 1), DEEP))


def wash(n, name, colour, atlas, class_mean):
    """(wash factor without the pigment, density exponent) sockets of one class."""
    tex = textured(n, name, class_mean)
    if name == 'hills':
        share = n.node('ShaderNodeSeparateXYZ')
        n.put(n.image(green_img, n.uv('light')), share.inputs[0])
        tex = n.mix(n.smooth(share.outputs[0], 0.3, 0.6), textured(n, 'cliff', class_mean), tex)
    # density: where the wash is darker the pigment itself is stronger; every house a little different
    lum = n.v('DOT_PRODUCT', tex, (1 / 3,) * 3, out=1)
    rand = 0.5 if name in ('hills', 'beach') or atlas == 'far' else n.attr('wc_rand')
    gain = 0.0 if CONFIG[name]['hue'] else 1.4           # a painting already holds its own density
    density = n.m('ADD', n.m('MULTIPLY', n.m('SUBTRACT', 1.0, lum), gain),
                  n.m('MULTIPLY', n.m('SUBTRACT', rand, 0.5), 0.5))
    factor = n.v('MULTIPLY', tex, n.vpow(colour, n.node_vec(density)))
    return n.v('MULTIPLY', factor, shadow_wash(n, light_value(n, atlas, atlas == 'far' and name in ('hills', 'beach'))) if atlas else (1, 1, 1))


def node_vec(self, value):
    c = self.node('ShaderNodeCombineXYZ')
    for i in range(3):
        self.put(value, c.inputs[i])
    return c.outputs[0]


W.Nodes.node_vec = node_vec


# --- scene preparation --------------------------------------------------------------------------

t = time.time()
W.show_all()
W.repair_points()
near, terrain = W.near_objects(), bpy.data.objects['terrain']
extra = [bpy.data.objects[n] for n in ('glass', 'lamps')]
classes = {o.name: W.classify(o) for o in near + [terrain] + extra}
class_mean = {}
acc = {c: [np.zeros(3), 0.0] for c in W.CLASSES}
for o in near + [terrain] + extra:
    W.write_face_attr(o, 'wc_class', classes[o.name])
    pig = pigment(o, classes[o.name])
    a = o.data.color_attributes.new('wc_pigment', 'FLOAT_COLOR', 'CORNER')
    a.data.foreach_set('color', np.column_stack([pig, np.ones(len(pig))]).astype(np.float32).ravel())
    projection(o)
    f = W.face_data(o)
    for c in np.unique(classes[o.name]):
        k = classes[o.name] == c
        acc[W.CLASSES[c]][0] += (pig[f['start'][k]] * f['area'][k, None]).sum(0)
        acc[W.CLASSES[c]][1] += f['area'][k].sum()
class_mean = {c: (s / a if a else np.ones(3)) for c, (s, a) in acc.items()}
tone, green = relief_maps()
relief_img, green_img = W.image_from('relief-tone', tone), W.image_from('relief-green', green)
class_mean['hills'] = np.ones(3)      # the paintings give the colour, the relief map only the tone
timed('prepare', t)
log('device', W.set_cycles(args.samples))
scene = bpy.context.scene


def class_materials(o, build):
    """One material slot per class; `build(nodes, class name, atlas)` returns the emission colour."""
    me = o.data
    me.materials.clear()
    present = np.unique(classes[o.name])
    slot = np.zeros(len(W.CLASSES), np.int32)
    atlas = ('far' if o.name == 'terrain' else 'near') if 'light' in me.uv_layers else None
    for i, c in enumerate(present):
        n = W.Nodes(f'wc-{o.name}-{W.CLASSES[c]}')
        alpha = n.m('LESS_THAN', n.attr('_GLOW', 'Alpha'), 0.05) if o.name == 'lamps' else None
        me.materials.append(n.emit(build(n, W.CLASSES[c], atlas), alpha))
        slot[c] = i
    me.polygons.foreach_set('material_index', slot[classes[o.name]])


def colour_socket(n, name, atlas):
    if atlas == 'far' and name == 'hills':
        return n.image(relief_img, n.uv('light'))
    if atlas == 'far' and name == 'beach':
        return tuple(map(float, srgb(PALETTE['beach'])))
    return n.vcol('wc_pigment')


# --- stage: bake -----------------------------------------------------------------------------------

def bake_target(objs, img):
    for o in objs:
        for m in o.data.materials:
            nt = m.node_tree
            tex = nt.nodes.new('ShaderNodeTexImage')
            tex.image = img
            nt.nodes.active = tex
            tex.select = True
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type='EMIT', margin=0, target='IMAGE_TEXTURES', uv_layer='light', use_clear=True)
    return W.pixels(img)[..., :3].copy()


def save_exr(rgb, name):
    img = W.image_from(name, rgb)
    img.filepath_raw = str(W.WC_BUILD / f'{name}.exr')
    img.file_format = 'OPEN_EXR'
    img.save()
    view = np.clip(rgb / 1.5, 0, 1) ** (1 / 2.2)
    p = W.image_from(f'{name}-view', view, is_float=False)
    p.filepath_raw = str(W.WC_BUILD / f'{name}.preview.png')
    p.file_format = 'PNG'
    p.save()


def plant_strip(far):
    """Plants share one texel block each in the strip above the relief: light only, as in bake.py."""
    src = W.pixels(W.load(BUILD_DIR / 'light-day-far.exr'))[..., :3]
    lum = src @ np.array((0.2126, 0.7152, 0.0722), np.float32)
    e = np.clip((lum - LIGHT_EDGE[1]) / (LIGHT_EDGE[0] - LIGHT_EDGE[1]), 0, 1)
    e = (e * e * (3 - 2 * e))[..., None]
    val = (np.array(SHADOW) * (1 - e) + e) ** ENCODE
    rows = round(34 / 2048 * far.shape[0])         # PLANT_STRIP + PLANT_GAP of bake.py
    k = src.shape[0] // far.shape[0]
    far[-rows:] = val[::k, ::k][-rows:] if k >= 1 else val[-rows:]


def stage_bake():
    scene.render.bake.margin = 0
    for key, objs, size in (('near', near, args.near), ('far', [terrain], args.far)):
        t = time.time()
        img = bpy.data.images.new(f'bake-{key}', size, size, float_buffer=True, alpha=False)
        img.colorspace_settings.name = 'Non-Color'

        def factor(n, name, atlas):
            colour = colour_socket(n, name, atlas)
            m = wash(n, name, colour, atlas, class_mean[name])
            if atlas == 'far' and name in ('hills', 'beach'):
                m = n.v('MULTIPLY', m, colour)
            return n.vpow(n.v('MAXIMUM', m, (0.001,) * 3), (ENCODE,) * 3)

        def flags(n, name, atlas):
            # covered; painted surface that gets a rim
            return (1.0, 1.0 if name in ('facades', 'roofs', 'stone', 'majolica') else 0.0, 0.0)

        for o in objs:
            class_materials(o, factor)
        rgb = bake_target(objs, img)
        timed(f'bake-{key}', t)
        t = time.time()
        scene.cycles.samples = 1
        for o in objs:
            class_materials(o, flags)
        flag = bake_target(objs, img)
        scene.cycles.samples = args.samples
        cover = flag[..., 0] > 0.5
        rim = np.ones(cover.shape, np.float32)
        if key == 'near':
            d = W.edge_distance(cover)
            texels = RIM['texels'] * size / 4096 + 0.6
            rim = 1 - RIM['amount'] * np.exp(-np.maximum(d - 1, 0) / texels) * (flag[..., 1] > 0.5) * (d > 0)
        out = W.fill_atlas(np.clip(rgb, 0, 1.5) * (rim ** ENCODE)[..., None], cover)
        if key == 'far':
            plant_strip(out)
        save_exr(out.astype(np.float32), f'wc-day-{key}')
        if key == 'near':
            save_exr(W.fill_atlas(np.repeat(rim[..., None], 3, 2), cover).astype(np.float32), 'wc-rim-near')
        timed(f'finish-{key}', t)
        log(f'{key} {size}px, covered {cover.mean():.1%}, mean factor', out[cover].mean(0).round(3))


# --- stage: lines -------------------------------------------------------------------------------------

LINE_TURN = np.radians(40)        # faces turning more than this share an ink line
LINE_MIN = 0.35                   # m, shortest kept edge
LINE_TWIN = 0.45                  # m, parallel lines closer than this (two sides of one bevel) become one


def feature_edges(o):
    """(m, 2, 3) end points of the edges worth inking, independent of the camera."""
    me = o.data
    f = W.face_data(o)
    lv, le = np.empty(len(me.loops), np.int64), np.empty(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', lv)
    me.loops.foreach_get('edge_index', le)
    face = np.repeat(np.arange(len(f['total'])), f['total'])
    order = np.argsort(le, kind='stable')
    ids, first, count = np.unique(le[order], return_index=True, return_counts=True)
    fa = face[order][first]
    fb = face[order][np.minimum(first + 1, len(order) - 1)]
    cos = np.einsum('ij,ij->i', f['normal'][fa], f['normal'][fb])
    skip = np.isin(classes[o.name], (W.CLS['beach'], W.CLS['sea'], W.CLS['vegetation']))
    keep = ((count == 1) | ((count == 2) & (cos < np.cos(LINE_TURN)))) & ~skip[fa]
    ev = np.empty(len(me.edges) * 2, np.int64)
    me.edges.foreach_get('vertices', ev)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    seg = co.reshape(-1, 3)[ev.reshape(-1, 2)[ids[keep]]] + np.array(o.matrix_world.translation)
    return seg


def drop_twins(seg):
    """Longest first; an edge whose midpoint lies within LINE_TWIN of a kept, parallel, longer one goes."""
    from mathutils.kdtree import KDTree
    d = seg[:, 1] - seg[:, 0]
    length = np.linalg.norm(d, axis=1)
    k = length >= LINE_MIN
    seg, d, length = seg[k], d[k], length[k]
    order = np.argsort(-length)
    seg, d, length = seg[order], d[order] / length[order, None], length[order]
    step = 1.0
    pts, owner = [], []
    for i, (a, L) in enumerate(zip(seg[:, 0], length)):
        for s in np.linspace(0, L, int(L / step) + 2):
            pts.append(a + d[i] * s)
            owner.append(i)
    tree = KDTree(len(pts))
    for j, p in enumerate(pts):
        tree.insert(p, j)
    tree.balance()
    alive = np.ones(len(seg), bool)
    mid = seg.mean(1)
    for i in range(len(seg)):
        for _, j, _ in tree.find_range(mid[i], LINE_TWIN + step / 2):
            q = owner[j]
            if q < i and alive[q] and abs(d[q] @ d[i]) > 0.97:
                off = mid[i] - seg[q, 0]
                if np.linalg.norm(off - d[q] * (off @ d[q])) < LINE_TWIN:
                    alive[i] = False
                    break
    return seg[alive]


def stage_lines():
    t = time.time()
    report, all_seg = {}, []
    for name in ('town', 'landmarks', 'shore'):
        raw = feature_edges(bpy.data.objects[name])
        seg = drop_twins(raw)
        report[name] = {'featureEdges': len(raw), 'segments': len(seg),
                        'metres': round(float(np.linalg.norm(seg[:, 1] - seg[:, 0], axis=1).sum()))}
        all_seg.append(seg)
    seg = np.concatenate(all_seg)
    me = bpy.data.meshes.new('ink')
    me.from_pydata(seg.reshape(-1, 3).tolist(), np.arange(len(seg) * 2).reshape(-1, 2).tolist(), [])
    o = bpy.data.objects.new('ink', me)
    scene.collection.objects.link(o)
    for x in bpy.context.view_layer.objects:
        x.select_set(False)
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    out = W.WC_BUILD / 'lines.glb'
    bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True, export_yup=True,
                              use_mesh_edges=True, export_materials='NONE', export_animations=False)
    bpy.data.objects.remove(o)
    report['total'] = {'segments': len(seg), 'glbBytes': out.stat().st_size, 'int16Bytes': len(seg) * 12}
    W.write_json(W.WC_BUILD / 'lines.json', report)
    timed('lines', t)
    log('lines', report)


# --- stage: frame -------------------------------------------------------------------------------------

def noise_field(h, w, scale, seed):
    """Smooth noise around 0 (about -1..1)."""
    n = TX.noise(np.random.default_rng(seed), scale * 1024 / max(h, w) if max(h, w) > 1024 else scale)
    y = np.linspace(0, 1023, h)
    x = np.linspace(0, 1023 * w / max(h, w), w)
    return (bilinear(n[..., None], y[:, None] + 0 * x[None], x[None] + 0 * y[:, None])[..., 0] - 0.5) * 2


def bilinear(img, y, x):
    h, w = img.shape[:2]
    y, x = np.clip(y, 0, h - 1.001), np.clip(x, 0, w - 1.001)
    j, i = y.astype(int), x.astype(int)
    a, b = (y - j)[..., None], (x - i)[..., None]
    return ((img[j, i] * (1 - b) + img[j, i + 1] * b) * (1 - a)
            + (img[j + 1, i] * (1 - b) + img[j + 1, i + 1] * b) * a)


def sea_material():
    n = W.Nodes('wc-sea')
    d = W.shore_lookup(n, W.image_from('shore', W.shore_distance()))
    wob = n.node('ShaderNodeTexNoise')
    n.put(n.position(), wob.inputs['Vector'])
    wob.inputs['Scale'].default_value = 0.05
    d = n.m('ADD', d, n.m('MULTIPLY', n.m('SUBTRACT', wob.outputs[0], 0.5), 14.0))
    layers = []
    for key, size, turn in (('sea-a', 120.0, 0.24), ('sea-b', 150.0, 0.20)):
        rot = n.node('ShaderNodeVectorRotate', rotation_type='Z_AXIS')
        n.put(n.position(), rot.inputs['Vector'])
        rot.inputs['Angle'].default_value = -turn
        # stretched in depth: the camera looks down at 20 degrees
        layers.append(n.image(texture(key)[0], n.v('DIVIDE', rot.outputs[0], (size, size * 1.7, 1.0))))
    near_sea = layers[0]
    blue = n.vpow(layers[1], (0.58,) * 3)                        # the dark painting thinned to a day wash
    col = n.mix(n.m('MULTIPLY', n.smooth(d, 12.0, 85.0), 0.85), near_sea, blue)
    col = n.mix(n.m('MULTIPLY', n.m('SUBTRACT', 1.0, n.smooth(d, 0.5, 24.0)), 0.75), col,
                tuple(map(float, srgb(PALETTE['sea_foam']))))
    # two drying lines that follow the beach
    for at, width, dark in ((2.2, 0.7, 0.16), (9.0, 0.9, 0.09)):
        k = n.m('EXPONENT', n.m('MULTIPLY', n.m('POWER', n.m('DIVIDE', n.m('SUBTRACT', d, at), width), 2.0), -1.0))
        col = n.v('MULTIPLY', col, n.node_vec(n.m('SUBTRACT', 1.0, n.m('MULTIPLY', k, dark))))
    return n.emit(n.vpow(n.v('MINIMUM', col, (1, 1, 1)), (ENCODE,) * 3))


def stage_frame():
    t = time.time()
    scene.cycles.samples = 32
    size = tuple(int(v) for v in args.size.split('x'))
    W.set_camera(args.view, size, [float(v) for v in args.crop.split(',')] if args.crop else None)
    sea = W.add_sea()
    rim = W.load(W.WC_BUILD / 'wc-rim-near.exr')

    def lit(n, name, atlas):
        colour = colour_socket(n, name, atlas)
        if atlas and args.surface == 'atlas':
            base = (1, 1, 1) if atlas == 'far' and name in ('hills', 'beach') else n.vpow(colour, (ENCODE,) * 3)
            return n.v('MULTIPLY', n.image(W.load(W.WC_BUILD / f'wc-day-{atlas}.exr'), n.uv('light')), base)
        m = n.v('MULTIPLY', colour, wash(n, name, colour, atlas, class_mean[name]))
        if atlas == 'near':
            m = n.v('MULTIPLY', m, n.image(rim, n.uv('light')))
        return n.vpow(n.v('MAXIMUM', m, (0.001,) * 3), (ENCODE,) * 3)

    for o in near + [terrain] + extra:
        class_materials(o, lit)
    W.assign(sea, sea_material())
    colour_png, line_png = W.WC_BUILD / 'frame-wash.png', W.WC_BUILD / 'frame-lines.png'
    W.render(colour_png)
    timed('render-wash', t)
    t = time.time()
    white = W.Nodes('white').emit((1, 1, 1, 1))
    ground = W.split_ground()
    for o in near + [terrain, sea, ground] + extra:
        W.assign(o, white)
    bpy.data.objects['lamps'].hide_render = True
    W.freestyle()
    W.render(line_png)
    timed('render-lines', t)
    t = time.time()
    compose(colour_png, line_png)
    timed('compose', t)


def compose(colour_png, line_png):
    """Screen-space part (the browser's job later): shaky hand, wash off the lines, paper, loose border."""
    col = W.pixels(W.load(colour_png))[..., :3]
    ink = W.pixels(W.load(line_png))[..., :3]
    h, w = col.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    k = w / 2560 if not args.crop else 1.0
    dy, dx = noise_field(h, w, 90, 1), noise_field(h, w, 90, 2)
    fy, fx = noise_field(h, w, 14, 3), noise_field(h, w, 14, 4)
    col = bilinear(col, yy + (dy * 3.0 + fy * 1.2 - 1.5) * k, xx + (dx * 3.0 + fx * 1.2 + 1.5) * k)
    ink = bilinear(ink, yy + dx * 1.6 * k, xx + dy * 1.6 * k)
    pressure = np.clip(0.80 + noise_field(h, w, 60, 5) * 0.45, 0.35, 1)[..., None]
    ink = 1 - (1 - ink) * pressure
    if not args.crop:
        # the sketch stops before the border of the sheet, with a ragged wet edge
        # the depth of the edge depends only on the place along each side, so no loose blots come off
        def side(n, seed, broad, strokes):
            """Ragged depth (share of the height) along one side of n pixels: broad sway plus brush ends."""
            at = np.arange(n, dtype=np.float32) / h
            wave = lambda cell, sd: np.interp(at / cell, np.arange(int(at[-1] / cell) + 3),
                                              np.random.default_rng(sd).uniform(-1, 1, int(at[-1] / cell) + 3))
            return wave(0.16, seed) * broad + wave(0.035, seed + 1) * strokes + wave(0.009, seed + 2) * strokes * 0.35

        left, right = xx - side(h, 21, 0.012, 0.016)[:, None] * h, w - 1 - xx - side(h, 31, 0.012, 0.016)[:, None] * h
        top, bottom = yy - side(w, 41, 0.010, 0.004)[None] * h, h - 1 - yy - side(w, 51, 0.014, 0.006)[None] * h
        ragged = np.minimum(np.minimum(left, right) - 0.012 * h, np.minimum(top + 0.016 * h, bottom)) / h
        ragged = ragged + 0.020 + noise_field(h, w, 14, 7) * 0.0025
        a = TX.step(ragged, 0.050, 0.062)[..., None]
        line = np.exp(-((ragged - 0.066) / 0.004) ** 2)[..., None] * 0.14
        col = (col * (1 - line)) * a + (1 - a)
        ink = 1 - (1 - ink) * TX.step(ragged, 0.02, 0.07)[..., None]
    img, _, _ = texture('paper')
    p = W.pixels(img)[..., :3]
    sheet = np.tile(p, (h // p.shape[0] + 1, w // p.shape[1] + 1, 1))[:h, :w]
    out = np.clip(col, 0, 1) * ink * sheet
    img = W.image_from('draft', out.astype(np.float32), is_float=False)
    img.filepath_raw = str(args.out)
    img.file_format = 'PNG'
    img.save()
    log('wrote', args.out)


# --- run ------------------------------------------------------------------------------------------------

for stage in STAGES:
    {'bake': stage_bake, 'lines': stage_lines, 'frame': stage_frame}[stage]()
TIMES['total'] = round(time.time() - T0, 1)
W.write_json(W.WC_BUILD / f'report-{"-".join(STAGES)}.json',
             {'atlas': {'near': args.near, 'far': args.far}, 'samples': args.samples, 'surface': args.surface,
              'textures': {k: texture(v.get('texture', k))[2] for k, v in CONFIG.items()}, 'seconds': TIMES})
log('done', TIMES)
