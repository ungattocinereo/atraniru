"""r6 small details: shutters, laundry, pots, pergolas, awnings, majolica, bougainvillea, scalinatelle."""
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gk  # noqa: E402
import t_r6_world as W  # noqa: E402
from meshkit import Part  # noqa: E402

CAM = W.eye_dir(W.K1_AZ)
CAMH = Vector((CAM.x, CAM.y, 0)).normalized()


def clear_of_cover(world, x, y, top, r):
    """No vault / dome / hipped roof over the disc of radius r at (x, y) (above the roof plane)."""
    for k in range(9):
        a = math.tau * k / 8
        px, py = (x, y) if k == 8 else (x + r * math.cos(a), y + r * math.sin(a))
        zc = world.down(px, py, world.cover)
        if zc is not None and zc > top + 0.3:
            return False
    return True


def M(MAT, *names):
    return [MAT[n] for n in names]


# ------------------------------------------------------------------------------------------ windows
def window_list(world):
    g = bpy.data.objects['glass']
    labels, k = gk.islands(g)
    me = g.data
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    by = {}
    for p in me.polygons:
        by.setdefault(int(labels[p.vertices[0]]), []).append(p)
    out = []
    for lab, ps in by.items():
        n = Vector((0, 0, 0))
        for p in ps:
            n += Vector(p.normal)
        if abs(n.z) > 0.3 * n.length:
            continue
        n = Vector((n.x, n.y, 0)).normalized()
        t = Vector((-n.y, n.x, 0))
        idx = sorted({v for p in ps for v in p.vertices})
        pts = co[idx]
        u = pts[:, 0] * t.x + pts[:, 1] * t.y
        z = pts[:, 2]
        w, h = u.max() - u.min(), z.max() - z.min()
        if not (0.4 < w < 3.2 and 0.6 < h < 4.5):
            continue
        cu = (u.max() + u.min()) / 2
        c0 = Vector((pts[:, 0].mean(), pts[:, 1].mean(), 0))
        c = Vector((c0.x, c0.y, (z.max() + z.min()) / 2))
        out.append(dict(c=c, n=n, t=t, w=w, h=h, z0=z.min(), z1=z.max()))
    # camera-facing and visible
    vis = []
    for q in out:
        if not world.faces_cam(q['n'].x, q['n'].y, 0.3):
            continue
        if not world.visible(q['c'] + q['n'] * 0.5, need=1):
            continue
        vis.append(q)
    gk.log(f'r6 windows: {len(out)} glass windows, {len(vis)} face the camera and are visible')
    return out, vis


def wall_hit(world, p, n, reach=2.0):
    """Wall plane in front of point p (looking along -n): returns hit point or None."""
    o = p + n * reach
    loc, nrm, idx, dist = world.town.ray_cast(o, -n)
    if loc is None or nrm.dot(n) < 0.85 or dist > reach + 0.8:
        return None
    return loc


def skew_box(part, A, B, C, D, thick, mat=0):
    """Closed slab: top quad A,B,C,D extruded straight down by `thick`."""
    top = [A, B, C, D]
    bot = [(x, y, z - thick) for x, y, z in top]
    W.loft(part, bot, top, mat)


def kind_of_facade(c):
    r = gk.rng(f'fac:{round(c.x / 9)}:{round(c.y / 9)}:{round(c.z / 7)}')
    return r


def build_shutters(world, vis, MAT, emit, stats):
    sp = Part()
    n_win = n_sl = 0
    cnt = [0, 0, 0]
    for q in vis:
        r = kind_of_facade(q['c'])
        if r.random() > 0.62:
            continue
        col = r.choices([0, 1, 2], [0.42, 0.33, 0.25])[0]
        got = 0
        for s in (-1, 1):
            c = q['c'] + q['t'] * s * (q['w'] / 2 + 0.4)
            loc = wall_hit(world, c, q['n'])
            if loc is None:
                continue
            ctr = (loc.x + q['n'].x * 0.07, loc.y + q['n'].y * 0.07)
            sp.obox(ctr, (q['t'].x, q['t'].y), 0.74, 0.16, q['z0'] - 0.05, q['z1'] + 0.12, col)
            got += 1
        if got:
            n_win += 1; n_sl += got; cnt[col] += got
    emit(sp, 'gk_r6_shutters', M(MAT, 'r6_shutter_green', 'r6_shutter_blue', 'r6_shutter_grey'))
    stats.update(shutter_windows=n_win, shutter_slabs=n_sl, shutter_by_colour=cnt)


# ------------------------------------------------------------------------------------------ awnings, umbrellas
def awning(part, loc, n, t, wdt, zt, rng):
    """Striped awning over a window: 6 strips, falls outward 1.1 m. Materials 0 / 1 alternate."""
    nl = 6
    sw = wdt / nl
    for k in range(nl):
        a = -wdt / 2 + k * sw
        b = a + sw
        # strips: top edge at wall (zt), outer edge 1.1 m out and 0.55 lower
        P = lambda s, d, z: (loc.x + t.x * s + n.x * d, loc.y + t.y * s + n.y * d, z)   # noqa: E731
        A, B = P(a, 0.02, zt), P(b, 0.02, zt)
        C, D = P(b, 1.15, zt - 0.6), P(a, 1.15, zt - 0.6)
        skew_box(part, A, B, C, D, 0.08, k % 2)


def umbrella(part, c, z, r, rnd, h=2.3):
    ang0 = rnd.uniform(0, math.tau)
    apex = (c[0], c[1], z + h + 0.55)
    rim = [(c[0] + r * math.cos(ang0 + math.tau * i / 8), c[1] + r * math.sin(ang0 + math.tau * i / 8), z + h) for i in range(8)]
    under = (c[0], c[1], z + h - 0.12)
    for i in range(8):
        j = (i + 1) % 8
        s = part.add([apex, rim[i], rim[j], under])
        m = i % 2
        part.face((s, s + 2, s + 1), m); part.face((s, s + 3, s + 2), m)
        part.face((s, s + 1, s + 3), m); part.face((s + 1, s + 2, s + 3), m)
    part.box(c[0] - 0.06, c[1] - 0.06, z, c[0] + 0.06, c[1] + 0.06, z + h, 0)


def build_awnings(world, vis, units, MAT, emit, stats, rng):
    ap = Part()
    n_aw = n_um = n_pz = 0
    # window awnings: ground-ish windows of visible facades
    cand = [q for q in vis if q['w'] > 0.8]
    rng.shuffle(cand)
    used = []
    for q in cand:
        if n_aw >= 14:
            break
        if any((q['c'] - u).length < 14 for u in used):
            continue
        loc = wall_hit(world, q['c'], q['n'])
        if loc is None:
            continue
        awning(ap, Vector((loc.x, loc.y, 0)), q['n'], q['t'], q['w'] + 0.9, q['z1'] + 0.35, rng)
        used.append(q['c']); n_aw += 1
    # roof umbrellas on flat units
    flats = [u for u in units if u['kind'] == 'flat' and u['vis'] and u['area'] >= 30 and min(u['Lu'], u['Lw']) >= 4.6]
    rng.shuffle(flats)
    for u in flats[:9]:
        P = u['P']
        uc = (u['u0'] + u['u1']) / 2 + rng.uniform(-0.8, 0.8)
        wc = (u['w0'] + u['w1']) / 2 + rng.uniform(-0.6, 0.6)
        if u.get('cabin') and math.hypot(P(uc, wc)[0] - u['cabin'][0], P(uc, wc)[1] - u['cabin'][1]) < 3.6:
            continue
        x, y, _ = P(uc, wc)
        if not clear_of_cover(world, x, y, u['top'], 1.9):
            continue
        umbrella(ap, (x, y), u['top'] + 0.1, 1.7, rng)
        u['umbrella'] = (x, y)
        n_um += 1
    # piazza side: flat cells near the piazza
    pts = []
    for x in np.arange(-30, 10, 1.0):
        for y in np.arange(12, 36, 1.0):
            z = world.down(x, y)
            if z is None or z < 6 or z > 22:
                continue
            ok = True
            for dx, dy in ((-2, 0), (2, 0), (0, -2), (0, 2)):
                z2 = world.down(x + dx, y + dy)
                if z2 is None or abs(z2 - z) > 0.12:
                    ok = False; break
            if ok:
                loc, nrm, _, _ = world.town.ray_cast(Vector((x, y, 400)), Vector((0, 0, -1)))
                if nrm is not None and nrm.z > 0.99 and world.visible(Vector((x, y, z + 2.5))):
                    pts.append((x, y, z))
    gk.log(f'r6 piazza flat candidate cells: {len(pts)}')
    rng.shuffle(pts)
    chosen = []
    for x, y, z in pts:
        if len(chosen) >= 6:
            break
        if all(math.hypot(x - a, y - b) > 6.0 for a, b, _ in chosen):
            chosen.append((x, y, z))
    for x, y, z in chosen:
        umbrella(ap, (x, y), z, 1.7, rng)
        n_pz += 1
    emit(ap, 'gk_r6_awnings', M(MAT, 'r6_awning_a', 'r6_awning_b'))
    stats.update(awnings=n_aw, umbrellas_roof=n_um, umbrellas_piazza=n_pz)


# ------------------------------------------------------------------------------------------ pots, bougainvillea
def parapet_edges(roofs, world):
    out = []
    for r in roofs:
        if r['kind'] is not None:
            continue
        cands = []
        for a, b in r['edges']:
            d = Vector((b.x - a.x, b.y - a.y, 0))
            L = d.length
            if L < 3.4:
                continue
            d /= L
            nout = Vector((d.y, -d.x, 0))
            if not world.faces_cam(nout.x, nout.y, 0.4):
                continue
            mid = Vector(((a.x + b.x) / 2, (a.y + b.y) / 2, r['top'] + 1.0))
            if not world.visible(mid + nout * 0.4):
                continue
            cands.append((L, a, d, nout))
        if cands:
            out.append((r, cands))
    return out


def build_pots(world, roofs, MAT, emit, stats, rng):
    pp = Part()
    pe = parapet_edges(roofs, world)
    rng.shuffle(pe)
    n_rows = n_pots = 0
    for r, cands in pe:
        if n_rows >= 26:
            break
        L, a, d, nout = rng.choice(cands)
        n = rng.randint(3, 5)
        sp = 0.95
        span = (n - 1) * sp
        if span > L - 1.0:
            n = max(3, int((L - 1.0) / sp) + 1)
            span = (n - 1) * sp
        s0 = rng.uniform(0.5, max(0.5, L - span - 0.5))
        z = r['top'] + 0.8
        for k in range(n):
            s = s0 + k * sp
            cx = a.x + d.x * s - nout.x * 0.125
            cy = a.y + d.y * s - nout.y * 0.125
            ux = (d.x, d.y)
            vx = (-d.y, d.x)
            hb, ht = 0.2, 0.28
            ring0 = [(cx + ux[0] * u + vx[0] * v, cy + ux[1] * u + vx[1] * v, z) for u, v in ((-hb, -hb), (hb, -hb), (hb, hb), (-hb, hb))]
            ring1 = [(cx + ux[0] * u + vx[0] * v, cy + ux[1] * u + vx[1] * v, z + 0.42) for u, v in ((-ht, -ht), (ht, -ht), (ht, ht), (-ht, ht))]
            W.loft(pp, ring0, ring1, 0)
            W.blob(pp, (cx, cy, z + 0.66), ((ux[0], ux[1], 0), 0.38), ((vx[0], vx[1], 0), 0.38), ((0, 0, 1), 0.3), rng, 1, 0.22, sub=False)
            n_pots += 1
        n_rows += 1
    emit(pp, 'gk_r6_pots', M(MAT, 'r6_pot', 'r6_geranium'))
    stats.update(pot_rows=n_rows, pots=n_pots)
    return pe


def build_bougain(world, roofs, vis, pe, MAT, emit, stats, rng):
    bp = Part()
    n_par = n_wall = 0
    # parapet spills: a chain of lumps along the parapet top, hanging over the outer face
    rng.shuffle(pe)
    for r, cands in pe[:16]:
        if n_par >= 7:
            break
        L, a, d, nout = rng.choice(cands)
        if L < 4.5:
            continue
        size = rng.uniform(3.0, min(5.8, L - 1.0))
        s0 = rng.uniform(0.5 + size / 2, L - 0.5 - size / 2)
        m = rng.randint(0, 1)
        for k in range(rng.randint(3, 4)):
            ss = s0 + rng.uniform(-size / 2, size / 2)
            cx, cy = a.x + d.x * ss + nout.x * 0.1, a.y + d.y * ss + nout.y * 0.1
            rr = rng.uniform(0.7, 1.1)
            W.blob(bp, (cx, cy, r['top'] + rng.uniform(0.2, 0.7)), ((d.x, d.y, 0), rr * 1.1), ((nout.x, nout.y, 0), 0.6),
                   ((0, 0, 1), rr * rng.uniform(0.8, 1.3)), rng, m, 0.25)
        n_par += 1
    # wall climbers beside windows: clusters of 3-5 lumps pressed against the wall
    cand = list(vis)
    rng.shuffle(cand)
    used = []
    for q in cand:
        if n_wall >= 10:
            break
        if any((q['c'] - u).length < 16 for u in used):
            continue
        s = rng.choice([-1, 1])
        off = q['w'] / 2 + rng.uniform(1.3, 2.2)
        c = q['c'] + q['t'] * s * off
        loc = wall_hit(world, c, q['n'])
        if loc is None:
            continue
        size = rng.uniform(2.4, 5.0)
        m = rng.randint(0, 1)
        zc = q['z0'] - rng.uniform(0.6, 1.6)
        size = min(size, 4.2)
        nb = 3 if size < 3.4 else 4
        for k in range(nb):
            ot = rng.uniform(-0.4, 0.4) * size
            oz = (k / (nb - 1)) * size * 0.55 + rng.uniform(0, 0.3)
            rr = size * rng.uniform(0.16, 0.26) * (1.0 - 0.35 * k / nb)
            cc = (loc.x + q['n'].x * 0.1 + q['t'].x * ot, loc.y + q['n'].y * 0.1 + q['t'].y * ot, zc + oz)
            W.blob(bp, cc, ((q['t'].x, q['t'].y, 0), rr * 1.3), ((q['n'].x, q['n'].y, 0), rr * 0.7),
                   ((0, 0, 1), rr * 1.1), rng, m, 0.2, flat_back=0.15)
        used.append(q['c']); n_wall += 1
    emit(bp, 'gk_r6_bougain', M(MAT, 'r6_bougain_magenta', 'r6_bougain_violet'))
    stats.update(bougain_parapet=n_par, bougain_wall=n_wall)


def build_majolica(world, vis, MAT, emit, stats, rng):
    mp = Part()
    n = 0
    # entrances: lowest windows of a facade patch (nothing lower within 4 m) near the street
    cand = []
    for q in vis:
        low = True
        for o in vis:
            if o is q:
                continue
            if (o['c'].xy - q['c'].xy).length < 4.0 and o['c'].z < q['c'].z - 1.0:
                low = False; break
        if low and q['w'] > 0.8:
            cand.append(q)
    rng.shuffle(cand)
    used = []
    for q in cand:
        if n >= 8:
            break
        if any((q['c'] - u).length < 15 for u in used):
            continue
        s = rng.choice([-1, 1])
        c = q['c'] + q['t'] * s * (q['w'] / 2 + 1.7)
        loc = wall_hit(world, c, q['n'])
        if loc is None:
            continue
        ctr = (loc.x + q['n'].x * 0.05, loc.y + q['n'].y * 0.05)
        sz = 1.5
        mp.obox(ctr, (q['t'].x, q['t'].y), sz, 0.1, q['c'].z - sz / 2, q['c'].z + sz / 2, 0)
        used.append(q['c']); n += 1
    emit(mp, 'gk_r6_majolica', M(MAT, 'r6_majolica'))
    stats['majolica'] = n


# ------------------------------------------------------------------------------------------ pergolas, laundry on roofs
def build_pergolas(world, units, MAT, emit, stats, rng):
    pp = Part()
    n = 0
    flats = [u for u in units if u['kind'] == 'flat' and u['vis'] and u['area'] >= 26 and min(u['Lu'], u['Lw']) >= 4.2
             and not u.get('umbrella')]
    gk.log('r6 pergola candidates', len(flats), 'of', sum(1 for u in units if u['kind'] == 'flat'))
    rng.shuffle(flats)
    for u in flats:
        if n >= 13:
            break
        P, top = u['P'], u['top']
        pl, pw = min(3.8, u['Lu'] - 1.0), min(3.0, u['Lw'] - 1.0)
        if pl < 3.0 or pw < 2.4:
            continue
        # north (far from the camera) end of the unit
        su = 1 if P(1, 0)[1] > P(0, 0)[1] else -1
        sw = 1 if P(0, 1)[1] > P(0, 0)[1] else -1
        uc = (u['u0'] + u['u1']) / 2 + rng.uniform(-0.3, 0.3)
        wc = (u['w0'] + u['w1']) / 2 + rng.uniform(-0.2, 0.2)
        # shift toward the far end in whichever axis points north
        if abs(P(1, 0)[1] - P(0, 0)[1]) > abs(P(0, 1)[1] - P(0, 0)[1]):
            uc = u['u1'] - pl / 2 - 0.5 if su > 0 else u['u0'] + pl / 2 + 0.5
        else:
            wc = u['w1'] - pw / 2 - 0.5 if sw > 0 else u['w0'] + pw / 2 + 0.5
        if u.get('cabin') and math.hypot(P(uc, wc)[0] - u['cabin'][0], P(uc, wc)[1] - u['cabin'][1]) < 4.0:
            continue
        px_, py_, _ = P(uc, wc)
        if not clear_of_cover(world, px_, py_, top, max(pl, pw) / 2 + 0.4):
            continue
        ux = (P(1, 0)[0] - P(0, 0)[0], P(1, 0)[1] - P(0, 0)[1])
        H = 2.5
        for a in (-1, 1):
            for b in (-1, 1):
                x, y, _ = P(uc + a * (pl / 2 - 0.15), wc + b * (pw / 2 - 0.15))
                pp.obox((x, y), ux, 0.24, 0.24, top, top + H, 0)
        for k in range(4):                                   # slats across the width
            ww = wc - pw / 2 + 0.2 + k * (pw - 0.4) / 3
            x, y, _ = P(uc, ww)
            pp.obox((x, y), ux, pl + 0.3, 0.17, top + H, top + H + 0.17, 0)
        # vine canopy, irregular, on top
        ring = []
        for i in range(10):
            ang = math.tau * i / 10
            rr = rng.uniform(0.88, 1.08)
            x, y, _ = P(uc + (pl / 2 + 0.05) * rr * math.cos(ang), wc + (pw / 2 + 0.05) * rr * math.sin(ang))
            ring.append((x, y))
        pp.prism(ring, top + H + 0.17, top + H + 0.55, 1)
        # lemons hanging round the edge
        for i in range(6):
            ang = math.tau * (i + rng.uniform(0, 0.8)) / 6
            x, y, _ = P(uc + (pl / 2 - 0.1) * math.cos(ang), wc + (pw / 2 - 0.1) * math.sin(ang))
            W.octa(pp, (x, y, top + H - 0.3), 0.3, 2)
        u['pergola'] = True
        n += 1
    emit(pp, 'gk_r6_pergolas', M(MAT, 'r6_pergola', 'r6_vine', 'r6_lemon'))
    stats['pergolas'] = n


def cloth_line(lp, A, B, rng, ncloth, sag=0.3, drop=1.35):
    """Rope A->B (3D points) with sag and ncloth cloths. Materials: 0 white,1 coral,2 cobalt,3 lemon,4 line."""
    A, B = Vector(A), Vector(B)
    d = B - A
    L = d.length
    seg = 6
    pts = []
    for i in range(seg + 1):
        t = i / seg
        p = A.lerp(B, t)
        p.z -= sag * 4 * t * (1 - t)
        pts.append(p)
    for p, q in zip(pts, pts[1:]):
        dd = q - p
        l2 = dd.xy.length
        if l2 < 1e-6:
            continue
        ux = (dd.x / l2, dd.y / l2)
        lp.obox(((p.x + q.x) / 2, (p.y + q.y) / 2), ux, l2 + 0.05, 0.12, min(p.z, q.z) - 0.06, max(p.z, q.z) + 0.06, 4)
    h = Vector((d.x, d.y, 0)).normalized()
    cols = [0, 1, 2, 3]
    prev = -1
    for k in range(ncloth):
        t = (k + 1) / (ncloth + 1)
        p = A.lerp(B, t)
        p.z -= sag * 4 * t * (1 - t)
        c = rng.choice([x for x in cols if x != prev])
        prev = c
        w = rng.uniform(0.95, 1.25)
        dr = drop * rng.uniform(0.85, 1.15)
        lp.obox((p.x, p.y), (h.x, h.y), w, 0.07, p.z - dr, p.z - 0.04, c)


def build_laundry(world, units, alleys, MAT, emit, stats, rng):
    lp = Part()
    n_roof = n_alley = 0
    flats = [u for u in units if u['kind'] in ('flat',) and u['vis'] and u['area'] >= 20 and max(u['Lu'], u['Lw']) >= 4.6
             and not u.get('pergola')]
    rng.shuffle(flats)
    for u in flats:
        if n_roof >= 9:
            break
        P, top = u['P'], u['top']
        # line along the axis that runs most east-west, at the north end
        axis_u = abs(P(1, 0)[0] - P(0, 0)[0]) > abs(P(0, 1)[0] - P(0, 0)[0])
        if (axis_u and u['Lu'] < 4.6) or (not axis_u and u['Lw'] < 4.6):
            axis_u = not axis_u
        if axis_u:
            Lx = u['Lu'] - 1.4
            wn = u['w1'] - 0.9 if P(0, 1)[1] > P(0, 0)[1] else u['w0'] + 0.9
            A, B = P(u['u0'] + 0.7, wn), P(u['u1'] - 0.7, wn)
        else:
            Lx = u['Lw'] - 1.4
            un = u['u1'] - 0.9 if P(1, 0)[1] > P(0, 0)[1] else u['u0'] + 0.9
            A, B = P(un, u['w0'] + 0.7), P(un, u['w1'] - 0.7)
        if u.get('cabin') and min(math.hypot(A[0] - u['cabin'][0], A[1] - u['cabin'][1]),
                                  math.hypot(B[0] - u['cabin'][0], B[1] - u['cabin'][1])) < 3.2:
            continue
        if min(Lx, 7.0) < 3.0:
            continue
        if u.get('umbrella') and math.hypot((A[0] + B[0]) / 2 - u['umbrella'][0], (A[1] + B[1]) / 2 - u['umbrella'][1]) < 3.2:
            continue
        if Lx > 7.0:
            f = 7.0 / Lx
            Bx = (A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f)
            B = (Bx[0], Bx[1], B[2])
        ux = (B[0] - A[0], B[1] - A[1]); L = math.hypot(*ux); ux = (ux[0] / L, ux[1] / L)
        zt = top + 2.4
        for pt in (A, B):
            lp.obox((pt[0], pt[1]), ux, 0.16, 0.16, top, zt + 0.1, 4)
        cloth_line(lp, (A[0], A[1], zt), (B[0], B[1], zt), rng, max(3, min(6, int(L / 1.2))), 0.3, 1.45)
        n_roof += 1
    # lines across alleys
    for al in alleys:
        cloth_line(lp, al['A'], al['B'], rng, al['n'], 0.45, 1.5)
        n_alley += 1
    emit(lp, 'gk_r6_laundry', M(MAT, 'r6_laundry_white', 'r6_laundry_coral', 'r6_laundry_cobalt', 'r6_laundry_lemon', 'r6_line'))
    stats.update(laundry_roof=n_roof, laundry_alley=n_alley)


# ------------------------------------------------------------------------------------------ alleys: stairs and lines
def alley_scan(world):
    """Thin street surfaces (alleys) of the town mesh, as centre paths [(x, y, z, width)] (1 m spacing)."""
    from collections import deque
    x0, x1, y0, y1 = -150, 135, -50, 190
    nx, ny = x1 - x0, y1 - y0
    zh = np.full((nx, ny), np.nan); zt = np.full((nx, ny), np.nan)
    for i in range(nx):
        for j in range(ny):
            x, y = x0 + i + 0.5, y0 + j + 0.5
            a = world.down(x, y); b = world.down(x, y, world.terrain)
            if a is not None: zh[i, j] = a
            if b is not None: zt[i, j] = b
    free = ~np.isnan(zh) & ~np.isnan(zt) & ((zh - zt) <= 1.0) & (zt > 4.5)
    seen = np.zeros_like(free)
    nb8 = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)]
    paths = []
    for si in range(nx):
        for sj in range(ny):
            if not free[si, sj] or seen[si, sj]:
                continue
            comp = []
            dq = deque([(si, sj)]); seen[si, sj] = True
            while dq:
                a = dq.popleft(); comp.append(a)
                for dx, dy in nb8:
                    b = (a[0] + dx, a[1] + dy)
                    if 0 <= b[0] < nx and 0 <= b[1] < ny and free[b] and not seen[b]:
                        seen[b] = True; dq.append(b)
            if len(comp) < 14:
                continue
            cs = set(comp)

            def bfs(src):
                par = {src: None}; dd = {src: 0}
                q = deque([src]); last = src
                while q:
                    a = q.popleft(); last = a
                    for dx, dy in nb8:
                        b = (a[0] + dx, a[1] + dy)
                        if b in cs and b not in par:
                            par[b] = a; dd[b] = dd[a] + 1; q.append(b)
                return last, par
            e1, _ = bfs(comp[0])
            e2, par = bfs(e1)
            chain = []
            a = e2
            while a is not None:
                chain.append(a); a = par[a]
            plen = len(chain)
            if plen < 10:
                continue
            wdt = len(comp) / plen
            if wdt > 4.6:
                continue
            # smooth the chain (xy) and z
            pts = np.array([(x0 + a[0] + 0.5, y0 + a[1] + 0.5, zh[a]) for a in chain])
            k = 3
            sm = pts.copy()
            for t in range(len(pts)):
                lo, hi = max(0, t - k), min(len(pts), t + k + 1)
                sm[t] = pts[lo:hi].mean(0)
            paths.append([(p[0], p[1], p[2], wdt) for p in sm])
    gk.log(f'r6 alleys: {len(paths)} thin street components (lengths {sorted(len(p) for p in paths)[::-1][:12]})')
    return paths


def path_sections(paths, world, minlen=10, maxlen=24):
    """Candidate stair sections: (score, visfrac, [(x,y,z,w)...])."""
    out = []
    for pts in paths:
        n = len(pts)
        for start in range(0, max(1, n - minlen + 1), 4):
            end = min(n, start + maxlen)
            sec = pts[start:end]
            if len(sec) < minlen:
                continue
            rise = abs(sec[-1][2] - sec[0][2])
            ln = sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(sec, sec[1:]))
            if rise < 2.2 or rise / ln < 0.12:
                continue
            if sec[0][2] > sec[-1][2]:
                sec = sec[::-1]
            mid = [sec[int(len(sec) * f)] for f in (0.1, 0.3, 0.5, 0.7, 0.9)]
            v = sum(1 for p in mid if world.visible(Vector((p[0], p[1], p[2] + 1.2)))) / 5
            out.append((v * 8 + rise / 6, v, sec))
    return out


def build_stairs(world, paths, MAT, emit, stats, rng):
    sp = Part()
    secs = path_sections(paths, world)
    secs.sort(key=lambda s: -s[0])
    chosen = []
    for sc, v, sec in secs:
        if len(chosen) >= 8:
            break
        if v < 0.4:
            continue
        mid = sec[len(sec) // 2]
        if any(math.hypot(mid[0] - c[len(c) // 2][0], mid[1] - c[len(c) // 2][1]) < 14 for c in chosen):
            continue
        chosen.append(sec)
    nsteps = 0
    for pts in chosen:
        wmean = sum(p[3] for p in pts) / len(pts)
        ws = min(max(wmean - 0.3, 1.5), 2.3)
        path = [Vector((p[0], p[1], p[2])) for p in pts]
        tot = sum((b.xy - a.xy).length for a, b in zip(path, path[1:]))
        n = int(tot / 0.9)
        for k in range(n):
            sdist = k * 0.9 + 0.45
            acc = 0
            for a, b in zip(path, path[1:]):
                L = (b.xy - a.xy).length
                if acc + L >= sdist:
                    t = (sdist - acc) / max(L, 1e-6)
                    p = a.lerp(b, t)
                    d = (b.xy - a.xy).normalized()
                    break
                acc += L
            else:
                continue
            top = p.z + 0.1
            sp.obox((p.x, p.y), (d.x, d.y), 0.95, ws, top - 0.7, top)
            nsteps += 1
    emit(sp, 'gk_r6_stairs', M(MAT, 'r6_stair'))
    stats.update(stair_flights=len(chosen), stair_steps=nsteps)
    gk.log('r6 stairs: visible fractions', [round(sc, 1) for sc, v, sec in secs[:3]])


def alley_lines(world, paths, rng):
    lines = []
    cand = []
    for pts in paths:
        for k in range(3, len(pts) - 3, 3):
            x, y, zg, wdt = pts[k]
            a, b = pts[k - 3], pts[k + 3]
            tx, ty = b[0] - a[0], b[1] - a[1]
            L = math.hypot(tx, ty)
            if L < 1e-6:
                continue
            px, py = -ty / L, tx / L
            zl = zg + rng.uniform(6.0, 9.0)
            o = Vector((x, y, zl))
            hl = world.town.ray_cast(o, Vector((px, py, 0)), 4.5)
            hr = world.town.ray_cast(o, Vector((-px, -py, 0)), 4.5)
            if hl[0] is None or hr[0] is None or abs(hl[1].z) > 0.3 or abs(hr[1].z) > 0.3:
                continue
            A = Vector((hl[0].x - px * 0.15, hl[0].y - py * 0.15, zl)); B = Vector((hr[0].x + px * 0.15, hr[0].y + py * 0.15, zl))
            ln = (B - A).length
            if not 2.0 <= ln <= 6.0:
                continue
            mid = (A + B) / 2
            if not world.visible(mid + Vector((0, 0, -0.7))):
                continue
            cand.append(dict(A=A, B=B, n=max(3, min(6, int(ln / 1.1))), c=mid))
    rng.shuffle(cand)
    for c in cand:
        if len(lines) >= 10:
            break
        if all((c['c'] - l['c']).length > 7 for l in lines):
            lines.append(c)
    gk.log(f'r6 alley lines: {len(cand)} candidates, {len(lines)} kept')
    return lines


# ------------------------------------------------------------------------------------------ run
def run(world, roofs, units, MAT, emit, stats):
    rng = gk.rng('r6det')
    allw, vis = window_list(world)
    build_shutters(world, vis, MAT, emit, stats)
    build_awnings_wrap = build_awnings
    build_awnings_wrap(world, vis, units, MAT, emit, stats, rng)
    pe = build_pots(world, roofs, MAT, emit, stats, rng)
    build_bougain(world, roofs, vis, list(pe), MAT, emit, stats, rng)
    build_majolica(world, vis, MAT, emit, stats, rng)
    build_pergolas(world, units, MAT, emit, stats, rng)
    chains = alley_scan(world)
    build_stairs(world, chains, MAT, emit, stats, rng)
    lines = alley_lines(world, chains, rng)
    build_laundry(world, units, lines, MAT, emit, stats, rng)
