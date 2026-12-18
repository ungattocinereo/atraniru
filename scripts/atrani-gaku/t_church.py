"""T9 church: one dome only, bell tower 3 square + 2 octagonal tiers, no clock."""
import math

import bpy

import gk
from meshkit import Part, arch_cutter, boolean_cut

AX = (84.65, 40.45)           # bell tower axis
WALL = 'Calce e colori del borgo'


def ring(R, n=8, rot=22.5):
    """Regular polygon ring, faces centred on the compass axes when rot = 22.5 (vertex at 22.5 deg)."""
    return [(AX[0] + R * math.cos(math.radians(rot + 360.0 / n * i)),
             AX[1] + R * math.sin(math.radians(rot + 360.0 / n * i))) for i in range(n)]


def delete_second_dome(ob):
    # turret footprint x 51.6..60.4, y 16.8..25.7: cap, drum, lantern, piers, windows (z 27..48.5)
    gk.delete_islands(ob, lambda n, mn, mx: mn[0] >= 51 and mx[0] <= 61 and mn[1] >= 16.3 and mx[1] <= 26.2
                      and mn[2] > 27 and mx[2] < 48.5, 'T9 second dome')


def delete_old_tiers(ob):
    # square tier 4 (z 65.9-71) and thin spire (z 71.5-80); cornice of tier 3 starts at z 64.9-65.8 and stays
    gk.delete_islands(ob, lambda n, mn, mx: mn[0] > 79 and mx[0] < 90 and mn[1] > 35 and mx[1] < 46
                      and mn[2] > 65.6 and mx[2] < 80.5, 'T9 old tower tiers 4-5')


def arch_frame(p, R, k, z0, z1, hw, proud):
    """Arched frame ring (voussoir band) proud of octagon face k; face plane normal angle = 45*k deg."""
    a = math.radians(45.0 * k)
    nx, ny = math.cos(a), math.sin(a)
    ux, uy = -ny, nx
    ap = R * math.cos(math.radians(22.5))
    pts_o, pts_i = [], []
    spring = z0 + (z1 - z0) - hw          # arch top = z1, semicircle radius hw (outer hw+0.22)
    w_o = hw + 0.22
    for i in range(0, 11):
        t = math.pi * i / 10
        for (hw_, lst, up) in ((w_o, pts_o, 0.22), (hw, pts_i, 0.0)):
            s = hw_ * math.cos(math.pi - t)
            z = spring + hw_ * math.sin(math.pi - t) if False else spring + hw_ * math.sin(t)
            lst.append((s, z))
    # outer ring starts at left bottom, goes over the top to the right bottom; same for inner
    cx, cy = AX[0] + ap * nx, AX[1] + ap * ny

    def P(s, z, d):
        return (cx + s * ux + d * nx, cy + s * uy + d * ny, z)
    # left jamb, arch, right jamb as quads between outer and inner polylines
    outer = [(-w_o, z0)] + [(-w_o * math.cos(math.pi * i / 10), spring + w_o * math.sin(math.pi * i / 10)) for i in range(11)] + [(w_o, z0)]
    inner = [(-hw, z0)] + [(-hw * math.cos(math.pi * i / 10), spring + hw * math.sin(math.pi * i / 10)) for i in range(11)] + [(hw, z0)]
    for j in range(len(outer) - 1):
        a0, a1 = outer[j], outer[j + 1]
        b0, b1 = inner[j], inner[j + 1]
        # front face of the frame (proud) and the two side reveals
        p.quad(P(*a0, proud), P(*a1, proud), P(*b1, proud), P(*b0, proud))
        p.quad(P(*a1, 0), P(*a0, 0), P(*a0, proud), P(*a1, proud))        # outer reveal
        p.quad(P(*b0, 0), P(*b1, 0), P(*b1, proud), P(*b0, proud))        # inner reveal
    # sill block under the opening
    p.quad(P(-w_o, z0, 0), P(w_o, z0, 0), P(w_o, z0, proud), P(-w_o, z0, proud))


def build_tier4(coll, m):
    R, z0, z1 = 3.1, 65.9, 71.0
    p = Part()
    p.prism(ring(R), z0, z1, 0)
    ob = p.to_object('gk_tower_t4', coll, [m])
    # pocket 0.04 deep in each face (the check wants radial ratio <= 1.10 at z 68, so the arch reads by its frame)
    ap = R * math.cos(math.radians(22.5))
    cuts = []
    for k in range(8):
        a = math.radians(45.0 * k)
        nx, ny = math.cos(a), math.sin(a)
        c = (AX[0] + (ap + 0.5 - 0.04) * nx, AX[1] + (ap + 0.5 - 0.04) * ny)
        cuts.append(arch_cutter(c, (-ny, nx), 0.62, 67.6, 66.7, 0.5, name='t4cut'))
    boolean_cut(ob, cuts, coll)
    fr = Part()
    for k in range(8):
        arch_frame(fr, R, k, 66.7, 70.0, 0.62, 0.12)
    fo = fr.to_object('gk_tower_t4_frames', coll, [m])
    # tier-4 cornice (plate with a drip below) closing the tier
    c = Part()
    c.prism(ring(3.45), 71.0, 71.5, 0)
    c.prism(ring(3.25), 70.7, 71.0, 0)
    c.prism(ring(3.35), 65.9, 66.3, 0)        # base string course
    co = c.to_object('gk_tower_t4_cornice', coll, [m])
    return ob, fo, co


def build_tier5(coll, m):
    p = Part()
    p.prism(ring(2.3), 71.5, 76.0, 0)                       # drum
    p.prism(ring(2.62), 76.0, 76.3, 0)                      # eave slab
    # ribbed cap: 16-gon rings, 8 ribs at the octagon vertices proud of the web
    steps = 7
    rings = []
    for i in range(steps + 1):
        t = math.radians(80.0 * i / steps)
        z = 76.3 + 2.2 * math.sin(t)
        r = 2.4 * math.cos(t)
        rings.append((z, r))
    prev = None
    for z, r in rings:
        pts = []
        for j in range(16):
            rr = r * (1.0 if j % 2 == 0 else 0.93)
            ang = math.radians(22.5 + 22.5 * j)
            pts.append((AX[0] + rr * math.cos(ang), AX[1] + rr * math.sin(ang), z))
        if prev is not None:
            s = len(p.v); p.v.extend(pts)
            for j in range(16):
                jj = (j + 1) % 16
                p.face((s - 16 + j, s - 16 + jj, s + jj, s + j))
        else:
            s = len(p.v); p.v.extend(pts)
        prev = pts
    # close the top
    s = len(p.v) - 16
    p.face([s + i for i in range(16)])
    # lantern ball + cross
    zc = rings[-1][0]
    p.box(AX[0] - 0.18, AX[1] - 0.18, zc, AX[0] + 0.18, AX[1] + 0.18, zc + 0.36)
    p.box(AX[0] - 0.06, AX[1] - 0.06, zc + 0.36, AX[0] + 0.06, AX[1] + 0.06, 80.0)
    p.box(AX[0] - 0.4, AX[1] - 0.05, 79.2, AX[0] + 0.4, AX[1] + 0.05, 79.4)
    # plain openings-as-blind-arches would break the 1.10 radial rule: tier 5 stays a clean drum
    return p.to_object('gk_tower_t5', coll, [m])


def patch_turret_hole(coll, m):
    """After the dome turret is gone, the roof behind the nave keeps a clean flat top at z 36.5-37 (existing)."""
    return None


DOME_FACTORS = {'now': (1.0, 1.0), 'half': (1.15 / 1.30, 1.125 / 1.25), 'life': (1 / 1.30, 1 / 1.25)}


def scale_dome(ob, mode):
    """Main dome + drum + lantern (islands around axis 70, 13.45, z >= 44) scaled about the drum base point."""
    fz, fxy = DOME_FACTORS[mode]
    boxes, labels = gk.island_boxes(ob)
    pick = {i for i, n, mn, mx in boxes if mn[0] >= 58 and mx[0] <= 80 and mn[1] >= 3 and mx[1] <= 23 and mn[2] >= 44}
    if not pick or (fz == 1.0 and fxy == 1.0):
        gk.log(f'T9 dome mode {mode}: {len(pick)} islands, nothing scaled')
        return
    zb = min(mn[2] for i, n, mn, mx in boxes if i in pick)
    cx, cy = 70.0, 13.45
    me = ob.data
    for v in me.vertices:
        if labels[v.index] in pick:
            v.co.x = cx + (v.co.x - cx) * fxy
            v.co.y = cy + (v.co.y - cy) * fxy
            v.co.z = zb + (v.co.z - zb) * fz
    me.update()
    top = max(mx[2] for i, n, mn, mx in boxes if i in pick)
    gk.log(f'T9 dome mode {mode}: scaled {len(pick)} islands (drum+dome+lantern) about ({cx},{cy},z {zb:.1f}) by z {fz:.3f} / xy {fxy:.3f}; top z {top:.1f} -> {zb + (top - zb) * fz:.1f}')


def run():
    ob = bpy.data.objects['landmarks']
    scale_dome(ob, getattr(gk, 'DOME_MODE', 'half'))
    delete_second_dome(ob)
    delete_old_tiers(ob)
    gk.forget()
    coll = gk.coll()
    m = gk.mat(WALL)
    build_tier4(coll, m)
    build_tier5(coll, m)
    patch_turret_hole(coll, m)
    gk.forget()
