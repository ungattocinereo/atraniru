"""Own helpers for the T9/T1/T3 modules: arch outlines, slabs, bands, window frames, rock mounds.

Plan frame: c = plan centre on the facade plane, u = plan unit vector along the facade,
n = plan unit vector pointing INTO the wall (away from the viewer). Offsets d: +d inward, -d outward.
"""
import math

from meshkit import Part


def prof(hw, base, spring, crown, n=14):
    """Outline [(s, z)] of an arch opening: left foot, left jamb, arch (elliptical rise), right jamb, right foot."""
    rise = crown - spring
    out = [(-hw, base)]
    for i in range(n + 1):
        a = math.pi - math.pi * i / n
        out.append((hw * math.cos(a), spring + rise * math.sin(a)))
    out.append((hw, base))
    return out


def P(c, u, n, s, d, z):
    return (c[0] + s * u[0] + d * n[0], c[1] + s * u[1] + d * n[1], z)


def slab(p, c, u, n, outline, d0, d1, mat=0):
    """Closed prism: `outline` [(s,z)] extruded from plane offset d0 to d1 (along n)."""
    k = len(outline)
    s = p.add([P(c, u, n, a, d0, z) for a, z in outline] + [P(c, u, n, a, d1, z) for a, z in outline])
    p.face([s + i for i in range(k)], mat)
    p.face([s + k + i for i in reversed(range(k))], mat)
    for i in range(k):
        j = (i + 1) % k
        p.face((s + j, s + i, s + k + i, s + k + j), mat)


def band(p, c, u, n, hw, base, spring, crown, w, d0, proud, mat=0, steps=14):
    """Arch trim: band of width w around the opening, standing `proud` outward of plane d0."""
    inner = prof(hw, base, spring, crown, steps)
    outer = prof(hw + w, base, spring, crown + w, steps)
    for j in range(len(inner) - 1):
        a0, a1 = outer[j], outer[j + 1]
        b0, b1 = inner[j], inner[j + 1]
        f = d0 - proud
        p.quad(P(c, u, n, *a0[:1], f, a0[1]), P(c, u, n, a1[0], f, a1[1]), P(c, u, n, b1[0], f, b1[1]), P(c, u, n, b0[0], f, b0[1]), mat)
        p.quad(P(c, u, n, a1[0], d0, a1[1]), P(c, u, n, a0[0], d0, a0[1]), P(c, u, n, a0[0], f, a0[1]), P(c, u, n, a1[0], f, a1[1]), mat)
        p.quad(P(c, u, n, b0[0], d0, b0[1]), P(c, u, n, b1[0], d0, b1[1]), P(c, u, n, b1[0], f, b1[1]), P(c, u, n, b0[0], f, b0[1]), mat)


def lbox(p, c, u, n, s0, s1, d0, d1, z0, z1, mat=0):
    """Box in the facade frame: s along u, d along n (inward positive), z up."""
    pts = []
    for z in (z0, z1):
        for a, b in ((s0, d0), (s1, d0), (s1, d1), (s0, d1)):
            pts.append(P(c, u, n, a, b, z))
    s = p.add(pts)
    for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        p.face([s + i for i in q], mat)


def window(p, c, u, n, s, z0, z1, w, d_face, proud=0.14, t=0.12, mat=0):
    """Window surround on a facade whose outer face is at offset d_face (inward positive): four bars + sill + mullion."""
    h = w / 2
    f0, f1 = d_face - proud, d_face
    lbox(p, c, u, n, s - h, s - h + t, f0, f1, z0, z1, mat)
    lbox(p, c, u, n, s + h - t, s + h, f0, f1, z0, z1, mat)
    lbox(p, c, u, n, s - h, s + h, f0, f1, z1 - t, z1, mat)
    lbox(p, c, u, n, s - h - 0.08, s + h + 0.08, f0 - 0.08, f1, z0 - 0.14, z0, mat)
    lbox(p, c, u, n, s - 0.03, s + 0.03, d_face - 0.06, f1, z0, z1, mat)
    lbox(p, c, u, n, s - h, s + h, d_face - 0.06, f1, (z0 + z1) / 2 - 0.03, (z0 + z1) / 2 + 0.03, mat)


def rock_mound(p, c, u, n, hw, floor, hmax, d_front, d_back, rng, nu=13, nv=4, mat=0, sink=0.5):
    """Rough rock heap filling a niche between jambs: faceted heightfield, higher at the back, never above hmax."""
    top = []
    bot = []
    for iu in range(nu + 1):
        rowt, rowb = [], []
        for iv in range(nv + 1):
            fu = iu / nu
            fv = iv / nv
            s = -hw - 0.1 + (2 * hw + 0.2) * fu
            d = d_front + (d_back - d_front) * fv
            if 0 < iu < nu:
                s += rng.uniform(-0.25, 0.25)
            if 0 < iv < nv:
                d += rng.uniform(-0.2, 0.2)
            edge = abs(2 * fu - 1)
            h = hmax * (0.55 + 0.45 * fv) * (1.0 - 0.18 * edge ** 3)
            h *= 1.0 + rng.uniform(-0.2, 0.0) if (0 < iu < nu and 0 < iv < nv) else 1.0
            if iv == nv:
                h = hmax * (0.95 + rng.uniform(-0.05, 0.0))
            h = max(0.25 * hmax, min(hmax, h))
            rowt.append(p.add([P(c, u, n, s, d, floor + h)]))
            rowb.append(p.add([P(c, u, n, s, d, floor - sink)]))
        top.append(rowt); bot.append(rowb)
    for iu in range(nu):
        for iv in range(nv):
            p.face((top[iu][iv], top[iu + 1][iv], top[iu + 1][iv + 1], top[iu][iv + 1]), mat)
            p.face((bot[iu][iv], bot[iu][iv + 1], bot[iu + 1][iv + 1], bot[iu + 1][iv]), mat)
    for iu in range(nu):       # front and back faces
        p.face((bot[iu][0], bot[iu + 1][0], top[iu + 1][0], top[iu][0]), mat)
        p.face((bot[iu + 1][nv], bot[iu][nv], top[iu][nv], top[iu + 1][nv]), mat)
    for iv in range(nv):       # sides
        p.face((bot[0][iv + 1], bot[0][iv], top[0][iv], top[0][iv + 1]), mat)
        p.face((bot[nu][iv], bot[nu][iv + 1], top[nu][iv + 1], top[nu][iv]), mat)
