"""T3 bastion: three blind niches. Back wall 2.5 m behind the facade plane, rock inside, coursed masonry above."""
import math

import bpy

import gk
import kit_arch as ka
from meshkit import Part

ARCH = 'Muratura delle arcate'
ROCK = 'Scoglio calcareo'

# front (sea) face line endpoints, floor, spring, crown, rock share of the opening height (measured in the shore mesh)
NICHES = [
    dict(F0=(40.19, 2.22), F1=(47.81, -5.19), floor=3.24, spring=7.23, crown=12.55, frac=0.50),
    dict(F0=(50.14, -7.38), F1=(60.80, -13.70), floor=2.28, spring=6.65, crown=12.85, frac=0.60),
    dict(F0=(64.25, -14.46), F1=(76.57, -13.59), floor=2.11, spring=6.98, crown=13.16, frac=0.35),
]
BACK = 2.5


def run():
    coll = gk.coll()
    mw, mr = gk.mat(ARCH), gk.mat(ROCK)
    # T3: remove the table, chairs, shelf and umbrella standing inside niche 1 (small `shore` islands, none in `props`)
    shore = bpy.data.objects['shore']
    gk.delete_islands(shore, lambda n, mn, mx: n <= 21 and mn[0] >= 39.2 and mx[0] <= 49.5 and mn[1] >= -5.0 and mx[1] <= 3.2
                      and mn[2] >= 3.0 and mx[2] <= 7.6 and (mx[0] - mn[0]) <= 5.6 and (mx[1] - mn[1]) <= 5.6,
                      'T3 niche-1 furniture')
    rng = gk.rng('bastion')
    p = Part()
    for k, nc in enumerate(NICHES):
        F0, F1 = nc['F0'], nc['F1']
        L = math.hypot(F1[0] - F0[0], F1[1] - F0[1])
        u = ((F1[0] - F0[0]) / L, (F1[1] - F0[1]) / L)
        n = (-u[1], u[0])                                   # into the bastion (back wall side)
        c = ((F0[0] + F1[0]) / 2, (F0[1] + F1[1]) / 2)
        hw = L / 2
        fl, sp, cr = nc['floor'], nc['spring'], nc['crown']
        H = cr - fl
        hmax = nc['frac'] * H
        # back wall: arch-shaped slab 0.5 thick whose front face lies BACK m behind the facade plane
        outline = ka.prof(hw + 0.25, fl - 0.4, sp, cr + 0.15, 16)
        ka.slab(p, c, u, n, outline, BACK, BACK + 0.5, 0)
        # coursed masonry: ledges every 0.85 m above the rock, following the arch width
        z = fl + hmax + 0.35
        while z < cr - 0.5:
            if z <= sp:
                half = hw - 0.05
            else:
                r = cr - sp
                half = (hw) * math.sqrt(max(0.0, 1 - ((z - sp) / r) ** 2)) - 0.05
            ka.lbox(p, c, u, n, -half, half, BACK - 0.1, BACK, z, z + 0.14, 0)
            z += 0.85
        # rock heap in front of the back wall
        ka.rock_mound(p, c, u, n, hw, fl, hmax, -0.2, BACK + 0.1, rng, nu=14, nv=4, mat=1)
        gk.log(f'T3 niche {k + 1}: width {L:.1f} m, floor {fl}, crown {cr}, rock to z {fl + hmax:.2f}')
    ob = p.to_object('gk_bastion_niches', coll, [mw, mr])
    gk.forget()
