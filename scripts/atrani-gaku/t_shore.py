"""T5: foreland to sea, new beach waterline, Dragone culvert + straight bed + two boulder ridges,
old boulders and props removed, boats and breakwater moved."""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import gk
import t45util as U
from meshkit import Part

A = np.array(U.BED_A); B = np.array(U.BED_B)
AX = (B - A) / np.linalg.norm(B - A)          # flow direction (south, 12.3 deg east)
SD = np.array([-AX[1], AX[0]])                 # side vector (east-ish)
BLEN = float(np.linalg.norm(B - A))

# two boulder ridges forming a funnel: from the culvert head (u 7, v -/+ 5.2) to the water (u 60, v -/+ 9.8)
RIDGE_U0, RIDGE_U1 = 0.0, 60.0
RIDGE_V0, RIDGE_V1 = 4.7, 9.8


def _ridge(sgn):
    out = []
    for u, v in ((RIDGE_U0, RIDGE_V0), (RIDGE_U1, RIDGE_V1)):
        p = A + AX * u + SD * (sgn * v)
        out.append((float(p[0]), float(p[1])))
    return tuple(out)


RIDGE_W = _ridge(-1)
RIDGE_E = _ridge(1)


def bed_z(u):
    u = np.asarray(u, float)
    return np.where(u <= BLEN, U.BED_ZA + (U.BED_ZB - U.BED_ZA) * u / BLEN, U.BED_ZB - 0.025 * (u - BLEN))


def uv(P):
    """(u along bed from A, v lateral) for plan points P (n,2)."""
    d = P - A
    return d @ AX, d @ SD


def sand_flat(y):
    return np.clip(2.37 + (y + 30.0) * (0.37 / 20.0), 2.0, 2.37)


def shape_surface(co, mask_sand, flat_ok=True):
    """Apply flatten + bed carve + sea lowering + beach slope to vertices (in place on a copy)."""
    z = co[:, 2].copy()
    x = co[:, 0]; y = co[:, 1]
    P = co[:, :2]
    # 1. flatten the delta tongue region (sand only), feathered
    reg = mask_sand & (z < 3.0) & (x > -46) & (x < 22) & (y < -20) & (y > -104) & flat_ok
    wx = U.smoothstep((x + 46) / 6.0) * U.smoothstep((22 - x) / 6.0)
    wy = U.smoothstep((-20 - y) / 3.0)
    w = np.where(reg, wx * wy, 0.0)
    z = np.where(w > 0, z * (1 - w) + np.minimum(z, sand_flat(y)) * w, z)
    # 2. bed carve
    u, v = uv(P)
    zb = bed_z(u)
    av = np.abs(v)
    inb = mask_sand & (u > -1.2) & (u < BLEN + 6) & (z < 3.0)
    flat = np.where(av <= 2.0, zb, z)
    bank = np.where((av > 2.0) & (av < 3.8),
                    zb * (1 - U.smoothstep((av - 2.0) / 1.8)) + z * U.smoothstep((av - 2.0) / 1.8), z)   # clear banks
    zc = np.where(av <= 2.0, np.minimum(z, flat), np.minimum(z, bank))
    z = np.where(inb, zc, z)
    # 3. sea and beach slope
    dW = U.dist_polyline(P, U.W_LINE)
    ins = U.inside_poly(P, U.S_POLY) | (U.dist_polyline(P, U.C_LINE + U.C_EXT[1:]) < 0.05)
    zsea = np.maximum(U.SEA_FLOOR, -0.5 * dW)
    z = np.where(ins, np.minimum(z, zsea), z)
    strip = (~ins) & (dW < 6.0) & (x > -53) & (x < 48) & (y > -112) & (y < -24) & (z < 3.4) & mask_sand
    z = np.where(strip, np.minimum(z, 2.0 * dW / 6.0), z)
    return z, ins


def cut_terrain_at_C(terrain):
    """Split terrain triangles along line C (and its continuation) so the lowered sea floor ends on a clean edge."""
    bm = bmesh.new(); bm.from_mesh(terrain.data)
    line = U.C_LINE + U.C_EXT[1:]
    n0 = len(bm.faces)
    for k in range(len(line) - 1):
        a = np.array(line[k], float); b = np.array(line[k + 1], float)
        d = (b - a) / np.linalg.norm(b - a)
        nrm = (float(-d[1]), float(d[0]), 0.0)
        geom_f = []
        for f in bm.faces:
            c = f.calc_center_median()
            q = np.array([[c.x, c.y]])
            if U.dist_polyline(q, [tuple(a), tuple(b)])[0] < 9.0:
                geom_f.append(f)
        ge = {e for f in geom_f for e in f.edges}
        gv = {v for f in geom_f for v in f.verts}
        bmesh.ops.bisect_plane(bm, geom=list(geom_f) + list(ge) + list(gv), dist=1e-4,
                               plane_co=(float(a[0]), float(a[1]), 0.0), plane_no=nrm)
    bm.to_mesh(terrain.data); bm.free(); terrain.data.update()
    gk.log('T5 terrain split along C: faces', n0, '->', len(terrain.data.polygons))


def run():
    rnd = gk.rng('shore')
    C = gk.coll()
    sand_mat = gk.mat('Pietra, sabbia e selciato')
    wall_mat = gk.mat('Muratura delle arcate')
    rock_mat = gk.mat('Scoglio calcareo')
    terrain = bpy.data.objects['terrain']
    shore = bpy.data.objects['shore']
    props = bpy.data.objects['props']

    # ---- island bookkeeping on shore (before edits) ----
    boxes, labels = gk.island_boxes(shore)
    sand_ids = [i for i, n, mn, mx in boxes if n > 1500 and mx[2] < 3.3 and mn[1] < -40]
    gk.log('T5 sand islands', sand_ids)
    old_boulders = [i for i, n, mn, mx in boxes
                    if (30 <= n <= 250) and mn[0] > -30 and mx[0] < 16 and mn[1] > -100 and mx[1] < -28
                    and mx[2] < 3.0 and (mx[0] - mn[0]) > 1.8 and (mx[1] - mn[1]) > 1.8]
    bed_junk = []
    for i, n, mn, mx in boxes:
        if n > 60:
            continue
        cxy = np.array([[0.5 * (mn[0] + mx[0]), 0.5 * (mn[1] + mx[1])]])
        uu, vv = uv(cxy)
        if -8.0 <= uu[0] <= 40.0 and abs(vv[0]) <= 7.0 and mx[2] < 8 and mn[1] > -80 and mx[2] - mn[2] < 6.5 and i not in old_boulders:
            bed_junk.append(i)
    breakwater = [i for i, n, mn, mx in boxes if mx[1] < -148 and mn[0] > -55 and mx[0] < 45]
    gk.log('T5 old boulders', len(old_boulders), 'breakwater islands', len(breakwater))

    # ---- terrain ----
    cut_terrain_at_C(terrain)
    co = U.get_co(terrain)
    z, ins = shape_surface(co, co[:, 2] < 3.4, flat_ok=False)
    gk.log('T5 terrain verts lowered into sea polygon', int(ins.sum()), 'changed', int((np.abs(z - co[:, 2]) > 1e-4).sum()))
    co[:, 2] = z
    U.set_co(terrain, co)

    # ---- shore sand islands ----
    co = U.get_co(shore)
    msand = np.isin(labels, sand_ids)
    z, ins = shape_surface(co, msand)
    chg = msand & (np.abs(z - co[:, 2]) > 1e-4)
    co[chg, 2] = z[chg]
    # other shore verts (rocks, props bases) inside the sea polygon but in no sand island: leave
    U.set_co(shore, co)
    gk.log('T5 sand verts changed', int(chg.sum()))
    # breakwater: move first (labels still valid)
    nb = U.translate_islands(shore, breakwater, labels, (-35.0, 5.0, 0.0))
    gk.log('T5 breakwater moved verts', nb, 'by (-35, +5)')
    # old boulders and shingle patch: delete by island
    kill = set(old_boulders) | set(bed_junk)
    bm = bmesh.new(); bm.from_mesh(shore.data); bm.verts.ensure_lookup_table()
    dv = [bm.verts[i] for i in range(len(bm.verts)) if labels[i] in kill]
    bmesh.ops.delete(bm, geom=dv, context='VERTS')
    bm.to_mesh(shore.data); bm.free(); shore.data.update()
    gk.log('T5 old Dragone boulders + bollards/junk on the bed deleted: islands', len(kill), 'of which junk', len(bed_junk), 'verts', len(dv))
    gk.forget()

    # ---- props: umbrellas and sunbeds near and west of the bed, inside the sea polygon ----
    pb, plab = gk.island_boxes(props)
    kill = set()
    for i, n, mn, mx in pb:
        cx = 0.5 * (mn[0] + mx[0]); cy = 0.5 * (mn[1] + mx[1])
        if cy > -18 or cy < -110:
            continue
        u, v = uv(np.array([[cx, cy]]))
        dax = float(abs(v[0])) if -2 < u[0] < BLEN + 4 else 99.0
        west = (v[0] < 0)
        dridge = min(float(U.dist_polyline(np.array([[cx, cy]]), [RIDGE_W[0], RIDGE_W[1]])[0]),
                     float(U.dist_polyline(np.array([[cx, cy]]), [RIDGE_E[0], RIDGE_E[1]])[0]))
        inS = bool(U.inside_poly(np.array([[cx, cy]]), U.S_POLY)[0])
        floating = mx[2] < 0.6 and mn[2] > -0.5 and n == 26    # swim-line buoys
        if floating:
            if dridge < 4.5 or dax < 4.5:
                kill.add(i)
            continue
        if dax <= 3.5 or west or inS or dridge < 3.0:
            kill.add(i)
    bm = bmesh.new(); bm.from_mesh(props.data); bm.verts.ensure_lookup_table()
    dv = [bm.verts[i] for i in range(len(bm.verts)) if plab[i] in kill]
    bmesh.ops.delete(bm, geom=dv, context='VERTS')
    bm.to_mesh(props.data); bm.free(); props.data.update()
    gk.log('T5 props deleted: islands', len(kill), 'verts', len(dv))

    # ---- boats ----
    def bb(o):
        pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
        mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        return mn, mx
    ref = bb(bpy.data.objects['boat.003'])
    for nm, (tx, ty) in (('boat.004', (-44.0, -52.0)), ('boat.005', (-40.0, -46.0))):
        o = bpy.data.objects[nm]
        mn, mx = bb(o)
        o.location += Vector((tx - 0.5 * (mn.x + mx.x), ty - 0.5 * (mn.y + mx.y), ref[0].z - mn.z))
        gk.log('T5 moved', nm, 'to', (tx, ty), 'dz', round(ref[0].z - mn.z, 2))
    bpy.context.view_layer.update()
    gk.forget()

    # ---- Dragone geometry ----
    def W(u, v, zz):
        p = A + AX * u + SD * v
        return (float(p[0]), float(p[1]), float(zz))

    p = Part()
    # headwall block with culvert hole
    u0, u1 = -1.2, -6.4        # front plane, back plane (north)
    hv, hz0, hz1 = 5.2, 1.0, 3.3
    cv, cz1, cd = 2.0, 2.5, -4.4   # culvert half width, ceiling, depth (u)
    # outer block faces (front is split around the hole)
    def Q(a, b, c, d):
        p.quad(a, b, c, d)
    # back, sides, top
    Q(W(u1, -hv, hz0), W(u1, -hv, hz1), W(u1, hv, hz1), W(u1, hv, hz0))                 # back (faces north)
    Q(W(u0, -hv, hz0), W(u0, -hv, hz1), W(u1, -hv, hz1), W(u1, -hv, hz0))               # west side
    Q(W(u1, hv, hz0), W(u1, hv, hz1), W(u0, hv, hz1), W(u0, hv, hz0))                   # east side
    Q(W(u0, -hv, hz1), W(u0, hv, hz1), W(u1, hv, hz1), W(u1, -hv, hz1))                 # top
    # front face frame
    Q(W(u0, -hv, hz0), W(u0, -cv, hz0), W(u0, -cv, hz1), W(u0, -hv, hz1))               # left panel
    Q(W(u0, cv, hz0), W(u0, hv, hz0), W(u0, hv, hz1), W(u0, cv, hz1))                   # right panel
    Q(W(u0, -cv, cz1), W(u0, cv, cz1), W(u0, cv, hz1), W(u0, -cv, hz1))                 # lintel
    # tunnel (dark recess): floor, ceiling, sides, back
    Q(W(u0, -cv, hz0), W(cd, -cv, hz0), W(cd, cv, hz0), W(u0, cv, hz0))                 # floor
    Q(W(u0, -cv, cz1), W(u0, cv, cz1), W(cd, cv, cz1), W(cd, -cv, cz1))                 # ceiling
    Q(W(u0, -cv, hz0), W(u0, -cv, cz1), W(cd, -cv, cz1), W(cd, -cv, hz0))               # west wall
    Q(W(cd, cv, hz0), W(cd, cv, cz1), W(u0, cv, cz1), W(u0, cv, hz0))                   # east wall
    Q(W(cd, -cv, hz0), W(cd, cv, hz0), W(cd, cv, cz1), W(cd, -cv, cz1))                 # back wall
    # wing walls along the bed (2.4 m tall at the head, running out to u = 8)
    for sgn in (-1, 1):
        n = 8
        us = [u0 + (8.0 - u0) * k / n for k in range(n + 1)]
        v_in, v_out = sgn * 2.0, sgn * 2.45
        top = [float(bed_z(u)) + 1.45 for u in us]
        bot = [float(bed_z(u)) - 0.3 for u in us]
        for k in range(n):
            a, b = us[k], us[k + 1]
            if sgn < 0:
                Q(W(a, v_in, top[k]), W(b, v_in, top[k + 1]), W(b, v_in, bot[k + 1]), W(a, v_in, bot[k]))
                Q(W(a, v_out, bot[k]), W(b, v_out, bot[k + 1]), W(b, v_out, top[k + 1]), W(a, v_out, top[k]))
            else:
                Q(W(a, v_in, bot[k]), W(b, v_in, bot[k + 1]), W(b, v_in, top[k + 1]), W(a, v_in, top[k]))
                Q(W(a, v_out, top[k]), W(b, v_out, top[k + 1]), W(b, v_out, bot[k + 1]), W(a, v_out, bot[k]))
            Q(W(a, v_in, top[k]), W(a, v_out, top[k]), W(b, v_out, top[k + 1]), W(b, v_in, top[k + 1])) if sgn < 0 else \
                Q(W(a, v_out, top[k]), W(a, v_in, top[k]), W(b, v_in, top[k + 1]), W(b, v_out, top[k + 1]))
    p.fm = [0] * len(p.f)
    ob = p.to_object('gk_dragone', C, [wall_mat])
    # bed ribbon
    q = Part()
    us = [u0 + (BLEN + 4.0 - u0) * k / 30 for k in range(31)]
    q.strip([W(u, -2.0, float(bed_z(u)) + 0.03) for u in us], [W(u, 2.0, float(bed_z(u)) + 0.03) for u in us])
    q.fm = [0] * len(q.f)
    q.to_object('gk_dragone_bed', C, [sand_mat])

    # boulders
    gk.forget()
    bm = bmesh.new()
    n_each = (34, 34)
    for (pa, pb_), nb_, tag in ((RIDGE_W, n_each[0], 'W'), (RIDGE_E, n_each[1], 'E')):
        pa = np.array(pa); pb_ = np.array(pb_)
        for k in range(nb_):
            t = (k + rnd.uniform(-0.3, 0.3)) / (nb_ - 1)
            t = min(1.0, max(0.0, t))
            pos = pa + (pb_ - pa) * t
            side = 1.0 if tag == 'E' else -1.0
            pos = pos + SD * side * rnd.uniform(-0.1, 0.9) + AX * rnd.uniform(-0.3, 0.3)
            gz = gk.ground_z(float(pos[0]), float(pos[1]), ('shore', 'terrain'), default=-1.0)
            gz = max(gz, -1.2)
            size = rnd.uniform(1.8, 3.0)
            base = gz - 0.15
            crest = max(gz + 0.9, rnd.uniform(1.4, 2.4))
            szv = max(0.55, (crest - base) / 1.55)
            flat = min(1.25, max(0.4, 2 * szv / size))
            add_c = (float(pos[0]), float(pos[1]), base + 0.55 * szv)
            U.add_boulder(bm, add_c, size, rnd, flat=flat, stretch=(1.0, 1.0, 1.0))
    me = bpy.data.meshes.new('gk_dragone_rocks')
    bm.to_mesh(me); bm.free()
    me.materials.append(rock_mat)
    ob2 = bpy.data.objects.new('gk_dragone_rocks', me); C.objects.link(ob2)
    gk.log('T5 gk_dragone_rocks faces', len(me.polygons), 'bed length', round(BLEN, 1), 'axis deg east of south',
           round(math.degrees(math.atan2(AX[0], -AX[1])), 1))
    gk.forget()
    flatten_west_beach(terrain, shore)


BEACH_BOX = (-38.0, -9.5, -64.0, -28.0)      # x0, x1, y0, y1: sand west of the stream bank


def flatten_west_beach(terrain, shore):
    """Remove the raised strip and the lumps left on the sand west of the stream: fit a plane to the sand
    in the box and pull every sand vertex onto it, feathered towards the box edges."""
    x0, x1, y0, y1 = BEACH_BOX
    gk.forget('terrain')
    boxes, labels = gk.island_boxes(shore)
    sand = [i for i, n, mn, mx in boxes if n > 1500 and mn[1] < -40]
    for ob, only in ((shore, np.isin(labels, sand)), (terrain, None)):
        co = U.get_co(ob)
        m = (co[:, 0] > x0) & (co[:, 0] < x1) & (co[:, 1] > y0) & (co[:, 1] < y1) & (co[:, 2] > 0.3) & (co[:, 2] < 3.4)
        if only is not None:
            m &= only
        if m.sum() < 6:
            gk.log('T5 west beach: too few verts on', ob.name, int(m.sum()))
            continue
        X = np.stack([np.ones(int(m.sum())), co[m, 0], co[m, 1]], axis=1)
        zz = co[m, 2]
        dW = U.dist_polyline(co[m, :2], U.W_LINE)
        keep = dW > 9.0                      # fit the plane on the dry sand only
        for _ in range(4):
            coef, *_r = np.linalg.lstsq(X[keep], zz[keep], rcond=None)
            res = zz - X @ coef
            keep = (np.abs(res) < 0.45) & (dW > 9.0)
        # target: the fitted plane, but never above the beach slope that rises from the waterline (no raised plate near the sea)
        tgt = np.minimum(X @ coef, np.maximum(0.0, dW) / 3.0)
        if ob is terrain:
            tgt = np.minimum(tgt, zz)        # terrain below the sand: only ever cut down
        else:
            # the sand island hovers 0.3-0.6 m over the terrain at its west edge (the hard-edged plate): sit on the terrain
            tz = np.array([gk.ground_z(float(x), float(y), ('terrain',), default=99.0) for x, y in co[m, :2]])
            tz = np.where(tz > 0.8, tz, 99.0)      # holes / sea floor in the terrain: ignore
            tgt = np.minimum(tgt, tz + 0.03)
        w = (U.smoothstep((co[m, 0] - x0) / 8.0) * U.smoothstep((x1 - co[m, 0]) / 4.0) *
             U.smoothstep((co[m, 1] - y0) / 6.0) * U.smoothstep((y1 - co[m, 1]) / 8.0))
        co[m, 2] = zz * (1 - w) + tgt * w
        U.set_co(ob, co)
        if ob.data.has_custom_normals:
            # the old lumpy surface left stored split normals; they would still shade the flat sand as blotches
            me = ob.data
            nl = np.empty(len(me.loops) * 3); me.corner_normals.foreach_get('vector', nl); nl = nl.reshape(-1, 3)
            lv = np.empty(len(me.loops), dtype=np.int64); me.loops.foreach_get('vertex_index', lv)
            hit = m[lv]
            pn = np.array([-coef[1], -coef[2], 1.0]); pn /= np.linalg.norm(pn)
            nl[hit] = pn
            me.normals_split_custom_set([tuple(v) for v in nl])
        gk.log(f'T5 west beach {ob.name}: {int(m.sum())} verts flattened, plane z = {coef[0]:.2f} + {coef[1]:.3f}x + {coef[2]:.3f}y,'
               f' max change {float(np.abs(co[m, 2] - zz).max()):.2f}')
    gk.forget()

