"""T7 left side: cliff, grottoes, white houses H1-H7, terraces, chapel Santa Maria del Bando.

Uses work-order coordinates only (line C, road polylines); independent of t_shore / t_roads.
"""
import math
import bmesh
import bpy
import numpy as np
from mathutils import Vector

import gk
import lkit
from meshkit import Part, arch_cutter, boolean_cut

# cliff-foot line C and its continuation (T4d, T5)
C_LINE = [(-89, -128), (-101, -137), (-126, -151), (-148, -155), (-166, -163), (-170, -172), (-172, -190), (-172, -240), (-173, -335)]
# road centrelines used only as the top edge of the cliff (lower road west part, then SS163 west)
ROAD_TOP = [(-82, -111, 11.0), (-96, -124, 13.0), (-112, -134, 15.5), (-128, -141, 18.0), (-145, -143, 18.5),
            (-163, -150, 19.0), (-178, -164, 19.5), (-181, -185, 20.0), (-181, -225, 20.0), (-181, -245, 20.0), (-182, -340, 20.0)]
SS163W = [(-75, -96, 16.0), (-88, -104, 16.5), (-100, -116, 17.0), (-112, -128, 17.5), (-128, -141, 18.0),
          (-145, -143, 18.5), (-163, -150, 19.0)]
BACK = 13.0         # cliff solid thickness inland (7 m let the 6 m deep grotto cutters come out of the back face)
ROAD_EDGE = 3.9     # centreline -> outer face of deck + parapet


def terr(x, y, d=None):
    z = gk.ground_z(x, y, names=('terrain',))
    return d if z is None else z


# ---------------------------------------------------------------- cliff
def build_cliff(coll):
    rg = gk.rng('cliff')
    C = gk.polyline_resample(C_LINE, 6.0)
    n = len(C)
    xy = [(p.x, p.y) for p in C]
    # seaward normal = left of travel
    seaw = []
    for i in range(n):
        a = xy[max(0, i - 1)]; b = xy[min(n - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1
        seaw.append((-dy / L, dx / L))
    # top edge from the road
    top = []; foot = []; angs = []
    for i in range(n):
        B = xy[i]; s = seaw[i]
        d, R, _ = lkit.poly_nearest(B, ROAD_TOP)
        inl = (-s[0], -s[1])
        run = max(d - ROAD_EDGE, 1.5)
        topz = R[2] - 0.3
        h = topz + 2.0
        # keep slope >= 70 deg where possible: pull the foot inland up to 1.5 m
        need = h / math.tan(math.radians(72))
        shift = min(1.5, max(0.0, run - need))
        Bf = (B[0] + inl[0] * shift, B[1] + inl[1] * shift)
        run2 = run - shift
        T = (B[0] + inl[0] * (run), B[1] + inl[1] * (run))
        top.append((T[0], T[1], topz)); foot.append(Bf)
        angs.append(math.degrees(math.atan2(h, run2)))
    # smooth top xy lightly
    for _ in range(2):
        nt = []
        for i in range(n):
            a = top[max(0, i - 1)]; b = top[i]; c = top[min(n - 1, i + 1)]
            nt.append(((a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4, b[2]))
        top = nt
    gk.log(f'cliff: {n} stations, slope deg min {min(angs):.0f} mean {sum(angs)/n:.0f}')

    # rows: 0 = below water, 1 = foot at z -2, middle rows, last = top
    verts = []; grid = []
    for i in range(n):
        s = seaw[i]; col = []
        F = foot[i]; T = top[i]
        h = T[2] + 2.0
        mid = max(2, int(round(h / 5.0)))
        col.append((F[0] + s[0] * 0.5, F[1] + s[1] * 0.5, -3.5))
        tg0 = rg.uniform(-1.2, 1.2)
        col.append((F[0] - s[1] * tg0 + s[0] * rg.uniform(0.0, 0.8), F[1] + s[0] * tg0 + s[1] * rg.uniform(0.0, 0.8), -2.0))
        for k in range(1, mid):
            t = k / mid
            amp = 1.5
            d = rg.choice((-1, 1)) * rg.uniform(0.6, 1.0) * amp
            tg = rg.uniform(-1.8, 1.8)
            x = F[0] + (T[0] - F[0]) * t + s[0] * d - s[1] * tg
            y = F[1] + (T[1] - F[1]) * t + s[1] * d + s[0] * tg
            z = -2.0 + h * t + rg.uniform(-1.0, 1.0)
            col.append((x, y, z))
        col.append((T[0], T[1], T[2]))
        grid.append(col)
    # equalise row counts is not needed: columns may differ -> pad by repeating nothing; use per-column rows
    # to keep a clean grid, resample every column to the max row count
    R = max(len(c) for c in grid)
    for i, col in enumerate(grid):
        while len(col) < R:
            # split the largest gap
            gi = max(range(len(col) - 1), key=lambda j: col[j + 1][2] - col[j][2])
            a, b = col[gi], col[gi + 1]
            col.insert(gi + 1, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2))
    bm = bmesh.new()
    F = [[bm.verts.new(grid[i][r]) for r in range(R)] for i in range(n)]
    Bk = []
    for i in range(n):
        s = seaw[i]; col = []
        for r in range(R):
            x, y, z = grid[i][r]
            col.append(bm.verts.new((x - s[0] * BACK, y - s[1] * BACK, z)))
        Bk.append(col)
    for i in range(n - 1):
        for r in range(R - 1):
            bm.faces.new((F[i][r], F[i + 1][r], F[i + 1][r + 1], F[i][r + 1]))
            bm.faces.new((Bk[i][r], Bk[i][r + 1], Bk[i + 1][r + 1], Bk[i + 1][r]))
        bm.faces.new((F[i][R - 1], F[i + 1][R - 1], Bk[i + 1][R - 1], Bk[i][R - 1]))
        bm.faces.new((F[i][0], Bk[i][0], Bk[i + 1][0], F[i + 1][0]))
    for i in (0, n - 1):
        for r in range(R - 1):
            bm.faces.new((F[i][r], F[i][r + 1], Bk[i][r + 1], Bk[i][r]))
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='ALTERNATE')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mats = [gk.mat('gaku_cliff_rock', (0.8, 0.78, 0.74)), gk.mat('gaku_grotto_dark', (0.12, 0.12, 0.13))]
    ob = lkit.bm_to_obj(bm, 'gk_cliff_w', coll, mats)
    # delete terrain faces inside the band top edge .. foot
    poly = [(p[0], p[1]) for p in top] + [(foot[i][0] + seaw[i][0] * 0.6, foot[i][1] + seaw[i][1] * 0.6) for i in reversed(range(n))]
    xs = [p[0] for p in poly]; ys = [p[1] for p in poly]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    terrain = bpy.data.objects['terrain']
    poly2 = [(p[0], p[1]) for p in top] + [(foot[i][0] + seaw[i][0] * 10.0, foot[i][1] + seaw[i][1] * 10.0) for i in reversed(range(n))]
    gk.delete_faces(terrain, lambda c, nrm: x0 - 12 < c.x < x1 + 12 and y0 - 12 < c.y < y1 + 12 and
                    (lkit.pip(c.x, c.y, poly) or (c.z > -0.5 and lkit.pip(c.x, c.y, poly2))), 'cliff band')
    # south of y -195 the old headland still stood in the sea in front of the new cliff (a lump at z 9, 12 m out)
    gk.delete_faces(terrain, lambda c, nrm: -171.5 < c.x < -100.0 and c.y < -195.0 and c.z > -0.5, 'old headland seaward of the cliff')
    gk.forget('terrain')
    # grottoes
    cutters = []; boxes = []
    for gx, gy, hw in ((-113, -144, 5.6), (-140, -154, 4.8), (-169, -181, 5.4)):
        d, Q, tan = lkit.poly_nearest((gx, gy), [(p.x, p.y, 0) for p in C])
        # nearest station for normal
        j = min(range(n), key=lambda k: (xy[k][0] - Q[0]) ** 2 + (xy[k][1] - Q[1]) ** 2)
        s = seaw[j]
        cx, cy = foot[j][0] - s[0] * 1.0, foot[j][1] - s[1] * 1.0     # 1 m inland of foot
        u = (-s[1], s[0])
        cut = arch_cutter((cx, cy), u, hw, 2.0, -2.0, 6.0, n=12, name='grotto')
        cutters.append(cut)
        boxes.append((cx, cy, hw))
        gk.log(f'grotto at ({cx:.1f},{cy:.1f}) width {2*hw:.1f} crown z {2.0+hw:.1f}')
    boolean_cut(ob, cutters, coll)
    me = ob.data
    for m in (ob.data.materials[:] if me.materials else []):
        pass
    if len(me.materials) < 2:
        me.materials.clear()
        for m in mats:
            me.materials.append(m)
    dark = 0
    for pgn in me.polygons:
        c = pgn.center
        for cx, cy, hw in boxes:
            if abs(c.x - cx) < hw + 6.5 and abs(c.y - cy) < hw + 6.5 and c.z < 5.2 and c.z > -2.1:
                # inside the cutter volume? distance along face tangent ~ hw and depth <= 4.1
                # test with ground-plane distance to the cut centre line
                pass
        pgn.material_index = 0
    # dark = faces whose centre lies within an 'arch box' around each grotto centre line
    for cx, cy, hw in boxes:
        j = min(range(n), key=lambda k: (foot[k][0] - cx) ** 2 + (foot[k][1] - cy) ** 2)
        s = seaw[j]; u = (-s[1], s[0])
        for pgn in me.polygons:
            c = pgn.center
            du = (c.x - cx) * u[0] + (c.y - cy) * u[1]
            dn = (c.x - cx) * s[0] + (c.y - cy) * s[1]
            if abs(du) <= hw + 0.05 and -6.05 <= dn <= 6.05 and -2.05 <= c.z <= 2.0 + hw + 0.05:
                if -6.05 <= dn <= 0.15 or abs(du) >= hw - 0.1:
                    pgn.material_index = 1; dark += 1
    gk.log(f'cliff: dark grotto faces {dark}; final faces {len(me.polygons)}')
    # final hero: the 6 m stations gave rock faces of 30 m2 that read as coarse wedges in the full-bleed frame.
    # Every face is split in 9, the rock surface relaxed and given a small grain; grotto faces, the waterline row
    # and the top (road) edge stay where they are.
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='ALTERNATE')
    bm.normal_update()
    pin = set()
    for f in bm.faces:
        if f.material_index == 1 or f.normal.z > 0.8 or f.normal.z < -0.8:
            pin.update(v.index for v in f.verts)
    free = [v for v in bm.verts if v.index not in pin and v.co.z > -1.9]
    for _ in range(3):
        bmesh.ops.smooth_vert(bm, verts=free, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    for v in free:
        v.co += v.normal * rg.uniform(-0.3, 0.3)
    bm.to_mesh(me); bm.free(); me.update()
    gk.log(f'cliff: refined to {len(me.polygons)} faces, {len(free)} free verts')
    return ob, top, foot


# ---------------------------------------------------------------- houses
HOUSES = [  # id, centre, (long, deep), height
    ('H1', (-86, -92), (11, 9), 13),
    ('H2', (-96, -102), (12, 9), 16),
    ('H3', (-106, -113), (10, 8), 10),
    ('H4', (-117, -123), (11, 9), 13),
    ('H5', (-96, -88), (10, 8), 10),
    ('H6', (-107, -99), (12, 9), 13),
    ('H7', (-118, -110), (9, 8), 10),
]


def place_houses():
    placed = []
    for hid, c, (L, D), H in HOUSES:
        d, R, tan = lkit.poly_nearest(c, SS163W)
        u = tan
        n = (-u[1], u[0])
        if (c[0] - R[0]) * n[0] + (c[1] - R[1]) * n[1] < 0:
            n = (-n[0], -n[1])      # uphill
        cx, cy = c
        row2 = hid in ('H5', 'H6', 'H7')
        for _ in range(60):
            corners = [(cx + a * L / 2 * u[0] + b * D / 2 * n[0], cy + a * L / 2 * u[1] + b * D / 2 * n[1])
                       for a in (-1, 1) for b in (-1, 1)]
            dmin = min(lkit.poly_nearest(p, SS163W)[0] for p in corners)
            ok = dmin >= 4.7
            if ok and row2:
                for q in placed:
                    if q['id'] in ('H5', 'H6', 'H7'):
                        continue
                    # centre distance in q's frame vs half sizes + 3 m gap
                    dx, dy = cx - q['c'][0], cy - q['c'][1]
                    a = dx * q['u'][0] + dy * q['u'][1]; b = dx * q['n'][0] + dy * q['n'][1]
                    if abs(a) < q['L'] / 2 + L / 2 + 1 and abs(b) < q['D'] / 2 + D / 2 + 3:
                        ok = False
            if ok:
                break
            cx += n[0] * 0.6; cy += n[1] * 0.6
        placed.append(dict(id=hid, c=(cx, cy), u=u, n=n, L=L, D=D, H=H))
        gk.log(f'{hid} placed ({cx:.1f},{cy:.1f}) shift {math.hypot(cx-c[0], cy-c[1]):.1f} m')
    return placed


def build_houses(coll, houses):
    white = gk.mat('gaku_white_house', (0.93, 0.92, 0.9))
    wnd = gk.mat('gaku_window', (0.2, 0.22, 0.25))
    tile = gk.mat('gaku_roof_tile', (0.7, 0.4, 0.3))
    P = Part(); P4 = Part()
    cut4 = []
    for h in houses:
        cx, cy = h['c']; u = h['u']; n = h['n']; L, D, H = h['L'], h['D'], h['H']
        pts = [(cx + a * L / 2 * u[0] + b * D / 2 * n[0], cy + a * L / 2 * u[1] + b * D / 2 * n[1])
               for a in (-1, 0, 1) for b in (-1, 0, 1)]
        gz = [terr(x, y, 10.0) for x, y in pts]
        z0 = min(gz) - 1.2
        # sea (road) side corners = b=-1
        zref = max(gz[0], gz[3], gz[6])
        roof = zref + H
        roof = max(roof, (gz[3] + gz[4] + gz[5]) / 3 + 4.0)
        h['z0'] = z0; h['roof'] = roof; h['zref'] = zref
        part = P4 if h['id'] == 'H4' else P
        part.obox((cx, cy), u, L, D, z0, roof, 0)
        # parapet 0.8 (not on hipped H2)
        t = 0.3
        if h['id'] != 'H2' and not h.get('hip'):
            for sgn in (-1, 1):
                part.obox((cx + n[0] * sgn * (D / 2 - t / 2), cy + n[1] * sgn * (D / 2 - t / 2)), u, L, t, roof, roof + 0.8, 0)
                part.obox((cx + u[0] * sgn * (L / 2 - t / 2), cy + u[1] * sgn * (L / 2 - t / 2)), u, t, D - 2 * t, roof, roof + 0.8, 0) \
                    if False else None
            for sgn in (-1, 1):
                ex, ey = cx + u[0] * sgn * (L / 2 - t / 2), cy + u[1] * sgn * (L / 2 - t / 2)
                part.obox((ex, ey), u, t, D, roof, roof + 0.8, 0)
        else:
            ov = 0.5; rh = 3.0
            hx, hy = L / 2 + ov, D / 2 + ov
            def pp(a, b, z): return (cx + a * u[0] + b * n[0], cy + a * u[1] + b * n[1], z)
            e = [pp(-hx, -hy, roof - 0.3), pp(hx, -hy, roof - 0.3), pp(hx, hy, roof - 0.3), pp(-hx, hy, roof - 0.3)]
            rg = [pp(-L / 2 + D / 2 - 0.5, 0, roof + rh), pp(L / 2 - D / 2 + 0.5, 0, roof + rh)]
            s = P.add(e + rg)
            P.face((s, s + 1, s + 5, s + 4), 2); P.face((s + 1, s + 2, s + 5), 2)
            P.face((s + 2, s + 3, s + 4, s + 5), 2); P.face((s + 3, s, s + 4), 2)
            P.face((s + 3, s + 2, s + 1, s), 2)
        # windows on the sea (road) facade, side -n
        floors = max(2, int(H // 3.2))
        nax = max(3, int(L // 2.5))
        sp = L / nax
        fz = zref + 0.6
        for fl in range(floors):
            zb = fz + fl * (H / floors) + 0.9
            if zb + 1.5 > roof - 0.3:
                break
            for k in range(nax):
                off = -L / 2 + sp * (k + 0.5)
                wx = cx + u[0] * off - n[0] * (D / 2 + 0.03); wy = cy + u[1] * off - n[1] * (D / 2 + 0.03)
                if fl == 0 and k == nax // 2:
                    P.obox((wx, wy), u, 1.2, 0.1, zb - 0.9, zb + 1.5, 1)      # door
                else:
                    P.obox((wx, wy), u, 0.95, 0.1, zb, zb + 1.5, 1)
        if h['id'] == 'H1':     # roof terrace: awning on posts + stair head
            for a in (-2.0, 2.0):
                for b in (-1.2, 1.2):
                    P.obox((cx + u[0] * a + n[0] * b, cy + u[1] * a + n[1] * b), u, 0.2, 0.2, roof, roof + 2.4, 0)
            P.obox((cx, cy), u, 5.2, 3.2, roof + 2.4, roof + 2.55, 0)
            P.obox((cx + u[0] * 3.6 + n[0] * 1.2, cy + u[1] * 3.6 + n[1] * 1.2), u, 2.0, 2.0, roof, roof + 2.4, 0)
        if h['id'] == 'H4':     # arched loggia on the top floor, sea side
            Fx, Fy = cx - n[0] * D / 2, cy - n[1] * D / 2
            for off in (-3.2, 0.0, 3.2):
                c0 = (Fx + u[0] * off + n[0] * 1.0, Fy + u[1] * off + n[1] * 1.0)
                cut4.append(arch_cutter(c0, u, 1.1, roof - 1.6, roof - 3.0, 1.5, n=10, name='loggia'))
    ob = P.to_object('gk_left_houses', coll, [white, wnd, tile])
    ob4 = P4.to_object('gk_left_H4', coll, [white, wnd, tile])
    boolean_cut(ob4, cut4, coll)
    gk.log('houses: ' + ', '.join(f"{h['id']} z0 {h['z0']:.1f} roof {h['roof']:.1f}" for h in houses))


# ---------------------------------------------------------------- west slope (final hero, left third of the frame)
# The full-bleed hero shows the slope west of the town (x -290..-130, y -175..5) that the paper sheet used to hide.
# It was a bare smooth hillside with boulders. In the photos that side is lemon terraces on dry-stone walls, a few
# plain white houses and pergolas. Positions are plausible, not surveyed.
WEST_HOUSES = [  # id, centre, (long, deep), height, hipped tile roof
    ('W1', (-188, -96), (10, 7), 7.0, False),
    ('W2', (-214, -72), (9, 7), 9.5, True),
    ('W3', (-176, -52), (11, 7), 7.0, False),
    ('W4', (-236, -112), (8, 6), 6.5, False),
    ('W5', (-203, -30), (9, 7), 9.5, False),
    ('W6', (-252, -58), (8, 6), 6.5, False),
]
WEST_BOX = (-290.0, -128.0, -175.0, 5.0)        # x0, x1, y0, y1
WEST_LEVELS = list(range(26, 140, 6))           # one wall every 6 m of height


def uphill(x, y):
    g = (terr(x + 3, y, 0.0) - terr(x - 3, y, 0.0), terr(x, y + 3, 0.0) - terr(x, y - 3, 0.0))
    L = math.hypot(*g) or 1.0
    return (g[0] / L, g[1] / L), L / 6.0


def place_west_houses():
    out = []
    for hid, c, (L, D), H, hip in WEST_HOUSES:
        n, slope = uphill(*c)
        u = (-n[1], n[0])
        out.append(dict(id=hid, c=c, u=u, n=n, L=L, D=D, H=H, hip=hip))
        gk.log(f'{hid} west slope house at {c}, ground {terr(c[0], c[1], 0):.1f}, slope {slope:.2f}')
    return out


def smooth_slope(x, y, n):
    """True where the hillside is one plain slope (no carved terrace steps, no boulder) and not a cliff."""
    zs = [terr(x + n[0] * t, y + n[1] * t, None) for t in (-4.0, -2.0, 0.0, 2.0, 4.0)]
    if any(z is None for z in zs):
        return False
    g = (zs[4] - zs[0]) / 8.0
    if not 0.18 < g < 1.1:
        return False
    return max(abs(zs[k] - (zs[0] + g * 2.0 * k)) for k in range(5)) < 0.6


# ---------------------------------------------------------------- terraces
def build_terraces(coll, houses):
    X0, X1, Y0, Y1 = -160.0, -95.0, -125.0, -60.0
    step = 2.0
    xs = np.arange(X0, X1 + 0.01, step); ys = np.arange(Y0, Y1 + 0.01, step)
    Z = np.zeros((len(xs), len(ys)))
    for i, x in enumerate(xs):
        for j, y in enumerate(ys):
            Z[i, j] = terr(float(x), float(y), 0.0)

    def inside_house(x, y, infl):
        for h in houses:
            dx, dy = x - h['c'][0], y - h['c'][1]
            a = dx * h['u'][0] + dy * h['u'][1]; b = dx * h['n'][0] + dy * h['n'][1]
            if abs(a) < h['L'] / 2 + infl and abs(b) < h['D'] / 2 + infl:
                return True
        return False
    P = Part(); count = 0; skipped = 0
    wallm = gk.mat('gaku_terrace_wall', (0.85, 0.83, 0.8))
    for c in (32, 38, 44, 50, 56):
        for i in range(len(xs) - 1):
            for j in range(len(ys) - 1):
                cs = [(xs[i], ys[j], Z[i, j]), (xs[i + 1], ys[j], Z[i + 1, j]),
                      (xs[i + 1], ys[j + 1], Z[i + 1, j + 1]), (xs[i], ys[j + 1], Z[i, j + 1])]
                pts = []
                for a, b in ((0, 1), (1, 2), (2, 3), (3, 0)):
                    za, zb = cs[a][2], cs[b][2]
                    if (za - c) * (zb - c) < 0:
                        t = (c - za) / (zb - za)
                        pts.append((cs[a][0] + (cs[b][0] - cs[a][0]) * t, cs[a][1] + (cs[b][1] - cs[a][1]) * t))
                if len(pts) != 2:
                    continue
                (x0, y0), (x1, y1) = pts
                L = math.hypot(x1 - x0, y1 - y0)
                if L < 0.4:
                    continue
                ux, uy = (x1 - x0) / L, (y1 - y0) / L
                mx, my = (x0 + x1) / 2, (y0 + y1) / 2
                nx, ny = -uy, ux
                if terr(mx + nx * 2, my + ny * 2, c) < terr(mx - nx * 2, my - ny * 2, c):
                    nx, ny = -nx, -ny            # uphill
                if inside_house(mx, my, 6.5) or inside_house(mx + nx * 3, my + ny * 3, 4.0):
                    skipped += 1; continue
                zdown = terr(mx - nx * 1.5, my - ny * 1.5, c - 1)
                P.obox((mx - nx * 0.0, my - ny * 0.0), (ux, uy), L + 0.4, 0.7, min(zdown, c) - 0.7, c + 0.8, 0)
                P.obox((mx + nx * 3.0, my + ny * 3.0), (ux, uy), L + 0.4, 5.2, c - 1.2, c + 0.8, 0)
                count += 1
    # ---- west slope: walls on every WEST_LEVELS contour, only on plain slope; same wall + bench pieces as above
    wx0, wx1, wy0, wy1 = WEST_BOX
    xs = np.arange(wx0, wx1 + 0.01, 2.5); ys = np.arange(wy0, wy1 + 0.01, 2.5)
    Z = np.zeros((len(xs), len(ys)))
    for i, x in enumerate(xs):
        for j, y in enumerate(ys):
            Z[i, j] = terr(float(x), float(y), 0.0)
    wcount = 0
    keep_out = [dict(c=(-150.0, -20.0), u=(1.0, 0.0), n=(0.0, 1.0), L=22.0, D=22.0)]      # chapel Santa Maria del Bando
    benches = []
    for c in WEST_LEVELS:
        for i in range(len(xs) - 1):
            for j in range(len(ys) - 1):
                if xs[i] > -162.0 and -127.0 < ys[j] < -58.0:
                    continue                                   # the block above already has its terraces
                cs = [(xs[i], ys[j], Z[i, j]), (xs[i + 1], ys[j], Z[i + 1, j]),
                      (xs[i + 1], ys[j + 1], Z[i + 1, j + 1]), (xs[i], ys[j + 1], Z[i, j + 1])]
                if not (min(q[2] for q in cs) < c < max(q[2] for q in cs)):
                    continue
                pts = []
                for a, b in ((0, 1), (1, 2), (2, 3), (3, 0)):
                    za, zb = cs[a][2], cs[b][2]
                    if (za - c) * (zb - c) < 0:
                        t = (c - za) / (zb - za)
                        pts.append((cs[a][0] + (cs[b][0] - cs[a][0]) * t, cs[a][1] + (cs[b][1] - cs[a][1]) * t))
                if len(pts) != 2:
                    continue
                (x0, y0), (x1, y1) = pts
                L = math.hypot(x1 - x0, y1 - y0)
                if L < 0.5:
                    continue
                ux, uy = (x1 - x0) / L, (y1 - y0) / L
                mx, my = (x0 + x1) / 2, (y0 + y1) / 2
                nx, ny = -uy, ux
                if terr(mx + nx * 2, my + ny * 2, c) < terr(mx - nx * 2, my - ny * 2, c):
                    nx, ny = -nx, -ny
                if not smooth_slope(mx, my, (nx, ny)):
                    continue
                hs = houses + keep_out
                if any(abs((mx - h['c'][0]) * h['u'][0] + (my - h['c'][1]) * h['u'][1]) < h['L'] / 2 + 3.0 and
                       abs((mx - h['c'][0]) * h['n'][0] + (my - h['c'][1]) * h['n'][1]) < h['D'] / 2 + 4.5 for h in hs):
                    continue
                zdown = terr(mx - nx * 1.5, my - ny * 1.5, c - 1)
                P.obox((mx, my), (ux, uy), L + 0.5, 0.7, min(zdown, c) - 0.7, c + 0.9, 0)
                P.obox((mx + nx * 2.6, my + ny * 2.6), (ux, uy), L + 0.5, 4.6, c - 1.2, c + 0.9, 0)
                benches.append((mx + nx * 2.4, my + ny * 2.4, c + 0.9, ux, uy))
                wcount += 1
    # lemon pergolas: a flat canopy on posts on the bench next to each west house and on a few more benches.
    # They live in gk_terraces on purpose: the style pass paints that object as ground and vegetation, so the canopy
    # comes out as a green slab above the wall.
    rgp = gk.rng('pergolas')
    npg = 0
    used = []
    for bx, by, bz, ux, uy in benches:
        near = min(math.hypot(bx - h['c'][0], by - h['c'][1]) for h in houses) if houses else 99.0
        want = (9.0 < near < 22.0) or rgp.random() < 0.005
        if not want or any(math.hypot(bx - q[0], by - q[1]) < 13.0 for q in used):
            continue
        used.append((bx, by))
        Lp = rgp.uniform(7.0, 11.0)
        for a in (-Lp / 2 + 0.2, 0.0, Lp / 2 - 0.2):
            for b in (-1.5, 1.5):
                P.obox((bx + ux * a - uy * b, by + uy * a + ux * b), (ux, uy), 0.18, 0.18, bz - 0.2, bz + 2.5, 0)
        P.obox((bx, by), (ux, uy), Lp, 3.6, bz + 2.5, bz + 2.75, 0)
        npg += 1
    P.to_object('gk_terraces', coll, [wallm])
    gk.log(f'terraces: {count} segments, skipped {skipped}; west slope {wcount} segments, {npg} pergolas')


# ---------------------------------------------------------------- chapel
def build_chapel(coll):
    cx, cy = -150.0, -20.0
    # front faces the sea: south-east
    f = Vector((0.55, -0.83)).normalized()           # front (sea) direction
    u = (f.y * -1, f.x)                             # across
    u = (-f.y, f.x)
    wall = gk.mat('gaku_white_house', (0.93, 0.92, 0.9)); roof = gk.mat('gaku_roof_tile', (0.7, 0.4, 0.3))
    P = Part()
    TW, TD = 12.0, 14.0
    corners = [(cx + a * TW / 2 * u[0] + b * TD / 2 * f.x, cy + a * TW / 2 * u[1] + b * TD / 2 * f.y)
               for a in (-1, 0, 1) for b in (-1, 0, 1)]
    gz = [terr(x, y, 93.0) for x, y in corners]
    zt = sum(gz) / len(gz) + 0.6
    zb = min(gz) - 1.5
    P.obox((cx, cy), u, TW, TD, zb, zt, 0)
    t = 0.4
    for sgn in (-1, 1):                  # side walls and the back/front low walls (0.9 m)
        P.obox((cx + u[0] * sgn * (TW / 2 - t / 2), cy + u[1] * sgn * (TW / 2 - t / 2)), u, t, TD, zt, zt + 0.9, 0) if False else None
    P.obox((cx - f.x * (TD / 2 - t / 2), cy - f.y * (TD / 2 - t / 2)), u, TW, t, zt, zt + 0.9, 0)
    for sgn in (-1, 1):
        ex, ey = cx + u[0] * sgn * (TW / 2 - t / 2), cy + u[1] * sgn * (TW / 2 - t / 2)
        P.obox((ex, ey), u, t, TD, zt, zt + 0.9, 0)
    # front wall with a 3 m gap for the entry
    for sgn in (-1, 1):
        ox = TW / 4 + 0.75
        P.obox((cx + f.x * (TD / 2 - t / 2) + u[0] * sgn * ox, cy + f.y * (TD / 2 - t / 2) + u[1] * sgn * ox), u, TW / 2 - 1.5, t, zt, zt + 0.9, 0)
    # nave 7 (across) x 10 (along) x 6, set 0.5 m back
    ncx, ncy = cx - f.x * 0.5, cy - f.y * 0.5
    # nave long axis along f: use obox with axis f, width 10 along f, depth 7 across
    fa = (f.x, f.y)
    P.obox((ncx, ncy), fa, 10.0, 7.0, zt, zt + 6.0, 0)
    # gable roof: ridge along f at +3 m, eaves overhang 0.5
    hw, hl = 3.5 + 0.5, 5.0 + 0.4
    def pp(a, b, z):    # a across, b along f
        return (ncx + a * u[0] + b * f.x, ncy + a * u[1] + b * f.y, z)
    e = [pp(-hw, -hl, zt + 5.8), pp(hw, -hl, zt + 5.8), pp(hw, hl, zt + 5.8), pp(-hw, hl, zt + 5.8),
         pp(0, -hl, zt + 8.4), pp(0, hl, zt + 8.4)]
    s = P.add(e)
    P.face((s, s + 4, s + 5, s + 3), 1); P.face((s + 1, s + 2, s + 5, s + 4), 1)
    P.face((s, s + 1, s + 4), 1); P.face((s + 3, s + 5, s + 2), 1)
    P.face((s + 3, s + 2, s + 1, s), 1)
    # gable-end infill on the front (triangle wall) and back
    for bb in (-5.0, 5.0):
        q = P.add([pp(-3.5, bb, zt + 6.0), pp(3.5, bb, zt + 6.0), pp(0, bb, zt + 8.25)])
        P.face((q, q + 1, q + 2), 0); P.face((q + 2, q + 1, q), 0)
    # bell gable on the sea front: wall slab 1.8 x 0.5 x 2.4 above the ridge end, with a small top
    bgx, bgy = ncx + f.x * 5.25, ncy + f.y * 5.25
    P.obox((bgx, bgy), u, 1.8, 0.5, zt + 6.0, zt + 9.9, 0)
    P.obox((bgx, bgy), u, 2.2, 0.7, zt + 9.9, zt + 10.2, 0)
    # door
    P.obox((ncx + f.x * 5.03, ncy + f.y * 5.03), u, 1.4, 0.1, zt, zt + 2.6, 0)
    P.to_object('gk_bando', coll, [wall, roof])
    gk.log(f'chapel: terrace top z {zt:.1f}, ground z {min(gz):.1f}..{max(gz):.1f}')


def run():
    coll = gk.coll()
    terrain = bpy.data.objects['terrain']
    # old tree blobs in the left zone (they sit on the same contours as the new terraces and houses)
    def pred_tree(nv, mn, mx):
        return nv <= 13 and -170 < mn[0] and mx[0] < -78 and -152 < mn[1] and mx[1] < -52
    gk.delete_islands(terrain, pred_tree, 'left tree blobs')
    gk.forget('terrain')
    houses = place_houses() + place_west_houses()
    build_houses(coll, houses)
    build_terraces(coll, houses)
    build_chapel(coll)
    build_cliff(coll)
