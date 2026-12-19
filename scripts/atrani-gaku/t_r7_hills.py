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
            'gk_r7_cliffs', 'gk_r7_tufts', 'gk_r7_stairs', 'gk_r7_clumps')
MATS = {
    'r7_macera_wall': (0.84, 0.80, 0.70),       # pale limestone drystone face
    'r7_macera_foot': (0.56, 0.52, 0.45),       # darker shaded foot of the wall
    'r7_macera_top': (0.66, 0.72, 0.28),        # yellow-green garden strip
    'r7_macera_top_dry': (0.82, 0.76, 0.38),    # yellow dry-grass patches (~25 %)
    'r7_macera_top_dark': (0.40, 0.48, 0.20),   # darker olive-green patches (~25 %)
    'r7_stair': (0.88, 0.85, 0.77),             # little stair runs
    'r7_olive': (0.22, 0.34, 0.15),             # olive tree crowns
    'r7_net': (0.10, 0.28, 0.14),               # dark green lemon nets / pergola roofs
    'r7_bush': (0.34, 0.45, 0.18),              # low bushes
    'r7_cypress': (0.10, 0.25, 0.14),           # cypresses
    'r7_hillhouse_white': (0.95, 0.93, 0.88),
    'r7_hillhouse_pink': (0.92, 0.70, 0.66),
    'r7_hillhouse_coral': (0.90, 0.40, 0.33),
    'r7_hillhouse_roof': (0.78, 0.38, 0.22),    # terracotta
    'r7_cliff_rock': (0.70, 0.62, 0.50),        # grey-ochre rock, lit faces
    'r7_cliff_rock_dark': (0.40, 0.35, 0.37),   # fissures, overhang undersides (lilac shade in paint)
    'r7_clump': (0.14, 0.28, 0.12),             # dark olive-green tree clumps
    'r7_tuft': (0.42, 0.52, 0.22),              # grass tufts on rock
}

C = 10.0
X0, X1, Y0, Y1 = -440.0, 360.0, -260.0, 620.0
BIAS = 0.25
SLOPE_CLIFF = 51.0
MIN_H = 3.5
OCC_MARGIN_PX = 1
BUDGET = 85000          # triangles this phase may add (round-2 brief: 85 000)
NONE_FRAC = 0.12        # share of terrace triangles left bare (scrub, outcrops)
ND = 5                  # terrace domains: each has its own step height
DZR = [(1.8, 2.7), (2.6, 3.5), (3.4, 4.4), (4.2, 5.4), (2.2, 3.1)]
CAM_AZ = (6.0, 14.0, 22.0)
EYE = [(math.sin(math.radians(a)), -math.cos(math.radians(a))) for a in CAM_AZ]
STATS = {}
FOOT_P = [1.0]
OL_CAP, BUSH_CAP, NET_CAP, CLUMP_CAP = 1200, 120, 80, 85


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
        self.f0 = self.f.copy()
        self.cur = 0
        # included triangles: visible, clear of buildings (raster), not steep, above the beach
        self.proj = make_hero_proj()
        occb = self.occ2.copy()
        for _ in range(3):
            pd = np.pad(occb, 1)
            occb = occb | pd[:-2, 1:-1] | pd[2:, 1:-1] | pd[1:-1, :-2] | pd[1:-1, 2:]
        self.occ_big = occb
        elig = np.zeros((nx - 1, ny - 1, 2), bool)
        cval = np.zeros((nx - 1, ny - 1, 2))
        dn = Noise(21, 62.0)
        n_cliff = 0
        for i in range(nx - 1):
            for j in range(ny - 1):
                for t in (0, 1):
                    nodes = self.tri_nodes(i, j, t)
                    if not any(vis[a, b] for a, b in nodes):
                        continue
                    if min(self.H[a, b] for a, b in nodes) < MIN_H:
                        continue
                    sl = sum(self.slope[a, b] for a, b in nodes) / 3
                    if sl > SLOPE_CLIFF:
                        continue
                    if self.tri_busy(nodes):
                        continue
                    cx = sum(self.xs[a] for a, b in nodes) / 3; cy = sum(self.ys[b] for a, b in nodes) / 3
                    cz = sum(self.H[a, b] for a, b in nodes) / 3
                    if sl > 30 and in_cliff_polys(self.proj((cx, cy, cz))):
                        n_cliff += 1
                        continue
                    elig[i, j, t] = True
                    cval[i, j, t] = float(dn(cx, cy))
        vals = cval[elig]
        order = np.argsort(vals)
        rank = np.empty(len(vals)); rank[order] = np.arange(len(vals)) / max(1, len(vals) - 1)
        dom = np.full((nx - 1, ny - 1, 2), -1, np.int8)
        k_ = 0
        for idx in zip(*np.nonzero(elig)):
            r = rank[k_]; k_ += 1
            if r < NONE_FRAC:
                continue
            dom[idx] = min(ND - 1, int((r - NONE_FRAC) / (1 - NONE_FRAC) * ND))
        self.tri_dom = dom
        self.tri_ok = dom >= 0
        tri_ok = self.tri_ok
        self.cell = tri_ok.any(axis=2)
        # mean slope per domain -> wall height: steeper ground gets less tilt, i.e. taller walls
        self.dom_slope = []
        for d in range(ND):
            sls = [sum(self.slope[a, b] for a, b in self.tri_nodes(i, j, t)) / 3 for i, j, t in zip(*np.nonzero(dom == d))]
            self.dom_slope.append(float(np.mean(sls)) if sls else 37.0)
        visc = vis[:-1, :-1] | vis[1:, :-1] | vis[:-1, 1:] | vis[1:, 1:]
        steepc = (self.steep[:-1, :-1] | self.steep[1:, :-1] | self.steep[:-1, 1:] | self.steep[1:, 1:])
        self.cliffcell = visc & steepc
        self.make_levels(1.0)
        gk.log(f'r7 hills grid {nx}x{ny}: frustum {fr.sum()} visible {vis.sum()} occupied nodes {self.occ.sum()} '
               f'steep {self.steep.sum()} terrace triangles {int(tri_ok.sum())} (cliff-region triangles {n_cliff}), '
               f'domain mean slopes {[round(v) for v in self.dom_slope]}')

    def make_levels(self, scale):
        """Per-domain level sets (own step height and wall height); then fix the field so nothing pokes through."""
        rng = gk.rng('r7levels')
        perm = list(range(ND))
        rng.shuffle(perm)
        self.Ld, self.DZd, self.TAUd, self.ZFd = [], [], [], []
        for d in range(ND):
            lo, hi = DZR[perm[d]]
            tau0 = min(0.34, max(0.08, 0.50 - 0.0072 * self.dom_slope[d]))
            L = [-8.0 - rng.uniform(0, 3)]
            DZ, TAU = [], []
            while L[-1] < 520:
                dz = rng.uniform(lo, hi) * scale
                DZ.append(dz); TAU.append(tau0 * rng.uniform(0.8, 1.2)); L.append(L[-1] + dz)
            L = np.array(L); DZ = np.array(DZ); TAU = np.array(TAU)
            self.Ld.append(L); self.DZd.append(DZ); self.TAUd.append(TAU)
            self.ZFd.append(L[:-1] + (1 - TAU) * DZ + BIAS)
        self.f = self.f0.copy()
        self.fix_pokes()

    @property
    def L(self):
        return self.Ld[self.cur]

    @property
    def DZ(self):
        return self.DZd[self.cur]

    @property
    def TAU(self):
        return self.TAUd[self.cur]

    @property
    def ZF(self):
        return self.ZFd[self.cur]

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
                    if d > 0 and r[3]:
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
        d = int(self.tri_dom[i, j, self.last_t])
        if d < 0:
            return f, f, 0, False, -1
        self.cur = d
        k = self.band(f)
        return self.zS(k, f), f, k, True, d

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


def _poly_ccw(pol):
    return pol if poly_area(pol) > 0 else pol[::-1]


def build_terraces(F, rng):
    tops, walls, feet = Part(), Part(), Part()
    segs = []          # wall segments for planting: (p0, p1, k, uphill dir, depth, facing camera, domain)
    nx, ny = F.nx, F.ny
    stats = dict(tops=0, walls=0, skirts=0, cross=0, feet=0)
    wall_len = 0.0
    pn1, pn2 = Noise(31, 26.0), Noise(32, 21.0)
    tri_idx = [(i, j, t_) for i in range(nx - 1) for j in range(ny - 1) for t_ in (0, 1) if F.tri_ok[i, j, t_]]
    mat_count = [0, 0, 0]
    for (i, j, t_) in tri_idx:
        d = int(F.tri_dom[i, j, t_])
        F.cur = d
        tri = F.tri_nodes(i, j, t_)
        P = [(F.xs[a], F.ys[b], F.f[a, b]) for a, b in tri]
        fs = [p[2] for p in P]
        ka, kc = F.band(min(fs)), F.band(max(fs))
        (x0, y0, f0), (x1, y1, f1), (x2, y2, f2) = P
        det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        gx = ((f1 - f0) * (y2 - y0) - (f2 - f0) * (y1 - y0)) / det
        gy = ((x1 - x0) * (f2 - f0) - (x2 - x0) * (f1 - f0)) / det
        gl = math.hypot(gx, gy) + 1e-9
        for k in range(ka, kc + 1):
            Lk, Lk1 = F.L[k], F.L[k + 1]
            footw = 1.5 + 1.0 * (((k * 37 + d * 11) % 10) / 10.0)
            df = min(footw * gl, 0.6 * F.DZ[k])
            for lo, hi, is_foot in ((Lk, Lk1 - df, False), (Lk1 - df, Lk1, True)):
                pol = clip_band(P, lo, hi)
                if len(pol) < 3 or abs(poly_area(pol)) < 0.04:
                    continue
                pol = _poly_ccw(pol)
                cx = sum(p[0] for p in pol) / len(pol); cy = sum(p[1] for p in pol) / len(pol)
                if is_foot:
                    part, m = feet, 0
                else:
                    part = tops
                    m = 1 if pn1(cx, cy) > 0.64 else (2 if pn2(cx, cy) > 0.64 else 0)
                    mat_count[m] += 1
                s = part.add([(p[0], p[1], F.zS(k, p[2])) for p in pol])
                part.face(range(s, s + len(pol)), m)
                stats['feet' if is_foot else 'tops'] += len(pol) - 2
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
            ln = math.hypot(bx - ax, by - ay)
            if ln < 0.3:
                continue
            nx_, ny_ = -gx / gl, -gy / gl
            wall_len += ln
            z0 = Lk + BIAS
            z1 = F.ZF[k]
            fac = facing_ok(nx_, ny_)
            segs.append((ax, ay, bx, by, k, (gx / gl, gy / gl), F.DZ[k] / gl, fac, d))
            if not fac:
                continue
            q = [(ax, ay, z0 - 0.6), (bx, by, z0 - 0.6), (bx, by, z1), (ax, ay, z1)]
            s = walls.add(q)
            walls.face((s, s + 1, s + 2, s + 3))
            stats['walls'] += 1
    # skirts: boundary of the terraced region, and shifts between two domains
    edge_tris = {}
    for i in range(nx - 1):
        for j in range(ny - 1):
            for t_ in (0, 1):
                nd = F.tri_nodes(i, j, t_)
                for q in range(3):
                    edge_tris.setdefault(frozenset((nd[q], nd[(q + 1) % 3])), []).append((i, j, t_))
    for (i, j, t_) in tri_idx:
        d = int(F.tri_dom[i, j, t_])
        nd = F.tri_nodes(i, j, t_)
        if not any(F.vis[a_, b_] for a_, b_ in nd):
            continue
        for q in range(3):
            ea, eb = nd[q], nd[(q + 1) % 3]
            others = [o for o in edge_tris[frozenset((ea, eb))] if o != (i, j, t_)]
            inc = [o for o in others if F.tri_ok[o]]
            xa, ya, fa, Ha = F.xs[ea[0]], F.ys[ea[1]], F.f[ea], F.H[ea]
            xb, yb, fb, Hb = F.xs[eb[0]], F.ys[eb[1]], F.f[eb], F.H[eb]
            if inc:
                o = inc[0]
                dB = int(F.tri_dom[o])
                if dB == d or (i, j, t_) > o:
                    continue
                doms = (d, dB)
            else:
                doms = (d,)
            # breakpoints of every level of every domain involved
            ts = {0.0, 1.0}
            for dd in doms:
                F.cur = dd
                ka_, kb_ = F.band(fa), F.band(fb)
                for k in range(min(ka_, kb_) + 1, max(ka_, kb_) + 1):
                    ts.add((F.L[k] - fa) / (fb - fa))
            ts = sorted(ts)
            for t0, t1 in zip(ts, ts[1:]):
                if t1 - t0 < 1e-4:
                    continue
                tm = (t0 + t1) / 2
                zs = []
                for dd in doms:
                    F.cur = dd
                    k = F.band(fa + (fb - fa) * tm)
                    ends = []
                    for t in (t0, t1):
                        f = min(max(fa + (fb - fa) * t, F.L[k]), F.L[k + 1])
                        ends.append(F.zS(k, f))
                    zs.append(ends)
                px_, py_ = xa + (xb - xa) * t0, ya + (yb - ya) * t0
                qx_, qy_ = xa + (xb - xa) * t1, ya + (yb - ya) * t1
                if len(doms) == 1:
                    lo = [Ha + (Hb - Ha) * t0 - 0.8, Ha + (Hb - Ha) * t1 - 0.8]
                    hi = zs[0]
                    stats['skirts'] += 1
                else:
                    lo = [min(zs[0][0], zs[1][0]), min(zs[0][1], zs[1][1])]
                    hi = [max(zs[0][0], zs[1][0]), max(zs[0][1], zs[1][1])]
                    if hi[0] - lo[0] < 0.05 and hi[1] - lo[1] < 0.05:
                        continue
                    stats['cross'] += 1
                if len(doms) == 1:
                    ex_, ey_ = xb - xa, yb - ya
                    el_ = math.hypot(ex_, ey_)
                    onx, ony = ey_ / el_, -ex_ / el_
                    cxx = sum(F.xs[a_] for a_, b_ in nd) / 3
                    cyy = sum(F.ys[b_] for a_, b_ in nd) / 3
                    if onx * ((xa + xb) / 2 - cxx) + ony * ((ya + yb) / 2 - cyy) < 0:
                        onx, ony = -onx, -ony
                    if not facing_ok(onx, ony, -0.2):
                        continue
                s_ = walls.add([(px_, py_, lo[0]), (qx_, qy_, lo[1]), (qx_, qy_, hi[1]), (px_, py_, hi[0])])
                walls.face((s_, s_ + 1, s_ + 2, s_ + 3))
    stats['wall_len'] = wall_len
    gk.log(f'r7 terraces: tops {stats["tops"]}, feet {stats["feet"]}, wall segs {stats["walls"]}, skirts {stats["skirts"]}, '
           f'domain shifts {stats["cross"]}, contour length {wall_len / 1000:.1f} km, top materials normal/dry/dark {mat_count}')
    return tops, walls, feet, segs, stats


def orient_walls(F, part):
    """Make every vertical quad face the lower side (outward of the filled ground); returns number flipped."""
    flipped = 0
    down = Vector((0, 0, -1))

    def h(x, y):
        r = F.S_at(x, y)
        if r is not None and r[3]:
            return r[0]
        hit = F.T.ray_cast(Vector((x, y, 900)), down)[0]
        return hit.z if hit else -999.0
    for fi, f in enumerate(part.f):
        pts = [part.v[i] for i in f]
        nx_ = ny_ = nz_ = 0.0
        for q in range(len(pts)):
            a, b = pts[q], pts[(q + 1) % len(pts)]
            nx_ += (a[1] - b[1]) * (a[2] + b[2]); ny_ += (a[2] - b[2]) * (a[0] + b[0]); nz_ += (a[0] - b[0]) * (a[1] + b[1])
        ln = math.sqrt(nx_ * nx_ + ny_ * ny_ + nz_ * nz_) + 1e-12
        if abs(nz_) / ln > 0.5:
            continue
        hl = math.hypot(nx_, ny_) + 1e-12
        ux, uy = nx_ / hl, ny_ / hl
        cx = sum(p[0] for p in pts) / len(pts); cy = sum(p[1] for p in pts) / len(pts)
        ho = h(cx + ux * 0.7, cy + uy * 0.7)
        hi = h(cx - ux * 0.7, cy - uy * 0.7)
        if ho > hi + 0.02:
            part.f[fi] = tuple(reversed(f))
            flipped += 1
    return flipped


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


def clump(part, F, c, R, nb, rng, z_of=None):
    """Group of nb merged dark blobs around c (6-14 m across)."""
    n = 0
    for _ in range(nb):
        a = rng.uniform(0, math.tau)
        r = R * math.sqrt(rng.random())
        px, py = c[0] + math.cos(a) * r, c[1] + math.sin(a) * r
        if z_of is None:
            r_ = F.S_at(px, py)
            if r_ is None or not r_[3]:
                continue
            z = r_[0]
        else:
            z = z_of(px, py, r)
        rad = rng.uniform(1.8, 3.1) * (1.15 - 0.45 * r / R)
        octa_blob(part, (px, py, z + rad * 0.45), rad, rad * 0.8, rng, jit=0.3)
        n += 1
    return n


def build_plants(F, segs, rng, ledges):
    olive, bush, net, cyp, stair, clumps = Part(), Part(), Part(), Part(), Part(), Part()
    n_ol = n_bu = n_net = n_cy = n_st = n_cl = 0
    taken = []

    def near_taken(x, y, r):
        for (px, py, rr) in taken[-400:]:
            if (px - x) ** 2 + (py - y) ** 2 < (r + rr) ** 2:
                return True
        return False
    rng.shuffle(segs)
    for (ax, ay, bx, by, k, up, depth, fac, d_) in segs:
        F.cur = d_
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
        dv = (bx - ax, by - ay)
        ud = (dv[0] / ln, dv[1] / ln)
        east = mx > 0
        roll = rng.random()
        # lemon nets: rows of 2-4 slabs on the same step, mostly on the east slope
        if ln > 5 and depth > 4.0 and roll < (0.65 if east else 0.08) and n_net < NET_CAP:
            nn = max(1, min(rng.randint(2, 4), int(ln // 6)))
            L_ = max(3.0, min((ln - 1.0) / nn - 1.0, rng.uniform(8.0, 12.0))); dd = min(depth * 0.5, 5.0)
            placed_n = 0
            for m_ in range(nn):
                s0 = 0.5 + m_ * (L_ + 1.0)
                a = (ax + ud[0] * s0 + up[0] * depth * 0.22, ay + ud[1] * s0 + up[1] * depth * 0.22)
                b = (a[0] + ud[0] * L_, a[1] + ud[1] * L_)
                corners = [a, b, (a[0] + up[0] * dd, a[1] + up[1] * dd), (b[0] + up[0] * dd, b[1] + up[1] * dd)]
                zs = []
                ok = True
                for cx, cy in corners:
                    r_ = F.S_at(cx, cy)
                    if r_ is None or not r_[3] or r_[4] != d_:
                        ok = False; break
                    zs.append(r_[0])
                if ok and not near_taken(a[0], a[1], 5):
                    net_slab(net, a, b, up, dd, max(zs) + 2.0, rng)
                    taken.append(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 6))
                    n_net += 1
                    placed_n += 1
            F.cur = d_
            if placed_n:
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
                if r_ is None or not r_[3] or r_[4] != d_ or r_[2] != k:
                    continue
                tt = (r_[1] - F.Ld[d_][k]) / F.DZd[d_][k]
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
            if r_ and r_[3] and r_[4] == d_ and r_[2] == k and not near_taken(px, py, 1.2):
                octa_blob(bush, (px, py, r_[0] + 0.3), rng.uniform(0.8, 1.2), 0.6, rng)
                n_bu += 1
        # a cypress now and then
        if rng.random() < 0.03 and n_cy < 24:
            s = rng.uniform(0.2, 0.8) * ln
            px, py = ax + ud[0] * s + up[0] * depth * 0.4, ay + ud[1] * s + up[1] * depth * 0.4
            r_ = F.S_at(px, py)
            if r_ and r_[3] and r_[4] == d_ and r_[2] == k and not near_taken(px, py, 2):
                cypress(cyp, (px, py, r_[0]), rng.uniform(8, 13), rng.uniform(0.9, 1.3), rng)
                n_cy += 1
        # tree clump on the step edge
        if rng.random() < 0.035 and n_cl < CLUMP_CAP * 0.6:
            s = rng.uniform(0.2, 0.8) * ln
            c0 = (ax + ud[0] * s + up[0] * depth * 0.45, ay + ud[1] * s + up[1] * depth * 0.45)
            if not near_taken(c0[0], c0[1], 6):
                R_ = rng.uniform(3.0, 6.5)
                if clump(clumps, F, c0, R_, rng.randint(5, 13), rng):
                    taken.append((c0[0], c0[1], R_ + 1)); n_cl += 1
        # stair run on the wall (one per ~6 segments, only camera-facing, long enough)
        if fac and ln > 6 and rng.random() < 0.07 and n_st < 55:
            s = rng.uniform(0.25, 0.75) * ln
            px, py = ax + ud[0] * s, ay + ud[1] * s
            nxo, nyo = -up[0], -up[1]
            z0 = F.Ld[d_][k] + BIAS
            h = F.ZFd[d_][k] - z0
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
    # clumps on cliff ledges (flat-ish rock faces) and in the rest of the gullies
    led = list(ledges)
    rng.shuffle(led)
    for (lx, ly, lz, lnx, lny, lnz) in led:
        if n_cl >= CLUMP_CAP:
            break
        if lnz < 0.35 or rng.random() < 0.5:
            continue
        R_ = rng.uniform(3.0, 5.5)
        base = (lx + lnx * 1.2, ly + lny * 1.2)
        zc = lz + 0.8
        if clump(clumps, F, base, R_, rng.randint(5, 11), rng, z_of=lambda px, py, r, zc=zc: zc + rng.uniform(-0.6, 0.6) * (1 + r * 0.2)):
            n_cl += 1
    gk.log(f'r7 plants: olives {n_ol}, bushes {n_bu}, nets {n_net}, cypresses {n_cy}, stairs {n_st}, clumps {n_cl}')
    return dict(olive=olive, bush=bush, net=net, cyp=cyp, stair=stair, clump=clumps), dict(olives=n_ol, bushes=n_bu,
                                                                                         nets=n_net, cypresses=n_cy,
                                                                                         stairs=n_st, clumps=n_cl)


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
        z, f, k, _, _d = r0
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
CLIFF_POLYS = [
    # HERO-D pixels (2100 x 900, dome-aligned K1 camera): (a) cliff band left of the town, (b) gorge right of the upper
    # town and behind the church, (c) rock under the right terraces down to the east beach
    [(430, 0), (790, 0), (760, 120), (720, 300), (700, 460), (640, 600), (590, 690), (470, 700), (490, 560), (540, 420),
     (590, 260), (540, 110)],
    [(1230, 0), (1440, 0), (1420, 130), (1400, 260), (1340, 320), (1290, 250), (1260, 120)],
    [(1500, 280), (1720, 330), (1800, 430), (1700, 480), (1580, 420)],
    [(1730, 400), (2100, 380), (2100, 560), (1800, 580), (1720, 480)],
]


def make_hero_proj():
    lm = bpy.data.objects['landmarks']
    idx = [i for i, m in enumerate(lm.data.materials) if m and any(k in m.name.lower() for k in ('cupola', 'dome', 'maiolic'))]
    pts = [lm.matrix_world @ lm.data.vertices[v].co for p in lm.data.polygons if p.material_index in idx for v in p.vertices]
    dome = sum(pts, Vector()) / len(pts)
    a, e = math.radians(14.0), math.radians(19.5)
    t0 = Vector((0, 30, 30))
    eye = t0 + 1650 * Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    W_, H_ = 2100.0, 900.0
    tan_h = math.tan(math.radians(17.0) / 2)
    tt = dome.copy()
    Z = Vector((0, 0, 1))
    for _ in range(8):
        f = (tt - eye).normalized(); r = f.cross(Z).normalized(); u = r.cross(f)
        rel = dome - eye
        wpx = 2 * rel.dot(f) * tan_h
        ex = 0.5 + rel.dot(r) / wpx - 0.72
        ey = 0.5 - rel.dot(u) / (wpx * H_ / W_) - 0.45
        tt = tt + r * (ex * wpx) - u * (ey * wpx * H_ / W_)
    f = (tt - eye).normalized(); r = f.cross(Z).normalized(); u = r.cross(f)

    def proj(p):
        rel = Vector(p) - eye
        wpx = 2 * rel.dot(f) * tan_h
        return ((0.5 + rel.dot(r) / wpx) * W_, (0.5 - rel.dot(u) / (wpx * H_ / W_)) * H_)
    return proj


def in_poly(pt, poly):
    x, y = pt
    inside = False
    n = len(poly)
    for q in range(n):
        x1, y1 = poly[q]; x2, y2 = poly[(q + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def in_cliff_polys(px):
    return any(in_poly(px, pl) for pl in CLIFF_POLYS)


def build_cliffs(F, rng):
    """Faceted rock faces with vertical fissures and buttresses over the steep terrain inside the cliff regions."""
    terr = bpy.data.objects['terrain']
    me = terr.data
    M = np.array(terr.matrix_world)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    proj = F.proj
    sel = []
    for p in me.polygons:
        c = co[list(p.vertices)].mean(0)
        n = np.array(p.normal)
        if n[2] > math.cos(math.radians(30)):
            continue
        if not in_cliff_polys(proj(c)):
            continue
        loc = F.locate(c[0], c[1])
        if loc is None or not (F.vis[loc[0], loc[1]] or F.vis[loc[0] + 1, loc[1] + 1]):
            continue
        # keep off anything built (dilated raster)
        busy = False
        for q in [c] + [co[v] for v in p.vertices]:
            a = int((q[0] - (X0 - C / 2)) / (C / F.R)); b = int((q[1] - (Y0 - C / 2)) / (C / F.R))
            if 0 <= a < F.occ_big.shape[0] and 0 <= b < F.occ_big.shape[1] and F.occ_big[a, b]:
                busy = True
                break
        if busy:
            continue
        sel.append(p)
    vn = np.zeros((len(me.vertices), 3))
    for p in sel:
        for v in p.vertices:
            vn[v] += np.array(p.normal)
    fis = Noise(41, 6.5)
    mid = Noise(42, 15.0)
    part = Part()
    tufts = Part()
    ledges = []
    vmap, vfis = {}, {}
    for p in sel:
        for v in p.vertices:
            if v in vmap:
                continue
            n = vn[v] / (np.linalg.norm(vn[v]) + 1e-9)
            hl = math.hypot(n[0], n[1])
            tx, ty = (-n[1] / hl, n[0] / hl) if hl > 0.1 else (1.0, 0.0)
            u = co[v][0] * tx + co[v][1] * ty
            fz = float(fis(X0 + 5.0 + u % 700.0, Y0 + 5.0 + (co[v][2] * 0.14) % 800.0))        # long vertical streaks
            bz = float(mid(X0 + 5.0 + (u * 0.8) % 700.0, Y0 + 5.0 + (co[v][2] * 0.3) % 800.0))
            d = 0.4 + 1.5 * fz + 0.9 * bz
            vfis[v] = fz
            vmap[v] = part.add([tuple(co[v] + n * d)])
    nd = 0
    for p in sel:
        ids = [vmap[v] for v in p.vertices]
        fz = sum(vfis[v] for v in p.vertices) / len(ids)
        dark = fz < 0.36 or p.normal[2] < 0.08
        part.face(ids, 1 if dark else 0)
        nd += dark
        c = co[list(p.vertices)].mean(0)
        if p.normal[2] > 0.5 or (len(ledges) < 140 and rng.random() < 0.04):
            ledges.append((c[0], c[1], c[2], p.normal[0], p.normal[1], p.normal[2]))
        if rng.random() < 0.05 and len(tufts.f) < 260 * 3:
            b = c + np.array(p.normal) * 1.8
            r_ = rng.uniform(0.8, 1.4)
            s = tufts.add([tuple(b + (np.cos(a) * r_, np.sin(a) * r_, 0)) for a in (0, 2.1, 4.2)] + [tuple(b + (0, 0, rng.uniform(1.0, 1.8)))])
            for f in ((0, 1, 3), (1, 2, 3), (2, 0, 3)):
                tufts.face([s + q for q in f])
    gk.log(f'r7 cliffs: {len(sel)} rock facets ({nd} dark), {len(tufts.f)} tuft tris, ledges {len(ledges)}')
    return part, tufts, ledges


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
    STATS.clear()
    for o in list(bpy.data.objects):
        if o.name.startswith(PREFIXES):
            bpy.data.objects.remove(o)
    gk.coll()
    MAT = {n: gk.mat(n, rgb) for n, rgb in MATS.items()}
    gk.forget()
    F = Field()
    cliffs, tufts, ledges = build_cliffs(F, gk.rng('r7cliffs'))
    scale = 1.0
    for attempt in range(5):
        if attempt:
            F.make_levels(scale)
        rng = gk.rng('r7hills')
        tops, walls, feet, segs, tst = build_terraces(F, rng)
        nflip = orient_walls(F, walls)
        plants, pst = build_plants(F, segs, rng, ledges)
        hp, houses = hill_houses(F, rng, [])
        tri = lambda *parts: sum(len(f) - 2 for pt_ in parts for f in pt_.f)       # noqa: E731
        total = tri(tops, walls, feet, hp, cliffs, tufts, *plants.values())
        gk.log(f'r7 budget attempt {attempt}: step scale {scale:.2f} total {total} (flipped walls {nflip})')
        if total <= BUDGET:
            break
        scale *= 1.0 + min(0.35, 0.8 * (total - BUDGET) / total + 0.03)
    check_pokes(F, rng)
    nlift = lift_cypresses(F)
    old = bpy.data.objects.get('gk_terraces')
    if old is not None:
        bpy.data.objects.remove(old)
        gk.log('r7 hills: removed old gk_terraces (flat bands) from the scene')
    emit(tops, 'gk_r7_macere_tops', [MAT['r7_macera_top'], MAT['r7_macera_top_dry'], MAT['r7_macera_top_dark']], ctx, keep_winding=True)
    emit(walls, 'gk_r7_macere_walls', [MAT['r7_macera_wall']], ctx, keep_winding=True)
    emit(feet, 'gk_r7_macere_feet', [MAT['r7_macera_foot']], ctx, keep_winding=True)
    emit(plants['olive'], 'gk_r7_olives', [MAT['r7_olive']], ctx)
    emit(plants['clump'], 'gk_r7_clumps', [MAT['r7_clump']], ctx)
    emit(plants['net'], 'gk_r7_nets', [MAT['r7_net']], ctx)
    emit(plants['bush'], 'gk_r7_bushes', [MAT['r7_bush']], ctx)
    emit(plants['cyp'], 'gk_r7_cypress', [MAT['r7_cypress']], ctx)
    emit(plants['stair'], 'gk_r7_stairs', [MAT['r7_stair']], ctx)
    emit(hp, 'gk_r7_hillhouses', [MAT['r7_hillhouse_white'], MAT['r7_hillhouse_pink'], MAT['r7_hillhouse_coral'],
                                  MAT['r7_hillhouse_roof']], ctx)
    emit(cliffs, 'gk_r7_cliffs', [MAT['r7_cliff_rock'], MAT['r7_cliff_rock_dark']], ctx, keep_winding=True)
    emit(tufts, 'gk_r7_tufts', [MAT['r7_tuft']], ctx, keep_winding=True)
    total = sum(v for v in STATS.values())
    gk.log(f'r7 hills TOTAL added tris {total}; lifted existing cypresses {nlift}')
    ctx['hills_stats'] = dict(STATS)
    ctx['hills_total'] = total
    return total
