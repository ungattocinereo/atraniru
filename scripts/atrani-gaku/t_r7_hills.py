"""r7 phase "hills": dense stepped terraces (macere), gardens, hill houses, rock cliffs on the two slopes.

build(ctx) works inside Blender on the open r6 scene (never saves). Deterministic (seeded).

Method: a design height field f = terrain + noise on an 8 m grid, cut by irregular levels L_k. Inside band k the
new surface is S = Z_k + tau_k (f - L_k) (a tilted garden strip), at each level a vertical drystone wall. S >= terrain
everywhere (fill-only), so nothing pokes through. Cells that are not visible from the hero camera, that touch town /
road / church objects (plus a margin) or that are steeper than ~55 deg are left alone; the steep ones get a faceted
rock overlay instead. Every cut is exact (triangle clipped by f), watertight, low-poly.
"""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gk  # noqa: E402
import t_r6_world as W  # noqa: E402
from meshkit import Part  # noqa: E402

PREFIXES = ('gk_r7_macere_', 'gk_r7_olives', 'gk_r7_nets', 'gk_r7_bushes', 'gk_r7_cypress', 'gk_r7_hillhouses',
            'gk_r7_cliffs', 'gk_r7_tufts', 'gk_r7_stairs')
MATS = {
    'r7_macera_wall': (0.84, 0.80, 0.70),       # pale limestone drystone face
    'r7_macera_foot': (0.56, 0.52, 0.45),       # darker shaded foot of the wall
    'r7_macera_top': (0.66, 0.72, 0.28),        # yellow-green garden strip
    'r7_stair': (0.88, 0.85, 0.77),             # little stair runs
    'r7_olive': (0.22, 0.34, 0.15),             # olive tree crowns
    'r7_net': (0.10, 0.28, 0.14),               # dark green lemon nets / pergola roofs
    'r7_bush': (0.34, 0.45, 0.18),              # low bushes
    'r7_cypress': (0.10, 0.25, 0.14),           # cypresses
    'r7_hillhouse_white': (0.95, 0.93, 0.88),
    'r7_hillhouse_pink': (0.92, 0.70, 0.66),
    'r7_hillhouse_coral': (0.90, 0.40, 0.33),
    'r7_hillhouse_roof': (0.78, 0.38, 0.22),    # terracotta
    'r7_cliff_rock': (0.68, 0.60, 0.47),        # grey-ochre rock
    'r7_tuft': (0.42, 0.52, 0.22),              # grass tufts on rock
}

C = 10.0
X0, X1, Y0, Y1 = -440.0, 360.0, -260.0, 620.0
BIAS = 0.25
SLOPE_CLIFF = 51.0
MIN_H = 3.5
OCC_MARGIN_PX = 1
BUDGET = 68000          # triangles this phase may add (hard brief: 70 000)
CAM_AZ = (6.0, 14.0, 22.0)
EYE = [(math.sin(math.radians(a)), -math.cos(math.radians(a))) for a in CAM_AZ]
STATS = {}
FOOT_P = [1.0]
OL_CAP, BUSH_CAP, NET_CAP = 2000, 130, 90


def _bvh(objs):
    v, p = [], []
    for o in objs:
        M = o.matrix_world
        k = len(v)
        v += [M @ x.co for x in o.data.vertices]
        p += [tuple(k + i for i in q.vertices) for q in o.data.polygons]
    return BVHTree.FromPolygons(v, p)


def _cam(az, el=19.5, d=1650.0, tgt=(0, 30, 30)):
    a, e = math.radians(az), math.radians(el)
    t = Vector(tgt)
    eye = t + d * Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    f = (t - eye).normalized()
    r = f.cross(Vector((0, 0, 1))).normalized()
    u = r.cross(f)
    return eye, f, r, u


CAMS = [_cam(a) for a in CAM_AZ]
FH = math.tan(math.radians(10.0))
FV = FH * 0.625


def ndc(p, cam=None):
    eye, f, r, u = cam or CAMS[1]
    d = p - eye
    z = d.dot(f)
    return d.dot(r) / z / FH, d.dot(u) / z / FV


def in_frustum(p, m=1.12):
    for eye, f, r, u in CAMS:
        d = p - eye
        z = d.dot(f)
        if abs(d.dot(r) / z) < FH * m and abs(d.dot(u) / z) < FV * m:
            return True
    return False


def facing_ok(nx, ny, thr=-0.05):
    return max(nx * ex + ny * ey for ex, ey in EYE) > thr


# ------------------------------------------------------------------------------------------------ noise
class Noise:
    def __init__(self, seed, wl):
        self.wl = wl
        r = np.random.RandomState(seed)
        self.lat = r.rand(int((X1 - X0) / wl) + 4, int((Y1 - Y0) / wl) + 4)

    def __call__(self, x, y):
        u = (np.asarray(x) - X0) / self.wl
        v = (np.asarray(y) - Y0) / self.wl
        i = np.floor(u).astype(int)
        j = np.floor(v).astype(int)
        fu = u - i
        fv = v - j
        fu = fu * fu * (3 - 2 * fu)
        fv = fv * fv * (3 - 2 * fv)
        L = self.lat
        return ((L[i, j] * (1 - fu) + L[i + 1, j] * fu) * (1 - fv) + (L[i, j + 1] * (1 - fu) + L[i + 1, j + 1] * fu) * fv)


# ------------------------------------------------------------------------------------------------ field
class Field:
    """Grid, heights, masks, levels. f is the design height."""

    def __init__(self):
        scene_objs = [o for o in bpy.data.objects if o.type == 'MESH']
        terr = bpy.data.objects['terrain']
        self.T = _bvh([terr])
        skip = {'terrain', 'gk_terraces', 'gk_cypresses', 'gull'}
        obs = [o for o in scene_objs if o.name not in skip and not o.hide_render and not o.name.startswith('boat')
               and not o.name.startswith('gk_r7_') and not o.name.startswith('gk_r6_stairs_none')]
        self.OBS = _bvh(obs)
        self.nx = int((X1 - X0) / C) + 1
        self.ny = int((Y1 - Y0) / C) + 1
        self.xs = X0 + C * np.arange(self.nx)
        self.ys = Y0 + C * np.arange(self.ny)
        nx, ny = self.nx, self.ny
        H = np.full((nx, ny), np.nan)
        vis = np.zeros((nx, ny), bool)
        fr = np.zeros((nx, ny), bool)
        down = Vector((0, 0, -1))
        for i in range(nx):
            for j in range(ny):
                h = self.T.ray_cast(Vector((self.xs[i], self.ys[j], 900)), down)[0]
                if h is None:
                    continue
                H[i, j] = h.z
                p = Vector((self.xs[i], self.ys[j], h.z + 0.5))
                if not in_frustum(p, 1.15):
                    continue
                fr[i, j] = True
                for eye, f, r, u in CAMS:
                    d = p - eye
                    z = d.dot(f)
                    if abs(d.dot(r) / z) < FH * 1.12 and abs(d.dot(u) / z) < FV * 1.12:
                        dd = d.normalized()
                        hit = self.T.ray_cast(eye, dd)[0]
                        if hit is None or (hit - eye).length > d.length - 3.0:
                            vis[i, j] = True
                            break
        self.H = np.nan_to_num(H, nan=-50.0)
        self.vis = vis
        self.frustum = fr
        # slope from +-1 node, smoothed
        gx, gy = np.gradient(self.H, C)
        sl = np.degrees(np.arctan(np.hypot(gx, gy)))
        pad = np.pad(sl, 1, mode='edge')
        self.slope = sum(pad[1 + a:1 + a + nx, 1 + b:1 + b + ny] for a in (-1, 0, 1) for b in (-1, 0, 1)) / 9.0
        self.steep = self.slope > SLOPE_CLIFF
        # occupancy: 2 m raster of columns hit by a town / road / church object above the ground, dilated by a margin
        near = fr.copy()
        near[1:, :] |= fr[:-1, :]; near[:-1, :] |= fr[1:, :]; near[:, 1:] |= fr[:, :-1]; near[:, :-1] |= fr[:, 1:]
        R = 5                                           # raster pixels per cell (2 m)
        occ2 = np.zeros((nx * R, ny * R), bool)
        PX = C / R
        for i in range(nx):
            for j in range(ny):
                if not near[i, j]:
                    continue
                for a in range(R):
                    for b in range(R):
                        x, y = self.xs[i] + (a - R / 2 + 0.5) * PX, self.ys[j] + (b - R / 2 + 0.5) * PX
                        o = self.OBS.ray_cast(Vector((x, y, 900)), down)[0]
                        if o is None:
                            continue
                        t = self.T.ray_cast(Vector((x, y, 900)), down)[0]
                        if t is None or o.z > t.z - 0.6:
                            occ2[i * R + a, j * R + b] = True
        raw_occ2 = occ2.copy()
        for _ in range(OCC_MARGIN_PX):
            pd = np.pad(occ2, 1)
            occ2 = occ2 | pd[:-2, 1:-1] | pd[2:, 1:-1] | pd[1:-1, :-2] | pd[1:-1, 2:]
        self.occ2 = occ2
        self.R = R
        self.occ = np.array([[raw_occ2[i * R:(i + 1) * R, j * R:(j + 1) * R].any() for j in range(ny)] for i in range(nx)])
        # design field: terrain + wandering noise, all >= terrain
        n1 = Noise(11, 52.0)
        n2 = Noise(12, 23.0)
        n3 = Noise(13, 13.0)
        X, Y = np.meshgrid(self.xs, self.ys, indexing='ij')
        eps = 2.6 * n1(X, Y) + 1.4 * n2(X, Y) + 0.8 * n3(X, Y)
        self.f = self.H + 0.3 + eps + 1e-4 * np.sin(X * 0.37 + Y * 0.53)
        # levels
        rng = gk.rng('r7levels')
        L, DZ, TAU = [-8.0], [], []
        while L[-1] < 520:
            dz = rng.uniform(3.4, 5.0)
            DZ.append(dz); TAU.append(rng.uniform(0.28, 0.42)); L.append(L[-1] + dz)
        self.L = np.array(L); self.DZ = np.array(DZ); self.TAU = np.array(TAU)
        self.ZF = self.L[:-1] + (1 - self.TAU) * self.DZ + BIAS
        # included triangles: visible, clear of buildings (raster), not steep, above the beach
        tri_ok = np.zeros((nx - 1, ny - 1, 2), bool)
        for i in range(nx - 1):
            for j in range(ny - 1):
                for t in (0, 1):
                    nodes = self.tri_nodes(i, j, t)
                    if not any(vis[a, b] for a, b in nodes):
                        continue
                    if min(self.H[a, b] for a, b in nodes) < MIN_H:
                        continue
                    if sum(self.slope[a, b] for a, b in nodes) / 3 > SLOPE_CLIFF:
                        continue
                    if self.tri_busy(nodes):
                        continue
                    tri_ok[i, j, t] = True
        self.tri_ok = tri_ok
        self.cell = tri_ok.any(axis=2)
        visc = vis[:-1, :-1] | vis[1:, :-1] | vis[:-1, 1:] | vis[1:, 1:]
        steepc = (self.steep[:-1, :-1] | self.steep[1:, :-1] | self.steep[:-1, 1:] | self.steep[1:, 1:])
        sp = np.pad(steepc, 1)
        steepc = steepc | sp[:-2, 1:-1] | sp[2:, 1:-1] | sp[1:-1, :-2] | sp[1:-1, 2:]
        self.cliffcell = visc & (steepc | ~self.cell) & (self.H[:-1, :-1] > MIN_H)
        self.fix_pokes()
        gk.log(f'r7 hills grid {nx}x{ny}: frustum {fr.sum()} visible {vis.sum()} occupied nodes {self.occ.sum()} '
               f'steep {self.steep.sum()} terrace triangles {tri_ok.sum()}')

    def fix_pokes(self, rounds=4):
        """Raise design heights at the nodes of every included triangle where the true terrain pokes above S."""
        down = Vector((0, 0, -1))
        bary = [(1 / 3, 1 / 3, 1 / 3), (0.6, 0.2, 0.2), (0.2, 0.6, 0.2), (0.2, 0.2, 0.6), (0.45, 0.45, 0.1), (0.1, 0.45, 0.45), (0.45, 0.1, 0.45)]
        idx = [(i, j, t) for i in range(self.nx - 1) for j in range(self.ny - 1) for t in (0, 1) if self.tri_ok[i, j, t]]
        for rd in range(rounds):
            bump = {}
            for i, j, t in idx:
                nd = self.tri_nodes(i, j, t)
                for w in bary:
                    x = sum(self.xs[a] * wi for (a, b), wi in zip(nd, w))
                    y = sum(self.ys[b] * wi for (a, b), wi in zip(nd, w))
                    r = self.S_at(x, y)
                    h = self.T.ray_cast(Vector((x, y, 900)), down)[0]
                    if h is None:
                        continue
                    d = h.z - r[0]
                    if d > 0:
                        for (a, b), wi in zip(nd, w):
                            bump[(a, b)] = max(bump.get((a, b), 0.0), d * 1.6 + 0.15)
            if not bump:
                break
            for (a, b), v in bump.items():
                self.f[a, b] += v
            gk.log(f'r7 poke fix round {rd}: raised {len(bump)} nodes')

    def tri_nodes(self, i, j, t):
        if (i + j) % 2 == 0:
            return [(i, j), (i + 1, j), (i + 1, j + 1)] if t == 0 else [(i, j), (i + 1, j + 1), (i, j + 1)]
        return [(i, j), (i + 1, j), (i, j + 1)] if t == 0 else [(i + 1, j), (i + 1, j + 1), (i, j + 1)]

    def tri_busy(self, nodes):
        """True if the dilated occupancy raster touches the triangle (11 sample points)."""
        P = [(self.xs[a], self.ys[b]) for a, b in nodes]
        cx = sum(p[0] for p in P) / 3; cy = sum(p[1] for p in P) / 3
        pts = [(cx, cy)]
        for p in P:
            pts.append((cx + (p[0] - cx) * 0.9, cy + (p[1] - cy) * 0.9))
            pts.append((cx + (p[0] - cx) * 0.5, cy + (p[1] - cy) * 0.5))
        for q in range(3):
            a, b = P[q], P[(q + 1) % 3]
            pts.append(((a[0] + b[0]) / 2 * 0.9 + cx * 0.1, (a[1] + b[1]) / 2 * 0.9 + cy * 0.1))
        R = self.R
        for x, y in pts:
            a = int((x - (X0 - C / 2)) / (C / R)); b = int((y - (Y0 - C / 2)) / (C / R))
            if 0 <= a < self.occ2.shape[0] and 0 <= b < self.occ2.shape[1] and self.occ2[a, b]:
                return True
        return False

    def band(self, f):
        k = int(np.searchsorted(self.L, f, side='right')) - 1
        return k

    def zS(self, k, f):
        return self.ZF[k] + self.TAU[k] * (f - self.L[k])

    def locate(self, x, y):
        u = (x - X0) / C; v = (y - Y0) / C
        i = int(math.floor(u)); j = int(math.floor(v))
        if i < 0 or j < 0 or i >= self.nx - 1 or j >= self.ny - 1:
            return None
        return i, j, u - i, v - j

    def tri_of(self, i, j, fu, fv):
        """Nodes of the triangle containing the cell-local point and the barycentric weights (tri index in self.last_t)."""
        if (i + j) % 2 == 0:       # diagonal (i,j)-(i+1,j+1)
            if fv <= fu:
                nodes = [(i, j), (i + 1, j), (i + 1, j + 1)]
                w = (1 - fu, fu - fv, fv); self.last_t = 0
            else:
                nodes = [(i, j), (i + 1, j + 1), (i, j + 1)]
                w = (1 - fv, fu, fv - fu); self.last_t = 1
        else:                      # diagonal (i+1,j)-(i,j+1)
            if fu + fv <= 1:
                nodes = [(i, j), (i + 1, j), (i, j + 1)]
                w = (1 - fu - fv, fu, fv); self.last_t = 0
            else:
                nodes = [(i + 1, j), (i + 1, j + 1), (i, j + 1)]
                w = (1 - fv, fu + fv - 1, 1 - fu); self.last_t = 1
        return nodes, w

    def S_at(self, x, y):
        """(z, f, band, included) of the new surface at a plan point; None outside the grid."""
        loc = self.locate(x, y)
        if loc is None:
            return None
        i, j, fu, fv = loc
        nodes, w = self.tri_of(i, j, fu, fv)
        f = sum(self.f[a, b] * wi for (a, b), wi in zip(nodes, w))
        k = self.band(f)
        return self.zS(k, f), f, k, bool(self.tri_ok[i, j, self.last_t])

    def grad_f(self, x, y):
        e = 2.0
        fx = (self.f_at(x + e, y) - self.f_at(x - e, y)) / (2 * e)
        fy = (self.f_at(x, y + e) - self.f_at(x, y - e)) / (2 * e)
        return fx, fy

    def f_at(self, x, y):
        loc = self.locate(x, y)
        if loc is None:
            return 0.0
        i, j, fu, fv = loc
        nodes, w = self.tri_of(i, j, fu, fv)
        return sum(self.f[a, b] * wi for (a, b), wi in zip(nodes, w))


# ------------------------------------------------------------------------------------------------ meshing
def clip_band(poly, lo, hi):
    out = poly
    for sign, lvl in ((1.0, lo), (-1.0, hi)):
        inp, out = out, []
        n = len(inp)
        for q in range(n):
            a = inp[q]; b = inp[(q + 1) % n]
            da = sign * (a[2] - lvl); db = sign * (b[2] - lvl)
            if da >= 0:
                out.append(a)
            if (da >= 0) != (db >= 0):
                t = da / (da - db)
                out.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), lvl))
        if len(out) < 3:
            return []
    return out


def poly_area(p):
    s = 0.0
    for q in range(len(p)):
        a = p[q]; b = p[(q + 1) % len(p)]
        s += a[0] * b[1] - b[0] * a[1]
    return s / 2


def build_terraces(F, rng):
    tops, walls, foots = Part(), Part(), Part()
    segs = []          # visible wall segments for planting: (p0, p1, k, uphill dir, depth)
    nx, ny = F.nx, F.ny
    stats = dict(tops=0, walls=0, skirts=0)
    wall_len = 0.0
    for i in range(nx - 1):
        for j in range(ny - 1):
            for tri in [F.tri_nodes(i, j, t_) for t_ in (0, 1) if F.tri_ok[i, j, t_]]:
                P = [(F.xs[a], F.ys[b], F.f[a, b]) for a, b in tri]
                fs = [p[2] for p in P]
                ka, kc = F.band(min(fs)), F.band(max(fs))
                # gradient of f over the triangle
                (x0, y0, f0), (x1, y1, f1), (x2, y2, f2) = P
                det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
                gx = ((f1 - f0) * (y2 - y0) - (f2 - f0) * (y1 - y0)) / det
                gy = ((x1 - x0) * (f2 - f0) - (x2 - x0) * (f1 - f0)) / det
                gl = math.hypot(gx, gy) + 1e-9
                for k in range(ka, kc + 1):
                    pol = clip_band(P, F.L[k], F.L[k + 1])
                    if len(pol) < 3 or abs(poly_area(pol)) < 0.05:
                        continue
                    if poly_area(pol) < 0:
                        pol = pol[::-1]
                    z = [F.zS(k, p[2]) for p in pol]
                    s = tops.add([(p[0], p[1], zz) for p, zz in zip(pol, z)])
                    tops.face(range(s, s + len(pol)))
                    stats['tops'] += len(pol) - 2
                # walls at every level strictly inside (min f, max f)
                for k in range(ka + 1, kc + 1):
                    Lk = F.L[k]
                    pts = []
                    for q in range(3):
                        a = P[q]; b = P[(q + 1) % 3]
                        da, db = a[2] - Lk, b[2] - Lk
                        if (da < 0) != (db < 0):
                            t = da / (da - db)
                            pts.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
                    if len(pts) != 2:
                        continue
                    (ax, ay), (bx, by) = pts
                    dx, dy = bx - ax, by - ay
                    ln = math.hypot(dx, dy)
                    if ln < 0.3:
                        continue
                    # outward = downhill (-grad)
                    nx_, ny_ = -gx / gl, -gy / gl
                    wall_len += ln
                    z0 = Lk + BIAS
                    z1 = F.ZF[k]
                    depth = F.DZ[k] / gl
                    segs.append((ax, ay, bx, by, k, (gx / gl, gy / gl), depth, facing_ok(nx_, ny_)))
                    if not facing_ok(nx_, ny_):
                        continue
                    add_wall(walls, foots, ax, ay, bx, by, z0 - 0.6, z0, z1, nx_, ny_)
                    stats['walls'] += 1
    # skirts along the boundary of the included region (edges whose other triangle is not included)
    edge_tris = {}
    for i in range(nx - 1):
        for j in range(ny - 1):
            for t_ in (0, 1):
                nd = F.tri_nodes(i, j, t_)
                for q in range(3):
                    key = frozenset((nd[q], nd[(q + 1) % 3]))
                    edge_tris.setdefault(key, []).append((i, j, t_))
    for i in range(nx - 1):
        for j in range(ny - 1):
            for t_ in (0, 1):
                if not F.tri_ok[i, j, t_]:
                    continue
                nd = F.tri_nodes(i, j, t_)
                if not any(F.vis[a_, b_] for a_, b_ in nd):
                    continue
                cx = sum(F.xs[a_] for a_, b_ in nd) / 3
                cy = sum(F.ys[b_] for a_, b_ in nd) / 3
                for q in range(3):
                    ea, eb = nd[q], nd[(q + 1) % 3]
                    others = [o for o in edge_tris[frozenset((ea, eb))] if o != (i, j, t_)]
                    if any(F.tri_ok[o] for o in others):
                        continue
                    xa, ya, fa, Ha = F.xs[ea[0]], F.ys[ea[1]], F.f[ea], F.H[ea]
                    xb, yb, fb, Hb = F.xs[eb[0]], F.ys[eb[1]], F.f[eb], F.H[eb]
                    ex, ey = (xb - xa), (yb - ya)
                    el = math.hypot(ex, ey)
                    onx, ony = ey / el, -ex / el                     # right normal of a->b
                    mx_, my_ = (xa + xb) / 2 - cx, (ya + yb) / 2 - cy
                    if onx * mx_ + ony * my_ < 0:
                        onx, ony = -onx, -ony                        # outward, away from the triangle
                    if not facing_ok(onx, ony, -0.2):
                        continue
                    ka, kb = F.band(fa), F.band(fb)
                    ts = [0.0]
                    lo, hi = (ka, kb) if ka <= kb else (kb, ka)
                    for k in range(lo + 1, hi + 1):
                        ts.append((F.L[k] - fa) / (fb - fa))
                    ts.append(1.0)
                    ts = sorted(ts)
                    for t0, t1 in zip(ts, ts[1:]):
                        if t1 - t0 < 1e-4:
                            continue
                        tm = (t0 + t1) / 2
                        k = F.band(fa + (fb - fa) * tm)
                        pts = []
                        for t in (t0, t1):
                            f = fa + (fb - fa) * t
                            f = min(max(f, F.L[k]), F.L[k + 1])
                            pts.append((xa + (xb - xa) * t, ya + (yb - ya) * t, F.zS(k, f), Ha + (Hb - Ha) * t - 0.8))
                        (px, py, pz, pb), (qx, qy, qz, qb) = pts
                        q4 = [(px, py, pb), (qx, qy, qb), (qx, qy, qz), (px, py, pz)]
                        # quad (a_b, b_b, b_t, a_t) has the right normal of a->b; flip if that is not the outward one
                        right_is_out = (ey / el) * onx + (-ex / el) * ony > 0
                        if not right_is_out:
                            q4 = [q4[1], q4[0], q4[3], q4[2]]
                        s_ = walls.add(q4)
                        walls.face((s_, s_ + 1, s_ + 2, s_ + 3))
                        stats['skirts'] += 1
    stats['wall_len'] = wall_len
    gk.log(f'r7 terraces: top tris {stats["tops"]}, wall segs {stats["walls"]}, skirts {stats["skirts"]}, '
           f'contour length {wall_len / 1000:.1f} km')
    return tops, walls, foots, segs, stats


def add_wall(walls, foots, ax, ay, bx, by, zb, z0, z1, nx_, ny_):
    """Vertical quad a->b from zb to z1 (zb buried below base z0). Foot strip of 0.9 m above z0 as separate part."""
    dx, dy = bx - ax, by - ay
    # normal of quad (p0b,p1b,p1t,p0t) is the right normal (dy,-dx)
    right = (dy, -dx)
    flip = right[0] * nx_ + right[1] * ny_ < 0
    zf = min(z0 + 0.9, z1 - 0.3)
    hsh = ((int(ax * 7) * 73856093) ^ (int(ay * 7) * 19349663) ^ (int(bx * 5) * 83492791)) % 1000 / 1000.0
    if hsh >= FOOT_P[0]:
        parts = ((walls, zb, z1),)
    else:
        parts = ((foots, zb, zf), (walls, zf, z1))
    for part, za, zbb in parts:
        q = [(ax, ay, za), (bx, by, za), (bx, by, zbb), (ax, ay, zbb)]
        if flip:
            q = [q[1], q[0], q[3], q[2]]
        s = part.add(q)
        part.face((s, s + 1, s + 2, s + 3))


# ------------------------------------------------------------------------------------------------ plants
def octa_blob(part, c, rx, rz, rng, jit=0.22):
    ang = rng.uniform(0, math.tau)
    ca, sa = math.cos(ang), math.sin(ang)
    pts = []
    for dx, dy, dz in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -0.5)):
        j = 1 + rng.uniform(-jit, jit)
        x, y = dx * rx * j, dy * rx * j
        pts.append((c[0] + x * ca - y * sa, c[1] + x * sa + y * ca, c[2] + dz * rz * j))
    s = part.add(pts)
    for f in ((0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)):
        part.face([s + q for q in f])


def cypress(part, c, h, r, rng):
    n = 6
    ang = rng.uniform(0, math.tau)
    ring = []
    for q in range(n):
        a = ang + math.tau * q / n
        ring.append((c[0] + r * math.cos(a), c[1] + r * math.sin(a), c[2] + 0.5))
    mid = [(c[0] + 0.8 * r * math.cos(ang + math.tau * q / n + 0.5), c[1] + 0.8 * r * math.sin(ang + math.tau * q / n + 0.5),
            c[2] + h * 0.45) for q in range(n)]
    s = part.add(ring + mid + [(c[0], c[1], c[2] + h)])
    for q in range(n):
        r_ = (q + 1) % n
        part.face((s + q, s + r_, s + n + r_, s + n + q))
        part.face((s + n + q, s + n + r_, s + 2 * n))


def net_slab(part, a, b, depth_dir, depth, z, rng):
    """Dark green net roof: a slab over a strip of garden, with a hanging front curtain."""
    ux, uy = b[0] - a[0], b[1] - a[1]
    ln = math.hypot(ux, uy)
    ux, uy = ux / ln, uy / ln
    vx, vy = depth_dir
    th = 0.18
    pts = []
    for zz in (z, z + th):
        for (s, t) in ((0, 0), (ln, 0), (ln, depth), (0, depth)):
            pts.append((a[0] + ux * s + vx * t, a[1] + uy * s + vy * t, zz))
    s0 = part.add(pts)
    for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        part.face([s0 + i for i in q])


def build_plants(F, segs, rng, tag_slope):
    olive, bush, net, cyp, stair = Part(), Part(), Part(), Part(), Part()
    n_ol = n_bu = n_net = n_cy = n_st = 0
    taken = []

    def near_taken(x, y, r):
        for (px, py, rr) in taken[-400:]:
            if (px - x) ** 2 + (py - y) ** 2 < (r + rr) ** 2:
                return True
        return False
    rng.shuffle(segs)
    for (ax, ay, bx, by, k, up, depth, fac) in segs:
        ln = math.hypot(bx - ax, by - ay)
        if ln < 3.0 or depth < 2.5:
            continue
        mx, my = (ax + bx) / 2, (ay + by) / 2
        loc = F.locate(mx + up[0] * depth * 0.5, my + up[1] * depth * 0.5)
        if loc is None:
            continue
        ci, cj = loc[0], loc[1]
        if not (F.vis[ci, cj] or F.vis[ci + 1, cj + 1]):
            continue
        r_in = F.S_at(mx + up[0] * depth * 0.5, my + up[1] * depth * 0.5)
        if r_in is None or not r_in[3]:
            continue
        d = (bx - ax, by - ay)
        ud = (d[0] / ln, d[1] / ln)
        east = mx > 0
        roll = rng.random()
        # lemon net on the east slope, mostly; some on the west slope
        if ln > 9 and depth > 5.0 and roll < (0.30 if east else 0.07) and n_net < NET_CAP:
            L_ = min(ln * 0.8, rng.uniform(10, 16)); dd = min(depth * 0.55, 6.0)
            s0 = rng.uniform(0, ln - L_)
            a = (ax + ud[0] * s0 + up[0] * depth * 0.22, ay + ud[1] * s0 + up[1] * depth * 0.22)
            b = (a[0] + ud[0] * L_, a[1] + ud[1] * L_)
            corners = [a, b, (a[0] + up[0] * dd, a[1] + up[1] * dd), (b[0] + up[0] * dd, b[1] + up[1] * dd)]
            zs = []
            ok = True
            for cx, cy in corners:
                r_ = F.S_at(cx, cy)
                if r_ is None or not r_[3] or F.band(r_[1]) != k:
                    ok = False; break
                zs.append(r_[0])
            if ok and not near_taken(mx, my, 6):
                net_slab(net, a, b, up, dd, max(zs) + 2.0, rng)
                taken.append((mx, my, 7))
                n_net += 1
                continue
        # olive rows
        rows = 2 if depth > 8.5 else 1
        spacing = rng.uniform(6.0, 9.0)
        nt = max(1, int(ln / spacing))
        if rng.random() < 0.22 or n_ol >= OL_CAP:
            nt = 0                                 # an empty stretch
        for r_i in range(rows):
            off = (0.34 + 0.38 * r_i) * depth if rows == 2 else 0.5 * depth
            for t in range(nt):
                s = (t + 0.5 + rng.uniform(-0.28, 0.28)) / nt * ln
                px = ax + ud[0] * s + up[0] * off + rng.uniform(-0.8, 0.8)
                py = ay + ud[1] * s + up[1] * off + rng.uniform(-0.8, 0.8)
                r_ = F.S_at(px, py)
                if r_ is None or not r_[3] or F.band(r_[1]) != k:
                    continue
                tt = (r_[1] - F.L[k]) / F.DZ[k]
                if tt < 0.12 or tt > 0.9:
                    continue
                if near_taken(px, py, 1.8):
                    continue
                rad = rng.uniform(1.7, 2.7)
                octa_blob(olive, (px, py, r_[0] + rad * 0.5), rad, rad * 0.62, rng)
                taken.append((px, py, rad))
                n_ol += 1
        # bushes at the base of the wall above
        if rng.random() < 0.35 and n_bu < BUSH_CAP:
            s = rng.uniform(0.15, 0.85) * ln
            px, py = ax + ud[0] * s + up[0] * 0.8, ay + ud[1] * s + up[1] * 0.8
            r_ = F.S_at(px, py)
            if r_ and r_[3] and F.band(r_[1]) == k and not near_taken(px, py, 1.2):
                octa_blob(bush, (px, py, r_[0] + 0.3), rng.uniform(0.8, 1.2), 0.6, rng)
                n_bu += 1
        # a cypress now and then
        if rng.random() < 0.03 and n_cy < 24:
            s = rng.uniform(0.2, 0.8) * ln
            px, py = ax + ud[0] * s + up[0] * depth * 0.4, ay + ud[1] * s + up[1] * depth * 0.4
            r_ = F.S_at(px, py)
            if r_ and r_[3] and F.band(r_[1]) == k and not near_taken(px, py, 2):
                cypress(cyp, (px, py, r_[0]), rng.uniform(8, 13), rng.uniform(0.9, 1.3), rng)
                n_cy += 1
        # stair run on the wall (one per ~6 segments, only camera-facing, long enough)
        if fac and ln > 6 and rng.random() < 0.07 and n_st < 55:
            s = rng.uniform(0.25, 0.75) * ln
            px, py = ax + ud[0] * s, ay + ud[1] * s
            nxo, nyo = -up[0], -up[1]
            z0 = F.L[k] + BIAS
            h = F.ZF[k] - z0
            nstep = 4
            wd = 0.5
            wh = 1.15
            pf = [(0.0, z0 - 1.0), (nstep * wd, z0 - 1.0)]
            for q in range(nstep):
                dist = (nstep - q) * wd
                pf.append((dist, z0 + h * (q + 1) / nstep - 0.0))
                pf.append(((nstep - q - 1) * wd, z0 + h * (q + 1) / nstep))
            # profile: bottom outer corner, then steps ascending towards the wall; last point is at the wall top
            # (dist 0)
            tx, ty = ud
            pts_l, pts_r = [], []
            for dist, zz in pf:
                for sgn, lst in ((-1, pts_l), (1, pts_r)):
                    lst.append((px + nxo * dist + tx * wh / 2 * sgn, py + nyo * dist + ty * wh / 2 * sgn, zz))
            sl_ = stair.add(pts_l)
            sr_ = stair.add(pts_r)
            n = len(pf)
            right = (ty, -tx)
            front_ok = right[0] * nxo + right[1] * nyo
            # side faces (n-gons)
            if front_ok > 0:
                stair.face(range(sl_, sl_ + n)); stair.face(list(reversed(range(sr_, sr_ + n))))
            else:
                stair.face(list(reversed(range(sl_, sl_ + n)))); stair.face(range(sr_, sr_ + n))
            for q in range(n):
                q2 = (q + 1) % n
                if front_ok > 0:
                    stair.face((sl_ + q, sr_ + q, sr_ + q2, sl_ + q2))
                else:
                    stair.face((sl_ + q2, sr_ + q2, sr_ + q, sl_ + q))
            n_st += 1
    gk.log(f'r7 plants: olives {n_ol}, bushes {n_bu}, nets {n_net}, cypresses {n_cy}, stairs {n_st}')
    return dict(olive=olive, bush=bush, net=net, cyp=cyp, stair=stair), dict(olives=n_ol, bushes=n_bu, nets=n_net,
                                                                              cypresses=n_cy, stairs=n_st)


# ------------------------------------------------------------------------------------------------ houses
def hill_houses(F, rng, existing_xy):
    """About 11 new small houses on flat garden strips, not on the ridge."""
    cands = []
    nx, ny = F.nx, F.ny
    for i in range(1, nx - 2):
        for j in range(1, ny - 2):
            if not (F.tri_ok[i, j].all() and F.cell[i - 1, j] and F.cell[i + 1, j] and F.cell[i, j - 1] and F.cell[i, j + 1]):
                continue
            cands.append((i, j))
    rng.shuffle(cands)
    placed = []
    want = [('w', 8), ('e', 4)]
    count = {'w': 0, 'e': 0}
    mats_cycle = [0, 2, 1, 0, 2, 0, 1, 2, 0, 2, 1, 0]
    houses = []
    for (i, j) in cands:
        x = F.xs[i] + rng.uniform(0, C); y = F.ys[j] + rng.uniform(0, C)
        side = 'w' if x < -40 else 'e'
        if count[side] >= dict(want)[side] or sum(count.values()) >= 12:
            continue
        r0 = F.S_at(x, y)
        if r0 is None or not r0[3]:
            continue
        z, f, k, _ = r0
        h0 = F.H[i, j]
        if z > h0 + 0 and False:
            continue
        # frame position: stay inside the picture and away from its edges
        p = Vector((x, y, z))
        nxd, nyd = ndc(p)
        if abs(nxd) > 0.90 or nyd > 0.70 or nyd < -0.60:
            continue
        # not too close to existing houses / each other
        if any((x - px) ** 2 + (y - py) ** 2 < 42 ** 2 for px, py in placed):
            continue
        if any((x - px) ** 2 + (y - py) ** 2 < 30 ** 2 for px, py in existing_xy):
            continue
        gx, gy = F.grad_f(x, y)
        gl = math.hypot(gx, gy)
        if gl < 0.2:
            continue
        ux, uy = gx / gl, gy / gl
        # not on the ridge: terrain must rise >= 28 m within 90 m uphill
        ht = F.T.ray_cast(Vector((x, y, 900)), Vector((0, 0, -1)))[0]
        hu = F.T.ray_cast(Vector((x + ux * 90, y + uy * 90, 900)), Vector((0, 0, -1)))[0]
        if ht is None or hu is None or hu.z - ht.z < 28:
            continue
        tx, ty = -uy, ux                       # along the contour
        wd = rng.uniform(5.2, 7.8)
        dp = rng.uniform(4.6, 6.4)
        ang = math.atan2(ty, tx) + rng.uniform(-0.12, 0.12)
        ca, sa = math.cos(ang), math.sin(ang)
        corners = [(x + ca * a - sa * b, y + sa * a + ca * b) for a, b in ((-wd / 2, -dp / 2), (wd / 2, -dp / 2),
                                                                         (wd / 2, dp / 2), (-wd / 2, dp / 2))]
        ss = [F.S_at(cx, cy) for cx, cy in corners] + [r0]
        if any(s is None or not s[3] for s in ss):
            continue
        zs = [s[0] for s in ss]
        if max(zs) - min(zs) > 3.4:
            continue
        stor = rng.choice([1, 1, 2, 2, 2, 3])
        placed.append((x, y))
        count[side] += 1
        houses.append(dict(x=x, y=y, c=(ca, sa), wd=wd, dp=dp, zmin=min(zs), zmax=max(zs), stor=stor,
                           mat=mats_cycle[len(houses) % len(mats_cycle)], hip=rng.random() < 0.65))
    # the box + roof
    pt = Part()          # slots: white, pink, coral, roof
    for h in houses:
        ca, sa = h['c']
        x, y, wd, dp = h['x'], h['y'], h['wd'], h['dp']
        zb, zt = h['zmin'] - 1.0, h['zmax'] + 0.1 + 3.0 * h['stor']
        pts = []
        for z in (zb, zt):
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                pts.append((x + ca * a * wd / 2 - sa * b * dp / 2, y + sa * a * wd / 2 + ca * b * dp / 2, z))
        s = pt.add(pts)
        for q in ((0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            pt.face([s + i for i in q], h['mat'])
        if h['hip']:
            ov = 0.4
            ring = []
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                ring.append((x + ca * a * (wd / 2 + ov) - sa * b * (dp / 2 + ov), y + sa * a * (wd / 2 + ov) + ca * b * (dp / 2 + ov), zt - 0.1))
            ridge = [(x - ca * wd * 0.18, y - sa * wd * 0.18, zt + 2.1), (x + ca * wd * 0.18, y + sa * wd * 0.18, zt + 2.1)]
            r0_ = pt.add(ring + ridge)
            pt.face((r0_ + 0, r0_ + 1, r0_ + 5, r0_ + 4), 3)
            pt.face((r0_ + 1, r0_ + 2, r0_ + 5), 3)
            pt.face((r0_ + 2, r0_ + 3, r0_ + 4, r0_ + 5), 3)
            pt.face((r0_ + 3, r0_ + 0, r0_ + 4), 3)
            pt.face((r0_ + 3, r0_ + 2, r0_ + 1, r0_ + 0), 3)
        else:
            pt.face([s + 4, s + 5, s + 6, s + 7], 3)
            # low parapet in wall colour
            ring = []
            pm = 0.3
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                ring.append((x + ca * a * wd / 2 - sa * b * dp / 2, y + sa * a * wd / 2 + ca * b * dp / 2))
            # cap box 0.5 m inset
            inset = []
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                inset.append((x + ca * a * (wd / 2 - 0.35) - sa * b * (dp / 2 - 0.35), y + sa * a * (wd / 2 - 0.35) + ca * b * (dp / 2 - 0.35)))
            s2 = pt.add([(px, py, zt + 0.02) for px, py in ring] + [(px, py, zt + pm) for px, py in ring] +
                        [(px, py, zt + pm) for px, py in inset] + [(px, py, zt + 0.02) for px, py in inset])
            for q in range(4):
                q2 = (q + 1) % 4
                pt.face((s2 + q, s2 + q2, s2 + 4 + q2, s2 + 4 + q), h['mat'])
                pt.face((s2 + 8 + q2, s2 + 8 + q, s2 + 4 + q, s2 + 4 + q2), h['mat'])
            pt.face((s2 + 8, s2 + 9, s2 + 10, s2 + 11), 3)
    gk.log(f'r7 hill houses: {len(houses)} placed (west {count["w"]}, east {count["e"]})')
    return pt, houses


# ------------------------------------------------------------------------------------------------ cliffs
def build_cliffs(F, rng):
    terr = bpy.data.objects['terrain']
    me = terr.data
    M = terr.matrix_world
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    co = co @ np.array(M)[:3, :3].T + np.array(M)[:3, 3]
    sel = []
    for p in me.polygons:
        c = co[list(p.vertices)].mean(0)
        loc = F.locate(c[0], c[1])
        if loc is None or not F.cliffcell[loc[0], loc[1]]:
            continue
        sa_ = F.S_at(c[0], c[1])
        if sa_ is not None and sa_[3]:
            continue
        n = np.array(p.normal)
        if n[2] > math.cos(math.radians(42)):
            continue
        if not facing_ok(n[0], n[1], -0.55):
            continue
        # keep off anything built: a column hit by a town / road object above the ground
        busy = False
        for v in list(p.vertices) + [None]:
            q = c if v is None else co[v]
            o = F.OBS.ray_cast(Vector((q[0], q[1], 900)), Vector((0, 0, -1)))[0]
            if o is not None and o.z > q[2] - 0.6:
                busy = True
                break
        if busy:
            continue
        sel.append(p)
    part = Part()
    tufts = Part()
    vmap = {}
    hh = np.random.RandomState(77)
    # per-vertex outward displacement (hash by position so shared verts agree): ochre facets, 0.6..2.0 m
    vn = np.zeros((len(me.vertices), 3))
    for p in sel:
        for v in p.vertices:
            vn[v] += np.array(p.normal)
    nt = 0
    for p in sel:
        ids = []
        for v in p.vertices:
            if v not in vmap:
                n = vn[v] / (np.linalg.norm(vn[v]) + 1e-9)
                key = (round(co[v][0], 1), round(co[v][1], 1))
                r = np.random.RandomState(abs(hash(key)) % (2 ** 31)).rand(2)
                d = 0.5 + 1.8 * r[0]
                vmap[v] = part.add([tuple(co[v] + n * d)])
            ids.append(vmap[v])
        part.face(ids)
        if rng.random() < 0.02 and nt < 40:
            c = co[list(p.vertices)].mean(0)
            n = np.array(p.normal)
            b = c + n * 1.2
            s = tufts.add([tuple(b + (0, 0, 0.0) + (np.cos(a) * 0.9, np.sin(a) * 0.9, 0)) for a in (0, 2.1, 4.2)] + [tuple(b + (0, 0, 1.4))])
            for f in ((0, 1, 3), (1, 2, 3), (2, 0, 3)):
                tufts.face([s + q for q in f])
            nt += 1
    gk.log(f'r7 cliffs: {len(sel)} rock facets, {nt} tufts')
    return part, tufts


# ------------------------------------------------------------------------------------------------ lift existing cypresses
def lift_cypresses(F):
    ob = bpy.data.objects.get('gk_cypresses')
    if ob is None:
        return 0
    boxes, labels = gk.island_boxes(ob)
    me = ob.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    n = 0
    for i, nv, mn, mx in boxes:
        cx, cy = (mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2
        r = F.S_at(cx, cy)
        if r is None or not r[3]:
            continue
        lift = r[0] - mn[2] - 0.5
        if lift > 0.2:
            co[labels == i, 2] += lift
            n += 1
    me.vertices.foreach_set('co', co.reshape(-1))
    me.update()
    return n


# ------------------------------------------------------------------------------------------------ entry
def emit(part, name, mats, ctx, keep_winding=False):
    """Mesh object from a Part. keep_winding: open surfaces (terraces, rock) must keep the winding they were built with,
    so no normal recalculation (only vertex merging)."""
    import bmesh
    old = bpy.data.objects.get(name)
    if old is not None:
        bpy.data.objects.remove(old)
    if not part.f:
        gk.log(name, 'empty')
        return None
    if keep_winding:
        me = bpy.data.meshes.new(name)
        me.from_pydata(part.v, [], part.f)
        for m in mats:
            me.materials.append(m)
        me.polygons.foreach_set('material_index', part.fm)
        me.validate()
        me.update()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(name, me)
        gk.coll().objects.link(ob)
    else:
        ob = part.to_object(name, gk.coll(), mats)
    tri = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    STATS[name] = tri
    gk.log(f'{name}: {tri} tris')
    return ob


def check_pokes(F, rng):
    bad = tot = 0
    worst = 0.0
    down = Vector((0, 0, -1))
    for _ in range(6000):
        x = rng.uniform(X0, X1); y = rng.uniform(Y0, Y1)
        r = F.S_at(x, y)
        if r is None or not r[3]:
            continue
        h = F.T.ray_cast(Vector((x, y, 900)), down)[0]
        if h is None:
            continue
        tot += 1
        d = h.z - r[0]
        if d > 0.05:
            bad += 1
            worst = max(worst, d)
    gk.log(f'r7 poke check: {bad}/{tot} samples have terrain above the new surface (worst {worst:.2f} m)')


def build(ctx=None):
    ctx = ctx if ctx is not None else {}
    for o in list(bpy.data.objects):
        if o.name.startswith(PREFIXES):
            bpy.data.objects.remove(o)
    gk.coll()
    MAT = {n: gk.mat(n, rgb) for n, rgb in MATS.items()}
    gk.forget()
    rng = gk.rng('r7hills')
    F = Field()
    FOOT_P[0] = 1.0
    tops, walls, foots, segs, tst = build_terraces(F, rng)
    plants, pst = build_plants(F, segs, rng, None)
    check_pokes(F, rng)
    # existing hill houses (for spacing): islands of 'town' on the slopes are not catalogued; use the occupied mask
    existing_xy = []
    hp, houses = hill_houses(F, rng, existing_xy)
    cliffs, tufts = build_cliffs(F, rng)
    t_t = sum(len(f) - 2 for f in tops.f)
    t_w = sum(len(f) - 2 for f in walls.f)
    t_f = sum(len(f) - 2 for f in foots.f)
    others = sum(len(f) - 2 for pt_ in list(plants.values()) + [hp, cliffs, tufts] for f in pt_.f)
    allow = BUDGET - others - t_t - t_w
    gk.log(f'r7 budget: tops {t_t} walls {t_w} feet {t_f} others {others} -> allow feet {allow}')
    if t_f > allow:
        FOOT_P[0] = max(0.0, allow / t_f)
        tops, walls, foots, segs, tst = build_terraces(F, rng)
        gk.log(f'r7 budget: foot share {FOOT_P[0]:.2f}')
    nlift = lift_cypresses(F)
    # hide the old flat terrace plates (they would fight with the new steps)
    old = bpy.data.objects.get('gk_terraces')
    if old is not None:
        bpy.data.objects.remove(old)
        gk.log('r7 hills: removed old gk_terraces (flat bands) from the scene')
    emit(tops, 'gk_r7_macere_tops', [MAT['r7_macera_top']], ctx, keep_winding=True)
    emit(walls, 'gk_r7_macere_walls', [MAT['r7_macera_wall']], ctx, keep_winding=True)
    emit(foots, 'gk_r7_macere_feet', [MAT['r7_macera_foot']], ctx, keep_winding=True)
    emit(plants['olive'], 'gk_r7_olives', [MAT['r7_olive']], ctx)
    emit(plants['net'], 'gk_r7_nets', [MAT['r7_net']], ctx)
    emit(plants['bush'], 'gk_r7_bushes', [MAT['r7_bush']], ctx)
    emit(plants['cyp'], 'gk_r7_cypress', [MAT['r7_cypress']], ctx)
    emit(plants['stair'], 'gk_r7_stairs', [MAT['r7_stair']], ctx)
    emit(hp, 'gk_r7_hillhouses', [MAT['r7_hillhouse_white'], MAT['r7_hillhouse_pink'], MAT['r7_hillhouse_coral'],
                                  MAT['r7_hillhouse_roof']], ctx)
    emit(cliffs, 'gk_r7_cliffs', [MAT['r7_cliff_rock']], ctx, keep_winding=True)
    emit(tufts, 'gk_r7_tufts', [MAT['r7_tuft']], ctx, keep_winding=True)
    total = sum(v for v in STATS.values())
    gk.log(f'r7 hills TOTAL added tris {total}; lifted existing cypresses {nlift}')
    ctx['hills_stats'] = dict(STATS)
    ctx['hills_total'] = total
    return total
