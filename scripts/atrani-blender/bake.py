"""Task 2 of the Atrani Blender pipeline: light-map UVs and baked light.

Run:  npm run atrani-blender:bake -- --quality draft|final
      (Blender -b blender/Atrani-web.blend --python scripts/atrani-blender/bake.py -- --quality draft)

1. Adds the UV layer `light` to terrain, town, landmarks, shore, props and the
   boats, and saves WORK at once. That layer is the only thing this script
   persists: everything after the save (bake materials, the sea plane, light
   switching) lives in the session and is never written.
   - `near` atlas: town, landmarks, shore, props, boats (Smart UV Project,
     islands scaled per group, packed together).
   - `far` atlas: the terrain relief (one angle-based unwrap, no seams). Each
     bush and cypress gets a single UV point on the relief texel under it, so
     it takes the light of the ground it stands on.
2. Bakes Cycles DIFFUSE (DIRECT + INDIRECT, no COLOR) for day and night into
   BUILD_DIR/light-{day|night}-{near|far}.exr: linear irradiance, no surface
   colour. Texels sampled under ground are refilled from their neighbours,
   then the atlas is denoised (OIDN, compositor) with a baked normal guide.
3. Writes BUILD_DIR/bake.json (quality, lightScale, target atlas sizes).

Extra flags: --stage uv|bake|all (default all), --device GPU|CPU,
--samples/--near/--far N (overrides, used only to time samples for the final estimate).
"""
import argparse
import json
import math
import os
import sys
import time
from pathlib import Path

import bmesh
import bpy
import numpy as np
from bpy_extras.bmesh_utils import bmesh_linked_uv_islands
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import BUILD_DIR, FRAME, WORK  # noqa: E402
import style  # noqa: E402  (v2: the day light rig of style C)
import hills  # noqa: E402  (round 3: relief faces, UV warp and the terrain albedo atlas)
import festival  # noqa: E402  (v2: the festival night 2026 light rig)

T0 = time.time()


def log(*a):
    print(f'[bake {time.time() - T0:7.1f}s]', *a, flush=True)


argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser(prog='bake.py')
ap.add_argument('--quality', choices=('draft', 'final'), default='draft')
ap.add_argument('--stage', choices=('uv', 'bake', 'all'), default='all')
ap.add_argument('--device', choices=('GPU', 'CPU'), default='GPU')
ap.add_argument('--samples', type=int, help='override (timing samples only)')
ap.add_argument('--near', type=int, help='override near atlas size (timing samples only)')
ap.add_argument('--far', type=int, help='override far atlas size (timing samples only)')
args = ap.parse_args(argv)

# --- tunables -------------------------------------------------------------

QUALITY = {
    'draft': {'samples': 16, 'near': 1024, 'far': 2048},   # round 3: the far atlas carries tier shadows
    'final': {'samples': 256, 'near': 4096, 'far': 2048},
}[args.quality]
for _k in ('samples', 'near', 'far'):
    if getattr(args, _k):
        QUALITY[_k] = getattr(args, _k)
TARGET = {'near': 4096, 'far': 2048}       # written to bake.json in both modes
ALBEDO_SIZE = 2048                          # round 3: terrain albedo (same UVs and size as the far atlas)
PLANT_STRIP = 24                            # px rows at the top of the far atlas: one 4 x 4 block per plant
PLANT_BLOCK = 4
PLANT_GAP = 10                              # px between the relief and the strip (bake margin 8)
FOCUS_XY = (16.9, 8.6)
NEAR = ('town', 'landmarks', 'shore', 'props')  # + every boat.*
ISLAND_SCALE = {'landmarks': 2.0, 'shore': 1.5, 'town': 1.0, 'props': 0.6, 'boats': 1.0}
ANGLE_LIMIT = math.radians(66)
UV_MARGIN = 4 / 2048                        # >= 4 px at 2048 (8 px in the 4096 near atlas)
BAKE_MARGIN = 8                             # px, extend
EXPECTED_DENSITY = 3.0                      # near texels per metre at 4096 (for MINOR_TEXELS)
MINOR_TEXELS = 9.0                          # islands smaller than 3 x 3 final texels -> point UV
DOWN_NZ = -0.7                              # faces looking further down than this -> point UV
NEAR_PACK = 'CONCAVE'                       # pack_islands shape method of the near atlas
SEA_COLOUR = (0.05, 0.25, 0.3)
# Night (v2 festival, festival.py): a deep blue night sky (gradient: brighter blue-violet
# horizon, deep blue zenith) and a soft lilac-blue moon from the upper south-west, so the
# hills, terraces and unlit houses read as blue shapes against the navy page, well under
# the festival floods, the lamps and the lit windows.
NIGHT_SKY = {'zenith': '#24408C', 'horizon': '#34529E', 'ground': '#18264E', 'strength': 1.0}
MOON_COLOUR = (0.62, 0.66, 1.0)
MOON_STRENGTH = 0.11                        # W/m2 (sun lamp)
MOON_DIR = (-0.45, 0.35, -0.82)             # direction the moonlight travels (from upper south-west)
FEST_EMIT = 3.0                             # festival emitters (_GLOW kind > 0): glow colour x this
FLOOD_SIZE = 2048                           # light-flood-near target size (bake.json, pack.mjs)
# Visibility (task 10): near faces that no allowed camera can see get no atlas area.
VIS_AZIMUTH = range(-75, 76, 15)            # degrees about the hero direction (wider than the limits)
VIS_ELEVATION = (4, 12, 22, 34, 48, 64)      # degrees
VIS_DISTANCE = (380.0, 700.0)               # metres from the focus
VIS_BIG_FACE = 2.0                          # m2: faces this big are also probed near their corners
GRAZE_MIN = 0.15                            # island scale floor = sqrt of this
CLUSTER_CELL = 2.0                          # m: minor faces of one connected patch share a UV point per cell
LAMP_STRENGTH = 8.0
GLASS_WARM = (1.0, 0.72, 0.38)
GLASS_STRENGTH = 3.0
GLASS_PHASE = 0.30                          # v2 festival: fewer lit windows, the floods carry the walls
SUN = 'Sole del mattino'
EVENING = 'Luci serali'
LAMP_MAT = 'Lampadine e fanali'
AO_DISTANCE = 1.0                           # m, AO probe for texels sampled inside geometry
AO_VALID = 0.05                             # AO at or below this = inside geometry, refilled

assert Path(bpy.data.filepath).resolve() == WORK.resolve(), \
    f'open {WORK} with -b, got {bpy.data.filepath!r}'
bpy.context.preferences.filepaths.save_version = 0
BUILD_DIR.mkdir(parents=True, exist_ok=True)
scene = bpy.context.scene
vl = bpy.context.view_layer
for lc in vl.layer_collection.children:
    lc.exclude = False
    lc.hide_viewport = False

O = bpy.data.objects
boats = sorted((o for o in bpy.data.collections['boats'].objects), key=lambda o: o.name)
near_objs = [O[n] for n in NEAR] + boats
terrain = O['terrain']


def group_of(o):
    return 'boats' if o.name.startswith('boat.') else o.name


# --- helpers --------------------------------------------------------------

def select_only(objs):
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    for o in vl.objects:
        o.select_set(False)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    vl.objects.active = objs[0]


def edit_select(objs, face_masks=None):
    """Enter edit mode on objs with the given faces selected (all by default)."""
    select_only(objs)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    for o in objs:
        bm = bmesh.from_edit_mesh(o.data)
        mask = None if face_masks is None else face_masks.get(o.name)
        for f in bm.faces:
            f.select_set(False)
        for f in bm.faces:
            if mask is None or mask[f.index]:
                f.select_set(True)
        bm.select_flush_mode()
        bmesh.update_edit_mesh(o.data)


def light_layer(o):
    me = o.data
    if 'light' in me.uv_layers:
        me.uv_layers.remove(me.uv_layers['light'])
    render = next((u.name for u in me.uv_layers if u.active_render),
                  me.uv_layers[0].name if len(me.uv_layers) else None)
    uv = me.uv_layers.new(name='light')
    me.uv_layers.active = uv
    if render:
        me.uv_layers[render].active_render = True  # props keep UVMap for their texture
    return uv


def loose_parts(me):
    """Connected component id per face (union-find over shared vertices)."""
    nv = len(me.vertices)
    parent = np.arange(nv)

    def find(a):
        root = a
        while parent[root] != root:
            root = parent[root]
        while parent[a] != root:
            parent[a], a = root, parent[a]
        return root
    ev = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get('vertices', ev)
    for a, b in ev.reshape(-1, 2):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[ra] = rb
    root = np.array([find(i) for i in range(nv)])
    ls = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get('loop_start', ls)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get('vertex_index', lv)
    return root[lv[ls]]


def uv_density(objs, size, masks=None):
    """Texels per metre (sqrt of UV area / surface area) per group (only the
    masked faces when `masks` is given)."""
    out = {}
    for o in objs:
        me = o.data
        me.calc_loop_triangles()
        tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
        me.loop_triangles.foreach_get('loops', tri)
        tri = tri.reshape(-1, 3)
        if masks is not None:
            tp = np.empty(len(me.loop_triangles), dtype=np.int64)
            me.loop_triangles.foreach_get('polygon_index', tp)
            tri = tri[masks[o.name][tp]]
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        lv = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get('vertex_index', lv)
        uv = np.empty(len(me.loops) * 2)
        me.uv_layers['light'].data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        p = co[lv[tri]]
        a3 = 0.5 * np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
        q = uv[tri]
        e1, e2 = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]
        a2 = 0.5 * np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0])
        g = group_of(o)
        s = out.setdefault(g, [0.0, 0.0])
        s[0] += a2.sum()
        s[1] += a3.sum()
    return {g: round(size * math.sqrt(a2 / a3), 3) for g, (a2, a3) in out.items() if a3 > 0}


def bary_uv(tri_co, tri_uv, p):
    """UV at point p inside the triangle (3 Vectors, 3 UV rows)."""
    a, b, c = tri_co
    v0, v1, v2 = b - a, c - a, p - a
    d00, d01, d11 = v0.dot(v0), v0.dot(v1), v1.dot(v1)
    d20, d21 = v2.dot(v0), v2.dot(v1)
    den = d00 * d11 - d01 * d01
    if abs(den) < 1e-18:
        return tri_uv.mean(axis=0)
    wb = (d11 * d20 - d01 * d21) / den
    wc = (d00 * d21 - d01 * d20) / den
    w = np.clip(np.array([1 - wb - wc, wb, wc]), 0, 1)
    return (w / w.sum()) @ tri_uv


def point_uvs(targets, queries):
    """Give every masked query face one UV: the light-UV of the nearest point
    on the masked target faces (any target object, same atlas)."""
    verts, tris, tri_uv = [], [], []
    base = 0
    for o, mask in targets:
        me = o.data
        me.calc_loop_triangles()
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3) @ np.array(o.matrix_world.to_3x3()).T + np.array(o.matrix_world.translation)
        uv = np.empty(len(me.loops) * 2)
        me.uv_layers['light'].data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        lt = me.loop_triangles
        n = len(lt)
        tv = np.empty(n * 3, dtype=np.int64)
        lt.foreach_get('vertices', tv)
        tl = np.empty(n * 3, dtype=np.int64)
        lt.foreach_get('loops', tl)
        tp = np.empty(n, dtype=np.int64)
        lt.foreach_get('polygon_index', tp)
        keep = mask[tp]
        verts.append(co)
        tris.append(tv.reshape(-1, 3)[keep] + base)
        tri_uv.append(uv[tl.reshape(-1, 3)[keep]])
        base += len(co)
    verts = np.concatenate(verts)
    tris = np.concatenate(tris)
    tri_uv = np.concatenate(tri_uv)
    bvh = BVHTree.FromPolygons(verts.tolist(), tris.tolist())
    for o, mask, centres in queries:
        me = o.data
        d = me.uv_layers['light'].data
        uv = np.empty(len(d) * 2)
        d.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        ls = np.empty(len(me.polygons), dtype=np.int64)
        me.polygons.foreach_get('loop_start', ls)
        lt = np.empty(len(me.polygons), dtype=np.int64)
        me.polygons.foreach_get('loop_total', lt)
        area = np.empty(len(me.polygons))
        me.polygons.foreach_get('area', area)
        cid = minor_clusters(o, mask)
        idx = np.nonzero(mask)[0]
        order = idx[np.argsort(cid[idx], kind='stable')]
        bounds = np.flatnonzero(np.diff(cid[order])) + 1
        for faces in np.split(order, bounds):
            w = np.maximum(area[faces], 1e-9)
            c = (centres[faces] * w[:, None]).sum(0) / w.sum()
            hit, _, ti, _ = bvh.find_nearest(Vector(c))
            t = tris[ti]
            p = bary_uv([Vector(verts[i]) for i in t], tri_uv[ti], hit)
            for f in faces:
                uv[ls[f]:ls[f] + lt[f]] = p
        d.foreach_set('uv', uv.ravel())
        log(f'{o.name}: {len(idx)} minor faces share {len(bounds) + 1} UV points')


def world_coords(o):
    me = o.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    return co.reshape(-1, 3) @ np.array(o.matrix_world.to_3x3()).T + np.array(o.matrix_world.translation)


def camera_ring():
    """Camera positions covering (more than) every allowed orbit view, nearest first."""
    prep = json.loads((BUILD_DIR / 'prepare.json').read_text())
    focus = np.array(prep['focus'], float)
    hero = np.array(prep['heroCamera']['position'], float) - focus
    h = hero[:2] / np.linalg.norm(hero[:2])
    cams = []
    for dist in VIS_DISTANCE:
        for el in VIS_ELEVATION:
            for az in sorted(VIS_AZIMUTH, key=abs):
                a, e = math.radians(az), math.radians(el)
                d = np.array([h[0] * math.cos(a) - h[1] * math.sin(a),
                              h[0] * math.sin(a) + h[1] * math.cos(a), 0.0]) * math.cos(e)
                d[2] = math.sin(e)
                cams.append(focus + d * dist)
    return np.array(cams)


def never_seen(objs, candidates, occluders):
    """Faces (masked by `candidates`) that no camera of camera_ring() sees: each is
    probed at its centre (and near its corners when big), 5 cm out along its normal;
    a probe sees a camera when it faces it and nothing in `occluders` (major faces of
    the near groups + the relief) lies between them."""
    cams = camera_ring()
    verts, tris, base = [], [], 0
    for o, mask in occluders:
        me = o.data
        me.calc_loop_triangles()
        co = world_coords(o)
        lt = me.loop_triangles
        tv = np.empty(len(lt) * 3, dtype=np.int64)
        lt.foreach_get('vertices', tv)
        tp = np.empty(len(lt), dtype=np.int64)
        lt.foreach_get('polygon_index', tp)
        verts.append(co)
        tris.append(tv.reshape(-1, 3)[mask[tp]] + base)
        base += len(co)
    bvh = BVHTree.FromPolygons(np.concatenate(verts).tolist(), np.concatenate(tris).tolist())
    out, facing, rays = {}, {}, 0
    for o in objs:
        me = o.data
        n = len(me.polygons)
        hidden = np.zeros(n, bool)
        cand = candidates[o.name]
        if not cand.any():
            out[o.name] = hidden
            facing[o.name] = np.ones(n)
            continue
        co = world_coords(o)
        rot = np.array(o.matrix_world.to_3x3())
        nrm = np.empty(n * 3)
        me.polygons.foreach_get('normal', nrm)
        nrm = nrm.reshape(-1, 3) @ rot.T
        nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-12)
        cen = np.empty(n * 3)
        me.polygons.foreach_get('center', cen)
        cen = cen.reshape(-1, 3) @ rot.T + np.array(o.matrix_world.translation)
        area = np.empty(n)
        me.polygons.foreach_get('area', area)
        ls = np.empty(n, dtype=np.int64)
        me.polygons.foreach_get('loop_start', ls)
        lt = np.empty(n, dtype=np.int64)
        me.polygons.foreach_get('loop_total', lt)
        lv = np.empty(len(me.loops), dtype=np.int64)
        me.loops.foreach_get('vertex_index', lv)
        best = np.zeros(n)
        for f in np.nonzero(cand)[0]:
            pts = [cen[f]]
            if area[f] > VIS_BIG_FACE:
                for v in lv[ls[f]:ls[f] + lt[f]][:6]:
                    pts.append(cen[f] + 0.8 * (co[v] - cen[f]))
            # the most frontal unoccluded view over all probes (0 = never seen)
            for p in pts:
                p = p + nrm[f] * 0.05
                to = cams - p
                dist = np.linalg.norm(to, axis=1)
                cosv = (to @ nrm[f]) / dist
                for c in np.argsort(-cosv):
                    if cosv[c] <= max(0.02, best[f]):
                        break
                    rays += 1
                    if bvh.ray_cast(Vector(p), Vector(to[c] / dist[c]), float(dist[c]))[0] is None:
                        best[f] = cosv[c]
                        break
                if best[f] >= 0.9:
                    break
            hidden[f] = best[f] <= 0.0
        facing[o.name] = best
        out[o.name] = hidden
    log(f'visibility: {len(cams)} cameras, {rays} rays, '
        f'{sum(h.sum() for h in out.values())} of {sum(c.sum() for c in candidates.values())} candidate faces never seen')
    return out, facing


def minor_clusters(o, mask):
    """Cluster id per masked face: connected patches of masked faces, split by a
    CLUSTER_CELL grid. Faces of one cluster share one light-UV point, so their
    common corners are not split in the glb."""
    me = o.data
    n = len(me.polygons)
    ls = np.empty(n, dtype=np.int64)
    me.polygons.foreach_get('loop_start', ls)
    lt = np.empty(n, dtype=np.int64)
    me.polygons.foreach_get('loop_total', lt)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get('vertex_index', lv)
    parent = np.arange(len(me.vertices))

    def find(a):
        root = a
        while parent[root] != root:
            root = parent[root]
        while parent[a] != root:
            parent[a], a = root, parent[a]
        return root
    for f in np.nonzero(mask)[0]:
        vs = lv[ls[f]:ls[f] + lt[f]]
        r0 = find(vs[0])
        for v in vs[1:]:
            r = find(v)
            if r != r0:
                parent[r] = r0
    cen = np.empty(n * 3)
    me.polygons.foreach_get('center', cen)
    cen = cen.reshape(-1, 3)
    idx = np.nonzero(mask)[0]
    comp = np.array([find(lv[ls[f]]) for f in idx], dtype=np.int64)
    cell = np.floor(cen[idx] / CLUSTER_CELL).astype(np.int64)
    _, cid = np.unique(np.column_stack([comp, cell]), axis=0, return_inverse=True)
    out = np.full(n, -1, dtype=np.int64)
    out[idx] = cid.ravel()
    return out


# --- 1. light-map UVs -------------------------------------------------------

def make_uvs():
    scene.tool_settings.use_uv_select_sync = True
    # near: one Smart UV Project over all near groups gives a common texel
    # density; islands are then scaled per group and packed together.
    for o in near_objs:
        light_layer(o)
    edit_select(near_objs)
    bpy.ops.uv.smart_project(angle_limit=ANGLE_LIMIT, island_margin=0.0,
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    # Scale every island about its own UV position (scaling the whole layer
    # about the origin scales each island the same), then divide everything by
    # the largest factor so all islands stay inside tile 0 for the packer.
    kmax = max(ISLAND_SCALE.values())
    for o in near_objs:
        k = ISLAND_SCALE[group_of(o)] / kmax
        d = o.data.uv_layers['light'].data
        uv = np.empty(len(d) * 2)
        d.foreach_get('uv', uv)
        d.foreach_set('uv', uv * k)
    log('near: smart project done')
    # Minor faces: islands too small to hold MINOR_TEXELS texels in the final
    # atlas (window frames, sills, bevel strips, small props) and faces that
    # look straight down (building bottoms, never seen from above). A 4 px
    # margin around each of ~90k islands would not fit any atlas, so these get
    # a single UV point on the nearest major surface and take its light.
    minor = {}
    n_isl = n_minor_isl = 0
    for o in near_objs:
        g = group_of(o)
        me = o.data
        nz = np.empty(len(me.polygons) * 3)
        me.polygons.foreach_get('normal', nz)
        nz = nz.reshape(-1, 3)[:, 2]
        area = np.empty(len(me.polygons))
        me.polygons.foreach_get('area', area)
        mask = np.zeros(len(me.polygons), bool)
        if g != 'boats':
            bm = bmesh.new()
            bm.from_mesh(me)
            bm.faces.ensure_lookup_table()
            dens = (EXPECTED_DENSITY * ISLAND_SCALE[g]) ** 2
            for faces in bmesh_linked_uv_islands(bm, bm.loops.layers.uv['light']):
                idx = [f.index for f in faces]
                n_isl += 1
                if area[idx].sum() * dens < MINOR_TEXELS:
                    mask[idx] = True
                    n_minor_isl += 1
            bm.free()
            mask |= nz < DOWN_NZ
        minor[o.name] = mask
    log(f'near: {n_isl} islands, {n_minor_isl} minor; minor faces '
        f'{sum(m.sum() for m in minor.values())} of {sum(len(m) for m in minor.values())}')
    # Faces no allowed view can see take no atlas area either (boats keep theirs).
    occ = [(o, ~minor[o.name]) for o in near_objs if group_of(o) in ('town', 'landmarks', 'shore')]
    occ.append((terrain, hills.relief_faces(terrain.data)))
    cand = {o.name: (~minor[o.name]) if group_of(o) != 'boats' else np.zeros(len(minor[o.name]), bool)
            for o in near_objs}
    hidden, facing = never_seen(near_objs, cand, occ)
    frontal = {o.name: (~minor[o.name]) & (facing[o.name] >= 0.6) for o in near_objs}
    baseline = os.environ.get('ATRANI_UV_BASELINE') == '1'   # comparison only: task 2 allocation
    for o in near_objs:
        if not baseline:
            hidden_faces = hidden[o.name]
            if group_of(o) == 'town':
                me = o.data
                cls = np.empty(len(me.polygons), dtype=np.int32)
                area = np.empty(len(me.polygons))
                me.attributes['style_cls'].data.foreach_get('value', cls)
                me.polygons.foreach_get('area', area)
                # Large walls meet the slope at an angle. A small visible
                # sliver can fall between all centroid and near-corner probes.
                substantial_wall = (cls == style.SHELL) & (area >= 90.0)
                hidden_faces = hidden_faces & ~substantial_wall
                log(f'town: retained {np.count_nonzero(hidden[o.name] & substantial_wall)} large structural surfaces with atlas UVs')
            minor[o.name] |= hidden_faces
    # Islands seen only at a grazing angle need fewer texels: each island is scaled by
    # sqrt of its best viewing cosine (area-weighted over its faces), so the packer gives
    # the freed area to the facades that face the camera.
    for o in near_objs:
        if group_of(o) == 'boats' or baseline:
            continue
        me = o.data
        area = np.empty(len(me.polygons))
        me.polygons.foreach_get('area', area)
        ls = np.empty(len(me.polygons), dtype=np.int64)
        me.polygons.foreach_get('loop_start', ls)
        lt = np.empty(len(me.polygons), dtype=np.int64)
        me.polygons.foreach_get('loop_total', lt)
        d = me.uv_layers['light'].data
        uv = np.empty(len(d) * 2)
        d.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2)
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        keep = ~minor[o.name]
        for faces in bmesh_linked_uv_islands(bm, bm.loops.layers.uv['light']):
            idx = np.array([f.index for f in faces])
            idx = idx[keep[idx]]
            if not len(idx):
                continue
            w = area[idx]
            k = math.sqrt(min(1.0, max(GRAZE_MIN, float((facing[o.name][idx] * w).sum() / max(w.sum(), 1e-12)))))
            for f in idx:
                uv[ls[f]:ls[f] + lt[f]] *= k
        bm.free()
        d.foreach_set('uv', uv.ravel())
    edit_select(near_objs, {k: ~v for k, v in minor.items()})
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='ANY', scale=True,
                            margin_method='FRACTION', margin=UV_MARGIN, shape_method=NEAR_PACK)
    bpy.ops.object.mode_set(mode='OBJECT')
    # point UVs for minor faces from the nearest major face of any near group
    targets = [(o, ~minor[o.name]) for o in near_objs]
    queries = []
    for o in near_objs:
        if minor[o.name].any():
            me = o.data
            c = np.empty(len(me.polygons) * 3)
            me.polygons.foreach_get('center', c)
            c = c.reshape(-1, 3) @ np.array(o.matrix_world.to_3x3()).T + np.array(o.matrix_world.translation)
            queries.append((o, minor[o.name], c))
    point_uvs(targets, queries)
    log('near: packed', uv_density(near_objs, TARGET['near']),
        'on faces with atlas area', uv_density(near_objs, TARGET['near'], {k: ~v for k, v in minor.items()}),
        'on frontal faces (best view cos >= 0.6)', uv_density(near_objs, TARGET['near'], frontal))

    # far: the relief as one angle-based unwrap; vegetation gets a point UV.
    # Round 3: relief faces are the ones whose albedo alpha is 0 (hills.py), the rest are plants.
    me = terrain.data
    part = loose_parts(me)
    relief = hills.relief_faces(me)
    veg = ~relief
    log(f'terrain: {relief.sum()} relief faces, {veg.sum()} vegetation faces '
        f'in {len(np.unique(part[veg]))} pieces')
    light_layer(terrain)
    edit_select([terrain], {'terrain': relief})
    bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=False, correct_aspect=True,
                      margin_method='FRACTION', margin=UV_MARGIN)
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='ANY', scale=True,
                            margin_method='FRACTION', margin=UV_MARGIN, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    # round 3: more texels on the slopes around and above the town, fewer far away; then the
    # relief moves down to leave the plant strip free at the top of the atlas
    log('terrain: light UVs warped about', hills.warp_uvs(terrain, relief, hills.WARP['centre']))
    d0 = me.uv_layers['light'].data
    uv0 = np.empty(len(d0) * 2)
    d0.foreach_get('uv', uv0)
    uv0 = uv0.reshape(-1, 2)
    uv0[:, 1] *= 1 - (PLANT_STRIP + PLANT_GAP) / TARGET['far']
    d0.foreach_set('uv', uv0.ravel())

    # point UVs for vegetation: the relief texel under each piece
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    ls = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get('loop_start', ls)
    lt = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get('loop_total', lt)
    lv = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get('vertex_index', lv)
    d = me.uv_layers['light'].data
    uv = np.empty(len(d) * 2)
    d.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    me.calc_loop_triangles()
    rel_tris = [t for t in me.loop_triangles if relief[t.polygon_index]]
    bvh = BVHTree.FromPolygons([tuple(co[v]) for v in range(len(co))],
                               [tuple(t.vertices) for t in rel_tris])
    face_loops = np.repeat(np.arange(len(ls)), lt)  # polygon per loop
    loop_part = part[face_loops]
    misses = 0
    pieces = []
    for p in np.unique(part[veg]):
        loops = np.nonzero(loop_part == p)[0]
        verts = np.unique(lv[loops])
        c = co[verts].mean(axis=0)
        hit, _, ti, _ = bvh.ray_cast(Vector((c[0], c[1], 1000.0)), Vector((0, 0, -1)))
        if hit is None:
            hit, _, ti, _ = bvh.find_nearest(Vector(c))
            misses += 1
        t = rel_tris[ti]
        pieces.append((c, loops, bary_uv([Vector(co[v]) for v in t.vertices], uv[list(t.loops)], hit)))
    # Round 3: the far atlas holds albedo x light on the relief, so a plant cannot take the texel
    # under it (it would be tinted by the ground colour). Each piece gets its own 4 x 4 block in a
    # strip at the top of the atlas, holding the light-only value of that ground texel (written
    # after the bake, see plant_strip). Pieces are ordered along a Morton curve so neighbouring
    # blocks are neighbours on the ground (lower mip levels blend them).
    def morton(c):
        x = int(np.clip((c[0] - FRAME[0]) / (FRAME[2] - FRAME[0]) * 65535, 0, 65535))
        y = int(np.clip((c[1] - FRAME[1]) / (FRAME[3] - FRAME[1]) * 65535, 0, 65535))
        k = 0
        for b in range(16):
            k |= ((x >> b) & 1) << (2 * b) | ((y >> b) & 1) << (2 * b + 1)
        return k
    pieces.sort(key=lambda q: morton(q[0]))
    size = TARGET['far']
    per_row = size // PLANT_BLOCK
    rows = PLANT_STRIP // PLANT_BLOCK
    assert len(pieces) <= per_row * rows, f'{len(pieces)} plant pieces > {per_row * rows} strip blocks'
    gu = me.attributes.get('hills_ground_uv') or me.attributes.new('hills_ground_uv', 'FLOAT2', 'CORNER')
    g = np.zeros((len(me.loops), 2), np.float32)
    for i, (c, loops, ground_uv) in enumerate(pieces):
        bx, by = i % per_row, i // per_row
        uv[loops] = ((bx + 0.5) * PLANT_BLOCK / size, 1 - (by + 0.5) * PLANT_BLOCK / size)
        g[loops] = ground_uv
    gu.data.foreach_set('vector', g.ravel())
    d.foreach_set('uv', uv.ravel())
    log(f'terrain: {len(pieces)} plant pieces in the strip ({misses} fell back to nearest)',
        uv_density([terrain], TARGET['far']))
    for o in near_objs + [terrain]:
        o.select_set(False)
    return relief


# --- 2. bake ----------------------------------------------------------------

def node_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    return m, m.node_tree


def bake_material(name, image, kind='diffuse'):
    """Diffuse with Base Color = albedo; the bake target image is the active node."""
    m, nt = node_mat(name)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    if kind == 'transparent':
        bsdf = nt.nodes.new('ShaderNodeBsdfTransparent')
    else:
        bsdf = nt.nodes.new('ShaderNodeBsdfDiffuse')
        a = nt.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'albedo'
        nt.links.new(a.outputs['Color'], bsdf.inputs['Color'])
    nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = image
    nt.nodes.active = tex
    tex.select = True
    return m


def albedo_bake_material(name, image, albedo_img):
    """Relief: diffuse with Base Color = the terrain albedo atlas (light UVs); bake target active."""
    m, nt = node_mat(name)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfDiffuse')
    uvn = nt.nodes.new('ShaderNodeUVMap')
    uvn.uv_map = 'light'
    a = nt.nodes.new('ShaderNodeTexImage')
    a.image = albedo_img
    nt.links.new(uvn.outputs['UV'], a.inputs['Vector'])
    nt.links.new(a.outputs['Color'], bsdf.inputs['Color'])
    nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = image
    nt.nodes.active = tex
    tex.select = True
    return m


def emitter_material(name, strength, colour=None, phase=None):
    """albedo-diffuse surface that emits (albedo or `colour`) x strength,
    only where `_PHASE < phase` when phase is given."""
    m, nt = node_mat(name)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    a = nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'albedo'
    dif = nt.nodes.new('ShaderNodeBsdfDiffuse')
    nt.links.new(a.outputs['Color'], dif.inputs['Color'])
    if strength <= 0:
        nt.links.new(dif.outputs[0], out.inputs['Surface'])
        return m
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Strength'].default_value = strength
    if colour is None:
        nt.links.new(a.outputs['Color'], em.inputs['Color'])
    else:
        em.inputs['Color'].default_value = (*colour, 1)
    add = nt.nodes.new('ShaderNodeAddShader')
    if phase is None:
        nt.links.new(em.outputs[0], out.inputs['Surface'])
        return m
    at = nt.nodes.new('ShaderNodeAttribute')
    at.attribute_name = '_PHASE'
    lt = nt.nodes.new('ShaderNodeMath')
    lt.operation = 'LESS_THAN'
    lt.inputs[1].default_value = phase
    nt.links.new(at.outputs['Fac'], lt.inputs[0])
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(lt.outputs[0], mix.inputs['Fac'])
    nt.links.new(dif.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], add.inputs[0])
    nt.links.new(dif.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m


def lamp_material(name, night):
    """Lamps group: legacy bulbs (albedo) and festival pieces (`_GLOW`.a > 0, festival.py).
    Day: legacy bulbs are plain diffuse, festival pieces transparent (they do not exist by
    day: the browser dissolves them in with the night). Night: legacy bulbs emit albedo x
    LAMP_STRENGTH, festival pieces their glow colour x FEST_EMIT."""
    m, nt = node_mat(name)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    a = nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'albedo'
    g = nt.nodes.new('ShaderNodeAttribute')
    g.attribute_name = '_GLOW'
    fest = nt.nodes.new('ShaderNodeMath')
    fest.operation = 'GREATER_THAN'
    fest.inputs[1].default_value = 0.05
    nt.links.new(g.outputs['Alpha'], fest.inputs[0])
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(fest.outputs[0], mix.inputs['Fac'])
    if not night:
        dif = nt.nodes.new('ShaderNodeBsdfDiffuse')
        nt.links.new(a.outputs['Color'], dif.inputs['Color'])
        tr = nt.nodes.new('ShaderNodeBsdfTransparent')
        nt.links.new(dif.outputs[0], mix.inputs[1])
        nt.links.new(tr.outputs[0], mix.inputs[2])
    else:
        e0 = nt.nodes.new('ShaderNodeEmission')
        e0.inputs['Strength'].default_value = LAMP_STRENGTH
        nt.links.new(a.outputs['Color'], e0.inputs['Color'])
        e1 = nt.nodes.new('ShaderNodeEmission')
        e1.inputs['Strength'].default_value = FEST_EMIT
        nt.links.new(g.outputs['Color'], e1.inputs['Color'])
        nt.links.new(e0.outputs[0], mix.inputs[1])
        nt.links.new(e1.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    return m


def set_material(o, m):
    me = o.data
    me.materials.clear()
    me.materials.append(m)
    for s in o.material_slots:
        s.link = 'DATA'


def set_device():
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    if args.device == 'GPU':
        p = bpy.context.preferences.addons['cycles'].preferences
        try:
            p.compute_device_type = 'METAL'
            p.get_devices()
            gpus = [d for d in p.devices if d.type == 'METAL']
            for d in p.devices:
                d.use = d.type == 'METAL'
            if gpus:
                scene.cycles.device = 'GPU'
        except (TypeError, ValueError):
            pass
    log('device', scene.cycles.device)


def lum(px):
    return px[..., 0] * 0.2126 + px[..., 1] * 0.7152 + px[..., 2] * 0.0722


def get_px(img):
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def put_px(img, px):
    img.pixels.foreach_set(px.astype(np.float32).ravel())
    img.update()


def pushpull(c, w):
    """Fill texels with weight 0 from a pyramid of weighted means (any hole size)."""
    h, wd = w.shape
    if h <= 1 or wd <= 1:
        tot = max(w.sum(), 1e-9)
        return np.broadcast_to((c * w[..., None]).sum((0, 1)) / tot, c.shape).copy()
    cw = (c * w[..., None]).reshape(h // 2, 2, wd // 2, 2, 3).sum((1, 3))
    ws = w.reshape(h // 2, 2, wd // 2, 2).sum((1, 3))
    coarse = pushpull(cw / np.maximum(ws, 1e-9)[..., None], np.minimum(ws, 1.0))
    up = coarse.repeat(2, 0).repeat(2, 1)
    return c * w[..., None] + up * (1 - w[..., None])


def dilate(c, known, iters):
    """Grow `known` texels outwards by the mean of known 8-neighbours (bake margin)."""
    c = c.copy()
    known = known.copy()
    for _ in range(iters):
        acc = np.zeros_like(c)
        n = np.zeros(known.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx or dy:
                    k = np.roll(known, (dy, dx), (0, 1))
                    acc += np.roll(c, (dy, dx), (0, 1)) * k[..., None]
                    n += k
        grow = ~known & (n > 0)
        c[grow] = acc[grow] / n[grow, None]
        known |= grow
    return c, known


def repair(px, cover, valid):
    """Covered-but-invalid texels (sampled inside geometry) are refilled from
    valid ones; then the islands get an 8 px margin; the rest of the atlas a
    smooth fill (no hard black for bilinear filtering or mipmaps)."""
    rgb = px[..., :3].astype(np.float32)
    fill = pushpull(rgb, valid.astype(np.float32))
    rgb = np.where(valid[..., None], rgb, fill)
    marg, known = dilate(rgb, cover, BAKE_MARGIN)
    out = np.where(known[..., None], marg, fill)
    res = px.copy()
    res[..., :3] = out
    res[..., 3] = 1
    return res


DENOISE_SCENE = None


def denoise(img, normal_img):
    """OIDN through the compositor of a throwaway empty scene."""
    global DENOISE_SCENE
    if DENOISE_SCENE is None:
        s = bpy.data.scenes.new('denoise')
        s.render.engine = 'BLENDER_WORKBENCH'
        tree = bpy.data.node_groups.new('denoise', 'CompositorNodeTree')
        s.compositing_node_group = tree
        DENOISE_SCENE = s
    s = DENOISE_SCENE
    s.render.resolution_x, s.render.resolution_y = img.size
    s.render.resolution_percentage = 100
    tree = s.compositing_node_group
    tree.nodes.clear()
    i = tree.nodes.new('CompositorNodeImage')
    i.image = img
    n = tree.nodes.new('CompositorNodeImage')
    n.image = normal_img
    dn = tree.nodes.new('CompositorNodeDenoise')
    for inp in dn.inputs:
        if inp.name in ('HDR',):
            inp.default_value = True
        if inp.name in ('Prefilter',) and hasattr(inp, 'default_value'):
            try:
                inp.default_value = 'Accurate'
            except TypeError:
                pass
    tree.links.new(i.outputs['Image'], dn.inputs['Image'])
    tree.links.new(n.outputs['Image'], dn.inputs['Normal'])
    vw = tree.nodes.new('CompositorNodeViewer')
    tree.links.new(dn.outputs['Image'], vw.inputs[0])
    if not tree.interface.items_tree:
        tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    go = tree.nodes.new('NodeGroupOutput')
    tree.links.new(dn.outputs['Image'], go.inputs[0])
    bpy.ops.render.render(scene=s.name)
    res = bpy.data.images['Render Result']
    # The render result of a compositor-only scene: read it back through a save.
    tmp = BUILD_DIR / '_denoise.exr'
    s.render.image_settings.file_format = 'OPEN_EXR'
    s.render.image_settings.color_depth = '32'
    res.save_render(filepath=str(tmp), scene=s)
    out = bpy.data.images.load(str(tmp), check_existing=False)
    px = get_px(out)
    bpy.data.images.remove(out)
    tmp.unlink()
    return px


def save_exr(px, path):
    h, w = px.shape[:2]
    img = bpy.data.images.new(path.stem, w, h, float_buffer=True, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    put_px(img, px)
    img.filepath_raw = str(path)
    img.file_format = 'OPEN_EXR'
    s = scene.render.image_settings
    s.file_format = 'OPEN_EXR'
    s.color_depth = '16'
    s.exr_codec = 'ZIP'
    s.color_management = 'OVERRIDE'
    s.view_settings.view_transform = 'Standard'
    s.linear_colorspace_settings.name = 'Linear Rec.709'
    img.save_render(str(path), scene=scene)
    bpy.data.images.remove(img)


def plant_strip_blocks():
    """(row0, col0, ground uv) of every plant block in the far atlas (see make_uvs)."""
    me = terrain.data
    d = me.uv_layers['light'].data
    uv = np.empty(len(d) * 2)
    d.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    g = np.empty(len(me.loops) * 2, np.float32)
    me.attributes['hills_ground_uv'].data.foreach_get('vector', g)
    g = g.reshape(-1, 2)
    size = TARGET['far']
    strip = uv[:, 1] > 1 - PLANT_STRIP / size
    key = np.round(uv[strip] * size).astype(np.int64)
    _, first = np.unique(key, axis=0, return_index=True)
    out = []
    for i in first:
        cu, cv = uv[strip][i]
        col0 = int(round(cu * size - PLANT_BLOCK / 2))
        row0 = int(round(cv * size - PLANT_BLOCK / 2))
        out.append((row0, col0, g[strip][i]))
    return out


def far_combine(px, albedo_lin, blocks):
    """Round 3: relief texels = albedo x light (the browser multiplies by a white COLOR_0); every
    plant block = the light-only value of its ground texel (the plant keeps its COLOR_0)."""
    out = px.copy()
    light = px[..., :3]
    h, w = light.shape[:2]
    out[..., :3] = light * albedo_lin
    for row0, col0, (gu, gv) in blocks:
        fx, fy = gu * w - 0.5, gv * h - 0.5
        i, j = int(np.clip(np.floor(fx), 0, w - 2)), int(np.clip(np.floor(fy), 0, h - 2))
        tx, ty = fx - i, fy - j
        val = ((light[j, i] * (1 - tx) + light[j, i + 1] * tx) * (1 - ty)
               + (light[j + 1, i] * (1 - tx) + light[j + 1, i + 1] * tx) * ty)
        out[row0:row0 + PLANT_BLOCK, col0:col0 + PLANT_BLOCK, :3] = val
    return out


def flood_material(image, attribute=None):
    material, nt = node_mat('bake-festival-wash')
    target = nt.nodes.new('ShaderNodeTexImage')
    target.image = image
    nt.nodes.active = target
    emission = nt.nodes.new('ShaderNodeEmission')
    output = nt.nodes.new('ShaderNodeOutputMaterial')
    if attribute:
        colour = nt.nodes.new('ShaderNodeVertexColor')
        colour.layer_name = attribute
        nt.links.new(colour.outputs['Color'], emission.inputs['Color'])
    else:
        emission.inputs['Strength'].default_value = 0
    nt.links.new(emission.outputs[0], output.inputs['Surface'])
    return material


def bake_flood(image, cover):
    # Emission needs no bounce or shadow. The whole wall keeps its building's
    # colour while the base-night bake supplies recessed and contact shadows.
    attribute = festival.WASH_ATTRIBUTE
    wash, off = flood_material(image, attribute), flood_material(image)
    for obj in near_objs:
        set_material(obj, wash if attribute in obj.data.color_attributes else off)
    select_only(near_objs)
    scene.cycles.samples = 1
    t = time.time()
    bpy.ops.object.bake(type='EMIT', margin=0, target='IMAGE_TEXTURES', uv_layer='light', use_clear=True)
    duration = round(time.time() - t, 1)
    return duration, repair(get_px(image), cover, cover)


def bake_all(relief):
    set_device()
    # round 3: the terrain albedo atlas (hills.albedo per texel of the far UVs), before any light
    hills.bake_albedo(scene, terrain, relief, QUALITY['far'], BUILD_DIR / 'hills-fields.npz', FOCUS_XY,
                      BUILD_DIR / 'terrain-albedo.png', log=log)
    albedo_img = bpy.data.images.load(str(BUILD_DIR / 'terrain-albedo.png'), check_existing=False)
    albedo_img.colorspace_settings.name = 'sRGB'
    raw = bpy.data.images.load(str(BUILD_DIR / 'terrain-albedo.png'), check_existing=False)
    raw.colorspace_settings.name = 'Non-Color'
    a_srgb = get_px(raw)[..., :3]
    bpy.data.images.remove(raw)
    albedo_lin = np.where(a_srgb <= 0.04045, a_srgb / 12.92, ((a_srgb + 0.055) / 1.055) ** 2.4)
    assert albedo_lin.shape[0] == QUALITY['far'], 'the far atlas and the terrain albedo share their size'
    blocks = plant_strip_blocks()
    log(f'far atlas: albedo x light on the relief, {len(blocks)} plant blocks light-only')
    sz = {'near': QUALITY['near'], 'far': QUALITY['far']}
    imgs = {}
    for k in ('near', 'far'):
        img = bpy.data.images.new(f'light-{k}', sz[k], sz[k], float_buffer=True, alpha=False)
        img.colorspace_settings.name = 'Non-Color'
        imgs[k] = img
    m_near = bake_material('bake-near', imgs['near'])
    m_far = albedo_bake_material('bake-far', imgs['far'], albedo_img)
    m_veg = bake_material('bake-veg', imgs['far'], 'transparent')
    for o in near_objs:
        set_material(o, m_near)
    me = terrain.data
    me.materials.clear()
    me.materials.append(m_far)
    me.materials.append(m_veg)
    me.polygons.foreach_set('material_index', (~relief).astype(np.int32))
    O['gull'].hide_render = True

    # temporary sea plane at z = 0 (never saved)
    sea_me = bpy.data.meshes.new('bake-sea')
    x0, y0, x1, y1 = FRAME
    pad = 600
    sea_me.from_pydata([(x0 - pad, y0 - pad, 0), (x1 + pad, y0 - pad, 0),
                        (x1 + pad, y1 + pad, 0), (x0 - pad, y1 + pad, 0)], [], [(0, 1, 2, 3)])
    sea = bpy.data.objects.new('bake-sea', sea_me)
    scene.collection.objects.link(sea)
    sm, snt = node_mat('bake-sea')
    so = snt.nodes.new('ShaderNodeOutputMaterial')
    sd = snt.nodes.new('ShaderNodeBsdfDiffuse')
    sd.inputs['Color'].default_value = (*SEA_COLOUR, 1)
    snt.links.new(sd.outputs[0], so.inputs['Surface'])
    sea_me.materials.append(sm)

    # v2 style C day rig (style.DAY): low golden sun from the WSW, warm horizon, lilac
    # zenith. Set in the session only: the file keeps its own sun and world.
    day_world = style.day_rig(scene, O[SUN])
    night_world = style.gradient_world('bake-night', NIGHT_SKY['zenith'], NIGHT_SKY['horizon'],
                                       NIGHT_SKY['ground'], NIGHT_SKY['strength'])
    moon_data = bpy.data.lights.new('bake-moon', 'SUN')
    moon_data.color = MOON_COLOUR
    moon_data.energy = MOON_STRENGTH
    moon_data.angle = math.radians(8)
    moon = bpy.data.objects.new('bake-moon', moon_data)
    moon.rotation_mode = 'QUATERNION'
    moon.rotation_quaternion = Vector(MOON_DIR).normalized().to_track_quat('-Z', 'Y')
    scene.collection.objects.link(moon)
    sun = O[SUN]
    evening = bpy.data.collections[EVENING]
    glass, lamps = O['glass'], O['lamps']
    looks = {
        'day': (emitter_material('glass-day', 0), lamp_material('lamps-day', False)),
        'night': (emitter_material('glass-night', GLASS_STRENGTH, GLASS_WARM, GLASS_PHASE),
                  lamp_material('lamps-night', True)),
    }
    fest_base, fest_report = festival.night_rig(scene)
    log('festival rig', json.dumps(fest_report))

    scene.cycles.samples = QUALITY['samples']
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 4
    scene.cycles.sample_clamp_indirect = 10.0
    scene.render.bake.margin = BAKE_MARGIN
    scene.render.bake.margin_type = 'EXTEND'

    # Coverage, denoiser normal guide and validity, all without bake margin:
    # NORMAL (1 sample) marks the covered texels; AO with a short distance
    # finds texels whose sample point lies inside other geometry (wall bases
    # sunk in the ground, faces pressed against each other): they see no sky
    # within AO_DISTANCE at all, while a real dark alley still does.
    guides, cover, valid = {}, {}, {}
    day_world.light_settings.distance = AO_DISTANCE
    scene.world = day_world
    for k, objs in (('near', near_objs), ('far', [terrain])):
        select_only(objs)
        scene.cycles.samples = 1
        bpy.ops.object.bake(type='NORMAL', normal_space='OBJECT', margin=0,
                            target='IMAGE_TEXTURES', uv_layer='light', use_clear=True)
        n = get_px(imgs[k])[..., :3] * 2 - 1
        cover[k] = np.linalg.norm(n, axis=-1) < 1.3      # cleared texels read (-1,-1,-1)
        scene.cycles.samples = max(16, QUALITY['samples'] // 4)
        bpy.ops.object.bake(type='AO', margin=0, target='IMAGE_TEXTURES', uv_layer='light',
                            use_clear=True)
        ao = get_px(imgs[k])[..., 0]
        valid[k] = cover[k] & (ao > AO_VALID)
        if k == 'far':
            valid[k] = cover[k]   # the relief is a single open sheet: nothing to hide
        g = bpy.data.images.new(f'guide-{k}', *imgs[k].size, float_buffer=True, alpha=False)
        g.colorspace_settings.name = 'Non-Color'
        nn = np.ones(imgs[k].size[::-1] + (4,), np.float32)
        nn[..., :3] = n
        put_px(g, repair(nn, cover[k], cover[k]))
        guides[k] = g
        log(f'{k}: covered {cover[k].mean():.1%} of the atlas, '
            f'invalid {(cover[k] & ~valid[k]).sum() / max(cover[k].sum(), 1):.2%} of covered')
    scene.cycles.samples = QUALITY['samples']

    timings, results = {}, {}
    for when in ('day', 'night'):
        sun.hide_render = when != 'day'
        moon.hide_render = when != 'night'
        evening.hide_render = when == 'day'
        scene.world = day_world if when == 'day' else night_world
        set_material(glass, looks[when][0])
        set_material(lamps, looks[when][1])
        for o in list(evening.objects) + fest_base:
            o.hide_render = when == 'day'
        for k, objs in (('near', near_objs), ('far', [terrain])):
            select_only(objs)
            t = time.time()
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'},
                                margin=0, target='IMAGE_TEXTURES', uv_layer='light',
                                use_clear=True)
            timings[f'{when}-{k}'] = round(time.time() - t, 1)
            pixels = get_px(imgs[k])
            if when == 'day' and k == 'near':
                # A covered daylight texel with zero energy is inside another
                # surface even if the finite-distance AO sample found daylight.
                valid[k] = valid[k] & (np.max(pixels[..., :3], axis=-1) > 1e-5)
            px = repair(pixels, cover[k], valid[k])
            put_px(imgs[k], px)
            px = denoise(imgs[k], guides[k])
            px[..., 3] = 1
            px[..., :3] = np.maximum(px[..., :3], 0)
            if k == 'far':
                px = far_combine(px, albedo_lin, blocks)
            results[f'{when}-{k}'] = (px, cover[k])
            save_exr(px, BUILD_DIR / f'light-{when}-{k}.exr')
            L = lum(px)[cover[k]]
            log(f'{when} {k}: {timings[f"{when}-{k}"]} s, '
                f'p50 {np.percentile(L, 50):.3f} p99 {np.percentile(L, 99):.3f}')
    timings['flood-near'], px = bake_flood(imgs['near'], cover['near'])
    results['flood-near'] = (px, cover['near'])
    save_exr(px, BUILD_DIR / 'light-flood-near.exr')
    log(f'flood near: {timings["flood-near"]} s (emission mask)')
    return timings, results


# --- run --------------------------------------------------------------------

report_path = BUILD_DIR / 'bake.json'
relief = None
if args.stage in ('uv', 'all'):
    relief = make_uvs()
    for o in vl.objects:
        o.select_set(False)
    bpy.ops.wm.save_as_mainfile(filepath=str(WORK))  # persists the `light` UV layer only
    log('saved', WORK.name)
if args.stage in ('bake', 'all'):
    if relief is None:
        relief = hills.relief_faces(terrain.data)
    for o in near_objs + [terrain]:
        assert 'light' in o.data.uv_layers, f'{o.name} has no light UVs: run --stage uv'
    timings, res = bake_all(relief)
    report = {}
    report.update({'quality': args.quality, 'atlases': dict(TARGET, albedo=ALBEDO_SIZE),
                   'baked': {'near': QUALITY['near'], 'far': QUALITY['far'],
                             'samples': QUALITY['samples']}})
    def pct(key, q):
        px, cov = res[key]
        return float(np.percentile(lum(px)[cov], q))
    if 'day-near' in res:
        p99 = pct('day-near', 99)
        report['lightScale'] = math.ceil(p99 * 2) / 2      # 99th percentile, rounded up to 0.5
        report['p99'] = {'day-near': round(p99, 4)}
    def pct_max(key, q):
        px, cov = res[key]
        return float(np.percentile(px[..., :3].max(axis=-1)[cov], q))
    if 'night-near' in res:
        # Night light is ~100x dimmer than day: its own scale. v2 festival: from the 99th
        # percentile of the brightest CHANNEL (not luminance), so saturated colour is not
        # clipped per channel by the 8-bit sqrt encoding.
        p99n = pct_max('night-near', 99)
        report['nightScale'] = math.ceil(p99n * 20) / 20   # up to 0.05
        report['p99']['night-near'] = round(p99n, 4)
    if 'flood-near' in res:
        p99f = pct_max('flood-near', 99.5)
        report['floodScale'] = max(0.05, math.ceil(p99f * 20) / 20)
        report['p99']['flood-near'] = round(p99f, 4)
        report['atlases']['flood'] = FLOOD_SIZE
    for key, (px, cov) in res.items():   # PNG previews: value / scale, sRGB-ish gamma
        sc = {'day': report['lightScale'], 'night': report['nightScale'],
              'flood': report.get('floodScale', 1.0)}[key.split('-')[0]]
        h, w = px.shape[:2]
        v = np.ones((h, w, 4), np.float32)
        v[..., :3] = np.clip(px[..., :3] / sc, 0, 1) ** (1 / 2.2)
        img = bpy.data.images.new(f'preview-{key}', w, h, alpha=False)
        img.pixels.foreach_set(v.ravel())
        img.filepath_raw = str(BUILD_DIR / f'preview-{key}.png')
        img.file_format = 'PNG'
        img.save()
    report['timings'] = {**report.get('timings', {}), **timings}
    report['seconds'] = round(time.time() - T0, 1)
    report_path.write_text(json.dumps(report, indent=2) + '\n')
    log('done', json.dumps(report))
