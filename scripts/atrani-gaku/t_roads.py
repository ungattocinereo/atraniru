"""T4: SS163 west and east extensions, new lower road with retaining wall, sea wall with bridge arches
and coves, quay.  Order in the build: t_shore first, then this module.

Constants below are centrelines (x, y, z).  SS163_WEST / SS163_EAST are the work-order values.
LOWER_ROAD is the work-order polyline adjusted so that the sea-side deck edge lies exactly on the
cliff-foot line C (centre = C offset 3 m uphill); the old values are kept in LOWER_ROAD_ORDER.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import gk
import t45util as U
from meshkit import Part

SS163_WEST = [(-75, -96, 16.0), (-88, -104, 16.5), (-100, -116, 17.0), (-112, -128, 17.5), (-128, -141, 18.0),
              (-145, -143, 18.5), (-163, -150, 19.0), (-178, -164, 19.5), (-181, -185, 20.0), (-181, -225, 20.0),
              (-181, -260, 20.0), (-182, -340, 20.0)]   # runs on south past the edge of the full-bleed hero frame
SS163_EAST = [(106, 113, 17.0), (120, 121, 17.0), (135, 131, 17.0), (160, 140, 17.0), (185, 150, 17.0),
              (205, 152, 17.0)]
LOWER_ROAD_ORDER = [(-128, -141, 18.0), (-112, -134, 15.5), (-96, -124, 13.0), (-82, -111, 11.0), (-70, -97, 9.5),
                    (-59, -82, 8.0), (-55, -66, 6.2), (-52, -52, 4.6), (-46, -41, 3.6), (-38, -33, 3.2),
                    (-30, -24, 3.1), (-28, -15, 3.1)]
LOWER_ROAD = [(-128.0, -141.0, 18.0), (-121.0, -144.8, 17.0), (-102.6, -134.5, 14.4), (-91.1, -125.8, 12.6),
              (-74.3, -106.1, 10.0), (-62.6, -92.5, 8.7), (-57.9, -79.1, 7.8), (-53.9, -65.2, 6.0),
              (-52.0, -52.0, 4.6), (-46.0, -41.0, 3.6), (-38.0, -33.0, 3.2), (-30.0, -24.0, 3.1),
              (-28.0, -15.0, 3.1)]

PAR_H = 0.9        # parapet height
PAR_T = 0.4        # parapet thickness
SLAB = 0.6         # deck slab thickness
FLOOR_SEA = -3.2   # bottom of sea walls

BIG_ARCH = dict(c=(-80.5, -118.0), half=10.0, spring=4.0, crown=9.0, floor=-2.0)
SMALL_ARCH = dict(c=(-65.0, -100.0), half=3.0, spring=2.5, crown=5.5, floor=1.2)
# Round 2 (realism-sheet.md section 3: the lower road has 3 arches, wide-low, small, medium from west to east):
# the medium one, east of the quay, water runs in. Its cove is only as deep as the road is wide (no terrain hole behind).
MID_ARCH = dict(c=(-55.9, -72.0), half=3.6, spring=1.6, crown=4.4, floor=-2.0, depth=4.5)
COVE_DEPTH = 7.0
QUAY = [(-55, -80), (-60, -94), (-72, -108), (-67, -112), (-55, -98), (-50, -82)]


# ---------------------------------------------------------------- geometry helpers
def resample(ctrl, step=2.0):
    pts = gk.polyline_resample(ctrl, step)
    return [(p.x, p.y, p.z) for p in pts]


def frames(P):
    n = len(P)
    T = []
    for i in range(n):
        a = P[max(i - 1, 0)]; b = P[min(i + 1, n - 1)]
        t = np.array([b[0] - a[0], b[1] - a[1]]); t /= np.linalg.norm(t) + 1e-12
        T.append(t)
    T = np.array(T)
    L = np.stack([-T[:, 1], T[:, 0]], axis=1)    # left normal
    return T, L


def ground(x, y, names=('terrain',)):
    return gk.ground_z(float(x), float(y), names, default=None)


def smooth_z(z, k=3, passes=3):
    z = np.array(z, float)
    for _ in range(passes):
        zz = z.copy()
        for i in range(len(z)):
            a = max(0, i - k); b = min(len(z), i + k + 1)
            zz[i] = z[a:b].mean()
        zz[0] = z[0]; zz[-1] = z[-1]
        z = zz
    return z


def carve(terrain, c, z, nsea, hw_up, hw_sea, tag):
    """Lower terrain vertices in the corridor to deck - SLAB so the deck never sinks into the ground."""
    co = U.get_co(terrain)
    line = [(c[i][0], c[i][1]) for i in range(len(c))]
    xs = np.array([p[0] for p in line]); ys = np.array([p[1] for p in line])
    bx0, bx1 = xs.min() - 12, xs.max() + 12
    by0, by1 = ys.min() - 12, ys.max() + 12
    cand = np.where((co[:, 0] > bx0) & (co[:, 0] < bx1) & (co[:, 1] > by0) & (co[:, 1] < by1))[0]
    P = co[cand, :2]
    d, seg, t = U.dist_polyline(P, line, with_t=True)
    changed = 0
    for j, vi in enumerate(cand):
        k = seg[j]; tt = t[j]
        q = np.array(line[k]) + tt * (np.array(line[k + 1]) - np.array(line[k]))
        ns = nsea[k] * (1 - tt) + nsea[k + 1] * tt
        lat = float((P[j] - q) @ ns)
        zd = z[k] * (1 - tt) + z[k + 1] * tt
        if -(hw_up + 4.5) <= lat <= hw_sea + 0.8 and (0 < tt < 1 or d[j] < hw_up + 2):
            if co[vi, 2] > zd - SLAB - 0.05:
                co[vi, 2] = zd - SLAB - 0.05
                changed += 1
    U.set_co(terrain, co)
    gk.forget('terrain')
    gk.log(f'T4 carve {tag}: terrain verts lowered', changed)
    return changed


def build_road(name, ctrl, hw_up, hw_sea, sea_left, coll, mats, snap=True, names=('terrain',),
               skip_sea=None, skip_up=None, sea_wall=True, onC=None, terrain=None):
    """Deck + two solid parapets (+ sea wall to the ground).  Returns dict with sample data."""
    P = resample(ctrl, 2.0)
    N = len(P)
    c = np.array([[p[0], p[1]] for p in P])
    zn = np.array([p[2] for p in P])
    if snap:
        gz = np.array([ground(p[0], p[1], names) or zn[i] for i, p in enumerate(P)])
        zs = np.clip(zn, gz - 1.5, gz + 1.5)
        z = np.clip(smooth_z(zs, 2, 2), gz - 1.5, gz + 1.5)
        dev = np.abs(z - gz)
        gk.log(f'T4 {name}: samples {N}, z vs terrain max dev {dev.max():.2f} mean {dev.mean():.2f}, '
               f'shift from nominal max {np.abs(z - zn).max():.2f}')
    else:
        z = zn
    T, Lft = frames(P)
    nsea = Lft if sea_left else -Lft
    if terrain is not None:
        carve(terrain, c, z, nsea, hw_up, hw_sea, name)
    U_ = c - nsea * hw_up
    E_ = c + nsea * hw_sea
    # bottoms
    bot_s = np.zeros(N); bot_u = np.zeros(N)
    for i in range(N):
        sea_pts = [E_[i] + nsea[i] * d for d in (0.5, 1.5, 3.0)]
        up_pts = [U_[i] - nsea[i] * d for d in (0.5, 1.5)]
        gs = [ground(p[0], p[1], names) for p in sea_pts]
        gu = [ground(p[0], p[1], names) for p in up_pts]
        gs = [g for g in gs if g is not None]; gu = [g for g in gu if g is not None]
        bs = min([z[i] - SLAB] + [g - 1.0 for g in gs]) if gs else z[i] - SLAB - 3
        bu = min([z[i] - SLAB] + [g - 1.0 for g in gu]) if gu else z[i] - SLAB
        if onC is not None and onC[i]:
            bs = FLOOR_SEA
        bot_s[i] = max(bs, FLOOR_SEA); bot_u[i] = max(bu, FLOOR_SEA)
    p = Part()

    def V(a, zz):
        return (float(a[0]), float(a[1]), float(zz))
    # deck
    for i in range(N - 1):
        p.quad(V(U_[i], z[i]), V(E_[i], z[i]), V(E_[i + 1], z[i + 1]), V(U_[i + 1], z[i + 1]))
    # parapets
    def run_ok(i, skip):
        if not skip:
            return True
        pm = (c[i] + c[i + 1]) / 2
        return math.hypot(pm[0] - skip[0][0], pm[1] - skip[0][1]) > skip[1]

    for i in range(N - 1):
        j = i + 1
        # sea parapet: top, inner face, outer face
        if run_ok(i, skip_sea):
            Ei = E_[i] - nsea[i] * PAR_T; Ej = E_[j] - nsea[j] * PAR_T
            p.quad(V(Ei, z[i] + PAR_H), V(E_[i], z[i] + PAR_H), V(E_[j], z[j] + PAR_H), V(Ej, z[j] + PAR_H))
            p.quad(V(Ei, z[i]), V(Ei, z[i] + PAR_H), V(Ej, z[j] + PAR_H), V(Ej, z[j]))
            if sea_wall:
                p.quad(V(E_[i], bot_s[i]), V(E_[j], bot_s[j]), V(E_[j], z[j] + PAR_H), V(E_[i], z[i] + PAR_H))
        # uphill parapet
        if run_ok(i, skip_up):
            Ui = U_[i] + nsea[i] * PAR_T; Uj = U_[j] + nsea[j] * PAR_T
            p.quad(V(U_[i], z[i] + PAR_H), V(Ui, z[i] + PAR_H), V(Uj, z[j] + PAR_H), V(U_[j], z[j] + PAR_H))
            p.quad(V(Ui, z[i]), V(Uj, z[j]), V(Uj, z[j] + PAR_H), V(Ui, z[i] + PAR_H))
            p.quad(V(U_[i], bot_u[i]), V(U_[i], z[i] + PAR_H), V(U_[j], z[j] + PAR_H), V(U_[j], bot_u[j]))
    # slab edge on the uphill side where the parapet is skipped is not needed; close both ends
    for i in (0, N - 1):
        p.quad(V(U_[i], z[i]), V(U_[i], z[i] - SLAB), V(E_[i], z[i] - SLAB), V(E_[i], z[i]))
    p.fm = [0] * len(p.f)
    ob = p.to_object(name, coll, mats)
    return dict(P=P, c=c, z=z, nsea=nsea, E=E_, U=U_, bot_s=bot_s, N=N, ob=ob)


# ---------------------------------------------------------------- arches, coves, sea wall
def arch_z(a, s):
    """Intrados height at local coordinate s (-half..half)."""
    h, sp, cr = a['half'], a['spring'], a['crown']
    r = cr - sp
    R = (h * h + r * r) / (2 * r)
    cz = sp + r - R
    return cz + math.sqrt(max(R * R - s * s, 0.0))


def build_bridge(road, coll, mats, rnd):
    """Sea wall exactly along the sea edge with the two arch openings, plus the coves behind them."""
    E = road['E']; z = road['z']; N = road['N']
    c = road['c']; nsea = road['nsea']
    # cumulative arclength along E
    s = np.zeros(N)
    for i in range(1, N):
        s[i] = s[i - 1] + float(np.hypot(*(E[i] - E[i - 1])))

    def s_of(pt):
        d, k, t, q, _ = U.nearest_on_poly(pt, [tuple(e) for e in E])
        return s[k] + t * (s[k + 1] - s[k]), d

    arches = []
    for a in (BIG_ARCH, SMALL_ARCH, MID_ARCH):
        sc, d = s_of(a['c'])
        arches.append(dict(a=a, s0=sc - a['half'], s1=sc + a['half'], sc=sc, d=d))
        gk.log('T4 arch', a['c'], 'distance of centre to the sea edge', round(d, 2), 's', round(sc, 1))

    def interp(sv, arr):
        return np.array([np.interp(sv, s, arr[:, 0]), np.interp(sv, s, arr[:, 1])])

    def interp1(sv, arr):
        return float(np.interp(sv, s, arr))

    # fine sample list with exact arch boundaries
    breaks = set(np.round(np.arange(0, s[-1], 0.5), 4).tolist()) | set(np.round(s, 4).tolist())
    for A_ in arches:
        breaks.add(round(A_['s0'], 4)); breaks.add(round(A_['s1'], 4))
    ss = sorted(b for b in breaks if 0 <= b <= s[-1] + 1e-6)
    p = Part()
    bot_arr = road['bot_s']

    def inside(sv):
        for A_ in arches:
            if A_['s0'] - 1e-6 <= sv <= A_['s1'] + 1e-6:
                return A_
        return None

    for k in range(len(ss) - 1):
        sa, sb = ss[k], ss[k + 1]
        if sb - sa < 1e-5:
            continue
        mid = 0.5 * (sa + sb)
        A_ = inside(mid)
        pa, pb = interp(sa, E), interp(sb, E)
        ta = interp1(sa, z) + PAR_H; tb = interp1(sb, z) + PAR_H
        ba = max(interp1(sa, bot_arr), FLOOR_SEA); bb = max(interp1(sb, bot_arr), FLOOR_SEA)
        if A_ is None:
            p.quad((pa[0], pa[1], ba), (pb[0], pb[1], bb), (pb[0], pb[1], tb), (pa[0], pa[1], ta))
        else:
            a = A_['a']
            la = arch_z(a, sa - A_['sc']); lb = arch_z(a, sb - A_['sc'])
            fl = a['floor']
            p.quad((pa[0], pa[1], ba), (pb[0], pb[1], bb), (pb[0], pb[1], fl), (pa[0], pa[1], fl))
            p.quad((pa[0], pa[1], la), (pb[0], pb[1], lb), (pb[0], pb[1], tb), (pa[0], pa[1], ta))
    # fix: the sill quad above is written with top at floor; ensure floor >= bottom
    p.fm = [0] * len(p.f)
    ob = p.to_object('gk_bridge', coll, mats)

    # coves
    cp = Part()
    footprints = []
    for A_ in arches:
        a = A_['a']
        P0 = interp(A_['s0'], E); P1 = interp(A_['s1'], E)
        u = (P1 - P0) / np.linalg.norm(P1 - P0)
        sc_idx = int(np.argmin(np.abs(s - A_['sc'])))
        ns = nsea[sc_idx]
        d = np.array([u[1], -u[0]])
        if np.dot(d, ns) > 0:          # d must point inland, away from the sea
            d = -d
        h = a['half']
        prof = [(-h, a['floor']), (-h, a['spring'])]
        n = 14
        for i in range(1, n):
            sl = -h + 2 * h * i / n
            prof.append((sl, arch_z(a, sl)))
        prof += [(h, a['spring']), (h, a['floor'])]
        m = len(prof)
        cd = a.get('depth', COVE_DEPTH)
        depths = [0.0, 2.2 * cd / COVE_DEPTH, 4.6 * cd / COVE_DEPTH, cd]
        rings = []
        for di, dep in enumerate(depths):
            ring = []
            for (sl, zz) in prof:
                if di == 0:
                    q = P0 + u * (sl + h) + d * dep
                    ring.append((float(q[0]), float(q[1]), float(zz)))
                    continue
                # smooth soffit (fix round 3): same rnd draws as before so later modules keep their sequence, values unused
                rnd.uniform(-0.3, 0.3); rnd.uniform(0.0, 0.6) if di == len(depths) - 1 else None
                if zz > a['floor'] + 0.01:
                    rnd.uniform(-0.2, 0.2)
                jd = jz = 0.0
                sl2 = sl
                q = P0 + u * (sl2 + h) + d * (dep + jd)
                ring.append((float(q[0]), float(q[1]), float(zz + jz)))
            rings.append(ring)
        for di in range(len(rings) - 1):
            for i in range(m - 1):
                cp.quad(rings[di][i], rings[di][i + 1], rings[di + 1][i + 1], rings[di + 1][i])
        cp.quad(rings[0][0], rings[0][m - 1], rings[-1][m - 1], rings[-1][0])          # floor
        back = rings[-1]
        rnd.uniform(0.6, 1.2); rnd.uniform(0.6, 1.2)
        bs = cp.add(back)                      # back wall: one flat polygon instead of a triangle fan
        cp.face([bs + i for i in reversed(range(m))])
        rect = [P0 + u * (-1.0), P0 + u * (2 * h + 1.0), P0 + u * (2 * h + 1.0) + d * (cd + 1.5),
                P0 + u * (-1.0) + d * (cd + 1.5)]
        footprints.append([(float(r[0]), float(r[1])) for r in rect])
    cp.fm = [0] * len(cp.f)
    ob2 = cp.to_object('gk_bridge_coves', coll, [gk.mat('gaku_dark_west', (0.16, 0.16, 0.17))])   # dark soffit: the arches read as openings
    return footprints, arches


def remove_terrain_over(terrain, polys, label):
    n = 0
    bm = bmesh.new(); bm.from_mesh(terrain.data)
    kill = []
    for f in bm.faces:
        ctr = f.calc_center_median()
        pt = np.array([[ctr.x, ctr.y]])
        for poly in polys:
            if U.inside_poly(pt, poly)[0]:
                kill.append(f); break
    bmesh.ops.delete(bm, geom=kill, context='FACES_ONLY')
    lv = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=lv, context='VERTS')
    bm.to_mesh(terrain.data); bm.free(); terrain.data.update()
    gk.log(f'T4 terrain faces removed over {label}:', len(kill))
    gk.forget('terrain')


# ---------------------------------------------------------------- quay
def build_quay(coll, mats, rnd):
    ring = [tuple(q) for q in QUAY]
    area = sum(ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1] for i in range(len(ring)))
    if area < 0:
        ring = ring[::-1]
    p = Part()
    p.prism(ring, FLOOR_SEA, 1.2, cap_bot=False)
    # two bollards on the seaward edge
    edge = [(-55.0, -98.0), (-67.0, -112.0)]
    for t in (0.3, 0.7):
        bx = edge[0][0] + (edge[1][0] - edge[0][0]) * t + 0.9
        by = edge[0][1] + (edge[1][1] - edge[0][1]) * t - 0.6
        k = 8
        rr = [(bx + 0.25 * math.cos(2 * math.pi * i / k), by + 0.25 * math.sin(2 * math.pi * i / k)) for i in range(k)]
        p.prism(rr, 1.2, 1.75)
    # stair to the water on the seaward edge, middle of the long side (4 steps)
    e = np.array([-12.0, -14.0]); e /= np.linalg.norm(e)
    nn = np.array([-e[1], e[0]])
    if nn[0] < 0:
        nn = -nn                                  # point seaward (east)
    mid = np.array([-55.0, -98.0]) + (np.array([-67.0, -112.0]) - np.array([-55.0, -98.0])) * 0.5
    for k in range(4):
        cc = mid + nn * (0.45 * k + 0.225)
        p.obox((float(cc[0]), float(cc[1])), (float(e[0]), float(e[1])), 1.8, 0.45, FLOOR_SEA, 1.2 - 0.45 * (k + 1))
    p.fm = [0] * len(p.f)
    p.to_object('gk_quay', coll, mats)



# ---------------------------------------------------------------- junction of the old SS163 and the west extension
OLD_END_HILL = (-78.8, -93.7)     # old deck end edge, hill side
OLD_END_SEA = (-74.0, -95.7)      # old deck end edge, sea side
OLD_WALL_END = (-72.7, -96.2)     # old sea wall end (bottom z -0.6, deck z 16.2)
OLD_DECK_Z = 16.2


def west_junction(west, coll, mats):
    """Fill the wedge between the old SS163 end and the start cap of gk_ss163_west: deck patch, sea parapet and
    wall, so the road is unbroken and no hanging slab shows."""
    E0 = west['E'][0]; U0 = west['U'][0]; z0 = float(west['z'][0]); bs0 = float(west['bot_s'][0])
    zd = OLD_DECK_Z - 0.03
    p = Part()

    def V(a, zz):
        return (float(a[0]), float(a[1]), float(zz))
    p.quad(V(OLD_END_HILL, zd), V(U0, z0 + 0.02), V(E0, z0 + 0.02), V(OLD_END_SEA, zd))
    p.quad(V(OLD_END_SEA, zd), V(E0, z0 + 0.02), V(OLD_WALL_END, zd), V(OLD_WALL_END, zd))   # degenerate guard
    # sea parapet from the old wall end to the west road's sea edge, solid, 0.9 high
    a = np.array(OLD_WALL_END, float); b = np.array(E0, float)
    t = (b - a) / np.linalg.norm(b - a)
    nin = np.array([t[1], -t[0]])                 # perpendicular; pick the side towards the road (west / uphill)
    if nin[0] > 0:
        nin = -nin
    ai, bi = a + nin * PAR_T, b + nin * PAR_T
    za, zb = OLD_DECK_Z, z0
    p.quad(V(a, za + PAR_H), V(b, zb + PAR_H), V(bi, zb + PAR_H), V(ai, za + PAR_H))       # top
    p.quad(V(ai, za), V(bi, zb), V(bi, zb + PAR_H), V(ai, za + PAR_H))                     # inner face
    p.quad(V(a, -0.6), V(b, bs0), V(b, zb + PAR_H), V(a, za + PAR_H))                      # sea wall
    # fill the deck wedge under the parapet foot
    # fill the deck wedge under the parapet foot
    p.quad(V(OLD_END_SEA, zd), V(E0, z0 + 0.02), V(b, zb + 0.02), V(a, za - 0.02))
    p.fm = [0] * len(p.f)
    ob = p.to_object('gk_ss163_junction', coll, mats[:1])
    gk.log('T4 west junction patch: E0', tuple(round(float(x), 2) for x in E0), 'U0',
           tuple(round(float(x), 2) for x in U0), 'z0', round(z0, 2))
    return ob


ARCADE_FOOT = [(-60.04, -46.25), (-58.14, -39.37), (-57.65, -37.73), (-55.45, -31.10), (-54.86, -29.61),
               (-51.62, -24.29), (-50.60, -22.97), (-46.08, -17.57), (-44.96, -16.29), (-40.39, -12.27)]
PLAZA_Z = 2.8


def clean_west_terrain(terrain, low_ctrl):
    """Remove the spikes, wedges and pyramids on the west bank: (a) in and in front of arcade bays 1-4 the
    ground becomes the plain plaza level; (b) between the lower road and the old SS163 wall the bank is cut to
    a straight 1:2 ramp from the road edge (peaks only; nothing is raised)."""
    co = U.get_co(terrain)
    P = co[:, :2]; z = co[:, 2].copy()
    # (a) arcade front
    foot = [tuple(p) for p in ARCADE_FOOT]
    d, seg, t = U.dist_polyline(P, foot, with_t=True)
    q = np.array([np.array(foot[k]) + tt * (np.array(foot[k + 1]) - np.array(foot[k])) for k, tt in zip(seg, t)])
    tang = np.array([np.array(foot[k + 1]) - np.array(foot[k]) for k in seg])
    tang /= np.linalg.norm(tang, axis=1)[:, None]
    nrm = np.stack([tang[:, 1], -tang[:, 0]], axis=1)             # towards the sea (east side)
    if nrm[:, 0].mean() < 0:
        nrm = -nrm
    sd = np.einsum('ij,ij->i', P - q, nrm)
    inreg = (sd > -3.4) & (sd < 8.0) & (P[:, 1] < -10.0) & (P[:, 1] > -48.0) & (z > 1.9) & (z < 12.0)
    z[inreg] = PLAZA_Z
    back = (sd <= -3.4) & (sd > -12.0) & (P[:, 1] < -10.0) & (P[:, 1] > -50.0) & (z > PLAZA_Z)
    z[back] = np.minimum(z[back], PLAZA_Z + (-3.4 - sd[back]) * 0.6)      # hill behind the panels rises gently from the plaza
    gk.log('T4 west terrain: arcade front verts set to plaza level', int(inreg.sum()))
    # (b) bank between the lower road and the old wall
    cl = [(p[0], p[1]) for p in low_ctrl]
    dl, segl, tl = U.dist_polyline(P, cl, with_t=True)
    zr = np.array([low_ctrl[k][2] * (1 - tt) + low_ctrl[min(k + 1, len(low_ctrl) - 1)][2] * tt for k, tt in zip(segl, tl)])
    tr = np.array([np.array(cl[min(k + 1, len(cl) - 1)]) - np.array(cl[k]) for k in segl])
    tr /= np.linalg.norm(tr, axis=1)[:, None] + 1e-9
    qq = np.array([np.array(cl[k]) + tt * (np.array(cl[min(k + 1, len(cl) - 1)]) - np.array(cl[k])) for k, tt in zip(segl, tl)])
    side = np.einsum('ij,ij->i', P - qq, np.stack([-tr[:, 1], tr[:, 0]], axis=1))     # left of travel = uphill (west)
    bank = (side > 3.0) & (dl < 16.0) & (P[:, 1] < -47.0) & (P[:, 1] > -92.0) & (z > 0.0)
    ramp = zr + 0.5 * (dl - 3.0) + 0.3
    cut = bank & (z > ramp)
    z[cut] = ramp[cut]
    gk.log('T4 west terrain: bank verts cut to the ramp', int(cut.sum()))
    co[:, 2] = z
    U.set_co(terrain, co)
    gk.forget('terrain')


# ---------------------------------------------------------------- run
def old_road_cleanup(shore):
    boxes, labels = gk.island_boxes(shore)
    ids = [i for i, n, mn, mx in boxes
           if n in (1689, 146) and mn[0] > -76 and mx[0] < -20 and mn[1] < -80 and mx[2] > 16]
    ids += [i for i, n, mn, mx in boxes if n == 146 and mn[0] > -76 and mx[0] < -26 and mn[1] < -80 and mx[2] > 15 and i not in ids]
    ids = set(ids)
    gk.log('T4 old Strada inferiore islands', sorted(ids))
    nd = U.delete_faces_mask(shore, lambda f: labels[f.verts[0].index] in ids and f.calc_center_median().y < -14.0)
    gk.log('T4 old lower road faces deleted (y < -14):', nd)
    gk.forget()


def run():
    rnd = gk.rng('roads')
    C = gk.coll()
    terrain = bpy.data.objects['terrain']
    shore = bpy.data.objects['shore']
    m_wall = gk.mat('Muratura delle arcate')
    m_road = gk.mat('Pietra, sabbia e selciato')
    m_rock = gk.mat('Scoglio calcareo')
    gk.forget()

    old_road_cleanup(shore)

    # SS163 west and east: 7 m deck (3.5 each side), sea on the left going west, on the right going east
    west = build_road('gk_ss163_west', SS163_WEST, 3.5, 3.5, True, C, [m_wall], snap=True,
                      skip_sea=((-128.0, -141.0), 7.5), terrain=terrain)
    gk.forget('terrain')
    east = build_road('gk_ss163_east', SS163_EAST, 3.5, 3.5, False, C, [m_wall], snap=True, terrain=terrain)
    gk.forget('terrain')

    # lower road: 6 m deck, sea edge on line C
    lr = resample(LOWER_ROAD, 2.0)
    onC = np.array([U.dist_polyline(np.array([[p[0], p[1]]]), U.C_LINE)[0] < 3.3 and p[1] < -66 and p[0] < -53 for p in lr])
    # sea edge points onC: sample centre -> edge exactly 3 m from C: use distance of the edge point
    ordz = np.array([p[2] for p in lr])
    low = build_road('gk_lower_road', LOWER_ROAD, 3.0, 3.0, False, C, [m_wall], snap=False,
                     names=('terrain', 'shore'), skip_up=((-128.0, -141.0), 9.0), sea_wall=False, onC=None,
                     terrain=terrain)
    # the sea wall for the lower road is built by build_bridge from the sea edge; give it the ground bottoms
    # onC samples go to FLOOR_SEA
    E = low['E']
    for i in range(low['N']):
        d = U.dist_polyline(np.array([[E[i][0], E[i][1]]]), U.C_LINE)[0]
        if d < 1.0 and E[i][1] < -66:
            low['bot_s'][i] = FLOOR_SEA
    fps, arches = build_bridge(low, C, [m_wall, m_rock], rnd)
    remove_terrain_over(terrain, fps, 'coves')
    build_quay(C, [m_wall], rnd)
    west_junction(west, C, [m_wall])
    clean_west_terrain(terrain, LOWER_ROAD)
    import t_west
    t_west.west_plaza(terrain, C, m_road)
    gk.forget()
