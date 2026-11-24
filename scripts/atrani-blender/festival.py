"""Build the Christmas geometry and lighting for the Creta miniature.

Prepare creates one merged lamps mesh for the wires, bulbs and projections. Its
`_GLOW` attribute carries linear colour and emitter kind; `_PHASE` describes bulb
spacing and animation. The day bake keeps those pieces transparent.

Prepare also stamps a corner colour for the facade and arcade washes. The bake
converts that mask into the existing flood atlas. The ordinary night atlas retains
ambient light, street lamps, the church tower and dome, and the tree's local spill.
The browser uses the same measured arches for their colours and sea reflections.
"""
import json
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import style
import festival_details as details
from common import BUILD_DIR

LAMP_MAT = 'Lampadine e fanali'
INFO_PATH = BUILD_DIR / 'festival.json'
TOWN_FOCUS = (16.9, 8.6)
HERO_XY = (88.0, -303.0)                 # hero camera in plan (Blender), floods face it

# --- the design ---------------------------------------------------------------

# Festival light colours (linear, max channel 1), sampled from the video (dossier palette)
# and pushed to full saturation: on pastel clay walls they read as coloured light.
PALETTE = {
    'rosso': (1.0, 0.05, 0.09), 'salmone': (1.0, 0.30, 0.16), 'magenta': (1.0, 0.07, 0.52),
    'rosa': (1.0, 0.36, 0.72), 'ciano': (0.06, 0.78, 1.0), 'verde': (0.10, 1.0, 0.32),
    'viola': (0.52, 0.18, 1.0), 'blu': (0.16, 0.30, 1.0), 'ambra': (1.0, 0.56, 0.12),
    'bianco': (1.0, 0.86, 0.70), 'ghiaccio': (0.78, 0.88, 1.0),
}
# Zones west to east (house centre x, Blender): the multicolour scene of the wide shots
# (f_040, f_050). Each house takes a colour of its zone that its neighbours do not have.
ZONES = [(-45.0, ['rosso', 'magenta', 'salmone', 'blu', 'rosa']),
         (-10.0, ['salmone', 'rosa', 'ciano', 'viola', 'magenta']),
         (20.0, ['verde', 'ciano', 'rosa', 'viola', 'salmone']),
         (55.0, ['salmone', 'verde', 'viola', 'magenta', 'ciano']),
         (1e9, ['viola', 'rosa', 'ciano'])]
FORCED = {'Edificio OSM 1062666858': 'verde', 'San Salvatore de Birecto': 'blu'}  # the green palazzo west of the church (f_051)
WHITE_SHARE = 0.12                       # houses left in pale warm white (the video's rhythm)
FLOOD_MAX_D = 290.0                      # no floods on houses farther than this from the focus
# Arch glows, multicolour scene (also the reduced-motion fixed colours), west to east.
ARCH_COLOURS = ['viola', 'bianco', 'rosa', 'blu', 'ambra', 'magenta', 'ciano', 'rosa', 'viola', 'verde']

TREE = {'xy': (-8.6, 23.6), 'height': 21.6, 'radius': 2.7, 'segments': 16, 'rings': 6,
        'body': (0.42, 0.50, 1.0), 'star': (0.86, 0.90, 1.0), 'finial': (1.0, 0.93, 0.80),
        'stars': 24, 'plinth_r': 2.15, 'plinth_h': 0.45}
FOUNTAIN_XY = (-2.85, 25.7)
REINDEER = {'sleigh': (-3.5, 13.0), 'heading': math.pi,  # face west
            'colour': (1.0, 0.82, 0.55), 'scale': 1.5}  # toy-scale: readable from the sea
CORD = (1.0, 0.70, 0.52)                 # arch bulb cord: warm white with a pink cast (f_043)
FRINGE = (1.0, 0.88, 0.68)               # church bulb fringe, warm white
STRING = (1.0, 0.80, 0.50)               # bulb strings over the piazza
PIER = (1.0, 0.62, 0.30)                 # warm pier wall lamps
COMET = (1.0, 0.85, 0.55)
BLUE_ARCH_X = 50.0                       # arches east of this: the static blue arch
APSE_CENTRE = (70.0, 7.2)                # drum of `Abside e casa sul mare`
APSE_LEDGE_Z = 28.0
STEADY, BEADS, TREE_BODY, PROJECTION, WIRE, ICICLES = range(1, 7)
WASH_ATTRIBUTE = 'festival_wash'
RELIEF_NAME = 'Valle del Dragone | rilievo TINITALY'


def lin(h):
    return tuple(float(v) for v in style.lin(h))


# --- small geometry kit ---------------------------------------------------------

class Kit:
    """Collects faces with per-vertex glow colour, kind and phase into one object."""

    def __init__(self, name):
        self.name = name
        self.v, self.f, self.glow, self.phase, self.cols = [], [], [], [], []

    def add(self, verts, faces, glow, kind, phase, day=None):
        k = len(self.v)
        self.v += [tuple(p) for p in verts]
        ph = phase if hasattr(phase, '__len__') else [phase] * len(verts)
        self.phase += list(ph)
        self.glow += [(*glow, kind / 10.0)] * len(verts)
        col = day if day is not None else tuple(min(1.0, 0.25 + 0.75 * c) for c in glow)
        for fc in faces:
            self.f.append(tuple(k + i for i in fc))
            self.cols.append(col)

    def tris(self):
        return sum(len(fc) - 2 for fc in self.f)

    def build(self, coll):
        if not self.f:
            return None
        o = style.new_object(self.name, self.v, self.f, self.cols, LAMP_MAT, coll)
        me = o.data
        g = me.attributes.new('_GLOW', 'FLOAT_COLOR', 'POINT')
        g.data.foreach_set('color', np.array(self.glow, dtype=np.float32).ravel())
        p = me.attributes.new('fest_phase', 'FLOAT', 'POINT')
        p.data.foreach_set('value', np.array(self.phase, dtype=np.float32))
        o['festival'] = True
        return o


def octa(c, r, rz=None):
    rz = r if rz is None else rz
    v = [(c[0] + r, c[1], c[2]), (c[0], c[1] + r, c[2]), (c[0] - r, c[1], c[2]), (c[0], c[1] - r, c[2]),
         (c[0], c[1], c[2] + rz), (c[0], c[1], c[2] - rz)]
    f = []
    for i in range(4):
        f.append((i, (i + 1) % 4, 4))
        f.append(((i + 1) % 4, i, 5))
    return v, f


def star(c, n, up, r_out, r_in):
    """Flat 5-point star (10 tris) centred at c, facing n."""
    n = Vector(n).normalized()
    u = (Vector(up) - n * Vector(up).dot(n)).normalized()
    w = n.cross(u)
    v = [tuple(c)]
    for i in range(10):
        a = math.pi / 2 + i * math.pi / 5
        r = r_out if i % 2 == 0 else r_in
        p = Vector(c) + (u * math.sin(a) + w * math.cos(a)) * r
        v.append(tuple(p))
    f = [(0, 1 + i, 1 + (i + 1) % 10) for i in range(10)]
    return v, f


def ribbon(pts, width, side_fn, cross=False):
    """Strip along pts (N x 3). side_fn(i, tangent) -> unit vector across the strip.
    cross=True adds a second strip at 90 deg (reads from above and from the side).
    Returns verts, faces, along (metres)."""
    pts = [Vector(p) for p in pts]
    along = [0.0]
    for i in range(1, len(pts)):
        along.append(along[-1] + (pts[i] - pts[i - 1]).length)
    verts, faces, ph = [], [], []
    layers = [0, 1] if cross else [0]
    for layer in layers:
        base = len(verts)
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            s = Vector(side_fn(i, t)).normalized()
            if layer:
                s = t.cross(s).normalized()
            verts += [tuple(p - s * width / 2), tuple(p + s * width / 2)]
            ph += [along[i], along[i]]
        for i in range(len(pts) - 1):
            k = base + 2 * i
            faces.append((k, k + 1, k + 3, k + 2))
    return verts, faces, ph


def catenary(a, b, sag, n):
    a, b = Vector(a), Vector(b)
    out = []
    for i in range(n + 1):
        t = i / n
        p = a.lerp(b, t)
        p.z -= sag * 4 * t * (1 - t)
        out.append(tuple(p))
    return out


# --- probes on the source geometry (prepare time) ---------------------------------

def bvh_of(objs):
    verts, faces = [], []
    for o in objs:
        mw = o.matrix_world
        k = len(verts)
        verts += [tuple(mw @ v.co) for v in o.data.vertices]
        faces += [tuple(k + i for i in p.vertices) for p in o.data.polygons]
    return BVHTree.FromPolygons(verts, faces)


def ground_z(bvh, x, y, top=80.0, default=0.0):
    hit = bvh.ray_cast(Vector((x, y, top)), Vector((0, 0, -1)))
    return hit[0].z if hit[0] is not None else default


ROAD = [(-58.0, -26.9), (-42.4, -8.9), (-30.0, -4.0), (33.0, 9.9), (40.0, 7.5), (55.8, -6.7)]


def probe_arcade(bvh):
    """Find the arch openings of `Viadotto - arcate` from the sea: rays along the inland
    normal of the road, on a fine grid along the road and in height. Returns arches as
    dicts with the intrados polyline (front face, Blender coords)."""
    line = [np.array(p) for p in ROAD]
    samples = []
    for i in range(len(line) - 1):
        a, b = line[i], line[i + 1]
        L = float(np.linalg.norm(b - a))
        d = (b - a) / L
        n = np.array([-d[1], d[0]])               # inland (left of eastward travel)
        for s in np.arange(0, L, 0.3):
            samples.append((a + d * s, n, d))
    zs = np.arange(0.6, 16.0, 0.2)
    cols = []
    for q, n, d in samples:
        ts = []
        for z in zs:
            start = Vector((q[0] - n[0] * 25, q[1] - n[1] * 25, z))
            hit = bvh.ray_cast(start, Vector((n[0], n[1], 0)), 60.0)
            ts.append(hit[3] if hit[0] is not None else 99.0)
        ts = np.array(ts)
        solid = ts[(zs > 12.8) & (zs < 14.0)]
        front = float(np.median(solid)) if len(solid) else 99.0
        open_ = ts > front + 1.2
        cols.append((q, n, front, open_))
    # an opening column: open from near the ground (z <= 4) upwards, contiguous
    arches, cur = [], []
    for q, n, front, open_ in cols:
        top = None
        if front < 40 and open_[(zs > 4.6) & (zs < 6.0)].all():
            k = int(np.argmax(zs > 5.0))
            while k + 1 < len(zs) and open_[k + 1]:
                k += 1
            top = float(zs[k]) + 0.1
            bottom_k = int(np.argmax(zs > 5.0))
            while bottom_k > 0 and open_[bottom_k - 1]:
                bottom_k -= 1
            bottom = float(zs[bottom_k])
        if top is not None and top < 13.5:
            fp = np.array([q[0] - n[0] * 25 + n[0] * front, q[1] - n[1] * 25 + n[1] * front])
            cur.append((fp, n, top, bottom))
        elif cur:
            arches.append(cur)
            cur = []
    if cur:
        arches.append(cur)
    out = []
    for a in arches:
        if len(a) < 8:
            continue
        xs = np.array([p[0][0] for p in a])
        width = float(np.linalg.norm(a[-1][0] - a[0][0]))
        if width < 3.0:
            continue
        top = np.array([p[2] for p in a])
        k = int(np.argmax(top))
        out.append({'points': [(float(p[0][0]), float(p[0][1]), p[2]) for p in a],
                    'normal': [float(a[k][1][0]), float(a[k][1][1])],
                    'bottom': float(np.median([p[3] for p in a])),
                    'centre': [float(xs.mean()), float(np.mean([p[0][1] for p in a]))],
                    'crown': float(top.max()), 'width': width})
    return out


def probe_drum(bvh, z, angles):
    """Wall points of the apse drum at height z, rays from outside toward the centre."""
    cx, cy = APSE_CENTRE
    out = []
    for a in angles:
        d = Vector((math.cos(a), math.sin(a), 0))
        start = Vector((cx, cy, z)) + d * 40
        hit = bvh.ray_cast(start, -d, 60.0)
        if hit[0] is not None:
            out.append((tuple(hit[0]), tuple(d)))
    return out


# --- the piazza -----------------------------------------------------------------

def rework_piazza(src_coll):
    """Café seating out of the square's middle (the tree stands there now), tidy seating
    along the edges: a café row with umbrellas along the west side, benches facing the tree."""
    O = bpy.data.objects
    o = O['Pavimento, fontana e caffe']
    me = o.data
    co = np.array([v.co[:] for v in me.vertices])
    mi = np.empty(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get('material_index', mi)
    drop, n_parts = [], 0
    for faces in style.loose_part_faces(me):
        if any(mi[f] != 0 for f in faces):
            continue
        vs = sorted({v for f in faces for v in me.polygons[f].vertices})
        p = co[vs]
        c = (p.min(0) + p.max(0)) / 2
        if (p[:, 2].min() > 5.5 and p[:, 2].max() < 6.7 and -27 < c[0] < 1 and 14 < c[1] < 32
                and math.dist(c[:2], FOUNTAIN_XY) > 2.8):
            drop += faces
            n_parts += 1
    removed = sum(len(me.polygons[f].vertices) - 2 for f in drop)
    style.delete_faces(o, drop)
    floor = bvh_of([o])
    coll = bpy.data.collections['Piazza Umberto I']
    verts, faces, cols = [], [], []
    cream, sage, terra, wood, iron = (lin('#F6E8D6'), lin('#5FA582'), lin('#D9775A'),
                                     lin('#C9A27E'), lin('#6A6470'))

    def box(c, hx, hy, z0, z1, col, rot=0.0):
        k = len(verts)
        cr, sr = math.cos(rot), math.sin(rot)
        for z in (z0, z1):
            for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                x, y = sx * hx, sy * hy
                verts.append((c[0] + x * cr - y * sr, c[1] + x * sr + y * cr, z))
        for fc in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            faces.append(tuple(k + i for i in fc))
            cols.append(col)

    def umbrella(c, z0, col):
        box(c, 0.05, 0.05, z0, z0 + 2.25, iron)
        k = len(verts)
        h = 1.2
        verts.extend([(c[0] - h, c[1] - h, z0 + 2.05), (c[0] + h, c[1] - h, z0 + 2.05),
                      (c[0] + h, c[1] + h, z0 + 2.05), (c[0] - h, c[1] + h, z0 + 2.05),
                      (c[0], c[1], z0 + 2.6)])
        for i in range(4):
            faces.append((k + i, k + (i + 1) % 4, k + 4))
            cols.append(col if i % 2 == 0 else cream)
        faces.append((k + 3, k + 2, k + 1, k))     # underside
        cols.append(cream)

    seats = []
    for i, y in enumerate((13.6, 17.1, 20.6, 24.1)):        # café row, west side
        c = (-25.2, y)
        z0 = ground_z(floor, *c, default=5.6)
        box(c, 0.42, 0.42, z0 + 0.7, z0 + 0.76, cream)        # table top
        box(c, 0.06, 0.06, z0, z0 + 0.7, iron)
        for dx in (-0.85, 0.85):                             # two chairs facing each other
            box((c[0] + dx, c[1]), 0.22, 0.22, z0, z0 + 0.45, sage)
            box((c[0] + dx * 1.22, c[1]), 0.04, 0.22, z0 + 0.45, z0 + 0.95, sage)
        umbrella(c, z0, terra if i % 2 == 0 else lin('#6FA9A0'))
        seats.append(c)
    for c, rot in (((-13.6, 27.3), 0.0), ((-9.4, 28.0), 0.0), ((1.4, 23.4), math.pi / 2)):
        z0 = ground_z(floor, *c, default=5.6)
        box(c, 0.9, 0.22, z0 + 0.38, z0 + 0.46, wood, rot)     # bench seat
        box(c, 0.08, 0.2, z0, z0 + 0.38, iron, rot)
        seats.append(c)
    new = style.new_object('Piazza Umberto I | sedute', verts, faces, cols, 'Calce e colori del borgo', coll)
    src_coll[new.name] = 'Piazza Umberto I'
    return {'removed_cafe_parts': n_parts, 'removed_tris': removed,
            'added_tris': sum(len(f) - 2 for f in faces), 'seats': [list(map(float, s)) for s in seats]}, floor


# --- festival geometry -------------------------------------------------------------

def build_tree(kit, floor):
    cx, cy = TREE['xy']
    z0 = ground_z(floor, cx, cy, default=5.6)
    H, R, seg, rings = TREE['height'], TREE['radius'], TREE['segments'], TREE['rings']
    rng = random.Random(2026)
    # plinth: a low dark ring, steady dim blue
    v, f = [], []
    pr, ph_ = TREE['plinth_r'], TREE['plinth_h']
    for z in (z0, z0 + ph_):
        for i in range(8):
            a = i * math.pi / 4
            v.append((cx + pr * math.cos(a), cy + pr * math.sin(a), z))
    for i in range(8):
        j = (i + 1) % 8
        f.append((i, j, 8 + j, 8 + i))
    f.append(tuple(range(15, 7, -1))[::-1])
    kit.add(v, f, (0.10, 0.13, 0.45), STEADY, 0.37, day=lin('#B9C2D9'))
    # cone body: dots + twinkle are drawn by the browser from the world position
    zb = z0 + ph_
    v, f = [], []
    for r in range(rings):
        t = r / rings
        rr = R * (1 - t)
        for i in range(seg):
            a = (i + 0.5 * (r % 2)) * 2 * math.pi / seg
            v.append((cx + rr * math.cos(a), cy + rr * math.sin(a), zb + t * H))
    apex = len(v)
    v.append((cx, cy, zb + H))
    for r in range(rings - 1):
        for i in range(seg):
            a0, a1 = r * seg + i, r * seg + (i + 1) % seg
            b0, b1 = (r + 1) * seg + i, (r + 1) * seg + (i + 1) % seg
            if r % 2 == 0:
                f += [(a0, a1, b0), (a1, b1, b0)]
            else:
                f += [(a0, a1, b1), (a0, b1, b0)]
    top = (rings - 1) * seg
    f += [(top + i, top + (i + 1) % seg, apex) for i in range(seg)]
    kit.add(v, f, TREE['body'], TREE_BODY, 0.5, day=lin('#DDE3F2'))
    # star outlines on the surface: a spiral, smaller toward the top
    stars = []
    for k in range(TREE['stars']):
        t = 0.08 + 0.80 * k / TREE['stars']
        a = k * 2.4 + rng.uniform(-0.12, 0.12)
        rr = R * (1 - t) + 0.14
        n = Vector((math.cos(a), math.sin(a), R / H)).normalized()
        c = (cx + rr * math.cos(a), cy + rr * math.sin(a), zb + t * H)
        s = 1.22 * (1 - 0.65 * t)
        sv, sf = details.star_outline(c, n, s, 0.07)
        kit.add(sv, sf, TREE['star'], STEADY, rng.random(), day=lin('#F4F6FB'))
        stars.append(c)
    # lantern finial
    fv, ff = octa((cx, cy, zb + H + 0.35), 0.38, 0.75)
    kit.add(fv, ff, TREE['finial'], STEADY, 0.9, day=lin('#F2EEE6'))
    return {'base': [cx, cy, round(z0, 2)], 'height': H, 'radius': R, 'top_z': round(zb + H + 1.1, 2),
            'body_z': round(zb, 2), 'stars': len(stars)}


def build_reindeer(kit, deck):
    """Four wire-frame figures and a sleigh, on the real upper terrace."""
    sx, sy = REINDEER['sleigh']
    heading = REINDEER['heading']
    scale = REINDEER['scale']
    forward = Vector((math.cos(heading), math.sin(heading), 0))
    across = Vector((-forward.y, forward.x, 0))
    z = min(ground_z(deck, sx + dx, sy + dy, default=14.2)
            for dx in (-9, -6, -3, 0, 2) for dy in (-1, 0, 1))
    root = Vector((sx, sy, z))

    def sculpt(specs, origin, palette):
        for points, radii, colour, section in specs:
            points = [origin + scale * (forward * x + across * y + Vector((0, 0, zz)))
                      for x, y, zz in points]
            v, f, phase = details.tube(points, radii, section, scale)
            kit.add(v, f, palette[colour], WIRE, phase)

    pos = []
    gold = REINDEER['colour']
    for idx, (lead, side) in enumerate(((3.0, 0.62), (3.25, -0.62), (5.45, 0.62), (5.7, -0.62))):
        p = root + scale * (forward * lead + across * side)
        # Match the change in terrace level beneath each animal, ignoring its benches.
        p.z = ground_z(deck, p.x, p.y, top=z + 0.8, default=z)
        sculpt(details.deer(idx % 2), p, {'gold': gold, 'antler': (0.85, 0.53, 0.20)})
        pos.append(list(p))

    sculpt(details.sleigh(), root, {
        'red': (0.88, 0.075, 0.035), 'gold': (0.95, 0.57, 0.22), 'leather': (0.30, 0.04, 0.022),
    })
    for side in (-0.39, 0.39):
        a = root + scale * (forward * 0.95 + across * side + Vector((0, 0, 1.15)))
        b = root + scale * (forward * 5.5 + across * side + Vector((0, 0, 1.35)))
        v, f, ph = details.tube(catenary(a, b, 0.25, 10), [0.045] * 10, 4)
        kit.add(v, f, (0.68, 0.04, 0.025), WIRE, ph)
    return {'sleigh': [sx, sy, round(z, 2)], 'reindeer': pos}


def build_cords(kit, arches):
    """Bulb cord along every arch (intrados, on the front face) + warm pier lamps."""
    piers = []
    for a in arches:
        if a['centre'][0] >= BLUE_ARCH_X:
            continue                                     # the blue arch has no cord (f_043)
        pts = a['points']
        n = a['normal']
        out = Vector((-n[0], -n[1], 0)) * 0.18          # a little in front of the face
        bottom = max(a['bottom'], 2.6) + 0.4
        left = [(pts[0][0], pts[0][1], z) for z in np.arange(bottom, pts[0][2], 0.6)]
        right = [(pts[-1][0], pts[-1][1], z) for z in np.arange(pts[-1][2], bottom, -0.6)]
        arc = pts[::2] if len(pts) > 30 else pts
        path = [tuple(Vector(p) + out) for p in left + arc + right]
        nn = Vector((n[0], n[1], 0))
        v, f, ph = ribbon(path, 0.2, lambda k, t: nn.cross(t))
        kit.add(v, f, CORD, BEADS, [p / 100 for p in ph], day=lin('#F2E6D8'))
    for i in range(len(arches) - 1):
        a, b = arches[i], arches[i + 1]
        p = (Vector(a['points'][-1]) + Vector(b['points'][0])) / 2
        if (Vector(b['points'][0]) - Vector(a['points'][-1])).length > 6 or b['centre'][0] >= BLUE_ARCH_X:
            continue
        n = a['normal']
        z = min(a['crown'], b['crown']) - 2.6
        c = Vector((p.x - n[0] * 0.35, p.y - n[1] * 0.35, z))
        v, f = octa(c, 0.22, 0.32)
        kit.add(v, f, PIER, STEADY, 0.15 + 0.07 * i, day=lin('#EDE0C8'))
        piers.append((round(c.x, 2), round(c.y, 2), round(c.z, 2)))
    return piers


def build_fringe(kit, apse_bvh):
    """Bulb fringe along the drum's ledge, on the sea-facing half (f_043)."""
    angles = np.radians(np.arange(-175, 20, 5.0))
    pts = probe_drum(apse_bvh, APSE_LEDGE_Z - 0.6, angles)
    path = []
    for p, d in pts:
        q = Vector(p) + Vector(d) * 0.35
        path.append((q.x, q.y, APSE_LEDGE_Z - 0.25))
    if len(path) < 3:
        return []
    # hanging icicle fringe: a vertical strip 0.6 m tall, beads along its length
    v, f, ph = ribbon(path, 0.92, lambda i, t: (0, 0, 1))
    kit.add(v, f, FRINGE, ICICLES, [p / 100 for p in ph], day=lin('#F2E8DA'))
    return [list(map(float, p)) for p in path[::6]]


def build_strings(kit, floor):
    """Bulb strings across Piazza Umberto I, between the facades, above head height."""
    out = []
    for a, b in (((-27.8, 14.5), (1.5, 30.5)), ((-27.8, 27.0), (2.0, 16.5)), ((-20.0, 28.0), (-20.0, 15.0))):
        za = ground_z(floor, *a, default=5.6) + 6.8
        zb = ground_z(floor, *b, default=5.6) + 6.8
        pts = catenary((a[0], a[1], za), (b[0], b[1], zb), 1.1, 16)
        v, f, ph = ribbon(pts, 0.1, lambda i, t: (0, 0, 1), cross=True)
        kit.add(v, f, STRING, BEADS, [p / 100 for p in ph], day=lin('#F2E6D8'))
        out.append([a, b])
    return out


def build_comet(kit, arches):
    """Bulb comet by the blue arch at the east end (f_043): a star and three curved tails
    on the bastion wall, rising to the right."""
    order = sorted(arches, key=lambda a: a['centre'][0])
    blue, prev = order[-1], order[-2]
    p = (Vector(prev['points'][-1]) + Vector(blue['points'][0])) / 2
    n = Vector((blue['normal'][0], blue['normal'][1], 0))
    tdir = Vector((n.y, -n.x, 0))                       # along the wall, eastward
    if tdir.x < 0:
        tdir = -tdir
    base = p - tdir * 0.6 - n * 0.3
    zc = 8.6
    centre = Vector((base.x, base.y, zc))
    sv, sf = star(centre, -n, (0, 0, 1), 0.65, 0.28)
    kit.add(sv, sf, COMET, STEADY, 0.66, day=lin('#F6EEDC'))
    for k, (dz, curve) in enumerate(((0.0, 0.0), (0.45, 0.5), (0.9, 1.0))):
        pts = []
        for t in np.linspace(0, 1, 10):
            q = centre + tdir * (0.5 + 3.6 * t) + Vector((0, 0, 0.6 * dz + (1.2 + curve) * t + 1.4 * t * t))
            pts.append(tuple(q))
        v, f, ph = ribbon(pts, 0.12, lambda i, t: n.cross(t))
        kit.add(v, f, COMET, BEADS, [x / 100 for x in ph], day=lin('#F6EEDC'))
    return [round(centre.x, 2), round(centre.y, 2), round(centre.z, 2)]


def hull2d(pts):
    pts = sorted(set(map(tuple, np.round(pts, 2).tolist())))
    if len(pts) < 3:
        return pts

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def record_houses():
    out = []
    for o in bpy.data.objects:
        if o.type != 'MESH' or not (o.name.startswith('Edificio OSM') or o.name in (
                'Piazza | casa bianca', 'San Salvatore de Birecto')):
            continue
        a = np.array([v.co[:] for v in o.data.vertices])
        if not len(a):
            continue
        out.append({'name': o.name, 'xy': [list(p) for p in hull2d(a[:, :2])],
                    'z0': float(np.percentile(a[:, 2], 2)), 'z1': float(a[:, 2].max()),
                    'centre': [float(v) for v in (a.min(0) + a.max(0)) / 2]})
    return out


def build(src_coll):
    """prepare.py hook (after the style geometry, before the albedo bake)."""
    O = bpy.data.objects
    piazza, floor = rework_piazza(src_coll)
    coll = bpy.data.collections['Luminarie']
    kit = Kit('Luminarie | festa 2026')
    tree = build_tree(kit, floor)
    deck = bvh_of([O['Terrazza e parapetto']])
    deer = build_reindeer(kit, deck)
    arcade_bvh = bvh_of([O['Viadotto - arcate'], O['Arcate occidentali | da IMG_3422'],
                         O['SS163 - carreggiata e parapetti']])
    arches = probe_arcade(arcade_bvh)
    piers = build_cords(kit, arches)
    fringe = build_fringe(kit, bvh_of([O['Abside e casa sul mare']]))
    strings = build_strings(kit, floor)
    comet = build_comet(kit, arches) if len(arches) >= 2 else None
    kiosk = details.build_kiosk(kit, arches, arcade_bvh, PROJECTION)
    clock = details.build_clock(kit, bvh_of([O['San Salvatore de Birecto']]), PROJECTION)
    details.build_terrace_cords(kit, arches, BEADS)
    # Keep relief-dependent pieces out of the built-set used to shape the hills.
    # They will be projected using the final terrain in apply_phase.
    far_start = len(kit.v)
    details.build_cliff_title(kit, PROJECTION)
    far_end = len(kit.v)
    drum = probe_drum(bvh_of([O['Abside e casa sul mare']]), APSE_LEDGE_Z + 3.0,
                      np.radians(np.arange(-168, 5, 19.0)))
    obj = kit.build(coll)
    src_coll[obj.name] = 'Luminarie'
    obj['cliff_start'], obj['cliff_end'] = far_start, far_end
    for i, a in enumerate(arches):
        a['colour'] = ARCH_COLOURS[i % len(ARCH_COLOURS)]
        # the big arch under the church bastion holds the static blue "moon" (f_043)
        a['cycle'] = a['centre'][0] < BLUE_ARCH_X
        if not a['cycle']:
            a['colour'] = 'blu'
    info = {
        'tree': tree, 'reindeer': deer, 'piazza': piazza, 'strings': strings, 'comet': comet,
        'piers': piers, 'fringe': fringe, 'kiosk': kiosk, 'clock': clock,
        'arches': [{k: v for k, v in a.items() if k != 'points'} | {'ends': [a['points'][0], a['points'][-1]]}
                   for a in arches],
        'drum': [{'wall': list(p), 'out': list(d)} for p, d in drum],
        'houses': record_houses(),
        'triangles': kit.tris(),
    }
    stamp_wash(info)
    INFO_PATH.write_text(json.dumps(info, indent=1) + '\n')
    return {'triangles': kit.tris(), 'arches': len(arches), 'piers': len(piers),
            'piazza': piazza, 'tree': tree}


def apply_phase(objs):
    """prepare.py hook after its _PHASE step: festival pieces get their own per-vertex phase."""
    for o in objs:
        me = o.data
        if 'cliff_start' in o:
            terrain = bpy.data.objects.get(RELIEF_NAME)
            details.attach_cliff(me, o['cliff_start'], o['cliff_end'], bvh_of([terrain]))
        if 'fest_phase' not in me.attributes:
            continue
        n = len(me.vertices)
        v = np.empty(n, dtype=np.float32)
        me.attributes['fest_phase'].data.foreach_get('value', v)
        me.attributes['_PHASE'].data.foreach_set('value', v)
        me.attributes.remove(me.attributes['fest_phase'])


# --- the night light rig (bake time) -----------------------------------------------------

def _light(name, kind, loc, colour, energy, coll, **kw):
    d = bpy.data.lights.new(name, kind)
    d.color = tuple(colour)
    d.energy = energy
    for k, v in kw.items():
        setattr(d, k, v)
    o = bpy.data.objects.new(name, d)
    o.location = loc
    coll.objects.link(o)
    return o


def _aim(o, direction):
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector(direction).normalized().to_track_quat('-Z', 'Y')


def lum(c):
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def assign_colours(houses, focus):
    """Zone colour per house; neighbours (centres within 16 m) never share a colour."""
    rng = random.Random(2026)
    order = sorted(range(len(houses)), key=lambda i: houses[i]['centre'][0])
    out = {}
    for i in order:
        h = houses[i]
        x, y = h['centre'][:2]
        if math.dist((x, y), focus) > FLOOD_MAX_D:
            continue
        if h['name'] in FORCED:
            out[i] = FORCED[h['name']]
            continue
        if rng.random() < WHITE_SHARE and x > -40.0:
            out[i] = 'bianco'
            continue
        zone = next(z for lim, z in ZONES if x < lim)
        near = {out[j] for j in out if math.dist(houses[j]['centre'][:2], (x, y)) < 16.0}
        choices = [c for c in zone if c not in near] or zone
        out[i] = choices[rng.randrange(len(choices))] if len(choices) > 1 else choices[0]
    return out


def write_wash(obj, colours):
    """A private corner colour consumed by the flood bake and removed on export."""
    layer = obj.data.color_attributes.new(WASH_ATTRIBUTE, 'FLOAT_COLOR', 'CORNER')
    colours[:, 3] = 1
    layer.data.foreach_set('color', colours.astype(np.float32).ravel())


def stamp_wash(info):
    """Describe which actual architectural surfaces the projectors cover."""
    houses = info['houses']
    O = bpy.data.objects
    for idx, name in assign_colours(houses, TOWN_FOCUS).items():
        h = houses[idx]
        obj = O[h['name']]
        me = obj.data
        data = np.zeros((len(me.loops), 4), np.float32)
        classes = me.attributes.get('style_cls')
        colour = np.array(PALETTE[name])
        strength = (0.32 if name == 'bianco' else 0.51) * min(1.35, (0.45 / lum(colour)) ** 0.36)
        distance = math.dist(h['centre'][:2], TOWN_FOCUS)
        strength *= np.clip(1.16 - distance / 480, 0.44, 1)
        for face in me.polygons:
            if classes and classes.data[face.index].value in (style.TERRACE, style.TERRA, style.GLASS):
                continue
            # Identify the whole wall, including the clay bevel around it. Roof planes
            # and the upward-facing eaves stop the colour at the cornice.
            tilt = np.clip((0.71 - abs(face.normal.z)) / 0.31, 0, 1)
            v = face.center
            toward = Vector((HERO_XY[0] - v.x, HERO_XY[1] - v.y, 0)).normalized()
            aim = 0.30 + 0.70 * max(0, face.normal.dot(toward))
            dial = h['name'] == 'San Salvatore de Birecto' and 38.8 < v.y < 40.2 and (
                (v.x + 25.5) ** 2 + (v.z - 15.58) ** 2 < 1.42 ** 2)
            lamp = np.array((0.97, 0.88, 0.73)) if dial else colour
            for i in face.loop_indices:
                z = me.vertices[me.loops[i].vertex_index].co.z
                k = np.clip((z - h['z0']) / max(1, h['z1'] - h['z0']), 0, 1)
                data[i, :3] = lamp * (strength * tilt * aim * (1.02 - 0.20 * k))
        write_wash(obj, data)

    # Use only the measured arcade surfaces. A point on the sea-facing pier has
    # depth zero and receives no saturated wash. The jambs and vault receive it.
    for name in ('Viadotto - arcate', 'Arcate occidentali | da IMG_3422', 'Bastione della Maddalena'):
        obj = O.get(name)
        if not obj:
            continue
        me = obj.data
        data = np.zeros((len(me.loops), 4), np.float32)
        cells = []
        for arch in info['arches']:
            a, b = (Vector((p[0], p[1], 0)) for p in arch['ends'])
            width = (b - a).length
            if width > 0:
                across = (b - a) / width
                cells.append((a, across, Vector((-across.y, across.x, 0)), width, arch))
        for face in me.polygons:
            p = obj.matrix_world @ face.center
            for a, across, inside, width, arch in cells:
                t, depth = (p - a).dot(across), (p - a).dot(inside)
                if not (-0.34 <= t <= width + 0.34 and 0.18 < depth < 12 and p.z <= arch['crown'] + 0.1):
                    continue
                neutral = 0.36 + 0.15 * (1 - min(abs(p.z - 6.3) / 7, 1))
                colour = PALETTE['blu'] if not arch['cycle'] else (1, 1, 1)
                data[list(face.loop_indices), :3] = np.array(colour) * neutral
                break
        write_wash(obj, data)

    apse = O['Abside e casa sul mare']
    me = apse.data
    data = np.zeros((len(me.loops), 4), np.float32)
    for face in me.polygons:
        if abs(face.normal.z) > 0.65 or not APSE_LEDGE_Z <= face.center.z <= 39.2:
            continue
        for i in face.loop_indices:
            v = me.vertices[me.loops[i].vertex_index].co
            if v.z < APSE_LEDGE_Z - 0.15:
                continue
            a = math.atan2(v.y - APSE_CENTRE[1], v.x - APSE_CENTRE[0])
            pools = (0.5 + 0.5 * math.cos(a * 8.5)) ** 5
            fade = math.exp(-max(0, v.z - APSE_LEDGE_Z - 0.4) / 5.2)
            data[i, :3] = np.array((0.49, 0.021, 0.043)) + pools * fade * np.array((0.69, 0.215, 0.16))
    write_wash(apse, data)


def night_rig(scene):
    """Session-only neutral, architectural and practical lights."""
    info = json.loads(INFO_PATH.read_text())
    base_c = bpy.data.collections.new('festa-base')
    scene.collection.children.link(base_c)
    evening = bpy.data.collections['Luci serali']
    base_lamps = []
    for o in evening.objects:
        if o.type != 'LIGHT':
            continue
        if o.location.z < 7.0 and o.location.x < 50.0:
            o.data.color = (1.0, 0.80, 0.66)
            o.data.energy *= 0.4
        else:
            base_lamps.append(o)
    # base set: everyday warm lamps stay, a touch warmer and stronger
    for o in base_lamps:
        o.data.energy *= 1.5
        o.data.shadow_soft_size = max(o.data.shadow_soft_size, 0.6)
    cool = PALETTE['ghiaccio']
    tower = _light('festa | campanile', 'AREA', (58.0, 2.0, 46.0), cool, 4200.0, base_c,
                   shape='DISK', size=6.0, spread=math.radians(50))
    _aim(tower, Vector((85.0, 40.5, 52.0)) - Vector((58.0, 2.0, 46.0)))
    tower2 = _light('festa | campanile alto', 'AREA', (66.0, 16.0, 62.0), cool, 1300.0, base_c,
                    shape='DISK', size=4.0, spread=math.radians(45))
    _aim(tower2, Vector((85.0, 40.5, 64.0)) - Vector((66.0, 16.0, 62.0)))
    dome = _light('festa | cupola', 'AREA', (62.0, -26.0, 66.0), cool, 1500.0, base_c,
                  shape='DISK', size=6.0, spread=math.radians(34))
    _aim(dome, Vector((70.0, 13.0, 54.0)) - Vector((62.0, -26.0, 66.0)))
    # the tree's glow on the square and the facades around it
    t = info['tree']
    tx, ty, tz = t['base']
    for k in range(5):
        a = k * 2 * math.pi / 5 + 0.3
        for hz, e in ((2.2, 38.0), (6.5, 26.0)):
            _light(f'festa | albero {k} {hz}', 'POINT',
                   (tx + 2.7 * math.cos(a), ty + 2.7 * math.sin(a), tz + hz), TREE['body'], e, base_c,
                   shadow_soft_size=0.8)
    # reindeer and sleigh: warm glow on the terrace
    r = info['reindeer']
    sx, sy, sz = r['sleigh']
    for k, (x, y, z) in enumerate(r['reindeer'][::2]):
        _light(f'festa | renne {k}', 'POINT', (x, y - 1.6, z + 2.0), REINDEER['colour'], 60.0, base_c,
               shadow_soft_size=0.6)
    _light('festa | slitta', 'POINT', (sx, sy + 1.2, sz + 1.4), (1.0, 0.55, 0.4), 45.0, base_c, shadow_soft_size=0.6)
    # warm pier lamps on the arcade face
    for k, (x, y, z) in enumerate(info['piers']):
        _light(f'festa | pilastro {k}', 'POINT', (x, y - 0.4, z), PIER, 22.0, base_c, shadow_soft_size=0.3)
    # the blue "moon" arch under the church bastion (static projection, f_043)
    for o in evening.objects:
        if o.type == 'LIGHT' and o.location.z < 7.0 and 50.0 <= o.location.x < 60.0:
            o.data.color = PALETTE['blu']
            o.data.energy *= 2.2
    return list(base_c.objects), {'base_lamps': len(base_lamps), 'mask': WASH_ATTRIBUTE}
