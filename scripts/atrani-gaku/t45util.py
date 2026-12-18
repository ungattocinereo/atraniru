"""Helpers private to t_shore.py / t_roads.py (planar geometry on numpy arrays)."""
import math
import numpy as np
import bpy
import bmesh


def get_co(obj):
    me = obj.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    return co.reshape(-1, 3)


def set_co(obj, co):
    obj.data.vertices.foreach_set('co', co.reshape(-1).astype(np.float32))
    obj.data.update()


def inside_poly(P, poly):
    """Vectorised even-odd test. P (n,2), poly list of (x,y)."""
    x = P[:, 0]; y = P[:, 1]
    res = np.zeros(len(P), dtype=bool)
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i][0], poly[i][1]
        xj, yj = poly[j][0], poly[j][1]
        cond = ((yi > y) != (yj > y))
        with np.errstate(divide='ignore', invalid='ignore'):
            xint = (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi
        res ^= cond & (x < xint)
        j = i
    return res


def dist_polyline(P, line, with_t=False):
    """Min distance of P (n,2) to polyline; optionally returns (seg index, t clamp) of the nearest."""
    best = np.full(len(P), 1e18)
    bi = np.zeros(len(P), dtype=int)
    bt = np.zeros(len(P))
    for k in range(len(line) - 1):
        a = np.array(line[k][:2], float); b = np.array(line[k + 1][:2], float)
        ab = b - a
        L2 = float(ab @ ab)
        t = np.clip(((P - a) @ ab) / (L2 + 1e-12), 0, 1)
        q = a + t[:, None] * ab
        d = np.hypot(*(P - q).T)
        m = d < best
        best[m] = d[m]; bi[m] = k; bt[m] = t[m]
    if with_t:
        return best, bi, bt
    return best


def smoothstep(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def nearest_on_poly(p, line):
    """Nearest point on polyline for a single 2D point: (dist, seg, t, (x,y), s_along)."""
    best = None
    s0 = 0.0
    for k in range(len(line) - 1):
        a = np.array(line[k][:2], float); b = np.array(line[k + 1][:2], float)
        ab = b - a; L = float(np.hypot(*ab))
        t = float(np.clip(((np.array(p[:2]) - a) @ ab) / (L * L + 1e-12), 0, 1))
        q = a + t * ab
        d = float(np.hypot(*(np.array(p[:2]) - q)))
        if best is None or d < best[0]:
            best = (d, k, t, (float(q[0]), float(q[1])), s0 + t * L)
        s0 += L
    return best


def poly_len(line):
    return sum(math.hypot(line[k + 1][0] - line[k][0], line[k + 1][1] - line[k][1]) for k in range(len(line) - 1))


def island_labels(obj):
    from gk import islands
    return islands(obj)[0]


def translate_islands(obj, kill_labels, labels, delta):
    co = get_co(obj)
    m = np.isin(labels, list(kill_labels))
    co[m] += np.array(delta, float)
    set_co(obj, co)
    return int(m.sum())


def delete_verts(obj, mask):
    bm = bmesh.new(); bm.from_mesh(obj.data); bm.verts.ensure_lookup_table()
    dv = [bm.verts[i] for i in np.where(mask)[0]]
    bmesh.ops.delete(bm, geom=dv, context='VERTS')
    bm.to_mesh(obj.data); bm.free(); obj.data.update()
    return len(dv)


def delete_faces_mask(obj, pred):
    """pred(center np array(3), vert label list)->bool ; delete faces."""
    bm = bmesh.new(); bm.from_mesh(obj.data)
    df = [f for f in bm.faces if pred(f)]
    bmesh.ops.delete(bm, geom=df, context='FACES')
    # remove loose verts
    lv = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=lv, context='VERTS')
    bm.to_mesh(obj.data); bm.free(); obj.data.update()
    return len(df)


def add_boulder(bm, c, size, rnd, flat=0.7, stretch=(1.0, 1.0, 1.0)):
    """Rough boulder: deformed icosphere centred c, radius ~size/2, flat bottom."""
    geo = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    vs = [v for v in geo['verts']]
    sx = size / 2 * stretch[0] * rnd.uniform(0.9, 1.15)
    sy = size / 2 * stretch[1] * rnd.uniform(0.9, 1.15)
    sz = size / 2 * stretch[2] * flat * rnd.uniform(0.85, 1.1)
    rot = rnd.uniform(0, math.tau)
    cr, sr = math.cos(rot), math.sin(rot)
    for v in vs:
        j = rnd.uniform(0.82, 1.12)
        x, y, z = v.co.x * j, v.co.y * j, v.co.z * rnd.uniform(0.85, 1.1)
        if z < -0.55:
            z = -0.55 + (z + 0.55) * 0.3
        x, y = x * sx, y * sy
        v.co.x = c[0] + x * cr - y * sr
        v.co.y = c[1] + x * sr + y * cr
        v.co.z = c[2] + z * sz
    return vs


# ---- shared scene constants (work order T4/T5) ----
# cliff-foot line C and its continuation, sea side = east / south
C_LINE = [(-51, -66), (-55, -80), (-60, -94), (-72, -108), (-89, -128), (-101, -137), (-126, -151)]
C_EXT = [(-126, -151), (-148, -155), (-166, -163), (-170, -172), (-172, -190), (-172, -240)]
# new beach waterline (z = 0)
W_LINE = [(-50, -68), (-36, -58), (-22, -60), (-8, -70), (2, -75), (10, -62), (20, -46), (30, -34), (44, -30)]
# sea polygon S: everything seaward of C, C_EXT and the waterline
S_POLY = (list(reversed(C_EXT)) + list(reversed(C_LINE[:-1])) + W_LINE
          + [(46, -30), (46, -240)])
SEA_FLOOR = -3.0
# Dragone bed axis
BED_A = (-8.0, -18.0)
BED_B = (4.5, -74.0)
BED_ZA, BED_ZB = 1.0, -0.3
