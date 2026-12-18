"""Shared helpers for the stage-1 geometry modules (run inside Blender).

World metres, x east, y north, sea z = 0. Seed 20261218 for anything random.
"""
import math
import random
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]          # the worktree; blends live in the main folder
MAIN = Path('/Users/greg/Documents/Code/Atraniru')
WEB = MAIN / 'blender' / 'Atrani-web.blend'          # never written
GAKU = MAIN / 'blender' / 'Atrani-gaku.blend'
SEED = 20261218
COLL = 'gaku_stage1'
LOG = []


def log(*a):
    s = ' '.join(str(x) for x in a)
    LOG.append(s)
    print('[gk]', s, flush=True)


def rng(tag=''):
    return random.Random(f'{SEED}:{tag}')


def coll():
    c = bpy.data.collections.get(COLL)
    if c is None:
        c = bpy.data.collections.new(COLL)
        bpy.context.scene.collection.children.link(c)
    return c


def mat(name, rgb=(0.86, 0.85, 0.83)):
    """Get or make a plain material (stage 1 is clay; names describe the part for later stages)."""
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        m.diffuse_color = (*rgb, 1)
    return m


def islands(obj):
    """Connected vertex islands of a mesh: returns (labels per vertex, count)."""
    me = obj.data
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
    roots = np.array([find(i) for i in range(n)])
    _, labels = np.unique(roots, return_inverse=True)
    return labels, labels.max() + 1 if n else 0


def island_boxes(obj):
    """[(label, nverts, min xyz, max xyz)] in world space (merged meshes have identity transforms)."""
    me = obj.data
    co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    M = np.array(obj.matrix_world)
    co = co @ M[:3, :3].T + M[:3, 3]
    labels, k = islands(obj)
    out = []
    order = np.argsort(labels)
    sl = labels[order]
    starts = np.searchsorted(sl, np.arange(k))
    ends = np.searchsorted(sl, np.arange(k), side='right')
    for i in range(k):
        idx = order[starts[i]:ends[i]]
        c = co[idx]
        out.append((i, len(idx), c.min(0), c.max(0)))
    return out, labels


def delete_islands(obj, pred, tag):
    """Delete every connected island whose (nverts, min, max) satisfies pred. Returns count."""
    boxes, labels = island_boxes(obj)
    kill = {i for i, n, mn, mx in boxes if pred(n, mn, mx)}
    if not kill:
        log(f'{tag}: deleted 0 islands from {obj.name}')
        return 0
    bm = bmesh.new(); bm.from_mesh(obj.data); bm.verts.ensure_lookup_table()
    dv = [bm.verts[i] for i in range(len(bm.verts)) if labels[i] in kill]
    bmesh.ops.delete(bm, geom=dv, context='VERTS')
    bm.to_mesh(obj.data); bm.free(); obj.data.update()
    log(f'{tag}: deleted {len(kill)} islands ({len(dv)} verts) from {obj.name}')
    return len(kill)


def delete_faces(obj, pred, tag):
    """Delete faces whose world centre (x,y,z) and normal satisfy pred(c, n)."""
    bm = bmesh.new(); bm.from_mesh(obj.data)
    M = obj.matrix_world
    df = [f for f in bm.faces if pred(M @ f.calc_center_median(), f.normal)]
    bmesh.ops.delete(bm, geom=df, context='FACES')
    bm.to_mesh(obj.data); bm.free(); obj.data.update()
    log(f'{tag}: deleted {len(df)} faces from {obj.name}')
    return len(df)


_BVH = {}


def bvh(name):
    if name not in _BVH:
        ob = bpy.data.objects[name]; me = ob.data; M = ob.matrix_world
        _BVH[name] = BVHTree.FromPolygons([M @ v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    return _BVH[name]


def forget(name=None):
    if name:
        _BVH.pop(name, None)
    else:
        _BVH.clear()


def ground_z(x, y, names=('terrain',), top=600.0, default=None):
    """Highest hit straight down at (x, y) over the given objects."""
    best = None
    for n in names:
        hit = bvh(n).ray_cast(Vector((x, y, top)), Vector((0, 0, -1)))[0]
        if hit is not None and (best is None or hit.z > best):
            best = hit.z
    return best if best is not None else default


def polyline_resample(pts, step):
    """Resample a 2D/3D polyline at roughly `step` metres; returns list of Vectors (3D, z linear)."""
    P = [Vector((p[0], p[1], p[2] if len(p) > 2 else 0.0)) for p in pts]
    out = [P[0]]
    for a, b in zip(P, P[1:]):
        L = (b - a).xy.length
        k = max(1, int(math.ceil(L / step)))
        for i in range(1, k + 1):
            out.append(a.lerp(b, i / k))
    return out
