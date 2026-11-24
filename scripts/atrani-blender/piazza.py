"""The sagrato of Santa Maria Maddalena: square, white stair, two lamp posts (v2).

Called once from prepare.py, right after the source is realised into world-space
meshes (modifiers applied, identity matrices) and before the relief is cropped,
the vegetation is scattered, the albedo is baked and the groups are merged:

    SRC_COLL.update(build_piazza(bpy.context))

Everything here is created by code in the working copy. Returns
{object name: source collection name} so prepare's `group_of` puts every new
object in its group (Santa Maria Maddalena -> landmarks, Case -> town,
Viabilita -> shore, Vita sul lungomare -> props). Lamp heads use the lamp
material, so prepare splits them into `lamps` and gives each post its own
_PHASE; window panes use the glass material and go to `glass`. The night point
lights go into the source collection `Luci serali`, which bake.py switches on
for the night bake.

Blender axes: +X east (the sea), +Y north, Z up, metres. Reference:
docs/concepts/refs/atrani-blender-v2/ref-church-piazza.md and the client's photos
user-2 (on the square looking east), user-3 (drone), IMG_1470 (from the sea).

Layout (checked against the photos, see docs/concepts/atrani-blender.md):
- the square lies north of the church facade at the church floor level (z 27.2);
- its east edge (x 88) is the head of a two-flight white stair with a landing that drops 5 m east
  to a parking terrace (z 22.2) with a white balustrade over a stone wall, and the
  coastal road runs at the foot of that wall (z ~16); the terrace ramps down
  south, along the church, to the road (as in user-3 and IMG_1470);
- the two lamp posts flank the stair head on the line x = 87.55, i.e. side by
  side along the sea (north-south), 5.9 m apart.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

CALCE = 'Calce e colori del borgo'
STONE = 'Pietra, sabbia e selciato'
MASONRY = 'Muratura delle arcate'
GLASS = 'Vetri delle finestre'
LAMP = 'Lampadine e fanali'
EVENING = 'Luci serali'

SQ_Z = 27.2          # square = church floor (top of `Podio`)
TERR_Z = 22.2        # parking terrace at the stair foot
SQ = (59.5, 47.2, 88.0, 61.5)        # square slab (x0, y0, x1, y1); tower corner strip added below
STAIR_X = (88.0, 95.0)               # head -> foot, descends east
STAIR_Y = (48.6, 54.0)               # clear width between the side walls
STAIR_FLIGHT_STEPS = 10
STAIR_LANDING = (90.85, 92.15)
STAIR_MID_Z = (SQ_Z + TERR_Z) / 2
LAMP_X = 87.55
LAMP_Y = (48.35, 54.25)              # south, north: side by side along the sea
POST_SCALE = 1.04                     # lamp posts read at hero distance (real ~4.5 m)
ANNEX = (85.6, 35.2, 93.5, 48.1, 26.9)   # white block south of the stair, under the tower foot
NBLOCK = (88.0, 54.5, 92.0, 60.0)        # square level north of the stair, canopy on its east face
HOUSE = (72.0, 60.0, 92.0, 71.5, 16.0, 38.2)  # tall white house north of the square
GLOBE_X = (67.3, 72.7)               # facade wall lamps either side of the portal
FACADE_Y = 47.1                      # north face of `Facciata`
DECK_N = 68.5                        # north end of the terrace (a van is parked beyond)
RAMP_S = 10.5                        # the terrace ramps down to the road here
RAMP_FLAT = 44.0                     # ... and is flat north of here
# West edge of the road's sidewalk (x at y), read from `SS163 - carreggiata e parapetti`;
# the terrace wall stands on it.
ROAD_EDGE = [(10.5, 95.50), (15.3, 96.50), (20.2, 97.33), (25.0, 97.90), (30.7, 98.07),
             (35.5, 97.98), (40.5, 97.79), (45.5, 97.50), (50.4, 97.14), (55.4, 96.70),
             (60.3, 96.21), (65.2, 95.64), (68.5, 95.26)]
ROAD_Z_S = 15.30     # road surface at the ramp foot (y 10.5)

# Colours (linear, written to the `Pigmento` corner attribute that the materials read)
WHITE = (0.90, 0.88, 0.83)
WHITE_W = (0.86, 0.83, 0.76)
CREAM = (0.86, 0.79, 0.67)
CREAM_L = (0.93, 0.88, 0.77)
PAVE = (0.44, 0.41, 0.37)
PAVE_L = (0.70, 0.66, 0.59)
TREAD = (0.50, 0.48, 0.45)
IRON = (0.035, 0.04, 0.04)
STUMP = (0.42, 0.37, 0.31)
SHUTTER = (0.03, 0.12, 0.07)
TILE = (0.55, 0.20, 0.10)
DARK = (0.10, 0.07, 0.05)
PORTAL = (0.17, 0.16, 0.15)
WALL = (0.56, 0.51, 0.43)
DECK = (0.46, 0.44, 0.41)
GREEN = (0.10, 0.22, 0.06)
SIGN = (0.90, 0.72, 0.08)
LAMP_WARM = (1.0, 0.8, 0.52)   # object colour of the lamp heads (as `Luci del lungomare`)


def road_x(y):
    ys = [p[0] for p in ROAD_EDGE]
    xs = [p[1] for p in ROAD_EDGE]
    return float(np.interp(y, ys, xs)) - 0.05


def deck_z(y):
    if y >= RAMP_FLAT:
        return TERR_Z
    t = (y - RAMP_S) / (RAMP_FLAT - RAMP_S)
    return ROAD_Z_S + (TERR_Z - ROAD_Z_S) * max(0.0, t)


# --- a tiny mesh builder ----------------------------------------------------

class Part:
    """Vertices, faces, a material and a colour per face; becomes one object."""

    def __init__(self, name, coll, mats):
        self.name, self.coll, self.mats = name, coll, list(mats)
        self.v, self.f, self.fm, self.fc = [], [], [], []

    def verts(self, pts):
        k = len(self.v)
        self.v.extend(tuple(map(float, p)) for p in pts)
        return list(range(k, len(self.v)))

    def face(self, idx, col, mat=0):
        self.f.append(tuple(idx))
        self.fc.append(col)
        self.fm.append(mat)

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    # prism over a CCW footprint, per-vertex bottom and top z
    def prism(self, xy, zb, zt, col, mat=0, top=None, sides=None, skip=(), top_mat=None):
        n = len(xy)
        zb = zb if isinstance(zb, (list, tuple)) else [zb] * n
        zt = zt if isinstance(zt, (list, tuple)) else [zt] * n
        b = self.verts([(x, y, z) for (x, y), z in zip(xy, zb)])
        t = self.verts([(x, y, z) for (x, y), z in zip(xy, zt)])
        if 'top' not in skip:
            self.face(t, top or col, mat if top_mat is None else top_mat)
        if 'bottom' not in skip:
            self.face(b[::-1], col, mat)
        for i in range(n):
            j = (i + 1) % n
            if i in skip:
                continue
            self.face((b[i], b[j], t[j], t[i]), (sides or {}).get(i, col), mat)
        return b, t

    def box(self, x0, y0, z0, x1, y1, z1, col, mat=0, top=None, skip=('bottom',), sides=None):
        # footprint edges: 0 south (-y), 1 east (+x), 2 north (+y), 3 west (-x)
        return self.prism([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, col, mat,
                          top=top, skip=skip, sides=sides)

    def ngon(self, cx, cy, r, n, z0, z1, col, mat=0, r1=None, rot=0.0, skip=('bottom',)):
        """Vertical n-sided frustum (radius r at z0, r1 at z1)."""
        r1 = r if r1 is None else r1
        a = [rot + 2 * math.pi * k / n for k in range(n)]
        b = self.verts([(cx + r * math.cos(t), cy + r * math.sin(t), z0) for t in a])
        t = self.verts([(cx + r1 * math.cos(t), cy + r1 * math.sin(t), z1) for t in a])
        if 'top' not in skip:
            self.face(t, col, mat)
        if 'bottom' not in skip:
            self.face(b[::-1], col, mat)
        for i in range(n):
            j = (i + 1) % n
            self.face((b[i], b[j], t[j], t[i]), col, mat)

    def beam(self, p0, p1, w, col, mat=0, caps=True):
        """Square-section bar from p0 to p1."""
        p0, p1 = Vector(p0), Vector(p1)
        d = (p1 - p0).normalized()
        up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
        u = d.cross(up).normalized() * (w / 2)
        v = d.cross(u).normalized() * (w / 2)
        ring = [u + v, -u + v, -u - v, u - v]
        a = self.verts([p0 + r for r in ring])
        b = self.verts([p1 + r for r in ring])
        for i in range(4):
            j = (i + 1) % 4
            self.face((a[i], a[j], b[j], b[i]), col, mat)
        if caps:
            self.face(b, col, mat)
            self.face(a[::-1], col, mat)

    def sphere(self, c, r, seg, rings, col, mat=0):
        cx, cy, cz = c
        top = self.verts([(cx, cy, cz + r)])[0]
        bot = self.verts([(cx, cy, cz - r)])[0]
        rows = []
        for i in range(1, rings):
            ph = math.pi * i / rings
            rows.append(self.verts([(cx + r * math.sin(ph) * math.cos(2 * math.pi * k / seg),
                                     cy + r * math.sin(ph) * math.sin(2 * math.pi * k / seg),
                                     cz + r * math.cos(ph)) for k in range(seg)]))
        for k in range(seg):
            j = (k + 1) % seg
            self.face((top, rows[0][k], rows[0][j]), col, mat)
            self.face((bot, rows[-1][j], rows[-1][k]), col, mat)
            for a, b in zip(rows[:-1], rows[1:]):
                self.face((a[k], b[k], b[j], a[j]), col, mat)

    def quad_x(self, x, y0, y1, z0, z1, col, mat=0, face_east=True):
        """Flat rectangle in the plane x = const."""
        p = [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)]
        idx = self.verts(p)
        self.face(idx if face_east else idx[::-1], col, mat)

    def quad_y(self, y, x0, x1, z0, z1, col, mat=0, face_north=True):
        p = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
        idx = self.verts(p)
        self.face(idx[::-1] if face_north else idx, col, mat)

    def build(self, scene):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.v, [], self.f)
        for m in self.mats:
            me.materials.append(bpy.data.materials[m])
        mi = np.array(self.fm, dtype=np.int32)
        me.polygons.foreach_set('material_index', mi)
        # every primitive above is wound outward (counter-clockwise seen from outside)
        me.update()
        pig = me.color_attributes.new('Pigmento', 'FLOAT_COLOR', 'CORNER')
        cols = np.zeros((len(me.loops), 4), dtype=np.float32)
        fc = np.array([tuple(c) + (1.0,) if len(c) == 3 else c for c in self.fc], dtype=np.float32)
        for p in me.polygons:
            cols[p.loop_start:p.loop_start + p.loop_total] = fc[p.index]
        pig.data.foreach_set('color', cols.reshape(-1))
        for p in me.polygons:
            p.use_smooth = False
        ob = bpy.data.objects.new(self.name, me)
        scene.collection.objects.link(ob)
        return ob


# --- clearing the ground ----------------------------------------------------

FOOTPRINTS = [  # (x0, y0, x1, y1): the volume the new pieces occupy
    (SQ[0], 45.6, SQ[2], SQ[3]),
    ANNEX[:4],
    (STAIR_X[0], 48.1, STAIR_X[1], 54.5),
    NBLOCK,
    HOUSE[:4],
    (92.0, 35.2, 97.6, DECK_N),
    (85.3, RAMP_S, 97.6, 35.2),
]


def stair_profile():
    """Top profile, head to foot, with one continuous landing between the flights."""
    profile = [(STAIR_X[0], SQ_Z)]
    for xa, xb, za, zb in ((STAIR_X[0], STAIR_LANDING[0], SQ_Z, STAIR_MID_Z),
                           (STAIR_LANDING[1], STAIR_X[1], STAIR_MID_Z, TERR_Z)):
        profile.append((xa, za))
        for i in range(STAIR_FLIGHT_STEPS):
            t0, t1 = i / STAIR_FLIGHT_STEPS, (i + 1) / STAIR_FLIGHT_STEPS
            z = za + (zb - za) * t1
            profile.extend(((xa + (xb - xa) * t0, z), (xa + (xb - xa) * t1, z)))
    return profile[1:]


def stair_z(x):
    # Search the horizontal surfaces, so the risers don't define a second grade.
    profile = stair_profile()
    return next((za for (xa, za), (xb, _) in zip(profile, profile[1:]) if xa <= x < xb), TERR_Z)


def surface_z(x, y):
    """Top of the new geometry at (x, y), or None outside it."""
    best = None
    for (x0, y0, x1, y1), z in (((SQ[0], 45.6, SQ[2], SQ[3]), SQ_Z), (ANNEX[:4], ANNEX[4]),
                                (NBLOCK, SQ_Z), (HOUSE[:4], HOUSE[5])):
        if x0 <= x <= x1 and y0 <= y <= y1:
            best = max(best or -1e9, z)
    if STAIR_X[0] <= x <= STAIR_X[1] and 48.1 <= y <= 54.5:
        z = stair_z(x)
        best = max(best or -1e9, z)
    if (92.0 <= x and 35.2 <= y <= DECK_N) or (85.3 <= x and RAMP_S <= y <= 35.2):
        if x <= road_x(y) + 0.6:
            best = max(best or -1e9, deck_z(y))
    return best


def inside(x, y, pad=0.0):
    return any(x0 - pad <= x <= x1 + pad and y0 - pad <= y <= y1 + pad for x0, y0, x1, y1 in FOOTPRINTS)


def clear_ground():
    """Remove what stands where the square, stair, house and terrace now are."""
    ob = bpy.data.objects
    removed = {}
    old = ob.get('Edificio OSM 1070633298')  # small block in the square's NW corner
    if old is not None:
        removed[old.name] = sum(len(p.vertices) - 2 for p in old.data.polygons)
        bpy.data.objects.remove(old, do_unlink=True)
    for name in ('Terrazze del promontorio', 'Terreno e giardini', 'Balcony linen'):
        o = ob.get(name)
        if o is None:
            continue
        bm = bmesh.new()
        bm.from_mesh(o.data)
        kill = []
        for f in bm.faces:
            c = f.calc_center_median()
            if inside(c.x, c.y, 0.2):
                kill.append(f)
        removed[name] = sum(len(f.verts) - 2 for f in kill)
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(o.data)
        bm.free()
    # The DEM never shows through: inside the footprints it stays 0.5 m under the new tops.
    relief = ob.get('Valle del Dragone | rilievo TINITALY')
    lowered = 0
    if relief is not None:
        for v in relief.data.vertices:
            x, y, z = v.co
            if 50 < x < 100 and 5 < y < 70 and inside(x, y, 0.5):
                s = surface_z(x, y)
                if s is not None and z > s - 0.5:
                    v.co.z = s - 0.5
                    lowered += 1
        relief.data.update()
    return removed, lowered


# --- the pieces --------------------------------------------------------------

def square(scene):
    p = Part('Piazza | sagrato', 'Santa Maria Maddalena', [STONE, CALCE])
    x0, y0, x1, y1 = SQ
    # paving bays with lighter stone strips: one along the axis, cross strips every 5 m,
    # a light band along the seaward edge (IMG_5515, user-3)
    xs = [x0, 63.7, 64.3, 68.7, 69.3, 73.7, 74.3, 78.7, 79.3, 83.7, 84.3, 86.6, x1]
    axis = (LAMP_Y[0] + LAMP_Y[1]) / 2
    ys = [y0, axis - 0.35, axis + 0.35, y1]
    light_x = {1, 3, 5, 7, 9, 11}
    grid = {}
    for i, x in enumerate(xs):
        for j, y in enumerate(ys):
            grid[i, j] = p.verts([(x, y, SQ_Z)])[0]
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            c = PAVE_L if (i in light_x or j == 1) else PAVE
            p.face((grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]), c)
    # east side, only where neither the stair, its walls nor the north block cover it
    p.quad_x(x1, y0, STAIR_Y[0] - 0.5, ANNEX[4] - 0.2, SQ_Z, WHITE, 1)
    # strip between the tower and the square (over the annex)
    p.box(ANNEX[0], 45.6, SQ_Z - 0.6, x1, y0 + 0.001, SQ_Z, PAVE, 0, skip=('bottom', 0, 2, 3),
          sides={1: WHITE})
    # low white parapet on the seaward edge south of the stair, and the two stone stumps
    p.box(x1 - 0.38, 45.6, SQ_Z, x1, LAMP_Y[0] - 0.25, SQ_Z + 0.95, WHITE, 1, top=WHITE_W)
    p.ngon(LAMP_X - 0.15, LAMP_Y[0] - 0.85, 0.2, 6, SQ_Z, SQ_Z + 1.05, STUMP, 1, r1=0.17)
    p.ngon(LAMP_X - 0.25, LAMP_Y[1] + 0.85, 0.22, 6, SQ_Z, SQ_Z + 0.85, STUMP, 1, r1=0.19)
    return p


def stair(scene):
    p = Part('Piazza | scalinata', 'Santa Maria Maddalena', [STONE, CALCE])
    ya, yb = STAIR_Y[0] - 0.05, STAIR_Y[1] + 0.05
    profile = stair_profile()
    rows = [p.verts(((x, ya, z), (x, yb, z))) for x, z in profile]
    for (a, b), (c, d), left, right in zip(rows, rows[1:], profile, profile[1:]):
        is_tread = left[0] < right[0]
        p.face((a, c, d, b), TREAD if is_tread else WHITE, 0 if is_tread else 1)
    # White cheek walls follow the two grades and level out at the landing.
    wall = ((STAIR_X[0], SQ_Z), (STAIR_LANDING[0], STAIR_MID_Z),
            (STAIR_LANDING[1], STAIR_MID_Z), (STAIR_X[1] + 0.4, TERR_Z))
    for y0, y1 in ((STAIR_Y[0] - 0.5, STAIR_Y[0]), (STAIR_Y[1], STAIR_Y[1] + 0.5)):
        for i, ((xa, za), (xb, zb)) in enumerate(zip(wall, wall[1:])):
            skip = ['bottom']
            if i:
                skip.append(3)
            if i < len(wall) - 2:
                skip.append(1)
            p.prism([(xa, y0), (xb, y0), (xb, y1), (xa, y1)], 20.0,
                    [za + 0.95, zb + 0.95, zb + 0.95, za + 0.95],
                    WHITE, 1, top=WHITE_W, skip=skip)
    return p


def annex_and_blocks(scene):
    p = Part('Piazza | annesso e muri', 'Santa Maria Maddalena', [CALCE, STONE, MASONRY])
    x0, y0, x1, y1, zt = ANNEX
    p.box(x0, y0, 14.0, x1, y1, zt, WHITE, 0, top=WHITE_W, skip=('bottom', 3))
    p.box(x1 - 0.35, y0, zt, x1, y1, zt + 0.9, WHITE, 0, top=WHITE_W)        # roof parapet
    p.quad_x(x1 + 0.06, 43.6, 44.6, 23.9, 24.5, SIGN, 0)                      # small yellow sign
    p.quad_x(x1 + 0.06, 39.0, 40.4, deck_z(39.7), deck_z(39.7) + 2.3, DARK, 0)  # service door
    # square level north of the stair, its parapets, the canopy on its east face
    a0, b0, a1, b1 = NBLOCK
    p.box(a0, b0, 20.0, a1, b1, SQ_Z, WHITE, 0, top=PAVE, skip=('bottom', 3))
    p.box(a1 - 0.38, b0, SQ_Z, a1, b1, SQ_Z + 0.95, WHITE, 0, top=WHITE_W)
    p.box(a0 + 0.6, b0, SQ_Z, a1 - 0.38, b0 + 0.38, SQ_Z + 0.95, WHITE, 0, top=WHITE_W)
    p.quad_x(a1 + 0.06, 56.0, 58.6, TERR_Z, TERR_Z + 2.4, DARK, 0)
    p.prism([(a1, 55.0), (a1 + 1.8, 55.0), (a1 + 1.8, 59.8), (a1, 59.8)],
            [25.05, 24.8, 24.8, 25.05], [25.25, 25.0, 25.0, 25.25], WHITE, 0, skip=())
    # the church's low building along the ramp (user-3: below the nave, behind the lane)
    for y0_, y1_, top in ((14.0, 24.0, 20.6), (24.0, 34.6, 23.2)):
        p.box(85.3, y0_, 14.0, 89.2, y1_, top, (0.85, 0.67, 0.58), 0, top=(0.78, 0.74, 0.68),
              skip=('bottom', 3))
        p.box(85.3, y0_, top, 89.2, y0_ + 0.3, top + 0.8, (0.85, 0.67, 0.58), 0)
        for k in range(3):
            wy = y0_ + (y1_ - y0_) * (k + 0.5) / 3
            zb = deck_z(wy)
            p.quad_x(89.26, wy - 0.55, wy + 0.55, zb + (0.0 if k == 1 else 1.0), zb + 2.2,
                     SHUTTER if k == 1 else DARK, 0)
        for k in range(2):
            p.ngon(86.4, y0_ + 2.5 + k * 5, 0.8, 5, top, top + 1.4, GREEN, 0, r1=0.2)
    # potted plants on that terrace
    for (cx, cy) in ((a1 - 0.8, 59.2), (a1 - 0.8, 57.6)):
        p.ngon(cx, cy, 0.35, 5, SQ_Z, SQ_Z + 0.55, GREEN, 0, r1=0.45, skip=('bottom',))
    return p


def tower_base():
    """Brown stone corner pilasters, band and window on the plain lower shaft of the
    bell tower, as on its upper stages (user-1, user-3, IMG_1470). Added to the
    `Campanile` mesh itself so prepare's grotesque scaling keeps them in place."""
    o = bpy.data.objects.get('Campanile')
    if o is None:
        return 0
    a = np.array([tuple(v.co) for v in o.data.vertices])
    low = a[a[:, 2] < a[:, 2].min() + 0.01]
    x0, y0 = low[:, 0].min(), low[:, 1].min()
    x1, y1 = low[:, 0].max(), low[:, 1].max()
    brown = (0.16, 0.08, 0.05)
    p = Part('campanile-base', '', [CALCE])
    z0, z1, w, d = ANNEX[4] - 0.3, 40.2, 0.85, 0.12
    for cx, cy in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
        sx, sy = (1 if cx == x0 else -1), (1 if cy == y0 else -1)
        xa, xb = sorted((cx - sx * d, cx + sx * w))
        ya, yb = sorted((cy - sy * d, cy + sy * w))
        p.box(xa, ya, z0, xb, yb, z1, brown, 0)
    p.box(x0 - d, y0 - d, 33.0, x1 + d, y1 + d, 33.5, brown, 0, skip=())   # string course
    for (wx, wy, east) in ((x1 + 0.03, (y0 + y1) / 2, True), ((x0 + x1) / 2, y1 + 0.03, False)):
        if east:
            p.quad_x(wx, wy - 0.45, wy + 0.45, 35.6, 37.4, (0.03, 0.03, 0.03), 0)
            p.quad_x(wx + 0.01, wy - 0.85, wy + 0.85, 35.2, 37.8, brown, 0)
        else:
            p.quad_y(wy + 0.01, wx - 0.45, wx + 0.45, 35.6, 37.4, (0.03, 0.03, 0.03), 0)
            p.quad_y(wy, wx - 0.85, wx + 0.85, 35.2, 37.8, brown, 0)
    scene = bpy.context.scene
    tmp = p.build(scene)
    n = p.tris()
    with bpy.context.temp_override(active_object=o, object=o, selected_objects=[o, tmp],
                                   selected_editable_objects=[o, tmp]):
        bpy.ops.object.join()
    return n


def lamp_post(name, cx, cy):
    """Cast-iron post, three-armed bracket, three tapered lanterns (user-2, IMG_5515)."""
    p = Part(name, 'Santa Maria Maddalena', [CALCE, LAMP])
    s = POST_SCALE
    z = SQ_Z
    p.ngon(cx, cy, 0.34 * s, 6, z, z + 0.22 * s, IRON, 0, r1=0.30 * s)
    p.ngon(cx, cy, 0.24 * s, 6, z + 0.22 * s, z + 0.70 * s, IRON, 0, r1=0.17 * s)
    p.ngon(cx, cy, 0.11 * s, 6, z + 0.70 * s, z + 3.75 * s, IRON, 0, r1=0.075 * s, skip=('bottom', 'top'))
    p.ngon(cx, cy, 0.15 * s, 6, z + 1.45 * s, z + 1.60 * s, IRON, 0)          # collar
    p.ngon(cx, cy, 0.13 * s, 6, z + 3.70 * s, z + 3.85 * s, IRON, 0)          # capital
    p.ngon(cx, cy, 0.05 * s, 4, z + 3.85 * s, z + 4.05 * s, IRON, 0, skip=('bottom', 'top'))
    # Paired curved brackets and a raised centre lantern (IMG_5515).
    arm = 0.78 * s
    zb = z + 3.78 * s
    for sign in (-1, 1):
        curve = [(0.04, 3.58), (0.28, 3.37), (0.56, 3.40), (0.76, 3.60), (0.78, 3.78)]
        points = [(cx, cy + sign * dx * s, z + h * s) for dx, h in curve]
        for a, b in zip(points, points[1:]):
            p.beam(a, b, 0.125 * s, IRON, 0, caps=False)

    def lantern(lx, ly, lz):
        hb, ht, h = 0.12 * s, 0.20 * s, 0.44 * s
        sq = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        p.prism([(lx + hb * a, ly + hb * b) for a, b in sq], lz, lz + h, (1, 1, 1), 1, skip=('top',))
        # widen the top: move the 4 top verts out (they are the last 4 added)
        for k in range(4):
            vx, vy, vz = p.v[-4 + k]
            p.v[-4 + k] = (lx + (vx - lx) * ht / hb, ly + (vy - ly) * ht / hb, vz)
        b = p.verts([(lx + (ht + 0.03 * s) * a, ly + (ht + 0.03 * s) * bb, lz + h) for a, bb in sq])
        apex = p.verts([(lx, ly, lz + h + 0.26 * s)])[0]
        for k in range(4):
            p.face((b[k], b[(k + 1) % 4], apex), IRON, 0)
        p.face(b[::-1], IRON, 0)
        p.ngon(lx, ly, 0.073 * s, 5, lz + h + 0.22 * s, lz + h + 0.39 * s, IRON, r1=0.04 * s)
        for a, b in sq:
            p.beam((lx + a * hb, ly + b * hb, lz),
                   (lx + a * ht, ly + b * ht, lz + h), 0.06 * s, IRON, caps=False)
        return (lx, ly, lz - 0.12 * s)  # light position, just under the lantern

    lights = [lantern(cx, cy, z + 4.05 * s)]
    for sgn in (-1, 1):
        lights.append(lantern(cx, cy + sgn * arm, zb + 0.035 * s))
    return p, lights


def facade(scene):
    """Pilasters, cornices, portal, window and the two globe wall lamps on `Facciata`."""
    p = Part('Piazza | facciata', 'Santa Maria Maddalena', [CALCE, GLASS, LAMP])
    y = FACADE_Y
    for x0, x1 in ((61.0, 61.9), (65.3, 66.1), (73.9, 74.7), (78.1, 79.0)):
        p.box(x0, y - 0.05, SQ_Z, x1, y + 0.35, 44.4, CREAM_L, 0, skip=('bottom', 0))
    for z0, z1, d in ((37.0, 37.6, 0.6), (44.4, 45.1, 0.7)):
        p.box(60.7, y - 0.05, z0, 79.3, y + d, z1, CREAM_L, 0, skip=(0,))
    # Profiled pediment with reverse curves. The underlying nave roof stays in place.
    crest = [(60.8, 44.9), (60.8, 45.8), (62.6, 45.8), (63.7, 46.8),
             (65.1, 47.15), (66.0, 47.00), (66.55, 47.45), (67.0, 48.85),
             (68.1, 49.65), (70.0, 50.25), (71.9, 49.65), (73.0, 48.85),
             (73.45, 47.45), (74.0, 47.00), (74.9, 47.15), (76.3, 46.8),
             (77.4, 45.8), (79.2, 45.8), (79.2, 44.9)]
    back = p.verts((x, y - 0.56, z) for x, z in crest)
    front = p.verts((x, y + 0.38, z) for x, z in crest)
    p.face(back[::-1], CREAM)
    p.face(front, CREAM)
    for i in range(len(front)):
        j = (i + 1) % len(front)
        p.face((back[i], back[j], front[j], front[i]), CREAM_L)
    moulding = [(x, y + 0.47, z - 0.14) for x, z in crest[1:-1]]
    for a, b in zip(moulding, moulding[1:]):
        p.beam(a, b, 0.26, CREAM_L, caps=False)
    for dx, rise in ((-1.05, 0.78), (-0.57, 1.1), (0, 1.22), (0.57, 1.1), (1.05, 0.78)):
        p.beam((70, y + 0.54, 47.65), (70 + dx, y + 0.54, 47.65 + rise), 0.25, CREAM_L)
    # portal: dark stone frame, door, cornice over it
    for x0, x1 in ((68.3, 68.85), (71.15, 71.7)):
        p.box(x0, y - 0.05, SQ_Z, x1, y + 0.55, SQ_Z + 5.4, PORTAL, 0, skip=('bottom', 0))
    p.box(68.3, y - 0.05, SQ_Z + 5.4, 71.7, y + 0.55, SQ_Z + 6.1, PORTAL, 0, skip=('bottom', 0))
    p.box(67.9, y - 0.05, SQ_Z + 6.1, 72.1, y + 0.75, SQ_Z + 6.45, CREAM_L, 0, skip=(0,))
    p.quad_y(y + 0.08, 68.85, 71.15, SQ_Z, SQ_Z + 5.4, DARK, 0)
    # window over the portal (glows at night with the other panes)
    p.box(69.0, y - 0.05, 38.5, 71.0, y + 0.3, 41.6, CREAM_L, 0, skip=('bottom', 0))
    p.quad_y(y + 0.36, 69.35, 70.65, 38.85, 41.25, (1, 1, 1), 1)
    # wall lamps: twisted iron stem, S-arm, opal globe
    globes = []
    for gx in GLOBE_X:
        zt = SQ_Z + 4.4
        p.beam((gx, y + 0.12, SQ_Z + 3.0), (gx, y + 0.12, zt), 0.08, IRON, 0)
        p.beam((gx, y + 0.12, zt), (gx, y + 0.95, zt + 0.15), 0.07, IRON, 0)
        p.beam((gx, y + 0.95, zt + 0.15), (gx, y + 0.95, zt - 0.12), 0.05, IRON, 0, caps=False)
        c = (gx, y + 0.95, zt - 0.45)
        p.sphere(c, 0.32, 6, 4, (1, 1, 1), 2)
        globes.append((c[0], c[1], c[2] - 0.42))
    return p, globes


def house(scene):
    """The tall white house on the north side (user-2 left, user-3 right of the stair)."""
    p = Part('Piazza | casa bianca', 'Case', [CALCE, GLASS, LAMP, MASONRY])
    x0, y0, x1, y1, zb, zt = HOUSE
    # Continuous embedded plinth at the downslope edge behind the terrace.
    p.box(x0, y0, 8.7, x1, y1, zb, WALL, 3, skip=('top', 'bottom'))
    p.box(x0, y0, zb, x1, y1, zt, WHITE, 0, top=(0.80, 0.78, 0.74))
    p.box(x0 - 0.2, y0 - 0.25, zt, x1 + 0.25, y1 + 0.2, zt + 0.45, WHITE_W, 0, skip=())  # cornice
    p.box(x1 - 1.5, y0 + 0.4, zt + 0.45, x1 - 0.7, y0 + 1.2, zt + 2.3, WHITE, 0)
    p.box(x1 - 1.65, y0 + 0.26, zt + 2.28, x1 - 0.55, y0 + 1.36, zt + 2.52, TILE, 0)
    # The short wing lands against the seaward balconies, leaving the stair throat open.
    p.box(x1 - 1.0, 56.45, SQ_Z, x1 + 0.50, y0 + 0.05, 31.0, WHITE_W, 0, skip=('bottom', 2))
    p.box(x1 - 1.1, 56.26, 30.88, x1 + 0.65, y0 + 0.06, 31.17, WHITE, 0, skip=(2,))
    p.quad_x(x1 + 0.52, 57.53, 58.67, 28.21, 29.81, (0.10, 0.14, 0.15), 1)
    p.box(x1 + 0.51, 57.03, 28.21, x1 + 0.64, 57.52, 29.81, SHUTTER, 0)
    p.box(x1 + 0.51, 58.68, 28.21, x1 + 0.64, 59.17, 29.81, SHUTTER, 0)
    # sloping white plinth along the square
    p.prism([(x0, y0 - 0.35), (79.4, y0 - 0.35), (79.4, y0), (x0, y0)],
            SQ_Z - 0.2, [SQ_Z + 0.6, SQ_Z + 0.6, SQ_Z + 0.9, SQ_Z + 0.9], WHITE_W, 0,
            skip=('bottom', 1, 2, 3))

    def window_s(cx, z0, w=1.0, h=1.5, hood=True):
        y = y0 - 0.03
        p.quad_y(y, cx - w / 2 - 0.5, cx - w / 2, z0, z0 + h, SHUTTER, 0, face_north=False)
        p.quad_y(y, cx + w / 2, cx + w / 2 + 0.5, z0, z0 + h, SHUTTER, 0, face_north=False)
        p.quad_y(y - 0.02, cx - w / 2, cx + w / 2, z0, z0 + h, (0.10, 0.14, 0.15), 1, face_north=False)
        if hood:
            p.prism([(cx - w / 2 - 0.15, y0 - 0.4), (cx + w / 2 + 0.15, y0 - 0.4),
                     (cx + w / 2 + 0.15, y0), (cx - w / 2 - 0.15, y0)],
                    z0 + h + 0.12, [z0 + h + 0.22, z0 + h + 0.22, z0 + h + 0.42, z0 + h + 0.42],
                    TILE, 0, skip=(2,))

    def window_e(cy, z0, w=1.0, h=1.5):
        x = x1 + 0.03
        p.quad_x(x, cy - w / 2 - 0.5, cy - w / 2, z0, z0 + h, SHUTTER, 0)
        p.quad_x(x, cy + w / 2, cy + w / 2 + 0.5, z0, z0 + h, SHUTTER, 0)
        p.quad_x(x + 0.02, cy - w / 2, cy + w / 2, z0, z0 + h, (0.10, 0.14, 0.15), 1)

    for z0 in (SQ_Z + 1.5, SQ_Z + 5.0, SQ_Z + 8.4):
        for cx in (74.6, 78.0, 85.0, 89.6):
            window_s(cx, z0)
        if z0 > SQ_Z + 2:
            window_s(81.6, z0)
    for z0 in (TERR_Z + 1.6, SQ_Z + 1.5, SQ_Z + 5.0, SQ_Z + 8.4):
        for cy in (61.7, 66.1, 68.6, 70.6):
            window_e(cy, z0, w=0.9)
        if z0 > SQ_Z:
            window_e(63.9, z0, w=0.9)
    # balconies on the sea side (user-3, IMG_1470): slab and iron railing
    for z0 in (SQ_Z + 1.3, SQ_Z + 4.8, SQ_Z + 8.2):
        p.box(x1, 60.9, z0 - 0.2, x1 + 1.1, 67.1, z0, WHITE_W, 0, skip=(3,))
        p.box(x1 + 0.98, 60.9, z0 + 0.84, x1 + 1.13, 67.1, z0 + 1.0, IRON, 0, skip=())
        for by in np.linspace(61.0, 67.0, 8):
            p.box(x1 + 0.97, by - 0.095, z0, x1 + 1.13, by + 0.095, z0 + 0.87, IRON, 0)
        for by in (61.4, 66.6):
            p.ngon(x1 + 0.71, by, 0.27, 6, z0, z0 + 0.38, TILE, r1=0.35)
            p.sphere((x1 + 0.71, by, z0 + 0.43), 0.41, 6, 3, GREEN)
    # arched gate on the terrace (user-3), door on the square with a brick arch (user-2)
    p.quad_x(x1 + 0.05, 62.8, 64.2, TERR_Z, TERR_Z + 2.6, DARK, 0)
    p.quad_x(x1 + 0.04, 62.6, 64.4, TERR_Z + 2.6, TERR_Z + 3.0, TILE, 0)
    # entrance landing with the small iron-railed stair (user-2 left)
    lx0, lx1, ly0 = 79.4, 83.0, y0 - 1.5
    lz = SQ_Z + 1.3
    p.box(lx0, ly0, SQ_Z - 0.1, lx1, y0 + 0.05, lz, WHITE, 0, top=WHITE_W, skip=('bottom', 2))
    n = 5
    for k in range(n):  # steps down east along the wall
        sx0 = lx1 + k * 0.5
        p.box(sx0, ly0 + 0.15, SQ_Z - 0.1, sx0 + 0.5, y0 + 0.05, lz - (k + 1) * lz_step(lz, n),
              WHITE_W, 0, skip=('bottom', 2, 3) if k else ('bottom', 2))
    # Brick-bordered arched green door by the little landing.
    for radius, y, colour in ((0.90, y0 - 0.09, TILE), (0.69, y0 - 0.12, SHUTTER)):
        arch = [(81.2 - radius, y, lz), (81.2 + radius, y, lz)]
        arch += [(81.2 + radius * math.cos(a), y, lz + 1.87 + radius * math.sin(a))
                 for a in np.linspace(0, math.pi, 9)]
        p.face(p.verts(arch), colour)
    rz = 0.95  # railing height
    p.beam((lx0, ly0 + 0.05, lz + rz), (lx1, ly0 + 0.05, lz + rz), 0.06, IRON, 0)
    p.beam((lx1, ly0 + 0.2, lz + rz), (lx1 + n * 0.5, ly0 + 0.2, SQ_Z + rz), 0.06, IRON, 0)
    for px, py, pz in ((lx0, ly0 + 0.05, lz), (lx1, ly0 + 0.12, lz), (lx1 + n * 0.5, ly0 + 0.2, SQ_Z)):
        p.beam((px, py, pz), (px, py, pz + rz), 0.14, IRON, 0, caps=False)
    for px in np.linspace(lx0 + 0.45, lx1 - 0.45, 5):
        p.beam((px, ly0 + 0.07, lz + 0.12), (px + 0.27, ly0 + 0.07, lz + 0.85), 0.12, IRON)
        p.beam((px + 0.27, ly0 + 0.07, lz + 0.12), (px, ly0 + 0.07, lz + 0.85), 0.12, IRON)
    p.ngon(lx0 + 0.6, ly0 + 0.6, 0.25, 5, lz, lz + 0.5, TILE, 0, r1=0.3)          # pot
    p.ngon(lx0 + 0.6, ly0 + 0.6, 0.55, 5, lz + 0.5, lz + 1.4, GREEN, 0, r1=0.1)   # palm
    # wall lantern by the door
    p.box(82.35, y0 - 0.35, lz + 1.7, 82.65, y0 - 0.05, lz + 2.15, (1, 1, 1), 2, skip=())
    return p, [(82.5, y0 - 0.5, lz + 1.6)]


def lz_step(lz, n):
    return (lz - SQ_Z) / n


def deck(scene):
    """Parking terrace and ramp, stone wall on the road, white balustrade (IMG_1470)."""
    p = Part('Piazza | terrazza e rampa', 'Viabilita', [STONE, MASONRY, CALCE])
    ys_n = [35.2, 38.0, 41.0, RAMP_FLAT, 48.0, 52.0, 56.0, 60.0, 64.0, DECK_N]
    ys_s = [RAMP_S, 15.0, 20.0, 25.0, 30.0, 35.2]

    def strip(ys, xw):
        """Top grid from x = xw(y) to the road edge; east wall on the road."""
        cols = 3
        rows = []
        for y in ys:
            xa, xb = xw(y), road_x(y)
            z = deck_z(y)
            rows.append(p.verts([(xa + (xb - xa) * c / cols, y, z) for c in range(cols + 1)]))
        for a, b in zip(rows[:-1], rows[1:]):
            for c in range(cols):
                p.face((a[c], a[c + 1], b[c + 1], b[c]), DECK, 0)
        # east face (stone) and west face
        for y0, y1 in zip(ys[:-1], ys[1:]):
            for xf, east in ((road_x, True), (xw, False)):
                q = [(xf(y0), y0, 14.0), (xf(y1), y1, 14.0), (xf(y1), y1, deck_z(y1)), (xf(y0), y0, deck_z(y0))]
                idx = p.verts(q)
                p.face(idx if east else idx[::-1], WALL if east else WHITE, 1 if east else 2)
        return rows

    strip(ys_s, lambda y: 85.3)
    rows = strip(ys_n, lambda y: 92.0)
    # north end wall and south end step
    for y, north in ((DECK_N, True), (RAMP_S, False)):
        xa = 92.0 if north else 85.3
        q = [(xa, y, 14.0), (road_x(y), y, 14.0), (road_x(y), y, deck_z(y)), (xa, y, deck_z(y))]
        idx = p.verts(q)
        p.face(idx[::-1] if north else idx, WALL, 1)
    # garage doors in the stone wall (IMG_1470)
    for gy in (24.0, 38.0, 58.5):
        x = road_x(gy) + 0.08
        zr = float(np.interp(gy, [10.5, 65.2], [15.3, 16.54]))
        p.quad_x(x, gy - 1.2, gy + 1.2, zr, zr + 2.5, (0.20, 0.19, 0.18), 2)
    # white balustrade: plinth, rail and balusters along the road edge, then the north end
    ys_all = ys_s[:-1] + ys_n
    path = [(road_x(y) - 0.2, y) for y in ys_all]
    path += [(92.3, DECK_N - 0.2)]
    nb = 0
    for (xa, ya), (xb, yb) in zip(path[:-1], path[1:]):
        za, zb = deck_z(ya), deck_z(yb)
        if (xa, ya) == path[-2]:
            za = zb = TERR_Z
        d = Vector((xb - xa, yb - ya, 0))
        L = d.length
        nrm = Vector((-d.y, d.x, 0)).normalized() * 0.19
        for z0, z1, col in ((0.0, 0.2, WHITE), (0.84, 1.0, WHITE_W)):
            pa, pb = Vector((xa, ya, za)), Vector((xb, yb, zb))
            q = [pa - nrm, pb - nrm, pb + nrm, pa + nrm]
            low = p.verts([v + Vector((0, 0, z0)) for v in q])
            top = p.verts([v + Vector((0, 0, z1)) for v in q])
            p.face(top, col, 2)
            for i in range(4):
                j = (i + 1) % 4
                p.face((low[i], low[j], top[j], top[i]), col, 2)
            if z0 > 0:
                p.face(low[::-1], col, 2)
        k = max(1, int(L / 0.73))
        for i in range(k):
            t = (i + 0.5) / k
            bx, by, bz = xa + (xb - xa) * t, ya + (yb - ya) * t, za + (zb - za) * t
            p.ngon(bx, by, 0.14, 3, bz + 0.2, bz + 0.84, WHITE, 2, r1=0.105, rot=0.3,
                   skip=('bottom', 'top'))
            nb += 1
    return p, nb


def vehicles(scene):
    p = Part('Piazza | auto e scooter', 'Vita sul lungomare', [CALCE])
    z = TERR_Z
    cars = [(55.6, (0.85, 0.85, 0.83)), (60.0, (0.30, 0.32, 0.36)), (64.4, (0.06, 0.12, 0.30))]
    for cy, col in cars:  # parked along the house, nose north
        cx = 93.6
        p.box(cx - 0.88, cy - 2.0, z + 0.2, cx + 0.88, cy + 2.0, z + 0.85, col, 0)
        p.box(cx - 0.78, cy - 1.0, z + 0.85, cx + 0.78, cy + 1.1, z + 1.4, (0.08, 0.10, 0.12), 0, top=col)
    for k, col in enumerate(((0.55, 0.05, 0.04), (0.05, 0.05, 0.06), (0.80, 0.80, 0.78), (0.10, 0.20, 0.35))):
        cy = 66.0
        cx = 92.7 + k * 0.82
        for y in (cy - 0.62, cy + 0.62):
            rings = [p.verts((x, y + 0.25 * math.cos(a), z + 0.26 + 0.25 * math.sin(a))
                             for a in np.arange(7) * 2 * math.pi / 7)
                     for x in (cx - 0.085, cx + 0.085)]
            a, b = rings
            p.face(a[::-1], IRON)
            p.face(b, IRON)
            for i in range(7):
                j = (i + 1) % 7
                p.face((a[i], a[j], b[j], b[i]), IRON)
        p.box(cx - 0.25, cy - 0.85, z + 0.28, cx + 0.25, cy - 0.08, z + 0.8, col)
        p.box(cx - 0.29, cy - 0.76, z + 0.76, cx + 0.29, cy - 0.21, z + 0.9, IRON)
        p.box(cx - 0.19, cy - 0.35, z + 0.29, cx + 0.19, cy + 0.51, z + 0.45, col)
        p.beam((cx, cy + 0.45, z + 0.4), (cx, cy + 0.56, z + 1.06), 0.34, col)
        p.beam((cx - 0.31, cy + 0.57, z + 1.11), (cx + 0.31, cy + 0.57, z + 1.11), 0.14, IRON)
        p.box(cx - 0.105, cy + 0.68, z + 0.92, cx + 0.105, cy + 0.80, z + 1.09, CREAM_L)
    # one more on the flat strip in front of the annex (user-3)
    cy, col = 46.0, (0.70, 0.12, 0.10)
    cx = road_x(cy) - 1.5
    p.box(cx - 0.88, cy - 2.0, z + 0.2, cx + 0.88, cy + 2.0, z + 0.85, col, 0)
    p.box(cx - 0.78, cy - 1.0, z + 0.85, cx + 0.78, cy + 1.1, z + 1.4, (0.08, 0.10, 0.12), 0, top=col)
    return p


def add_light(name, loc, energy, color, radius):
    coll = bpy.data.collections.get(EVENING)
    li = bpy.data.lights.new(name, 'POINT')
    li.energy = energy
    li.color = color
    li.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, li)
    ob.location = loc
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def build_piazza(context):
    scene = context.scene
    removed, lowered = clear_ground()
    made = {}
    report = {'removed_tris': removed, 'relief_lowered': lowered, 'objects': {}}
    report['tower_base_tris'] = tower_base()
    # Remove the long ridge of the original facciata cover from behind the new pediment.
    cover = bpy.data.objects.get('Facciata')
    if cover is not None:
        for v in cover.data.vertices:
            v.co.z = min(v.co.z, 45.125)
    parts = [square(scene), stair(scene), annex_and_blocks(scene), vehicles(scene)]
    posts = []
    for nm, y in (('Piazza | lampione sud', LAMP_Y[0]), ('Piazza | lampione nord', LAMP_Y[1])):
        pp, lights = lamp_post(nm, LAMP_X, y)
        parts.append(pp)
        posts.append(lights)
    fp, globes = facade(scene)
    hp, door_light = house(scene)
    dp, n_balusters = deck(scene)
    parts += [fp, hp, dp]
    for p in parts:
        ob = p.build(scene)
        if any(bpy.data.materials[m].name == LAMP for m in p.mats):
            ob.color = LAMP_WARM + (1.0,)
        if p.name == 'Piazza | casa bianca':
            ob['style_final'] = True
        made[ob.name] = p.coll
        report['objects'][ob.name] = {'collection': p.coll, 'triangles': p.tris()}
    # night: one point per lantern (three per post), one per globe, one at the house door
    n = 0
    for side, lights in zip(('sud', 'nord'), posts):
        for k, loc in enumerate(lights):
            add_light(f'Piazza | luce lampione {side} {k}', loc, 60.0, (1.0, 0.72, 0.40), 0.15)
            n += 1
    for k, loc in enumerate(globes):
        add_light(f'Piazza | luce globo {k}', loc, 30.0, (1.0, 0.84, 0.62), 0.12)
        n += 1
    add_light('Piazza | luce porta', door_light[0], 12.0, (1.0, 0.78, 0.5), 0.1)
    report['lights'] = n + 1
    report['balusters'] = n_balusters
    report['added_tris'] = sum(v['triangles'] for v in report['objects'].values()) + report['tower_base_tris']
    report['removed_total'] = sum(removed.values())
    print('[piazza]', report, flush=True)
    build_piazza.report = report
    return made
