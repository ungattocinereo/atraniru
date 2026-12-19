"""r6 helpers: ray world (town/terrain/church BVH), K1 visibility, solids."""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gk  # noqa: E402
from meshkit import Part  # noqa: E402

K1_AZ = 14.0
K1_EL = 19.5
ORBIT = (6.0, 14.0, 22.0)          # azimuths tested for visibility (K1 +-8)


def _bvh(names):
    verts, polys = [], []
    for n in names:
        ob = bpy.data.objects.get(n)
        if ob is None:
            continue
        M = ob.matrix_world
        o = len(verts)
        verts.extend(M @ v.co for v in ob.data.vertices)
        polys.extend(tuple(o + i for i in p.vertices) for p in ob.data.polygons)
    return BVHTree.FromPolygons(verts, polys)


def eye_dir(az, el=K1_EL):
    a, e = math.radians(az), math.radians(el)
    return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


class World:
    def __init__(self):
        self.town = _bvh(['town'])
        self.terrain = _bvh(['terrain'])
        self.occ = _bvh(['town', 'terrain', 'landmarks', 'gk_long_house'])
        self.cover = _bvh(['gk_roof_vaults', 'gk_roof_hipped', 'gk_long_house', 'gk_terraces'])
        self.dirs = [eye_dir(a) for a in ORBIT]
        self.cam = eye_dir(K1_AZ)
        # church dome centre
        lm = bpy.data.objects['landmarks']
        idx = [i for i, m in enumerate(lm.data.materials) if m and 'maiolic' in m.name.lower()]
        pts = [lm.data.vertices[v].co for p in lm.data.polygons if p.material_index in idx for v in p.vertices]
        c = sum(pts, Vector()) / len(pts)
        self.church = (c.x, c.y)
        gk.log('church dome centre', tuple(round(v, 1) for v in c))

    def down(self, x, y, bv=None, top=400.0):
        h = (bv or self.town).ray_cast(Vector((x, y, top)), Vector((0, 0, -1)))[0]
        return None if h is None else h.z

    def visible(self, p, need=1):
        """True if p (Vector) sees the K1 eye from at least `need` of the orbit azimuths."""
        n = 0
        for d in self.dirs:
            if self.occ.ray_cast(p + d * 0.05, d)[0] is None:
                n += 1
        return n >= need

    def faces_cam(self, nx, ny, thr=0.25):
        return nx * self.cam.x + ny * self.cam.y > thr * math.hypot(self.cam.x, self.cam.y)

    def on_roof(self, pts, top, tol=0.3):
        for x, y in pts:
            z = self.down(x, y)
            if z is None or abs(z - top) > tol:
                return False
        return True

    def near_church(self, x, y, r=25.0):
        return math.hypot(x - self.church[0], y - self.church[1]) < r


def frame(rect):
    (cx, cy), th, W, D = rect
    if W < D:
        W, D = D, W
        th += math.pi / 2
    c, s = math.cos(th), math.sin(th)

    def P(u, w, z=0.0):
        return (cx + u * c - w * s, cy + u * s + w * c, z)
    return P, W, D, (c, s), (cx, cy)


def loft(part, r0, r1, mat=0):
    """Closed solid between two equal rings (lists of 3D points, CCW seen from above)."""
    n = len(r0)
    s = part.add(list(r0) + list(r1))
    for i in range(n):
        j = (i + 1) % n
        part.face((s + i, s + j, s + n + j, s + n + i), mat)
    part.face([s + i for i in reversed(range(n))], mat)
    part.face([s + n + i for i in range(n)], mat)


def hbox(part, c, u, w, d, z0, z1, mat=0):
    part.obox((c[0], c[1]), u, w, d, z0, z1, mat)


def blob(part, c, ax, ay, az, rnd, mat=0, jit=0.18, flat_back=None, sub=True):
    """Low-poly lump (subdivided icosahedron, 80 tris) centred c; axes ax,ay,az are (unit vector, radius) pairs."""
    t = (1 + 5 ** 0.5) / 2
    V = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
         (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    F = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
         (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10),
         (8, 6, 7), (9, 8, 1)]
    # one subdivision (80 tris) so the lump reads as foliage, not as a crystal
    V = [tuple(q / math.sqrt(sum(a * a for a in v)) for q in v) for v in V]
    mid = {}
    F2 = []

    def mp(a, b):
        k = (min(a, b), max(a, b))
        if k not in mid:
            p = tuple((V[a][i] + V[b][i]) / 2 for i in range(3))
            L = math.sqrt(sum(q * q for q in p))
            V.append(tuple(q / L for q in p)); mid[k] = len(V) - 1
        return mid[k]
    for a, b, e in F:
        ab, bc, ca = mp(a, b), mp(b, e), mp(e, a)
        F2 += [(a, ab, ca), (b, bc, ab), (e, ca, bc), (ab, bc, ca)]
    if sub:
        F = F2
    else:
        del V[12:]
    pts = []
    for v in V:
        x, y, z = (q * (1 + rnd.uniform(-jit, jit)) for q in v)
        if flat_back is not None and y < 0:
            y *= flat_back
        pts.append((c[0] + ax[0][0] * x * ax[1] + ay[0][0] * y * ay[1] + az[0][0] * z * az[1],
                    c[1] + ax[0][1] * x * ax[1] + ay[0][1] * y * ay[1] + az[0][1] * z * az[1],
                    c[2] + ax[0][2] * x * ax[1] + ay[0][2] * y * ay[1] + az[0][2] * z * az[1]))
    s = part.add(pts)
    for f in F:
        part.face([s + i for i in f], mat)


def octa(part, c, r, mat=0, sz=1.0):
    s = part.add([(c[0] + r, c[1], c[2]), (c[0] - r, c[1], c[2]), (c[0], c[1] + r, c[2]), (c[0], c[1] - r, c[2]),
                  (c[0], c[1], c[2] + r * sz), (c[0], c[1], c[2] - r * sz)])
    for f in ((0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)):
        part.face([s + i for i in f], mat)


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)
