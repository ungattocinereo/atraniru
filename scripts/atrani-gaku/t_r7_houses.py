"""r7 houses: neat window columns on the town facades (real geometry on a strict grid).

build(ctx): ctx may carry 'world' (t_r6_world.World); standalone:
  Blender -b --factory-startup --python scripts/atrani-gaku/t_r7_houses.py -- [OUT.blend]
Loads Atrani-gaku-r6.blend (read-only), saves Atrani-gaku-r7-houses.blend.
Objects: gk_r7_windows (r7_window glass, r7_window_frame), gk_r7_doors (r7_door_green/blue),
gk_r7_shutters (r6_shutter_*), gk_r7_awnings. Removes gk_r6_shutters, covered old glass, old window awnings.
Facades that carry r7 windows: mesh attribute `r7_win` (FACE, int 1) on object `town`, plus
build/atrani-gaku/r7/houses-facades.json.
"""
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gk  # noqa: E402
import t_r6_world as W  # noqa: E402

MAIN = gk.MAIN
SRC = MAIN / 'blender' / 'Atrani-gaku-r6.blend'
OUTD = MAIN / 'build' / 'atrani-gaku' / 'r7'
STORY = 3.2
WIN_W, WIN_H = 0.95, 1.55
MARGIN = 1.0
CHURCH_R = 30.0
SHI = {'r6_shutter_green': 0, 'r6_shutter_blue': 1, 'r6_shutter_grey': 2}
COL = {'r7_window': (0.12, 0.25, 0.55), 'r7_window_frame': (0.93, 0.91, 0.86),
       'r7_door_green': (0.2, 0.42, 0.28), 'r7_door_blue': (0.18, 0.3, 0.6)}


class Mesh:
    """Mesh with explicit winding (no normal recalculation)."""
    def __init__(self):
        self.v, self.f, self.m = [], [], []

    def quad(self, p0, p1, p2, p3, mat):
        s = len(self.v); self.v += [tuple(p0), tuple(p1), tuple(p2), tuple(p3)]
        self.f.append((s, s + 1, s + 2, s + 3)); self.m.append(mat)

    def rect(self, c, t, n, w, h, off, mat):
        """Quad on the wall plane: centre c (x,y,z), tangent t, outward normal n; wound so its normal is n."""
        x, y, z = c
        a = (x + n.x * off, y + n.y * off)
        p = lambda s, zz: (a[0] + t.x * s, a[1] + t.y * s, zz)  # noqa: E731
        self.quad(p(-w / 2, z - h / 2), p(w / 2, z - h / 2), p(w / 2, z + h / 2), p(-w / 2, z + h / 2), mat)

    def obj(self, name, mats):
        old = bpy.data.objects.get(name)
        if old is not None:
            bpy.data.objects.remove(old)
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        for m in mats:
            me.materials.append(m)
        me.polygons.foreach_set('material_index', self.m)
        me.update()
        ob = bpy.data.objects.new(name, me)
        gk.coll().objects.link(ob)
        return ob

    def tris(self):
        return 2 * len(self.f)


def patches(world, name='town', min_area=14):
    """Camera-facing vertical wall patches of `town`: dict(n, t, d, faces, u0,u1,z0,z1)."""
    town = bpy.data.objects[name]
    bm = bmesh.new(); bm.from_mesh(town.data); bm.faces.ensure_lookup_table()
    ch = Vector((world.cam.x, world.cam.y, 0)).normalized()
    ok = lambda f: abs(f.normal.z) < 0.08 and f.normal.x * ch.x + f.normal.y * ch.y > 0.12  # noqa: E731
    seen = set(); out = []
    for f in bm.faces:
        if f.index in seen or not ok(f):
            continue
        seen.add(f.index); comp = [f]; st = [f]
        while st:
            a = st.pop()
            for e in a.edges:
                for b in e.link_faces:
                    if b.index in seen or not ok(b):
                        continue
                    if a.normal.dot(b.normal) > 0.995 and abs((b.calc_center_median() - a.calc_center_median()).dot(a.normal)) < 0.25:
                        seen.add(b.index); comp.append(b); st.append(b)
        area = sum(g.calc_area() for g in comp)
        if area < min_area:
            continue
        n = sum((g.normal * g.calc_area() for g in comp), Vector()); n.z = 0; n.normalize()
        t = Vector((-n.y, n.x, 0))
        pts = [v.co for g in comp for v in g.verts]
        us = [p.x * t.x + p.y * t.y for p in pts]
        zs = [p.z for p in pts]
        d = sum(p.x * n.x + p.y * n.y for p in pts) / len(pts)
        out.append(dict(n=n, t=t, d=d, idx=[g.index for g in comp], u0=min(us), u1=max(us), z0=min(zs), z1=max(zs), area=area))
    bm.free()
    gk.log(f'r7 patches: {len(out)} camera-facing wall patches (area >= 14)')
    return out


def wall_ok(world, p, n, plane_tol=0.35, bv=None):
    """Ray at the wall: returns hit loc if a wall facing n is hit close to expectation."""
    loc, nrm, _, dist = (bv or world.town).ray_cast(p + n * 1.2, -n)
    if loc is None or nrm.dot(n) < 0.9 or dist > 1.2 + plane_tol or dist < 1.2 - plane_tol:
        return None
    return loc


def nearest_surface(bv, x, y, z0, up=8.0):
    """Height of the upward-facing surface closest to z0 (within +-up) at x,y, by stepping ray casts down."""
    best = None
    z = z0 + up
    for _ in range(12):
        h = bv.ray_cast(Vector((x, y, z)), Vector((0, 0, -1)))
        if h[0] is None:
            break
        if h[1].z > 0.7 and (best is None or abs(h[0].z - z0) < abs(best - z0)):
            best = h[0].z
        z = h[0].z - 0.05
        if z < z0 - up:
            break
    return best


DBG = {'fac': 0, 'gz': 0, 'near': 0, 'tall': 0}


def build(ctx=None):
    ctx = ctx or {}
    world = ctx.get('world') or W.World()
    mat = {k: gk.mat(k, v) for k, v in COL.items()}
    for k in ('r6_shutter_green', 'r6_shutter_blue', 'r6_shutter_grey', 'r6_awning_a', 'r6_awning_b'):
        mat.setdefault(k, gk.mat(k))
    rng = gk.rng('r7houses')
    pa = patches(world)
    jobs = [(p, None, 'town') for p in pa]
    hill_n = []
    for hn in ('gk_left_houses', 'gk_white_house', 'gk_r7_hillhouses'):
        if bpy.data.objects.get(hn) is not None and bpy.data.objects[hn].type == 'MESH':
            hb = W._bvh([hn])
            hp = patches(world, hn, 6)
            jobs += [(q, hb, hn) for q in hp]; hill_n.append((hn, len(hp)))
    gk.log('r7 houses: hill sources', hill_n)
    ground_bv = W._bvh(['town', 'terrain', 'shore', 'gk_lower_road', 'gk_ss163_east', 'gk_ss163_west', 'gk_bridge'])
    cx0, cy0 = world.church
    win, frm, door, shu, awn = Mesh(), Mesh(), Mesh(), Mesh(), Mesh()
    stats = dict(facades=0, columns=0, windows=0, shutters=0, doors=0, awnings=0)
    covered = []; facades = []
    placed_w = []
    for p, bvh, sname in jobs:
        n, t = p['n'], p['t']
        ctr = (p['u0'] + p['u1']) / 2
        mid = Vector((0, 0, 0))
        # world position of patch centre line
        base = n * p['d'] + t * ctr
        if math.hypot(base.x - cx0, base.y - cy0) < CHURCH_R:
            continue
        width, height = p['u1'] - p['u0'], p['z1'] - p['z0']
        if width < (3.2 if sname == 'town' else 2.8) or height < 2.9:
            continue
        ncol = max(2, min(6, int((width - 2 * MARGIN) / 2.6) + 1)) if width >= 5.0 else 1
        pitch = (width - 2 * MARGIN) / ncol if ncol > 1 else 0
        us = [ctr] if ncol == 1 else [p['u0'] + MARGIN + pitch * (k + 0.5) + (pitch * 0.0) for k in range(ncol)]
        if ncol > 1:
            pitch = (width - 2 * MARGIN) / ncol
            us = [p['u0'] + MARGIN + pitch * (k + 0.5) for k in range(ncol)]
        gz = None
        gts = []
        for uu in (p['u0'] + 1.5, ctr, p['u1'] - 1.5):
            q0 = n * p['d'] + t * uu
            for _k in (1.0, 2.0):
                gt = world.down(q0.x + n.x * _k, q0.y + n.y * _k, world.terrain)
                if gt is None:
                    continue
                sv = nearest_surface(ground_bv, q0.x + n.x * _k, q0.y + n.y * _k, p['z0'] + max(gt - p['z0'], 0.0))
                gts.append(sv if (sv is not None and abs(sv - gt) < 2.5) else gt)
                break
        if gts:
            gz = sorted(gts)[len(gts) // 2]
        zb = gz if (gz is not None and gz > p['z0'] and gz - p['z0'] < height - STORY - 0.9) else p['z0']
        gnd = gz is not None and abs(zb - gz) < 0.9
        height_eff = p['z1'] - zb
        nrow = max(1, int((height_eff - 0.9) / STORY))
        r_f = gk.rng(f'fac:{round(base.x / 6)}:{round(base.y / 6)}:{round(p["z0"] / 4)}')
        shcol = r_f.choices(['r6_shutter_green', 'r6_shutter_blue', 'r6_shutter_grey'], [0.42, 0.33, 0.25])[0] if r_f.random() < 0.62 else None
        skip = {(k, r) for k in range(ncol) for r in range(nrow) if rng.random() < 0.07}
        DBG['fac'] += 1; DBG['gz'] += gz is not None; DBG['near'] += (gz is not None and (-0.6 <= gz - p['z0'] <= 2.5 or abs(p['z0'] - gz) < 0.9)); DBG['tall'] += height >= 3.9
        door_col = set()
        if height_eff >= 3.9 and gnd and rng.random() < (0.3 if sname == 'town' else 0.25):
            door_col = {rng.randrange(ncol)}
        placed = 0; used_cols = set()
        for k, u in enumerate(us):
            for r in range(nrow):
                if (k, r) in skip and r > 0:
                    continue
                isdoor = r == 0 and k in door_col
                h = 2.1 if isdoor else WIN_H
                w = 1.15 if isdoor else WIN_W
                zc = zb + (0.05 + h / 2 if isdoor else 0.9 + WIN_H / 2) + r * STORY
                if zc + h / 2 > p['z1'] - 0.4 or zc - h / 2 < zb - 0.2:
                    continue
                pos = n * p['d'] + t * u
                c = Vector((pos.x, pos.y, zc))
                good = True; hit0 = None
                for du, dz in ((0, 0), (-w / 2, -h / 2), (w / 2, -h / 2), (-w / 2, h / 2), (w / 2, h / 2)):
                    q = c + t * du + Vector((0, 0, dz))
                    hl = wall_ok(world, q, n, bv=bvh)
                    if hl is None:
                        good = False; break
                    if hit0 is None:
                        hit0 = hl
                if not good:
                    continue
                # wall plane offset along n relative to the patch plane (reliefs: use the max of corner offsets)
                if not world.visible(c + n * 0.3, need=1):
                    continue
                off = (hit0 - c).dot(n)
                if isdoor:
                    door.rect(c, t, n, w, h, off + 0.05, 0 if (u * 7 % 2 < 1) else 1)
                    stats['doors'] += 1
                else:
                    win.rect(c, t, n, w + 0.3, h + 0.3, off + 0.03, 1)
                    win.rect(c, t, n, w, h, off + 0.06, 0)
                    stats['windows'] += 1
                    placed_w.append((c, t, n, w, h, off, r))
                    if shcol and (k + r) % 1 == 0:
                        for s in (-1, 1):
                            sc = c + t * s * (w / 2 + 0.38)
                            hl = wall_ok(world, sc, n, bv=bvh)
                            if hl is not None and abs((hl - c).dot(n) - off) < 0.15:
                                shu.rect(sc, t, n, 0.5, h + 0.1, off + 0.08, SHI[shcol])
                                stats['shutters'] += 1
                used_cols.add(k); placed += 1
        if placed:
            stats['hill' if sname != 'town' else 'town_fac'] = stats.get('hill' if sname != 'town' else 'town_fac', 0) + 1
            stats['facades'] += 1; stats['columns'] += len(used_cols)
            if sname == 'town':
                covered += p['idx']
            facades.append(dict(n=[round(n.x, 3), round(n.y, 3)], d=round(p['d'], 2), u=[round(p['u0'], 1), round(p['u1'], 1)],
                                z=[round(p['z0'], 1), round(p['z1'], 1)], cols=len(used_cols), rows=nrow))
    # swap objects
    for nme in ('gk_r6_shutters', 'gk_r7_windows', 'gk_r7_doors', 'gk_r7_shutters'):
        o = bpy.data.objects.get(nme)
        if o is not None and nme != 'gk_r7_windows':
            bpy.data.objects.remove(o)
    wob = win.obj('gk_r7_windows', [mat['r7_window'], mat['r7_window_frame']])
    dob = door.obj('gk_r7_doors', [mat['r7_door_green'], mat['r7_door_blue']])
    sob = shu.obj('gk_r7_shutters', [mat['r6_shutter_green'], mat['r6_shutter_blue'], mat['r6_shutter_grey']])
    # awnings re-seated on the new grid; old window awning strips removed
    gk.delete_islands(bpy.data.objects['gk_r6_awnings'], lambda nv, mn, mx: (mx[2] - mn[2]) < 1.0 and (mx[0] - mn[0]) < 4 and (mx[1] - mn[1]) < 4 and nv != 10 and nv <= 40, 'r7 old awning strips')
    cand = [q for q in placed_w if q[6] <= 1]
    rng.shuffle(cand)
    chosen = []
    for q in cand:
        if len(chosen) >= 14:
            break
        if all((q[0] - o[0]).length > 14 for o in chosen):
            chosen.append(q)
    for c, t, n, w, h, off, r in chosen:
        wd = w + 0.7; nl = 6; sw = wd / nl
        ztop = c.z + h / 2 + 0.3
        for k in range(nl):
            a, b = -wd / 2 + k * sw, -wd / 2 + (k + 1) * sw
            P = lambda s_, d_, z_: (c.x + n.x * (off + d_) + t.x * s_, c.y + n.y * (off + d_) + t.y * s_, z_)  # noqa: E731
            m_ = k % 2
            A, B, C, D = P(a, 0.02, ztop), P(b, 0.02, ztop), P(b, 1.1, ztop - 0.55), P(a, 1.1, ztop - 0.55)
            awn.quad(A, D, C, B, m_)                    # upper side
            awn.quad(A, B, C, D, m_)                    # underside
        stats['awnings'] += 1
    aob = awn.obj('gk_r7_awnings', [mat['r6_awning_a'], mat['r6_awning_b']])
    # old glass windows that sit on covered facades
    old_removed = remove_old_glass(world, pa)
    # flag faces
    town = bpy.data.objects['town']
    att = town.data.attributes.get('r7_win') or town.data.attributes.new('r7_win', 'INT', 'FACE')
    vals = np.zeros(len(town.data.polygons), np.int32); vals[covered] = 1
    att.data.foreach_set('value', vals)
    wob['covered_faces'] = int(vals.sum())
    OUTD.mkdir(parents=True, exist_ok=True)
    (OUTD / 'houses-facades.json').write_text(json.dumps(facades))
    added = win.tris() + door.tris() + shu.tris() + awn.tris()
    stats.update(tris_added=added, old_glass_removed=old_removed, covered_faces=int(vals.sum()))
    gk.log('r7 houses dbg', DBG)
    gk.log('r7 houses', stats)
    return stats


def remove_old_glass(world, pa):
    g = bpy.data.objects['glass']
    boxes, labels = gk.island_boxes(g)
    me = g.data
    ch = Vector((world.cam.x, world.cam.y, 0)).normalized()
    kill = set()
    for i, nv, mn, mx in boxes:
        c = Vector(((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2))
        if math.hypot(c.x - world.church[0], c.y - world.church[1]) < CHURCH_R:
            continue
        for p in pa:
            if abs(c.x * p['n'].x + c.y * p['n'].y - p['d']) < 0.8:
                u = c.x * p['t'].x + c.y * p['t'].y
                if p['u0'] - 0.3 <= u <= p['u1'] + 0.3 and p['z0'] - 0.5 <= c.z <= p['z1'] + 0.5:
                    kill.add(i); break
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    dv = [bm.verts[i] for i in range(len(bm.verts)) if labels[i] in kill]
    bmesh.ops.delete(bm, geom=dv, context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    return len(kill)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = Path(argv[0]) if argv else MAIN / 'blender' / 'Atrani-gaku-r7-houses.blend'
    assert out.name not in ('Atrani.blend', 'Atrani-web.blend', 'Atrani-gaku.blend', 'Atrani-gaku-r5.blend', 'Atrani-gaku-r6.blend')
    src = Path(argv[1]) if len(argv) > 1 else SRC
    bpy.ops.wm.open_mainfile(filepath=str(src))
    bpy.ops.wm.save_as_mainfile(filepath=str(out), copy=False)
    build()
    bpy.ops.wm.save_as_mainfile(filepath=str(out))
    print('SAVED', out)
