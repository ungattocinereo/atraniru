"""Style direction C ("Creta", soft clay diorama at golden hour) for the whole town.

Called from prepare.py (geometry and colour) and bake.py (light rig). The recipe
comes from docs/concepts/refs/atrani-blender-v2/style/ (STYLE.md, directions.py,
restyle.py: the art-direction spike that proved C on a fragment); this module
applies it to every object of the working copy, inside the web budgets.

prepare.py calls, in this order:
  geography(src_coll)          real-geography fixes (breakwater, Dragone channel, low
                               groynes, west car park, boats, no static cars on SS163)
  restyle_geometry(src_coll)   houses: detail cleanup, bigger shutters/glass, rounded
                               shells, continuous roof terraces and lamp bulbs
  recolour_majolica()          before the albedo bake (the dome pattern stays baked)
  colourise(objs, src_coll)    after the albedo bake: `albedo` from the C palette
  relief_colours(relief)       after the relief is decimated (per-vertex colour)
  terraces(relief, kd)         contour walls + toy lemon trees (terrain group)
bake.py calls day_rig(scene, sun) for the day bake.

Colours are sRGB hex; everything is mixed in linear and written to the byte
`albedo` corner attribute through its linear `color` accessor.
"""
import colorsys
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

RNG = random.Random(1837)

# --- the recipe -------------------------------------------------------------

WALLS = {
    'white': ['#F7EBD9', '#F4E4CF', '#FAF0E2'],
    'pink': ['#F0B3A2', '#EBA796'],
    'peach': ['#F5C299'],
    'yellow': ['#F4D290', '#F6DCA6'],
}
PROMOTE = (0.16, ['peach', 'pink', 'yellow'])   # share of white houses given a pastel
JITTER = 0.03
HOUSE = {
    'trim_delete_below': 0.6,         # m2: frames, sills, small cornices go
    'shutter_scale': 1.3, 'shutter_tall': 1.1, 'glass_scale': 1.15,
    'parapet_width': 0.28, 'parapet_height': 0.46, 'cap_min_area': 6.0,
    'cap_colours': ['#E07E5E', '#F6E8D6', '#E07E5E'],
    'roof_flat': '#ECD6B8',
    'shutters': ['#5FA582', '#6E95AD'], 'shutter_alt_p': 0.2,
    'glass': '#4A5A6E',
}
# Bevel by distance tier (economy plan): (max distance from the focus, offset m,
# segments, profile). Tier 0 (STYLE.md's full 3-segment
# pillow) only for the sea-facing first row (y < FRONT_Y) within HERO_D of the focus;
# the rest of the first rows within TIER_FRONT_D get tier 1 whatever their distance.
TIERS = [(0.0, 1.1, 3, 0.7), (150.0, 1.1, 2, 0.7), (280.0, 0.8, 1, 0.5), (1e9, 0.6, 1, 0.5)]
FRONT_Y, TIER_FRONT_D, HERO_D = 25.0, 260.0, 100.0
BEVEL_ANGLE = math.radians(28)
LANDMARKS = {'tower_xy': 1.12, 'tower_z': 1.25, 'dome': (1.25, 1.30), 'dome_small': (1.15, 1.15),
             'church_wall': '#F8ECDF', 'church_trim': '#E08A62', 'church_accent': '#EDBCA4',
             'majolica': ['#3E7D5C', '#EBC66A', '#72B482']}
GENERIC = {
    'white': '#F7ECDF', 'cream': '#F3DFC1', 'stone': '#DCCBB3', 'stone_dark': '#AD9B85',
    'dark': '#5A5866', 'green_dark': '#4E8A62', 'veg': '#8FBC6C', 'blue': '#6C93AE',
    'terracotta': '#DE7C5C', 'red': '#DC6A54', 'ochre': '#EDB06A', 'yellow': '#F1CF8A',
    'pink': '#ECAE9E', 'asphalt': '#77707C', 'sand': '#7A6A63', 'arcade': '#D6C2A3',
    'rock_shore': '#E2D4BF', 'roof_tile': '#DE7C5C',
}
GENERIC_K = 0.8
PROPS = {'stripe_sectors': 6, 'sunbed': '#F7ECDF',
         'umbrella_stripes': [('#F7ECDF', '#E07E5E'), ('#F7ECDF', '#6FADA4'), ('#F7ECDF', '#EDBD5E')]}
TERRAIN = {
    'rock': '#E9D4B4', 'rock_dark': '#D2B999', 'greens': ['#9AC474', '#8CBB6B', '#A3C97C'],
    'high': '#AFC98E', 'band': 8.0, 'rock_nz': 0.62, 'sand': '#7E6E66', 'lane': '#DCCBB3',
    'wall': '#EEDFC6', 'leaf': ['#62A05C', '#6EAA64', '#579452'], 'cypress': '#4F8656',
    'lemon_leaf': ['#5E9E5A', '#6AA864'], 'lemon': '#F2C14E',
}
# Terraces on the decimated relief: contour every dz metres (dz grows with the
# distance from the focus), kept on moderate slopes away from anything built.
TERRACE = {'dz_near': 7.0, 'dz_far': 12.0, 'near': 330.0, 'nz': (0.62, 0.97), 'clear': 9.0,
           'z_from': 14.0, 'wall_h': 1.4, 'wall_t': 1.0, 'chain': 3,
           'tree_every': 15.0, 'tree_near': 300.0, 'tree_back': 2.4, 'tree_r': (1.7, 2.3)}
# Day light rig of C, brightened a little (see the report): low golden sun from the
# WSW, warm horizon, lilac-blue zenith fill. EXPOSURE folds STYLE.md's +0.15 EV view
# exposure into the light (the browser shows albedo x light with no exposure).
DAY = {'sun_from': (245.0, 30.0), 'sun_energy': 3.7, 'sun_colour': '#FFCE98', 'sun_angle': 14.0,
       'sky_zenith': '#93ACDC', 'sky_horizon': '#F6D6BA', 'sky_ground': '#BFA68E',
       'sky_strength': 1.15, 'exposure': 0.2}

SHELL, GLASS, SHUTTER, IRON, TRIM, TERRA, CAP, TERRACE = range(8)


# --- colour utilities -------------------------------------------------------

def lin(h):
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float64), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def hsv(c):
    return colorsys.rgb_to_hsv(*to_srgb(c))


def category(c):
    """Palette category of an original colour (linear RGB)."""
    h, s, v = hsv(c)
    if v < 0.24 and s < 0.45:
        return 'dark'
    if 0.17 < h < 0.5 and s > 0.25:
        return 'green_dark' if v < 0.42 else 'veg'
    if 0.5 <= h < 0.75 and s > 0.22:
        return 'blue'
    if (h < 0.06 or h > 0.93) and s > 0.5:
        return 'terracotta' if v < 0.62 else 'red'
    if 0.06 <= h < 0.115 and s > 0.45:
        return 'ochre'
    if 0.115 <= h < 0.17 and s > 0.3:
        return 'yellow'
    if (h < 0.1 or h > 0.9) and s > 0.13:
        return 'pink'
    if 0.1 <= h < 0.17 and s > 0.16:
        return 'cream'
    if v > 0.8:
        return 'white'
    if v > 0.5:
        return 'stone'
    return 'stone_dark'


def mapped(c, k=GENERIC_K):
    return np.asarray(c) * (1 - k) + lin(GENERIC[category(c)]) * k


def jitter(c, amt=JITTER):
    return np.clip(np.asarray(c) * (1.0 + RNG.uniform(-amt, amt)), 0, 1)


def corner_colours(me, name):
    """(n_loops, 3) linear colours of a colour attribute (any domain), or None."""
    a = me.color_attributes.get(name)
    if a is None:
        return None
    n = len(a.data)
    buf = np.empty(n * 4, dtype=np.float32)
    a.data.foreach_get('color', buf)
    buf = buf.reshape(-1, 4)[:, :3]
    if a.domain == 'POINT':
        lv = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get('vertex_index', lv)
        buf = buf[lv]
    return buf


def write_albedo(me, cols):
    ca = me.color_attributes['albedo']
    out = np.ones((len(me.loops), 4), dtype=np.float32)
    out[:, :3] = np.clip(cols, 0, 1)
    ca.data.foreach_set('color', out.ravel())


def set_pigment(me, face_cols):
    """Final colours for new objects: corner `Pigmento` per face (linear)."""
    a = me.color_attributes.new('Pigmento', 'FLOAT_COLOR', 'CORNER')
    cols = np.ones((len(me.loops), 4), dtype=np.float32)
    for p, c in zip(me.polygons, face_cols):
        cols[p.loop_start:p.loop_start + p.loop_total, :3] = c
    a.data.foreach_set('color', cols.ravel())


def new_object(name, verts, faces, face_cols, material, coll=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    set_pigment(me, face_cols)
    me.materials.append(bpy.data.materials[material])
    o = bpy.data.objects.new(name, me)
    (coll or bpy.context.scene.collection).objects.link(o)
    o['style_final'] = True      # colourise copies Pigmento as it is
    return o


# --- mesh utilities -----------------------------------------------------------

def face_islands(bm):
    bm.faces.ensure_lookup_table()
    seen, out = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        st, comp = [f], []
        seen.add(f.index)
        while st:
            x = st.pop()
            comp.append(x)
            for v in x.verts:
                for g in v.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        st.append(g)
        out.append(comp)
    return out


def scale_faces(faces, s, sz=None):
    vs = {v for f in faces for v in f.verts}
    pivot = sum((v.co for v in vs), Vector()) / len(vs)
    sz = s if sz is None else sz
    for v in vs:
        d = v.co - pivot
        v.co = pivot + Vector((d.x * s, d.y * s, d.z * sz))


def offset_polygon(pts, d):
    n = len(pts)
    area = sum(pts[i].x * pts[(i + 1) % n].y - pts[(i + 1) % n].x * pts[i].y for i in range(n))
    sgn = 1.0 if area > 0 else -1.0
    out = []
    for i in range(n):
        p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % n]
        e0, e1 = (p1 - p0).to_2d(), (p2 - p1).to_2d()
        if e0.length < 1e-6 or e1.length < 1e-6:
            out.append(p1.copy())
            continue
        e0.normalize()
        e1.normalize()
        n0, n1 = Vector((e0.y, -e0.x)) * sgn, Vector((e1.y, -e1.x)) * sgn
        b = n0 + n1
        if b.length < 1e-4:
            b = n0
        b.normalize()
        m = b * (d / max(0.35, b.dot(n0)))
        out.append(Vector((p1.x + m.x, p1.y + m.y, p1.z)))
    return out


def tri_count(objs):
    return sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons)


def point_in_poly(x, y, poly):
    inside = False
    n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]
        x1, y1 = poly[(i + 1) % n]
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
            inside = not inside
    return inside


def polyline_dist(p, line):
    """Distance from 2D point p to a polyline and the normalised arc position there."""
    best, s_best, acc = 1e18, 0.0, 0.0
    total = sum(math.dist(line[i], line[i + 1]) for i in range(len(line) - 1))
    for i in range(len(line) - 1):
        a, b = np.array(line[i]), np.array(line[i + 1])
        ab = b - a
        L = float(np.linalg.norm(ab))
        t = float(np.clip(np.dot(np.array(p) - a, ab) / (L * L), 0, 1))
        d = float(np.linalg.norm(np.array(p) - (a + t * ab)))
        if d < best:
            best, s_best = d, (acc + t * L) / total
        acc += L
    return best, s_best


# --- 1. houses ------------------------------------------------------------------

def classify_part(me, faces, pig, is_shell):
    if is_shell:
        return SHELL
    names = [me.materials[f.material_index].name[:5] if me.materials else '' for f in faces]
    top = max(set(names), key=names.count)
    if top == 'Vetri':
        return GLASS
    if top == 'Coppi':
        return TERRA
    if pig is None:
        return TRIM
    h, s, v = hsv(np.mean([f.loops[0][pig][:3] for f in faces], axis=0))
    if 0.2 < h < 0.55 and v < 0.45:
        return SHUTTER
    if (h < 0.08 or h > 0.95) and s > 0.55:
        return TERRA
    if v < 0.25:
        return IRON
    return TRIM


def house_family(col):
    h, s, v = hsv(col)
    if s < 0.13:
        fam = 'white'
    elif h < 0.065 or h > 0.9:
        fam = 'pink'
    elif h < 0.11:
        fam = 'peach'
    else:
        fam = 'yellow'
    if fam == 'white' and RNG.random() < PROMOTE[0]:
        fam = RNG.choice(PROMOTE[1])
    return fam


def terrace_patches(shell):
    """Collect level, edge-connected roof triangles without crossing a step."""
    remaining = {f for f in shell if f.normal.z > 0.995 and
                 max(v.co.z for v in f.verts) - min(v.co.z for v in f.verts) < 0.06}
    for seed in shell:
        if seed not in remaining:
            continue
        remaining.remove(seed)
        patch = {seed}
        pending = [seed]
        height = seed.verts[0].co.z
        while pending:
            face = pending.pop()
            for edge in face.edges:
                for other in edge.link_faces:
                    if other in remaining and all(abs(v.co.z - height) < 0.06 for v in other.verts):
                        remaining.remove(other)
                        patch.add(other)
                        pending.append(other)
        if sum(f.calc_area() for f in patch) >= HOUSE['cap_min_area']:
            yield seed, patch


def terrace_perimeter(patch):
    """Use the boundary half-edges, excluding internal source triangulation."""
    outgoing = {}
    for f in patch:
        for loop in f.loops:
            if sum(other in patch for other in loop.edge.link_faces) != 1:
                continue
            if loop.vert in outgoing:
                return []
            outgoing[loop.vert] = loop
    if not outgoing:
        return []
    first = min(outgoing, key=lambda v: (v.co.x, v.co.y, v.co.z))
    vertex = first
    ring = []
    while vertex in outgoing:
        loop = outgoing.pop(vertex)
        ring.append(vertex.co.copy())
        vertex = loop.link_loop_next.vert
    if outgoing or vertex != first or len(ring) < 3:
        return []
    return ring


def planar_turn(a, b, c):
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)


def ring_crosses(ring):
    for i, a in enumerate(ring):
        b = ring[(i + 1) % len(ring)]
        for j in range(i + 2, len(ring) - int(i == 0)):
            c, d = ring[j], ring[(j + 1) % len(ring)]
            if planar_turn(a, b, c) * planar_turn(a, b, d) < -1e-9 and \
               planar_turn(c, d, a) * planar_turn(c, d, b) < -1e-9:
                return True
    return False


def parapet_inset(ring, widths):
    polygon = [(v.x, v.y) for v in ring]
    for width in widths:
        inner = offset_polygon(ring, -width)
        if ring_crosses(inner) or not all(point_in_poly(v.x, v.y, polygon) for v in inner):
            continue
        if all((inner[(i + 1) % len(ring)] - v).dot(ring[(i + 1) % len(ring)] - ring[i]) > 0
               for i, v in enumerate(inner)):
            return inner
    return []


def make_parapet(bm, ring, inner, material, cls_layer):
    height = HOUSE['parapet_height']
    outside_top = [bm.verts.new((v.x, v.y, v.z + height)) for v in ring]
    outside_low = [bm.verts.new((v.x, v.y, v.z - 0.04)) for v in ring]
    inside_top = [bm.verts.new((v.x, v.y, v.z + height)) for v in inner]
    inside_low = [bm.verts.new((v.x, v.y, v.z - 0.04)) for v in inner]
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        for vertices in ((outside_low[i], outside_low[j], outside_top[j], outside_top[i]),
                         (outside_top[i], outside_top[j], inside_top[j], inside_top[i]),
                         (inside_top[i], inside_top[j], inside_low[j], inside_low[i])):
            face = bm.faces.new(vertices)
            face[cls_layer] = CAP
            face.material_index = material


def roof_fixtures(bm, shell, parts):
    """Find generic planters, parasols and blank cuboids seated on the roofs."""
    bm.verts.index_update()
    ground = BVHTree.FromPolygons([v.co for v in bm.verts], [[v.index for v in f.verts] for f in shell])
    fixtures = []
    for part in parts:
        coords = np.array([v.co[:] for v in {v for f in part for v in f.verts}])
        low, high = coords.min(0), coords.max(0)
        center = (low + high) / 2
        size = high - low
        hit, normal, _, _ = ground.ray_cast(Vector((center[0], center[1], high[2] + .08)),
                                          Vector((0, 0, -1)), size[2] + 2.1)
        if hit is not None and normal.z > 0.95 and -.16 < low[2] - hit.z < 1.95:
            fixtures.append((part, center, size))
    discarded = set()
    for part, center, size in fixtures:
        narrow_stem = len(part) == 10 and max(size[:2]) < .22 and 1.8 < size[2] < 2.6
        dome_plant = len(part) == 35 and max(size[:2]) < 1.65
        large_blank = (len(part) in (6, 10, 12) and min(size[:2]) > 2.4 and
                       1.5 < size[2] < 3.5)
        low_canopy = (len(part) == 50 and 3.3 < min(size[:2]) <= max(size[:2]) < 5.2
                      and .55 < size[2] < 1.25)
        if narrow_stem or dome_plant or large_blank or low_canopy:
            discarded.update(part)
        if narrow_stem or dome_plant:
            for other, pos, other_size in fixtures:
                if np.linalg.norm(pos[:2] - center[:2]) > .38:
                    continue
                if narrow_stem and len(other) == 16 and 2 < min(other_size[:2]) < 4:
                    discarded.update(other)
                if dome_plant and len(other) == 12 and max(other_size[:2]) < 1.2 and pos[2] < center[2]:
                    discarded.update(other)
    return discarded


def tier_of(o, focus):
    a = np.array([v.co[:] for v in o.data.vertices])
    c = (a.min(0) + a.max(0)) / 2
    d = math.dist(c[:2], focus)
    if a[:, 1].min() < FRONT_Y and d < HERO_D:
        return 0
    if a[:, 1].min() < FRONT_Y and d < TIER_FRONT_D:
        return 1
    return next(i for i, t in enumerate(TIERS) if i and d <= t[0])


def restyle_house(o, tier, stats):
    _, bev, seg, prof = TIERS[tier]
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    pig = bm.loops.layers.float_color.get('Pigmento')
    cls_layer = bm.faces.layers.int.get('style_cls') or bm.faces.layers.int.new('style_cls')
    parts = face_islands(bm)
    parts.sort(key=lambda c: -sum(f.calc_area() for f in c))
    shell = parts[0]
    walls = [f for f in shell if f.normal.z < 0.5]
    shell_col = np.mean([f.loops[0][pig][:3] for f in walls], axis=0) if (pig and walls) else np.ones(3)
    o['style_family'] = house_family(shell_col)
    o['style_variant'] = RNG.random()
    fixtures = roof_fixtures(bm, shell, parts[1:])
    stats['deleted_fixture_faces'] = stats.get('deleted_fixture_faces', 0) + len(fixtures)
    kill = list(fixtures)
    for i, part in enumerate(parts):
        c = classify_part(me, part, pig, i == 0)
        for f in part:
            f[cls_layer] = c
        if c == IRON:
            kill += part
        elif c == TRIM and sum(f.calc_area() for f in part) < HOUSE['trim_delete_below']:
            kill += part
        elif c == SHUTTER:
            scale_faces(part, HOUSE['shutter_scale'], HOUSE['shutter_scale'] * HOUSE['shutter_tall'])
        elif c == GLASS:
            scale_faces(part, HOUSE['glass_scale'])
    stats['deleted_detail_faces'] = stats.get('deleted_detail_faces', 0) + len(kill)
    if kill:
        bmesh.ops.delete(bm, geom=list(set(kill)), context='FACES')
    bm.faces.ensure_lookup_table()
    shell = [f for f in bm.faces if f[cls_layer] == SHELL]
    edges = set()
    for f in shell:
        for e in f.edges:
            if (len(e.link_faces) == 2 and e.calc_face_angle(0) > BEVEL_ANGLE
                    and max(v.co.z for v in e.verts) > 0.6):
                edges.add(e)
    if edges:
        res = bmesh.ops.bevel(bm, geom=list(edges), offset=bev, offset_type='OFFSET', segments=seg,
                              profile=prof, affect='EDGES', clamp_overlap=True,
                              miter_outer='ARC' if seg > 1 else 'SHARP')
        for f in res['faces']:
            f.smooth = True
    bm.normal_update()
    shell = [f for f in bm.faces if f[cls_layer] == SHELL]
    for seed, patch in list(terrace_patches(shell)):
        for face in patch:
            face[cls_layer] = TERRACE
        ring = terrace_perimeter(patch)
        outer = parapet_inset(ring, (0.06,)) if ring else []
        inner = parapet_inset(outer, (HOUSE['parapet_width'], 0.16, 0.08)) if outer else []
        if inner:
            make_parapet(bm, outer, inner, seed.material_index, cls_layer)
            stats['parapets'] = stats.get('parapets', 0) + 1
        else:
            stats['plain_terraces'] = stats.get('plain_terraces', 0) + 1
    bm.to_mesh(me)
    bm.free()
    me.update()


def colour_house(o, me, base):
    fam = o.get('style_family', 'white')
    var = o.get('style_variant', 0.5)
    fams = WALLS[fam]
    wall = jitter(lin(fams[int(var * len(fams)) % len(fams)]))
    cap = lin(HOUSE['cap_colours'][int(var * 997) % len(HOUSE['cap_colours'])])
    shut = lin(HOUSE['shutters'][1 if RNG.random() < HOUSE['shutter_alt_p'] else 0])
    trim = np.clip(wall * 1.12, 0, 1)
    roof = lin(HOUSE['roof_flat'])
    cls = np.zeros(len(me.polygons), dtype=np.int32)
    me.attributes['style_cls'].data.foreach_get('value', cls)
    nz = np.empty(len(me.polygons) * 3)
    me.polygons.foreach_get('normal', nz)
    nz = nz.reshape(-1, 3)[:, 2]
    names = [m.name if m else '' for m in me.materials]
    mi = np.zeros(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get('material_index', mi)
    cols = np.zeros((len(me.loops), 3))
    for p in me.polygons:
        c = cls[p.index]
        if names and names[mi[p.index]].startswith('Vetri'):
            col = lin(HOUSE['glass'])
        elif c == SHELL:
            col = roof if nz[p.index] > 0.7 else wall
        elif c == TERRACE:
            col = cap
        elif c == CAP:
            col = trim if nz[p.index] > 0.7 else wall
        elif c == GLASS:
            col = lin(HOUSE['glass'])
        elif c == SHUTTER:
            col = shut
        elif c == TERRA:
            col = lin(GENERIC['terracotta'])
        else:
            col = trim
        cols[p.loop_start:p.loop_start + p.loop_total] = col
    return cols


def simplify_lamps(objs):
    """Bulbs of the waterfront strings: 80-tri spheres -> 8-tri octahedra."""
    n = 0
    for o in objs:
        me = o.data
        a = np.array([v.co[:] for v in me.vertices])
        c = (a.min(0) + a.max(0)) / 2
        r = float(np.ptp(a, axis=0).max()) / 2
        bm = bmesh.new()
        vs = [bm.verts.new(c + np.array(d) * r) for d in
              ((1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
        for i in range(4):
            bm.faces.new((vs[i], vs[(i + 1) % 4], vs[4]))
            bm.faces.new((vs[(i + 1) % 4], vs[i], vs[5]))
        bm.to_mesh(me)
        bm.free()
        n += 1
    return n


def restyle_geometry(src_coll, focus):
    """Houses (by tier) and lamp bulbs. Returns statistics for the report."""
    stats = {}
    houses = [o for o in bpy.data.objects if o.type == 'MESH' and
              o.name.startswith('Edificio OSM')]
    before = tri_count(houses)
    tiers = [0] * len(TIERS)
    for o in houses:
        t = tier_of(o, focus)
        tiers[t] += 1
        restyle_house(o, t, stats)
    stats['houses'] = {'count': len(houses), 'tiers': tiers, 'tris_before': before, 'tris_after': tri_count(houses)}
    bulbs = [o for o in bpy.data.objects if o.type == 'MESH' and src_coll.get(o.name) == 'Luminarie']
    b0 = tri_count(bulbs)
    simplify_lamps(bulbs)
    stats['bulbs'] = {'count': len(bulbs), 'tris_before': b0, 'tris_after': tri_count(bulbs)}
    return stats


def scale_obj_about(o, pivot, sxy, sz):
    a = np.array([v.co[:] for v in o.data.vertices])
    p = np.array(pivot)
    a = p + (a - p) * np.array([sxy, sxy, sz])
    o.data.vertices.foreach_set('co', a.astype(np.float32).ravel())
    o.data.update()


def base_pivot(o):
    a = np.array([v.co[:] for v in o.data.vertices])
    return ((a[:, 0].min() + a[:, 0].max()) / 2, (a[:, 1].min() + a[:, 1].max()) / 2, a[:, 2].min())


# --- 2. geography -----------------------------------------------------------------

# Blender XY, from OSM (docs/concepts/atrani-osm-extract.json) through the transform of
# ref-geography-life.md section 1.
BREAKWATER = [(36.0, -155.0), (25.0, -159.5), (9.0, -163.0), (-7.0, -168.5), (-21.0, -174.0),
              (-34.0, -175.5), (-45.0, -177.0), (-52.0, -180.0)]          # way 481581092 centre line
MOORINGS = [(14.0, -146.5), (-6.0, -152.5), (-28.0, -160.0)]              # behind it, shore side
DRAGONE = [(-19.5, -34.3), (-10.0, -52.0), (0.1, -71.4), (3.5, -77.0)]    # way 231024372, to the surf
CAR_PARK = [(-22.0, -36.5), (-43.5, -44.5), (-50.7, -47.5), (-52.1, -43.6), (-52.7, -31.0),
            (-43.4, -24.6), (-39.6, -21.0), (-41.8, -16.4), (-32.6, -10.6), (-31.2, -7.8),
            (-28.0, -6.9), (-23.0, -5.5), (-22.0, -18.0)]                  # way 121670237, west part
CAR_PARK_Z = 2.8
WEST_BEACH = [(-43.5, -49.6), (-48.3, -52.8), (-50.1, -60.6), (-50.2, -84.0), (-43.2, -99.6),
              (-24.9, -99.8), (-19.8, -93.9), (-8.7, -81.2), (-2.1, -69.1), (-11.8, -31.0),
              (-19.5, -34.3), (-43.5, -44.5)]                              # way 147039299, west half
SS163 = [(-76.4, -94.8), (-58.0, -26.9), (-42.4, -8.9), (-30.0, -4.0), (33.0, 9.9), (40.0, 7.5),
         (55.8, -6.7), (65.5, -10.7), (80.3, -8.3), (96.4, 0.0), (101.7, 22.6), (102.0, 34.7),
         (98.6, 72.0), (93.7, 95.2), (98.4, 111.7)]
CAR_COLOURS = ['#F7ECDF', '#E07E5E', '#6E95AD', '#EDBD5E', '#93BE6E', '#ECAE9E', '#C9C6C9', '#F7ECDF']


def loose_part_faces(me):
    bm = bmesh.new()
    bm.from_mesh(me)
    out = [[f.index for f in isl] for isl in face_islands(bm)]
    bm.free()
    return out


def delete_faces(o, faces):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in faces], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(o.data)
    bm.free()


def boulder(cx, cy, cz, r, squash, rng):
    """20-tri jittered icosahedron."""
    t = (1 + 5 ** 0.5) / 2
    base = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
            (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    faces = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2),
             (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5),
             (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    rot = Matrix.Rotation(rng.uniform(0, 6.28), 3, 'Z') @ Matrix.Rotation(rng.uniform(-0.4, 0.4), 3, 'X')
    verts = []
    for v in base:
        p = rot @ (Vector(v).normalized() * r * rng.uniform(0.82, 1.12))
        verts.append((cx + p.x * 1.15, cy + p.y, cz + p.z * squash))
    return verts, faces


def build_breakwater(coll):
    """Detached shore-parallel rubble breakwater (OSM way 481581092, seen in IMG_1470/1471)."""
    rng = random.Random(481581092)
    verts, faces, cols = [], [], []
    pts = []
    for i in range(len(BREAKWATER) - 1):
        a, b = np.array(BREAKWATER[i]), np.array(BREAKWATER[i + 1])
        n = max(1, int(np.linalg.norm(b - a) / 2.4))
        for k in range(n):
            pts.append((a + (b - a) * (k + rng.random() * 0.5) / n, b - a))
    for p, d in pts:
        d = d / np.linalg.norm(d)
        side = np.array([-d[1], d[0]])
        for off in (-1.6, 1.6) if rng.random() < 0.8 else (-2.2, 0.0, 2.2):
            q = p + side * (off + rng.uniform(-0.5, 0.5))
            r = rng.uniform(1.3, 2.1)
            v, f = boulder(q[0], q[1], rng.uniform(-0.1, 0.45), r, 0.72, rng)
            k = len(verts)
            verts += v
            faces += [tuple(k + i for i in ff) for ff in f]
            c = lin(GENERIC['rock_shore']) * rng.uniform(0.88, 1.06)
            cols += [c] * len(f)
    return new_object('Frangiflutti | scogliera al largo', verts, faces, cols, 'Pietra, sabbia e selciato', coll)


def lower_groynes(o):
    a = np.array([v.co[:] for v in o.data.vertices])
    hi = a[:, 2] > 0.5
    a[hi, 2] = 0.5 + (a[hi, 2] - 0.5) * 0.42
    o.data.vertices.foreach_set('co', a.astype(np.float32).ravel())
    o.data.update()
    return float(a[:, 2].max())


def bed_z(s):
    return 1.80 * (1 - s * s) + 0.03


def carve_channel(objs):
    """Dragone: a shallow stream bed across the sand from the culvert mouth to the surf.
    Inside 2.2 m of the line the ground goes to the bed; out to 7 m the old sea inlet
    (ground below the banks) is filled to bank height."""
    n = 0
    path = [tuple(p) for p in dragone_path(1.0)[0]]
    for o in objs:
        a = np.array([v.co[:] for v in o.data.vertices])
        box = (a[:, 0] > -30) & (a[:, 0] < 12) & (a[:, 1] > -85) & (a[:, 1] < -28)
        for i in np.nonzero(box)[0]:
            d, s = polyline_dist(a[i, :2], path)
            if d > 7.0:
                continue
            bed = bed_z(s)
            if d < 2.2:
                a[i, 2] = bed
                n += 1
            else:
                bank = bed + 0.35 * min(1.0, (d - 2.2) / 1.6)
                if a[i, 2] < bank:
                    a[i, 2] = bank
                    n += 1
        o.data.vertices.foreach_set('co', a.astype(np.float32).ravel())
        o.data.update()
    return n


def mouth_shoreline(x):
    """Smooth local contour through the surveyed beach between the two groynes."""
    # Blender metres. The west and east ends tie into the original dry rim.
    anchors = ((-19, -91.7), (-15, -87.9), (-11, -84.0), (-7, -81.5), (-3, -78.3),
               (0, -74.9), (3, -69.2), (6, -63.0), (10, -58.2), (14, -54.0))
    xs, ys = np.array(anchors).T
    i = int(np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2))
    span = xs[i + 1] - xs[i]
    t = (x - xs[i]) / span
    left, right = max(0, i - 1), min(len(xs) - 1, i + 2)
    a = (ys[i + 1] - ys[left]) / (xs[i + 1] - xs[left])
    b = (ys[right] - ys[i]) / (xs[right] - xs[i])
    return ((2 * t**3 - 3 * t**2 + 1) * ys[i] + (t**3 - 2 * t**2 + t) * a * span
            + (-2 * t**3 + 3 * t**2) * ys[i + 1] + (t**3 - t**2) * b * span)


def smooth_fraction(value):
    t = float(np.clip(value, 0, 1))
    return t * t * (3 - 2 * t)


MOUTH_PATCH = (-21.0, -99.0, 14.0, -46.0)


def cut_sand_patch(obj):
    """Cut out the old sand inside the replacement bounds, preserving the rim vertices."""
    x0, y0, x1, y1 = MOUTH_PATCH
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    for xy, normal in (((x0,0,0),(1,0,0)), ((x1,0,0),(1,0,0)),
                       ((0,y0,0),(0,1,0)), ((0,y1,0),(0,1,0))):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                               plane_co=xy, plane_no=normal, dist=1e-5)
    rim = set()
    for v in bm.verts:
        x, y, _ = v.co
        if y0 < y < y1 and min(abs(x-x0), abs(x-x1)) < 1e-4:
            rim.add((x0 if x < (x0+x1)/2 else x1, round(y,5)))
        if x0 < x < x1 and min(abs(y-y0), abs(y-y1)) < 1e-4:
            rim.add((round(x,5), y0 if y < (y0+y1)/2 else y1))
    inside = []
    for f in bm.faces:
        x, y, _ = f.calc_center_median()
        if x0 < x < x1 and y0 < y < y1:
            inside.append(f)
    bmesh.ops.delete(bm, geom=inside, context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(me)
    bm.free()
    return rim


def build_mouth_bank(coll, sand, relief):
    """Replace the stepped beach and tinted stream overlay with one shore surface."""
    from mathutils.geometry import delaunay_2d_cdt

    x0, y0, x1, y1 = MOUTH_PATCH
    supports = []
    for obj in (sand, relief):
        me = obj.data
        supports.append(BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons]))

    def original_z(x, y):
        origin = Vector((x, y, 30))
        down = Vector((0, 0, -1))
        sand_hit = supports[0].ray_cast(origin, down, 60)[0]
        if sand_hit is not None:
            return sand_hit.z
        relief_hit = supports[1].ray_cast(origin, down, 60)[0]
        return relief_hit.z if relief_hit is not None else -1.25

    def height(x, y):
        edge = min(x-x0, x1-x, y-y0, y1-y)
        dist = y - mouth_shoreline(x)
        old = original_z(x, y)
        surf = min(1.55, max(-1.25, .25 * dist))
        weight = smooth_fraction(edge / 2.0) * (1 - smooth_fraction((dist - 3.0) / 6.0))
        z = old + weight * (surf - old)

        # The former western inlet now grades into the surrounding beach on
        # both shoulders, leaving the open watercourse at the east.
        centre = np.interp(y, [-80,-76,-70,-67,-64,-61,-57,-54,-51],
                           [-9.2,-9.7,-10.1,-12,-14.2,-15.5,-16.5,-17.3,-18.7])
        side = abs(x-centre)
        fade = max(smooth_fraction((side-2.7)/2.5),
                   smooth_fraction((-79-y)/2.2), smooth_fraction((y+52)/4.0))
        fill = .58 + .045 * (y + 78) + .15 * smooth_fraction(side/4)
        if z < fill:
            z += (fill-z) * (1-fade) * smooth_fraction(edge/1.5)
        return z

    pts, sides, ts = dragone_path(.55)
    offsets = (-1.,-.79,-.58,-.28,0,.28,.58,.79,1.)
    rim = cut_sand_patch(sand)
    for ratio in offsets:
        x, y = stream_shore_crossing(pts, sides, ts, ratio)
        if x0 < x < x1:
            rim.add((float(x), y))
    rim.update((float(x), y) for y in (y0,y1) for x in np.linspace(x0,x1,27))
    rim.update((x, float(y)) for x in (x0,x1) for y in np.linspace(y0,y1,41))
    rim = (sorted((p for p in rim if p[1]==y0), key=lambda p:p[0]) +
           sorted((p for p in rim if p[0]==x1 and y0<p[1]<=y1), key=lambda p:p[1]) +
           sorted((p for p in rim if p[1]==y1 and p[0]<x1), key=lambda p:-p[0]) +
           sorted((p for p in rim if p[0]==x0 and y0<p[1]<y1), key=lambda p:-p[1]))
    points = list(rim)
    points.extend((float(x),float(y)) for x in np.arange(x0+1,x1,1.3) for y in np.arange(y0+1,y1,1.3))
    for x in np.arange(x0+1,x1-1,.64):
        t = mouth_shoreline(x)
        points.extend((x,t+d) for d in (-2.0,-.85,0,.85,2.2) if y0<t+d<y1)

    for pt, side, t in zip(pts,sides,ts):
        width = 1.27+.45*t
        for ratio in offsets:
            x,y = pt + side * (width*ratio)
            if x0<x<x1 and y0<y<y1:
                points.append((x,y))

    rings = [list(range(len(rim)))]
    vertices, _, polygons, *_ = delaunay_2d_cdt([Vector(p) for p in points], [], rings, 1, 1e-5)
    ground = [(x,y,height(x,y)) for x,y in vertices]
    dry, wet, edge, stream = (lin(c) for c in (GENERIC['sand'], '#615553', '#596B68', '#70918E'))
    lines = pts[1:] - pts[:-1]
    lens = np.einsum('ij,ij->i', lines, lines)
    colours = []
    for x,y,z in ground:
        dp = np.array([x,y])-pts[:-1]
        frac = np.clip(np.einsum('ij,ij->i',dp,lines)/lens,0,1)
        error = dp - lines * frac[:,None]
        squared = np.einsum('ij,ij->i',error,error)
        i = np.argmin(squared)
        t = ts[i] + (ts[i+1]-ts[i])*frac[i]
        ratio = math.sqrt(squared[i])/(1.27+.45*t)
        colours.append([float(np.interp(ratio,(0,.28,.58,.79,1),(stream[k],stream[k],edge[k],wet[k],dry[k])))
                        for k in range(3)])

    bank = new_object('Arenile e bagnasciuga | raccordo foce', ground, polygons, [dry]*len(polygons),
                      'Pietra, sabbia e selciato', coll)
    bank['style_final'] = True
    me = bank.data
    lv = np.empty(len(me.loops),dtype=np.int32)
    me.loops.foreach_get('vertex_index',lv)
    rgba = np.ones((len(lv),4),dtype=np.float32)
    rgba[:,:3] = np.array(colours)[lv]
    me.color_attributes['Pigmento'].data.foreach_set('color',rgba.ravel())
    for p in me.polygons:
        p.use_smooth = True

    # Keep the far terrain under the replacement, avoiding coplanar overlap
    # without introducing a cut into the terrain's coastal skirt.
    patch = BVHTree.FromPolygons(ground,polygons)
    for v in relief.data.vertices:
        x,y,z = v.co
        inset = min(x-x0,x1-x,y-y0,y1-y)
        if inset <= 0:
            continue
        hit = patch.ray_cast(Vector((x,y,40)),Vector((0,0,-1)),80)[0]
        if hit is not None:
            v.co.z = min(z,hit.z - .45*smooth_fraction(inset))
    relief.data.update()
    return bank


def dragone_path(step=1.0):
    """The Dragone's course (OSM way 231024372) with a gentle meander: points every `step`
    metres, offset sideways by a slow sine (amplitude 1.2 m, wavelength ~17 m) that fades
    out at the culvert mouth and at the surf. Returns (points, unit side vectors, s 0..1)."""
    pts = []
    for i in range(len(DRAGONE) - 1):
        a, b = np.array(DRAGONE[i]), np.array(DRAGONE[i + 1])
        n = max(1, int(np.linalg.norm(b - a) / step))
        pts += [a + (b - a) * k / n for k in range(n)]
    pts.append(np.array(DRAGONE[-1]))
    pts = np.array(pts)
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    acc = np.concatenate([[0.0], np.cumsum(seg)])
    total = acc[-1]
    side = []
    for i in range(len(pts)):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        d = d / np.linalg.norm(d)
        side.append(np.array([-d[1], d[0]]))
    side = np.array(side)
    fade = np.clip(acc / 7.0, 0, 1) * np.clip((total - acc) / 6.0, 0, 1)
    fade = fade * fade * (3 - 2 * fade)
    off = 1.2 * np.sin(2 * math.pi * acc / 17.0 + 0.6) * fade
    out = pts + side * off[:, None]
    # side vectors of the meandered line itself
    side2 = []
    for i in range(len(out)):
        d = out[min(i + 1, len(out) - 1)] - out[max(i - 1, 0)]
        d = d / np.linalg.norm(d)
        side2.append(np.array([-d[1], d[0]]))
    return out, np.array(side2), acc / total


def stream_shore_crossing(points, sides, progress, offset):
    edge = points + sides * (offset * (1.27 + .45 * progress))[:,None]
    level = MOUTH_PATCH[3]
    i = np.flatnonzero(edge[:,1] <= level)[0]
    a, b = edge[i-1:i+1]
    x = a[0] + (b[0]-a[0]) * ((level-a[1])/(b[1]-a[1]))
    return x, level


def build_stream(coll, ground):
    """Drape a small stream on the carved bed, with a narrow wet-sand edge.

    The banks use the beach mesh itself. Sampling within the carved bed keeps
    the strip clear of boulder faces, whose heights jump between ray hits.
    """
    pts, side, s = dragone_path(0.55)
    sand, wet, edge, water = (lin('#7A6A63'), lin('#615553'),
                              lin('#596B68'), lin('#70918E'))
    verts, faces, vcols = [], [], []
    offsets = (-1, -0.79, -0.58, -0.28, 0, 0.28, 0.58, 0.79, 1)
    colours = (sand, wet, edge, water, water, water, edge, wet, sand)
    rows = int(np.count_nonzero(pts[:,1] > MOUTH_PATCH[3]-0.01)) - 1
    for pt, cross, t in zip(pts[:rows], side[:rows], s[:rows]):
        half_width = 1.27 + 0.45 * t
        for factor, col in zip(offsets, colours):
            x, y = pt + cross * (half_width * factor)
            lift = .075 * smooth_fraction((y-MOUTH_PATCH[3])/1.25)
            verts.append((x, y, ground(x,y) + lift))
            vcols.append(col)
    for factor,col in zip(offsets,colours):
        x,y=stream_shore_crossing(pts,side,s,factor)
        verts.append((x,y,ground(x,y) + .006))
        vcols.append(col)
    n = len(offsets)
    for i in range(rows):
        for j in range(n - 1):
            k = i * n + j
            faces.append((k + n, k + n + 1, k + 1, k))
    o = new_object('Foce del Dragone | ruscello', verts, faces, [sand] * len(faces), 'Pietra, sabbia e selciato', coll)
    o['style_final'] = True
    me = o.data
    a = me.color_attributes['Pigmento']
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get('vertex_index', lv)
    c = np.ones((len(me.loops), 4), dtype=np.float32)
    c[:, :3] = np.array(vcols)[lv]
    a.data.foreach_set('color', c.ravel())
    return o


def prism(verts, faces, cols, poly, z0, z1, col, side_col=None):
    k = len(verts)
    n = len(poly)
    verts += [(x, y, z1) for x, y in poly] + [(x, y, z0) for x, y in poly]
    faces.append(tuple(range(k, k + n)))
    cols.append(col)
    for i in range(n):
        j = (i + 1) % n
        faces.append((k + n + i, k + n + j, k + j, k + i))
        cols.append(side_col if side_col is not None else col)


def ccw(poly):
    a = sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1]
            for i in range(len(poly)))
    return poly if a > 0 else poly[::-1]


def build_car_park(coll, cars_coll):
    """West beach car park: paved platform with bay lines and parked toy cars."""
    rng = random.Random(121670237)
    verts, faces, cols = [], [], []
    prism(verts, faces, cols, ccw(CAR_PARK), -0.5, CAR_PARK_Z, lin('#8E8782'), lin(GENERIC['stone']))
    # bays: two rows along the long axis of the platform
    axis = np.array([0.91, 0.41])
    side = np.array([-axis[1], axis[0]])
    origin = np.array([-47.0, -40.0])
    bays = []
    for row, off in enumerate((4.0, 15.0)):
        for i in range(13):
            c = origin + axis * (i * 2.6) + side * off
            for edge in (-1.3, 1.3):
                q = c + axis * edge
                if not point_in_poly(q[0] + side[0] * 2.5, q[1] + side[1] * 2.5, CAR_PARK) or \
                        not point_in_poly(q[0] - side[0] * 2.5, q[1] - side[1] * 2.5, CAR_PARK):
                    break
            else:
                bays.append((c, row))
                for edge in (-1.3, 1.3):
                    q = c + axis * edge
                    line = [q - side * 2.4 - axis * 0.07, q - side * 2.4 + axis * 0.07,
                            q + side * 2.4 + axis * 0.07, q + side * 2.4 - axis * 0.07]
                    k = len(verts)
                    verts += [(*p, CAR_PARK_Z + 0.02) for p in line]
                    faces.append((k, k + 1, k + 2, k + 3))
                    cols.append(lin('#F3ECE0'))
    park = new_object('Parcheggio ovest | piazzale', verts, faces, cols, 'Pietra, sabbia e selciato', coll)
    cv, cf, cc = [], [], []
    for c, row in bays:
        if rng.random() < 0.25:
            continue
        body = lin(rng.choice(CAR_COLOURS))
        ang = math.atan2(side[1], side[0])
        for (l, w, z0, z1, col, sh) in ((4.0, 1.75, 0.15, 0.95, body, 0.0), (2.2, 1.55, 0.95, 1.5, lin('#5B6B80'), -0.2)):
            pts = []
            for dl, dw in ((-l / 2, -w / 2), (l / 2, -w / 2), (l / 2, w / 2), (-l / 2, w / 2)):
                lx, ly = dl + sh, dw
                pts.append((c[0] + lx * math.cos(ang) - ly * math.sin(ang), c[1] + lx * math.sin(ang) + ly * math.cos(ang)))
            k0 = len(cf)
            prism(cv, cf, cc, ccw(pts), CAR_PARK_Z + z0, CAR_PARK_Z + z1, col, col * 0.92)
            del k0
    cars = new_object('Parcheggio ovest | auto', cv, cf, cc, 'Pietra, sabbia e selciato', cars_coll)
    return park, cars, len(bays)


def clamp_relief(relief, poly, zmax):
    a = np.array([v.co[:] for v in relief.data.vertices])
    xs = [p[0] for p in poly]
    ys = [p[1] for p in poly]
    n = 0
    for i in np.nonzero((a[:, 0] > min(xs) - 1) & (a[:, 0] < max(xs) + 1) &
                        (a[:, 1] > min(ys) - 1) & (a[:, 1] < max(ys) + 1) & (a[:, 2] > zmax))[0]:
        if point_in_poly(a[i, 0], a[i, 1], poly):
            a[i, 2] = zmax
            n += 1
    relief.data.vertices.foreach_set('co', a.astype(np.float32).ravel())
    relief.data.update()
    return n


def geography(src_coll, relief_name):
    """Real-geography corrections. Returns (new {object: source collection}, boat names, report)."""
    O = bpy.data.objects
    rep = {}
    new = {}
    spiaggia = bpy.data.collections['Spiaggia']
    vita = bpy.data.collections['Vita sul lungomare']
    # static cars on the SS163 carriageway (the browser drives traffic there)
    gone = []
    for o in list(O):
        if o.type == 'MESH' and (o.name.startswith('Town cars') or o.name == 'Delivery van'):
            gone.append(o.name)
            bpy.data.objects.remove(o, do_unlink=True)
    park = O['Parcheggio e automobili']
    me = park.data
    co = np.array([v.co[:] for v in me.vertices])
    drop = []
    n_deck = 0
    for faces in loose_part_faces(me):
        vs = sorted({v for f in faces for v in me.polygons[f].vertices})
        p = co[vs]
        ext = np.ptp(p, axis=0)
        c = (p.min(0) + p.max(0)) / 2
        if ext[:2].max() < 7.0 and ext[2] < 3.0 and p[:, 2].min() > 8.0 and \
                polyline_dist(c[:2], SS163)[0] < 5.0:
            drop += faces
            n_deck += 1
    if drop:
        delete_faces(park, drop)
    rep['removed_static_vehicles'] = {'objects': gone, 'parts_on_deck_from_Parcheggio': n_deck}
    # floating boats: three small boats moored behind the breakwater, the rest go
    moored = sorted(o.name for o in O if o.type == 'MESH' and o.name.startswith('Barca all’ormeggio'))
    keep = moored[:3]
    for n in moored[3:] + ['Barca a motore']:
        if n in O:
            bpy.data.objects.remove(O[n], do_unlink=True)
    rng = random.Random(7)
    for n, (x, y) in zip(keep, MOORINGS):
        o = O[n]
        loc = o.matrix_world.translation.copy()
        o.matrix_world = Matrix.Translation((x, y, loc.z)) @ Matrix.Rotation(rng.uniform(0.6, 1.1), 4, 'Z')
    # three beached boats join the `boats` group (object origin at their keel, so the
    # pipeline's per-boat scaling works); the browser leaves boats on the sand alone
    beached = []
    for i, n in enumerate(['Barca in secca | riva ovest', 'Barca in secca | riva ovest.001',
                           'Barca in secca | riva ovest.002']):
        o = O[n]
        a = np.array([v.co[:] for v in o.data.vertices])
        c = Vector(((a[:, 0].min() + a[:, 0].max()) / 2, (a[:, 1].min() + a[:, 1].max()) / 2, a[:, 2].min()))
        o.data.transform(Matrix.Translation(-c))
        o.matrix_world = Matrix.Translation(c)
        o.name = f'Barca in rimessaggio {i}'
        new[o.name] = 'Spiaggia'
        beached.append(o.name)
    rep['boats'] = {'afloat': {n: list(m) for n, m in zip(keep, MOORINGS)}, 'beached_in_group': beached,
                    'removed': moored[3:] + ['Barca a motore']}
    # groynes 1-2 m, the Dragone stream across the sand
    rep['groyne_crest_z'] = round(lower_groynes(O['Foce del Dragone e scogliere']), 2)
    relief = O[relief_name]
    rep['channel_vertices'] = carve_channel([O['Arenile e bagnasciuga'], relief])
    beach = O['Arenile e bagnasciuga']
    bank = build_mouth_bank(spiaggia, beach, relief)
    new[bank.name] = 'Spiaggia'
    rep['mouth_bank_faces'] = len(bank.data.polygons)
    gobjs = [beach, relief, bank]
    gv, gf = [], []
    for g in gobjs:
        k = len(gv)
        gv += [v.co[:] for v in g.data.vertices]
        gf += [tuple(k + i for i in p.vertices) for p in g.data.polygons]
    gbvh = BVHTree.FromPolygons(gv, gf)

    def ground(x, y):
        hit = gbvh.ray_cast(Vector((x, y, 60.0)), Vector((0, 0, -1)))
        return hit[0].z if hit[0] is not None else -0.40
    s = build_stream(spiaggia, ground)
    new[s.name] = 'Spiaggia'
    b = build_breakwater(spiaggia)
    new[b.name] = 'Spiaggia'
    rep['breakwater'] = {'centre_line': BREAKWATER, 'triangles': len(b.data.polygons)}
    p, cars, nb = build_car_park(spiaggia, vita)
    new[p.name] = 'Spiaggia'
    new[cars.name] = 'Vita sul lungomare'
    rep['car_park'] = {'polygon': CAR_PARK, 'z': CAR_PARK_Z, 'bays': nb, 'cars': len(cars.data.polygons) // 10,
                       'relief_clamped': clamp_relief(relief, CAR_PARK, CAR_PARK_Z - 0.1)}
    return new, keep + beached, rep


# --- 3. colour --------------------------------------------------------------------

def recolour_majolica():
    m = bpy.data.materials.get('Maiolica delle cupole')
    if not m:
        return
    ramp = next(n for n in m.node_tree.nodes if n.type == 'VALTORGB')
    h = LANDMARKS['majolica']
    for e, c in zip(ramp.color_ramp.elements, [h[0], h[0], h[1], h[2], h[0]]):
        e.color = (*lin(c), 1)


def colour_generic(o, me, base, church):
    names = [m.name if m else '' for m in me.materials]
    mi = np.zeros(len(me.polygons), dtype=np.int32)
    if len(me.polygons):
        me.polygons.foreach_get('material_index', mi)
    nz = np.empty(len(me.polygons) * 3)
    me.polygons.foreach_get('normal', nz)
    nz = nz.reshape(-1, 3)[:, 2]
    cols = base.copy()
    for p in me.polygons:
        name = names[mi[p.index]] if names else ''
        b = base[p.loop_start]
        if name.startswith('Maiolica'):
            continue                    # the baked lattice pattern (recoloured ramp)
        if name.startswith('Vetri'):
            col = lin(HOUSE['glass'])
        elif name.startswith('Coppi'):
            col = lin(GENERIC['roof_tile'])
        elif name.startswith('Muratura'):
            col = lin(GENERIC['arcade']) * (0.85 + 0.3 * min(1.0, float(np.mean(to_srgb(b)))))
        elif name.startswith('Scoglio'):
            col = lin(GENERIC['rock_shore']) * (0.9 + 0.15 * min(1.0, float(np.mean(to_srgb(b))) / 0.8))
        elif name.startswith('Lampadine'):
            col = lin('#FFE7B0')
        elif name.startswith('Pietra, sabbia') and o.name.startswith('Arenile'):
            # Match the dry sand on the continuous Dragone bank at its rim.
            col = lin(GENERIC['sand'])
        elif church:
            cat = category(b)
            if cat == 'pink':
                col = lin(LANDMARKS['church_accent'])
            elif cat in ('white', 'cream', 'yellow'):
                col = lin(LANDMARKS['church_wall'])
            elif cat in ('stone', 'stone_dark', 'terracotta', 'ochre', 'red'):
                col = lin(LANDMARKS['church_trim']) if nz[p.index] < 0.7 else lin(GENERIC['roof_tile'])
            else:
                col = mapped(b)
        elif category(b) == 'dark' and name.startswith('Pietra'):
            col = lin(GENERIC['asphalt'])
        else:
            col = mapped(b)
        cols[p.loop_start:p.loop_start + p.loop_total] = col
    return cols


def colour_lido(me, base):
    """Umbrella canopies in sectors of cream + one accent per umbrella, cream sunbeds."""
    bm = bmesh.new()
    bm.from_mesh(me)
    parts = face_islands(bm)
    zfloor = min(v.co.z for v in bm.verts)
    info = []
    for p in parts:
        vs = {v for f in p for v in f.verts}
        xs, ys, zs = [v.co.x for v in vs], [v.co.y for v in vs], [v.co.z for v in vs]
        info.append(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, min(zs), max(zs),
                     max(max(xs) - min(xs), max(ys) - min(ys))))
    clusters = []
    for k in [k for k, i in enumerate(info) if i[3] > zfloor + 1.6]:
        for cl in clusters:
            if math.dist(cl['xy'], info[k][:2]) < 0.35:
                cl['m'].append(k)
                break
        else:
            clusters.append({'xy': info[k][:2], 'm': [k]})
    canopy = {}
    for ci, cl in enumerate(clusters):
        if len(cl['m']) >= 2:
            for f in parts[max(cl['m'], key=lambda k: info[k][4])]:
                canopy[f.index] = (ci, cl['xy'])
    bm.free()
    cols = base.copy()
    pairs = PROPS['umbrella_stripes']
    for p in me.polygons:
        if p.index in canopy:
            ci, c = canopy[p.index]
            ang = math.atan2(p.center.y - c[1], p.center.x - c[0])
            sector = int((ang + math.pi) / (2 * math.pi) * PROPS['stripe_sectors'])
            col = lin(pairs[ci % len(pairs)][sector % 2])
        else:
            col = lin(PROPS['sunbed']) if p.center.z < zfloor + 1.0 else mapped(base[p.loop_start])
        cols[p.loop_start:p.loop_start + p.loop_total] = col
    return cols


def colour_vegetation(me):
    """Toy trees: one C green per piece, shaded in the colour (apex light, ring mid,
    bottom dark) per vertex, so no corner splits; the light map gives one value per piece."""
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get('vertex_index', lv)
    co = np.array([v.co[:] for v in me.vertices])
    base = corner_colours(me, 'albedo')
    vcol = np.zeros((len(co), 3))
    parent = np.arange(len(co))
    ev = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get('vertices', ev)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for a, b in ev.reshape(-1, 2):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[ra] = rb
    roots = np.array([find(i) for i in range(len(co))])
    vbase = np.zeros((len(co), 3))
    vbase[lv] = base
    leaf = [lin(h) for h in TERRAIN['leaf']]
    for r in np.unique(roots):
        idx = np.nonzero(roots == r)[0]
        z = co[idx, 2]
        tall = np.ptp(z) > 2.6 * max(np.ptp(co[idx, 0]), 0.1)
        g = lin(TERRAIN['cypress']) if tall else leaf[RNG.randrange(len(leaf))] * RNG.uniform(0.9, 1.1)
        t = (z - z.min()) / max(np.ptp(z), 1e-6)
        shade = 0.68 + 0.5 * t ** 0.8
        vcol[idx] = np.clip(g[None, :] * shade[:, None], 0, 1)
    return vcol[lv]


def colourise(objs, src_coll):
    """Overwrite the baked `albedo` with the C palette on every object (relief excluded)."""
    church_colls = ('Santa Maria Maddalena',)
    for o in objs:
        me = o.data
        if not len(me.loops):
            continue
        if o.get('style_final'):
            write_albedo(me, corner_colours(me, 'Pigmento'))
            continue
        if o.name == 'vegetation':
            write_albedo(me, colour_vegetation(me))
            continue
        base = corner_colours(me, 'Pigmento')
        baked = corner_colours(me, 'albedo')
        if base is None:
            base = baked
        if 'style_cls' in me.attributes:
            cols = colour_house(o, me, base)
        elif o.name == 'Lido, ombrelloni e lettini':
            cols = colour_lido(me, base)
        else:
            cols = colour_generic(o, me, base, src_coll.get(o.name) in church_colls)
        # majolica faces keep their baked colour
        names = [m.name if m else '' for m in me.materials]
        if any(n.startswith('Maiolica') for n in names):
            mi = np.zeros(len(me.polygons), dtype=np.int32)
            me.polygons.foreach_get('material_index', mi)
            for p in me.polygons:
                if names[mi[p.index]].startswith('Maiolica'):
                    cols[p.loop_start:p.loop_start + p.loop_total] = baked[p.loop_start:p.loop_start + p.loop_total]
        write_albedo(me, cols)


def relief_colours(relief):
    """Per-vertex colour of the decimated relief: limestone on steep faces, sage-green
    contour bands (8 m, gently warped), paler high slopes, sand on the beaches and the
    west beach, stone on the lanes."""
    me = relief.data
    n = len(me.vertices)
    co = np.array([v.co[:] for v in me.vertices])
    nrm = np.array([v.normal[:] for v in me.vertices])
    names = [m.name if m else '' for m in me.materials]
    mi = np.zeros(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get('material_index', mi)
    sand_v = np.zeros(n, bool)
    lane_v = np.zeros(n, bool)
    for p in me.polygons:
        nm = names[mi[p.index]] if names else ''
        if nm.startswith('Ghiaia'):
            sand_v[list(p.vertices)] = True
        elif nm.startswith('Pietra'):
            lane_v[list(p.vertices)] = True
    rock, rock2 = lin(TERRAIN['rock']), lin(TERRAIN['rock_dark'])
    greens = [lin(h) for h in TERRAIN['greens']]
    high = lin(TERRAIN['high'])
    rnz = TERRAIN['rock_nz']
    out = np.zeros((n, 3))
    for i in range(n):
        x, y, z = co[i]
        nz = nrm[i, 2]
        if sand_v[i] or (z < 4.0 and point_in_poly(x, y, WEST_BEACH)):
            out[i] = lin(TERRAIN['sand'])
            continue
        if lane_v[i]:
            out[i] = lin(TERRAIN['lane'])
            continue
        g = greens[int(z / TERRAIN['band'] + 0.5 * math.sin(x * 0.05)) % len(greens)]
        h = min(1.0, max(0.0, (z - 220) / 300))
        g = g * (1 - h) + high * h
        if nz < rnz:
            t = min(1.0, (rnz - nz) / 0.25)
            col = rock * (1 - 0.35 * t) + rock2 * 0.35 * t
        else:
            e = min(1.0, (nz - rnz) / 0.08)
            col = g * e + rock * (1 - e)
        out[i] = col
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get('vertex_index', lv)
    write_albedo(me, out[lv])


# --- 4. terraces --------------------------------------------------------------------

def terraces(relief, kd, focus, max_tris):
    """Contour walls and rows of toy lemon trees on the moderate slopes of the whole
    frame, resampled for the budget.

    1. Contour crossings of every relief triangle at levels dz apart (dz 7 m near the
       town, 12 m beyond TERRACE['near']), kept where 0.62 < n.z < 0.97 and >= 9 m from
       anything built; 2. crossings chained into polylines per level and resampled to
       ~10 m (16 m far) segments; 3. each segment is ONE vertical quad (the cream wall
       face, 0.5 m above the contour, sunk 1.4 m); quads share vertices along a chain in
       runs of <= 6 (12 faces), so the bake treats each run like a vegetation piece and
       gives it one light-map point; per-vertex colour (top light, foot dark) shades it.
    Toy lemon trees (12-tri pillows) stand uphill of the near walls every ~15 m.
    Nearest chains first until `max_tris` is spent (walls get up to 68 %)."""
    me = relief.data
    co = np.array([v.co[:] for v in me.vertices])
    me.calc_loop_triangles()
    tris = np.array([t.vertices[:] for t in me.loop_triangles])
    P = co[tris]
    fn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    T = TERRACE
    ok = (fn[:, 2] > T['nz'][0]) & (fn[:, 2] < T['nz'][1])

    def q(p):
        return (round(p[0] * 50), round(p[1] * 50))   # 2 cm key
    segs, ends = [], {}
    for ti in np.nonzero(ok)[0]:
        p = P[ti]
        dist = math.dist(p.mean(0)[:2], focus)
        dz = T['dz_near'] if dist < T['near'] else T['dz_far']
        lo, hi = p[:, 2].min(), p[:, 2].max()
        lvl = math.ceil(max(lo, T['z_from']) / dz) * dz
        while lvl < hi:
            pts = []
            for i in range(3):
                a, b = p[i], p[(i + 1) % 3]
                if (a[2] - lvl) * (b[2] - lvl) < 0:
                    pts.append(a + (b - a) * ((lvl - a[2]) / (b[2] - a[2])))
            if len(pts) == 2 and kd.find(Vector((pts[0] + pts[1]) / 2))[2] >= T['clear']:
                down = np.array([fn[ti, 0], fn[ti, 1], 0.0])
                down /= max(np.linalg.norm(down), 1e-9)
                k = len(segs)
                segs.append((lvl, pts[0], pts[1], down))
                for e in (0, 1):
                    ends.setdefault((lvl,) + q(pts[e]), []).append((k, e))
            lvl += dz
    seen = np.zeros(len(segs), bool)

    def walk(k, e):
        out = []
        while True:
            lvl, a, b, d = segs[k]
            p = (a, b)[e]
            out.append((p, d))
            nxt = [x for x in ends.get((lvl,) + q(p), []) if x[0] != k and not seen[x[0]]]
            if not nxt:
                return out
            k, e0 = nxt[0]
            seen[k] = True
            e = 1 - e0
    chains = []
    for k in range(len(segs)):
        if seen[k]:
            continue
        seen[k] = True
        chains.append(list(reversed(walk(k, 0))) + walk(k, 1))
    runs = []
    for pts in chains:
        P2 = np.array([p for p, _ in pts])
        L = float(np.linalg.norm(np.diff(P2, axis=0), axis=1).sum())
        if L < 6.0:
            continue
        dist = math.dist(P2.mean(0)[:2], focus)
        step = 10.0 if dist < T['near'] else 16.0
        keep, acc = [0], 0.0
        for i in range(1, len(P2)):
            acc += float(np.linalg.norm(P2[i] - P2[i - 1]))
            if acc >= step or i == len(P2) - 1:
                keep.append(i)
                acc = 0.0
        downs = np.array([d for _, d in pts])
        runs.append((dist, [(P2[i], downs[max(0, i - 1):i + 2].mean(0)) for i in keep]))
    runs.sort(key=lambda r: r[0])
    wall = lin(TERRAIN['wall'])
    hi_c, lo_c = np.clip(wall * 1.04, 0, 1), wall * 0.74
    verts, faces, vcols, trees = [], [], [], []
    used, n_seg = 0, 0
    wall_budget = int(max_tris * 0.68)
    h = T['wall_h']
    for dist, res in runs:
        if used >= wall_budget:
            break
        prev, nq = None, 0
        for p, d in res:
            d2 = d / max(np.linalg.norm(d), 1e-9)
            top = p + d2 * 0.3 + np.array([0, 0, 0.5])
            bot = p + d2 * 0.3 + np.array([0, 0, -h])
            if prev is None or nq == 6:
                if prev is not None:   # new loose run starting where the last one ended
                    verts += [prev[2], prev[3]]
                    vcols += [hi_c, lo_c]
                    prev = (len(verts) - 2, len(verts) - 1, prev[2], prev[3])
                    nq = 0
                else:
                    verts += [top, bot]
                    vcols += [hi_c, lo_c]
                    prev = (len(verts) - 2, len(verts) - 1, top, bot)
                    continue
            verts += [top, bot]
            vcols += [hi_c, lo_c]
            t1, b1 = len(verts) - 2, len(verts) - 1
            # normal towards downhill (+d2): order so the face looks along d2
            fa = (prev[1], b1, t1, prev[0])
            e1 = np.array(verts[b1]) - np.array(verts[prev[1]])
            e2 = np.array(verts[prev[0]]) - np.array(verts[prev[1]])
            if np.dot(np.cross(e1, e2), d2) < 0:
                fa = fa[::-1]
            faces.append(fa)
            used += 2
            n_seg += 1
            nq += 1
            prev = (t1, b1, top, bot)
        if dist < T['tree_near']:
            acc = T['tree_every'] * 0.5
            for i in range(1, len(res)):
                a, b = res[i - 1][0], res[i][0]
                seg = float(np.linalg.norm(b - a))
                acc += seg
                while acc >= T['tree_every']:
                    acc -= T['tree_every']
                    t = 1 - acc / max(seg, 1e-6)
                    d = res[i][1] / max(np.linalg.norm(res[i][1]), 1e-9)
                    trees.append(a + (b - a) * min(1, max(0, t)) - d * T['tree_back'] + np.array([0, 0, 0.3]))
    tv, tf, tc = [], [], []
    leaf = [lin(c) for c in TERRAIN['lemon_leaf']]
    lemon = lin(TERRAIN['lemon'])
    rng = random.Random(1907)
    n_tree = 0
    for m in trees:
        if used + 12 > max_tris:
            break
        if kd.find(Vector(m))[2] < T['clear']:
            continue
        r = rng.uniform(*T['tree_r'])
        k = len(tv)
        ang = rng.uniform(0, math.pi)
        g = leaf[rng.randrange(2)]
        tv.append((m[0], m[1], m[2] - 0.3 * r))
        tc.append(g * 0.62)
        for i in range(6):
            a = ang + i * math.pi / 3
            tv.append((m[0] + r * math.cos(a), m[1] + r * math.sin(a), m[2] + 0.55 * r))
            tc.append(lemon if rng.random() < 0.14 else g * rng.uniform(0.9, 1.05))
        tv.append((m[0], m[1], m[2] + 1.5 * r))
        tc.append(np.clip(g * 1.3, 0, 1))
        for i in range(6):
            j = (i + 1) % 6
            tf += [(k, k + 1 + j, k + 1 + i), (k + 7, k + 1 + i, k + 1 + j)]
        used += 12
        n_tree += 1
    off = len(verts)
    allv = [tuple(v) for v in verts] + [tuple(v) for v in tv]
    allf = faces + [tuple(i + off for i in f) for f in tf]
    allc = vcols + tc
    me2 = bpy.data.meshes.new('Terrazze e limoni')
    me2.from_pydata(allv, [], allf)
    me2.update()
    lv = np.empty(len(me2.loops), dtype=np.int64)
    me2.loops.foreach_get('vertex_index', lv)
    cols = np.ones((len(me2.loops), 4), dtype=np.float32)
    cols[:, :3] = np.clip(np.array(allc)[lv], 0, 1)
    me2.color_attributes.new('Pigmento', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', cols.ravel())
    me2.color_attributes.new('albedo', 'BYTE_COLOR', 'CORNER').data.foreach_set('color', cols.ravel())
    me2.materials.append(bpy.data.materials['Calce e colori del borgo'])
    o = bpy.data.objects.new('Terrazze e limoni', me2)
    bpy.context.scene.collection.objects.link(o)
    o['style_final'] = True
    return o, {'wall_segments': n_seg, 'chains': len(runs), 'trees': n_tree, 'triangles': used,
               'contour_crossings': len(segs)}


# --- 5. light ---------------------------------------------------------------------

def sun_dir_from(az_deg, el_deg):
    az, el = math.radians(az_deg), math.radians(el_deg)
    return Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))


def gradient_world(name, zen, hor, gnd, strength):
    w = bpy.data.worlds.new(name)
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = strength
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nrm = nt.nodes.new('ShaderNodeVectorMath')
    nrm.operation = 'NORMALIZE'
    nt.links.new(tc.outputs['Generated'], nrm.inputs[0])
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(nrm.outputs[0], sep.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -1
    mr.inputs['From Max'].default_value = 1
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    el = ramp.color_ramp.elements
    el[0].position, el[0].color = 0.42, (*lin(gnd), 1)
    el[1].position, el[1].color = 1.0, (*lin(zen), 1)
    e = el.new(0.52)
    e.color = (*lin(hor), 1)
    nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    nt.links.new(bg.outputs[0], out.inputs['Surface'])
    return w


def day_rig(scene, sun):
    """C day light: golden low sun + warm-horizon / lilac-zenith sky. Returns the world."""
    k = 2 ** DAY['exposure']
    sun.data.energy = DAY['sun_energy'] * k
    sun.data.color = tuple(lin(DAY['sun_colour']))
    sun.data.angle = math.radians(DAY['sun_angle'])
    d = sun_dir_from(*DAY['sun_from'])
    sun.rotation_mode = 'QUATERNION'
    sun.rotation_quaternion = d.to_track_quat('Z', 'Y')
    w = gradient_world('style-C-day', DAY['sky_zenith'], DAY['sky_horizon'], DAY['sky_ground'],
                       DAY['sky_strength'] * k)
    scene.world = w
    return w
