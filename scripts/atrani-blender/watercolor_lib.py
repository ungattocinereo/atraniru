"""Shared parts of the watercolour pipeline: start-view camera, face classes, sea, node helpers.

Used by watercolor_ref.py (reference frames) and watercolor_bake.py (atlas bake, lines, draft
frame). Nothing here saves the .blend: every change lives in the Blender session.

Coordinates are Blender's (Z up, metres). glTF (x, y, z) = Blender (x, -z, y).
"""
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import BUILD_DIR, FRAME, ROOT  # noqa: E402
import hills  # noqa: E402
from style import CAP, GLASS, IRON, SHUTTER, TERRACE, lin  # noqa: E402

WC_BUILD = ROOT / 'build' / 'watercolor'
DOCS = ROOT / 'docs' / 'concepts' / 'watercolor-hero' / 'blender'
NEAR = ('town', 'landmarks', 'shore', 'props')

# Views. `site` is the start view of the live hero at 16:9 (framing.ts START_VIEW fitted with the
# page's --blender-town-share .69 / --blender-harbour-bottom 1.25). `manifest` is heroCamera of
# manifest.json, which framing.ts no longer uses.
VIEWS = {
    'site': {'eye': (192.38749, 357.64797, 845.99912), 'target': (-16.42520, 43.49036, 8.49717), 'fov': 12.0},
    'manifest': {'eye': (88.0, 96.0, 303.0), 'target': (16.916, 20.0, 34.639), 'fov': 25.5},
}

CLASSES = ['other', 'facades', 'roofs', 'terraces', 'majolica', 'stone', 'paving', 'beach', 'rocks', 'hills',
           'vegetation', 'shutters', 'glass', 'sea']
CLS = {n: i for i, n in enumerate(CLASSES)}
MASK = {  # flat colours of ref-classes.png (sRGB)
    'other': '#FF00FF', 'facades': '#FFD200', 'roofs': '#E6002E', 'terraces': '#00E5E5', 'majolica': '#FF8AC4',
    'stone': '#8A5A2B', 'paving': '#8C8C8C', 'beach': '#FFB27A', 'rocks': '#FFFFFF',
    'hills': '#7BE000', 'vegetation': '#006B2D', 'shutters': '#7A00E6', 'glass': '#101010',
    'sea': '#0070FF',
}


# --- mesh data ----------------------------------------------------------------

def face_data(o):
    me = o.data
    n = len(me.polygons)
    d = {}
    for key, attr, typ, dim in (('start', 'loop_start', np.int64, 1), ('total', 'loop_total', np.int64, 1),
                                ('mat', 'material_index', np.int64, 1), ('area', 'area', np.float64, 1),
                                ('normal', 'normal', np.float64, 3), ('centre', 'center', np.float64, 3)):
        a = np.empty(n * dim, typ)
        me.polygons.foreach_get(attr, a)
        d[key] = a.reshape(-1, 3) if dim == 3 else a
    return d


def corner_albedo(o):
    """(loops, 4) sRGB values 0..1 of the `albedo` layer (COLOR_0 of the glb)."""
    data = o.data.color_attributes['albedo'].data
    c = np.empty(len(data) * 4, np.float32)
    data.foreach_get('color_srgb', c)
    return c.reshape(-1, 4)


def hsv(c):
    mx, mn = c.max(1), c.min(1)
    df = np.maximum(mx - mn, 1e-9)
    r, g, b = c.T
    h = np.where(mx == r, ((g - b) / df) % 6, np.where(mx == g, (b - r) / df + 2, (r - g) / df + 4)) * 60
    return h, np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-9), 0), mx


def classify(o):
    """Class id per face, from the group, the material, `style_cls` (style.py), the normal and the colour."""
    me, f = o.data, face_data(o)
    n = len(me.polygons)
    out = np.full(n, CLS['other'])
    if o.name == 'glass':
        return np.full(n, CLS['glass'])
    if o.name in ('lamps', 'gull', 'props') or o.name.startswith('boat.'):
        return out
    mats = np.array([m.name if m else '' for m in me.materials])[f['mat']]
    col = corner_albedo(o)[f['start'], :3]
    h, s, v = hsv(col)
    nz = f['normal'][:, 2]
    green = (h > 68) & (h < 165) & (s > 0.2)
    terracotta = (h < 32) & (s > 0.42) & (v > 0.6)
    starts = lambda p: np.char.startswith(mats.astype(str), p)
    if o.name == 'terrain':
        relief = hills.relief_faces(me)
        out[:] = CLS['hills']
        out[starts('Ghiaia')] = CLS['beach']
        out[~relief] = CLS['vegetation']
        out[~relief & (s < 0.16)] = CLS['rocks']
        return out
    style = np.zeros(n, np.int64)
    if 'style_cls' in me.attributes:
        me.attributes['style_cls'].data.foreach_get('value', style)
    calce, pietra = starts('Calce'), starts('Pietra, sabbia')
    out[calce] = CLS['facades']
    if o.name in ('town', 'landmarks'):
        out[calce & (nz > 0.45)] = CLS['roofs']
        out[calce & (nz > 0.2) & terracotta] = CLS['roofs']
        out[(style == TERRACE) | ((style == CAP) & terracotta)] = CLS['roofs']
        out[style == SHUTTER] = CLS['shutters']
        out[style == GLASS] = CLS['glass']
        out[style == IRON] = CLS['other']
        out[calce & (v < 0.5) & (s < 0.25)] = CLS['other']       # railings, iron
    out[starts('Coppi')] = CLS['roofs']
    out[starts('Maiolica')] = CLS['majolica']
    out[starts('Muratura')] = CLS['stone']
    out[starts('Scoglio')] = CLS['rocks']
    out[pietra] = CLS['paving']
    out[pietra & terracotta] = CLS['roofs']
    out[(out == CLS['roofs']) & ~terracotta] = CLS['terraces']    # flat plastered roofs, copings
    if o.name == 'shore':
        out[calce] = CLS['stone']                                # arcade trims, parapets
        out[calce & (v < 0.5) & (s < 0.25)] = CLS['other']
        dark = (v < 0.69) & (h < 40) & (nz > 0.3)
        out[pietra & dark & (f['centre'][:, 2] < 4.0)] = CLS['beach']
        out[pietra & (nz < 0.4)] = CLS['stone']
        out[pietra & (h > 165) & (h < 225) & (s > 0.1)] = CLS['sea']   # the Dragone stream
    out[green & (calce | pietra) & (style != SHUTTER)] = CLS['vegetation']
    return out


def write_face_attr(o, name, values):
    a = o.data.attributes.get(name) or o.data.attributes.new(name, 'INT', 'FACE')
    a.data.foreach_set('value', np.asarray(values, np.int32))


def scene_meshes():
    return [o for o in bpy.data.objects if o.type == 'MESH']


def near_objects():
    return [bpy.data.objects[n] for n in NEAR] + sorted(
        (o for o in bpy.data.objects if o.name.startswith('boat.')), key=lambda o: o.name)


def show_all():
    for lc in bpy.context.view_layer.layer_collection.children:
        lc.exclude = False
        lc.hide_viewport = False
    for o in bpy.data.objects:
        if o.type == 'LIGHT' or o.name == 'gull':
            o.hide_render = True


def repair_points():
    """The same fixes of black point UVs that export.py applies before it writes the glb."""
    from minor_light import read_day, repair_bathing_point_light, repair_black_points, repair_dragone_sand
    day = read_day(BUILD_DIR / 'light-day-near.exr')
    repair_black_points(bpy.data.objects['town'], day)
    repair_dragone_sand(bpy.data.objects['shore'], day)
    repair_bathing_point_light(bpy.data.objects['props'], day)


# --- render set-up --------------------------------------------------------------

def set_camera(view='site', size=(2560, 1440), crop=None, percent=100):
    v = VIEWS[view]
    to_b = lambda p: Vector((p[0], -p[2], p[1]))
    eye, target = to_b(v['eye']), to_b(v['target'])
    cam = bpy.data.cameras.new('wc-cam')
    cam.sensor_fit = 'VERTICAL'
    cam.angle = math.radians(v['fov'])          # vertical field of view
    cam.clip_start, cam.clip_end = 1.0, 6000.0
    o = bpy.data.objects.new('wc-cam', cam)
    o.location = eye
    o.rotation_euler = (target - eye).to_track_quat('-Z', 'Y').to_euler()
    sc = bpy.context.scene
    sc.collection.objects.link(o)
    sc.camera = o
    r = sc.render
    r.resolution_x, r.resolution_y = size
    r.resolution_percentage = percent
    r.use_border = r.use_crop_to_border = bool(crop)
    if crop:
        r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = crop
    return o


def set_cycles(samples=32, background=(1, 1, 1)):
    """Emission-only Cycles on the GPU, no tone mapping (the site uses none)."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    p = bpy.context.preferences.addons['cycles'].preferences
    try:
        p.compute_device_type = 'METAL'
        p.get_devices()
        for d in p.devices:
            d.use = d.type == 'METAL'
        if any(d.use for d in p.devices):
            sc.cycles.device = 'GPU'
    except (TypeError, ValueError):
        pass
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 0
    sc.cycles.transparent_max_bounces = 16
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure, sc.view_settings.gamma = 0, 1
    w = bpy.data.worlds.new('wc-world')
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (*background, 1)
    sc.world = w
    return sc.cycles.device


def render(path):
    sc = bpy.context.scene
    s = sc.render.image_settings
    s.file_format, s.color_mode, s.color_depth, s.compression = 'PNG', 'RGB', '8', 90
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


# --- nodes ------------------------------------------------------------------------

class Nodes:
    """Tiny builder: values are sockets, floats or 3-tuples."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.nt = self.mat.node_tree
        self.nt.nodes.clear()

    def node(self, kind, **props):
        n = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def put(self, value, socket):
        if hasattr(value, 'is_linked'):
            self.nt.links.new(value, socket)
        elif isinstance(value, (tuple, list, np.ndarray)) and len(value) == 3 and len(socket.default_value) == 4:
            socket.default_value = (*map(float, value), 1.0)
        elif isinstance(value, (int, float)) and hasattr(socket.default_value, '__len__'):
            socket.default_value = (value,) * len(socket.default_value)
        else:
            socket.default_value = value

    def v(self, op, *args, out=0):
        n = self.node('ShaderNodeVectorMath', operation=op)
        for i, a in enumerate(args):
            self.put(a, n.inputs[i])
        return n.outputs[out]

    def m(self, op, *args, clamp=False):
        n = self.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, a in enumerate(args):
            self.put(a, n.inputs[i])
        return n.outputs[0]

    def smooth(self, x, lo, hi):
        n = self.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        for i, a in enumerate((x, lo, hi, 0.0, 1.0)):
            self.put(a, n.inputs[i])
        return n.outputs[0]

    def mix(self, t, a, b):
        n = self.node('ShaderNodeMix', data_type='VECTOR')
        self.put(t, n.inputs[0])
        self.put(a, n.inputs[4])
        self.put(b, n.inputs[5])
        return n.outputs[1]

    def vpow(self, base, exponent):
        return self.v('POWER', base, exponent)

    def vcol(self, name):
        n = self.node('ShaderNodeVertexColor', layer_name=name)
        return n.outputs['Color']

    def attr(self, name, out='Fac'):
        n = self.node('ShaderNodeAttribute', attribute_name=name)
        return n.outputs[out]

    def position(self):
        return self.node('ShaderNodeNewGeometry').outputs['Position']

    def uv(self, name):
        return self.node('ShaderNodeUVMap', uv_map=name).outputs[0]

    def image(self, img, vector, box=False, interpolation='Linear'):
        n = self.node('ShaderNodeTexImage', image=img, interpolation=interpolation)
        if box:
            n.projection, n.projection_blend = 'BOX', 0.25
        self.put(vector, n.inputs[0])
        return n.outputs['Color']

    def emit(self, colour, alpha=None):
        e = self.node('ShaderNodeEmission')
        self.put(colour, e.inputs['Color'])
        o = self.node('ShaderNodeOutputMaterial')
        if alpha is None:
            self.nt.links.new(e.outputs[0], o.inputs['Surface'])
            return self.mat
        mix = self.node('ShaderNodeMixShader')
        self.put(alpha, mix.inputs['Fac'])
        self.nt.links.new(self.node('ShaderNodeBsdfTransparent').outputs[0], mix.inputs[1])
        self.nt.links.new(e.outputs[0], mix.inputs[2])
        self.nt.links.new(mix.outputs[0], o.inputs['Surface'])
        return self.mat


def load(path, space='Non-Color'):
    img = bpy.data.images.load(str(path), check_existing=True)
    img.colorspace_settings.name = space
    return img


def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def image_from(name, rgb, space='Non-Color', is_float=True):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, float_buffer=is_float, alpha=False)
    img.colorspace_settings.name = space
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = rgb if rgb.ndim == 3 else rgb[..., None]
    img.pixels.foreach_set(px.ravel())
    img.update()
    return img


def assign(o, mat):
    o.data.materials.clear()
    o.data.materials.append(mat)
    for s in o.material_slots:
        s.link = 'DATA'
    o.data.polygons.foreach_set('material_index', np.zeros(len(o.data.polygons), np.int32))


# --- the sea ------------------------------------------------------------------------

SEA_PAD = 900.0
SHORE_REGION = (-360.0, -420.0, 330.0, 130.0)   # x0, y0, x1, y1 of the shore-distance map
SHORE_CELL = 1.0


def distance_map(mask, cap=160):
    """Chamfer distance (cells) to the nearest True cell."""
    d = np.where(mask, 0.0, 1e6).astype(np.float32)
    for _ in range(2):
        for axis_flip in (False, True):
            a = d[::-1, ::-1] if axis_flip else d
            for y in range(a.shape[0]):
                if y:
                    p = a[y - 1]
                    a[y] = np.minimum(a[y], p + 1)
                    a[y, 1:] = np.minimum(a[y, 1:], p[:-1] + 1.4142)
                    a[y, :-1] = np.minimum(a[y, :-1], p[1:] + 1.4142)
                idx = np.arange(a.shape[1])
                a[y] = np.minimum.accumulate(a[y] - idx) + idx
    return np.minimum(d, cap)


def shore_distance():
    """Metres from each sea cell to the nearest land cell (terrain or shore above z 0)."""
    verts, tris, base = [], [], 0
    for name in ('terrain', 'shore'):
        me = bpy.data.objects[name].data
        me.calc_loop_triangles()
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', co)
        t = np.empty(len(me.loop_triangles) * 3, np.int64)
        me.loop_triangles.foreach_get('vertices', t)
        verts.append(co.reshape(-1, 3))
        tris.append(t.reshape(-1, 3) + base)
        base += len(co) // 3
    bvh = BVHTree.FromPolygons(np.concatenate(verts).tolist(), np.concatenate(tris).tolist())
    x0, y0, x1, y1 = SHORE_REGION
    nx, ny = int((x1 - x0) / SHORE_CELL), int((y1 - y0) / SHORE_CELL)
    land = np.zeros((ny, nx), bool)
    down = Vector((0, 0, -1))
    for j in range(ny):
        for i in range(nx):
            hit = bvh.ray_cast(Vector((x0 + (i + .5) * SHORE_CELL, y0 + (j + .5) * SHORE_CELL, 600)), down)[0]
            land[j, i] = hit is not None and hit.z > 0.0
    return distance_map(land) * SHORE_CELL


def add_sea():
    x0, y0, x1, y1 = FRAME
    p = SEA_PAD
    me = bpy.data.meshes.new('wc-sea')
    me.from_pydata([(x0 - p, y0 - p, 0), (x1 + p, y0 - p, 0), (x1 + p, y1 + p, 0), (x0 - p, y1 + p, 0)],
                   [], [(0, 1, 2, 3)])
    o = bpy.data.objects.new('wc-sea', me)
    bpy.context.scene.collection.objects.link(o)
    return o


def shore_lookup(n, shore_img):
    """Node socket: metres to the shore at the shaded point (clamped at the region border)."""
    x0, y0, x1, y1 = SHORE_REGION
    p = n.v('DIVIDE', n.v('SUBTRACT', n.position(), (x0, y0, 0)), (x1 - x0, y1 - y0, 1))
    t = n.node('ShaderNodeTexImage', image=shore_img, extension='EXTEND')
    n.put(p, t.inputs[0])
    return n.m('MULTIPLY', t.outputs['Color'], 1.0)


# --- ink lines (Freestyle) ------------------------------------------------------------

def hexrgb(h):
    return tuple(float(c) for c in lin(h))


def split_ground():
    """Moves the beach and stream faces of `shore` to their own object, so their open borders
    (they lie on the relief) are not inked. Returns the new object."""
    src = bpy.data.objects['shore']
    ids = np.empty(len(src.data.polygons), np.int32)
    src.data.attributes['wc_class'].data.foreach_get('value', ids)
    ground = np.isin(ids, (CLS['beach'], CLS['sea']))
    part = src.copy()
    part.data = src.data.copy()
    part.name = 'shore-ground'
    src.users_collection[0].objects.link(part)
    for o, drop in ((src, ground), (part, ~ground)):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(drop)], context='FACES')
        bm.to_mesh(o.data)
        bm.free()
    return part


def freestyle(ink='#5A3F2C', thickness=1.15):
    """Brown ink: silhouettes, borders and creases of everything built; outlines only for the relief.
    Call split_ground() first."""
    sc = bpy.context.scene
    sc.render.use_freestyle = True
    sc.render.line_thickness_mode = 'ABSOLUTE'
    sc.render.line_thickness = 1.0
    vl = bpy.context.view_layer
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    fs.crease_angle = math.radians(140)          # faces meeting below this inner angle draw a line
    fs.use_culling = True
    for ls in list(fs.linesets):
        fs.linesets.remove(ls)
    groups = {'built': [], 'detail': [], 'land': []}
    for o in scene_meshes():
        if o.name in ('town', 'landmarks', 'shore'):
            groups['built'].append(o)
        elif o.name in ('props', 'glass') or o.name.startswith('boat.'):
            groups['detail'].append(o)
        elif o.name in ('terrain', 'shore-ground'):
            groups['land'].append(o)
    for name, width in (('built', thickness), ('detail', thickness * 0.6), ('land', thickness * 0.8)):
        coll = bpy.data.collections.new(f'wc-{name}')
        for o in groups[name]:
            coll.objects.link(o)
        ls = fs.linesets.new(name)
        ls.select_by_collection = True
        ls.collection = coll
        ls.select_silhouette, ls.select_border = True, name != 'land'
        ls.select_crease = name != 'land'
        ls.select_contour = False
        st = ls.linestyle
        st.color = hexrgb(ink)
        st.thickness = width
        st.thickness_position = 'CENTER'
        st.use_length_min = True
        st.length_min = 5


# --- projection ------------------------------------------------------------------------

def components(me):
    """Connected part per face (label propagation over the edges)."""
    ev = np.empty(len(me.edges) * 2, np.int64)
    me.edges.foreach_get('vertices', ev)
    a, b = ev.reshape(-1, 2).T
    lab = np.arange(len(me.vertices))
    while True:
        new = lab.copy()
        np.minimum.at(new, a, lab[b])
        np.minimum.at(new, b, lab[a])
        new = new[new]
        if np.array_equal(new, lab):
            break
        lab = new
    lv = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', lv)
    ls = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get('loop_start', ls)
    return np.unique(lab[lv[ls]], return_inverse=True)[1]


def projection(o):
    """UV layer `wc` in metres (walls: along the wall / height; flat faces: aligned with the house)
    and the corner attribute `wc_rand` (one random number per connected part)."""
    me, f = o.data, face_data(o)
    n = f['normal']
    part = components(me)
    count = part.max() + 1
    vertical = np.abs(n[:, 2]) < 0.4
    th = np.arctan2(n[:, 1], n[:, 0]) * 4
    weight = f['area'] * vertical
    angle = np.arctan2(np.bincount(part, weight * np.sin(th), count),
                       np.bincount(part, weight * np.cos(th), count)) / 4
    rng = np.random.default_rng(1837)
    rand, shift = rng.random(count), rng.random((count, 2)) * 97
    lv = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', lv)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    face = np.repeat(np.arange(len(part)), f['total'])
    p = co.reshape(-1, 3)[lv]
    length = np.maximum(np.hypot(n[:, 0], n[:, 1]), 1e-6)
    tx, ty = (-n[:, 1] / length)[face], (n[:, 0] / length)[face]
    wall = np.column_stack([p[:, 0] * tx + p[:, 1] * ty, p[:, 2]])
    c, s = np.cos(angle[part])[face], np.sin(angle[part])[face]
    roof = np.column_stack([p[:, 0] * c + p[:, 1] * s, -p[:, 0] * s + p[:, 1] * c])
    uv = np.where((np.abs(n[:, 2]) < 0.6)[face][:, None], wall, roof) + shift[part][face]
    layer = me.uv_layers.get('wc') or me.uv_layers.new(name='wc', do_init=False)
    layer.data.foreach_set('uv', uv.astype(np.float32).ravel())
    a = me.attributes.get('wc_rand') or me.attributes.new('wc_rand', 'FLOAT', 'CORNER')
    a.data.foreach_set('value', rand[part][face].astype(np.float32))


def corner_rand(o):
    """The per-part random number of projection(), one per corner."""
    a = np.empty(len(o.data.loops), np.float32)
    o.data.attributes['wc_rand'].data.foreach_get('value', a)
    return a


# --- atlas filling (same method as bake.py) -----------------------------------------------

def pushpull(c, w):
    """Fills texels of weight 0 from a pyramid of weighted means (any hole size)."""
    h, wd = w.shape
    if h <= 1 or wd <= 1:
        return np.broadcast_to((c * w[..., None]).sum((0, 1)) / max(w.sum(), 1e-9), c.shape).copy()
    cw = (c * w[..., None]).reshape(h // 2, 2, wd // 2, 2, 3).sum((1, 3))
    ws = w.reshape(h // 2, 2, wd // 2, 2).sum((1, 3))
    up = pushpull(cw / np.maximum(ws, 1e-9)[..., None], np.minimum(ws, 1.0)).repeat(2, 0).repeat(2, 1)
    return c * w[..., None] + up * (1 - w[..., None])


def dilate(c, known, iters):
    c, known = c.copy(), known.copy()
    for _ in range(iters):
        acc, n = np.zeros_like(c), np.zeros(known.shape, np.float32)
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


def fill_atlas(rgb, cover, margin=8):
    smooth = pushpull(rgb, cover.astype(np.float32))
    marg, known = dilate(rgb, cover, margin)
    return np.where(known[..., None], marg, smooth)


def edge_distance(cover, cap=8):
    """Texels from each covered texel to the border of its island (1 = on the border)."""
    d, inside = np.zeros(cover.shape, np.float32), cover.copy()
    for _ in range(cap):
        d += inside
        inside = inside & np.roll(inside, 1, 0) & np.roll(inside, -1, 0) & np.roll(inside, 1, 1) & np.roll(inside, -1, 1)
    return d


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n')
