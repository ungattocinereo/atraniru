"""Fix round 3: spindle trees -> cypresses on the ground, tent bump in front of the west arcade cut down."""
import math

import bmesh
import numpy as np

import bpy

import gk
import t45util as U
from meshkit import Part


def cypresses(coll):
    t = bpy.data.objects['terrain']
    boxes, labels = gk.island_boxes(t)
    sp = [(i, mn, mx) for i, n, mn, mx in boxes if n == 12 and (mx[2] - mn[2]) >= 8.0 and 1390 <= i <= 1425]
    sites = [((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, mx[2] - mn[2]) for i, mn, mx in sp]
    kill = {i for i, mn, mx in sp}
    bm = bmesh.new(); bm.from_mesh(t.data); bm.verts.ensure_lookup_table()
    dv = [bm.verts[i] for i in range(len(bm.verts)) if labels[i] in kill]
    bmesh.ops.delete(bm, geom=dv, context='VERTS')
    bm.to_mesh(t.data); bm.free(); t.data.update()
    gk.forget('terrain')
    r = gk.rng('cypress')
    p = Part()
    placed = 0
    prof = [(0.0, 0.45), (0.08, 0.8), (0.35, 1.0), (0.65, 0.78), (0.88, 0.36), (1.0, 0.0)]
    for x, y, h0 in sites:
        z = gk.ground_z(x, y)
        if z is None:
            continue
        H = min(14.0, max(8.0, h0 * 0.9 + r.uniform(-0.5, 0.5)))
        rm = 0.1 * H + 0.25
        n = 8
        rot = r.uniform(0, math.pi)
        # steep slope: sink the foot to the lowest ground under the crown disc so the base never hangs in the air
        zl = z
        for k in range(8):
            gz = gk.ground_z(x + rm * math.cos(math.pi / 4 * k), y + rm * math.sin(math.pi / 4 * k), default=z)
            zl = min(zl, gz)
        zl -= 0.4
        rings = []
        for f, w in prof:
            zz = zl + (z + H - zl) * f
            rr = rm * w
            if rr < 1e-3:
                rings.append(p.add([(x, y, zz)]))
            else:
                rings.append(p.add([(x + rr * math.cos(rot + 2 * math.pi * k / n), y + rr * math.sin(rot + 2 * math.pi * k / n), zz) for k in range(n)]))
        for a, b in zip(rings, rings[1:]):
            for k in range(n):
                k2 = (k + 1) % n
                if b != rings[-1]:
                    p.face((a + k, a + k2, b + k2, b + k))
                else:
                    p.face((a + k, a + k2, b))
        p.face([rings[0] + k for k in reversed(range(n))])
        placed += 1
    p.to_object('gk_cypresses', coll, [gk.mat('gaku_dark_cypress', (0.25, 0.33, 0.24))])
    gk.log(f'T fix3 cypresses: {len(sites)} spindle islands removed from terrain, {placed} cypresses placed (ground ray cast)')


BUMP = [(-67.5, -95.0), (-52.0, -95.0), (-52.0, -34.0), (-67.5, -34.0)]


def cut_bump():
    t = bpy.data.objects['terrain']
    co = U.get_co(t)
    ins = U.inside_poly(co[:, :2], BUMP)
    sel = ins & (co[:, 2] > 3.1) & (co[:, 2] < 14.0)
    gk.log(f'T fix3 bump: {int(sel.sum())} terrain verts lowered to 3.1 (max was {co[sel,2].max() if sel.any() else 0:.1f})')
    co[sel, 2] = 3.1
    U.set_co(t, co)
    gk.forget('terrain')


def run():
    cut_bump()
    cypresses(gk.coll())
    gk.forget()
