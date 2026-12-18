"""T10: hide the Christmas objects (the old pipeline's festival.py / festival_details.py output, merged into `lamps`).

They are separated by island from `lamps` into gk_festival_* objects in the collection 'gaku_festival', which is hidden in
render and viewport. Nothing is deleted, only moved. Pieces (measured in Atrani-web.blend):
  lettering  'La Magia del Natale' + comet/stars: every vertex with _GLOW kind 4 (hand-drawn projections on the hillside)
  tree       the Christmas tree on the waterfront (island 193 and its ornament stars), plan (-8.6, 23.6)
  sleigh     sleigh with reindeer, wire sculptures at x -14..-1, y 11.5..14.5, z 13.5..17
  garland    the icicle garland around the apse ledge (kind 6, z 27-28)
  festoon    the light festoon along the SS163 sea parapet: 8 sagging cables (24-vertex islands, z 14.6-15.5) and the
             string of 66 bulbs above the road (6-vertex islands 0.22 m across, z 16.6-17.2), x -36..38
The tall twelve-vertex 'spindles' above the slopes are terrain islands sitting on the ground (cypress trees), not
decorations, so they are not touched.
"""
import bmesh
import bpy
import numpy as np

import gk

COLL = 'gaku_festival'


def _kinds(me):
    g = np.empty(len(me.vertices) * 4)
    me.attributes['_GLOW'].data.foreach_get('color', g)
    return np.rint(g.reshape(-1, 4)[:, 3] * 10).astype(int)


def run():
    lamps = bpy.data.objects['lamps']
    me = lamps.data
    kind = _kinds(me)
    boxes, labels = gk.island_boxes(lamps)
    mask = {'lettering': kind == 4, 'garland': kind == 6}
    tree = np.zeros(len(me.vertices), bool)
    sleigh = np.zeros(len(me.vertices), bool)
    festoon = np.zeros(len(me.vertices), bool)
    for i, n, mn, mx in boxes:
        c = (mn + mx) / 2
        if -14.0 < c[0] < -4.0 and 19.0 < c[1] < 28.0 and mn[2] >= 5.0 and mx[2] <= 29.0 and kind[labels == i].max() != 4:
            tree |= labels == i
        if -14.5 < c[0] < -0.5 and 11.0 < c[1] < 15.0 and 13.0 <= mn[2] and mx[2] <= 18.5 and kind[labels == i].max() != 4:
            sleigh |= labels == i
        d = mx - mn
        if -37.0 < c[0] < 39.0 and -11.0 < c[1] < 9.0:
            if n == 24 and mn[2] > 14.0 and mx[2] < 16.0 and d[2] < 1.5:
                festoon |= labels == i
            if n == 6 and 0.2 < d[0] < 0.24 and 16.5 < c[2] < 17.3:
                festoon |= labels == i
    mask['tree'] = tree
    mask['festoon'] = festoon
    mask['sleigh'] = sleigh
    coll = bpy.data.collections.get(COLL)
    if coll is None:
        coll = bpy.data.collections.new(COLL)
        bpy.context.scene.collection.children.link(coll)
    taken = np.zeros(len(me.vertices), bool)
    pieces = []
    for name in ('lettering', 'tree', 'sleigh', 'garland', 'festoon'):
        m = mask[name] & ~taken
        taken |= m
        pieces.append((name, m))
    # build each piece from the faces fully inside its mask, then delete those verts from lamps
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    mats = [m for m in me.materials]
    made = {}
    for name, m in pieces:
        faces = [f for f in bm.faces if all(m[v.index] for v in f.verts)]
        vids = sorted({v.index for f in faces for v in f.verts})
        remap = {v: k for k, v in enumerate(vids)}
        co = [tuple(bm.verts[v].co) for v in vids]
        pf = [tuple(remap[v.index] for v in f.verts) for f in faces]
        nme = bpy.data.meshes.new('gk_festival_' + name)
        nme.from_pydata(co, [], pf)
        for mt in mats:
            nme.materials.append(mt)
        if pf:
            nme.polygons.foreach_set('material_index', [f.material_index for f in faces])
        nme.update()
        ob = bpy.data.objects.new('gk_festival_' + name, nme)
        coll.objects.link(ob)
        ob.hide_render = True; ob.hide_viewport = True
        made[name] = (len(pf), len(vids))
    dv = [bm.verts[i] for i in range(len(bm.verts)) if taken[i]]
    bmesh.ops.delete(bm, geom=dv, context='VERTS')
    bm.to_mesh(me); bm.free(); me.update()
    coll.hide_render = True; coll.hide_viewport = True
    for lc in bpy.context.view_layer.layer_collection.children:
        if lc.name == COLL:
            lc.hide_viewport = True
    gk.log('T10 festival hidden (faces, verts):', made)
