"""T6 rocks joined to the bastion, concrete platform, boulder spit, east boulder groups."""
import math
import bmesh
import bpy
from mathutils import Vector

import gk
import lkit
from meshkit import Part


def run():
    coll = gk.coll()
    rg = gk.rng('rocks')
    shore = bpy.data.objects['shore']
    rockm = gk.mat('gaku_rock', (0.72, 0.7, 0.66))
    conc = gk.mat('gaku_concrete', (0.8, 0.8, 0.78))
    metal = gk.mat('gaku_metal', (0.5, 0.5, 0.52))
    bed = gk.mat('gaku_sunbed', (0.9, 0.9, 0.88))

    # --- deletions in shore: old blocks inside the platform footprint, and the regular row east of x 85
    def in_platform(n, mn, mx):
        cx, cy = (mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2
        return 30 <= n <= 45 and 68.0 < cx < 84.5 and -28.5 < cy < -14.0 and mx[2] < 6
    gk.delete_islands(shore, in_platform, 'platform blocks')

    def east_row(n, mn, mx):
        return 30 <= n <= 45 and mn[0] > 84.0 and mx[0] < 106 and -20 < mn[1] and mx[1] < -5 and mx[2] < 6
    gk.delete_islands(shore, east_row, 'east row of equal blocks')
    # the big rounded rock mass 14-25 m in front of niches 2-3: it hid niches 1-2 from the sea. Removed here; a low faceted
    # group (2-3 m) is built further south-west below.
    def front_mass(n, mn, mx):
        cx, cy = (mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2
        return 30 <= n <= 50 and 49.0 < cx < 71.0 and -39.0 < cy < -21.0 and mx[2] < 9.0 and mn[1] > -40.0
    gk.delete_islands(shore, front_mass, 'front rock mass')
    gk.forget('shore')

    # --- rocks joining the big rock mass to the bastion (niches 2 and 3)
    bm = bmesh.new()
    join = [  # centre x,y, crest z, rx, ry
        (56.5, -19.0, 5.8, 5.0, 4.2),
        (62.5, -18.0, 5.4, 5.2, 4.4),
        (67.5, -19.0, 4.4, 3.8, 3.6),
        (60.0, -12.0, 5.0, 4.6, 3.6),     # inside niche 2 mouth
        (54.8, -10.8, 4.0, 3.8, 3.2),     # niche 2, west side
        (65.8, -14.2, 4.4, 4.2, 3.2),     # niche 3 mouth
        (52.5, -16.5, 3.2, 3.4, 3.4),
        (60.5, -22.5, 6.0, 4.6, 3.6),     # ties down to the big mass
        (57.0, -15.5, 4.2, 4.0, 3.2),
        (63.5, -13.0, 3.6, 3.4, 2.6),
        (70.0, -15.0, 2.6, 3.6, 2.2),     # wall foot beside the platform
        (51.0, -9.5, 2.8, 3.0, 2.6),
    ]
    for x, y, crest, rx, ry in join:
        crest = min(crest, 2.8)               # low heaps at the niche feet, niches stay open
        rz = max(2.0, (crest + 1.5) / 2)
        lkit.add_rock(bm, (x, y, crest - rz), (rx, ry, rz), rg, n=14, bottom=-1.5)
    lkit.bm_to_obj(bm, 'gk_rocks_join', coll, [rockm])

    # --- low faceted group south-west of the niches (crest 1.6-2.8 m), where the big mass stood
    bm = bmesh.new()
    nlow = 0
    for k in range(16):
        x = rg.uniform(45.0, 63.0); y = rg.uniform(-37.0, -26.0)
        crest = rg.uniform(1.6, 2.8)
        rx = rg.uniform(2.2, 4.2); ry = rg.uniform(1.8, 3.4)
        rz = (crest + 1.8) / 2
        lkit.add_rock(bm, (x, y, crest - rz), (rx, ry, rz), rg, n=16, bottom=-1.8)
        nlow += 1
    lkit.bm_to_obj(bm, 'gk_rocks_front', coll, [rockm])
    gk.log('rocks: front group', nlow, 'low rocks, crest <= 2.8')

    # --- spit: 12 boulders from (53,-32) to (38,-42)
    bm = bmesh.new()
    A = Vector((53, -32)); B = Vector((38, -42))
    d = (B - A); L = d.length; d.normalize(); nrm = Vector((-d.y, d.x))
    N = 12
    for i in range(N):
        t = (i + rg.uniform(-0.2, 0.2)) / (N - 1)
        t = max(0.0, min(1.0, t))
        p = A + d * (L * t) + nrm * rg.uniform(-1.1, 1.1)
        r = rg.uniform(0.95, 1.6) * (1.0 - 0.1 * t)
        gz = gk.ground_z(p.x, p.y, names=('shore', 'terrain'), default=0.0)
        crest = rg.uniform(0.8, 2.2)
        crest = max(crest, min(gz, 2.0) + 0.5) if gz is not None else crest
        rz = max(1.0, (crest + 1.6) / 2)
        lkit.add_rock(bm, (p.x, p.y, crest - rz), (r * 1.1, r * 1.0, rz), rg, n=12, bottom=-1.6)
    lkit.bm_to_obj(bm, 'gk_spit', coll, [rockm])

    # --- east of x 85: 7 boulders in 3 irregular groups at the wall foot
    bm = bmesh.new()
    groups = [((88.0, -11.0), 3), ((95.5, -7.8), 3), ((101.5, -5.0), 1)]
    for (gx, gy), k in groups:
        for j in range(k):
            px, py = gx + rg.uniform(-1.8, 1.8), gy + rg.uniform(-1.4, 1.0)
            r = rg.uniform(1.0, 1.9)
            crest = rg.uniform(1.0, 2.4)
            rz = (crest + 1.6) / 2
            lkit.add_rock(bm, (px, py, crest - rz), (r * 1.2, r, rz), rg, n=12, bottom=-1.6)
    lkit.bm_to_obj(bm, 'gk_rocks_east', coll, [rockm])

    # --- platform
    P = Part()
    x0, x1, y0, y1 = 69.0, 83.0, -27.0, -15.0
    ztop, zbot = 1.6, -1.0
    P.box(x0, y0, zbot, x1, y1, ztop, 0)
    # sunbeds (6): seat + tilted back, two rows
    k = 0
    for row, yy in enumerate((-19.0, -22.8)):
        for xx in (72.0, 76.0, 80.0):
            sx, sy = xx, yy
            P.box(sx - 0.35, sy - 0.8, ztop + 0.18, sx + 0.35, sy + 0.45, ztop + 0.36, 2)
            lkit.tilted_slab(P, (sx, sy + 0.45, ztop + 0.36), (sx, sy + 1.15, ztop + 0.8), 0.7, 0.1, None, 2)
            k += 1
    # rail along the sea side (south edge, y = y0) with a gap at the ladder, and the east edge
    def rail(ax, ay, bx, by):
        L = math.hypot(bx - ax, by - ay); u = ((bx - ax) / L, (by - ay) / L)
        m = max(2, int(L // 2.0) + 1)
        for i in range(m + 1):
            px, py = ax + (bx - ax) * i / m, ay + (by - ay) * i / m
            P.box(px - 0.04, py - 0.04, ztop, px + 0.04, py + 0.04, ztop + 1.0, 1)
        P.obox(((ax + bx) / 2, (ay + by) / 2), u, L, 0.05, ztop + 0.95, ztop + 1.0, 1)
        P.obox(((ax + bx) / 2, (ay + by) / 2), u, L, 0.04, ztop + 0.5, ztop + 0.54, 1)
    rail(x0 + 0.1, y0 + 0.15, x1 - 1.8, y0 + 0.15)
    rail(x1 - 0.15, y0 + 1.6, x1 - 0.15, y1 - 0.3)
    # ladder at (83,-26): two stiles and rungs from z 1.6+0.9 down to -1.0, on the east face
    for yy in (-26.3, -25.7):
        P.box(x1 + 0.05, yy - 0.025, -1.0, x1 + 0.1, yy + 0.025, ztop + 0.9, 1)
    z = -0.8
    while z < ztop + 0.8:
        P.box(x1 + 0.05, -26.3, z, x1 + 0.1, -25.7, z + 0.04, 1)
        z += 0.3
    # three steps up to the rock on the west side (centre y -21)
    for i in range(3):
        P.box(x0 - 0.45 * (i + 1), -22.5, ztop, x0 - 0.45 * i + 0.01, -19.5, ztop + 0.35 * (i + 1), 0)
    P.to_object('gk_platform', coll, [conc, metal, bed])
    gz = gk.ground_z(76, -21, names=('shore',), default=None)
    gk.log(f'platform: top z {ztop}, sand/terrain below at centre: {gz}')
    anchor_rock(coll, rg, rockm)


# Round 1 (realism-sheet.md section 5): the pale rock in front of the pier between bastion arches 1 and 2,
# with the rusty anchor standing on it. Owner's photos _CNR2096, _CNR2172.
ANCHOR_AT = (49.0, -10.4)         # plan point, 4.1 m out from the face of the pier (49, -6.3); the rock leans on it
ANCHOR_SCALE = 2.5                # round 2: drawn 2.5 times life size so it reads in K1 (shank 5.4 m, about 32 px tall there)


def _beam(P, a, b, t, mat=0):
    """Square bar of side t between 3D points a and b."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    ref = Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))
    e1 = d.cross(ref).normalized() * (t / 2); e2 = d.cross(e1).normalized() * (t / 2)
    s = P.add([tuple(q + sa * e1 + sb * e2) for q in (a, b) for sa, sb in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        P.face([s + i for i in q], mat)


def anchor_rock(coll, rg, rockm):
    ax, ay = ANCHOR_AT
    # the rock: one tall pale outcrop (crest 6.6) with two lower shoulders; the niches behind stay open
    bm = bmesh.new()
    for dx, dy, crest, rx, ry in ((0.0, 0.0, 6.6, 2.7, 2.3), (-2.2, -1.2, 4.6, 2.4, 2.0), (2.0, -1.6, 4.2, 2.2, 1.9), (0.6, 1.6, 5.4, 2.0, 1.6)):
        rz = (crest - 1.0) / 2
        lkit.add_rock(bm, (ax + dx, ay + dy, crest - rz), (rx, ry, rz), rg, n=16, bottom=1.0)
    lkit.bm_to_obj(bm, 'gk_anchor_rock', coll, [rockm])
    # the anchor: old pattern, upright, crown down, arms spread east-west (the plane K1-K3 look at)
    rust = gk.mat('gaku_anchor_rust', (0.71, 0.33, 0.23))
    k = ANCHOR_SCALE
    z0 = 6.3                                             # crown sits 0.3 into the rock
    P = Part()
    t = 0.28 * k                                         # round 2: heavier bars, wider arms and palms, so the shape holds at K1 size
    top = z0 + 2.15 * k
    _beam(P, (ax, ay, z0), (ax, ay, top), t)                                  # shank
    _beam(P, (ax, ay - 0.55 * k, top - 0.3 * k), (ax, ay + 0.55 * k, top - 0.3 * k), t * 0.8)   # stock, square to the arms
    r = 0.24 * k                                                             # ring on top
    ring = [(ax + r * math.cos(math.radians(45 * i)), ay, top + r * 0.9 + r * math.sin(math.radians(45 * i))) for i in range(8)]
    for i in range(8):
        _beam(P, ring[i], ring[(i + 1) % 8], t * 0.5)
    for sgn in (-1, 1):                                                      # arms curving up from the crown
        pts = [(ax, ay, z0 + 0.02), (ax + sgn * 0.42 * k, ay, z0 + 0.06 * k), (ax + sgn * 0.8 * k, ay, z0 + 0.28 * k), (ax + sgn * 1.02 * k, ay, z0 + 0.62 * k)]
        for a, b in zip(pts, pts[1:]):
            _beam(P, a, b, t)
        fx, fz = ax + sgn * 1.02 * k, z0 + 0.62 * k                          # fluke: flat triangular palm
        s = P.add([(fx - sgn * 0.4 * k, ay - 0.1, fz - 0.2 * k), (fx + sgn * 0.08 * k, ay - 0.1, fz + 0.45 * k), (fx + sgn * 0.3 * k, ay - 0.1, fz - 0.3 * k),
                   (fx - sgn * 0.4 * k, ay + 0.1, fz - 0.2 * k), (fx + sgn * 0.08 * k, ay + 0.1, fz + 0.45 * k), (fx + sgn * 0.3 * k, ay + 0.1, fz - 0.3 * k)])
        for q in ((0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)):
            P.face([s + i for i in q])
    P.to_object('gk_anchor', coll, [rust])
    gk.log(f'R1 anchor: at ({ax}, {ay}), rock crest 6.6, anchor z {z0}-{top + 2 * r:.1f} (x{k} life)')
