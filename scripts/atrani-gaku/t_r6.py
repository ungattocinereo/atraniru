"""Round r6 builder: Atrani-gaku-r5.blend -> Atrani-gaku-r6.blend (roof forms + small town details).

Run: Blender -b --factory-startup --python scripts/atrani-gaku/t_r6.py -- [OUT.blend] [phases]
  phases: comma list of roofs,details (default both). Deterministic (gk.rng seeds).
Reads r5 (never writes it), adds gk_r6_* objects to gaku_stage1.
"""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gk  # noqa: E402
import t_town  # noqa: E402
import t_r6_world as W  # noqa: E402
from meshkit import Part  # noqa: E402

MAIN = gk.MAIN
SRC = MAIN / 'blender' / 'Atrani-gaku-r5.blend'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = Path(argv[0]) if argv else MAIN / 'blender' / 'Atrani-gaku-r6.blend'
PHASES = argv[1].split(',') if len(argv) > 1 else ['roofs', 'details']
assert OUT.name not in ('Atrani.blend', 'Atrani-web.blend', 'Atrani-gaku.blend', 'Atrani-gaku-r5.blend')

M_NAMES = ['r6_vault_white', 'r6_dome_white', 'r6_terrace', 'r6_chimney', 'r6_stair', 'r6_shutter_green',
           'r6_shutter_blue', 'r6_shutter_grey', 'r6_laundry_white', 'r6_laundry_coral', 'r6_laundry_cobalt',
           'r6_laundry_lemon', 'r6_line', 'r6_pot', 'r6_geranium', 'r6_pergola', 'r6_vine', 'r6_lemon',
           'r6_awning_a', 'r6_awning_b', 'r6_majolica', 'r6_bougain_magenta', 'r6_bougain_violet']
PLACEHOLDER = {
    'r6_vault_white': (0.93, 0.92, 0.89), 'r6_dome_white': (0.95, 0.94, 0.92), 'r6_terrace': (0.82, 0.76, 0.68),
    'r6_chimney': (0.92, 0.9, 0.86), 'r6_stair': (0.85, 0.82, 0.74), 'r6_shutter_green': (0.2, 0.45, 0.3),
    'r6_shutter_blue': (0.2, 0.35, 0.65), 'r6_shutter_grey': (0.6, 0.57, 0.68), 'r6_laundry_white': (0.95, 0.95, 0.95),
    'r6_laundry_coral': (0.93, 0.4, 0.33), 'r6_laundry_cobalt': (0.12, 0.3, 0.75), 'r6_laundry_lemon': (0.96, 0.85, 0.3),
    'r6_line': (0.3, 0.28, 0.25), 'r6_pot': (0.78, 0.45, 0.33), 'r6_geranium': (0.85, 0.15, 0.25),
    'r6_pergola': (0.45, 0.33, 0.22), 'r6_vine': (0.25, 0.5, 0.2), 'r6_lemon': (0.95, 0.82, 0.15),
    'r6_awning_a': (0.85, 0.2, 0.18), 'r6_awning_b': (0.96, 0.94, 0.88), 'r6_majolica': (0.15, 0.4, 0.7),
    'r6_bougain_magenta': (0.8, 0.1, 0.5), 'r6_bougain_violet': (0.5, 0.25, 0.7)}
MAT = {}
STATS = {}


def M(*names):
    return [MAT[n] for n in names]


def emit(part, name, mats):
    old = bpy.data.objects.get(name)
    if old is not None:
        bpy.data.objects.remove(old)
    if not part.f:
        gk.log(name, 'empty'); return None
    ob = part.to_object(name, gk.coll(), mats)
    STATS[name] = (len(ob.data.polygons), sum(len(p.vertices) - 2 for p in ob.data.polygons))
    gk.log(f'{name}: {STATS[name][1]} tris')
    return ob


# ------------------------------------------------------------------------------------------------ roofs
def classify(world):
    roofs = t_town._roof_islands()
    rng = gk.rng('r6roofs')
    # existing converted roofs
    conv = []
    for n in ('gk_roof_vaults', 'gk_roof_hipped'):
        boxes, _ = gk.island_boxes(bpy.data.objects[n])
        conv += [(mn, mx) for i, nv, mn, mx in boxes if nv > 6]
    x0, x1, y0, y1 = t_town.LONG
    out = []
    for r in roofs:
        cx, cy = r['cen']
        r['kind'] = None
        if x0 - 1.5 < cx < x1 + 1.5 and y0 - 1.0 < cy < y1 + 1.5 and r['top'] < 26:
            r['kind'] = 'swallowed'
        for mn, mx in conv:
            if mn[0] < cx < mx[0] and mn[1] < cy < mx[1] and abs(mn[2] - r['top']) < 0.4:
                r['kind'] = 'existing'
                break
        P, Wd, D, cs, c0 = W.frame(r['rect'])
        r['W'], r['D'], r['P'] = Wd, D, P
        r['vis'] = world.visible(Vector((cx, cy, r['top'] + 1.0)))
        out.append(r)
    out.sort(key=lambda r: (round(r['cen'][0], 2), round(r['cen'][1], 2)))
    n_ex = sum(1 for r in out if r['kind'] == 'existing')
    gk.log(f'r6 roofs: {len(out)} islands, existing hip/vault {n_ex}, swallowed {sum(1 for r in out if r["kind"] == "swallowed")}, '
           f'visible {sum(1 for r in out if r["vis"])}')
    return out, rng


def roof_ok(world, r, margin, pts_uw):
    pts = [r['P'](u, w)[:2] for u, w in pts_uw]
    return world.on_roof(pts, r['top'])


CELL = 0.5


def _max_rect(mask):
    """Largest all-True rectangle: (area, i0, i1, j0, j1) with i0..i1, j0..j1 inclusive cell indices."""
    nu, nw = mask.shape
    h = [0] * nw
    best = (0, 0, 0, 0, 0)
    for i in range(nu):
        row = mask[i]
        for j in range(nw):
            h[j] = h[j] + 1 if row[j] else 0
        st = []
        for j in range(nw + 1):
            hj = h[j] if j < nw else 0
            start = j
            while st and st[-1][1] >= hj:
                s0, hh = st.pop()
                ar = hh * (j - s0)
                if ar > best[0]:
                    best = (ar, i - hh + 1, i, s0, j - 1)
                start = s0
            st.append((start, hj))
    return best


def pack_units(world, roofs, rng):
    """Cut every roof island into rectangles (one per house volume) with a raster of the real roof faces."""
    import numpy as np
    units = []
    for r in roofs:
        if r['kind'] in ('swallowed', 'existing'):
            continue
        P, Wd, D, top = r['P'], r['W'], r['D'], r['top']
        nu, nw = int(Wd / CELL) + 2, int(D / CELL) + 2
        mask = np.zeros((nu, nw), bool)
        for i in range(nu):
            for j in range(nw):
                u = -Wd / 2 + (i + 0.5) * CELL
                w = -D / 2 + (j + 0.5) * CELL
                x, y, _ = P(u, w)
                z = world.down(x, y)
                zc = world.down(x, y, world.cover)
                mask[i, j] = z is not None and abs(z - top) < 0.25 and not (zc is not None and zc > top + 0.3)
        # erode by one cell (parapet and a little air)
        er = mask.copy()
        er[1:, :] &= mask[:-1, :]; er[:-1, :] &= mask[1:, :]; er[:, 1:] &= mask[:, :-1]; er[:, :-1] &= mask[:, 1:]
        er[0, :] = er[-1, :] = False; er[:, 0] = er[:, -1] = False
        mask = er
        k = 0
        while k < 6:
            ar, i0, i1, j0, j1 = _max_rect(mask)
            if ar * CELL * CELL < 12 or min(i1 - i0, j1 - j0) < 5:
                break
            nI, nJ = i1 - i0 + 1, j1 - j0 + 1
            # cap the size so big blocks split into house-sized volumes
            cap_long, cap_short = int(15 / CELL), int(10.5 / CELL)
            capI, capJ = (cap_long, cap_short) if nI >= nJ else (cap_short, cap_long)
            if nI > capI:
                a0 = i0 if rng.random() < 0.5 else i1 - capI + 1
                i0, i1 = a0, a0 + capI - 1
            if nJ > capJ:
                a0 = j0 if rng.random() < 0.5 else j1 - capJ + 1
                j0, j1 = a0, a0 + capJ - 1
            u0, u1 = -Wd / 2 + i0 * CELL, -Wd / 2 + (i1 + 1) * CELL
            w0, w1 = -D / 2 + j0 * CELL, -D / 2 + (j1 + 1) * CELL
            cx, cy, _ = P((u0 + u1) / 2, (w0 + w1) / 2)
            units.append(dict(roof=r, P=P, top=top, u0=u0, u1=u1, w0=w0, w1=w1, cen=(cx, cy), kind=None,
                              Lu=u1 - u0, Lw=w1 - w0, area=(u1 - u0) * (w1 - w0),
                              vis=world.visible(Vector((cx, cy, top + 1.0)))))
            mask[max(i0 - 1, 0):i1 + 2, max(j0 - 1, 0):j1 + 2] = False
            k += 1
    units.sort(key=lambda q: (round(q['cen'][0], 2), round(q['cen'][1], 2)))
    gk.log(f'r6 units: {len(units)} roof rectangles, visible {sum(1 for q in units if q["vis"])}, '
           f'area median {sorted(q["area"] for q in units)[len(units) // 2]:.0f} m2')
    return units


def vault_part(vp, P, u0, u1, w0, w1, z0, rise, rise_skirt=0.3, n=8):
    """One barrel vault: axis along u (from u0 to u1), spanning w0..w1, sitting at z0."""
    wc, hw = (w0 + w1) / 2, (w1 - w0) / 2
    zk = z0 + rise_skirt
    prof = []
    for i in range(n + 1):
        a = math.pi * i / n
        prof.append((wc - hw * math.cos(a), zk + rise * math.sin(a)))
    front = [P(u0, w, z) for w, z in prof]
    back = [P(u1, w, z) for w, z in prof]
    st = vp.add([P(u0, w0, z0), P(u0, w1, z0), P(u1, w1, z0), P(u1, w0, z0)] + front + back)
    k = n + 1
    f0, b0 = st + 4, st + 4 + k
    vp.face((st + 0, st + 1, st + 2, st + 3))
    vp.face([f0 + i for i in range(k)] + [st + 1, st + 0])
    vp.face([b0 + i for i in reversed(range(k))] + [st + 3, st + 2])
    for i in range(n):
        vp.face((f0 + i, f0 + i + 1, b0 + i + 1, b0 + i))
    vp.face((st + 0, st + 3, b0 + 0, f0 + 0))
    vp.face((st + 2, st + 1, f0 + n, b0 + n))
    # arch lip on both ends: a raised frame so the capped ends read as small gables
    lip, fr = 0.14, 0.28
    for sgn, uu in ((-1, u0), (1, u1)):
        ua = uu + sgn * lip
        outer0 = [P(uu, w, z) for w, z in prof]
        outer1 = [P(ua, w, z) for w, z in prof]
        # inner ring shrunk toward the arch centre
        inner = [(wc + (w - wc) * (1 - fr / hw), zk + (z - zk) * (1 - fr / max(rise, 0.5))) for w, z in prof]
        in1 = [P(ua, w, z) for w, z in inner]
        s2 = vp.add(outer0 + outer1 + in1)
        for i in range(n):
            # top of lip rim: between outer1 and in1 (face toward -sgn side seen along axis)
            a_, b_ = s2 + k + i, s2 + k + i + 1
            c_, d_ = s2 + 2 * k + i + 1, s2 + 2 * k + i
            vp.face((a_, b_, c_, d_) if sgn > 0 else (b_, a_, d_, c_))
            # outer rim wall (surface of the lip facing outward along w/z)
            e_, f_ = s2 + i, s2 + i + 1
            vp.face((e_, f_, b_, a_) if sgn > 0 else (f_, e_, a_, b_))


def dome_part(dp, c, r, z0, rnd, mat=0):
    """Small extradosed dome on a square pedestal: r = dome radius. 8 x 4."""
    s = r * 0.98
    ph = 0.55
    ang = rnd.uniform(0, math.tau)
    ca, sa = math.cos(ang), math.sin(ang)

    def R(x, y, z):
        return (c[0] + x * ca - y * sa, c[1] + x * sa + y * ca, z)
    ring0 = [R(-s, -s, z0 - 0.05), R(s, -s, z0 - 0.05), R(s, s, z0 - 0.05), R(-s, s, z0 - 0.05)]
    ring1 = [R(-s, -s, z0 + ph), R(s, -s, z0 + ph), R(s, s, z0 + ph), R(-s, s, z0 + ph)]
    W.loft(dp, ring0, ring1, mat)
    nseg, nr = 8, 4
    rings = []
    for k in range(nr):
        a = (math.pi / 2) * k / nr
        rr = r * 0.92 * math.cos(a)
        zz = z0 + ph - 0.05 + r * 0.62 * math.sin(a)
        rings.append([R(rr * math.cos(math.tau * i / nseg), rr * math.sin(math.tau * i / nseg), zz) for i in range(nseg)])
    top = R(0, 0, z0 + ph - 0.05 + r * 0.62)
    st = [dp.add(rg) for rg in rings]
    for k in range(nr - 1):
        for i in range(nseg):
            j = (i + 1) % nseg
            dp.face((st[k] + i, st[k] + j, st[k + 1] + j, st[k + 1] + i), mat)
    t = dp.add([top])
    for i in range(nseg):
        j = (i + 1) % nseg
        dp.face((st[nr - 1] + i, st[nr - 1] + j, t), mat)
    dp.face([st[0] + i for i in reversed(range(nseg))], mat)


def build_roofs(world, roofs, units, rng):
    n_ex = 46
    n_all = len(units) + n_ex + 25
    n_ex_vault = 20
    target_v = int(0.38 * n_all) - n_ex_vault
    target_d = int(round(0.09 * n_all))
    for q in units:
        q['kind'] = 'flat'
    # domes: small compact volumes, never near the church
    # the roofs on the arcade / seafront strip stay flat: vault rows there would read as a second arcade
    front = lambda q: q['cen'][1] < 24 and q['top'] < 17.5          # noqa: E731
    cd = [q for q in units if not front(q) and 3.4 <= min(q['Lu'], q['Lw']) <= 6.6 and q['area'] <= 44
          and not world.near_church(*q['cen'], 30.0)]
    cv = [q for q in units if not front(q) and min(q['Lu'], q['Lw']) >= 4.2 and q['area'] >= 22]
    # keep 12 of the bigger visible volumes flat: pergola / laundry / umbrella terraces
    big = [q for q in cv if q['vis'] and min(q['Lu'], q['Lw']) >= 5.4 and q['area'] >= 40]
    rng.shuffle(big)
    keep_flat = {id(q) for q in big[:13]}
    cv = [q for q in cv if id(q) not in keep_flat]
    cd = [q for q in cd if id(q) not in keep_flat]
    gk.log(f'r6 units: vault candidates {len(cv)}, dome candidates {len(cd)}, targets v {target_v} d {target_d}')

    def pick(c, k):
        v = [q for q in c if q['vis'] and q['kind'] == 'flat']
        h = [q for q in c if not q['vis'] and q['kind'] == 'flat']
        rng.shuffle(v); rng.shuffle(h)
        return (v + h)[:k]
    doms = pick(cd, target_d)
    for q in doms:
        q['kind'] = 'dome'
    vlts = pick([q for q in cv if q['kind'] == 'flat'], target_v)
    for q in vlts:
        q['kind'] = 'vault'
    vp, dp = Part(), Part()
    nv = nd = 0
    for q in vlts:
        P, top = q['P'], q['top']
        Lu, Lw = q['Lu'], q['Lw']
        uc, wc = (q['u0'] + q['u1']) / 2, (q['w0'] + q['w1']) / 2
        # axis along the long side, or across it for wide houses
        across = rng.random() < 0.35 and max(Lu, Lw) >= 7.5
        long_is_u = Lu >= Lw
        if (long_is_u and not across) or (not long_is_u and across):
            ax_len, ax_c, sp_len, sp_c, axis_u = Lu, uc, Lw, wc, True     # vault axis along u
        else:
            ax_len, ax_c, sp_len, sp_c, axis_u = Lw, wc, Lu, uc, False
        n = max(1, min(3, int(sp_len / 3.6)))
        if n > 1 and rng.random() < 0.3:
            n -= 1
        gap = 0.3
        wv = (sp_len - 0.2 - (n - 1) * gap) / n
        rise = min(wv * 0.5, 1.8) * rng.uniform(0.85, 1.0)
        for k in range(n):
            a0 = sp_c - (sp_len - 0.2) / 2 + k * (wv + gap)
            a1 = a0 + wv
            l0, l1 = ax_c - ax_len / 2 + 0.1, ax_c + ax_len / 2 - 0.1
            if axis_u:
                vault_part(vp, P, l0, l1, a0, a1, top - 0.05, rise)
            else:
                P2 = lambda u, w, z, P=P: P(w, u, z)          # noqa: E731
                vault_part(vp, P2, l0, l1, a0, a1, top - 0.05, rise)
        q['rise'] = rise; q['vaults'] = n; q['axis_u'] = axis_u
        nv += 1
    for q in doms:
        P, top = q['P'], q['top']
        uc, wc = (q['u0'] + q['u1']) / 2, (q['w0'] + q['w1']) / 2
        rad = min(min(q['Lu'], q['Lw']) / 2 - 0.15, 2.1) * rng.uniform(0.92, 1.0) / 0.98
        dome_part(dp, P(uc, wc), rad, top - 0.05, rng)
        q['rise'] = 0.6 + rad * 0.62
        nd += 1
    emit(vp, 'gk_r6_vaults', M('r6_vault_white'))
    emit(dp, 'gk_r6_domes', M('r6_dome_white'))
    nfl = sum(1 for q in units if q['kind'] == 'flat')
    gk.log(f'r6 roofs: units {len(units)} + existing hip/vault {n_ex} + old tile 25 = {n_all}; new vault {nv}, dome {nd}, flat {nfl}; '
           f'vault share with 20 existing {100 * (nv + 20) / n_all:.0f} %, dome {100 * nd / n_all:.0f} %, flat {100 * nfl / n_all:.0f} %')
    STATS.update(vault_roofs=nv, dome_roofs=nd, flat_roofs=nfl, roofs_total=n_all)


def build_terraces(world, units, rng):
    """Floors on the flat units, stair-top cabins on some; one object, slot 0 floor, slot 1 cabins."""
    tp = Part()
    nfl = ncab = 0
    for q in units:
        if q['kind'] != 'flat':
            continue
        P, top = q['P'], q['top']
        ring = [P(q['u0'] + 0.1, q['w0'] + 0.1, top - 0.02), P(q['u1'] - 0.1, q['w0'] + 0.1, top - 0.02),
                P(q['u1'] - 0.1, q['w1'] - 0.1, top - 0.02), P(q['u0'] + 0.1, q['w1'] - 0.1, top - 0.02)]
        W.loft(tp, ring, [(x, y, z + 0.1) for x, y, z in ring], 0)
        nfl += 1
        if q['area'] >= 36 and min(q['Lu'], q['Lw']) >= 5.5 and rng.random() < 0.3 and not world.near_church(*q['cen'], 22.0):
            best = None
            for su in (0, 1):
                for sw in (0, 1):
                    uu = q['u0'] + 1.7 if su == 0 else q['u1'] - 1.7
                    ww = q['w0'] + 1.6 if sw == 0 else q['w1'] - 1.6
                    pt = P(uu, ww)
                    if best is None or pt[1] > best[0][1]:
                        best = (pt, uu, ww)
            P0, uu, ww = best
            ux = (P(1, 0)[0] - P(0, 0)[0], P(1, 0)[1] - P(0, 0)[1])
            W.hbox(tp, P0, ux, 2.4, 2.2, top, top + 2.5, 1)
            W.hbox(tp, P0, ux, 2.7, 2.5, top + 2.5, top + 2.7, 1)
            q['cabin'] = P0
            ncab += 1
    emit(tp, 'gk_r6_terraces', M('r6_terrace', 'r6_chimney'))
    STATS.update(floors=nfl, cabins=ncab)


def build_chimneys(world, units, rng):
    cp = Part()
    n = 0
    for q in units:
        if q['kind'] == 'dome' or not q['vis'] or q['area'] < 18 or rng.random() > 0.4:
            continue
        P, top = q['P'], q['top']
        k = 1 if rng.random() < 0.6 else 2
        ux = (P(1, 0)[0] - P(0, 0)[0], P(1, 0)[1] - P(0, 0)[1])
        for j in range(k):
            uu = q['u0'] + 0.8 if rng.random() < 0.5 else q['u1'] - 0.8
            ww = q['w0'] + 0.8 if rng.random() < 0.5 else q['w1'] - 0.8
            if q['kind'] == 'vault':
                # on the extrados, along the crown line at one end
                ww_c = (q['w0'] + q['w1']) / 2
                uu_c = (q['u0'] + q['u1']) / 2
                if q['axis_u']:
                    uu, ww = (q['u0'] + 0.9 if rng.random() < 0.5 else q['u1'] - 0.9), ww_c
                else:
                    uu, ww = uu_c, (q['w0'] + 0.9 if rng.random() < 0.5 else q['w1'] - 0.9)
                h = top + 0.35 + q['rise'] + 0.9
            else:
                h = top + rng.uniform(1.5, 2.0)
            px, py, _ = P(uu, ww)
            if q.get('cabin') and math.hypot(px - q['cabin'][0], py - q['cabin'][1]) < 3.2:
                continue
            s = 0.85
            W.hbox(cp, (px, py), ux, s, s, top - 0.05, h)
            c1 = s / 2 + 0.18
            vx = (-ux[1], ux[0])
            corners = [(px + ux[0] * u + vx[0] * w, py + ux[1] * u + vx[1] * w) for u, w in
                       ((-c1, -c1), (c1, -c1), (c1, c1), (-c1, c1))]
            W.loft(cp, [(x, y, h) for x, y in corners],
                   [(px + (x - px) * 0.18, py + (y - py) * 0.18, h + 0.32) for x, y in corners])
            n += 1
    emit(cp, 'gk_r6_chimneys', M('r6_chimney'))
    STATS['chimneys'] = n


def run_roofs(world):
    roofs, rng = classify(world)
    units = pack_units(world, roofs, rng)
    build_roofs(world, roofs, units, rng)
    world.cover = W._bvh(['gk_roof_vaults', 'gk_roof_hipped', 'gk_long_house', 'gk_terraces', 'gk_r6_vaults', 'gk_r6_domes'])
    build_terraces(world, units, rng)
    build_chimneys(world, units, rng)
    return roofs, units, rng


# ------------------------------------------------------------------------------------------------ main
def main():
    bpy.ops.wm.open_mainfile(filepath=str(SRC))
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT), copy=False)
    gk.coll()
    MAT.update({n: gk.mat(n, PLACEHOLDER[n]) for n in M_NAMES})
    world = W.World()
    ctx = {}
    if 'roofs' in PHASES:
        roofs, units, rng = run_roofs(world)
        ctx['roofs'] = roofs; ctx['units'] = units
    if 'details' in PHASES:
        import t_r6_details as D
        if 'roofs' not in ctx:
            raise SystemExit('details need roofs phase')
        D.run(world, ctx['roofs'], ctx['units'], MAT, emit, STATS)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT))
    total = sum(len(o.data.polygons) for o in [])
    tt = 0
    for o in bpy.data.objects:
        if o.type == 'MESH':
            tt += sum(len(p.vertices) - 2 for p in o.data.polygons)
    added = sum(v[1] for k, v in STATS.items() if isinstance(v, tuple))
    gk.log(f'TOTAL tris {tt}, added by r6 {added}')
    gk.log('STATS', {k: v for k, v in STATS.items()})
    Path(str(OUT) + '.log').write_text('\n'.join(gk.LOG))
    print('SAVED', OUT)


main()
