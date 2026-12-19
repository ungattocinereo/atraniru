"""r7 shore: faceted boulders at the church foot / sea wall base, breakwater rebuilt as boulders.

build(ctx): standalone: Blender -b --factory-startup --python scripts/atrani-gaku/t_r7_shore.py -- [OUT.blend]
Loads Atrani-gaku-r6.blend (read-only), saves Atrani-gaku-r7-shore.blend.
Objects: gk_r7_boulders (wall base + shallows), gk_r7_breakwater (rebuilt). Materials r7_boulder (top), r7_boulder_dark (sides).
Replaced: the 81 small icosahedron islands of the old breakwater inside object `shore` (x -95..5, y -180..-140).
Added (not replaced): r6 rock objects gk_rocks_front / gk_rocks_join / gk_rocks_east / gk_spit stay.
Sea wall relief (item 3): skipped.
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gk  # noqa: E402
import t_r6_world as W  # noqa: E402

MAIN = gk.MAIN
SRC = MAIN / 'blender' / 'Atrani-gaku-r6.blend'
COL = {'r7_boulder': (0.88, 0.82, 0.7), 'r7_boulder_dark': (0.55, 0.55, 0.66)}
AVOID = ['gk_platform', 'gk_anchor_rock', 'gk_anchor', 'gk_quay', 'gk_dragone', 'gk_dragone_bed']


class Mesh:
    def __init__(self):
        self.v, self.f, self.m = [], [], []

    def tri(self, a, b, c):
        s = len(self.v); self.v += [tuple(a), tuple(b), tuple(c)]
        self.f.append((s, s + 1, s + 2))

    def tris(self):
        return len(self.f)

    def obj(self, name, mats):
        old = bpy.data.objects.get(name)
        if old is not None:
            bpy.data.objects.remove(old)
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        for m in mats:
            me.materials.append(m)
        me.update()
        # material by normal: up-facing light, rest dark (a light comes from upper west in the target)
        for p in me.polygons:
            p.material_index = 0 if p.normal.z > 0.42 else 1
        ob = bpy.data.objects.new(name, me)
        gk.coll().objects.link(ob)
        return ob


def boulder(ms, c, size, top, rnd, flat=0.65, bottom=None):
    """Faceted boulder (15 tris, open underneath): centre plan c=(x,y), diameter size, crest z `top`,
    base ring at `bottom`. Pentagon rings, outward winding."""
    n = 5
    a0 = rnd.uniform(0, math.tau)
    zb = bottom if bottom is not None else top - size * flat
    h = top - zb
    st = rnd.uniform(0.85, 1.15)
    ring0, ring1 = [], []
    for i in range(n):
        a = a0 + math.tau * i / n + rnd.uniform(-0.25, 0.25)
        r0 = size / 2 * rnd.uniform(0.85, 1.15)
        r1 = size / 2 * rnd.uniform(0.72, 0.92)
        ring0.append((c[0] + r0 * math.cos(a), c[1] + r0 * st * math.sin(a), zb))
        ring1.append((c[0] + r1 * math.cos(a + 0.2), c[1] + r1 * st * math.sin(a + 0.2), zb + h * rnd.uniform(0.78, 0.92)))
    apex = (c[0] + rnd.uniform(-0.15, 0.15) * size / 2, c[1] + rnd.uniform(-0.15, 0.15) * size / 2, top)
    for i in range(n):
        j = (i + 1) % n
        ms.tri(ring0[i], ring0[j], ring1[j]); ms.tri(ring0[i], ring1[j], ring1[i])
        ms.tri(ring1[i], ring1[j], apex)


def candidates(world):
    gnames = ['shore', 'terrain', 'gk_rocks_front', 'gk_rocks_join', 'gk_rocks_east', 'gk_spit', 'gk_platform',
              'gk_anchor_rock', 'gk_bastion_niches']
    gb = W._bvh([n for n in gnames if bpy.data.objects.get(n)])
    av = W._bvh([n for n in AVOID if bpy.data.objects.get(n)])
    props = W._bvh(['props'])
    return gb, av, props


def ground(gb, x, y):
    h = gb.ray_cast(Vector((x, y, 40)), Vector((0, 0, -1)))[0]
    return None if h is None else h.z


def build(ctx=None):
    ctx = ctx or {}
    world = ctx.get('world') or W.World()
    mats = [gk.mat(k, v) for k, v in COL.items()]
    rnd = gk.rng('r7shore')
    gb, av, props = candidates(world)
    wall = W._bvh(['town', 'gk_bastion_niches', 'landmarks', 'gk_ss163_east', 'gk_ss163_west', 'gk_bridge', 'gk_lower_road'])
    ms = Mesh()
    placed = []

    REJ = {'ov': 0, 'av': 0, 'pr': 0, 'wall': 0, 'box': 0}

    def free(x, y, r):
        for px, py, pr in placed:
            if math.hypot(x - px, y - py) < 0.3 * (r + pr):
                REJ['ov'] += 1; return False
        if av.ray_cast(Vector((x, y, 40)), Vector((0, 0, -1)))[0] is not None:
            REJ['av'] += 1; return False
        if props.ray_cast(Vector((x, y, 40)), Vector((0, 0, -1)))[0] is not None:
            REJ['pr'] += 1; return False
        for k in range(8):
            a = math.tau * k / 8
            d = Vector((math.cos(a), math.sin(a), 0))
            for zz in (1.0,):
                o = Vector((x, y, (ground(gb, x, y) or 0) + zz))
                if wall.ray_cast(o, d, r / 2 + 0.05)[0] is not None:
                    REJ['wall'] += 1; return False
        # near the platform / anchor (keep 4 m clear)
        for ob in ('gk_platform', 'gk_anchor_rock'):
            o = bpy.data.objects.get(ob)
            if o is not None:
                bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
                if min(v.x for v in bb) - 2 < x < max(v.x for v in bb) + 2 and min(v.y for v in bb) - 2 < y < max(v.y for v in bb) + 2:
                    return False
        return True

    # wall-base cells: near-waterline ground with a wall within 9 m
    cells = []
    for x in [38 + 2.0 * i for i in range(0, 50)]:
        for y in [-60 + 2.0 * j for j in range(0, 75)]:
            z = ground(gb, x, y)
            if z is None or not (-2.4 < z < 3.4):
                continue
            nearwall = False
            for k in range(8):
                a = math.tau * k / 8
                d = Vector((math.cos(a), math.sin(a), 0))
                if wall.ray_cast(Vector((x, y, z + 1.5)), d, 14.0)[0] is not None:
                    nearwall = True; break
            cells.append((x, y, z, nearwall))
    gk.log(f'r7 shore: {len(cells)} low cells, {sum(1 for c in cells if c[3])} near a wall')
    nw = [c for c in cells if c[3] and c[0] > 44]
    rnd.shuffle(nw)
    n_wall = 0
    for sx, sy, sz, _ in nw * 10:
        if n_wall >= 150:
            break
        for k in range(rnd.randint(4, 8)):
            x = sx + rnd.uniform(-6, 6); y = sy + rnd.uniform(-6, 6)
            z = ground(gb, x, y)
            if z is None or not (-1.0 < z < 2.0):
                continue
            size = rnd.choice([1.4, 1.8, 2.2, 2.6, 3.0, 3.6, 4.4, 5.0]) * rnd.uniform(0.85, 1.15)
            if not free(x, y, size):
                continue
            top = max(z, 0.0) + size * rnd.uniform(0.25, 0.4)
            boulder(ms, (x, y), size, top, rnd, bottom=z - 0.7)
            placed.append((x, y, size)); n_wall += 1
    # lone rocks in the shallows
    lone = [c for c in cells if -2.4 < c[2] < -0.2 and c[0] > 50 and not c[3]]
    rnd.shuffle(lone)
    n_lone = 0
    for x, y, z, _ in lone:
        if n_lone >= 24:
            break
        size = rnd.uniform(1.4, 2.8)
        if not free(x, y, size):
            continue
        boulder(ms, (x, y), size, 0.35 + size * 0.2, rnd, bottom=z - 0.6)
        placed.append((x, y, size)); n_lone += 1
    ob = ms.obj('gk_r7_boulders', mats)
    tri_b = ms.tris()
    gk.log('rejections', REJ)
    gk.log(f'r7 shore: boulders {n_wall} at the wall base + {n_lone} lone, {tri_b} tris')

    # ---- breakwater: replace the 81 small icosahedra of `shore`
    sh = bpy.data.objects['shore']
    boxes, labels = gk.island_boxes(sh)
    kill, cens = set(), []
    for i, nv, mn, mx in boxes:
        cx, cy = (mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2
        if nv in (11, 12) and -95 < cx < 5 and -180 < cy < -140 and mx[2] < 3.5 and mn[2] > -2.2:
            kill.add(i); cens.append((cx, cy))
    bm = bmesh.new(); bm.from_mesh(sh.data); bm.verts.ensure_lookup_table()
    dv = [bm.verts[i] for i in range(len(bm.verts)) if labels[i] in kill]
    bmesh.ops.delete(bm, geom=dv, context='VERTS')
    bm.to_mesh(sh.data); bm.free(); sh.data.update()
    bs = Mesh()
    cens.sort()
    for cx, cy in cens:
        size = rnd.uniform(3.0, 4.8)
        boulder(bs, (cx, cy), size, rnd.uniform(1.0, 1.7), rnd, bottom=-1.4)
    # irregular edge: smaller outliers on both sides of the spine
    for cx, cy in cens[::2]:
        for s in (-1, 1):
            if rnd.random() < 0.7:
                ang = math.atan2(-1.0, 3.0)  # spine runs roughly west-south-west
                px, py = cx + s * 3.4 * math.sin(ang) * -1 + rnd.uniform(-1, 1), cy + s * 3.4 * math.cos(ang) + rnd.uniform(-1, 1)
                boulder(bs, (px, py), rnd.uniform(1.5, 2.6), rnd.uniform(0.3, 0.9), rnd, bottom=-1.4)
    bob = bs.obj('gk_r7_breakwater', mats)
    gk.log(f'r7 shore: breakwater rebuilt: removed {len(kill)} old rocks, {len(cens)} boulders + outliers, {bs.tris()} tris')
    stats = dict(wall_boulders=n_wall, lone=n_lone, breakwater_removed=len(kill), breakwater_tris=bs.tris(), boulder_tris=tri_b,
                 tris_added=tri_b + bs.tris())
    gk.log('r7 shore', stats)
    return stats


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = Path(argv[0]) if argv else MAIN / 'blender' / 'Atrani-gaku-r7-shore.blend'
    assert out.name not in ('Atrani.blend', 'Atrani-web.blend', 'Atrani-gaku.blend', 'Atrani-gaku-r5.blend', 'Atrani-gaku-r6.blend')
    bpy.ops.wm.open_mainfile(filepath=str(SRC))
    bpy.ops.wm.save_as_mainfile(filepath=str(out), copy=False)
    build()
    bpy.ops.wm.save_as_mainfile(filepath=str(out))
    print('SAVED', out)
