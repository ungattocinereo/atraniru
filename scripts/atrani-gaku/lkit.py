"""Helpers for t_left / t_rocks (own module; does not touch gk/meshkit)."""
import math
import bmesh
import bpy
import numpy as np
from mathutils import Vector


def pip(x, y, poly):
    """Point in polygon (ray casting), poly = [(x,y)...]."""
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]; xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def seg_dist(p, a, b):
    """2D distance from p to segment ab, and param t."""
    ax, ay = a[0], a[1]; bx, by = b[0], b[1]
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy
    t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2))
    qx, qy = ax + t * dx, ay + t * dy
    return math.hypot(p[0] - qx, p[1] - qy), t, (qx, qy)


def poly_nearest(p, pts):
    """Nearest point on a 3D polyline to 2D p: (dist, (x,y,z), tangent2d unit)."""
    best = None
    for a, b in zip(pts, pts[1:]):
        d, t, q = seg_dist(p, a, b)
        if best is None or d < best[0]:
            L = math.hypot(b[0] - a[0], b[1] - a[1]) or 1.0
            z = a[2] + (b[2] - a[2]) * t
            best = (d, (q[0], q[1], z), ((b[0] - a[0]) / L, (b[1] - a[1]) / L))
    return best


def add_rock(bm, c, radii, rng, n=14, bottom=None, flat=0.55):
    """Add a faceted convex rock (jittered ellipsoid hull) to bmesh bm. c=(x,y,z centre)."""
    pts = []
    n = max(n, 20)
    ph = rng.uniform(0, 6.28)
    for i in range(n):
        zc = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(max(0.0, 1 - zc * zc))
        a = i * 2.399963 + ph
        v = Vector((r * math.cos(a), r * math.sin(a), zc))
        s = rng.uniform(0.84, 1.1)
        p = Vector((c[0] + v.x * radii[0] * s, c[1] + v.y * radii[1] * s, c[2] + v.z * radii[2] * s))
        if bottom is not None and p.z < bottom:
            p.z = bottom
        pts.append(p)
    vs = [bm.verts.new(p) for p in pts]
    res = bmesh.ops.convex_hull(bm, input=vs, use_existing_faces=False)
    bad = [v for v in set(res['geom_interior'] + res['geom_unused']) if isinstance(v, bmesh.types.BMVert)]
    if bad:
        bmesh.ops.delete(bm, geom=bad, context='VERTS')


def bm_to_obj(bm, name, coll, mats=()):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
    return ob


def tilted_slab(p, a, b, w, t, up, mat=0):
    """Box along segment a->b (3D), width w across (horizontal perp), thickness t along `up` perp of the axis."""
    a = Vector(a); b = Vector(b)
    ax = (b - a).normalized()
    side = ax.cross(Vector((0, 0, 1)))
    if side.length < 1e-6:
        side = Vector((1, 0, 0))
    side.normalize()
    nrm = side.cross(ax).normalized()
    if nrm.z < 0:
        nrm = -nrm
    pts = []
    for q in (a, b):
        for sw, st in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
            pts.append(q + side * (sw * w / 2) + nrm * (st * t))
    s = p.add(pts)
    for qd in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        p.face([s + i for i in qd], mat)
