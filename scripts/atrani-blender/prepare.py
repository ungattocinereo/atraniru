"""Task 1 of the Atrani Blender pipeline: build the web-ready working copy.

Run:  npm run atrani-blender:prepare
      (Blender -b --factory-startup --python scripts/atrani-blender/prepare.py)

Opens SOURCE, immediately saves it as WORK and from then on only touches the
copy. Produces WORK with nine group collections and BUILD_DIR/prepare.json.
"""
import json
import math
import random
import sys
import time
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import BUILD_DIR, FRAME, GROUPS, HERO_CAMERA, SOURCE, WORK  # noqa: E402

T0 = time.time()


def log(*a):
    print(f'[prepare {time.time() - T0:7.1f}s]', *a, flush=True)


# --- tunables -------------------------------------------------------------

GROTESQUE = {
    'tower_z': 1.12,       # bell tower and main dome, height, about their base
    'tower_xy': 1.06,      # ... and in plan
    'small': 1.15,         # boats, umbrellas, the gull
    'saturation': 1.12,    # albedo saturation of town and props
    'slope_z': 1.10,       # terrain slopes above slope_from, vertical
    'slope_from': 60.0,    # metres
    'slope_clear': (20.0, 100.0),  # no lift within 20 m of built geometry, full at 100 m
}
RELIEF_TRIANGLES = 30_000  # relief after Decimate (task 10: the frame grew by a quarter)
TREES = 2_600              # vegetation pieces sampled from the original scatter
TREE_RADIUS = (2.5, 4.5)   # bush radius, metres (random per piece)
TREE_CLEAR = 10.0          # no vegetation closer than this to anything built (town footprint)
SEA_LEVEL = 0.0
SEABED_CUT = -3.0          # land is kept (and extended) down to this level, below it cut off
COAST_SKIRT = (8.0, -6.0)  # coastal relief edge is extruded 8 m outwards, down to z -6, then cut
DOME_STEP = math.pi / 4    # majolica lattice step in pattern space (see refine_dome)
COLOUR_WELD = 5 / 255      # corner albedo closer than this (sRGB) is merged per vertex (task 10)
GLASS_MAT = 'Vetri delle finestre'
LAMP_MAT = 'Lampadine e fanali'
SEA = 'Mar Tirreno | baia di Atrani'
RELIEF = 'Valle del Dragone | rilievo TINITALY'

# --- helpers --------------------------------------------------------------


def tri_count(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def coords(me):
    a = np.empty(len(me.vertices) * 3, dtype=np.float64)
    me.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def set_coords(me, a):
    me.vertices.foreach_set('co', a.reshape(-1).astype(np.float32))
    me.update()


def scale_about(me, pivot, sxy, sz, mask=None):
    a = coords(me)
    p = np.array(pivot)
    s = np.array([sxy, sxy, sz])
    if mask is None:
        a = p + (a - p) * s
    else:
        a[mask] = p + (a[mask] - p) * s
    set_coords(me, a)


def remove(obj):
    bpy.data.objects.remove(obj, do_unlink=True)


def join(objs, name):
    objs = [o for o in objs if o is not None]
    if not objs:
        return None
    active = objs[0]
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=active, object=active,
                                       selected_objects=objs, selected_editable_objects=objs):
            bpy.ops.object.join()
    active.name = name
    active.data.name = name
    return active


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def mat_index(obj, name):
    return [i for i, s in enumerate(obj.material_slots) if s.material and s.material.name == name]


def species_info(sp):
    """Canopy colour and shape of a prototype tree (local coordinates)."""
    me = sp.data
    pig = me.color_attributes['Pigmento']
    green_faces, cols = [], []
    for p in me.polygons:
        c = pig.data[p.loop_indices[0]].color
        if c[1] > c[0] * 1.3:
            green_faces.append(p)
            cols.append(tuple(c[:3]))
    vs = {i for p in green_faces for i in p.vertices}
    pts = np.array([tuple(me.vertices[i].co) for i in vs])
    r = float(np.sqrt((pts[:, 0] ** 2 + pts[:, 1] ** 2)).max())
    zmax = float(pts[:, 2].max())
    return {'tall': (zmax - pts[:, 2].min()) > 2.2 * r, 'radius': r, 'height': zmax,
            'color': np.mean(cols, axis=0)}


def cone_piece(cx, cy, ring_n, radius, ring_h, top_h, sink, angle, ground):
    """Solid double cone standing on the ground: ring `ring_h` above the ground under
    each ring vertex, apex `top_h` above the centre, bottom apex sunk `sink` below
    the lowest ring vertex. Returns (verts, faces) with local indices."""
    ring = []
    for k in range(ring_n):
        a = angle + 2 * math.pi * k / ring_n
        x, y = cx + radius * math.cos(a), cy + radius * math.sin(a)
        ring.append((x, y, ground(x, y) + ring_h))
    g0 = ground(cx, cy)
    zr = [v[2] for v in ring]
    top = (cx, cy, max(g0 + top_h, max(zr) + 0.3 * top_h))
    bottom = (cx, cy, min(min(zr), g0) - sink)
    verts = [bottom] + ring + [top]
    t = ring_n + 1
    faces = []
    for k in range(ring_n):
        i, j = 1 + k, 1 + (k + 1) % ring_n
        faces.append((0, j, i))
        faces.append((t, i, j))
    return verts, faces


def islands(me):
    """Vertex index lists of the loose parts of a mesh."""
    n = len(me.vertices)
    parent = np.arange(n)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    ev = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get('vertices', ev)
    for a, b in ev.reshape(-1, 2):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[ra] = rb
    groups = {}
    for v in range(n):
        groups.setdefault(find(v), []).append(v)
    return list(groups.values())


def fit_sphere(p):
    a = np.c_[2 * p, np.ones(len(p))]
    x = np.linalg.lstsq(a, (p ** 2).sum(1), rcond=None)[0]
    return x[:3], math.sqrt(x[3] + (x[:3] ** 2).sum())


def refine_dome(obj, matname, step):
    """Rebuild the main majolica shell of a dome on the pattern's own lattice.

    `Maiolica delle cupole` colours by the shading normal n: with
    theta = atan2(n.y, n.x), phi = asin(n.z), u = 11 theta + 18 phi,
    v = 11 theta - 18 phi it shows |sin u * sin v| through a ramp (dark green
    lines, yellow rings, green tile centres). A vertex-colour bake keeps that
    only if vertices sit on the lattice: every vertex here has u, v at
    multiples of `step` (pi/4 -> values 0, 0.5, 1), its position is where the
    direction n from the fitted sphere centre meets the original shell, and
    its custom normal is n. The original shell is kept 1 % smaller underneath
    so the lower rim cannot open a gap. Returns triangles added."""
    me = obj.data
    idx = mat_index(obj, matname)
    if not idx:
        return 0
    mi_slot = idx[0]
    mi = np.empty(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get('material_index', mi)
    co = coords(me)
    sel = [p.index for p in me.polygons if mi[p.index] == mi_slot]
    # the largest connected majolica shell (the lantern cap stays as it is)
    parent = {}

    def find(a):
        parent.setdefault(a, a)
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for f in sel:
        vs = me.polygons[f].vertices
        for v in vs[1:]:
            ra, rb = find(vs[0]), find(v)
            if ra != rb:
                parent[ra] = rb
    comps = {}
    for f in sel:
        comps.setdefault(find(me.polygons[f].vertices[0]), []).append(f)
    shell = max(comps.values(), key=len)
    vids = sorted({v for f in shell for v in me.polygons[f].vertices})
    centre, radius = fit_sphere(co[vids])
    d = co[vids] - centre
    phis = np.arcsin(np.clip(d[:, 2] / np.linalg.norm(d, axis=1), -1, 1))
    pmin, pmax = float(phis.min()), float(phis.max())
    bvh = BVHTree.FromPolygons([tuple(c) for c in co], [tuple(me.polygons[f].vertices) for f in shell])
    # lattice vertices
    period = int(round(22 * math.pi / step))  # theta + 2 pi shifts u and v by 22 pi
    umin, umax = -11 * math.pi + 18 * pmin, 11 * math.pi + 18 * pmax
    vmin, vmax = -11 * math.pi - 18 * pmax, 11 * math.pi - 18 * pmin
    keymap, pos, nrm = {}, [], []

    def canon(i, j):
        theta = (i + j) * step / 22
        k = math.floor((theta + math.pi) / (2 * math.pi))
        return i - k * period, j - k * period

    def vert(i, j):
        key = canon(i, j)
        if key in keymap:
            return keymap[key]
        u, v = key[0] * step, key[1] * step
        theta, phi = (u + v) / 22, (u - v) / 36
        if not (pmin - 0.02 <= phi <= pmax + 0.02):
            keymap[key] = None
            return None
        n = Vector((math.cos(phi) * math.cos(theta), math.cos(phi) * math.sin(theta), math.sin(phi)))
        hit = (None,)
        for jit in ((0, 0, 0), (1e-3, 7e-4, 0), (-8e-4, -1.1e-3, 5e-4)):  # rays along shell edges can slip through
            hit = bvh.ray_cast(Vector(centre) + Vector(jit) + n * (radius * 3), -n)
            if hit[0] is not None:
                break
        if hit[0] is None:
            keymap[key] = None
            return None
        keymap[key] = len(pos)
        pos.append(tuple(hit[0]))
        nrm.append(tuple(n))
        return keymap[key]
    tris, seen_tris = [], set()
    for i in range(int(umin / step) - 1, int(umax / step) + 2):
        for j in range(int(vmin / step) - 1, int(vmax / step) + 2):
            theta = (i + j) * step / 22
            if not (-math.pi <= theta < math.pi):
                continue
            q = [vert(i, j), vert(i + 1, j), vert(i + 1, j + 1), vert(i, j + 1)]
            if None in q:
                continue
            for t in ((q[0], q[1], q[2]), (q[0], q[2], q[3])):
                key = tuple(sorted(t))
                if len(set(t)) == 3 and key not in seen_tris:
                    seen_tris.add(key)
                    tris.append(t)
    # orient triangles outwards
    P = np.array(pos)
    fixed = []
    for a, b, c in tris:
        nf = np.cross(P[b] - P[a], P[c] - P[a])
        fixed.append((a, b, c) if nf.dot(P[a] - centre) > 0 else (a, c, b))
    # keep the old shell 1 % smaller (its rim, shared with the drum, stays), add the lattice shell
    shell_set = set(shell)
    rim = {v for p in me.polygons if p.index not in shell_set for v in p.vertices}
    inner = [v for v in vids if v not in rim]
    co[inner] = centre + (co[inner] - centre) * 0.99
    set_coords(me, co)
    corner = np.empty(len(me.loops) * 3, dtype=np.float32)
    me.corner_normals.foreach_get('vector', corner)
    old_loops = len(me.loops)
    lv_old = np.empty(old_loops, dtype=np.int64)
    me.loops.foreach_get('vertex_index', lv_old)
    bm = bmesh.new()
    bm.from_mesh(me)
    base = len(bm.verts)
    nv = [bm.verts.new(p) for p in pos]
    for a, b, c in fixed:
        f = bm.faces.new((nv[a], nv[b], nv[c]))
        f.material_index = mi_slot
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    new_n = np.empty(len(me.loops) * 3, dtype=np.float32)
    new_n[:old_loops * 3] = corner  # bmesh keeps old loops first, in order
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get('vertex_index', lv)
    N = np.array(nrm, dtype=np.float32)
    assert (lv[:old_loops] == lv_old).all()
    tail = lv[old_loops:] - base
    new_n.reshape(-1, 3)[old_loops:] = N[tail]
    me.normals_split_custom_set(new_n.reshape(-1, 3).tolist())
    return len(fixed)


# --- 0. open the source, save the copy at once ----------------------------

bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
bpy.context.preferences.filepaths.save_version = 0  # no Atrani-web.blend1
BUILD_DIR.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(WORK))  # from here on the session is WORK
assert Path(bpy.data.filepath).resolve() == WORK.resolve(), bpy.data.filepath
log('working on', bpy.data.filepath)

scene = bpy.context.scene
scene.frame_set(1)
for lc in bpy.context.view_layer.layer_collection.children:
    lc.exclude = False

SRC_COLL = {o.name: (o.users_collection[0].name if o.users_collection else '') for o in bpy.data.objects}

# --- 2. delete the sea, extra cameras, extra gulls, the line drawing ------

for o in list(bpy.data.objects):
    n = o.name
    if (n == SEA
            or (o.type == 'CAMERA' and n != HERO_CAMERA)
            or SRC_COLL.get(n) == 'Disegno del sito'
            or (n.startswith('Gabbiano.') or n.startswith('Ala destra.') or n.startswith('Ala sinistra.'))):
        remove(o)
scene.camera = bpy.data.objects[HERO_CAMERA]

# --- 1. realise modifiers, single-user meshes, frame-1 pose, world space --

dg = bpy.context.evaluated_depsgraph_get()

# Vegetation: read the Geometry Nodes instances (exact world matrices) instead
# of realising 1.4 M triangles; they are rebuilt below as low-poly proxies.
veg_objs = [o for o in bpy.data.objects if SRC_COLL.get(o.name) == 'Vegetazione dei versanti']
species_of = {}
for o in veg_objs:
    ng = o.modifiers[0].node_group
    info = [n for n in ng.nodes if n.type == 'OBJECT_INFO'][0]
    species_of[o.name] = info.inputs['Object'].default_value
trees = []  # (species name, world matrix)
for inst in dg.object_instances:
    if inst.is_instance and inst.parent and inst.parent.original.name in species_of:
        trees.append((species_of[inst.parent.original.name].name, inst.matrix_world.copy()))
log('vegetation instances', len(trees))
species = {sp.name: species_info(sp) for sp in set(species_of.values())}
for o in veg_objs:
    remove(o)

BOAT_NAMES = sorted(o.name for o in bpy.data.objects
                    if o.type == 'MESH' and (o.name.startswith('Barca all’ormeggio') or o.name == 'Barca a motore'))

dg = bpy.context.evaluated_depsgraph_get()
mats = {o.name: o.matrix_world.copy() for o in bpy.data.objects}
for o in list(bpy.data.objects):
    if o.type != 'MESH':
        continue
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear()
    o.data = me
for o in bpy.data.objects:
    o.animation_data_clear()
for o in list(bpy.data.objects):
    if o.type != 'MESH':
        continue
    if o.name in BOAT_NAMES:
        o.parent = None
        o.matrix_world = mats[o.name]
        continue
    o.data.transform(mats[o.name])
    o.parent = None
    o.matrix_world = Matrix.Identity(4)
for o in list(bpy.data.objects):
    if o.type == 'EMPTY':
        remove(o)
    elif o.type == 'MESH' and len(o.data.polygons) == 0:
        remove(o)
bpy.data.orphans_purge(do_recursive=True)
log('realised', sum(1 for o in bpy.data.objects if o.type == 'MESH'), 'mesh objects')

# --- 3. crop and simplify the relief --------------------------------------

relief = bpy.data.objects[RELIEF]
bm = bmesh.new()
bm.from_mesh(relief.data)
x0, y0, x1, y1 = FRAME
for co, no in (((x0, 0, 0), (-1, 0, 0)), ((x1, 0, 0), (1, 0, 0)),
               ((0, y0, 0), (0, -1, 0)), ((0, y1, 0), (0, 1, 0))):
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_outer=True)
# 8 (part). The underside of the relief is never seen.
bm.normal_update()
under = [f for f in bm.faces if f.normal.z < -0.2]
bmesh.ops.delete(bm, geom=under, context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
# 8 (coast). The DEM ends in a sawtooth around z -1..-4. The water plane sits at
# SEA_LEVEL, so the coastal edge is extruded outwards and down, then everything
# below SEABED_CUT is cut off with one plane: the land now runs at least 3 m
# under water along the whole coast, with a clean cut line.


def on_frame(v):
    return min(abs(v.co.x - x0), abs(v.co.x - x1), abs(v.co.y - y0), abs(v.co.y - y1)) < 0.01


coast = [e for e in bm.edges if e.is_boundary and not any(on_frame(v) for v in e.verts)
         and max(v.co.z for v in e.verts) < 2.0]
out_dir = {}
for e in coast:
    a, b = e.verts
    d = (b.co - a.co).to_2d()
    perp = Vector((-d.y, d.x)).normalized()
    if perp.dot((e.link_faces[0].calc_center_median() - (a.co + b.co) / 2).to_2d()) > 0:
        perp = -perp
    for v in (a, b):
        out_dir[v] = out_dir.get(v, Vector((0, 0))) + perp
ext = bmesh.ops.extrude_edge_only(bm, edges=coast)
new_verts = [g for g in ext['geom'] if isinstance(g, bmesh.types.BMVert)]
src_of = {}
new_set = set(new_verts)
for v in new_verts:
    for e in v.link_edges:
        w = e.other_vert(v)
        if w not in new_set and w in out_dir:
            src_of[v] = w
for v in new_verts:
    o = out_dir[src_of[v]].normalized() * COAST_SKIRT[0]
    v.co.x = min(max(v.co.x + o.x, x0), x1)
    v.co.y = min(max(v.co.y + o.y, y0), y1)
    v.co.z = COAST_SKIRT[1]
skirt = [g for g in ext['geom'] if isinstance(g, bmesh.types.BMFace)]
bm.normal_update()
bmesh.ops.reverse_faces(bm, faces=[f for f in skirt if f.normal.z < 0])
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:],
                       plane_co=(0, 0, SEABED_CUT), plane_no=(0, 0, -1), clear_outer=True)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
log('coast: extruded', len(coast), 'edges, cut at z', SEABED_CUT)
bmesh.ops.triangulate(bm, faces=bm.faces[:])
bm.to_mesh(relief.data)
bm.free()
relief_cropped = tri_count(relief.data)
log('relief cropped', relief_cropped, 'tris, removed underside', len(under))

# --- 5 (terrain). Steeper slopes, away from anything built ----------------

built = np.concatenate([coords(o.data) if o.name not in BOAT_NAMES else
                        np.array([list(o.matrix_world.translation)])
                        for o in bpy.data.objects if o.type == 'MESH' and o is not relief])
kd = KDTree(len(built))
for i, c in enumerate(built):
    kd.insert(c, i)
kd.balance()


def lift(points):
    """Raise points above slope_from by (slope_z - 1), faded out near buildings."""
    out = points.copy()
    z = points[:, 2]
    hi = z > GROTESQUE['slope_from']
    if hi.any():
        d = np.array([kd.find(Vector(p))[2] for p in points[hi]])
        w = smoothstep(*GROTESQUE['slope_clear'], d)
        out[hi, 2] = z[hi] + w * (z[hi] - GROTESQUE['slope_from']) * (GROTESQUE['slope_z'] - 1)
    return out


set_coords(relief.data, lift(coords(relief.data)))
relief_bvh = BVHTree.FromPolygons([tuple(v.co) for v in relief.data.vertices],
                                  [tuple(p.vertices) for p in relief.data.polygons])

# --- 3 (vegetation). Crop by FRAME, thin to budget, low-poly proxies -------

shore_src = [o for o in bpy.data.objects if o.type == 'MESH' and (
    SRC_COLL.get(o.name) == 'Viabilita' or o.name in (
        'Arenile e bagnasciuga', 'Foce del Dragone e scogliere', 'Scogli del promontorio',
        'Spiaggia libera e bagnanti'))]
sc = np.concatenate([coords(o.data) for o in shore_src])
focus_xy = (sc.min(0)[:2] + sc.max(0)[:2]) / 2


candidates = []
for sp, mw in trees:
    t = mw.translation
    if not (x0 + 5 <= t.x <= x1 - 5 and y0 + 5 <= t.y <= y1 - 5):
        continue
    if kd.find(t)[2] < TREE_CLEAR:  # inside the town footprint
        continue
    candidates.append((sp, mw))
rng = random.Random(1837)
kept = rng.sample(candidates, min(TREES, len(candidates)))  # uniform: keeps the scatter's density
n_in_frame = sum(1 for _, mw in trees if x0 + 5 <= mw.translation.x <= x1 - 5 and y0 + 5 <= mw.translation.y <= y1 - 5)
log(f'trees: {len(trees)} total, {n_in_frame} in FRAME, {len(candidates)} outside the town, kept {len(kept)}')


def ground_dense(x, y, fallback):
    hit = relief_bvh.ray_cast(Vector((x, y, 3000.0)), Vector((0, 0, -1)))
    return hit[0].z if hit[0] is not None else fallback


verts, faces, colors = [], [], []
n_cypress = 0
for sp, mw in kept:
    info = species[sp]
    cx, cy = mw.translation.x, mw.translation.y
    g0 = ground_dense(cx, cy, float(lift(np.array([list(mw.translation)]))[0, 2]))

    def ground(x, y):
        return ground_dense(x, y, g0)
    angle = rng.uniform(0, 2 * math.pi)
    if info['tall']:  # cypress: dark narrow cone, as in the model
        sc_ = mw.to_scale().z
        h = info['height'] * sc_
        pv, pf = cone_piece(cx, cy, 3, info['radius'] * sc_ * 1.2, 0.22 * h, h, 0.6, angle, ground)
        n_cypress += 1
    else:  # bush / broadleaf: squashed 5-sided double cone
        r = rng.uniform(*TREE_RADIUS)
        pv, pf = cone_piece(cx, cy, 5, r, 0.3 * r, 1.25 * r, 0.8 * r, angle, ground)
    value = rng.uniform(0.8, 1.15)
    hue = rng.uniform(-1.0, 1.0)  # towards yellow-green or blue-green
    rgb = info['color'] * value * np.array([1 + 0.12 * hue, 1.0, 1 - 0.12 * hue])
    c = tuple(np.clip(rgb, 0, 1)) + (1.0,)
    k = len(verts)
    verts.extend(pv)
    for f in pf:
        faces.append(tuple(k + i for i in f))
        colors.extend([c, c, c])
veg_tris = len(faces)
veg_me = bpy.data.meshes.new('vegetation')
veg_me.from_pydata(verts, [], faces)
pig = veg_me.color_attributes.new('Pigmento', 'FLOAT_COLOR', 'CORNER')
pig.data.foreach_set('color', np.array(colors, dtype=np.float32).reshape(-1))
veg_me.materials.append(bpy.data.materials['Calce e colori del borgo'])
veg = bpy.data.objects.new('vegetation', veg_me)
scene.collection.objects.link(veg)
SRC_COLL['vegetation'] = 'Vegetazione dei versanti'
for p in veg_me.polygons:
    p.use_smooth = False

# --- 4 (prep). Majolica dome on its own lattice, so the pattern survives the bake
dome_tris = refine_dome(bpy.data.objects['Cupola maggiore'], 'Maiolica delle cupole', DOME_STEP)
log('dome lattice triangles', dome_tris)

# --- 4. bake surface colour into the `albedo` vertex colour ---------------

scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 4
scene.render.bake.target = 'VERTEX_COLORS'
scene.render.bake.use_selected_to_active = False
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in meshes:
    o.hide_set(False)
    o.hide_viewport = False
    o.hide_render = False
    o.hide_select = False
    me = o.data
    if 'albedo' in me.color_attributes:
        me.color_attributes.remove(me.color_attributes['albedo'])
    ca = me.color_attributes.new('albedo', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = ca
    if not me.materials:
        me.materials.append(bpy.data.materials['Pietra, sabbia e selciato'])
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
log('baking albedo for', len(meshes), 'objects')
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, target='VERTEX_COLORS')
log('albedo baked')
# Materials keep reading `Pigmento` by name; make it the render colour again.
for o in meshes:
    me = o.data
    if 'Pigmento' in me.color_attributes:
        me.color_attributes.active_color = me.color_attributes['Pigmento']

# --- 3 (relief, continued). Average the albedo, then Decimate -------------
# The relief albedo is baked on the dense mesh and smoothed over its neighbours,
# so the decimated relief carries averaged colour, not point samples of the
# procedural noise and the Parete texture.


def smooth_albedo(me, passes):
    ca = me.color_attributes['albedo']
    nl = len(me.loops)
    col = np.empty(nl * 4, dtype=np.float32)
    ca.data.foreach_get('color', col)
    col = col.reshape(-1, 4)
    lv = np.empty(nl, dtype=np.int64)
    me.loops.foreach_get('vertex_index', lv)
    nv = len(me.vertices)
    cnt = np.bincount(lv, minlength=nv).astype(np.float32)[:, None]
    pc = np.zeros((nv, 4), dtype=np.float32)
    np.add.at(pc, lv, col)
    pc /= np.maximum(cnt, 1)
    ev = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get('vertices', ev)
    ev = ev.reshape(-1, 2)
    for _ in range(passes):
        acc = pc.copy()
        n = np.ones((nv, 1), dtype=np.float32)
        np.add.at(acc, ev[:, 0], pc[ev[:, 1]])
        np.add.at(acc, ev[:, 1], pc[ev[:, 0]])
        np.add.at(n, ev[:, 0], 1)
        np.add.at(n, ev[:, 1], 1)
        pc = acc / n
    ca.data.foreach_set('color', pc[lv].reshape(-1))


smooth_albedo(relief.data, 2)
if relief_cropped > RELIEF_TRIANGLES:
    mod = relief.modifiers.new('Decimate', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = RELIEF_TRIANGLES / relief_cropped * 0.995
    mod.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(relief.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    relief.modifiers.clear()
    old = relief.data
    relief.data = me
    bpy.data.meshes.remove(old)
relief_final = tri_count(relief.data)
log('relief decimated', relief_final)


# Follow the decimated surface: every vegetation vertex moves by the change of
# ground height under it (dense -> decimated), so pieces keep standing on it.
dec_bvh = BVHTree.FromPolygons([tuple(v.co) for v in relief.data.vertices],
                               [tuple(p.vertices) for p in relief.data.polygons])
va = coords(veg.data)
down = Vector((0, 0, -1))
for i, (x, y, _) in enumerate(va):
    h0 = relief_bvh.ray_cast(Vector((x, y, 3000.0)), down)[0]
    h1 = dec_bvh.ray_cast(Vector((x, y, 3000.0)), down)[0]
    if h0 is not None and h1 is not None:
        va[i, 2] += h1.z - h0.z
set_coords(veg.data, va)

# --- 7a. group of every object -------------------------------------------

PROPS_SHORE = {'Parcheggio e automobili', 'Lido, ombrelloni e lettini', 'Barche in secca'}
TOWN_BELVEDERE = {'Terrazza e parapetto', 'Scala per la piazza', 'Testate della terrazza'}


def group_of(o):
    n, c = o.name, SRC_COLL.get(o.name, '')
    if n in BOAT_NAMES:
        return 'boats'
    if n in ('Gabbiano', 'Ala destra', 'Ala sinistra'):
        return 'gull'
    if c in ('Paesaggio', 'Vegetazione dei versanti'):
        return 'terrain'
    if c in ('Santa Maria Maddalena',) or n == 'San Salvatore de Birecto':
        return 'landmarks'
    if c in ('Case', 'Quartieri circostanti', 'Borgo', 'Vie e scalinate', 'Piazza Umberto I'):
        return 'town'
    if c == 'Belvedere':
        return 'town' if n in TOWN_BELVEDERE else 'props'
    if c == 'Viabilita':
        return 'shore'
    if c == 'Spiaggia':
        return 'props' if (n in PROPS_SHORE or n.startswith('Barca in secca')) else 'shore'
    if c == 'Luminarie':
        return 'lamps'
    if c == 'Vita sul lungomare':
        return 'props'
    raise RuntimeError(f'no group for {n!r} ({c!r})')


group = {o.name: group_of(o) for o in bpy.data.objects if o.type == 'MESH'}

# --- 5. grotesque ----------------------------------------------------------

G = GROTESQUE
ob = bpy.data.objects
camp = coords(ob['Campanile'].data)
camp_pivot = ((camp[:, 0].min() + camp[:, 0].max()) / 2, (camp[:, 1].min() + camp[:, 1].max()) / 2, camp[:, 2].min())
for n in ('Campanile', 'Coronamento e croce'):
    scale_about(ob[n].data, camp_pivot, G['tower_xy'], G['tower_z'])
dome = coords(ob['Cupola maggiore'].data)
dome_pivot = ((dome[:, 0].min() + dome[:, 0].max()) / 2, (dome[:, 1].min() + dome[:, 1].max()) / 2, dome[:, 2].min())
scale_about(ob['Cupola maggiore'].data, dome_pivot, G['tower_xy'], G['tower_z'])

for n in BOAT_NAMES:  # floating boats keep their object transform, scale about the origin
    ob[n].data.transform(Matrix.Scale(G['small'], 4))
for o in [o for o in ob if o.type == 'MESH' and o.name.startswith('Barca in secca | riva ovest')]:
    a = coords(o.data)
    scale_about(o.data, ((a[:, 0].min() + a[:, 0].max()) / 2, (a[:, 1].min() + a[:, 1].max()) / 2, a[:, 2].min()),
                G['small'], G['small'])
gull_pts = coords(ob['Gabbiano'].data)
gull_pivot = tuple(gull_pts.mean(0))
for n in ('Gabbiano', 'Ala destra', 'Ala sinistra'):
    scale_about(ob[n].data, gull_pivot, G['small'], G['small'])


def scale_umbrellas(o, factor):
    """Scale every umbrella (pole + canopy islands sharing an axis) about its foot."""
    me = o.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    seen, islands = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, isl = [v], []
        seen.add(v.index)
        while stack:
            x = stack.pop()
            isl.append(x.index)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen:
                    seen.add(y.index)
                    stack.append(y)
        islands.append(isl)
    bm.free()
    a = coords(me)
    info = []
    for isl in islands:
        p = a[isl]
        info.append(((p[:, 0].min() + p[:, 0].max()) / 2, (p[:, 1].min() + p[:, 1].max()) / 2,
                     p[:, 2].min(), p[:, 2].max(), max(np.ptp(p[:, 0]), np.ptp(p[:, 1]))))
    zmax_all = max(i[3] for i in info)
    zfloor = min(i[2] for i in info)
    tall = [k for k, i in enumerate(info) if i[3] > zfloor + 1.6]  # poles and canopies, not loungers
    clusters = []
    for k in tall:
        cx, cy = info[k][0], info[k][1]
        for cl in clusters:
            if math.dist(cl['xy'], (cx, cy)) < 0.35:
                cl['members'].append(k)
                break
        else:
            clusters.append({'xy': (cx, cy), 'members': [k]})
    n = 0
    for cl in clusters:
        if len(cl['members']) < 2:
            continue  # an umbrella is at least a pole and a canopy
        idx = np.concatenate([islands[k] for k in cl['members']])
        foot = (cl['xy'][0], cl['xy'][1], min(info[k][2] for k in cl['members']))
        a[idx] = np.array(foot) + (a[idx] - np.array(foot)) * factor
        n += 1
    set_coords(me, a)
    return n, len(islands), zmax_all - zfloor


umb = scale_umbrellas(ob['Lido, ombrelloni e lettini'], G['small'])
log('umbrellas scaled', umb)


def scale_clusters(o, factor, pad=0.3):
    """Scale each object-like cluster of loose parts (parts whose plan boxes touch)
    about the middle of its foot. Used for the merged mesh of beached boats."""
    me = o.data
    a = coords(me)
    parts = islands(me)
    box = np.array([[a[p, 0].min(), a[p, 1].min(), a[p, 0].max(), a[p, 1].max()] for p in parts])
    parent = list(range(len(parts)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for i in range(len(parts)):
        for j in range(i + 1, len(parts)):
            if (box[i, 0] - pad <= box[j, 2] and box[j, 0] - pad <= box[i, 2]
                    and box[i, 1] - pad <= box[j, 3] and box[j, 1] - pad <= box[i, 3]):
                parent[find(i)] = find(j)
    clusters = {}
    for i, p in enumerate(parts):
        clusters.setdefault(find(i), []).extend(p)
    for idx in clusters.values():
        p = a[idx]
        foot = np.array([(p[:, 0].min() + p[:, 0].max()) / 2, (p[:, 1].min() + p[:, 1].max()) / 2, p[:, 2].min()])
        a[idx] = foot + (p - foot) * factor
    set_coords(me, a)
    return len(clusters), len(parts)


log('beached boats (merged) scaled', scale_clusters(ob['Barche in secca'], G['small']))


def saturate(o, k):
    ca = o.data.color_attributes['albedo']
    c = np.empty(len(ca.data) * 4, dtype=np.float32)
    ca.data.foreach_get('color_srgb', c)
    c = c.reshape(-1, 4)
    rgb = c[:, :3]
    lum = (rgb * np.array([0.2126, 0.7152, 0.0722])).sum(1, keepdims=True)
    out = lum + (rgb - lum) * k
    c[:, :3] = np.clip(out, 0, 1)
    ca.data.foreach_set('color_srgb', c.reshape(-1))


for o in ob:
    if o.type == 'MESH' and group[o.name] in ('town', 'props'):
        saturate(o, G['saturation'])

# --- 6. _PHASE: one random number per source glass or lamp object ---------

random.seed(1837)
for o in sorted((o for o in ob if o.type == 'MESH'), key=lambda o: o.name):
    me = o.data
    has = bool(mat_index(o, GLASS_MAT) or mat_index(o, LAMP_MAT)) or group[o.name] == 'lamps'
    attr = me.attributes.new('_PHASE', 'FLOAT', 'POINT')
    if has:
        v = random.random()
        attr.data.foreach_set('value', np.full(len(me.vertices), v, dtype=np.float32))

# --- 7b. split glass and lamp faces off, then merge every group ------------


def split_material(o, matname):
    """Move the faces using `matname` into a new object; return it (or None)."""
    idx = mat_index(o, matname)
    if not idx:
        return None
    sel = np.zeros(len(o.data.polygons), dtype=bool)
    mi = np.empty(len(o.data.polygons), dtype=np.int32)
    o.data.polygons.foreach_get('material_index', mi)
    sel = np.isin(mi, idx)
    if not sel.any():
        return None
    if sel.all():
        return o
    twin = o.copy()
    twin.data = o.data.copy()
    for c in o.users_collection:
        c.objects.link(twin)
    for obj, drop in ((o, sel), (twin, ~sel)):
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(drop)[0]], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(obj.data)
        bm.free()
    return twin


members = {g: [] for g in GROUPS}
for o in list(ob):
    if o.type != 'MESH':
        continue
    g = group[o.name]
    if g in ('boats', 'gull'):
        members[g].append(o)
        continue
    whole = False
    for matname, target in ((GLASS_MAT, 'glass'), (LAMP_MAT, 'lamps')):
        part = split_material(o, matname)
        if part is None:
            continue
        if part is o:  # every face of it uses that material
            whole = True
            if target != g:
                members[target].append(o)
            break
        if target != g:
            members[target].append(part)
        else:
            members[g].append(part)
    if not whole or target == g:
        members[g].append(o)

# 8 (shore). The bottom under the beach is never seen.
for o in members['shore']:
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.normal_update()
    bottom = [f for f in bm.faces if f.normal.z < -0.7 and f.calc_center_median().z < 1.0]
    if bottom:
        bmesh.ops.delete(bm, geom=bottom, context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bm.to_mesh(o.data)
    bm.free()

for g in GROUPS:
    coll = bpy.data.collections.get(g) or bpy.data.collections.new(g)
    if coll.name not in scene.collection.children:
        scene.collection.children.link(coll)
    objs = members[g]
    if g == 'boats':
        for i, o in enumerate(sorted(objs, key=lambda o: o.name)):
            o.name = f'boat.{i:03d}'
            o.data.name = o.name
    else:
        merged = join(objs, g)
        objs = [merged]
        me = merged.data
        mi = np.empty(len(me.polygons), dtype=np.int32)
        me.polygons.foreach_get('material_index', mi)
        for i in sorted(set(range(len(me.materials))) - set(np.unique(mi).tolist()), reverse=True):
            me.materials.pop(index=i)  # drop slots no face uses; face indices are remapped
        if g not in ('glass', 'lamps') and '_PHASE' in merged.data.attributes:
            merged.data.attributes.remove(merged.data.attributes['_PHASE'])
    for o in objs:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        coll.objects.link(o)
for o in members['boats']:
    if '_PHASE' in o.data.attributes:
        o.data.attributes.remove(o.data.attributes['_PHASE'])


def weld_corner_colours(me, step=COLOUR_WELD):
    """Corners of one vertex whose albedo differs by less than about `step` (sRGB,
    0..1) get their mean colour. The glb splits a vertex for every distinct corner
    colour; differences this small (bake noise, texture samples) are invisible.
    Two passes with bins shifted by half a step catch pairs on a bin edge."""
    ca = me.color_attributes['albedo']
    nl = len(me.loops)
    if not nl:
        return 0
    col = np.empty(nl * 4, dtype=np.float32)
    ca.data.foreach_get('color_srgb', col)
    col = col.reshape(-1, 4)
    lv = np.empty(nl, dtype=np.int64)
    me.loops.foreach_get('vertex_index', lv)

    def distinct():
        q = np.round(col[:, :3] * 255).astype(np.int64)
        return len(np.unique(np.column_stack([lv, q]), axis=0))
    before = distinct()
    for shift in (0.0, 0.5):
        key = np.column_stack([lv, np.floor(col[:, :3] / step + shift).astype(np.int64)])
        _, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.ravel()
        n = inv.max() + 1
        acc = np.zeros((n, 3))
        np.add.at(acc, inv, col[:, :3])
        cnt = np.bincount(inv, minlength=n)[:, None]
        col[:, :3] = (acc / cnt)[inv]
    ca.data.foreach_set('color_srgb', col.reshape(-1))
    return before - distinct()


welded = {}
for g in GROUPS:
    for o in bpy.data.collections[g].objects:
        welded[g] = welded.get(g, 0) + weld_corner_colours(o.data)
log('corner colours welded (vertex splits removed)', welded)

# drop the now empty source collections (lights and the hero camera stay)
for c in list(bpy.data.collections):
    if c.name not in GROUPS and not c.all_objects:
        bpy.data.collections.remove(c)
bpy.data.orphans_purge(do_recursive=True)

# --- 9. report -------------------------------------------------------------

tris = {}
allpts = []
for g in GROUPS:
    objs = list(bpy.data.collections[g].objects)
    tris[g] = sum(tri_count(o.data) for o in objs)
    for o in objs:
        a = coords(o.data)
        if o.matrix_world != Matrix.Identity(4):
            mw = np.array(o.matrix_world)
            a = a @ mw[:3, :3].T + mw[:3, 3]
        allpts.append(a)
allpts = np.concatenate(allpts)
shore_pts = coords(bpy.data.objects['shore'].data)
focus = [float((shore_pts[:, 0].min() + shore_pts[:, 0].max()) / 2),
         float((shore_pts[:, 1].min() + shore_pts[:, 1].max()) / 2), 20.0]
cam = bpy.data.objects[HERO_CAMERA]
cd = cam.data
aspect = scene.render.resolution_x / scene.render.resolution_y
fov_x = 2 * math.atan(cd.sensor_width / (2 * cd.lens))
fov_y = 2 * math.atan(math.tan(fov_x / 2) / aspect)
q = cam.matrix_world.to_quaternion()
look = cam.matrix_world.to_3x3() @ Vector((0, 0, -1))
report = {
    'triangles': tris,
    'total': int(sum(tris.values())),
    'bounds': {'min': [round(float(v), 3) for v in allpts.min(0)],
               'max': [round(float(v), 3) for v in allpts.max(0)]},
    'focus': [round(v, 3) for v in focus],
    'heroCamera': {
        'name': HERO_CAMERA,
        'position': [round(v, 3) for v in cam.matrix_world.translation],
        'quaternion': [round(v, 6) for v in (q.w, q.x, q.y, q.z)],
        'direction': [round(v, 6) for v in look],
        'lensMm': round(cd.lens, 3),
        'sensorWidthMm': round(cd.sensor_width, 3),
        'aspect': round(aspect, 4),
        'fovDeg': round(math.degrees(fov_y), 3),
        'fovXDeg': round(math.degrees(fov_x), 3),
    },
    'boats': len(bpy.data.collections['boats'].objects),
    'frame': list(FRAME),
    'grotesque': GROTESQUE,
    'vegetation': {'instances': len(trees), 'inFrame': n_in_frame, 'outsideTown': len(candidates),
                   'kept': len(kept), 'cypress': n_cypress, 'triangles': veg_tris},
    'seaLevel': SEA_LEVEL,
    'seabedCut': SEABED_CUT,
    'domeLatticeTriangles': dome_tris,
    'reliefTriangles': {'cropped': relief_cropped, 'decimated': relief_final},
    'axes': 'Blender world: metres, Z up',
}
for o in bpy.data.objects:
    o.select_set(False)
bpy.ops.wm.save_as_mainfile(filepath=str(WORK))
report['seconds'] = round(time.time() - T0, 1)
(BUILD_DIR / 'prepare.json').write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
log('done', json.dumps(tris), 'total', report['total'])
