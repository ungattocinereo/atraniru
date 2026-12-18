"""Clay checkpoint renders of blender/Atrani-gaku.blend (Workbench, sun shadows).

Run: Blender -b blender/Atrani-gaku.blend --python scripts/atrani-gaku/clay.py -- OUTDIR [tag] [views]
Never saves the .blend. Cameras K1-K3 (spec section 5), SEA (front, arch count), TOP.
"""
import math, sys
from pathlib import Path
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = Path(argv[0] if argv else 'build/atrani-gaku/clay')
TAG = argv[1] if len(argv) > 1 else 'clay'
ONLY = argv[2].split(',') if len(argv) > 2 else None
OUT.mkdir(parents=True, exist_ok=True)

# name: (azimuth of the eye seen from the target, deg, 0 = south/-Y, + = east), elevation, distance, target, fov, res
VIEWS = {
    'K1': (14.0, 19.5, 1650, (0, 30, 30), 15.0, (1600, 900)),
    'K2': (14.0, 10.0, 1650, (0, 30, 30), 14.0, (1600, 900)),
    'K3': (27.0, 16.5, 1500, (30, 25, 30), 12.5, (1600, 900)),
    'SEA': (0.0, 3.0, 1400, (5, 10, 12), 11.0, (1600, 900)),
    'SEA-W': (0.0, 3.0, 700, (-45, 10, 10), 10.0, (1600, 900)),
    'SEA-E': (0.0, 3.0, 700, (55, 10, 10), 10.0, (1600, 900)),
    'WEST': (50.0, 8.0, 600, (-65, -70, 8), 14.0, (1600, 900)),
    'LEFT': (14.0, 20.0, 1200, (-120, -90, 40), 14.0, (1600, 900)),
    'CHURCH': (20.0, 12.0, 500, (70, 15, 50), 13.0, (1600, 900)),
    'GAP': (25.0, 10.0, 260, (-68, -92, 12), 14.0, (1600, 900)),
    'GROTTO': (-10.0, 4.0, 420, (-140, -155, 4), 16.0, (1600, 900)),
    'CYP': (20.0, 8.0, 160, (15, 132, 55), 20.0, (1600, 900)),
    'CYP2': (85.0, 2.0, 120, (2, 134, 53), 20.0, (1600, 900)),
    'TOWER': (14.0, 14.0, 230, (84.65, 40.45, 58), 13.0, (1200, 1500)),
    'ANCHOR': (14.0, 16.0, 220, (52, -8, 7), 12.0, (1600, 900)),
    'PIAZZA': (14.0, 35.0, 320, (-12, 25, 10), 14.0, (1600, 900)),
    'WEST14': (14.0, 14.0, 420, (-62, -65, 7), 14.0, (1600, 900)),
    'K1W': (14.0, 19.5, 1650, (-30, 30, 22), 5.5, (1600, 900)),    # K1 eye direction, zoomed: west half of the town
    'K1E': (14.0, 19.5, 1650, (45, 35, 32), 5.5, (1600, 900)),     # same, church side
    'K3UP': (27.0, 16.5, 1500, (-95, 150, 45), 4.0, (1600, 900)),   # K3 eye direction, zoomed: upper west houses
    'TOP': (0.0, 89.9, 1000, (0, 10, 0), 22.0, (1400, 1400)),
}
SUN_AZ, SUN_EL = 240.0, 38.0   # compass azimuth (from north, clockwise), elevation

sc = bpy.context.scene
# sea plane at z 0, for the waterline
if 'gaku_sea' not in bpy.data.objects:
    bpy.ops.mesh.primitive_plane_add(size=2400, location=(0, 0, 0.0))
    sea = bpy.context.active_object; sea.name = 'gaku_sea'
    m = bpy.data.materials.new('gaku_sea'); m.diffuse_color = (0.55, 0.75, 0.88, 1); sea.data.materials.append(m)
for o in bpy.data.objects:
    if o.type == 'LIGHT' and o.data.type == 'POINT':
        o.hide_render = True
    if o.name == 'gull':
        o.hide_render = True

sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading
sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'
sh.show_shadows = True; sh.shadow_intensity = 0.55
sh.show_cavity = True; sh.cavity_type = 'WORLD'
sh.show_object_outline = False
sh.background_type = 'VIEWPORT' if hasattr(sh, 'background_type') else None
try:
    sh.background_type = 'VIEWPORT'; sh.background_color = (0.985, 0.972, 0.945)
except Exception:
    pass
# clay: every non-sea material flat light grey; sea blue
for m in bpy.data.materials:
    if m.name != 'gaku_sea' and 'dark' not in m.name:
        m.diffuse_color = (0.86, 0.85, 0.83, 1)
az = math.radians(SUN_AZ); el = math.radians(SUN_EL)
to_sun = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
sc.display.light_direction = to_sun   # world-space direction towards the light
sc.display.shadow_shift = 0.05
sc.render.film_transparent = False
sc.world.color = (0.985, 0.972, 0.945)
sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 88

cam_data = bpy.data.cameras.new('gaku_cam'); cam = bpy.data.objects.new('gaku_cam', cam_data)
sc.collection.objects.link(cam); sc.camera = cam
cam_data.clip_start = 5; cam_data.clip_end = 6000; cam_data.sensor_fit = 'HORIZONTAL'
for name, (a, e, d, tgt, fov, res) in VIEWS.items():
    if ONLY and name not in ONLY:
        continue
    a_r, e_r = math.radians(a), math.radians(e)
    t = Vector(tgt)
    eye = t + d * Vector((math.sin(a_r) * math.cos(e_r), -math.cos(a_r) * math.cos(e_r), math.sin(e_r)))
    cam.location = eye
    cam.rotation_euler = (t - eye).to_track_quat('-Z', 'Y').to_euler()
    cam_data.angle = math.radians(fov)
    sc.render.resolution_x, sc.render.resolution_y = res; sc.render.resolution_percentage = 100
    sc.render.filepath = str(OUT / f'{TAG}-{name}.jpg')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', sc.render.filepath, 'eye', tuple(round(x) for x in eye))
