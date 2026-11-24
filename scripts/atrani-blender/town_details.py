"""Small coastal and street details, in realised Blender coordinates (metres).

The source layout, water front and furniture anchors stay fixed. References:
user-2/user-3, 123.jpg, IMG_2097/IMG_2098, IMG_3422, IMG_7428/IMG_7429.
The precise locations of the individual pots, beach facilities and chairs are
model choices based on the types and groupings seen in the photographs.
"""
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import style
from piazza import CALCE, IRON, LAMP, SHUTTER, SQ_Z, STAIR_LANDING, STAIR_MID_Z, TILE, Part

WOOD = style.lin('#A6734E')
SEA_GREEN = style.lin('#576D60')
CANVAS = style.lin('#EBE2CF')
LEAF = style.lin('#536747')
DARK = style.lin('#3D4342')
SAGE = style.lin('#8EAB99')
CLOTH = style.lin('#8CAFBE')
TERRA = style.lin('#C5735F')
SKIN = style.lin('#D6AA87')


def place(p, start, xyz, n):
    """Move the just-built local geometry to an outward XY normal."""
    nx, ny = n
    x, y, z = xyz
    for i in range(start, len(p.v)):
        a, b, c = p.v[i]
        p.v[i] = (x + ny * a + nx * b, y - nx * a + ny * b, z + c)


def box(p, x, y, z, w, d, h, col):
    p.box(x - w / 2, y - d / 2, z, x + w / 2, y + d / 2, z + h, col)


def surface(name):
    me = bpy.data.objects[name].data
    bvh = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(f.vertices) for f in me.polygons])

    def z(x, y):
        hit = bvh.ray_cast(Vector((x, y, 100)), Vector((0, 0, -1)))[0]
        if hit is None:
            raise ValueError(f'{name}: no supporting surface at {(x, y)}')
        return hit.z
    return z


def planter(p, x, y, z, size=1.0, flower=False):
    p.ngon(x, y, 0.24 * size, 6, z, z + 0.36 * size, TILE, r1=0.31 * size)
    p.ngon(x, y, 0.32 * size, 7, z + 0.32 * size, z + 0.67 * size, LEAF, r1=0.21 * size)
    if flower:
        for dx, dy in ((-0.14, 0.10), (0.15, 0.03), (0.02, -0.14)):
            p.sphere((x + dx * size, y + dy * size, z + 0.63 * size), 0.10 * size, 5, 2, TERRA)


def awning(p, w, d, col):
    for i in range(5):
        x0 = w * (i / 5 - 0.5)
        x1 = x0 + w / 5
        p.prism([(x0, 0), (x1, 0), (x1, d), (x0, d)], [-0.10, -0.10, -0.56, -0.56],
                [0.02, 0.02, -0.43, -0.43], col if i % 2 == 0 else CANVAS,
                skip=(2, 0) + ((1,) if i < 4 else ()) + ((3,) if i else ()))
    box(p, 0, d, -0.66, w, 0.1, 0.13, col)


def facade_details():
    # Anchored at existing window panes, with the outward normal of each original facade.
    p = Part('Borgo | balconi, tende e insegne', 'Case', [CALCE, LAMP])
    windows = (
        ((-62.78, -32.64, 20.44), (0.956, -0.293)),
        ((-61.70, -29.13, 20.44), (0.956, -0.293)),
        ((-60.63, -25.63, 20.44), (0.956, -0.293)),
        ((-53.32, -9.51, 20.44), (0.670, -0.742)),
        ((-31.16, 0.85, 10.96), (-0.087, -0.996)),
        ((35.46, 26.32, 10.03), (-0.774, -0.633)),
        ((37.91, 23.33, 10.4), (-0.774, -0.633)),
        ((38.02, 44.84, 23.48), (0.213, -0.977)),
        ((64.37, 60.04, 28.54), (0.141, -0.990)),
        ((70.18, 66.97, 28.54), (0.699, -0.715)),
    )
    for i, (pos, n) in enumerate(windows):
        k = len(p.v)
        z = -1.24
        box(p, 0, 0.43, z, 2.46, 1.03, 0.23, CANVAS)
        box(p, 0, 0.92, z + 0.97, 2.47, 0.15, 0.16, IRON)
        for x in (-1.16, -0.76, -0.38, 0, 0.38, 0.76, 1.16):
            lean = 0.11 if x > 0 else -0.11
            p.beam((x, 0.92, z + 0.22), (x + lean, 0.92, z + 0.68), 0.15, IRON, caps=False)
            p.beam((x + lean, 0.92, z + 0.68), (x, 0.92, z + 1.04), 0.15, IRON, caps=False)
        for x in (-1.16, 1.16):
            box(p, x, 0.49, z + 0.97, 0.15, 0.9, 0.16, IRON)
        planter(p, (-0.68 if i % 2 else 0.68), 0.55, z + 0.23, flower=i % 3 == 0)
        if i in (0, 5, 8):
            # A half-closed leaf swung out beyond the original in-plane shutter.
            a = p.verts([(0.66, 0.07, -0.8), (0.98, 0.48, -0.8), (0.98, 0.48, 1.0), (0.66, 0.07, 1.0)])
            p.face(a, SHUTTER)
            p.face(a[::-1], SHUTTER)
        place(p, k, pos, n)
    for i, (pos, n) in enumerate((
        ((-41.39, -0.99, 6.20), (0.84, -0.54)),
        ((-31.16, 0.85, 6.20), (-0.087, -0.996)),
        ((35.46, 26.32, 8.72), (-0.774, -0.633)),
        ((40.36, 20.33, 8.72), (-0.774, -0.633)),
    )):
        k = len(p.v)
        awning(p, 2.45, 1.05, TERRA if i == 0 else SEA_GREEN)
        box(p, 0, 0.07, 0.2, 1.7, 0.21, 0.37, SEA_GREEN)
        box(p, 0, 0.20, 0.26, 1.45, 0.09, 0.22, CANVAS)
        p.beam((1.49, 0.04, 0.1), (1.49, 0.47, 0.16), 0.14, IRON)
        p.ngon(1.49, 0.51, 0.16, 4, -0.29, 0.1, (1, 1, 1), 1, r1=0.20)
        p.ngon(1.49, 0.51, 0.25, 4, 0.10, 0.27, IRON, r1=0.09)
        place(p, k, pos, n)
    return p


def umbrella(p, x, y, z, colour):
    p.ngon(x, y, 0.095, 6, z, z + 2.25, WOOD)
    rim = p.verts((x + 1.34 * math.cos(a), y + 1.34 * math.sin(a), z + 2.17)
                  for a in np.arange(8) * math.pi / 4)
    apex = p.verts([(x, y, z + 2.63)])[0]
    for i in range(8):
        p.face((rim[i], rim[(i + 1) % 8], apex), colour if i % 2 == 0 else CANVAS)
    p.face(rim[::-1], CANVAS)


def person(p, x, y, z, color, turn, skirt=False):
    start = len(p.v)
    for dx in (-0.13, 0.13):
        p.beam((dx, 0.03 * math.copysign(1, dx), 0.11), (dx * 0.8, 0, 0.87), 0.16, DARK)
    p.ngon(0, 0, 0.25 if skirt else 0.20, 6, 0.70, 1.42, color, r1=0.22)
    for dx in (-0.26, 0.26):
        p.beam((dx * 0.74, 0.0, 1.33), (dx, 0.06, 0.91), 0.15, color)
        p.sphere((dx, 0.06, 0.9), 0.08, 5, 2, SKIN)
    p.sphere((0, 0.01, 1.60), 0.15, 7, 4, SKIN)
    p.ngon(0, 0.01, 0.139, 7, 1.64, 1.77, WOOD if skirt else DARK, r1=0.085)
    place(p, start, (x, y, z), (math.sin(turn), math.cos(turn)))


def cafe_and_people():
    p = Part('Borgo | vita della piazza e belvedere', 'Vita sul lungomare', [CALCE])
    terrace = surface('Terrazza e parapetto')
    plaza = surface('Pavimento, fontana e caffe')
    for i, (x, y) in enumerate(((6.5, 12.7), (10.0, 14.0), (13.5, 15.1))):
        z = terrace(x, y)
        umbrella(p, x, y, z, SAGE)
        p.ngon(x, y, 0.46, 8, z + 0.70, z + 0.82, CANVAS)
        for dx in (-0.82, 0.82):
            box(p, x + dx, y, z + 0.33, 0.45, 0.44, 0.17, WOOD)
            box(p, x + dx * 1.19, y, z + 0.04, 0.16, 0.44, 0.92, WOOD)
            box(p, x + dx * 0.89, y, z + 0.04, 0.14, 0.41, 0.35, WOOD)
        if i < 2:
            planter(p, x - 0.23, y + 0.13, z + 0.82, 0.37)
    for x, y in ((-24, 27), (-19, 15), (1, 25)):
        z = plaza(x, y)
        planter(p, x, y, z, 1.45, True)
    for x, y, z in ((-23, 24.9, plaza(-23, 24.9)), (-13, 5.5, terrace(-13, 5.5)), (87, 55.8, SQ_Z)):
        p.ngon(x, y, 0.25, 7, z, z + 0.82, DARK)
        p.ngon(x, y, 0.29, 7, z + 0.73, z + 0.89, SEA_GREEN)
    person(p, -22.9, 16.9, plaza(-22.9, 16.9), SAGE, 0.45)
    person(p, -9.1, 29, plaza(-9.1, 29), TERRA, 0.6, True)
    person(p, 11.5, 13.4, terrace(11.5, 13.4), CLOTH, 1.2)
    person(p, 83.4, 54.5, SQ_Z, SAGE, 2.0)
    person(p, sum(STAIR_LANDING) / 2, 52.4, STAIR_MID_Z, CLOTH, 1.1)
    return p


def beach_details():
    p = Part('Spiaggia | cabine, torretta e attrezzi', 'Vita sul lungomare', [CALCE])
    beach = surface('Arenile e bagnasciuga')
    # Facilities are a plausible lido grouping, leaving the two existing lounger zones and stream clear.
    for i, (x, y) in enumerate(((24.0, -12.2), (25.7, -11.8), (27.4, -11.4))):
        z = beach(x, y)
        box(p, x, y, z - 0.12, 1.48, 1.37, 2.27, CANVAS)
        box(p, x, y - 0.7, z, 0.90, 0.11, 1.9, CLOTH if i % 2 else SEA_GREEN)
        p.ngon(x, y, 1.08, 4, z + 2.12, z + 2.58, SEA_GREEN, r1=0.08, rot=math.pi / 4)
    x, y = 36.6, -22.2
    z = beach(x, y)
    box(p, x, y, z + 2.02, 2.1, 1.8, 0.25, WOOD)
    for dx in (-0.73, 0.73):
        for dy in (-0.64, 0.64):
            p.beam((x + dx * 1.45, y + dy * 1.45, z - 0.04), (x + dx, y + dy, z + 2.15), 0.22, WOOD)
        p.beam((x + dx, y - 1.9, z), (x + dx, y - 0.68, z + 2.5), 0.15, WOOD)
    for i in range(5):
        t = i / 5
        box(p, x, y - 1.8 + 1.2 * t, z + 0.25 + 2 * t, 1.46, 0.18, 0.16, WOOD)
    box(p, x, y + 0.68, z + 2.25, 2.0, 0.21, 0.91, CANVAS)
    box(p, x, y, z + 3.30, 2.28, 2.06, 0.20, TERRA)
    for dx in (-0.85, 0.85):
        box(p, x + dx, y - 0.74, z + 2.25, 0.16, 0.16, 1.06, CANVAS)
    x, y = 29.3, -11.1
    z = beach(x, y)
    box(p, x, y, z + 0.03, 1.25, 1.15, 0.14, WOOD)
    p.beam((x, y + 0.43, z), (x, y + 0.43, z + 2.24), 0.16, SEA_GREEN)
    p.beam((x, y + 0.43, z + 2.24), (x, y - 0.05, z + 2.24), 0.14, SEA_GREEN)
    p.ngon(x, y - 0.06, 0.17, 6, z + 2.1, z + 2.24, CANVAS)
    x, y = 20.9, -12.6
    z = beach(x, y)
    box(p, x, y, z - 0.06, 1.6, 0.88, 1.07, SEA_GREEN)
    box(p, x, y, z + 1, 1.85, 1.08, 0.18, WOOD)
    umbrella(p, x, y, z, CANVAS)
    person(p, 27, -29.4, beach(27, -29.4), SAGE, 0.9)
    person(p, 19.6, -38.3, beach(19.6, -38.3), TERRA, 1.8, True)
    for name in ('Barca in secca | riva ovest.003', 'Barca in secca | riva ovest.005', 'Barca in secca | riva ovest.009'):
        o = bpy.data.objects[name]
        a = np.array([v.co[:] for v in o.data.vertices])
        (x, y, z) = (a.max(0) + a.min(0)) / 2
        n = (1, 0) if np.ptp(a[:, 0]) > np.ptp(a[:, 1]) else (0, 1)
        for offset in (-0.24, 0.21):
            tip = (x + 0.91 * n[0] + offset, y + 0.91 * n[1], z + 0.34)
            p.beam((x - 0.88 * n[0] + offset, y - 0.88 * n[1], z + 0.22), tip, 0.12, WOOD)
            box(p, *tip, 0.24, 0.25, 0.10, WOOD)
        for dx, dy, r in ((0, 0, 0.38), (0.28, -0.15, 0.28), (0.28, 0.22, 0.27)):
            p.ngon(x + dx - 0.38, y + dy, r, 6, z + 0.10, z + 0.44, SEA_GREEN, r1=r * 0.48)
    return p


def gardens():
    p = Part('Borgo | pergola e agrumi presso il sagrato', 'Vita sul lungomare', [CALCE])
    # One urban terrace grouping. The slope orchards remain in hills.py.
    ground = surface('Terreno e giardini')
    x, y = 53.3, 62.1
    z = ground(x, y)
    for dx in (-1.67, 1.67):
        for dy in (-1.07, 1.07):
            p.beam((x + dx, y + dy, ground(x + dx, y + dy)),
                   (x + dx, y + dy, z + 2.63), 0.19, WOOD)
        box(p, x + dx, y, z + 2.58, 0.23, 2.65, 0.24, WOOD)
    for dy in (-0.96, -0.31, 0.34, 0.99):
        box(p, x, y + dy, z + 2.73, 3.61, 0.20, 0.17, WOOD)
    for dx, dy in ((-0.92, 0.32), (-0.47, 0.59), (0.12, 0.24), (0.73, 0.43)):
        p.sphere((x + dx, y + dy, z + 2.84), 0.63, 7, 3, LEAF)
    for x, y in ((49.3, 62.6), (48.6, 65.8)):
        z = ground(x, y)
        p.ngon(x, y, 0.19, 6, z, z + 1.61, WOOD, r1=0.11)
        for dx, dy, dz, r in ((-0.43, 0.12, 2.12, 0.83), (0.36, -0.19, 2.04, 0.89), (0, 0.11, 2.58, 0.73)):
            p.sphere((x + dx, y + dy, z + dz), r, 7, 4, LEAF)
        for dx, dy, dz in ((-0.6, -0.42, 2.6), (0.49, -0.88, 2.22), (0.91, -0.23, 2.6), (0.04, -0.72, 1.77)):
            p.sphere((x + dx, y + dy, z + dz), 0.123, 5, 3, style.lin('#D0A94F'))
    for x, y in ((56.7, 54.7), (49.5, 67.5)):
        z = ground(x, y)
        p.ngon(x, y, 0.17, 5, z, z + 0.74, WOOD)
        p.ngon(x, y, 0.50, 7, z + 0.56, z + 1.47, LEAF, r1=0.68)
        p.ngon(x, y, 0.68, 7, z + 1.47, z + 4.10, LEAF, r1=0.08, skip=('bottom',))
    return p


def road_and_parking():
    p = Part('SS163 | fermata e segnaletica', 'Vita sul lungomare', [CALCE])
    terrace = surface('Terrazza e parapetto')
    # Original shelter and stop sign sit on adjacent corners of the bus platform.
    original = bpy.data.objects['Fermata autobus']
    bpy.data.objects.remove(original, do_unlink=True)
    x, y = -16.48, 4.08
    z = terrace(x, y)
    start = len(p.v)
    for u in (-1.58, 1.58):
        box(p, u, -0.83, 0, 0.2, 0.20, 2.56, SEA_GREEN)
        box(p, u, 0.66, 0, 0.2, 0.20, 2.56, SEA_GREEN)
    box(p, 0, -0.83, 0.60, 3.25, 0.18, 0.63, SAGE)
    box(p, 0, -0.64, 0.54, 2.68, 0.63, 0.16, WOOD)
    for u in (-1.06, 1.06):
        box(p, u, -0.64, 0, 0.22, 0.53, 0.54, SEA_GREEN)
    p.prism([(-1.92, -1.03), (1.92, -1.03), (1.92, 1.11), (-1.92, 1.11)],
            [2.68, 2.68, 2.48, 2.48], [2.91, 2.91, 2.66, 2.66], SEA_GREEN)
    box(p, 0, 1.06, 2.42, 3.84, 0.15, 0.28, SEA_GREEN)
    place(p, start, (x, y, z), (0.238, -0.971))
    for x, y, z in ((-2.1, 8.95, terrace(-2.1, 8.95)), (93.45, 57.0, 22.2)):
        p.ngon(x, y, 0.11, 5, z, z + 2.8, DARK)
        box(p, x, y, z + 2.17, 0.58, 0.13, 0.63, CLOTH)
        box(p, x, y - 0.09, z + 2.28, 0.34, 0.09, 0.26, CANVAS)
    return p


def add_bells_and_clock(scene):
    """Bell silhouettes in the existing blind arch recesses, plus the original clock face."""
    tower = bpy.data.objects['Campanile']
    bells = Part('Campanile | campane', 'Santa Maria Maddalena', [CALCE])
    bronze = style.lin('#8B694A')
    for x, y, nx, ny in ((84.625, 36.55, 0, -1), (88.50, 40.425, 1, 0), (84.625, 44.30, 0, 1)):
        start = len(bells.v)
        # Near-vertical low relief, so the painted arch surround reads as a deep shadow.
        rim = []
        for z, r in ((44.02, 0.72), (44.23, 0.70), (44.79, 0.44), (45.34, 0.43), (45.53, 0.22)):
            rim.append(bells.verts((r * math.cos(a), 0.11 + 0.11 * math.sin(a), z)
                                   for a in np.arange(8) * math.pi / 4))
        for a, b in zip(rim, rim[1:]):
            for i in range(8):
                j = (i + 1) % 8
                bells.face((a[i], a[j], b[j], b[i]), bronze)
        box(bells, 0, 0.17, 43.83, 0.20, 0.10, 0.24, WOOD)
        box(bells, 0, 0.16, 45.51, 0.24, 0.14, 0.54, IRON)
        place(bells, start, (x, y, 0), (nx, ny))
    new = bells.build(scene)
    with bpy.context.temp_override(active_object=tower, object=tower,
                                   selected_objects=[tower, new], selected_editable_objects=[tower, new]):
        bpy.ops.object.join()
    # The clock is modeled on San Salvatore. Strengthen the existing marks and their
    # hands in the hand-painted palette at their original position and time.
    me = bpy.data.objects['San Salvatore de Birecto'].data
    a = np.array([v.co[:] for v in me.vertices])
    markers = 0
    pigment = me.color_attributes['Pigmento']
    for faces in style.loose_part_faces(me):
        vertices = sorted({v for f in faces for v in me.polygons[f].vertices})
        if len(vertices) != 4:
            continue
        xyz = a[vertices]
        x, y, z = xyz.mean(0)
        if not (-26.9 < x < -24.0 and 39.1 < y < 39.8 and 18.9 < z < 21.85):
            continue
        centre = xyz.mean(0)
        for i in vertices:
            me.vertices[i].co = centre + (a[i] - centre) * 1.28 + (0.0, -0.028, 0.0)
        for f in faces:
            for li in me.polygons[f].loop_indices:
                pigment.data[li].color = (*DARK, 1.0)
        markers += 1
    me.update()
    return {'bell_triangles': bells.tris(), 'clock_marks': markers}


def soften_rails():
    """Reduce aliasing while retaining rail tops, plinths and historic stone balusters."""
    report = {}
    for name, width, spacing in (('SS163 - carreggiata e parapetti', 0.24, 1.6),
                                 ('Terrazza e parapetto', 0.23, 1.20),
                                 ('Viadotto - arcate', 0.23, 0.90)):
        obj = bpy.data.objects[name]
        me = obj.data
        a = np.array([v.co[:] for v in me.vertices])
        posts = []
        for faces in style.loose_part_faces(me):
            vi = sorted({v for f in faces for v in me.polygons[f].vertices})
            if len(vi) != 8:
                continue
            xyz = a[vi]
            dx, dy, h = np.ptp(xyz, axis=0)
            if max(dx, dy) < 0.14 and 0.83 < h < 1.24:
                posts.append((vi, faces, (xyz.min(0) + xyz.max(0)) / 2, dx, dy))
        previous = None
        remove = []
        for i, (vi, faces, c, dx, dy) in enumerate(posts):
            next_gap = (i == len(posts) - 1 or np.linalg.norm(posts[i + 1][2] - c) > 2.5)
            if next_gap or previous is None or np.linalg.norm(c - previous) >= spacing:
                previous = None if next_gap else c
                for j in vi:
                    me.vertices[j].co = c + (a[j] - c) * (width / dx, width / dy, 1.0)
            else:
                remove += faces
        removed = sum(len(me.polygons[f].vertices) - 2 for f in remove)
        style.delete_faces(obj, remove)
        report[name] = {'source_posts': len(posts), 'removed_triangles': removed, 'width': width}
    return report


def build_town_details(scene, src_coll):
    parts = (facade_details(), cafe_and_people(), beach_details(), gardens(), road_and_parking())
    triangles = {}
    for part in parts:
        obj = part.build(scene)
        obj['style_final'] = True
        src_coll[obj.name] = part.coll
        triangles[obj.name] = part.tris()
    return {'triangles': triangles, **add_bells_and_clock(scene), 'railings': soften_rails()}
