"""T9 church: one dome only, bell tower 3 square + 2 octagonal tiers, no clock.

Round 1 (realism-sheet.md): tier 4 = octagon with 8 arches standing inside the balustrade, tier 5 = octagon with
8 oculi and a flat cap. One opening per face on every tier.
"""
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


# --- tower tiers above the belfry (realism-sheet.md section 1) --------------------------------------------------
# Model below this: square shaft z 24.3-44.6 (string course at 35.5), belfry z 45.5-55.7 with one arch per face,
# platform slab z 56.2-56.6 with the balustrade (posts z 56.6-58.0). The balustrade stays: in life it stands at the
# foot of the octagon. The old narrower square tier z 56.6-65.8 is replaced by the octagonal tier 4.
T4 = dict(R=3.55, z0=56.58, z1=65.3, hw=0.95, base=58.3, top=63.6)      # 8 round arches, one per face
T5 = dict(R=2.85, z0=65.8, z1=72.4, r=0.62, zc=69.3)                    # 8 round oculi, one per face
POCKET = 0.6                                                           # real depth of every opening
DARK = 'gaku_dark_tower'                                               # back of the openings ('dark' -> class DARK)


def delete_square_tier3(ob):
    gk.delete_islands(ob, lambda n, mn, mx: mn[0] > 80.5 and mx[0] < 88.75 and mn[1] > 36.3 and mx[1] < 44.55
                      and mn[2] > 56.5 and mx[2] < 66.0, 'R1 old square tier 3 (z 56.6-65.8)')


def face_frame(k):
    """Octagon face k: outward normal and tangent (plan unit vectors)."""
    a = math.radians(45.0 * k)
    return (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))


def fp(c, n, u, s, z, d):
    """Point on a face: plan centre c, normal n, tangent u; s along the face, d out of the wall."""
    return (c[0] + s * u[0] + d * n[0], c[1] + s * u[1] + d * n[1], z)


def arch_band(p, c, n, u, z0, z1, hw, proud, w=0.22):
    """Arched frame (jambs + voussoir band) proud of the wall; opening half width hw, sill z0, crown z1."""
    spring = z1 - hw
    w_o = hw + w
    outer = [(-w_o, z0)] + [(-w_o * math.cos(math.pi * i / 10), spring + w_o * math.sin(math.pi * i / 10)) for i in range(11)] + [(w_o, z0)]
    inner = [(-hw, z0)] + [(-hw * math.cos(math.pi * i / 10), spring + hw * math.sin(math.pi * i / 10)) for i in range(11)] + [(hw, z0)]
    for j in range(len(outer) - 1):
        a0, a1, b0, b1 = outer[j], outer[j + 1], inner[j], inner[j + 1]
        p.quad(fp(c, n, u, *a0, proud), fp(c, n, u, *a1, proud), fp(c, n, u, *b1, proud), fp(c, n, u, *b0, proud))
        p.quad(fp(c, n, u, *a1, 0), fp(c, n, u, *a0, 0), fp(c, n, u, *a0, proud), fp(c, n, u, *a1, proud))
        p.quad(fp(c, n, u, *b0, 0), fp(c, n, u, *b1, 0), fp(c, n, u, *b1, proud), fp(c, n, u, *b0, proud))
    p.quad(fp(c, n, u, -w_o, z0, 0), fp(c, n, u, w_o, z0, 0), fp(c, n, u, w_o, z0, proud), fp(c, n, u, -w_o, z0, proud))


def arch_plate(p, c, n, u, z0, z1, hw, d):
    """Flat arch-shaped plate at depth d (negative = inside the wall): the dark back of an opening."""
    spring = z1 - hw
    pts = [(-hw, z0)] + [(-hw * math.cos(math.pi * i / 10), spring + hw * math.sin(math.pi * i / 10)) for i in range(11)] + [(hw, z0)]
    s = p.add([fp(c, n, u, x, z, d) for x, z in pts])
    p.face([s + i for i in range(len(pts))])


def ring_band(p, c, n, u, zc, r, proud, w=0.2, seg=16):
    """Round frame (annulus) proud of the wall around an oculus of radius r centred at height zc."""
    for i in range(seg):
        a0, a1 = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
        o0, o1 = ((r + w) * math.cos(a0), zc + (r + w) * math.sin(a0)), ((r + w) * math.cos(a1), zc + (r + w) * math.sin(a1))
        i0, i1 = (r * math.cos(a0), zc + r * math.sin(a0)), (r * math.cos(a1), zc + r * math.sin(a1))
        p.quad(fp(c, n, u, *o0, proud), fp(c, n, u, *o1, proud), fp(c, n, u, *i1, proud), fp(c, n, u, *i0, proud))
        p.quad(fp(c, n, u, *o1, 0), fp(c, n, u, *o0, 0), fp(c, n, u, *o0, proud), fp(c, n, u, *o1, proud))
        p.quad(fp(c, n, u, *i0, 0), fp(c, n, u, *i1, 0), fp(c, n, u, *i1, proud), fp(c, n, u, *i0, proud))


def disc_plate(p, c, n, u, zc, r, d, seg=16):
    s = p.add([fp(c, n, u, r * math.cos(2 * math.pi * i / seg), zc + r * math.sin(2 * math.pi * i / seg), d) for i in range(seg)])
    p.face([s + i for i in range(seg)])


def disc_cutter(c, n, u, zc, r, d0, d1, seg=16):
    """Round prism through the wall from depth d0 to d1 along the normal."""
    p = Part()
    ring_ = [(r * math.cos(2 * math.pi * i / seg), zc + r * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
    s = p.add([fp(c, n, u, x, z, d1) for x, z in ring_] + [fp(c, n, u, x, z, d0) for x, z in ring_])
    p.face([s + i for i in range(seg)])
    p.face([s + seg + i for i in reversed(range(seg))])
    for i in range(seg):
        j = (i + 1) % seg
        p.face((s + j, s + i, s + seg + i, s + seg + j))
    return p


def build_tier4(coll, m, dark):
    R, z0, z1, hw, base, top = (T4[k] for k in ('R', 'z0', 'z1', 'hw', 'base', 'top'))
    p = Part()
    p.prism(ring(R), z0, z1, 0)
    ob = p.to_object('gk_tower_t4', coll, [m])
    ap = R * math.cos(math.radians(22.5))
    cuts = []
    fr, dk = Part(), Part()
    for k in range(8):
        n, u = face_frame(k)
        c = (AX[0] + ap * n[0], AX[1] + ap * n[1])
        cc = (AX[0] + (ap + 0.5 - POCKET) * n[0], AX[1] + (ap + 0.5 - POCKET) * n[1])
        cuts.append(arch_cutter(cc, u, hw, top - hw, base, 0.5, name='t4cut'))
        arch_band(fr, c, n, u, base, top, hw, 0.12)
        fr.obox((c[0] - 0.08 * n[0], c[1] - 0.08 * n[1]), u, 2 * hw, 0.1, base, base + 0.95, 0)      # little balustrade in the opening
        arch_plate(dk, c, n, u, base, top, hw - 0.02, -POCKET + 0.03)
    boolean_cut(ob, cuts, coll)
    fo = fr.to_object('gk_tower_t4_frames', coll, [m])
    do = dk.to_object('gk_belfry_dark_t4', coll, [dark])
    c = Part()
    c.prism(ring(R + 0.2), z0, z0 + 0.4, 0)             # base string course on the platform
    c.prism(ring(R + 0.15), z1 - 0.3, z1, 0)            # drip
    c.prism(ring(R + 0.38), z1, z1 + 0.5, 0)            # cornice plate; tier 5 starts on it
    co = c.to_object('gk_tower_t4_cornice', coll, [m])
    gk.log(f'R1 tower tier 4: octagon R {R}, z {z0}-{z1}, 8 arches hw {hw} z {base}-{top}, pocket {POCKET}')
    return ob, fo, co, do


def build_tier5(coll, m, dark):
    R, z0, z1, r, zc = (T5[k] for k in ('R', 'z0', 'z1', 'r', 'zc'))
    p = Part()
    p.prism(ring(R), z0, z1, 0)
    ob = p.to_object('gk_tower_t5', coll, [m])
    ap = R * math.cos(math.radians(22.5))
    cuts = []
    fr, dk = Part(), Part()
    for k in range(8):
        n, u = face_frame(k)
        c = (AX[0] + ap * n[0], AX[1] + ap * n[1])
        cuts.append(disc_cutter(c, n, u, zc, r, -POCKET, 0.5))
        ring_band(fr, c, n, u, zc, r, 0.1)
        disc_plate(dk, c, n, u, zc, r - 0.02, -POCKET + 0.03)
    boolean_cut(ob, cuts, coll)
    fr.to_object('gk_tower_t5_frames', coll, [m])
    dk.to_object('gk_belfry_dark_t5', coll, [dark])
    # flat cap: drip, cornice plate, very low octagonal roof, thin iron cross. No dome, no ball.
    c = Part()
    c.prism(ring(R + 0.15), z1 - 0.3, z1, 0)
    c.prism(ring(R + 0.42), z1, z1 + 0.5, 0)
    zr = z1 + 0.5
    base = ring(R + 0.1)
    s = c.add([(x, y, zr) for x, y in base] + [(AX[0], AX[1], zr + 0.9)])
    for i in range(8):
        c.face((s + i, s + (i + 1) % 8, s + 8))
    zt = zr + 0.9
    c.box(AX[0] - 0.07, AX[1] - 0.07, zt - 0.2, AX[0] + 0.07, AX[1] + 0.07, zt + 4.2)
    c.box(AX[0] - 0.55, AX[1] - 0.06, zt + 3.1, AX[0] + 0.55, AX[1] + 0.06, zt + 3.24)
    c.to_object('gk_tower_t5_cap', coll, [m])
    gk.log(f'R1 tower tier 5: octagon R {R}, z {z0}-{z1}, 8 oculi r {r} at z {zc}; flat cap to z {zt:.1f}, cross to {zt + 4.2:.1f}')
    return ob


def build_shaft_arches(coll, m, dark):
    """Upper storey of the square shaft (z 35.8-44.6): the mesh has small windows on the east and north faces only.
    One framed arch on the south and west faces, the two that K1-K3 see."""
    fr, dk = Part(), Part()
    for n, u, c in (((0.0, -1.0), (1.0, 0.0), (AX[0], 36.06)), ((-1.0, 0.0), (0.0, -1.0), (80.26, AX[1]))):
        arch_band(fr, c, n, u, 40.6, 43.9, 0.9, 0.12)
        arch_plate(dk, c, n, u, 40.6, 43.9, 0.88, 0.03)
    fr.to_object('gk_tower_t2_frames', coll, [m])
    dk.to_object('gk_belfry_dark_t2', coll, [dark])
    # Review 1: the belfry (z 45.5-55.7) has its bell arch only as a flat inset panel in `landmarks` with the wall
    # material, so the painted frames showed a blank storey. A framed dark arch on all four faces, behind the bell relief.
    fr, dk = Part(), Part()
    for n, u, c in (((0.0, -1.0), (1.0, 0.0), (AX[0], 36.09)), ((-1.0, 0.0), (0.0, -1.0), (80.29, AX[1])),
                    ((0.0, 1.0), (-1.0, 0.0), (AX[0], 44.76)), ((1.0, 0.0), (0.0, 1.0), (88.96, AX[1]))):
        arch_band(fr, c, n, u, 47.52, 53.53, 1.22, 0.1)
        arch_plate(dk, c, n, u, 47.52, 53.53, 1.2, 0.03)
    fr.to_object('gk_tower_t3_frames', coll, [m])
    dk.to_object('gk_belfry_dark_t3', coll, [dark])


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
    delete_square_tier3(ob)
    gk.forget()
    coll = gk.coll()
    m = gk.mat(WALL)
    dark = gk.mat(DARK, (0.16, 0.2, 0.36))
    build_tier4(coll, m, dark)
    build_tier5(coll, m, dark)
    build_shaft_arches(coll, m, dark)
    patch_turret_hole(coll, m)
    gk.forget()
