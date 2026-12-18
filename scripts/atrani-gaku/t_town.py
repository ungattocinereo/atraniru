"""T8 town detail: parapet posts, roof parapets / hipped / vaults, long house.

Run through build_stage1.py (module name t_town). Seed via gk.rng(). All new geometry in gaku_stage1.
Objects: gk_parapet_posts, gk_roof_parapets, gk_roof_hipped, gk_roof_vaults, gk_long_house.
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gk  # noqa: E402
from meshkit import Part  # noqa: E402

# fallback centrelines from the work order (T4a, T4b, T4c); t_roads constants win when importable
_WEST = [(-75, -96, 16.0), (-88, -104, 16.5), (-100, -116, 17.0), (-112, -128, 17.5), (-128, -141, 18.0),
         (-145, -143, 18.5), (-163, -150, 19.0), (-178, -164, 19.5), (-181, -185, 20.0), (-181, -225, 20.0),
         (-181, -260, 20.0)]
_EAST = [(106, 113, 17.0), (120, 121, 17.0), (135, 131, 17.0), (160, 140, 17.0), (185, 150, 17.0), (205, 152, 17.0)]
_LOWER = [(-128, -141, 18.0), (-112, -134, 15.5), (-96, -124, 13.0), (-82, -111, 11.0), (-70, -97, 9.5),
          (-59, -82, 8.0), (-55, -66, 6.2), (-52, -52, 4.6), (-46, -41, 3.6), (-38, -33, 3.2),
          (-30, -24, 3.1), (-28, -15, 3.1)]

POST = 0.35
POST_H = 1.0
POST_STEP = 2.0
POST_NEW = 0.25        # posts on the new roads: thin piers on the continuous 0.9 m wall
POST_H_NEW = 0.45
POST_STEP_NEW = 2.5
PARAPET_H = 0.8
PARAPET_T = 0.25
BASE_Z_MIN = 8.0          # roofs lower than this are not houses (beach, piazza)
SEA_SIDE = {'west': 'left', 'east': 'right', 'lower': 'right'}   # side of the listed direction facing the sea


# ----------------------------------------------------------------------------------------------- helpers
def _roads():
    try:
        import t_roads
        w = getattr(t_roads, 'SS163_WEST', None) or _WEST
        e = getattr(t_roads, 'SS163_EAST', None) or _EAST
        lo = getattr(t_roads, 'LOWER_ROAD', None) or _LOWER
        src = 't_roads'
        return list(w), list(e), list(lo), src
    except Exception as ex:  # noqa: BLE001
        return _WEST, _EAST, _LOWER, f'fallback ({type(ex).__name__})'


def _obj_bvh(name):
    ob = bpy.data.objects.get(name)
    if ob is None:
        return None
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    M = ob.matrix_world
    t = BVHTree.FromPolygons([M @ v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    return t


# ----------------------------------------------------------------------------------------------- (a) posts
def _existing_rail():
    """Sea-side parapet line of the old SS163 deck: list of (x, y, topz, nx, ny)."""
    sh = bpy.data.objects['shore']
    boxes, labels = gk.island_boxes(sh)
    me = sh.data
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    cand = [b for b in boxes if b[1] == 576 and b[2][2] > 13.0 and b[2][0] < -70 and b[3][0] > 90]
    cand.sort(key=lambda b: b[2][0])
    if len(cand) < 2:
        gk.log('posts: SS163 deck islands not found, old deck skipped', len(cand))
        return []
    carr, kerb = cand[0][0], cand[1][0]            # carriageway (x-min -78.8), sea-side kerb (x-min -74.0)
    rail = [b for b in boxes if b[1] == 1195 and b[2][0] < -70 and b[3][0] > 90 and b[3][2] > 16]
    rail_id = rail[0][0] if rail else None
    kc = KDTree(int((labels == carr).sum()))
    for i in np.where(labels == carr)[0]:
        kc.insert(Vector((co[i][0], co[i][1], 0.0)), int(i))
    kc.balance()
    outer = set()
    for i in np.where(labels == kerb)[0]:
        _, _, d = kc.find(Vector((co[i][0], co[i][1], 0.0)))
        if d > 0.15:
            outer.add(int(i))
    adj = {i: [] for i in outer}
    for e in me.edges:
        a, b = e.vertices
        if a in outer and b in outer:
            adj[a].append(b); adj[b].append(a)
    # longest chain: start at the end vertex (degree 1) with the lowest x, walk
    ends = [i for i in outer if len(adj[i]) == 1]
    start = min(ends, key=lambda i: co[i][0]) if ends else min(outer, key=lambda i: co[i][0])
    chain = [start]; seen = {start}
    while True:
        nxt = [j for j in adj[chain[-1]] if j not in seen]
        if not nxt:
            break
        chain.append(nxt[0]); seen.add(nxt[0])
    gk.log(f'posts: old SS163 sea-side kerb chain {len(chain)} of {len(outer)} outer verts')
    pts = [(float(co[i][0]), float(co[i][1]), float(co[i][2])) for i in chain]
    # rail top lookup
    kr = KDTree(int((labels == rail_id).sum())) if rail_id is not None else None
    if kr is not None:
        for i in np.where(labels == rail_id)[0]:
            kr.insert(Vector((co[i][0], co[i][1], 0.0)), int(i))
        kr.balance()
    res = gk.polyline_resample(pts, POST_STEP)
    out = []
    for k, p in enumerate(res):
        a = res[max(k - 1, 0)]; b = res[min(k + 1, len(res) - 1)]
        t = (b - a).xy
        if t.length < 1e-6:
            continue
        t.normalize()
        nrm = Vector((t.y, -t.x))                     # right of travel W->E = sea side
        top = p.z + 0.2
        if kr is not None:
            zs = [co[i][2] for _, i, _ in kr.find_range(Vector((p.x + nrm.x * 0.2, p.y + nrm.y * 0.2, 0.0)), 0.8)]
            if zs:
                top = float(max(zs))
        out.append((p.x + nrm.x * 0.2, p.y + nrm.y * 0.2, top, t.x, t.y))
    return out


def _new_road_posts(pts, width, side, tag):
    """Posts on the sea-side parapet of a new road centreline (list of (x,y,z))."""
    sign = 1.0 if side == 'left' else -1.0
    res = gk.polyline_resample(pts, POST_STEP_NEW)
    bv = _obj_bvh({'west': 'gk_ss163_west', 'east': 'gk_ss163_east', 'lower': 'gk_lower_road'}[tag])
    out = []
    off = width / 2 - 0.2
    for k, p in enumerate(res):
        a = res[max(k - 1, 0)]; b = res[min(k + 1, len(res) - 1)]
        t = (b - a).xy
        if t.length < 1e-6:
            continue
        t.normalize()
        nrm = Vector((-t.y, t.x)) * sign
        x, y = p.x + nrm.x * off, p.y + nrm.y * off
        top = p.z + 0.9
        if bv is not None:
            hit = bv.ray_cast(Vector((x, y, p.z + 6.0)), Vector((0, 0, -1)))[0]
            if hit is not None and p.z + 0.45 < hit.z < p.z + 2.0:
                top = hit.z
        out.append((x, y, top, t.x, t.y))
    return out


def build_posts():
    west, east, lower, src = _roads()
    gk.log('posts: road constants from', src)
    allp = []
    old = _existing_rail()
    n_old = len(old)
    allp += old
    nw = _new_road_posts(west, 7.0, SEA_SIDE['west'], 'west')
    ne = _new_road_posts(east, 7.0, SEA_SIDE['east'], 'east')
    nl = _new_road_posts(lower, 6.0, SEA_SIDE['lower'], 'lower')
    allp += nw + ne + nl
    p = Part()
    for x, y, top, tx, ty in old:
        p.obox((x, y), (tx, ty), POST, POST, top - 0.05, top - 0.05 + POST_H)
    for x, y, top, tx, ty in nw + ne + nl:
        p.obox((x, y), (tx, ty), POST_NEW, POST_NEW, top - 0.05, top - 0.05 + POST_H_NEW)
    ob = p.to_object('gk_parapet_posts', gk.coll(), [gk.mat('gaku_masonry')])
    gk.log(f'posts: {len(allp)} (old deck {n_old}, west {len(nw)}, east {len(ne)}, lower {len(nl)}); faces {len(ob.data.polygons)}')
    cen = sum(1 for x, y, *_ in old if -40 <= x <= 38 and -12 <= y <= 8)
    gk.log(f'posts over central arcade (x -40..38): {cen}')
    return len(allp), (old, nw, ne, nl)


# ----------------------------------------------------------------------------------------------- (b) roofs
def _roof_islands():
    """Face-connected islands of flat upward non-tile faces (z > BASE_Z_MIN) of `town` with area > 15 m2."""
    town = bpy.data.objects['town']
    ti = next(i for i, m in enumerate(town.data.materials) if m and m.name.startswith('Coppi'))
    bm = bmesh.new(); bm.from_mesh(town.data); bm.faces.ensure_lookup_table()
    ok = lambda f: f.material_index != ti and f.normal.z > 0.98 and f.calc_center_median().z > BASE_Z_MIN  # noqa: E731
    seen = set(); isl = []
    for f in bm.faces:
        if f.index in seen or not ok(f):
            continue
        st = [f]; seen.add(f.index); comp = []
        while st:
            a = st.pop(); comp.append(a)
            for e in a.edges:
                for b in e.link_faces:
                    if b.index not in seen and ok(b):
                        seen.add(b.index); st.append(b)
        isl.append(comp)
    roofs = []
    for comp in isl:
        area = sum(f.calc_area() for f in comp)
        if area <= 15:
            continue
        fs = set(comp)
        top = sum(f.calc_center_median().z * f.calc_area() for f in comp) / area
        # boundary edges (directed along face winding) whose outside is a lower vertical wall (or open)
        edges = []
        for f in comp:
            for lp in f.loops:
                e = lp.edge
                others = [g for g in e.link_faces if g not in fs]
                if len(e.link_faces) - len(others) != 1:
                    continue                                    # interior edge
                if others:
                    g = others[0]
                    if abs(g.normal.z) < 0.35 and g.calc_center_median().z > top + 0.3:
                        continue                                # wall rising above the roof: no parapet there
                a, b = lp.vert.co.copy(), lp.link_loop_next.vert.co.copy()
                edges.append((a, b))
        pts = np.array([(v.co.x, v.co.y) for f in comp for v in f.verts])
        cen = np.array([sum(f.calc_center_median().x * f.calc_area() for f in comp) / area,
                        sum(f.calc_center_median().y * f.calc_area() for f in comp) / area])
        # minimum-area bounding rectangle by 1 deg rotation sweep
        best = None
        for ang in range(0, 90):
            th = math.radians(ang); c, s = math.cos(th), math.sin(th)
            u = pts @ np.array([c, s]); w = pts @ np.array([-s, c])
            ar = (u.max() - u.min()) * (w.max() - w.min())
            if best is None or ar < best[0]:
                best = (ar, ang, u.min(), u.max(), w.min(), w.max())
        ar, ang, u0, u1, w0, w1 = best
        th = math.radians(ang); c, s = math.cos(th), math.sin(th)
        mid_u, mid_w = (u0 + u1) / 2, (w0 + w1) / 2
        centre = (mid_u * c - mid_w * s, mid_u * s + mid_w * c)
        roofs.append(dict(area=area, top=top, edges=edges, cen=cen, rect=(centre, th, u1 - u0, w1 - w0),
                          fill=area / max(ar, 1e-6), nface=len(comp)))
    bm.free()
    return roofs


def _dist_to_poly(pt, poly):
    best = 1e9
    px, py = pt
    for (ax, ay), (bx, by) in zip(poly, poly[1:]):
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        t = 0 if L2 == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L2))
        best = min(best, math.hypot(px - ax - t * dx, py - ay - t * dy))
    return best


# viaduct / coast line, west end to bastion end, used as the sea reference
COAST = [(-62, -42), (-45, -12), (-37, -9), (0, 0), (37, 5), (48, 2), (60, -12), (77, -14)]
LONG = (-25.0, 10.0, 44.0, 54.0)       # long house x0, x1, y0 (sea facade), y1


def build_roofs(road_rail):
    rng = gk.rng('roofs')
    roofs = _roof_islands()
    n_tile = 25
    gk.log(f'roofs: {len(roofs)} flat roof islands (area > 15 m2, z > {BASE_Z_MIN}), existing tile islands ~{n_tile}')
    x0, x1, y0, y1 = LONG
    # drop roofs that the long house swallows
    live = []
    swallowed = 0
    for r in roofs:
        if x0 - 1.5 < r['cen'][0] < x1 + 1.5 and y0 - 1.0 < r['cen'][1] < y1 + 1.5 and r['top'] < 26:
            r['swallowed'] = True; swallowed += 1
        else:
            r['swallowed'] = False
        live.append(r)
    gk.log(f'roofs: {swallowed} flat roofs lie inside the long house footprint (excluded)')
    rail_xy = [(p[0], p[1]) for p in road_rail]
    for r in live:
        r['sea'] = _dist_to_poly(tuple(r['cen']), COAST)
        r['road'] = min((math.hypot(r['cen'][0] - x, r['cen'][1] - y) for x, y in rail_xy[::2]), default=1e9)
    # candidates for pitched conversion: compact, not in the first row above the road, not huge
    cand = [r for r in live if not r['swallowed'] and r['fill'] > 0.62 and 20 <= r['area'] <= 500
            and r['road'] > 12.0 and r['top'] > 10.0 and len(r['edges']) >= 4]
    cand.sort(key=lambda r: (round(r['cen'][0], 2), round(r['cen'][1], 2)))
    rng.shuffle(cand)
    n_conv = min(45, len(cand))
    conv = cand[:n_conv]
    hipped = conv[:25]; vault = conv[25:45]
    gk.log(f'roofs: candidates {len(cand)}, converting {len(hipped)} hipped + {len(vault)} vaults')
    for r in hipped: r['kind'] = 'hip'
    for r in vault: r['kind'] = 'vault'
    # --- parapets on the flat ones (all not converted, not swallowed)
    par = Part(); n_par = 0
    flat = [r for r in live if 'kind' not in r and not r['swallowed']]
    flat.sort(key=lambda r: r['sea'])
    for r in flat:
        z0 = r['top'] - 0.05; z1 = r['top'] + PARAPET_H
        for a, b in r['edges']:
            d = Vector((b.x - a.x, b.y - a.y))
            L = d.length
            if L < 0.2:
                continue
            d /= L
            nl = Vector((-d.y, d.x))                   # left of a face edge seen from above = inward
            a2 = (a.x + nl.x * PARAPET_T, a.y + nl.y * PARAPET_T)
            b2 = (b.x + nl.x * PARAPET_T, b.y + nl.y * PARAPET_T)
            s = par.add([(a.x, a.y, z0), (b.x, b.y, z0), (b2[0], b2[1], z0), (a2[0], a2[1], z0),
                         (a.x, a.y, z1), (b.x, b.y, z1), (b2[0], b2[1], z1), (a2[0], a2[1], z1)])
            for q in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
                par.face([s + i for i in q])
        n_par += 1
    ob = par.to_object('gk_roof_parapets', gk.coll(), [gk.mat('gaku_parapet')])
    gk.log(f'roofs: parapets on {n_par} flat roofs ({len(ob.data.polygons)} faces)')
    # --- hipped tile roofs
    tile = bpy.data.materials.get('Coppi della Maddalena | IMG_2182') or gk.mat('gaku_tile')
    hp = Part()
    tan18 = math.tan(math.radians(18.0))
    for r in hipped:
        (cx, cy), th, W, D = r['rect']
        if W < D:                       # long axis along u
            W, D = D, W; th += math.pi / 2
        c, s = math.cos(th), math.sin(th)
        hw, hd = W / 2 + 0.3, D / 2 + 0.3
        z0 = r['top'] - 0.05; zr = z0 + 0.25
        h = hd * tan18
        P = lambda u, w, z: (cx + u * c - w * s, cy + u * s + w * c, z)  # noqa: E731
        rim = [P(-hw, -hd, z0), P(hw, -hd, z0), P(hw, hd, z0), P(-hw, hd, z0)]
        rim2 = [P(-hw, -hd, zr), P(hw, -hd, zr), P(hw, hd, zr), P(-hw, hd, zr)]
        rl = max(hw - hd, 0.05)
        rg = [P(-rl, 0, zr + h), P(rl, 0, zr + h)]
        st = hp.add(rim + rim2 + rg)
        for i in range(4):
            j = (i + 1) % 4
            hp.face((st + i, st + j, st + 4 + j, st + 4 + i))
        hp.face((st + 4, st + 5, st + 9, st + 8))                       # south slope (w = -hd)
        hp.face((st + 5, st + 6, st + 9))                               # east hip
        hp.face((st + 6, st + 7, st + 8, st + 9))                       # north slope
        hp.face((st + 7, st + 4, st + 8))                               # west hip
        hp.face([st + 3, st + 2, st + 1, st + 0])                       # bottom
    hob = hp.to_object('gk_roof_hipped', gk.coll(), [tile])
    # --- barrel vaults (pale)
    vm = gk.mat('gaku_vault', (0.9, 0.89, 0.86))
    vp = Part()
    for r in vault:
        (cx, cy), th, W, D = r['rect']
        if W < D:
            W, D = D, W; th += math.pi / 2
        c, s = math.cos(th), math.sin(th)
        hw, hd = W / 2 - 0.1, D / 2 - 0.1
        z0 = r['top'] - 0.05; zk = z0 + 0.35
        rise = hd * 0.55
        P = lambda u, w, z: (cx + u * c - w * s, cy + u * s + w * c, z)  # noqa: E731
        n = 8
        prof = []
        for i in range(n + 1):
            a = math.pi * i / n
            prof.append((-hd * math.cos(a), zk + rise * math.sin(a)))    # w from -hd .. +hd
        front = [P(-hw, w, z) for w, z in prof]
        back = [P(hw, w, z) for w, z in prof]
        st = vp.add([P(-hw, -hd, z0), P(-hw, hd, z0), P(hw, hd, z0), P(hw, -hd, z0)] + front + back)
        k = n + 1
        f0 = st + 4; b0 = st + 4 + k
        vp.face((st + 0, st + 1, st + 2, st + 3))                        # base
        vp.face([f0 + i for i in range(k)] + [st + 1, st + 0])           # end cap -u (arch face)
        vp.face([b0 + i for i in reversed(range(k))] + [st + 3, st + 2])  # end cap +u
        for i in range(n):
            vp.face((f0 + i, f0 + i + 1, b0 + i + 1, b0 + i))
        # raised arch frame on both end caps, so the capped ends read as solid masonry and not as dark openings
        fr, lip = 0.3, 0.14

        def ring(wd, rs, u):
            return [P(u, (-wd * math.cos(math.pi * i / n)), zk + rs * math.sin(math.pi * i / n)) for i in range(n + 1)]
        for sgn in (-1, 1):
            u0 = sgn * hw; u1 = sgn * (hw + lip)
            ro0 = vp.add([(*q,) for q in ring(hd, rise, u0)])
            ro1 = vp.add([(*q,) for q in ring(hd, rise, u1)])
            ri1 = vp.add([(*q,) for q in ring(hd - fr, rise - fr, u1)])
            ri0 = vp.add([(*q,) for q in ring(hd - fr, rise - fr, u0)])
            for i in range(n):
                if sgn < 0:
                    vp.face((ro1 + i, ro1 + i + 1, ri1 + i + 1, ri1 + i))       # frame face, seen from -u
                    vp.face((ro0 + i + 1, ro0 + i, ro1 + i, ro1 + i + 1))       # outer rim
                    vp.face((ri0 + i, ri0 + i + 1, ri1 + i + 1, ri1 + i))       # inner rim
                else:
                    vp.face((ri1 + i, ri1 + i + 1, ro1 + i + 1, ro1 + i))
                    vp.face((ro1 + i + 1, ro1 + i, ro0 + i, ro0 + i + 1))
                    vp.face((ri1 + i, ri1 + i + 1, ri0 + i + 1, ri0 + i))
        vp.face((st + 0, st + 3, b0 + 0, f0 + 0))                        # side w = -hd
        vp.face((st + 2, st + 1, f0 + n, b0 + n))                        # side w = +hd
    vob = vp.to_object('gk_roof_vaults', gk.coll(), [vm])
    nflat_after = len(flat) + swallowed
    total = len(roofs) + n_tile
    gk.log(f'roofs: after -> flat {len(flat)} (+{swallowed} swallowed by long house), hipped new {len(hipped)}, '
           f'vault new {len(vault)}, old tile {n_tile}; flat share {100 * (len(flat)) / max(1, len(flat) + len(hipped) + len(vault) + n_tile):.0f} %')
    return dict(flat=len(flat), hipped=len(hipped), vault=len(vault), parapets=n_par,
                faces=len(ob.data.polygons) + len(hob.data.polygons) + len(vob.data.polygons))


# ----------------------------------------------------------------------------------------------- (c) long house
def build_long_house():
    x0, x1, y0, y1 = LONG
    zb = 8.0                    # foot, buried behind the lower houses
    eave = 27.0
    par_h = 0.9
    p = Part()
    # main volume (open at the bottom)
    p.box(x0, y0, zb, x1, y1, eave)
    # cornice and parapet: one continuous band round the top, parapet wall on the roof edge
    p.box(x0 - 0.35, y0 - 0.55, eave - 0.45, x1 + 0.35, y1 + 0.35, eave)            # cornice
    t = 0.3
    p.box(x0, y0, eave, x1, y0 + t, eave + par_h)                                      # sea parapet
    p.box(x0, y1 - t, eave, x1, y1, eave + par_h)
    p.box(x0, y0, eave, x0 + t, y1, eave + par_h)
    p.box(x1 - t, y0, eave, x1, y1, eave + par_h)
    # string courses at the two floor lines
    sc = (zb + (eave - zb) / 3, zb + 2 * (eave - zb) / 3)
    for z in sc:
        p.box(x0 - 0.15, y0 - 0.2, z - 0.2, x1 + 0.15, y0, z + 0.2)
    # window axes: 10 across, 3 storeys, pitch 3.4
    nax = 10
    pitch = (x1 - x0 - 2.4) / (nax - 1)
    st_h = (eave - zb) / 3
    zrow = [zb + st_h * k for k in range(3)]
    win = Part()
    for k, zr in enumerate(zrow):
        wh = 2.5 if k > 0 else 2.2
        wz0 = zr + (1.1 if k == 0 else 1.35)
        for i in range(nax):
            cx = x0 + 1.2 + i * pitch
            # reveal frame (proud) and a darker glass pane set in it
            p.box(cx - 0.8, y0 - 0.22, wz0 - 0.15, cx + 0.8, y0, wz0 + wh + 0.15)
            win.box(cx - 0.6, y0 - 0.30, wz0, cx + 0.6, y0 - 0.2, wz0 + wh)
            if k == 1 and i in (2, 7):                                                 # two balconies
                p.box(cx - 1.2, y0 - 1.0, wz0 - 0.15, cx + 1.2, y0, wz0 + 0.05)
                p.box(cx - 1.2, y0 - 1.0, wz0 + 0.05, cx + 1.2, y0 - 0.9, wz0 + 1.05)
    ob = p.to_object('gk_long_house', gk.coll(), [gk.mat('gaku_facade')])
    wob = win.to_object('gk_long_house_glass', gk.coll(), [gk.mat('gaku_glass', (0.2, 0.25, 0.3))])
    gk.log(f'long house: x {x0}..{x1} ({x1 - x0:.0f} m), y {y0}..{y1}, eave z {eave}, {nax} axes x 3 storeys; '
           f'faces {len(ob.data.polygons) + len(wob.data.polygons)}')


def run():
    n_posts, (old, nw, ne, nl) = build_posts()
    build_long_house()
    res = build_roofs([(x, y) for x, y, *_ in old])
    gk.log('T8 summary:', res, 'posts', n_posts)
