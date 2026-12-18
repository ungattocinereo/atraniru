"""T1 west arcade: bay 5 closed by a plain wall, white house in front of it, new low bay 0 at the south-west end.

Measured (not the work-order coordinates, which came from bounding boxes): the five bays are open arches on a
curved facade; outer (sea) face lines are
  B1 (-60.04,-46.25)-(-58.14,-39.37)   B2 (-57.65,-37.73)-(-55.45,-31.10)   B3 (-54.86,-29.61)-(-51.62,-24.29)
  B4 (-50.60,-22.97)-(-46.08,-17.57)   B5 (-44.96,-16.29)-(-40.39,-12.27)
The curve runs on south-west of bay 1, so bay 0 continues from (-60.04,-46.25) southwards (see build report).
"""
import math

import bpy

import gk
import kit_arch as ka
from meshkit import Part

WALL = 'Calce e colori del borgo'
ARCH = 'Muratura delle arcate'


def unit(x, y):
    L = math.hypot(x, y)
    return (x / L, y / L)


def close_bay5(coll, m):
    shore = bpy.data.objects['shore']
    gk.delete_islands(shore, lambda n, mn, mx: n == 30 and abs(mn[0] + 45.16) < 0.3 and abs(mn[1] + 16.59) < 0.3
                      and mx[0] < -39.8, 'T1 bay 5 arch head')
    # (stage 1b: the wall that closed bay 5 is gone, the bay is open and dark like bays 1-4)


def white_house(coll, m):
    L, Dp = 12.0, 6.0
    e = unit(0.7525, 0.6587)                     # along the facade
    # 12 m long: starts 2 m before bay 5 (on the bay 5 facade line), runs 4 m past it; may hide part of bay 5 from the sea
    back0 = (-45.0 - 2.0 * e[0], -16.3 - 2.0 * e[1])
    nout = (e[1], -e[0])                         # towards the sea (east-south-east)
    z_base, z_roof = 2.4, 14.0
    p = Part()
    p.obox((back0[0] + e[0] * L / 2 + nout[0] * Dp / 2, back0[1] + e[1] * L / 2 + nout[1] * Dp / 2),
           e, L, Dp, z_base, z_roof, 0)
    # frame in which the sea facade is written: origin on the facade plane at the left end, n points INTO the wall
    c0 = (back0[0] + nout[0] * Dp, back0[1] + nout[1] * Dp)
    nin = (-nout[0], -nout[1])
    u = e
    # string course between floors, cornice, plinth
    ka.lbox(p, c0, u, nin, -0.12, L + 0.12, -0.16, 0.0, 8.15, 8.45)
    ka.lbox(p, c0, u, nin, -0.2, L + 0.2, -0.28, 0.0, 13.55, 14.0)
    ka.lbox(p, c0, u, nin, -0.1, L + 0.1, -0.14, 0.0, z_base, 3.7)
    # roof parapet, 0.9 m
    pt = 0.28
    ka.lbox(p, c0, u, nin, -0.2, L + 0.2, -0.28, -0.28 + pt + 0.1, 14.0, 14.9)
    ka.lbox(p, c0, u, nin, -0.2, L + 0.2, Dp - pt, Dp + 0.0, 14.0, 14.9)
    ka.lbox(p, c0, u, nin, -0.2, -0.2 + pt, -0.28, Dp, 14.0, 14.9)
    ka.lbox(p, c0, u, nin, L + 0.2 - pt, L + 0.2, -0.28, Dp, 14.0, 14.9)
    # five window axes per storey, door at the centre of the ground floor, balcony above it
    axes = [1.05 + 1.65 * k for k in range(7)]
    for i, s in enumerate(axes):
        if i != 3:
            ka.window(p, c0, u, nin, s, 4.5, 6.9, 0.95, 0.0)
        ka.window(p, c0, u, nin, s, 9.9 if i != 3 else 9.8, 12.3, 0.95 if i != 3 else 1.1, 0.0)
    s = axes[3]
    ka.lbox(p, c0, u, nin, s - 0.75, s - 0.62, -0.14, 0.0, z_base, 5.6)      # door frame
    ka.lbox(p, c0, u, nin, s + 0.62, s + 0.75, -0.14, 0.0, z_base, 5.6)
    ka.lbox(p, c0, u, nin, s - 0.75, s + 0.75, -0.14, 0.0, 5.45, 5.7)
    ka.lbox(p, c0, u, nin, s - 0.95, s + 0.95, -0.55, 0.0, z_base, 3.2)        # step
    ka.lbox(p, c0, u, nin, s - 0.62, s + 0.62, -0.06, 0.0, 3.3, 5.45)          # door leaf
    # balcony on the upper floor, centre axis
    ka.lbox(p, c0, u, nin, s - 1.2, s + 1.2, -0.95, 0.0, 9.45, 9.72)
    ka.lbox(p, c0, u, nin, s - 1.2, s + 1.2, -0.95, -0.85, 10.5, 10.62)
    ka.lbox(p, c0, u, nin, s - 1.2, s - 1.1, -0.95, 0.0, 10.5, 10.62)
    ka.lbox(p, c0, u, nin, s + 1.1, s + 1.2, -0.95, 0.0, 10.5, 10.62)
    for k in range(9):
        sb = s - 1.1 + 0.275 * k
        ka.lbox(p, c0, u, nin, sb - 0.025, sb + 0.025, -0.93, -0.87, 9.72, 10.5)
    # end walls: one window each storey
    ue = nout
    ne = (-e[0], -e[1])
    for cc, nn in ((c0, ne), ((c0[0] + e[0] * L, c0[1] + e[1] * L), e)):
        pass
    return p.to_object('gk_white_house', coll, [m])


def bay0(coll, m_arch):
    """Low arch continuing the arcade south-west of bay 1. Wall block filled behind it up to the SS163 deck."""
    E0 = (-60.04, -46.25)
    E1 = (-61.00, -55.65)
    u = unit(E1[0] - E0[0], E1[1] - E0[1])       # south
    n = (u[1], -u[0])                            # into the hill (west)
    if n[0] > 0:
        n = (-n[0], -n[1])
    Lw = math.hypot(E1[0] - E0[0], E1[1] - E0[1])
    c = ((E0[0] + E1[0]) / 2, (E0[1] + E1[1]) / 2)
    hw, base, spring, crown = 3.0, 7.0, 9.5, 12.8
    p = Part()
    # block: facade at d = 0, 7 m into the hill, top level with the SS163 deck
    from_s, to_s = -Lw / 2, Lw / 2
    body = [(from_s, 6.0), (to_s, 6.0), (to_s, 14.95), (from_s, 14.95)]
    # arch pocket 3 m deep, then the filled block behind (pocket cut from the block by building it as pieces)
    # left and right piers, top spandrel, back
    pc = ka.prof(hw, base, spring, crown, 14)
    # block with pocket: assemble from boxes + arch-shaped top piece
    ka.lbox(p, c, u, n, from_s, -hw, 0.0, 7.0, 5.0, 14.95, 0)            # south pier (u points south: s<0 is north)
    ka.lbox(p, c, u, n, hw, to_s, 0.0, 7.0, 6.0, 14.95, 0)
    ka.lbox(p, c, u, n, -hw, hw, 3.0, 7.0, 6.0, 14.95, 0)               # back fill behind the pocket
    ka.lbox(p, c, u, n, -hw, hw, 0.0, 3.0, 6.0, base, 0)                # floor of the pocket, sill z 7
    # head above the arch: polygon between arch outline and top
    top = 14.95
    head = [pt for pt in pc[1:-1]] + [(hw, top), (-hw, top)]
    ka.slab(p, c, u, n, head, 0.0, 3.0, 0)
    ka.band(p, c, u, n, hw, base, spring, crown, 0.45, 0.0, 0.18, 0)
    # cornice at deck level
    ka.lbox(p, c, u, n, from_s - 0.1, to_s + 0.1, -0.3, 0.0, 14.45, 14.95, 0)
    # round 2: dark arch-shaped plate just inside the pocket, so bay 0 reads as the fifth (smaller) opening of the arcade
    dk = Part()
    ka.slab(dk, c, u, n, ka.prof(hw - 0.05, base, spring, crown - 0.05, 14), 0.3, 0.4, 0)   # arch-shaped, 0.3 m behind the face
    dk.to_object('gk_west_bay0_dark', coll, [gk.mat('gaku_dark_west', (0.16, 0.16, 0.17))])
    return p.to_object('gk_west_bay0', coll, [m_arch])


BAYS = [((-60.04, -46.25), (-58.14, -39.37)), ((-57.65, -37.73), (-55.45, -31.10)),
        ((-54.86, -29.61), (-51.62, -24.29)), ((-50.60, -22.97), (-46.08, -17.57)),
        ((-44.96, -16.29), (-40.39, -12.27))]
SPRING, CROWN, FACE_TOP = 8.2, 11.5, 14.45     # crown at 3/4 of the wall (3.15..14.45): tall arches like the central ones in the photo
BACK_D = 3.4                                  # dark back wall this far behind the facade


def bay_backs(coll, m_dark):
    """Dark back wall BACK_D behind each bay 1-5, and a dark soffit tunnel under the lowered arch, so the openings read as
    deep and open."""
    p = Part()
    for a, b in BAYS:
        u = unit(b[0] - a[0], b[1] - a[1])
        n = (-u[1], u[0])
        if n[0] > 0:
            n = (-n[0], -n[1])
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        w = math.hypot(b[0] - a[0], b[1] - a[1]) + 0.8
        p.obox((mid[0] + n[0] * BACK_D, mid[1] + n[1] * BACK_D), u, w, 0.4, 2.0, 13.0, 0)
        # soffit: arch surface from the lintel back to the back wall
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        hw = L / 2
        pc = ka.prof(hw, 3.0, SPRING, CROWN, 14)[1:-1]
        for (s0, z0), (s1, z1) in zip(pc, pc[1:]):
            p.quad(ka.P(mid, u, n, s0, 0.4, z0), ka.P(mid, u, n, s1, 0.4, z1),
                   ka.P(mid, u, n, s1, BACK_D, z1), ka.P(mid, u, n, s0, BACK_D, z0), 0)
    return p.to_object('gk_west_bay_backs', coll, [m_dark])


def lowered_arches(coll, m):
    """Infill above a new low segmental arch in each of the five bays: opening tall, crown at 3/4 of the wall (spring 8.2, crown 11.5 m),
    old tall opening hidden behind the face."""
    p = Part()
    for a, b in BAYS:
        u = unit(b[0] - a[0], b[1] - a[1])
        n = (-u[1], u[0])
        if n[0] > 0:
            n = (-n[0], -n[1])
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        hw = L / 2
        pc = ka.prof(hw, 3.0, SPRING, CROWN, 14)[1:-1]
        outline = [(-hw - 0.4, SPRING)] + pc + [(hw + 0.4, SPRING), (hw + 0.4, FACE_TOP), (-hw - 0.4, FACE_TOP)]
        ka.slab(p, mid, u, n, outline, -0.22, 0.45, 0)
        ka.band(p, mid, u, n, hw, 3.2, SPRING, CROWN, 0.4, -0.22, 0.16, 0)
        ka.lbox(p, mid, u, n, -hw - 0.5, hw + 0.5, -0.5, 0.2, FACE_TOP - 0.1, FACE_TOP + 0.55, 0)   # cornice above the arches
    return p.to_object('gk_west_lowered_arches', coll, [m])


ARCADE_FOOT = [(-60.04, -46.25), (-58.14, -39.37), (-57.65, -37.73), (-55.45, -31.10), (-54.86, -29.61),
               (-51.62, -24.29), (-50.60, -22.97), (-46.08, -17.57), (-44.96, -16.29), (-40.39, -12.27)]


def west_plaza(terrain, coll, m_sand):
    """A flat platform (z 3.15 at the arcade foot, 2.85 at its sea edge) in front of and inside bays 1-5, replacing the
    lumpy terrain there: terrain faces fully inside the footprint are deleted, verts partly inside are clamped."""
    import numpy as np
    import bmesh
    import t45util as U
    foot = [np.array(q, float) for q in ARCADE_FOOT]
    t0 = foot[0] - foot[1]; t0 /= np.linalg.norm(t0)
    t1 = foot[-1] - foot[-2]; t1 /= np.linalg.norm(t1)
    foot = [foot[0] + t0 * 1.0] + foot + [foot[-1] + t1 * 2.5]
    nrm = []
    for k in range(len(foot)):
        a = foot[max(k - 1, 0)]; b = foot[min(k + 1, len(foot) - 1)]
        t = b - a; t /= np.linalg.norm(t)
        nv = np.array([t[1], -t[0]])            # towards the sea (east side)
        if nv[0] < 0:
            nv = -nv
        nrm.append(nv)
    IN, OUT = -9.0, 7.0
    inner = [f + nv * IN for f, nv in zip(foot, nrm)]
    outer = [f + nv * OUT for f, nv in zip(foot, nrm)]
    poly = inner + list(reversed(outer))
    co = U.get_co(terrain)
    P = co[:, :2]
    inside = U.inside_poly(P, [tuple(q) for q in poly])
    bm = bmesh.new(); bm.from_mesh(terrain.data); bm.verts.ensure_lookup_table()
    kill = [f for f in bm.faces if all(inside[v.index] for v in f.verts)]
    bmesh.ops.delete(bm, geom=kill, context='FACES_ONLY')
    lone = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=lone, context='VERTS')
    bm.to_mesh(terrain.data); bm.free(); terrain.data.update()
    co = U.get_co(terrain)
    inside = U.inside_poly(co[:, :2], [tuple(q) for q in poly])
    clamp = inside & (co[:, 2] > 3.1) & (co[:, 2] < 14.0)
    co[clamp, 2] = 3.1
    U.set_co(terrain, co)
    # the platform
    p = Part()
    top_in = [(q[0], q[1], 3.15) for q in inner]
    top_mid = [(f[0], f[1], 3.15) for f in foot]
    top_out = [(q[0], q[1], 2.85) for q in outer]
    bot_out = [(q[0], q[1], 1.0) for q in outer]
    p.strip(top_in, top_mid)
    p.strip(top_mid, top_out)
    p.strip(top_out, bot_out)
    ob = p.to_object('gk_west_plaza', coll, [m_sand])
    gk.log(f'T1 west plaza: {len(kill)} terrain faces replaced, {int(clamp.sum())} verts clamped')
    gk.forget('terrain')
    return ob


def clean_old_ramps():
    """Loose old ramp pieces (6-12 vertices, tilted) left on the west arcade front."""
    town = bpy.data.objects['town']
    gk.delete_islands(town, lambda n, mn, mx: n <= 12 and mn[0] > -56.5 and mx[0] < -48.0 and mn[1] > -53.0
                      and mx[1] < -30.0 and mx[2] > 4.6 and (mx[2] - mn[2]) > 1.5, 'T1 loose ramp pieces')


def run():
    coll = gk.coll()
    m = gk.mat(WALL)
    ma = gk.mat(ARCH)
    close_bay5(coll, m)
    white_house(coll, m)
    bay0(coll, ma)
    bay_backs(coll, gk.mat('gaku_dark_west', (0.16, 0.16, 0.17)))
    lowered_arches(coll, ma)
    clean_old_ramps()
    gk.forget()
