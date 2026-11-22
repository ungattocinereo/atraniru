"""Check render of the baked light (task 2, step 4). Never saves the .blend.

Blender -b --factory-startup blender/Atrani-web.blend --python scripts/atrani-blender/bake_check.py -- <day|night> <out.png> [exposure [x0 y0 x1 y1]]

Shows the hero camera exactly as the browser will: every surface is an
emission of `albedo` x light, where light is the baked atlas (UV `light`)
round-tripped through 8-bit storage with the scale from bake.json
(lightScale for day, nightScale for night). glass and lamps have no light map:
by day they show albedo x 1; by night they glow as in the bake (lamps albedo x 8,
glass warm x 3 where _PHASE < 0.45). A flat sea plane at z = 0 is added for
reading the waterline only.
"""
import json
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import BUILD_DIR, FRAME, HERO_CAMERA  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
when, out = args[0], args[1]
exposure = float(args[2]) if len(args) > 2 else 0.0
crop = [float(v) for v in args[3:7]] if len(args) > 6 else None  # x0 y0 x1 y1 (0..1), rendered at 3x
info = json.loads((BUILD_DIR / 'bake.json').read_text())
scale = info['lightScale'] if when == 'day' else info['nightScale']

sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 16
sc.cycles.max_bounces = 0
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1200, 667, 100
sc.camera = bpy.data.objects[HERO_CAMERA]
sc.render.filepath = out
sc.render.image_settings.file_format = 'PNG'
sc.view_settings.view_transform = 'AgX'
sc.view_settings.exposure = exposure
w = bpy.data.worlds.new('check')
w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.57, 0.74, 0.92, 1) if when == 'day' else (0.012, 0.02, 0.05, 1)
bg.inputs['Strength'].default_value = 1.0
sc.world = w


def mat(name, atlas=None, colour=None, strength=1.0, phase=None, phase_colour=None, phase_strength=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    e = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(e.outputs[0], o.inputs['Surface'])
    if colour is not None:
        base = nt.nodes.new('ShaderNodeRGB')
        base.outputs[0].default_value = (*colour, 1)
    else:
        base = nt.nodes.new('ShaderNodeVertexColor')
        base.layer_name = 'albedo'
    col = base.outputs[0]
    mul = nt.nodes.new('ShaderNodeVectorMath')
    mul.operation = 'MULTIPLY'
    nt.links.new(col, mul.inputs[0])
    if atlas:
        uv = nt.nodes.new('ShaderNodeUVMap')
        uv.uv_map = 'light'
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = bpy.data.images.load(str(atlas), check_existing=True)
        tex.image.colorspace_settings.name = 'Non-Color'
        tex.interpolation = 'Linear'
        nt.links.new(uv.outputs[0], tex.inputs[0])
        # 8-bit round trip: round(clamp(v / scale) * 255) / 255 * scale
        v = tex.outputs['Color']
        for op, val in (('DIVIDE', scale), ('MINIMUM', 1.0), ('MULTIPLY', 255.0),
                        ('ADD', 0.5), ('ROUND', None), ('DIVIDE', 255.0 / scale)):
            n = nt.nodes.new('ShaderNodeVectorMath')
            n.operation = 'SNAP' if op == 'ROUND' else op
            nt.links.new(v, n.inputs[0])
            if op == 'ROUND':
                n.inputs[1].default_value = (1, 1, 1)
            else:
                n.inputs[1].default_value = (val, val, val)
            v = n.outputs[0]
        nt.links.new(v, mul.inputs[1])
    else:
        mul.inputs[1].default_value = (strength, strength, strength)
    if phase is None:
        nt.links.new(mul.outputs[0], e.inputs['Color'])
        return m
    at = nt.nodes.new('ShaderNodeAttribute')
    at.attribute_name = '_PHASE'
    lt = nt.nodes.new('ShaderNodeMath')
    lt.operation = 'LESS_THAN'
    lt.inputs[1].default_value = phase
    nt.links.new(at.outputs['Fac'], lt.inputs[0])
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    nt.links.new(lt.outputs[0], mix.inputs['Factor'])
    nt.links.new(mul.outputs[0], mix.inputs['A'])
    mix.inputs['B'].default_value = tuple(c * phase_strength for c in phase_colour) + (1,)
    nt.links.new(mix.outputs['Result'], e.inputs['Color'])
    return m


def assign(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)


near = mat('near', BUILD_DIR / f'light-{when}-near.exr')
far = mat('far', BUILD_DIR / f'light-{when}-far.exr')
for o in bpy.data.objects:
    if o.type != 'MESH':
        continue
    if o.name == 'terrain':
        assign(o, far)
    elif o.name in ('town', 'landmarks', 'shore', 'props') or o.name.startswith('boat.'):
        assign(o, near)
if when == 'day':
    assign(bpy.data.objects['glass'], mat('glass', strength=1.0))
    assign(bpy.data.objects['lamps'], mat('lamps', strength=1.0))
    assign(bpy.data.objects['gull'], mat('gull', strength=1.0))
    sea_k = 2.0
else:
    assign(bpy.data.objects['glass'], mat('glass', strength=0.02, phase=0.45,
                                          phase_colour=(1.0, 0.72, 0.38), phase_strength=3.0))
    assign(bpy.data.objects['lamps'], mat('lamps', strength=8.0))
    assign(bpy.data.objects['gull'], mat('gull', strength=0.02))
    sea_k = 0.05
me = bpy.data.meshes.new('check-sea')
x0, y0, x1, y1 = FRAME
me.from_pydata([(x0 - 900, y0 - 900, 0), (x1 + 900, y0 - 900, 0),
                (x1 + 900, y1 + 900, 0), (x0 - 900, y1 + 900, 0)], [], [(0, 1, 2, 3)])
sea = bpy.data.objects.new('check-sea', me)
sc.collection.objects.link(sea)
assign(sea, mat('sea', colour=(0.05, 0.25, 0.3), strength=sea_k))
for o in bpy.data.objects:
    if o.type == 'LIGHT':
        o.hide_render = True
if crop:
    sc.render.resolution_percentage = 300
    sc.render.use_border = True
    sc.render.use_crop_to_border = True
    sc.render.border_min_x, sc.render.border_min_y, sc.render.border_max_x, sc.render.border_max_y = crop
bpy.ops.render.render(write_still=True)
