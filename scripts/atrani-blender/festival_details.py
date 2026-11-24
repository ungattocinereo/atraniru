"""Wire sculptures and hand-drawn projections for Atrani's Christmas night."""

import math

import bpy
from mathutils import Vector
from mathutils.geometry import tessellate_polygon


def tube(points, radii, sides, scale=1):
    """A low-sided closed tube with consistent phase around each cross section."""
    points = [Vector(p) for p in points]
    axis = (points[-1] - points[0]).normalized()
    reference = Vector((0, 1, 0)) if abs(axis.y) < 0.85 else Vector((1, 0, 0))
    verts, faces, phase = [], [], []
    distance = 0
    for i, (p, radius) in enumerate(zip(points, radii)):
        if i:
            distance += (p - points[i - 1]).length
        tangent = (points[min(i + 1, len(points) - 1)] - points[max(0, i - 1)]).normalized()
        normal = tangent.cross(reference).normalized()
        if normal.length < 0.1:
            normal = tangent.cross(Vector((0, 0, 1))).normalized()
        binormal = tangent.cross(normal)
        ry, rz = (radius, radius) if isinstance(radius, (int, float)) else radius
        for j in range(sides):
            a = 2 * math.pi * j / sides
            verts.append(p + scale * (ry * math.cos(a) * normal + rz * math.sin(a) * binormal))
            phase.append(distance / 100)
        if i:
            for j in range(sides):
                k, nxt = (i - 1) * sides + j, (i - 1) * sides + (j + 1) % sides
                faces.append((k, nxt, nxt + sides, k + sides))
    faces += [tuple(range(sides - 1, -1, -1)), tuple(range(len(verts) - sides, len(verts)))]
    return verts, faces, phase


def deer(alternate):
    yield [(-0.83, 0, 1.23), (-0.54, 0, 1.29), (0, 0, 1.31),
           (0.48, 0, 1.38), (0.68, 0, 1.40)], [0.08, 0.29, 0.31, 0.29, 0.13], 'gold', 8
    yield [(0.44, 0, 1.34), (0.56, 0, 1.65), (0.72, 0, 1.89), (0.79, 0, 2.05)], [0.26, 0.21, 0.13, 0.10], 'gold', 7
    yield [(0.59, 0, 2.01), (0.79, 0, 2.05), (0.97, 0, 2.00),
           (1.20, 0, 1.96)], [0.09, 0.16, 0.12, 0.055], 'gold', 7
    yield [(-0.67, 0, 1.42), (-0.96, 0, 1.62), (-1.02, 0, 1.57)], [0.08, 0.065, 0.025], 'gold', 5
    for side in (-1, 1):
        swing = 0.17 if (side == 1) == bool(alternate) else -0.17
        yield [(-0.48, 0.18 * side, 1.24), (-0.62, 0.21 * side, 0.78),
               (-0.44 + swing, 0.21 * side, 0.42), (-0.60 + swing, 0.22 * side, 0.09),
               (-0.52 + swing, 0.22 * side, 0.04)], [0.135, 0.095, 0.063, 0.06, 0.07], 'gold', 5
        yield ([(0.43, 0.18 * side, 1.34), (0.39, 0.22 * side, 0.92), (0.52 + swing, 0.22 * side, 0.52),
               (0.38 + swing, 0.23 * side, 0.10), (0.49 + swing, 0.23 * side, 0.045)],
              [0.125, 0.090, 0.069, 0.058, 0.073], 'gold', 5)
        yield ([(0.72, 0.11 * side, 2.04), (0.60, 0.33 * side, 2.21), (0.48, 0.37 * side, 2.30)],
              [0.075, 0.052, 0.014], 'gold', 5)
        yield [(0.77, 0.11 * side, 2.13), (0.63, 0.27 * side, 2.30), (0.43, 0.38 * side, 2.59),
               (0.40, 0.41 * side, 2.80)], [0.061, 0.054, 0.041, 0.018], 'antler', 5
        yield ([(0.55, 0.33 * side, 2.42), (0.78, 0.43 * side, 2.55), (0.85, 0.46 * side, 2.70)],
              [0.042, 0.032, 0.014], 'antler', 5)
        yield ([(0.45, 0.37 * side, 2.57), (0.18, 0.45 * side, 2.67), (0.14, 0.47 * side, 2.85)],
              [0.038, 0.028, 0.012], 'antler', 5)


def sleigh():
    yield [(-1.35, 0, 0.64), (-1.04, 0, 0.62), (-0.58, 0, 0.56), (0.45, 0, 0.54),
           (1.07, 0, 0.69), (1.19, 0, 0.76)], [(0.36, 0.20), (0.40, 0.61), (0.33, 0.65),
           (0.26, 0.58), (0.23, 0.46), (0.12, 0.27)], 'red', 10
    yield [(-1.1, -0.45, 0.83), (-1.16, 0, 0.93), (-1.1, 0.45, 0.83)], [0.22, 0.37, 0.22], 'leather', 8
    for side in (-1, 1):
        y = 0.58 * side
        yield [(-1.49, y, 0.25), (-1.20, y, 0.11), (-0.79, y, 0.08), (0.76, y, 0.08),
               (1.24, y, 0.17), (1.52, y, 0.36), (1.58, y, 0.55), (1.52, y, 0.66),
               (1.39, y, 0.68), (1.31, y, 0.60)], [0.063] * 10, 'gold', 6
        yield [(-1.39, y * 0.70, 1.26), (-1.21, y, 1.13), (-0.75, y * 1.13, 0.85),
               (0.21, y, 0.73), (0.83, y * 0.88, 0.92), (1.13, y * 0.65, 1.08)], [0.067] * 6, 'gold', 6


def star_outline(center, normal, radius, width):
    c, n = Vector(center), Vector(normal).normalized()
    up = Vector((0, 0, 1))
    up = (up - n * up.dot(n)).normalized()
    right = n.cross(up)
    verts, faces = [], []
    for i in range(10):
        a = i * math.pi / 5
        r = radius if i % 2 == 0 else radius * 0.44
        direction = math.cos(a) * up + math.sin(a) * right
        verts.extend((c + r * direction, c + (r - width) * direction))
        j = (2 * i + 2) % 20
        faces.append((2 * i, j, j + 1, 2 * i + 1))
    return verts, faces


def subdivided(tri, max_edge):
    """Subdivide projector art before ray casting onto the model."""
    a, b, c = tri
    edges = ((a, b, c), (b, c, a), (c, a, b))
    a, b, c = max(edges, key=lambda edge: (edge[1] - edge[0]).length_squared)
    if (b - a).length <= max_edge:
        yield tri
        return
    m = (a + b) * 0.5
    yield from subdivided((a, m, c), max_edge)
    yield from subdivided((m, b, c), max_edge)


def plane_art(kit, xy, colour, kind, projector, max_edge=1.6, phase=0):
    poly = [Vector((x, 0, z)) for x, z in xy]
    for tri in tessellate_polygon([poly]):
        for sample in subdivided(tuple(poly[i] for i in tri), max_edge):
            projected = [projector(p) for p in sample]
            if any(p is None for p in projected):
                continue
            if max(p.y for p in projected) - min(p.y for p in projected) > max_edge * 2.3:
                continue
            kit.add(projected, [(0, 1, 2)], colour, kind, phase)


def ellipse(x, z, rx, rz, steps):
    return [(x + rx * math.cos(math.tau * j / steps), z + rz * math.sin(math.tau * j / steps))
            for j in range(steps)]


def build_clock(kit, bvh, kind):
    """Toy elf, gift boxes and snowflakes around the model's existing clock face."""
    def paint(xz, c, layer=0):
        def project(p):
            hit, _, _, _ = bvh.ray_cast(Vector((p.x, 32, p.z)), Vector((0, 1, 0)), 10.0)
            return hit - Vector((0, 0.095 + layer * 0.075, 0)) if hit is not None else None

        plane_art(kit, xz, c, kind, project, max_edge=0.75, phase=0.62)

    gold, coral, navy = (0.94, 0.52, 0.14), (0.82, 0.10, 0.09), (0.07, 0.17, 0.49)
    jade, cream, ice = (0.10, 0.65, 0.37), (0.96, 0.60, 0.36), (0.63, 0.85, 1.0)
    # The real dial falls between x -26 and -24; keep the wreath and motifs outside it.
    for x in (-29.4, -22.1):
        paint([(x, 15.4), (x + .40, 15.4), (x + .40, 17.8), (x, 17.8)], gold)
    for x in (-28.2, -23.0):
        for a in (0, math.pi / 3, 2 * math.pi / 3):
            u, v = Vector((math.cos(a), math.sin(a))) * 0.36, Vector((-math.sin(a), math.cos(a))) * 0.05
            c = Vector((x, 17.07))
            paint([c - u - v, c + u - v, c + u + v, c - u + v], ice)
    paint([(-26.05, 17.8), (-24.05, 17.8), (-24.60, 17.24), (-25.50, 17.15)], coral)
    paint([(-29.0, 12.6), (-27.2, 12.6), (-27.36, 13.92), (-28.55, 14.03)], jade)
    paint(ellipse(-28.2, 14.72, .70, .64, 15), cream)
    for x in (-28.42, -27.99):
        paint(ellipse(x, 14.79, .052, .081, 6), navy, layer=1)
    paint([(-28.49, 14.52), (-28.15, 14.38), (-27.98, 14.56), (-28.19, 14.49)], coral, layer=1)
    paint([(-29.05, 14.98), (-28.87, 15.41), (-27.63, 16.01), (-27.35, 15.53), (-27.67, 14.99)], coral)
    paint([(-29.06, 14.96), (-27.55, 15.01), (-27.50, 15.22), (-28.94, 15.23)], ice, layer=1)
    for x, z, h, w, tint in ((-22.3, 12.8, 1.18, 1.25, navy), (-23.6, 12.49, .66, .92, coral),
                            (-28.9, 18.05, .64, .67, coral), (-22.9, 18.1, .58, .61, jade)):
        paint([(x, z), (x + w, z), (x + w, z + h), (x, z + h)], tint)
        paint([(x + .43 * w, z), (x + .58 * w, z), (x + .58 * w, z + h), (x + .43 * w, z + h)], gold, layer=1)
    return [-25, 40, 15.5]


def build_kiosk(kit, arches, bvh, kind):
    """The low LED rectangle in the confirmed western opening."""
    if len(arches) < 4:
        return None
    arch = arches[3]
    center = Vector((*arch['centre'], 5.05))
    inward = Vector((*arch['normal'], 0))
    right = Vector((inward.y, -inward.x, 0))
    hit, _, _, _ = bvh.ray_cast(center - inward * 2, inward, 13)
    recess = min(4.0, (hit - center).dot(inward) - .2) if hit is not None else 4
    center += inward * max(1, recess)
    up = Vector((0, 0, 1))

    def panel(x0, x1, z0, z1, tint, off=0):
        kit.add([center + right * x + up * z - inward * off
                 for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))], [(0, 1, 2, 3)], tint, kind, .49)

    panel(-2.70, 2.70, -1.25, 1.25, (.075, .14, .18))
    panel(-2.58, 2.58, -1.12, 1.12, (.07, .24, .52), .075)
    for a, b, z, tint in ((-2.57, -.95, .63, (.30, .71, .56)), (-.95, .78, .45, (.49, .18, .48)),
                          (.78, 2.57, .76, (.63, .32, .10))):
        panel(a, b, -1.10, z, tint, .15)
        for i in range(3):
            panel(a + .25 + .38 * i, a + .40 + .38 * i, -.82, z - .2 - .25 * (i % 2), (.48, .72, .62), .225)
    return list(center)


def build_terrace_cords(kit, arches, kind):
    """Low warm swags along the seaward upper terrace."""
    for a, b in zip(arches[3:11], arches[4:12]):
        x0, y0 = a['centre']
        x1, y1 = b['centre']
        row = [Vector((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 1.65,
                       15.4 - t * (1 - t) * 3)) for t in (0, .2, .4, .6, .8, 1)]
        v, f, ph = tube(row, [.088] * len(row), 4)
        kit.add(v, f, (1.0, .68, .29), kind, ph)


# An oblique projector over the open cliff above the middle arcade. XY coordinates
# are in the projected plane; attach_cliff sites them on the actual, edited rock.
def build_cliff_title(kit, kind):
    def project(p):
        return Vector((p.x, -1000, p.z))

    for label, baseline, width in (('La Magia', 43.6, 23.0), ('del Natale', 38.3, 21.5)):
        font = bpy.data.curves.new('Cliff title lettering', 'FONT')
        font.body, font.align_x, font.shear, font.resolution_u = label, 'CENTER', .18, 5
        obj = bpy.data.objects.new(font.name, font)
        bpy.context.scene.collection.objects.link(obj)
        deps = bpy.context.evaluated_depsgraph_get()
        mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
        mesh.calc_loop_triangles()
        xs = [v.co.x for v in mesh.vertices]
        scale = width / (max(xs) - min(xs))
        for tri in mesh.loop_triangles:
            pts = [(32.0 + mesh.vertices[i].co.x * scale, baseline + mesh.vertices[i].co.y * scale)
                   for i in tri.vertices]
            plane_art(kit, pts, (.30, .235, .172), kind, project, max_edge=3.0, phase=.14)
        bpy.data.meshes.remove(mesh)
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.curves.remove(font)

    x0, z0 = 39.0, 50.4
    star = []
    for i in range(10):
        a = math.pi / 2 + i * math.pi / 5
        r = 1.95 if i % 2 == 0 else .81
        star.append((x0 + r * math.cos(a), z0 + r * math.sin(a)))
    tint = (.35, .205, .072)
    plane_art(kit, star, tint, kind, project, phase=.18)
    for k in range(3):
        row = [(x0 - 1.1 - 12 * t, z0 - .12 - k * .31 - (1.3 + k * .43) * t - .75 * t * t)
               for t in (0, .15, .3, .45, .6, .75, 1)]
        for i, (a, b) in enumerate(zip(row, row[1:])):
            dx, dz = a[0] - b[0], a[1] - b[1]
            w = .34 * (1 - i * .14)
            n = Vector((-dz, dx)).normalized() * w
            plane_art(kit, [Vector(a) - n, Vector(b) - n * .75, Vector(b) + n * .75, Vector(a) + n],
                      tint, kind, project, phase=.18)

    # Discrete warm pinpoints on both ridges and farther back along the valley.
    for x, z in ((-169, 104), (-153, 108), (-137, 114), (-109, 117), (-92, 119),
                 (-81, 97), (-72, 102), (-59, 107), (48, 55), (53, 52), (59, 48), (73, 45),
                 (87, 44), (105, 49), (113, 52), (142, 64), (169, 74), (192, 80), (211, 88)):
        v = [(x - .46, -1000, z), (x, -1000, z - .46), (x + .46, -1000, z), (x, -1000, z + .46)]
        kit.add(v, [(0, 1, 2, 3)], (.72, .42, .15), kind, .5)


def attach_cliff(mesh, start, end, relief):
    """Conform lettering and pinpoints to the final scene relief."""
    failures = set()
    for i in range(start, end):
        v = mesh.vertices[i]
        x, _, z = v.co
        hit, normal, _, _ = relief.ray_cast(Vector((x, 120, z)), Vector((0, 1, 0)), 600)
        if hit is None:
            failures.add(i)
        else:
            v.co = hit + normal * .16
    if failures:
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in failures], context='VERTS')
        bm.to_mesh(mesh)
        bm.free()
    mesh.update()
