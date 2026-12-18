"""Small mesh builder for the Gaku scene: collects verts/faces and makes one object."""
import math
import bmesh
import bpy
from mathutils import Vector


class Part:
    def __init__(self):
        self.v = []
        self.f = []
        self.fm = []      # material slot per face

    def face(self, idx, mat=0):
        self.f.append(tuple(idx)); self.fm.append(mat)

    def add(self, pts):
        s = len(self.v); self.v.extend(tuple(p) for p in pts); return s

    def box(self, x0, y0, z0, x1, y1, z1, mat=0):
        s = self.add([(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
                      (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])
        for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            self.face([s + i for i in q], mat)

    def obox(self, c, u, w, d, z0, z1, mat=0):
        """Box centred at plan point c, long axis along unit plan vector u (width w along u, depth d)."""
        ux, uy = u; nx, ny = -uy, ux
        cx, cy = c
        pts = []
        for z in (z0, z1):
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                pts.append((cx + a * w / 2 * ux + b * d / 2 * nx, cy + a * w / 2 * uy + b * d / 2 * ny, z))
        s = self.add(pts)
        for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            self.face([s + i for i in q], mat)

    def prism(self, ring, z0, z1, mat=0, cap_top=True, cap_bot=True):
        """Vertical prism over a closed plan polygon ring [(x,y)...] (CCW)."""
        n = len(ring)
        s = self.add([(x, y, z0) for x, y in ring] + [(x, y, z1) for x, y in ring])
        for i in range(n):
            j = (i + 1) % n
            self.face((s + i, s + j, s + n + j, s + n + i), mat)
        if cap_bot:
            self.face([s + i for i in reversed(range(n))], mat)
        if cap_top:
            self.face([s + n + i for i in range(n)], mat)

    def strip(self, left, right, mat=0):
        """Ribbon between two equal-length 3D polylines."""
        s = self.add(list(left) + list(right)); n = len(left)
        for i in range(n - 1):
            self.face((s + i, s + i + 1, s + n + i + 1, s + n + i), mat)

    def quad(self, a, b, c, d, mat=0):
        s = self.add([a, b, c, d]); self.face((s, s + 1, s + 2, s + 3), mat)

    def to_object(self, name, coll, mats=(), smooth=False):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        for m in mats:
            me.materials.append(m)
        if mats:
            me.polygons.foreach_set('material_index', self.fm)
        me.validate(); me.update()
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new(name, me); coll.objects.link(ob)
        if smooth:
            for p in me.polygons: p.use_smooth = True
        return ob


def arch_profile(cx, half, spring, n=10, kind='round'):
    """Points (s, z) of an arch intrados from left springing over to right springing."""
    pts = []
    for i in range(n + 1):
        a = math.pi - math.pi * i / n
        if kind == 'flat':      # segmental: rise = 0.45 half
            pts.append((cx + half * math.cos(a), spring + 0.45 * half * math.sin(a)))
        else:
            pts.append((cx + half * math.cos(a), spring + half * math.sin(a)))
    return pts


def arch_cutter(c, u, half, spring, base, depth, n=14, kind='round', name='cut'):
    """Prism shaped like an arch opening (round or segmental), centred at plan point c,
    face plane along plan unit vector u, extruded `depth` along the plan normal (both ways)."""
    ux, uy = u; nx, ny = -uy, ux
    prof = [(-half, base)]
    for i in range(n + 1):
        a = math.pi - math.pi * i / n
        rise = half if kind == 'round' else 0.45 * half
        prof.append((half * math.cos(a), spring + rise * math.sin(a)))
    prof.append((half, base))
    p = Part()
    front = [(c[0] + s * ux + depth * nx, c[1] + s * uy + depth * ny, z) for s, z in prof]
    back = [(c[0] + s * ux - depth * nx, c[1] + s * uy - depth * ny, z) for s, z in prof]
    k = len(prof)
    st = p.add(front + back)
    p.face([st + i for i in range(k)])
    p.face([st + k + i for i in reversed(range(k))])
    for i in range(k):
        j = (i + 1) % k
        p.face((st + j, st + i, st + k + i, st + k + j))
    return p


def boolean_cut(target, cutters, coll):
    """Apply EXACT difference of every cutter Part (list) from target object."""
    if not cutters:
        return
    union = Part()
    for c in cutters:
        off = len(union.v); union.v.extend(c.v)
        for f, m in zip(c.f, c.fm):
            union.face([off + i for i in f], m)
    cob = union.to_object(target.name + '_cut', coll)
    mod = target.modifiers.new('cut', 'BOOLEAN'); mod.operation = 'DIFFERENCE'; mod.solver = 'EXACT'
    mod.object = cob
    dg = bpy.context.evaluated_depsgraph_get()
    ev = target.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    target.modifiers.remove(mod)
    old = target.data; target.data = me
    for m in old.materials:
        pass
    bpy.data.objects.remove(cob)
