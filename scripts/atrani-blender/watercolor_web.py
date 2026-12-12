"""Bakes the approved watercolour v8-30 into atlases for the live scene (`?wc=a`).
Never saves the .blend and writes only to build/watercolor/web/; watercolor_web.mjs packs the files.

Blender -b --factory-startup blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_web.py -- \
    [--near 4096] [--far 2048] [--samples 16] [--keep]

Everything of the sheet that does not depend on the camera is done here, per texel of the light UV: pigments, paintings,
windows, yellow focus, paper-white walls, shadow glazes, uneven pigment, contrast of the town. What lives on the sheet
(strokes, contours, lost edges, grain, wash-out, sea) is in src/scripts/atrani-blender/watercolor-a.ts.
A texel holds the final display colour v (0..1). It is the `sqrt` encoding of the site with scale 1: linear = v * v.
Small parts share one UV point on a neighbouring face; the shader paints them from COLOR_0 and wc-shade-near
(form side, cast shadow, corner).
"""
import argparse
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np

ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
sys.argv = sys.argv[:1]                                  # the drafts read their own options
sys.path.insert(0, str(Path(__file__).resolve().parent))
import watercolor_lib as W  # noqa: E402
import watercolor_v3 as V3  # noqa: E402
import watercolor_v4 as V4  # noqa: E402
import watercolor_v5 as V5  # noqa: E402
import watercolor_v8 as V8  # noqa: E402
from watercolor_sheet import blur  # noqa: E402
from watercolor_textures import step  # noqa: E402

ap = argparse.ArgumentParser(prog='watercolor_web.py')
ap.add_argument('--near', type=int, default=4096)
ap.add_argument('--far', type=int, default=2048)
ap.add_argument('--samples', type=int, default=16)
ap.add_argument('--keep', action='store_true')
args = ap.parse_args(ARGV)
OUT = W.WC_BUILD / 'web'
OUT.mkdir(parents=True, exist_ok=True)
C, T0, srgb, scene = V8.between(0.30), time.time(), V3.srgb, bpy.context.scene
PLAN_CELL = 2.0                          # metres
HILL_STROKE = 4.0                        # Kuwahara size in far texels (0.5 m each)


def log(*a):
    print(f'[web {time.time() - T0:6.1f}s]', *a, flush=True)


def normal(n, *_):
    g = n.node('ShaderNodeNewGeometry').outputs['True Normal']
    return n.v('ADD', n.v('MULTIPLY', g, (0.5,) * 3), (0.5,) * 3)


def ao(n, *_):
    x = n.node('ShaderNodeAmbientOcclusion', samples=8)
    x.inputs['Distance'].default_value = 7.0
    return V3.combine(n, *[x.outputs['AO']] * 3)


def flags(n, o, c):                      # town, small coloured things, covered by the bake
    return (0.0 if V3.is_hill(o, c) or c in ('beach', 'sea') else 1.0,
            1.0 if o.name == 'props' or o.name.startswith('boat.') else 0.0, 1.0)


PASSES = {
    'flags': (flags, 1),
    'colour': (lambda n, o, c: V3.colour(n, o, c, lit=False), 4),
    'texture': (V3.texture, args.samples), 'paint': (V5.paint, args.samples),
    'dab': (V5.dab, 4), 'opening': (V5.opening, 8),
    'normal': (normal, 1), 'position': (lambda n, o, c: n.position(), 1), 'ao': (ao, 32),
    # uneven water: pools of some 8 m, 1.5 m and 25 m
    'noise': (lambda n, o, c: V3.combine(n, V3.noise(n, 0.12, 3.0), V3.noise(n, 0.7, 3.0), V3.noise(n, 0.035, 4.0)), 4),
}


def bake(objs, img, kind, samples):
    scene.cycles.samples = samples
    for o in objs:
        for m in o.data.materials:
            tex = m.node_tree.nodes.new('ShaderNodeTexImage')
            tex.image = img
            m.node_tree.nodes.active = tex
            tex.select = True
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    extra = {'pass_filter': {'DIRECT'}} if kind == 'DIFFUSE' else {}
    bpy.ops.object.bake(type=kind, margin=0, target='IMAGE_TEXTURES', uv_layer='light', use_clear=True, **extra)
    return W.pixels(img)[..., :3].astype(np.float32)


def materials(objs, classes, key, build):
    for o in objs:
        me, cls = o.data, classes[o.name]
        me.materials.clear()
        slot = np.zeros(len(W.CLASSES), np.int32)
        for i, c in enumerate(np.unique(cls)):
            n = W.Nodes(f'web-{key}-{o.name}-{W.CLASSES[c]}')
            me.materials.append(n.emit(build(n, o, W.CLASSES[c])))
            slot[c] = i
        me.polygons.foreach_set('material_index', slot[cls])


def bake_passes():
    W.show_all()
    W.repair_points()
    bpy.data.objects['lamps'].hide_render = True
    sets = {'near': (W.near_objects(), args.near), 'far': ([bpy.data.objects['terrain']], args.far)}
    glass = bpy.data.objects['glass']
    classes = {}
    for o in sets['near'][0] + sets['far'][0]:
        classes[o.name] = W.classify(o)
        W.projection(o)
        pig = V3.pigment(o, classes[o.name])
        a = o.data.color_attributes.new('wc_v3', 'FLOAT_COLOR', 'CORNER')
        a.data.foreach_set('color', np.column_stack([pig, np.ones(len(pig))]).astype(np.float32).ravel())
    log('device', W.set_cycles(16))
    scene.render.bake.margin = 0
    images = {}
    for key, (objs, size) in sets.items():
        images[key] = bpy.data.images.new(f'web-{key}', size, size, float_buffer=True, alpha=False)
        images[key].colorspace_settings.name = 'Non-Color'
        for name, (build, samples) in PASSES.items():
            materials(objs, classes, name, build)
            np.save(OUT / f'{key}-{name}.npy', bake(objs, images[key], 'EMIT', samples).astype(np.float16 if name != 'position' else np.float32))
        log(key, 'passes')
    white = bpy.data.materials.new('web-card')
    white.use_nodes = True
    nt = white.node_tree
    nt.nodes.clear()
    bsdf, out = nt.nodes.new('ShaderNodeBsdfDiffuse'), nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf.inputs['Color'].default_value = (1, 1, 1, 1)
    nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
    for o in sets['near'][0] + sets['far'][0] + [glass]:
        W.assign(o, white)
    next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND').inputs['Color'].default_value = (0, 0, 0, 1)
    sun = bpy.data.objects.new('web-sun', bpy.data.lights.new('web-sun', 'SUN'))
    scene.collection.objects.link(sun)
    sun.data.energy, sun.data.angle = math.pi, math.radians(C['SUN_SIZE'])
    sun.rotation_euler = W.Vector(-V4.sun_vector(C)).to_track_quat('-Z', 'Y').to_euler()
    for key, (objs, _) in sets.items():
        np.save(OUT / f'{key}-sun.npy', bake(objs, images[key], 'DIFFUSE', 64).astype(np.float16))
    log('sun')


def density(col):
    return -np.log(np.clip(col, 0.03, 1)).astype(np.float32)


def blur_filled(a, cover, sigma):
    return blur(W.fill_atlas((a * cover[..., None]).astype(np.float32), cover), sigma)


def town_plan():
    """Share of built ground in plan (2 m cells, spread over some 6 m); what the draft takes from the blurred town mask."""
    raw, pos = np.load(OUT / 'near-flags.npy')[..., 0] > 0.5, np.load(OUT / 'near-position.npy')
    ix = ((pos[raw][:, :2] + 800) / PLAN_CELL).astype(int)
    n = int(1600 / PLAN_CELL)
    ix = ix[((ix >= 0) & (ix < n)).all(1)]
    g = np.zeros((n, n), np.float32)
    g[ix[:, 1], ix[:, 0]] = 1
    return blur(g, 3.0)[..., 0]


def save(name, rgb):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = rgb
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw, img.file_format = str(OUT / f'{name}.png'), 'PNG'
    img.save()


def compose(key, plan):
    """The part of watercolor_v7.compose() that belongs to the object, per texel, with the parameters of v8-30."""
    c = C
    ps = {p: np.load(OUT / f'{key}-{p}.npy').astype(np.float32) for p in (*PASSES, 'sun')}
    cover = ps['flags'][..., 2] > 0.5
    raw, thing, pos = ps['flags'][..., :1], ps['flags'][..., 1:2], ps['position']
    z = pos[..., 2:3]
    flat = lambda p: np.linalg.norm((pos - np.array(p, np.float32))[..., :2], axis=2, keepdims=True)
    to_tower = flat(V4.TOWER)
    f = np.maximum(np.exp(-(to_tower / V4.TOWER_REACH) ** 2), 0.75 * np.exp(-(flat(V4.MIDDLE) / V4.MIDDLE_REACH) ** 2))
    tower = (to_tower < 7.0) * (z > V4.TOWER[2] - 22) * raw
    church = (1 - step(to_tower, 18.0, 30.0)) * raw
    front = (1 - step(pos[..., 1:2], *V5.FRONT)) * raw
    pools, fine, wide = (np.clip((ps['noise'][..., i:i + 1] - 0.5) * 7.0, -2.5, 2.5) for i in range(3))
    up = ps['normal'][..., 2:3] * 2 - 1
    finish = c['EVEN'] + (1 - c['EVEN']) * (1 - step(to_tower + pools * 5, 26.0, 112.0))

    # local colour
    ix = np.clip(((pos[..., :2] + 800) / PLAN_CELL).astype(int), 0, plan.shape[0] - 1)
    court = (1 - raw) * step(plan[ix[..., 1], ix[..., 0]], 0.16, 0.42)[..., None] * (1 - step(z, 30.0, 44.0))
    court = court * (1 - step(pos[..., :1], 92.0, 104.0)) * step(z, 4.0, 8.0)
    base = ps['colour'] * (1 - 0.8 * court) + srgb('#EBE0CC') * 0.8 * court
    src = base * np.clip(ps['texture'], 0.3, 1.6) ** (c['TEXTURE_V7'] * raw + 0.08 * (1 - raw))
    cool = np.clip((1 - f) * c['FOCUS_COOL'] * (1 - thing), 0, 1)
    mountain = np.clip(srgb(V3.COOL) * (src.mean(2, keepdims=True) / srgb(V3.COOL).mean()) ** 0.75, 0, 1)
    tint = (src * (1 - cool) + mountain * cool) * (1 + (np.array(V3.YELLOW, np.float32) - 1) * f * c['FOCUS_WARM'] * (1 - thing))
    grey = tint.mean(2, keepdims=True)
    tint = grey + (tint - grey) * (1 + (c['VIVID'] - 1) * np.maximum(f, 0.45))
    tint = 1 - (1 - tint) * (1 + 0.25 * tower)
    src = np.clip(src * (1 - raw) + tint * raw, 0.03, 1).astype(np.float32)
    if key == 'far':                                     # broad strokes on the hills
        src = V3.kuwahara(W.fill_atlas(np.where(cover[..., None], src, 0), cover), HILL_STROKE, 'web-col')
        src = blur(src, 1.0)
    D = density(src)

    # sun
    facing = np.clip((ps['normal'] * 2 - 1) @ V4.sun_vector(c).astype(np.float32), 0, 1)[..., None]
    sunny = np.clip(ps['sun'].mean(2, keepdims=True), 0, 1)
    cast = np.clip(1 - sunny / np.maximum(facing, 0.05), 0, 1) * step(facing, 0.02, 0.14)
    form = np.maximum(1 - step(facing, 0.04, 0.42), cast)
    corner = np.clip((1 - ps['ao'].mean(2, keepdims=True) - 0.12) * 1.25, 0, 1)
    shades = np.concatenate([form, cast, corner], 2)
    if key == 'far':                                     # no hard shapes on the mountain
        shades = blur_filled(shades, cover, 2.7)
        form, cast, corner = np.split(shades, 3, axis=2)
    shade = np.maximum(form, cast)

    # sunlit walls closer to the paper
    wall = (1 - step(np.abs(up), 0.25, 0.5)) + step(up, 0.93, 0.98)
    roof = raw * step(up, 0.5, 0.7) * (1 - step(up, 0.95, 0.985))
    white = c['WHITE'] * wall * (1 - shade) * raw * (1 - 0.45 * church) * (1 - 0.55 * tower) * np.clip(0.86 + 0.20 * pools, 0.25, 1.08)
    D = D * np.clip(1 - white, 0.06, 1) * (1 + 0.35 * roof * np.maximum(finish, 0.4))

    # second layer: paintings and windows
    paint = np.clip(ps['paint'], 0.3, 1.7)
    grey = paint.mean(2, keepdims=True)
    paint = grey + (paint - grey) * c['PAINT_TONE'] * raw
    skip = np.clip(0.62 + 0.45 * pools, 0, 1.2)
    worked = (c['PAINT'] * raw * finish * (1 - 0.7 * np.clip(white, 0, 1)) + c['PAINT_HILLS'] * (1 - raw)) * skip
    D = np.maximum(D - np.log(np.clip(paint, 0.25, 1.6)) * worked, 0)
    present = np.clip(0.75 + 0.35 * pools + 0.4 * church, 0.1, 1) * (0.35 + 0.65 * finish)
    dab = density(ps['dab'])
    grey = dab.mean(2, keepdims=True)
    D = D + (grey + (dab - grey) * 0.7) * step(ps['opening'][..., :1], 0.22, 0.6) * present * c['DABS'] * 0.85

    # uneven water
    pool = (wide * 0.55 + pools * 0.35) * 0.34 * (1 - raw) + (pools * 0.24 + fine * 0.08) * c['POOLS'] * raw * (1 - 0.4 * church)
    D = D * np.clip(1 + pool, 0.2, 1.9)

    # two transparent glazes
    side = form * (1 - c['APART'] * cast) * (0.30 + 0.70 * raw)
    dark = cast * (0.35 + 0.65 * raw)
    vary = np.clip(1 + 0.26 * pools + 0.12 * fine, 0.35, 1.7)
    ground = step(up, 0.75, 0.95) * raw
    keep = (0.62 + 0.38 * np.maximum(f, front)) * (1 - 0.34 * ground * shade)
    D = D * (1 - 0.30 * ground * shade)
    depth = corner * (0.25 + 0.5 * np.clip(shade, 0, 1)) * raw * 0.42 * keep
    split = np.clip(0.5 + 0.28 * pools, 0, 1)
    ink = density(srgb('#8A90D2')) * (0.35 + 0.65 * split) + density(srgb('#C79AA4')) * 0.65 * (1 - split)
    ink = ink / ink.mean(2, keepdims=True)
    umber = density(srgb('#A98A86'))
    D = D + (side * c['SIDE_D'] + dark * c['CAST_D']) * vary * keep * ink + depth * umber / umber.mean()

    # contrast and chroma of the town
    out = np.exp(-D)
    t = c['PUNCH'] * raw * (0.75 + 0.25 * np.maximum(f, church))
    grey = out.mean(2, keepdims=True)
    out = np.clip(grey + (out - grey) * (1 + c['POP_SAT'] * t), 0.02, 1) ** (1 + c['POP'] * t)
    out = np.clip(np.nan_to_num(out, nan=0.8), 0, 1)
    out = W.fill_atlas(np.where(cover[..., None], out, 0).astype(np.float32), cover)
    save(f'wc-day-{key}', out)
    if key == 'near':                                    # for the small parts that share one UV point
        s = W.fill_atlas(np.where(cover[..., None], np.clip(shades, 0, 1), 0).astype(np.float32), cover)
        n = s.shape[0] // 1024
        save('wc-shade-near', s.reshape(1024, n, 1024, n, 3).mean((1, 3)))
    h, w = cover.shape
    log(key, f'{w}px, covered {cover.mean():.1%}, mean', out[cover].mean(0).round(3))


if not args.keep:
    bake_passes()
built = town_plan()
for k in ('near', 'far'):
    compose(k, built)
# the paper of the sheet, a quarter of the painted tile (the browser mirrors it)
save('wc-paper', V3.sheet(1024, 1024))
W.write_json(OUT / 'sun.json', list(C['SUN']))
log('done')
