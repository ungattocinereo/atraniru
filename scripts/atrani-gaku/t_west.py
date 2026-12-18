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
    a, b = (-44.96, -16.29), (-40.39, -12.27)
    u = unit(b[0] - a[0], b[1] - a[1])
    n = (-u[1], u[0])                    # into the wall (north-west)
    if n[0] > 0:
        n = (-n[0], -n[1])
    mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    w = math.hypot(b[0] - a[0], b[1] - a[1]) + 0.5
    p = Part()
    c = (mid[0] + n[0] * 0.4, mid[1] + n[1] * 0.4)
    p.obox(c, u, w, 0.8, -0.62, 12.72, 0)
    return p.to_object('gk_west_bay5_wall', coll, [m])


def white_house(coll, m):
    L, Dp = 8.4, 6.0
    back0 = (-45.0, -16.3)                       # first pier east of bay 4, on the bay 5 facade line
    e = unit(0.7525, 0.6587)                     # along the facade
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
    axes = [0.9 + 1.65 * k for k in range(5)]
    for i, s in enumerate(axes):
        if i != 2:
            ka.window(p, c0, u, nin, s, 4.5, 6.9, 0.95, 0.0)
        ka.window(p, c0, u, nin, s, 9.9 if i != 2 else 9.8, 12.3, 0.95 if i != 2 else 1.1, 0.0)
    s = axes[2]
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
    return p.to_object('gk_west_bay0', coll, [m_arch])


BAYS = [((-60.04, -46.25), (-58.14, -39.37)), ((-57.65, -37.73), (-55.45, -31.10)),
        ((-54.86, -29.61), (-51.62, -24.29)), ((-50.60, -22.97), (-46.08, -17.57))]


def bay_backs(coll, m):
    """Plain masonry back wall 2 m behind each open bay 1-4, so the openings show a clean recess and never the
    terrain slope behind them."""
    p = Part()
    for a, b in BAYS:
        u = unit(b[0] - a[0], b[1] - a[1])
        n = (-u[1], u[0])
        if n[0] > 0:
            n = (-n[0], -n[1])
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        w = math.hypot(b[0] - a[0], b[1] - a[1]) + 0.8
        p.obox((mid[0] + n[0] * 2.2, mid[1] + n[1] * 2.2), u, w, 0.4, 2.0, 13.0, 0)
    return p.to_object('gk_west_bay_backs', coll, [m])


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
    bay_backs(coll, ma)
    clean_old_ramps()
    gk.forget()
