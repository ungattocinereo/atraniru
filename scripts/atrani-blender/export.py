"""Task 3 of the Atrani Blender pipeline: GLB from the working copy.

Run:  npm run atrani-blender:export
      (Blender -b blender/Atrani-web.blend --python scripts/atrani-blender/export.py)

Writes BUILD_DIR/town.raw.glb and BUILD_DIR/export.json. The working copy is
never saved: everything done here (the `boats` parent empty, dropped UV
layers, the active colour) lives in the session only.

- Y up, metres, no materials, cameras, lights or animation.
- `albedo` (active colour attribute) -> COLOR_0, `light` UV -> TEXCOORD_0,
  `_PHASE` (glass, lamps) and `_GLOW` (lamps) stay custom attributes.
- Normals go out as they are (landmarks carries custom split normals).
- Root nodes are named exactly like the nine groups; `boats` is an empty
  parent of boat.000... (created here if the file has none).
"""
import json
import math
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import BUILD_DIR, GROUPS, HERO_CAMERA, WORK  # noqa: E402

from minor_light import read_day, repair_black_points, repair_dragone_sand, repair_bathing_point_light  # noqa: E402
from detail import embed_detail  # noqa: E402

assert Path(bpy.data.filepath).resolve() == WORK.resolve(), \
    f'open {WORK} with -b, got {bpy.data.filepath!r}'
BUILD_DIR.mkdir(parents=True, exist_ok=True)
O = bpy.data.objects
vl = bpy.context.view_layer
for lc in vl.layer_collection.children:
    lc.exclude = False
    lc.hide_viewport = False

# --- the hero camera: vertical field of view as in the file ----------------
cam = O[HERO_CAMERA].data
fov_y = math.degrees(cam.angle_y)       # Blender resolves sensor_fit for us
rx, ry = bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y
fit = cam.sensor_fit
if fit == 'VERTICAL':
    fov_y_16x9 = fov_y                  # vertical fit: aspect does not change it
else:
    sensor = cam.sensor_width
    # AUTO / HORIZONTAL: the sensor is the long side of the frame
    fov_x = 2 * math.atan(sensor / 2 / cam.lens)
    fov_y_16x9 = math.degrees(2 * math.atan(math.tan(fov_x / 2) / (16 / 9)))
camera = {'lensMm': cam.lens, 'sensorFit': fit, 'sensorWidthMm': cam.sensor_width,
          'sensorHeightMm': cam.sensor_height, 'fovDeg': round(fov_y_16x9, 4),
          'fovFileFrameDeg': round(fov_y, 4), 'frame': [rx, ry]}

# --- the roots ---------------------------------------------------------------
roots = {}
boats = sorted((o for o in O if o.name.startswith('boat.')), key=lambda o: o.name)
assert boats, 'no boats'
for name in GROUPS:
    if name == 'boats':
        continue
    o = O[name]
    assert o.type == 'MESH' and o.parent is None, name
    roots[name] = o
empty = O.get('boats')
if empty is None:
    empty = bpy.data.objects.new('boats', None)
    bpy.data.collections['boats'].objects.link(empty)
assert empty.type == 'EMPTY'
roots['boats'] = empty
for b in boats:
    b.parent = empty            # empty sits at the origin: local == world

day_atlas = BUILD_DIR / 'light-day-near.exr'
if day_atlas.is_file():
    day = read_day(day_atlas)
    repair_black_points(roots['town'], day)
    repair_dragone_sand(roots['shore'], day)
    repair_bathing_point_light(roots['props'], day)

# --- mesh data for the exporter -------------------------------------------
meshes = [o for o in vl.objects if o.type == 'MESH' and (o.name in GROUPS or o in boats)]
for o in meshes:
    me = o.data
    # TEXCOORD_0 must be the light layer: drop every other UV layer
    for u in [u for u in me.uv_layers if u.name != 'light']:
        me.uv_layers.remove(u)
    if 'light' in me.uv_layers:
        me.uv_layers.active = me.uv_layers['light']
    ca = me.color_attributes
    assert 'albedo' in ca, o.name
    ca.active_color = ca['albedo']
    ca.render_color_index = list(ca.keys()).index('albedo')
    # other colour layers are not part of the contract; custom `_` attributes stay
    # (`_GLOW` on lamps: festival glow colour + kind, festival.py)
    for n in [a.name for a in ca if a.name != 'albedo' and not a.name.startswith('_')]:
        ca.remove(ca[n])
    ca.active_color = ca['albedo']
    ca.render_color_index = list(ca.keys()).index('albedo')
    embed_detail(o)
    me.materials.clear()
    if o.name in ('glass', 'lamps'):
        assert '_PHASE' in me.attributes, o.name
    if o.name == 'lamps':
        assert '_GLOW' in me.attributes, o.name

if bpy.context.object and bpy.context.object.mode != 'OBJECT':
    bpy.ops.object.mode_set(mode='OBJECT')
for o in vl.objects:
    o.select_set(False)
for o in list(roots.values()) + boats:
    o.hide_set(False)
    o.select_set(True)
vl.objects.active = roots['town']

out = BUILD_DIR / 'town.raw.glb'
bpy.ops.export_scene.gltf(
    filepath=str(out), export_format='GLB', use_selection=True,
    export_yup=True, export_apply=False, export_materials='NONE',
    export_normals=True, export_tangents=False, export_texcoords=True,
    export_vertex_color='ACTIVE', export_attributes=True,
    export_cameras=False, export_lights=False, export_animations=False,
    export_skins=False, export_morph=False, export_extras=False,
    export_draco_mesh_compression_enable=False, export_image_format='NONE')
(BUILD_DIR / 'export.json').write_text(json.dumps(
    {'camera': camera, 'size': out.stat().st_size}, indent=2) + '\n')
print('[export] wrote', out, out.stat().st_size, json.dumps(camera))
