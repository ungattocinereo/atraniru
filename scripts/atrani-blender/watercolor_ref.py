"""Reference frames and inventory for the watercolour look. Never saves the .blend.

Blender -b --factory-startup blender/Atrani-web.blend --python scripts/atrani-blender/watercolor_ref.py -- \
    [--frames lit,albedo,classes,lines] [--view site|manifest] [--size 2560x1440] [--crop x0,y0,x1,y1] [--out DIR] [--inventory]

lit      albedo x baked day light (light-day-*.exr of the last final bake), sea as a flat gradient
albedo   surface colour only
classes  one flat colour per surface class (watercolor_lib.MASK)
lines    Freestyle ink lines on white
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

ap = argparse.ArgumentParser(prog='watercolor_ref.py')
ap.add_argument('--frames', default='lit,albedo,classes,lines')
ap.add_argument('--view', choices=tuple(W.VIEWS), default='site')
ap.add_argument('--size', default='2560x1440')
ap.add_argument('--crop')
ap.add_argument('--out', type=Path, default=W.DOCS)
ap.add_argument('--samples', type=int, default=32)
ap.add_argument('--inventory', action='store_true')
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
args.out.mkdir(parents=True, exist_ok=True)

W.show_all()
W.repair_points()
meshes = W.scene_meshes()
classes = {o.name: W.classify(o) for o in meshes}

if args.inventory:
    rows = []
    for o in meshes:
        f, me = W.face_data(o), o.data
        tri = f['total'] - 2
        atlas = ('far' if o.name == 'terrain' else 'near') if 'light' in me.uv_layers else 'none'
        for mi, mat in enumerate(me.materials):
            for c in np.unique(classes[o.name][f['mat'] == mi]):
                k = (f['mat'] == mi) & (classes[o.name] == c)
                rows.append({'object': o.name, 'material': mat.name, 'class': W.CLASSES[c], 'atlas': atlas,
                             'faces': int(k.sum()), 'triangles': int(tri[k].sum()), 'area_m2': round(float(f['area'][k].sum()), 1)})
    W.write_json(W.WC_BUILD / 'inventory.json', rows)

sea = W.add_sea()
print('device', W.set_cycles(args.samples))
size = tuple(int(v) for v in args.size.split('x'))
W.set_camera(args.view, size, [float(v) for v in args.crop.split(',')] if args.crop else None)


def lamp_alpha(n):
    """Festival pieces (_GLOW alpha > 0.05) do not exist by day."""
    return n.m('LESS_THAN', n.attr('_GLOW', 'Alpha'), 0.05)


def surface(kind):
    for o in meshes:
        n = W.Nodes(f'{kind}-{o.name}')
        col = n.vcol('albedo')
        if o.name == 'terrain':
            # relief faces carry white COLOR_0: their colour is the terrain albedo atlas
            if kind == 'albedo':
                tex = n.image(W.load(BUILD_DIR / 'terrain-albedo.png', 'sRGB'), n.uv('light'))
                white = n.m('GREATER_THAN', n.v('DOT_PRODUCT', col, (1 / 3,) * 3, out=1), 0.985)
                col = n.mix(white, col, tex)
        if kind == 'lit' and 'light' in o.data.uv_layers:
            atlas = 'far' if o.name == 'terrain' else 'near'
            col = n.v('MULTIPLY', col, n.image(W.load(BUILD_DIR / f'light-day-{atlas}.exr'), n.uv('light')))
        W.assign(o, n.emit(col, lamp_alpha(n) if o.name == 'lamps' else None))
    n = W.Nodes(f'{kind}-sea')
    near, far = W.hexrgb('#58C4C4'), W.hexrgb('#2E86A6')
    W.assign(sea, n.emit(n.mix(n.smooth(W.shore_lookup(n, shore), 0.0, 110.0), near, far)))


shore = W.image_from('shore', W.shore_distance())
for frame in args.frames.split(','):
    t = time.time()
    if frame in ('lit', 'albedo'):
        surface(frame)
    elif frame == 'classes':
        for o in meshes + [sea]:
            o.data.materials.clear()
            for name in W.CLASSES:
                n = W.Nodes(f'mask-{name}')
                c = W.hexrgb(W.MASK[name])
                o.data.materials.append(n.emit((*c, 1), lamp_alpha(n) if o.name == 'lamps' else None))
            ids = np.full(1, W.CLS['sea']) if o is sea else classes[o.name]
            o.data.polygons.foreach_set('material_index', ids.astype(np.int32))
        bpy.context.scene.cycles.samples = 1                # flat ids, no mixed edge pixels
    elif frame == 'lines':
        white = W.Nodes('white').emit((1, 1, 1, 1))
        for o in meshes + [sea]:
            W.assign(o, white)
        bpy.data.objects['lamps'].hide_render = True
        W.write_face_attr(bpy.data.objects['shore'], 'wc_class', classes['shore'])
        W.split_ground()
        W.freestyle()
        bpy.context.scene.cycles.samples = 64
    W.render(args.out / f'ref-{frame}.png')
    print(f'[ref] {frame}: {time.time() - t:.1f} s')
    bpy.context.scene.cycles.samples = args.samples
