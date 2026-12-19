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


# --- round 1 realism fixes (docs/concepts/hero-gaku/realism-sheet.md, section 7) ---------------------------------
# Two thin shafts in `town` stand far above the roofs next to them and read as extra towers (one beside the pink
# palazzo, one at the top of the valley). Photos show nothing there. Each is pressed down to a stair-head box.
SPIKES = [  # plan box of the island (x0, y0, x1, y1), roof level beside it, new top
    ((16.5, 97.5, 21.4, 101.3), 40.9, 43.4),
    ((-28.3, 167.7, -20.6, 173.4), 88.3, 90.6),
]


def lower_spikes():
    town = bpy.data.objects['town']
    boxes, labels = gk.island_boxes(town)
    co = np.empty(len(town.data.vertices) * 3); town.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    for (x0, y0, x1, y1), zr, znew in SPIKES:
        hit = [(i, mx[2]) for i, n, mn, mx in boxes if mn[0] >= x0 and mx[0] <= x1 and mn[1] >= y0 and mx[1] <= y1
               and mx[2] > znew + 2.0 and mn[2] < zr]
        for i, top in hit:
            m = (labels == i) & (co[:, 2] > zr)
            co[m, 2] = zr + (co[m, 2] - zr) * (znew - zr) / (top - zr)
            gk.log(f'R1 spike: town island {i} top {top:.1f} -> {znew} ({int(m.sum())} verts)')
        if not hit:
            gk.log(f'R1 spike: nothing found in {(x0, y0, x1, y1)}')
        # windows and details of other objects left hanging above the new top
        for name in ('glass', 'props', 'lamps'):
            ob = bpy.data.objects.get(name)
            if ob is not None:
                gk.delete_islands(ob, lambda n, mn, mx: mn[0] >= x0 - 0.5 and mx[0] <= x1 + 0.5 and mn[1] >= y0 - 0.5
                                  and mx[1] <= y1 + 0.5 and mn[2] > znew - 0.3, f'R1 spike leftovers in {name}')
    town.data.vertices.foreach_set('co', co.reshape(-1)); town.data.update()


def piazza_paving():
    """Piazza Umberto I (x -30..6, y 12..34, z 5.6) is paved in `town`, but terrain triangles with the hillside
    material show at its north-east corner and under the clock-gable stairs. They get the lane paving material."""
    ter = bpy.data.objects['terrain']
    names = [m.name if m else '' for m in ter.data.materials]
    src = [i for i, n in enumerate(names) if n.startswith('Monte')]
    dst = [i for i, n in enumerate(names) if n.startswith('Pietra dei vicoli')]
    if not src or not dst:
        gk.log('R1 piazza: materials not found', names); return
    k = 0
    M = ter.matrix_world
    for p in ter.data.polygons:
        if p.material_index in src:
            c = M @ p.center
            # review 1: also the open ground between the seafront row and the church (x 8..45), painted as grass before
            if (-36.0 < c.x < 8.0 and 10.0 < c.y < 46.0 and c.z < 13.0) or (8.0 <= c.x < 45.0 and 10.0 < c.y < 42.0 and c.z < 17.0):
                p.material_index = dst[0]; k += 1
    ter.data.update()
    gk.log(f'R1 piazza: {k} terrain faces hillside -> paving')


def pier_comet():
    """A Christmas comet (star with three tails) hangs on the bastion pier between niches 1 and 2, right behind the
    anchor rock. It is not in the photos."""
    gk.delete_islands(bpy.data.objects['lamps'], lambda n, mn, mx: mn[0] > 47.5 and mx[0] < 51.8 and mn[1] > -9.2
                      and mx[1] < -5.4 and mn[2] > 7.8 and mx[2] < 13.2, 'R1 comet on the bastion pier')


def deck_leftovers():
    """Round 3: two cars on the SS163 deck (near x -17 and x 13) lost their bodies in the old pipeline; the eight
    wheels (`props`) and four headlights (`lamps`) that were left lie loose on the road."""
    def on_deck(mn, mx):
        c = (mn + mx) / 2
        return (-21.5 < c[0] < -13.0 and -5.0 < c[1] < 0.5) or (11.5 < c[0] < 17.5 and 5.5 < c[1] < 10.0)
    gk.delete_islands(bpy.data.objects['props'], lambda n, mn, mx: n == 34 and mn[2] > 13.4 and mx[2] < 14.3
                      and on_deck(mn, mx), 'R3 loose car wheels on SS163')
    gk.delete_islands(bpy.data.objects['lamps'], lambda n, mn, mx: n == 6 and mn[2] > 14.0 and mx[2] < 14.4
                      and (mx[0] - mn[0]) < 0.2 and on_deck(mn, mx), 'R3 loose headlights on SS163')


def west_bay_wedges():
    """Round 3: big terrain triangles rise from the plaza level towards the hill and poke through the dark back walls
    of west arcade bays 1-5 as pale pyramids on the bay floors. Every terrain face that is above the floor (z > 3.3)
    somewhere inside the bays (facade line to 3.3 m behind it) is deleted; gk_west_plaza is the floor there."""
    import t_west
    foot = [np.array(q, float) for q in t_west.ARCADE_FOOT]

    def off(d):
        out = []
        for k in range(len(foot)):
            a = foot[max(k - 1, 0)]; b = foot[min(k + 1, len(foot) - 1)]
            t = (b - a) / np.linalg.norm(b - a)
            nv = np.array([t[1], -t[0]])
            if nv[0] < 0:
                nv = -nv                                   # towards the sea
            out.append(foot[k] + nv * d)
        return out
    poly = [tuple(q) for q in off(0.3)] + [tuple(q) for q in reversed(off(-3.3))]
    ter = bpy.data.objects['terrain']
    bm = bmesh.new(); bm.from_mesh(ter.data)
    kill = []
    for f in bm.faces:
        c = f.calc_center_median()
        if not (-75.0 < c.x < -30.0 and -60.0 < c.y < 0.0):
            continue
        vs = [v.co for v in f.verts]
        pts = [c] + vs + [(a + b) / 2 for a, b in zip(vs, vs[1:] + vs[:1])] + [(c + v) / 2 for v in vs]
        P = np.array([[q.x, q.y] for q in pts])
        ins = U.inside_poly(P, poly)
        if any(i and q.z > 3.3 for i, q in zip(ins, pts)):
            kill.append(f)
    n = len(kill)
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    lv = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=lv, context='VERTS')
    bm.to_mesh(ter.data); bm.free(); ter.data.update()
    gk.forget('terrain')
    gk.log(f'R3 west bays: {n} terrain faces above the bay floors deleted')


def west_boulders():
    """Final hero: loose boulders (12- and 18-vertex lumps and standing slabs, 3-10 m) lie scattered over the bare slope west of the town.
    The photos show terraces and scrub there, no field of boulders. Runs after cypresses(), which picks its trees by
    island number."""
    gk.delete_islands(bpy.data.objects['terrain'], lambda n, mn, mx: n in (12, 18) and mx[0] < -125.0 and mn[1] > -300.0
                      and mx[1] < 120.0 and (mx - mn).max() < 14.0 and (mx[2] - mn[2]) < 12.0, 'hero: boulders on the west slope')
    gk.forget('terrain')


def run():
    cut_bump()
    cypresses(gk.coll())
    pier_comet()
    lower_spikes()
    piazza_paving()
    deck_leftovers()
    west_bay_wedges()
    west_boulders()
    gk.forget()
