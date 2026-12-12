"""Draft v4 of the watercolour hero: the zoomed view on the bell tower, four lights, three camera angles.
Built on variant 3 of watercolor_v3.py. Never saves the .blend.

Blender -b --factory-startup blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_v4.py -- \
    [--variant A,B,C,D] [--angle 1,2,3] [--size 2560x1440] [--out DIR] [--keep]

The camera works like the rig of the site (framing.ts rigPlacement, camrig.ts): one pivot, one distance,
only the azimuth changes. Field of view, tilt, distance and zoom level are those of the site; the pivot is
moved from the pan path to the bell tower, so the camera turns around the tower. Every angle gets its own passes in build/watercolor/v4/ (reused with --keep), every variant
its own sun with ray-traced shadows. Strokes, contours and paper have the same size in pixels at every angle.
"""
import argparse
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import watercolor_lib as W  # noqa: E402
import watercolor_v3 as V3  # noqa: E402
from watercolor_sheet import blur, field, sample, splash  # noqa: E402
from watercolor_textures import step  # noqa: E402

# --- camera (scene coordinates, Y up, as in framing.ts) ------------------------------------------

PIVOT = (74.0, 42.0, -20.0)                                   # between the bell tower and the coast road
DISTANCE0 = 918.5                                             # start view of the site at 16:9
START_AZIMUTH, POLAR = 14.0, 20.0                             # degrees
ZOOM = 1.6                                                    # second zoom level of the site
ANGLES = {'1': 0.0, '2': -25.0, '3': 30.0}                    # azimuth from the start view (site limits -40..55)

# --- look: lengths are pixels of a 2560 px wide frame unless metres are named ---------------------

BASE = {
    **V3.BASE,
    'PASTEL': 0.10, 'STROKE_TOWN': 7.0, 'STROKE_HILLS': 26.0, 'STROKE_FOCUS': 4.0,
    'VIVID': 1.5, 'TEXTURE': 0.28, 'TEXTURE_HILLS': 0.10, 'FOCUS_COOL': 0.34, 'FOCUS_WARM': 0.75,
    'FADE': (0.62, 1.04), 'TOWN_HOLD': 0.32, 'SPLASH': 50, 'SKY': 0.45,
    'SUN': (240.0, 38.0),            # compass direction the light comes from, height (degrees)
    'SUN_SIZE': 3.0,                 # degrees: larger = softer cast shadows
    'SUN_TINT': (1.0, 0.985, 0.94),
    'SHADE': '#C3BFDB',              # cast shadow, a transparent lilac-blue wash
    'SIDE': '#E0D0D6',               # side turned away from the sun
    'SHADOW': 0.88,                  # strength of both
    'SHADOW_STROKE': 4.0,            # Kuwahara size of the shadow wash
    'AO': 0.42,                      # dark in corners and under eaves
    'LINES': 0.35,                   # strength of the contours
    'LINES_WIDTH': 1.9,
    'LINES_SHARE': 0.35,             # share of the borders that get a stroke
    'LINES_SIDE': 0.4,               # 1 = only on the shadow side of a form, 0 = anywhere
    'SHADOW_FAR': 1.0,               # the shadow washes away from the focus, as a share of SHADOW
    'RIM': 0.0,                      # pigment gathered on the darker side of a border
    'GRANULES': 0.0,                 # fine uneven pigment inside the washes of the town
    'POP': 0.0,                      # contrast of the town: darker darks, the paper stays white
    'POP_SAT': 0.0,                  # chroma of the town on top of VIVID
    'HILLS_CLEAN': 0.0,              # 1 = the hills keep the first wash of v4 (no lift, rim, granules)
    'SEA_EDGE': 0.0,                 # 1 = sea and beach run to the edge of the frame instead of washing out
}
VARIANTS = {
    'A': {'SHADOW': 0.8, 'LINES': 0.45, 'LINES_SHARE': 0.22},
    'B': {'SUN': (212.0, 56.0), 'SUN_SIZE': 0.8, 'SHADE': '#AEAED2', 'SIDE': '#D2C6D6', 'SHADOW': 1.0,
          'SHADOW_STROKE': 3.0, 'LINES': 0.62, 'LINES_SHARE': 0.42, 'SUN_TINT': (1.0, 0.99, 0.96)},
    'C': {'SUN': (118.0, 29.0), 'SUN_SIZE': 1.6, 'SHADE': '#B4B7D8', 'SIDE': '#C9C4DA', 'SHADOW': 1.0,
          'AO': 0.5, 'LINES': 0.62, 'LINES_SHARE': 0.5, 'LINES_SIDE': 1.0},
    'D': {'SUN': (226.0, 21.0), 'SUN_SIZE': 5.0, 'SUN_TINT': (1.0, 0.925, 0.76), 'SHADE': '#C6B6D6',
          'SIDE': '#E3C6CC', 'SHADOW': 0.95, 'SHADOW_STROKE': 6.0, 'LINES': 0.38, 'LINES_SHARE': 0.30,
          'LINES_WIDTH': 2.4, 'SKY': 0.7},
}
INK = '#8E5B3C'                                   # sienna, never black
TOWER, MIDDLE = (85.6, 35.4, 56.5), (-9.7, 59.6, 32.2)        # focus, Blender coordinates
TOWER_REACH, MIDDLE_REACH = 34.0, 34.0            # metres
CENTRE, RADIUS = (0.50, 0.50), (0.50, 0.54)

# --- set-up ---------------------------------------------------------------------------------------

ap = argparse.ArgumentParser(prog='watercolor_v4.py')
ap.add_argument('--variant', default='A,B,C,D')
ap.add_argument('--angle', default='1,2,3')
ap.add_argument('--size', default='2560x1440')
OUT = W.WC_BUILD / 'v4'
ap.add_argument('--out', type=Path, default=OUT)
ap.add_argument('--keep', action='store_true')
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if __name__ == '__main__' and '--' in sys.argv else [])
SIZE = tuple(int(v) for v in args.size.split('x'))
for d in (OUT, args.out):
    d.mkdir(parents=True, exist_ok=True)
srgb, scene, T0 = V3.srgb, bpy.context.scene, time.time()


def site_view(azimuth):
    """Eye and target of rigPlacement() for an azimuth relative to the start view."""
    pivot = np.array(PIVOT)
    az, pol, d = math.radians(START_AZIMUTH + azimuth), math.radians(POLAR), DISTANCE0 / ZOOM
    eye = pivot + d * np.array((math.sin(az) * math.cos(pol), math.sin(pol), math.cos(az) * math.cos(pol)))
    return {'eye': tuple(eye), 'target': tuple(pivot), 'fov': 12.0}


def sun_vector(c):
    az, el = (math.radians(v) for v in c['SUN'])
    return np.array((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))


# --- passes -----------------------------------------------------------------------------------------

def look(objs, classes, key, build, sea, build_sea):
    """Gives every object emission materials for one pass, one per face class."""
    for o in objs:
        me, cls = o.data, classes[o.name]
        me.materials.clear()
        slot = np.zeros(len(W.CLASSES), np.int32)
        for i, c in enumerate(np.unique(cls)):
            n = W.Nodes(f'v4-{key}-{o.name}-{W.CLASSES[c]}')
            me.materials.append(n.emit(build(n, o, W.CLASSES[c])))
            slot[c] = i
        me.polygons.foreach_set('material_index', slot[cls])
    n = W.Nodes(f'v4-{key}-sea')
    W.assign(sea, n.emit(build_sea(n)))


def render_passes(angles, variants, extra=()):
    """`extra`: more passes as (name, (build, build_sea, samples)), used by watercolor_v5.py."""
    W.show_all()
    W.repair_points()
    bpy.data.objects['lamps'].hide_render = True       # festival lights: their cards darken the hill by day
    objs = W.near_objects() + [bpy.data.objects[n] for n in ('terrain', 'glass')]
    classes = {}
    for o in objs:
        classes[o.name] = W.classify(o)
        W.projection(o)
        pig = V3.pigment(o, classes[o.name])
        a = o.data.color_attributes.new('wc_v3', 'FLOAT_COLOR', 'CORNER')
        a.data.foreach_set('color', np.column_stack([pig, np.ones(len(pig))]).astype(np.float32).ravel())
    W.set_cycles(32)
    sea, P = W.add_sea(), V3.P
    shore = W.image_from('shore', W.shore_distance())
    for a in angles:
        W.VIEWS[f'v4-{a}'] = site_view(ANGLES[a])
    cams = {a: W.set_camera(f'v4-{a}', SIZE) for a in angles}

    def sea_colour(n):
        d = n.m('ADD', W.shore_lookup(n, shore), V3.off(n, 0.015, 40.0, 3.0))
        col = n.mix(n.smooth(d, 1.0, 30.0), tuple(P['sea_shore']), tuple(P['sea_mid']))
        return n.mix(n.smooth(d, 40.0, 130.0), col, tuple(P['sea_deep']))

    def normal(n, *_):
        g = n.node('ShaderNodeNewGeometry').outputs['True Normal']
        return n.v('ADD', n.v('MULTIPLY', g, (0.5,) * 3), (0.5,) * 3)

    def ao(n, *_):
        x = n.node('ShaderNodeAmbientOcclusion', samples=8)
        x.inputs['Distance'].default_value = 7.0
        return V3.combine(n, *[x.outputs['AO']] * 3)

    passes = {
        'colour': (lambda n, o, c: V3.colour(n, o, c, lit=False), sea_colour, 32),
        'texture': (V3.texture, lambda n: (1, 1, 1), 32),
        # town, sea, umbrellas and boats
        'mask': (lambda n, o, c: (0.0 if V3.is_hill(o, c) or c in ('beach', 'sea') else 1.0, 0.0,
                                  1.0 if o.name == 'props' or o.name.startswith('boat.') else 0.0), lambda n: (0, 1, 0), 32),
        'position': (lambda n, o, c: n.position(), lambda n: n.position(), 1),
        'normal': (normal, normal, 1),
        'ao': (ao, ao, 48),
        **dict(extra),
    }

    def shoot(key, samples):
        scene.cycles.samples = samples
        for a in angles:
            scene.camera = cams[a]
            V3.render_exr(OUT / f'pass-{a}-{key}.exr')

    for key, (build, build_sea, samples) in passes.items():
        look(objs, classes, key, build, sea, build_sea)
        shoot(key, samples)

    # sun x facing x shadow, on white card
    white = bpy.data.materials.new('v4-card')
    white.use_nodes = True
    nt = white.node_tree
    nt.nodes.clear()
    bsdf, out = nt.nodes.new('ShaderNodeBsdfDiffuse'), nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf.inputs['Color'].default_value = (1, 1, 1, 1)
    nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
    for o in objs + [sea]:
        W.assign(o, white)
    next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND').inputs['Color'].default_value = (0, 0, 0, 1)
    sun = bpy.data.objects.new('v4-sun', bpy.data.lights.new('v4-sun', 'SUN'))
    scene.collection.objects.link(sun)
    sun.data.energy = math.pi
    for v in variants:
        c = {**BASE, **VARIANTS.get(v, {})}
        sun.data.angle = math.radians(c['SUN_SIZE'])
        sun.rotation_euler = V3.W.Vector(-sun_vector(c)).to_track_quat('-Z', 'Y').to_euler()
        shoot(f'sun{v}', 64)


# --- the sheet ----------------------------------------------------------------------------------------

def prepare(a):
    ps = {p: W.pixels(W.load(OUT / f'pass-{a}-{p}.exr'))[..., :3].copy()
          for p in ('colour', 'texture', 'mask', 'position', 'normal', 'ao')}
    k = ps['colour'].shape[1] / 2560
    pos, town = ps['position'], ps['mask'][..., 0]
    flat = lambda p: np.linalg.norm((pos - np.array(p))[..., :2], axis=2)
    near = np.exp(-(flat(TOWER) / TOWER_REACH) ** 2)
    ps['focus'] = blur(np.maximum(near, 0.75 * np.exp(-(flat(MIDDLE) / MIDDLE_REACH) ** 2)), 12 * k)
    ps['tower'] = blur((flat(TOWER) < 7.0) * (pos[..., 2] > TOWER[2] - 22) * town, 2 * k)
    ps['church'] = blur((1 - step(flat(TOWER), 18.0, 30.0)) * town, 2 * k)
    ps['edge'] = V3.contour_source(pos, ps['normal'], town * (1 - blur(ps['mask'][..., 2], 2 * k)[..., 0]), k)[..., None]
    return ps


def contours(edge, shade, church, c, k, seed):
    """A few tapering strokes: the brush comes down on some borders, mostly on the shadow side of the form."""
    h, w = edge.shape
    near = blur(shade, 5 * k)[..., 0]
    side = step(near, 0.18, 0.5)
    where = field(h, w, 95 * k, seed, 2)
    bar = np.quantile(where, 1 - c['LINES_SHARE'])
    press = step(where + 0.5 * church, bar - 0.35, bar + 0.55) * (1 - c['LINES_SIDE'] * (1 - side))
    thin, thick = blur(edge, 0.8 * k)[..., 0], blur(edge, 1.9 * k)[..., 0]
    broad = np.clip((press * c['LINES_WIDTH'] - 0.9) / 1.6, 0, 1)
    line = step(thin, 0.2, 0.6) * (1 - broad) + step(thick, 0.14, 0.46) * broad
    dry = np.clip(0.82 + 0.25 * field(h, w, 8 * k, seed + 1, 2, 2.0), 0.3, 1)
    return np.clip(line * press * dry, 0, 1)


def details(name, col, c, ps, hand, m, sea, k):
    """Second layer on the dry wash: the paintings of 3dTextures and dabs for windows and shutters."""
    h, w = col.shape[:2]
    paint = V3.kuwahara(hand(np.clip(ps['paint'], 0.3, 1.7), 0.7), c['STROKE_PAINT'] * k, f'{name}-paint', 0.9)
    grey = paint.mean(2, keepdims=True)
    paint = grey + (paint - grey) * c['PAINT_HUE'] * (m + 0.25 * (1 - m))      # the hills keep their blue-green
    near = np.maximum(np.maximum(hand(ps['front']), hand(ps['church'])), hand(ps['focus']))
    patchy = np.clip(0.78 + 0.34 * field(h, w, 110 * k, 25, 2), 0.2, 1.25)[..., None]      # the brush does not repeat every tile
    amount = (c['PAINT'] * (0.55 + 0.45 * near) * m + c['PAINT_HILLS'] * (1 - m)) * patchy * (1 - sea)
    col = 1 - (1 - col) * (1 - c['PAINT_LIFT'] * (1 - sea) * (1 - c['HILLS_CLEAN'] * (1 - m)))                   # the second layer only darkens: start lighter
    col = np.clip(col * np.clip(paint, 0.2, 1.8) ** amount, 0, 1)
    dab, opening = hand(ps['dab'], 0.7), blur(hand(ps['opening'][..., :1], 0.7), 0.7 * k)
    wet = np.clip(0.85 + 0.25 * field(h, w, 9 * k, 26, 2), 0.35, 1)[..., None]
    a = step(opening, 0.25, 0.75) * wet * c['DABS'] * (0.5 + 0.5 * near)
    return col * (1 - a) + dab * a


def compose(name, c, ps, light):
    h, w = ps['colour'].shape[:2]
    k = w / 2560
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dy = field(h, w, 120 * k, 1) * 0.75 + field(h, w, 28 * k, 3) * 0.4
    dx = field(h, w, 120 * k, 2) * 0.75 + field(h, w, 28 * k, 4) * 0.4
    hand = lambda a, s=1.0: sample(a if a.ndim == 3 else a[..., None], yy + dy * c['WOBBLE'] * s * k, xx + dx * c['WOBBLE'] * s * k)

    # local colour: texture, yellow focus, outer houses drift to the mountain
    raw, thing, f = ps['mask'][..., :1], ps['mask'][..., 2:3], ps['focus']
    src = ps['colour'] * np.clip(ps['texture'], 0.3, 1.6) ** (c['TEXTURE'] * raw + c['TEXTURE_HILLS'] * (1 - raw))
    cool = np.clip((1 - f) * c['FOCUS_COOL'] * (1 - thing), 0, 1)
    lum = src.mean(2, keepdims=True)
    mountain = np.clip(srgb(V3.COOL) * (lum / srgb(V3.COOL).mean()) ** 0.75, 0, 1)
    tint = (src * (1 - cool) + mountain * cool) * (1 + (np.array(V3.YELLOW) - 1) * f * c['FOCUS_WARM'] * (1 - thing))
    grey = tint.mean(2, keepdims=True)
    tint = grey + (tint - grey) * (1 + (c['VIVID'] - 1) * np.maximum(f, 0.5))
    tint = 1 - (1 - tint) * (1 + 0.22 * ps['tower'])
    src = np.clip(src * (1 - raw) + tint * raw, 0, 1)

    col, msk, church = hand(src), hand(ps['mask']), hand(ps['church'])
    town = V3.kuwahara(col, c['STROKE_TOWN'] * k, f'{name}-town')
    fine = V3.kuwahara(col, c['STROKE_FOCUS'] * k, f'{name}-fine')
    hill = V3.kuwahara(col, c['STROKE_HILLS'] * k, f'{name}-hill')
    m = step(blur(msk[..., 0], 1.6 * k), 0.3, 0.7)
    sea = step(blur(msk[..., 1], 3 * k), 0.3, 0.7)
    if 'front' in ps:                                                  # smaller strokes on the row above the road
        front = hand(ps['front'])
        town = town * (1 - front) + V3.kuwahara(col, c['STROKE_FRONT'] * k, f'{name}-front') * front
    col = hill * (1 - m) + (town * (1 - church) + fine * church) * m
    share = np.clip(0.6 + 0.4 * field(h, w, 90 * k, 6)[..., None], 0, 1.4)
    share = np.clip(share * (c['BLEED_HILLS'] * (1 - m) + c['BLEED_TOWN'] * m * (1 - church)), 0, 0.9)
    col = col * (1 - share) + blur(col, 14 * k) * share

    if c['RIM']:
        lum = col.mean(2)
        col = col * (1 - c['RIM'] * np.clip((blur(lum, 6 * k)[..., 0] - lum) * 8, 0, 1) * (1 - c['HILLS_CLEAN'] * (1 - m[..., 0])))[..., None]
    if 'paint' in ps:
        col = details(name, col, c, ps, hand, m, sea, k)

    # light: what faces the sun, what turns away, what lies in a cast shadow
    facing = np.clip((ps['normal'] * 2 - 1) @ sun_vector(c), 0, 1)
    sunny = np.clip(light.mean(2), 0, 1)
    away = 1 - step(facing, 0.04, 0.42)                               # form shadow, turns gradually
    cast = np.clip(1 - sunny / np.maximum(facing, 0.05), 0, 1) * step(facing, 0.02, 0.14)
    buf = np.stack([away, cast, 1 - ps['ao'].mean(2)], 2).astype(np.float32)
    buf = hand(buf, 0.8)
    crisp = V3.kuwahara(buf, c['SHADOW_STROKE'] * k, f'{name}-shadow')
    broad = V3.kuwahara(buf, 2.4 * c['SHADOW_STROKE'] * k, f'{name}-shadow-hill')
    buf = np.clip(crisp * m + broad * (1 - m), 0, 1)
    away, cast, corner = buf[..., 0], buf[..., 1], buf[..., 2]
    m1, s1 = m[..., 0], sea[..., 0]
    pool = np.clip(1 + 0.20 * field(h, w, 70 * k, 21, 3) + 0.08 * field(h, w, 14 * k, 22, 2), 0.5, 1.5)
    rim = np.clip(cast - blur(cast, 5 * k)[..., 0], 0, 1) * 0.35        # pigment settles at the edge of the wash
    strength = c['SHADOW'] * (0.35 + 0.65 * m1) * (1 - 0.55 * s1)
    if c['SHADOW_FAR'] < 1:
        strength = strength * (c['SHADOW_FAR'] + (1 - c['SHADOW_FAR']) * np.maximum(hand(f), hand(ps['front']))[..., 0])
    a_side = np.clip(away * (1 - cast) * pool * strength, 0, 1.3)[..., None]
    a_cast = np.clip((cast * pool + rim) * strength, 0, 1.4)[..., None]
    occl = np.clip((corner - 0.12) * 1.25, 0, 1) * c['AO'] * (0.4 + 0.6 * m1) * (1 - s1)
    glaze = srgb(c['SIDE']) ** a_side * srgb(c['SHADE']) ** a_cast * np.array((0.66, 0.56, 0.60)) ** occl[..., None]
    shade = np.clip(away * (1 - cast) * 0.8 + cast, 0, 1)
    lit = (1 - shade)[..., None] * (1 - sea)
    col = col * (1 + (np.array(c['SUN_TINT']) - 1) * lit * (0.3 + 0.7 * m))      # the mountain stays cool
    col = np.clip(1 - (1 - col) * (1 - 0.22 * lit * m), 0, 1)             # sunlit planes go towards paper

    # paper gaps on the light side of a border
    lum = (col * glaze).mean(2)
    gap = np.clip((lum - blur(lum, 4 * k)[..., 0]) * 10, 0, 1) * np.clip(0.4 + 0.6 * field(h, w, 40 * k, 7), 0, 1)
    gap = (gap * c['GAPS'] * (1 - shade))[..., None]
    col = col * (1 - gap) + gap

    # density: clouds on the hills, horizontal strokes on the sea
    cloud = field(h, w, 210 * k, 8, 3) * 0.6 + field(h, w, 50 * k, 9, 2, 2.0) * 0.4
    streak, swell = field(h, w, 15 * k, 13, 2, 14.0), field(h, w, 60 * k, 14, 2, 9.0)
    b = field(h, w, 150 * k, 10, 4)
    bloom = step(b, 0.75, 1.0) * -0.5 + np.exp(-((b - 0.75) / 0.07) ** 2) * 0.5
    land = cloud * c['TURBULENCE'] * (1 - 0.6 * m1) + bloom * c['BLOOMS'] * (1 - m1)
    dens = land * (1 - s1) + (streak * 0.5 + swell * 0.7) * c['TURBULENCE'] * 0.8 * s1
    dens = np.minimum(dens, 0.4) * (1 - 0.8 * church[..., 0])
    if c['GRANULES']:
        dens = dens + c['GRANULES'] * (field(h, w, 30 * k, 23, 3) * 0.6 + field(h, w, 3 * k, 24, 2) * 0.4) * (1 - s1) * (1 - c['HILLS_CLEAN'] * (1 - m1))
    glint = step(field(h, w, 5 * k, 15, 1, 16.0) + 0.5 * streak, 1.75, 2.1) * s1 * 0.75

    # wash-out
    cx, cy = CENTRE[0] * w, (1 - CENTRE[1]) * h
    d = ((np.abs(xx - cx) / (RADIUS[0] * w)) ** 2.4 + (np.abs(yy - cy) / (RADIUS[1] * h)) ** 2.4) ** (1 / 2.4)
    d = d - c['TOWN_HOLD'] * step(blur(msk[..., 0], 45 * k)[..., 0], 0.15, 0.75) * (1 - step(d, 0.86, 1.08)) - 0.2 * church[..., 0]
    n1 = field(h, w, 130 * k, 11, 4, 1.5)
    amount = 1 - step(d + n1 * c['FADE_NOISE'] * 0.30, *c['FADE'])
    rag = amount + field(h, w, 60 * k, 12, 3) * 0.07
    rim_y = np.minimum(yy, h - 1 - yy)
    rim_x = np.minimum(xx, w - 1 - xx)
    frame = step(np.minimum(rim_x, rim_y) + n1 * 14 * k, 4 * k, 50 * k)       # nothing is cut by the frame
    amount = (np.clip(amount * 1.05, 0, 1) * step(rag, 0.10, 0.16) + np.exp(-((rag - 0.16) / 0.03) ** 2) * 0.10) * frame
    if c['SEA_EDGE']:                                                  # cropped by the frame, like a print with a bleed
        beach = step(blur((ps['mask'][..., 1] < 0.5) * (ps['position'][..., 2] < 6.0), 45 * k)[..., 0], 0.04, 0.5)
        side = 1 - step(np.abs(xx - cx) / (RADIUS[0] * w) + n1 * 0.05, 0.94, 1.12)
        low = np.clip(1 - (yy / h - 0.28) / 0.14, 0, 1)                  # the near beach, not coves below the hill
        wet = np.clip(1 + 0.10 * field(h, w, 120 * k, 27, 3), 0.75, 1.1)
        amount = np.maximum(amount, c['SEA_EDGE'] * np.maximum(s1 * wet, beach * low * side))
    amount *= 1 - glint
    drops = splash(h, w, k, c['SPLASH']) * (1 - step(amount, 0.05, 0.4)) * 0.8

    paper = V3.sheet(h, w)
    g = paper.mean(2)
    grain = -(g - blur(g, 12)[..., 0]) / 0.05
    tooth = 1 + grain * c['GRAIN'] * 2.0 * (1 - 0.4 * church[..., 0])
    power = np.clip((1 + dens) * tooth, 0.25, 2.2) * (1 - c['PASTEL'] * (1 - 0.6 * church[..., 0]))
    out = np.clip(col, 0.02, 1) ** (power * amount)[..., None]
    out = out * np.clip(glaze, 0.02, 1) ** (np.clip(tooth, 0.4, 1.6) * amount)[..., None]
    out = out * np.clip(blur(col, 60 * k), 0.02, 1) ** (drops * 1.1)[..., None]

    if c['POP']:
        t = (m * np.clip(amount * 1.2, 0, 1)[..., None]) * (0.75 + 0.25 * np.maximum(hand(f), church))
        grey = out.mean(2, keepdims=True)
        out = np.clip(grey + (out - grey) * (1 + c['POP_SAT'] * t), 0.02, 1) ** (1 + c['POP'] * t)

    edge = hand(ps['edge'])[..., 0]
    line = contours(edge, shade, church[..., 0], c, k, 50) * c['LINES'] * step(amount, 0.1, 0.6)
    line *= 1 - 0.5 * np.clip(shade + occl, 0, 1)                      # on a shadow wash the same ink would turn black
    if 'fine' in ps:                                                   # cornices, railings, frames: hints near the focus
        thin = contours(hand(ps['fine'])[..., 0], shade, church[..., 0], {**c, **c['FINE']}, k, 60)
        place = np.maximum(np.maximum(church, hand(ps['front'])), c['FINE']['FAR'])[..., 0]
        line = np.maximum(line, thin * place * c['FINE']['LINES'] * step(amount, 0.1, 0.6) * (1 - 0.35 * shade))
    out = out * (1 - line[..., None] * (1 - srgb(INK)))

    up = step(yy / h + n1 * 0.06, 0.55, 1.05) * step(field(h, w, 200 * k, 16, 3, 1.6), -1.3, 1.6)
    sky = c['SKY'] * up * (1 - np.clip(amount * 1.3, 0, 1))
    out = out * srgb(V3.SKY) ** sky[..., None] * paper
    img = W.image_from(f'v4-{name}', np.clip(out, 0, 1).astype(np.float32), is_float=False)
    img.filepath_raw, img.file_format = str(args.out / f'v4-{name}.png'), 'PNG'
    img.save()
    print(f'[v4 {time.time() - T0:6.1f}s] {name}', flush=True)


# --- run ------------------------------------------------------------------------------------------------

if __name__ == '__main__':
    angles, variants = args.angle.split(','), args.variant.split(',')
    if not args.keep:
        render_passes(angles, variants)
        print(f'[v4 {time.time() - T0:6.1f}s] passes', flush=True)
    for a in angles:
        ps = prepare(a)
        for v in variants:
            light = W.pixels(W.load(OUT / f'pass-{a}-sun{v}.exr'))[..., :3]
            compose(f'{v}-{a}', {**BASE, **VARIANTS[v]}, ps, light)
    W.write_json(OUT / 'report.json', {'seconds': round(time.time() - T0, 1), 'views': {a: site_view(ANGLES[a]) for a in angles},
                                       'variants': {v: {**BASE, **VARIANTS[v]} for v in variants}})
    print(f'[v4 {time.time() - T0:6.1f}s] done', flush=True)
