"""Style stage: watercolour + ink finished frames of Atrani (spec blender-tz.md 5-7, 10; work order style1-task.md).

Run:
  Blender -b blender/Atrani-gaku.blend --python .gaku-worktree/scripts/atrani-gaku/style1.py -- OUTDIR [views] [width]
Opens the file, changes it in memory only. Never saves blender/Atrani*.blend (a copy may go to Atrani-gaku-style.blend).
Pipeline per camera: sheet mask -> camera -> baked ink (Line Art -> static GP) -> EEVEE render (fills, Emission only)
-> numpy: alpha over paper, K-raw, grain, jpg. Extra passes for the check script: paint and cast masks.
"""
import bpy, math, sys, time, json, os, subprocess
import numpy as np
from mathutils import Vector

SEED = 20261218
COVER_FAR = 230.0
ROOT = '/Users/greg/Documents/Code/Atraniru/'
TEX = ROOT + '3dTextures/Generated Image December 12, 2026 - '
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else ROOT + 'build/atrani-gaku/review/style2'
VIEWS = argv[1].split(',') if len(argv) > 1 and argv[1] not in ('', 'all') else ['K1']
W = int(argv[2]) if len(argv) > 2 else 2560
H = W * 9 // 16
S = W / 2560.0                       # all pixel sizes scale with this
# Final website hero (GK_HERO=desktop|tablet|phone): K1 eye, only lens, aspect and aim change, the dome of the church
# sits at a fixed fraction of the frame. GK_FULLBLEED=1: no paper sheet, the painting fills the frame.
FULL = os.environ.get('GK_FULLBLEED') == '1'
GK_HERO = os.environ.get('GK_HERO', '')
#        name: (width, height, horizontal fov, dome x, dome y as fractions of the frame)
HERO_DEF = {'desktop': (6400, 2743, 17.0, 0.72, 0.45), 'tablet': (3200, 2400, 8.0, 0.60, 0.45), 'phone': (1800, 3200, 4.4, 0.55, 0.43)}
# Live 3D projectors (live3d-plan.md): GK_HERO=live GK_LIVE="width,height,fov_h,dome_x,dome_y,azimuth_offset";
# GK_NOINK=1 leaves the ink out of the final frame (the browser draws it as 3D strokes); GK_LIVE_EXPORT=dir writes
# the geometry (GLB), the ink strokes and the camera for the browser.
LIVE_AZ = 0.0
if GK_HERO == 'live':
    _lv = [float(q) for q in os.environ['GK_LIVE'].split(',')]
    HERO_DEF['live'] = (int(_lv[0]), int(_lv[1]), _lv[2], _lv[3], _lv[4])
    LIVE_AZ = _lv[5]
NOINK = os.environ.get('GK_NOINK') == '1'
# contrast / shadow knobs (live3d-plan.md section 7); 1.0 and 1.13 are the signed-off look
# GK_LOOK=italy (round 3, owner: "Italian vibe, less green, graphic light"): bright even light, coloured facades, less green, light
# coloured cast shadows. Unset: the signed-off look.
ITALY = os.environ.get('GK_LOOK', '') in ('italy', 'target')
# GK_LOOK=target (round 5): italy, graded to the owner's painted target (greg-target-2026-12-19): richer warm light, cyan-blue sea, olive-yellow slopes
TARGET = os.environ.get('GK_LOOK', '') == 'target'
TG_GAMMA = float(os.environ.get('GK_TG_GAMMA', '1.4'))      # target grade: darker mids
TG_WARM = (1.0, 0.995, 0.985)
TG_SAT = float(os.environ.get('GK_TG_SAT', '1.26'))   # target grade: land saturation (blue-dominant pixels keep 1.46)
GK_SHADOW = float(os.environ.get('GK_SHADOW', ('1.6' if TARGET else '1.05') if ITALY else '1.0'))        # multiplier for cast shadow strength, own (shadow side) tint and occlusion
GK_CONTRAST = float(os.environ.get('GK_CONTRAST', ('1.2' if TARGET else '1.12') if ITALY else '1.13'))    # slope of the final curve around mid grey 0.55
LIVE_EXPORT = os.environ.get('GK_LIVE_EXPORT', '')
if GK_HERO:
    _hw, _hh, HERO_FOV, HERO_FX, HERO_FY = HERO_DEF[GK_HERO]
    W = int(argv[2]) if len(argv) > 2 else _hw
    H = int(round(W * _hh / _hw))
    # line, dab and blur sizes stay the same in metres of the scene as in K1 at 2560 px (fov 15)
    S = (W / math.tan(math.radians(HERO_FOV) / 2)) / (2560.0 / math.tan(math.radians(15.0) / 2))
    VIEWS = ['HERO']
SAMPLES = int(os.environ.get('GK_SAMPLES', '128' if W >= 2000 else '16'))
OUT = OUT.rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
MAGICK = '/opt/homebrew/bin/magick'
T0 = time.time()
LOG = lambda *a: print('STYLE2', *a, flush=True)

# name: (azimuth, elevation, distance, target, fov)   (copied from clay.py VIEWS)
CAMS = {
    'K1': (14.0, 19.5, 1650, (0, 30, 30), 15.0),
    'K2': (14.0, 10.0, 1650, (0, 30, 30), 14.0),
    'K3': (27.0, 16.5, 1500, (30, 25, 30), 12.5),
    'CHURCH': (20.0, 12.0, 500, (70, 15, 50), 13.0),
}
if GK_HERO:
    CAMS['HERO'] = (CAMS['K1'][0] + LIVE_AZ,) + CAMS['K1'][1:4] + (HERO_FOV,)
HERO_AIM = {}
# line weight factor: the hero frames came out about 1.5x heavier than K1 at the same zoom
INK_W = float(os.environ.get('GK_INK_W', '0.68' if GK_HERO else '1.0'))
SUN_AZ, SUN_EL = 240.0, 30.0
# colour test variants (cumulative), default '' = signed-off style3 unchanged:
# A light and shadow (low side sun, three value steps), B + warm light / cobalt shadow, C + depth, detail protection, occlusion
GK_VARIANT = os.environ.get('GK_VARIANT', '').upper()
VLV = {'': 0, 'A': 1, 'B': 2, 'C': 3, 'D': 3, 'CD': 3}[GK_VARIANT]
# broken colour (optical mixing) strength: D full, CD half (style4 recommended mix)
BROKEN = {'D': 1.0, 'CD': 0.5}.get(GK_VARIANT, 0.0)
if VLV:
    CHURCH_SUN = (252.0, 30.0)
    SUN_AZ, SUN_EL = float(os.environ.get('GK_SUN_AZ', '200' if ITALY else '215')), (float(os.environ.get('GK_SUN_EL', '62')) if ITALY else 30.0)       # one sun for all cameras: 252 put the town in own shadow from K1-K3


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (1,)


PALETTE = os.environ.get('GK_PALETTE', 'amalfi')      # 'amalfi' (default) or 'gaku'
AM = PALETTE == 'amalfi'
PAPER_HEX = '#FBF8F1'
PAPER_RGB = np.array([int(PAPER_HEX[i:i + 2], 16) / 255 for i in (1, 3, 5)])
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE'
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'
sc.view_settings.exposure = 0.0
sc.view_settings.gamma = 1.0
sc.display_settings.display_device = 'sRGB'
sc.sequencer_colorspace_settings.name = 'sRGB'

# ---------------------------------------------------------------- scene
az, el = math.radians(SUN_AZ), math.radians(SUN_EL)
TO_SUN = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
for o in bpy.data.objects:
    if o.type == 'LIGHT':
        o.hide_render = True
        o.hide_viewport = True
    if o.name == 'gull':
        o.hide_render = True
for c in bpy.data.collections:
    if c.name == 'gaku_festival':
        c.hide_render = True
        c.hide_viewport = True

ld = bpy.data.lights.new('gk_sun', 'SUN')
ld.energy = math.pi
ld.angle = math.radians(2.5)
ld.use_shadow = True
try:
    ld.use_shadow_jitter = True
except Exception as e:
    LOG('shadow jitter', e)
sun = bpy.data.objects.new('gk_sun', ld)
sc.collection.objects.link(sun)
sun.rotation_euler = TO_SUN.to_track_quat('Z', 'Y').to_euler()

wn = sc.world.node_tree if sc.world and sc.world.use_nodes else None
if wn:
    for n in wn.nodes:
        if n.bl_idname == 'ShaderNodeBackground':
            for l in list(n.inputs[0].links):
                wn.links.remove(l)
            n.inputs[0].default_value = (0, 0, 0, 1)
            n.inputs[1].default_value = 0.0
sc.render.film_transparent = True
ee = sc.eevee
ee.taa_render_samples = SAMPLES
for k, v in (('use_shadows', True), ('use_raytracing', False), ('use_fast_gi', False),
             ('shadow_ray_count', 3), ('shadow_step_count', 8)):
    try:
        setattr(ee, k, v)
    except Exception as e:
        LOG('eevee', k, e)
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'
sc.render.image_settings.color_depth = '16'
sc.render.use_compositing = False
sc.render.use_sequencer = False
try:
    sc.render.dither_intensity = 0.0
except Exception:
    pass

bpy.ops.mesh.primitive_plane_add(size=3000, location=(0, 0, 0.0))
sea = bpy.context.active_object
sea.name = 'gk_sea'
for c in list(sea.users_collection):
    c.objects.unlink(sea)
sc.collection.objects.link(sea)

cd = bpy.data.cameras.new('gk_cam')
cam = bpy.data.objects.new('gk_cam', cd)
sc.collection.objects.link(cam)
sc.camera = cam
cd.clip_start, cd.clip_end, cd.sensor_fit = 5, 6000, 'HORIZONTAL'


def set_camera(name):
    a, e, d, tgt, fov = CAMS[name]
    a_r, e_r = math.radians(a), math.radians(e)
    t = Vector(tgt)
    eye = t + d * Vector((math.sin(a_r) * math.cos(e_r), -math.cos(a_r) * math.cos(e_r), math.sin(e_r)))
    cam.location = eye
    cam.rotation_euler = (t - eye).to_track_quat('-Z', 'Y').to_euler()
    cd.angle = math.radians(fov)
    bpy.context.view_layer.update()
    if name == 'HERO':
        # aim so that the dome centre lands on (HERO_FX, HERO_FY); the eye does not move
        if 'pts' not in HERO_AIM:
            lmv = np.array([bpy.data.objects['landmarks'].matrix_world @ v_.co for v_ in bpy.data.objects['landmarks'].data.vertices])
            dmi = [i_ for i_, m_ in enumerate(bpy.data.objects['landmarks'].data.materials) if m_ and 'cupola' in m_.name.lower() or (m_ and 'dome' in m_.name.lower()) or (m_ and 'maiolic' in m_.name.lower())]
            me_ = bpy.data.objects['landmarks'].data
            dv = np.array([lmv[vi] for p_ in me_.polygons if p_.material_index in dmi for vi in p_.vertices]) if dmi else np.zeros((0, 3))
            tw = np.concatenate([[o_.matrix_world @ v_.co for v_ in o_.data.vertices] for o_ in bpy.data.objects if o_.name.startswith('gk_tower_')])
            tw = np.array(tw)
            HERO_AIM['pts'] = {'dome_centre': dv.mean(0) if len(dv) else None, 'tower_top': np.array([tw[:, 0].mean(), tw[:, 1].mean(), tw[:, 2].max()])}
        dome = HERO_AIM['pts']['dome_centre']
        tt = Vector(dome)
        for _ in range(8):
            cam.rotation_euler = (tt - eye).to_track_quat('-Z', 'Y').to_euler()
            bpy.context.view_layer.update()
            px_, z_ = project(np.array(dome)[None])
            ex, ey = px_[0, 0] / W - HERO_FX, px_[0, 1] / H - HERO_FY
            mw = cam.matrix_world
            right, up = Vector(mw.col[0][:3]), Vector(mw.col[1][:3])
            wpx = 2 * z_[0] * math.tan(cd.angle / 2)          # metres across the frame width at the dome
            tt = tt + right * (ex * wpx) - up * (ey * wpx * H / W)
        HERO_AIM['px'] = {k_: [round(float(q), 1) for q in project(np.array(v_)[None])[0][0]] for k_, v_ in HERO_AIM['pts'].items()}


def project(pts, name=None):
    """world points (n,3) -> pixel coords (n,2) from top-left, depth."""
    pts = np.asarray(pts, float).reshape(-1, 3)
    m = np.array(cam.matrix_world.inverted())
    v = pts @ m[:3, :3].T + m[:3, 3]
    f = 1.0 / math.tan(cd.angle / 2)
    z = np.maximum(-v[:, 2], 1e-6)
    u = f * v[:, 0] / z
    vv = f * (W / H) * v[:, 1] / z
    return np.stack([(u + 1) / 2 * W, (1 - vv) / 2 * H], 1), z


# FOCUS: snap to the apse wall by a ray from the K3 eye
set_camera('K3')
FOCUS = Vector((58, 6, 22))
dg = bpy.context.evaluated_depsgraph_get()
eye3 = Vector(cam.location)
dirv = (FOCUS - eye3).normalized()
ok, loc, nrm, idx, ob, mtx = sc.ray_cast(dg, eye3, dirv)
FOCUS_NOTE = 'start (58,6,22)'
if ok and (loc - FOCUS).length < 15:
    FOCUS = Vector(loc)
    FOCUS_NOTE = 'ray hit %s on %s' % (tuple(round(x, 1) for x in loc), ob.name)
else:
    FOCUS_NOTE = 'ray hit %s on %s rejected (too far), kept start' % (tuple(round(x, 1) for x in loc) if ok else None, ob.name if ok else None)
LOG('FOCUS', tuple(FOCUS), FOCUS_NOTE)
fe = bpy.data.objects.new('FOCUS', None)
fe.location = FOCUS
sc.collection.objects.link(fe)


def cover_of(d, c0, c1):
    t = np.clip((d - 25.0) / (COVER_FAR - 25.0), 0, 1)
    return c0 + (c1 - c0) * t


# ---------------------------------------------------------------- per-building attributes (section 5)
def components(me):
    nv = len(me.vertices)
    ed = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get('vertices', ed)
    ed = ed.reshape(-1, 2)
    lab = np.arange(nv, dtype=np.int32)
    a, b = ed[:, 0], ed[:, 1]
    while True:
        m = np.minimum(lab[a], lab[b])
        new = lab.copy()
        np.minimum.at(new, a, m)
        np.minimum.at(new, b, m)
        new = new[new]                          # pointer jumping
        if np.array_equal(new, lab):
            break
        lab = new
    return lab


def mesh_arrays(o):
    me = o.data
    nv = len(me.vertices)
    v = np.empty(nv * 3)
    me.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3)
    npoly = len(me.polygons)
    pc = np.empty(npoly * 3)
    me.polygons.foreach_get('center', pc)
    pc = pc.reshape(-1, 3)
    nl = len(me.loops)
    lv = np.empty(nl, np.int32)
    me.loops.foreach_get('vertex_index', lv)
    ls = np.empty(npoly, np.int32)
    me.polygons.foreach_get('loop_start', ls)
    return v, pc, lv, ls


BODIES = []   # (xmin,ymin,xmax,ymax,zmin,zmax,vol,seed,tint,cb)
BAKE_NAMES = ['town', 'landmarks', 'shore', 'gk_left_houses', 'gk_long_house', 'gk_white_house', 'gk_bando', 'gk_left_H4']
body_counts = {}


def set_face_attr(me, name, arr):
    if name in me.attributes:
        me.attributes.remove(me.attributes[name])
    at = me.attributes.new(name, 'FLOAT', 'FACE')
    at.data.foreach_set('value', arr.astype(np.float32))


def bake_bodies(o, k):
    me = o.data
    v, pc, lv, ls = mesh_arrays(o)
    lab = components(me)
    flab = lab[lv[ls]]
    ids, inv = np.unique(flab, return_inverse=True)
    n = len(ids)
    vl = lab                                     # per vertex
    vids = np.searchsorted(ids, vl)
    vmin = np.full((n, 3), 1e9)
    vmax = np.full((n, 3), -1e9)
    np.minimum.at(vmin, vids, v)
    np.maximum.at(vmax, vids, v)
    size = vmax - vmin
    vol = size[:, 0] * size[:, 1] * size[:, 2]
    cen = np.zeros((n, 3))
    cnt = np.bincount(inv, minlength=n)
    for ax in range(3):
        cen[:, ax] = np.bincount(inv, weights=pc[:, ax], minlength=n) / np.maximum(cnt, 1)
    body = vol >= 150.0
    owner = np.arange(n)
    small = np.where(~body)[0]
    bodies = np.where(body)[0]
    order = bodies[np.argsort(vol[bodies])]
    assigned = np.zeros(n, bool)
    for b in order:
        if len(small) == 0:
            break
        m = (~assigned[small]) & (cen[small, 0] > vmin[b, 0] - 0.5) & (cen[small, 0] < vmax[b, 0] + 0.5) & \
            (cen[small, 1] > vmin[b, 1] - 0.5) & (cen[small, 1] < vmax[b, 1] + 0.5) & \
            (cen[small, 2] > vmin[b, 2] - 1.5) & (cen[small, 2] < vmax[b, 2] + 3.0)
        idx = small[m]
        owner[idx] = b
        assigned[idx] = True
    rs = np.random.RandomState(SEED + 17 * k)
    seeds = rs.random_sample(n)
    tints = np.random.RandomState(SEED + 31 * k + 5).random_sample(n)
    d = np.linalg.norm(cen - np.array(FOCUS), axis=1)
    cb = np.ones_like(d)
    WTS = (np.array([0.13, 0.13, 0.14, 0.12, 0.15, 0.12, 0.12, 0.09]) if ITALY else np.full(8, 0.125)) if AM else np.array([0.20, 0.16, 0.16, 0.14, 0.08, 0.08, 0.10, 0.08])
    st = np.searchsorted(np.cumsum(WTS), tints).clip(0, 7)
    rr = np.random.RandomState(SEED + 55 * k)
    bl = list(bodies[np.argsort(cen[bodies, 0])])
    for ii, bb in enumerate(bl):
        for _t in range(8):
            near = [q for q in bl[:ii] if np.hypot(*(cen[q, :2] - cen[bb, :2])) < 12 and st[q] == st[bb] and (st[bb] >= (2 if ITALY else 4) or not AM)]
            if not near:
                break
            st[bb] = rr.choice(8, p=WTS)
    if ITALY:
        # round 4: coloured houses are single accents between white ones, never blocks; big bodies are never yellow
        _kept = []
        for bb in bl:
            if st[bb] < 2:
                continue
            _big = size[bb, 0] * size[bb, 1] > 150.0
            if _big and st[bb] in (3, 5):
                st[bb] = rr.choice([0, 1])
                continue
            _c = cen[bb, :2]
            _near = [q for q in _kept if np.hypot(*(cen[q, :2] - _c)) < 2.5]
            _pink = st[bb] in (4, 6) and any(st[q] in (4, 6) and np.hypot(*(cen[q, :2] - _c)) < 12.0 for q in _kept)
            if _near or _pink:
                st[bb] = rr.choice([0, 1])
            else:
                _kept.append(bb)
        LOG('italy facades: white/cream share', float((st[bodies] < 2).mean()), 'bodies', len(bodies))
    else:
        st[cen[:, 0] < -75.0] %= 4          # west side of town is white and cream
    if o.name == 'landmarks':
        st[:] = 0 if AM else 5
    if o.name == 'gk_white_house':
        st[:] = 1
    tints = (st + 0.5) / 8.0
    own_seed = seeds[owner]
    own_tint = tints[owner]
    own_cb = cb[owner]
    set_face_attr(me, 'gk_seed', own_seed[inv])
    set_face_attr(me, 'gk_t', own_tint[inv])
    set_face_attr(me, 'gk_pw', np.full(len(inv), 2.0 if o.name in ('landmarks',) else 1.0))
    set_face_attr(me, 'gk_cb', own_cb[inv])
    set_face_attr(me, 'gk_own', (body | assigned)[owner * 0 + np.arange(n)][inv].astype(np.float32))
    set_face_attr(me, 'gk_isbody', body[inv].astype(np.float32))
    set_face_attr(me, 'gk_zmin', vmin[:, 2][owner][inv])
    set_face_attr(me, 'gk_zmax', vmax[:, 2][owner][inv])
    bc = ((vmin + vmax) / 2)[owner][inv]
    for ax, nm in enumerate(('gk_cx', 'gk_cy', 'gk_cz')):
        set_face_attr(me, nm, bc[:, ax])
    body_counts[o.name] = int(body.sum())
    for b in bodies:
        BODIES.append((vmin[b, 0], vmin[b, 1], vmax[b, 0], vmax[b, 1], vmin[b, 2], vmax[b, 2], vol[b], seeds[b], tints[b], cb[b]))
    LOG('bodies', o.name, int(body.sum()), 'components', n, 'small', int((~body).sum()))


def bake_roofs(o, k):
    """Roofs and extras take the seed of the body under them."""
    me = o.data
    v, pc, lv, ls = mesh_arrays(o)
    B = np.array(BODIES) if BODIES else np.zeros((0, 10))
    npoly = len(pc)
    seed = np.random.RandomState(SEED + 101 * k).random_sample(npoly)
    tint = np.random.RandomState(SEED + 103 * k).random_sample(npoly)
    d = np.linalg.norm(pc - np.array(FOCUS), axis=1)
    cb = np.ones_like(d)
    found = np.zeros(npoly, bool)
    cc = pc.copy()
    for i in np.argsort(B[:, 6]) if len(B) else []:
        b = B[i]
        m = (~found) & (pc[:, 0] > b[0] - 0.5) & (pc[:, 0] < b[2] + 0.5) & (pc[:, 1] > b[1] - 0.5) & (pc[:, 1] < b[3] + 0.5) \
            & (pc[:, 2] > b[4] - 1.0) & (pc[:, 2] < b[5] + 3.0)
        seed[m], tint[m], cb[m] = b[7], b[8], b[9]
        cc[m] = ((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, (b[4] + b[5]) / 2)
        found |= m
    set_face_attr(me, 'gk_seed', seed)
    set_face_attr(me, 'gk_t', tint)
    set_face_attr(me, 'gk_cb', cb)
    for ax, nm in enumerate(('gk_cx', 'gk_cy', 'gk_cz')):
        set_face_attr(me, nm, cc[:, ax])
    LOG('roof/extra attr', o.name, 'matched', int(found.sum()), 'of', npoly)


for k, nm in enumerate(BAKE_NAMES):
    if nm in bpy.data.objects:
        bake_bodies(bpy.data.objects[nm], k)
for k, o in enumerate(bpy.data.objects):
    if o.type == 'MESH' and (o.name.startswith('gk_roof_') or o.name in ('gk_west_bay0', 'gk_west_lowered_arches')):
        if o.name.startswith('gk_roof_'):
            bake_roofs(o, k)
if body_counts.get('town', 0) < 40:
    LOG('WARNING town bodies < 40 - fallback grid not implemented in this run')

# ---------------------------------------------------------------- classify faces, per object
UMB_ISLANDS = {}


R6_CLS = {   # r6 geometry (blender/Atrani-gaku-r6.blend): material name -> class; flat washes, a white one for vaults and domes
    'r6_vault_white': 'VAULT', 'r6_dome_white': 'VAULT', 'r6_terrace': 'R6_TERR', 'r6_chimney': 'R6_CHIM', 'r6_stair': 'R6_CHIM',
    'r6_shutter_green': 'R6_SHG', 'r6_shutter_blue': 'R6_SHB', 'r6_shutter_grey': 'R6_SHL',
    'r6_laundry_white': 'R6_LW', 'r6_laundry_coral': 'R6_LC', 'r6_laundry_cobalt': 'R6_LB', 'r6_laundry_lemon': 'R6_LL', 'r6_line': 'LINEONLY',
    'r6_pot': 'R6_POT', 'r6_geranium': 'R6_GER', 'r6_pergola': 'R6_PERG', 'r6_vine': 'R6_VINE', 'r6_lemon': 'R6_LEM',
    'r6_awning_a': 'R6_AWA', 'r6_awning_b': 'R6_AWB', 'r6_majolica': 'R6_MAJ', 'r6_bougain_magenta': 'R6_BGM', 'r6_bougain_violet': 'R6_BGV',
    # r7 (hills and real windows), table: material -> class
    'r7_macera_top': 'R7_MTOP', 'r7_macera_wall': 'R7_MWALL', 'r7_macera_foot': 'R7_MFOOT', 'r7_stair': 'R7_STAIR', 'r7_olive': 'R7_OLIVE',
    'r7_net': 'R7_NET', 'r7_bush': 'R7_BUSH', 'r7_cypress': 'R7_CYP', 'r7_hillhouse_white': 'R7_HHW', 'r7_hillhouse_pink': 'R7_HHP',
    'r7_hillhouse_coral': 'R7_HHC', 'r7_hillhouse_roof': 'R7_HHR', 'r7_cliff_rock': 'R7_CLIFF', 'r7_cliff_rock_dark': 'R7_CLIFFD', 'r7_boulder': 'R7_BOULDER', 'r7_boulder_dark': 'R7_BOULDERD', 'r7_clump': 'R7_CLUMP', 'r7_macera_top_dry': 'R7_MTOPDRY', 'r7_macera_top_dark': 'R7_MTOPDK', 'r7_tuft': 'R7_TUFT',
    'r7_window': 'R7_WIN', 'r7_window_frame': 'R7_WFR', 'r7_door_green': 'R6_SHG', 'r7_door_blue': 'R6_SHB'}
R6_TINT = {'R6_TERR': '#EDBBA6', 'R6_CHIM': '#F4E8D4', 'R6_SHG': '#3F8F6E', 'R6_SHB': '#3F74B8', 'R6_SHL': '#A9A3C8',
           'R6_LW': '#FDFBF5', 'R6_LC': '#F2705E', 'R6_LB': '#2F6FD0', 'R6_LL': '#F7E48B', 'R6_POT': '#E39A82', 'R6_GER': '#E04A7E',
           'R6_PERG': '#DCCFB2', 'R6_VINE': '#9CC25C', 'R6_LEM': '#F6D83C', 'R6_AWA': '#FDFBF5', 'R6_AWB': '#F2705E', 'R6_MAJ': '#F1CB45',
           'R6_BGM': '#D8479B', 'R6_BGV': '#9A5FD0',
           'R7_MTOP': '#587A3C', 'R7_MWALL': '#B3AE98', 'R7_MFOOT': '#5E6E4A', 'R7_STAIR': '#F1E6C8', 'R7_OLIVE': '#4F6B3A', 'R7_NET': '#37522F',
           'R7_BUSH': '#617436', 'R7_CYP': '#2E4C36', 'R7_HHW': '#F8EDD6', 'R7_HHP': '#F0B0A8', 'R7_HHC': '#E58F6E', 'R7_HHR': '#D8744A',
           'R7_CLIFF': '#BDB097', 'R7_CLIFFD': '#A59CAC', 'R7_BOULDER': '#E6DCC6', 'R7_BOULDERD': '#A9A6BE', 'R7_CLUMP': '#4F6B3A', 'R7_MTOPDRY': '#B0A458', 'R7_MTOPDK': '#6A8044', 'R7_TUFT': '#86A040', 'R7_WIN': '#2B4A8C', 'R7_WFR': '#F4EBD6'}
if ITALY:
    R6_TINT.update({'R6_BGM': '#D6338A', 'R6_BGV': '#D6338A', 'R6_TERR': '#F1DDD6'})
R7_NOINK = ('gk_r7_macere_tops', 'gk_r7_olives', 'gk_r7_nets', 'gk_r7_bushes', 'gk_r7_tufts', 'gk_r7_stairs', 'gk_r7_cypress', 'gk_r7_windows', 'gk_r7_doors', 'gk_r7_shutters')     # r7: landscape bits and windows carry no outline
R7_FAR = ('gk_r7_macere_walls', 'gk_r7_macere_feet', 'gk_r7_cliffs')                                                                  # faint thin line only
R6_NOINK = (('gk_tower_t5_frames',) if ITALY else ()) + (R7_NOINK if TARGET else ()) + ('gk_r6_laundry', 'gk_r6_pots', 'gk_r6_bougain', 'gk_r6_shutters', 'gk_r6_chimneys', 'gk_r6_pergolas')    # tiny props: occlusion only, no outline


def cls_of_material(mn):
    n = (mn or '').lower()
    if n in R6_CLS:
        return R6_CLS[n]
    if 'anchor' in n:
        return 'ANCHOR'
    if 'coppi' in n or 'roof_tile' in n:
        return 'ROOF'
    if 'maiolica' in n:
        return 'DOME'
    if 'monte' in n:
        return 'SLOPE'
    if 'sabbia' in n or 'ghiaia' in n:
        return 'SAND'
    if any(t in n for t in ('murat', 'scoglio', 'rock', 'masonry', 'pietra', 'basamento', 'concrete')):
        return 'STONE'
    if 'dark_cypress' in n:
        return 'CYP'
    if 'dark' in n:
        return 'DARK'
    if 'vetri' in n or 'glass' in n or 'window' in n or 'pannello' in n:
        return 'WINDOW'
    if any(t in n for t in ('lampadine', 'legno', 'figura', 'poltrona', 'capelli', 'costume', 'metal', 'sunbed')):
        return 'LINEONLY'
    return 'WALL'


def corner_albedo(me):
    a = me.attributes['albedo']
    col = np.empty(len(a.data) * 4)
    a.data.foreach_get('color', col)
    return col.reshape(-1, 4)[:, :3]


TOWER_BOX = (79, 91, 34.5, 46.5, 26)
extra_slots = {}   # obj name -> {cls: slot index}
mat_for = {}       # filled after material creation

# per object: dict material slot index -> class ; plus face level overrides stored as lists to apply after materials exist
FACE_CLASS = {}
for o in bpy.data.objects:
    if o.type != 'MESH' or o.name == 'gk_sea' or o.name.startswith('gk_festival'):
        continue
    me = o.data
    slot_cls = [cls_of_material(s.material.name if s.material else None) for s in o.material_slots]
    if not slot_cls:
        slot_cls = ['WALL']
    if o.name == 'lamps' or o.name == 'gk_parapet_posts' or o.name in ('gk_dragone', 'gk_dragone_bed'):
        slot_cls = ['LINEONLY'] * len(slot_cls)
    if o.name.startswith('boat'):
        slot_cls = ['BOAT'] * len(slot_cls)
    if o.name == 'gk_dragone_rocks':
        slot_cls = ['ROCK'] * len(slot_cls)
    if o.name == 'gk_roof_vaults':
        slot_cls = ['VAULT'] * len(slot_cls)
    if o.name == 'glass' or o.name == 'gk_long_house_glass':
        slot_cls = ['WINDOW'] * len(slot_cls)
    if o.name == 'props':
        slot_cls = ['LINEONLY'] * len(slot_cls)
    npoly = len(me.polygons)
    mi = np.empty(npoly, np.int32)
    me.polygons.foreach_get('material_index', mi)
    mi = np.clip(mi, 0, max(len(slot_cls) - 1, 0))
    fc = np.array(slot_cls, dtype=object)[mi] if slot_cls else np.array(['WALL'] * npoly, dtype=object)
    v, pc, lv, ls = mesh_arrays(o)
    if o.name in ('landmarks',) or o.name.startswith('gk_tower_'):
        if o.name.startswith('gk_tower_'):
            fc[:] = 'TOWER'
        else:
            m = (pc[:, 0] > TOWER_BOX[0]) & (pc[:, 0] < TOWER_BOX[1]) & (pc[:, 1] > TOWER_BOX[2]) & (pc[:, 1] < TOWER_BOX[3]) & (pc[:, 2] >= TOWER_BOX[4])
            fc[m & np.isin(fc, ['WALL', 'ROOF'])] = 'TOWER'
    if o.name in ('landmarks', 'town'):
        lab_ = components(me)
        flab_ = lab_[lv[ls]]
        ids_, inv_ = np.unique(flab_, return_inverse=True)
        vid_ = np.searchsorted(ids_, lab_)
        vmn_ = np.full((len(ids_), 3), 1e9); vmx_ = np.full((len(ids_), 3), -1e9)
        np.minimum.at(vmn_, vid_, v); np.maximum.at(vmx_, vid_, v)
        sz_ = vmx_ - vmn_
        nf_ = np.bincount(inv_, minlength=len(ids_))
        ball = (sz_.min(1) > 1.5) & (sz_.max(1) < 9) & (sz_.max(1) / np.maximum(sz_.min(1), 1e-3) < (1.7 if o.name == 'landmarks' else 1.35)) & (nf_ >= (30 if o.name == 'landmarks' else 70)) & (nf_ <= 900)
        if o.name == 'town':
            ball = ball | ((nf_ == 56) & (sz_.max(1) < 4.0) & (sz_.min(1) > 0.8))
        sel_ = ball[inv_] & (fc == 'WALL')
        fc[sel_] = 'SHRUBC'
        LOG('tree balls', int(ball.sum()), int(sel_.sum()))
        if o.name == 'town' and os.environ.get('GK_BALLDBG'):
            cc_ = np.zeros((len(ids_), 3))
            for ax in range(3):
                cc_[:, ax] = np.bincount(inv_, weights=pc[:, ax], minlength=len(ids_)) / np.maximum(nf_, 1)
            for q in np.where((np.abs(cc_[:, 0] - 23) < 10) & (np.abs(cc_[:, 1] - 108) < 14) & (np.abs(cc_[:, 2] - 38) < 6))[0]:
                LOG('BALLDBG', q, np.round(sz_[q], 1), int(nf_[q]), np.round(cc_[q], 1))
    if o.name in ('shore', 'landmarks', 'town') and (pc[:, 1] < -125).any():
        fc[(pc[:, 1] < -125) & (pc[:, 2] < 6)] = 'FLAT'
    if o.name == 'terrain':
        fc[np.isin(fc, ['WALL', 'STONE'])] = 'GROUND'
    if o.name in ('gk_terraces', 'gk_cliff_w'):
        fc[fc == 'WALL'] = 'GROUND'
    if o.name == 'gk_terraces':
        # r5: lemon pergolas are loose 8-vertex boxes in this object - a thin slab (canopy) on thin posts.
        # gk_perg: 1 = canopy, 0.5 = post, 0 = dry-stone wall
        try:
            nv_ = len(me.vertices)
            vco = np.empty(nv_ * 3, np.float32)
            me.vertices.foreach_get('co', vco)
            vco = vco.reshape(-1, 3)
            if nv_ % 8 == 0:
                bx = vco.reshape(-1, 8, 3)
                dim = bx.max(1) - bx.min(1)
                slab = (dim[:, 2] < 0.45) & (dim[:, 0] * dim[:, 1] > 6.0)
                post = (np.maximum(dim[:, 0], dim[:, 1]) < 0.8) & (dim[:, 2] > 1.0)
                v0 = np.array([p_.vertices[0] for p_ in me.polygons]) // 8
                set_face_attr(me, 'gk_twall', np.ones(len(me.polygons), np.float32))
                set_face_attr(me, 'gk_perg', np.where(slab[v0], 1.0, np.where(post[v0], 0.5, 0.0)).astype(np.float32))
                LOG('pergola canopies', int(slab.sum()), 'posts', int(post.sum()))
        except Exception as e_:
            LOG('WARNING gk_perg bake failed', e_)
    if o.name == 'gk_cliff_w' and FULL:
        # r5: the finer west headland is flat shaded - smooth it in memory so the light does not break into triangles
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if o.name == 'terrain':
        try:
            alb = corner_albedo(me)[ls]
            green = (alb[:, 1] - alb[:, 0]) > 0.01
        except Exception:
            green = np.zeros(npoly, bool)
    if o.name == 'props':
        lab = components(me)
        flab = lab[lv[ls]]
        alb = corner_albedo(me)[ls]
        sat = (alb.max(1) - alb.min(1)) / np.maximum(alb.max(1), 1e-4)
        ids, inv = np.unique(flab, return_inverse=True)
        n = len(ids)
        msat = np.bincount(inv, weights=sat, minlength=n) / np.maximum(np.bincount(inv, minlength=n), 1)
        vmin = np.full((n, 3), 1e9)
        vmax = np.full((n, 3), -1e9)
        vids = np.searchsorted(ids, lab)
        np.minimum.at(vmin, vids, v)
        np.maximum.at(vmax, vids, v)
        size = vmax - vmin
        cz = (vmin[:, 2] + vmax[:, 2]) / 2
        nf = np.bincount(inv, minlength=n)
        umb = (msat > 0.3) & (size[:, 0] > 2.0) & (size[:, 0] < 9) & (size[:, 1] > 2.0) & (size[:, 1] < 9) & (size[:, 2] < 2.0) & (cz < 8) & (nf >= 8) & (nf <= 200)
        rs = np.random.RandomState(SEED + 777)
        accent = rs.randint(0, 3, n)
        fc[umb[inv]] = 'LINEONLY'
        UMB_ISLANDS['boxes'] = [(vmin[i], vmax[i]) for i in np.where(umb)[0]]
        LOG('umbrella islands', int(umb.sum()), 'of', n)
    FACE_CLASS[o.name] = (fc, mi)

# ---------------------------------------------------------------- materials: GK_WASH group
def lin_img(path):
    im = bpy.data.images.load(path, check_existing=True)
    im.colorspace_settings.name = 'Non-Color'
    return im


class NB:
    def __init__(self, nt):
        self.nt = nt

    def n(self, t, **kw):
        nd = self.nt.nodes.new(t)
        for k, v in kw.items():
            setattr(nd, k, v)
        return nd

    def set(self, sock, v):
        if isinstance(v, Vector):
            v = tuple(v)
        if isinstance(v, (bpy.types.NodeSocket,)):
            self.nt.links.new(v, sock)
        else:
            sock.default_value = v

    def math(self, op, a, b=None, clamp=False):
        nd = self.n('ShaderNodeMath', operation=op)
        nd.use_clamp = clamp
        self.set(nd.inputs[0], a)
        if b is not None:
            self.set(nd.inputs[1], b)
        return nd.outputs[0]

    def mapr(self, x, a, b, c, d, smooth=False, clamp=True):
        nd = self.n('ShaderNodeMapRange')
        nd.interpolation_type = 'SMOOTHSTEP' if smooth else 'LINEAR'
        nd.clamp = clamp
        self.set(nd.inputs[0], x)
        for i, v in zip((1, 2, 3, 4), (a, b, c, d)):
            self.set(nd.inputs[i], v)
        return nd.outputs[0]

    def mixc(self, fac, a, b, blend='MIX'):
        nd = self.n('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        nd.clamp_factor = True
        self.set(nd.inputs[0], fac)
        self.set(nd.inputs[6], a)
        self.set(nd.inputs[7], b)
        return nd.outputs[2]

    def mixf(self, fac, a, b):
        nd = self.n('ShaderNodeMix', data_type='FLOAT')
        self.set(nd.inputs[0], fac)
        self.set(nd.inputs[2], a)
        self.set(nd.inputs[3], b)
        return nd.outputs[0]

    def vm(self, op, a, b=None):
        nd = self.n('ShaderNodeVectorMath', operation=op)
        self.set(nd.inputs[0], a)
        if b is not None:
            if op == 'SCALE':
                self.set(nd.inputs[3], b)
            else:
                self.set(nd.inputs[1], b)
        return nd


PAPER = srgb(PAPER_HEX)
SHADOW_A, SHADOW_B = ((srgb('#9DB3E6'), srgb('#B7B2E8')) if ITALY else (srgb('#6F8BBF'), srgb('#93A8CE'))) if AM else (srgb('#7B8FE2'), srgb('#9FA6E0'))
WARM = srgb('#FFDF98') if AM else srgb('#FFE7A6')
MASK_IMG = bpy.data.images.new('gk_sheet_mask', 16, 16)
MASK_IMG.colorspace_settings.name = 'Non-Color'


def sep3(b, v):
    n = b.n('ShaderNodeSeparateXYZ')
    b.nt.links.new(v, n.inputs[0])
    return n.outputs[0], n.outputs[1], n.outputs[2]


def comb3(b, x, y, z):
    n = b.n('ShaderNodeCombineXYZ')
    b.set(n.inputs[0], x); b.set(n.inputs[1], y); b.set(n.inputs[2], z)
    return n.outputs[0]


def hash3(b, x, y, z):
    n = b.n('ShaderNodeTexWhiteNoise', noise_dimensions='3D')
    b.nt.links.new(comb3(b, x, y, z), n.inputs['Vector'])
    return n.outputs['Value']


def build_group():
    ng = bpy.data.node_groups.new('GK_WASH', 'ShaderNodeTree')
    it = ng.interface
    def inp(name, st, default=None, mn=None, mx=None):
        s = it.new_socket(name, in_out='INPUT', socket_type=st)
        if default is not None:
            s.default_value = default
        if mn is not None:
            s.min_value = mn
        if mx is not None:
            s.max_value = mx
    inp('Tint', 'NodeSocketColor', (1, 1, 1, 1))
    inp('Dense', 'NodeSocketColor', (1, 1, 1, 1))
    inp('Cover0', 'NodeSocketFloat', 1.0)
    inp('Cover1', 'NodeSocketFloat', 1.0)
    inp('ShadowGain', 'NodeSocketFloat', 1.0)
    inp('ShadowMaxD', 'NodeSocketFloat', 100000.0, 0, 1e6)
    inp('Building', 'NodeSocketFloat', 0.0, 0, 1)
    inp('StrokeScale', 'NodeSocketVector', (0.01, 0.01, 0.01))
    inp('SheetBypass', 'NodeSocketFloat', 0.0, 0, 1)
    inp('Cool', 'NodeSocketFloat', 0.0, 0, 1)
    inp('HideBody', 'NodeSocketFloat', 1.0, 0, 1)
    inp('AerD', 'NodeSocketFloat', 500.0, 0, 1e5)
    inp('MaskPaint', 'NodeSocketFloat', 0.0, 0, 1)
    inp('Var', 'NodeSocketFloat', 1.0, 0, 2)
    inp('Reserve', 'NodeSocketFloat', 0.0, 0, 1)
    inp('MaskCast', 'NodeSocketFloat', 0.0, 0, 1)
    it.new_socket('Shader', in_out='OUTPUT', socket_type='NodeSocketShader')
    b = NB(ng)
    gi = b.n('NodeGroupInput')
    go = b.n('NodeGroupOutput')
    geo = b.n('ShaderNodeNewGeometry')
    tc = b.n('ShaderNodeTexCoord')
    P, Nn = geo.outputs['Position'], geo.outputs['Normal']
    dif = b.n('ShaderNodeBsdfDiffuse')
    dif.inputs['Color'].default_value = (1, 1, 1, 1)
    s2r = b.n('ShaderNodeShaderToRGB')
    ng.links.new(dif.outputs[0], s2r.inputs[0])
    bw = b.n('ShaderNodeRGBToBW')
    ng.links.new(s2r.outputs[0], bw.inputs[0])
    Lum = bw.outputs[0]
    ns_nd = b.vm('DOT_PRODUCT', Nn, TO_SUN)
    ns_nd.name = 'gk_to_sun'
    ns = ns_nd.outputs['Value']
    facing = b.mapr(ns, 0.04, 0.14, 0, 1, smooth=True)
    own = b.math('SUBTRACT', 1.0, facing)
    vis = b.math('DIVIDE', Lum, b.math('MAXIMUM', ns, 0.08), clamp=True)
    cast = b.math('MULTIPLY', facing, b.math('SUBTRACT', 1.0, b.mapr(vis, 0.35, 0.65, 0, 1, smooth=True)))
    dist = b.vm('DISTANCE', P, FOCUS).outputs['Value']
    cover = b.mapr(dist, 25, COVER_FAR, gi.outputs['Cover0'], gi.outputs['Cover1'])
    cover.node.name = 'gk_cover_map'
    # brush mask: stretched noise
    sp = b.vm('MULTIPLY', P, gi.outputs['StrokeScale'])
    noi = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
    ng.links.new(sp.outputs[0], noi.inputs['Vector'])
    noi.inputs['Scale'].default_value = 1.0
    noi.inputs['Detail'].default_value = 0.0
    noi.inputs['Roughness'].default_value = 0.0
    sp2 = b.vm('MULTIPLY', b.vm('ADD', P, (137.0, 59.0, 23.0)).outputs[0], b.vm('MULTIPLY', gi.outputs['StrokeScale'], (2.7, 0.55, 1.6)).outputs[0])
    noi2 = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
    ng.links.new(sp2.outputs[0], noi2.inputs['Vector'])
    noi2.inputs['Scale'].default_value = 1.0
    noi2.inputs['Detail'].default_value = 0.0
    noi2.inputs['Roughness'].default_value = 0.0
    nmix = b.mixf(0.38, noi.outputs[0], noi2.outputs[0])
    nn = b.mapr(nmix, 0.30, 0.70, 0, 1)
    x = b.math('SUBTRACT', b.math('SUBTRACT', b.math('MULTIPLY', cover, 1.2), 0.1), nn)
    brush = b.mapr(x, -0.10, 0.10, 0, 1, smooth=True)
    # per building
    a_seed = b.n('ShaderNodeAttribute', attribute_name='gk_seed', attribute_type='GEOMETRY')
    a_cb = b.n('ShaderNodeAttribute', attribute_name='gk_cb', attribute_type='GEOMETRY')
    bld = b.math('LESS_THAN', a_seed.outputs['Fac'], a_cb.outputs['Fac'])
    paint = b.mixf(gi.outputs['Building'], brush, bld)
    # sheet mask at window coordinates
    sm = b.n('ShaderNodeTexImage')
    sm.image = MASK_IMG
    sm.interpolation = 'Linear'
    sm.extension = 'EXTEND'
    ng.links.new(tc.outputs['Window'], sm.inputs['Vector'])
    sheet = b.math('MULTIPLY', sm.outputs['Color'], 1.0)   # colour -> value via red? use separate
    sep = b.n('ShaderNodeSeparateColor')
    ng.links.new(sm.outputs['Color'], sep.inputs[0])
    a_sh = b.n('ShaderNodeAttribute', attribute_name='gk_sh', attribute_type='GEOMETRY')
    sheet = b.mixf(gi.outputs['Building'], sep.outputs[0], b.math('MULTIPLY', a_sh.outputs['Fac'], sep.outputs[1]))
    sheet = b.math('MAXIMUM', sheet, gi.outputs['SheetBypass'])
    # wash density (luminance only)
    wi = b.n('ShaderNodeTexImage', projection='BOX')
    wi.image = lin_img(TEX + '10_24AM-2.jpg')
    wi.projection_blend = 0.3
    ng.links.new(b.vm('SCALE', P, 1 / 40.0).outputs[0], wi.inputs['Vector'])
    wbw = b.n('ShaderNodeRGBToBW')
    ng.links.new(wi.outputs[0], wbw.inputs[0])
    wash = b.mapr(wbw.outputs[0], 0.55, 0.95, 1.0, 0.74)
    # ---- style3: world-anchored painterly variation (same on every camera)
    def wnoise(vec, detail=1.0):
        nd = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
        ng.links.new(vec, nd.inputs['Vector'])
        nd.inputs['Scale'].default_value = 1.0
        nd.inputs['Detail'].default_value = detail
        nd.inputs['Roughness'].default_value = 0.5
        return nd.outputs[0]
    sd_off = b.math('MULTIPLY', a_seed.outputs['Fac'], 53.0)
    Pb = b.vm('ADD', P, comb3(b, sd_off, b.math('MULTIPLY', sd_off, 0.37), 0.0)).outputs[0]
    lit = b.math('MULTIPLY', facing, b.math('SUBTRACT', 1.0, cast))
    # reserved paper: vertical dry-brush streaks on lit faces
    rn = wnoise(b.vm('MULTIPLY', Pb, (0.34, 0.34, 0.045)).outputs[0], 0.5)
    rn2 = wnoise(b.vm('SCALE', Pb, 1 / 11.0).outputs[0], 0.0)
    rsum = b.math('ADD', b.math('MULTIPLY', rn, 0.75), b.math('MULTIPLY', rn2, 0.45))
    resv = b.math('MULTIPLY', b.math('MULTIPLY', b.mapr(rsum, 0.635, 0.675, 0, 1, smooth=True), lit), gi.outputs['Reserve'])
    resv = b.math('MULTIPLY', resv, b.mapr(sheet, 0.75, 1.0, 0, 1))
    a_pw = b.n('ShaderNodeAttribute', attribute_name='gk_pw', attribute_type='GEOMETRY')
    resv = b.math('MULTIPLY', resv, b.mapr(a_pw.outputs['Fac'], 1.5, 1.9, 1.0, 0.3))   # church: calmer        # no paper holes in the thin sheet edge
    # lost edge toward the lit roofline of a body
    a_z0 = b.n('ShaderNodeAttribute', attribute_name='gk_zmin', attribute_type='GEOMETRY')
    a_z1 = b.n('ShaderNodeAttribute', attribute_name='gk_zmax', attribute_type='GEOMETRY')
    Pz_ = sep3(b, P)[2]
    hrel = b.math('DIVIDE', b.math('SUBTRACT', Pz_, a_z0.outputs['Fac']), b.math('MAXIMUM', b.math('SUBTRACT', a_z1.outputs['Fac'], a_z0.outputs['Fac']), 1.0), clamp=True)
    topfade = b.math('MULTIPLY', b.math('MULTIPLY', b.mapr(hrel, 0.30, 1.0, 0.0, 0.42), gi.outputs['Building']), gi.outputs['Reserve'])
    density = b.math('MULTIPLY', b.math('MULTIPLY', paint, wash), sheet)
    density = b.math('MULTIPLY', density, b.math('SUBTRACT', 1.0, b.math('MULTIPLY', resv, 0.85)))
    density = b.math('MULTIPLY', density, b.math('SUBTRACT', 1.0, b.math('MULTIPLY', topfade, lit)))
    # colour
    def gam(c, g):
        nd = b.n('ShaderNodeGamma')
        ng.links.new(c, nd.inputs[0]) if not isinstance(c, tuple) else None
        if isinstance(c, tuple):
            nd.inputs[0].default_value = c
        nd.inputs[1].default_value = g
        return nd.outputs[0]
    # two-scale hue drift: large soft warm/cool + small hard-edged glaze patches + per-facet value
    Var = gi.outputs['Var']
    vn = wnoise(b.vm('SCALE', Pb, 1 / 9.0).outputs[0], 1.0)
    coolf = b.math('MULTIPLY', b.mapr(vn, 0.50, 0.36, 0, 1, smooth=True), Var)
    warmf = b.math('MULTIPLY', b.mapr(vn, 0.50, 0.64, 0, 1, smooth=True), Var)
    pn1 = wnoise(b.vm('MULTIPLY', Pb, (0.11, 0.11, 0.07)).outputs[0], 0.0)
    pn2 = wnoise(b.vm('MULTIPLY', b.vm('ADD', Pb, (71.0, 13.0, 37.0)).outputs[0], (0.10, 0.10, 0.08)).outputs[0], 0.0)
    patch1 = b.math('MULTIPLY', b.mapr(pn1, 0.585, 0.60, 0, 1), Var)
    patch2 = b.math('MULTIPLY', b.mapr(pn2, 0.60, 0.615, 0, 1), Var)
    Nx_, Ny_, Nz_ = sep3(b, Nn)
    sect = b.math('ROUND', b.math('MULTIPLY', b.math('ARCTAN2', Ny_, Nx_), 4.0 / math.pi))
    fh = hash3(b, sect, b.math('MULTIPLY', a_seed.outputs['Fac'], 91.0), b.math('ROUND', b.math('MULTIPLY', Nz_, 2.0)))
    facet = b.math('MULTIPLY', b.math('MULTIPLY', fh, 0.5), Var)
    def vary(c, k):
        c = b.mixc(b.math('MULTIPLY', coolf, k), c, srgb('#D8E9FA'), blend='MULTIPLY')
        c = b.mixc(b.math('MULTIPLY', warmf, k), c, srgb('#FFE4C0'), blend='MULTIPLY')
        c = b.mixc(b.math('MULTIPLY', patch1, 0.30 * k), c, srgb('#E2EEF8'), blend='MULTIPLY')
        c = b.mixc(b.math('MULTIPLY', patch2, 0.30 * k), c, srgb('#FFE3CE'), blend='MULTIPLY')
        c = b.mixc(facet, c, srgb('#EEF1F6'), blend='MULTIPLY')
        return c
    tint_v = vary(gi.outputs['Tint'], 0.6)
    dense_v = vary(gi.outputs['Dense'], 1.0)
    dense_v = b.mixc((0.8 if TARGET else 0.35) if ITALY else 0.7, dense_v, (srgb('#BCC6E6') if TARGET else srgb('#D6E0F4')) if ITALY else srgb('#C4D0EA'), blend='MULTIPLY')      # firmer step lit wall / shadow wall
    warm = gam(b.mixc(0.18 if AM else 0.12, gam(tint_v, 0.4545), gam(WARM, 0.4545)), 2.2)
    if VLV >= 1:
        # A: the shadow wall is clearly darker and never bare paper; lit walls take a half-tone by their angle to the sun
        dense_v = b.mixc(b.mapr(gi.outputs['Building'], 0, 1, 0.15 * GK_SHADOW, min(0.55 * GK_SHADOW, 0.92)), dense_v, srgb('#B4C3E6') if VLV < 2 else ((srgb('#A9B5DC') if TARGET else srgb('#C9D6F4')) if ITALY else srgb('#A3BCF2')), blend='MULTIPLY')
        half = b.math('MULTIPLY', b.mapr(ns, 0.14, 0.62, 0.50, 0.0, smooth=True), facing)
        mid = b.mixc(1.0, tint_v, srgb('#DCE3F0') if VLV < 2 else srgb('#D3E0F6'), blend='MULTIPLY')
        warm = b.mixc(half, warm, mid)
        if VLV >= 2:
            # B: transparent golden glaze where the sun hits full
            gold = b.math('MULTIPLY', b.mapr(ns, 0.35, 0.8, 0.0, 0.55, smooth=True), b.math('SUBTRACT', 1.0, cast))
            warm = b.mixc(gold, warm, srgb('#FFE7B0'), blend='MULTIPLY')
        density = b.math('MAXIMUM', density, b.math('MULTIPLY', b.math('MULTIPLY', b.math('MAXIMUM', own, b.math('MULTIPLY', half, 1.4)), sheet), b.math('MULTIPLY', b.mapr(paint, 0.05, 0.35, 0, 0.96), sep.outputs[0])))   # never outside the painted sheet
    c1 = b.mixc(own, warm, dense_v)
    if VLV >= 2:
        # style4v2: warm reflected light inside the blue shadow wall (peach / ochre from the ground and the lit houses)
        bn_ = wnoise(b.vm('MULTIPLY', b.vm('ADD', Pb, (5.0, 47.0, 29.0)).outputs[0], (0.30, 0.30, 0.10)).outputs[0], 1.0)
        bounce = b.math('MULTIPLY', b.math('MULTIPLY', own, gi.outputs['Building']), b.math('MULTIPLY', b.mapr(bn_, 0.42, 0.60, 0.12, 0.50, smooth=True), b.mapr(hrel, 0.0, 0.8, 1.0, 0.45)))
        c1 = b.mixc(bounce, c1, b.mixc(0.5, tint_v, srgb('#F6CFA6')))
    c2 = gam(b.mixc(density, gam(PAPER, 0.4545), gam(c1, 0.4545)), 2.2)
    # cast shadow as a glaze: hue drifts, dapples of light inside
    scol = b.mixc(b.mapr(dist, 30, 300, 0, 1), SHADOW_A, SHADOW_B)
    sn = wnoise(b.vm('SCALE', P, 1 / 13.0).outputs[0], 1.0)
    scol = b.mixc(b.mapr(sn, 0.42, 0.62, 0, 0.7, smooth=True), scol, srgb('#86B9D8'))
    scol = b.mixc(b.mapr(sn, 0.44, 0.30, 0, 0.5, smooth=True), scol, srgb('#8E9FD6'))
    dn = wnoise(b.vm('MULTIPLY', P, (0.11, 0.11, 0.08)).outputs[0], 0.0)
    dapple = b.math('SUBTRACT', 1.0, b.math('MULTIPLY', b.mapr(dn, 0.60, 0.72, 0, 1, smooth=True), 0.22))
    sstr = b.math('MULTIPLY', b.math('MULTIPLY', cast, b.math('MULTIPLY', gi.outputs['ShadowGain'], 0.85)), b.mapr(dist, 60, 400, 1.0, 0.8))
    sstr = b.math('MULTIPLY', b.math('MULTIPLY', sstr, sheet), dapple)
    if BROKEN:
        # D: broken colour. The target colour is split into stroke layers of about the same value with the hue pushed
        # to both sides (cream = lemon + peach, terracotta = orange + rose, green = lemon-green + blue-green) and a
        # sparse pale cobalt touch; equal cover on both sides keeps the mean at the target. Strokes are world-anchored,
        # run down walls and along flat ground, and have soft wet edges.
        aNz = b.math('ABSOLUTE', sep3(b, Nn)[2])
        flat_ = b.mapr(aNz, 0.45, 0.65, 0, 1)
        def strokes(off, sv, sf, lo, hi):
            pv = b.vm('MULTIPLY', b.vm('ADD', Pb, off).outputs[0], sv).outputs[0]
            pf = b.vm('MULTIPLY', b.vm('ADD', Pb, off).outputs[0], sf).outputs[0]
            mx_ = b.n('ShaderNodeMix', data_type='VECTOR')
            ng.links.new(flat_, mx_.inputs[0]); ng.links.new(pv, mx_.inputs[4]); ng.links.new(pf, mx_.inputs[5])
            kk = b.math('MULTIPLY', b.mapr(density, 0.25, 0.7, 0, 1), b.math('SUBTRACT', 1.0, b.math('MULTIPLY', own, 0.6)))   # paper stays paper; shadow walls stay blue
            kk = b.math('MULTIPLY', kk, sep.outputs[2])     # blue channel of the mask image: detail protection (written after the base render)
            return b.math('MULTIPLY', b.mapr(wnoise(mx_.outputs[1], 1.0), lo, hi, 0, 1, smooth=True), kk)
        def hshift(c, dh, sat_):
            hs_ = b.n('ShaderNodeHueSaturation')
            hs_.inputs['Hue'].default_value = 0.5 + dh
            hs_.inputs['Saturation'].default_value = sat_
            ng.links.new(c, hs_.inputs['Color'])
            return hs_.outputs[0]
        m1 = strokes((0.0, 0.0, 0.0), (0.42, 0.36, 0.11), (0.11, 0.38, 0.4), 0.50, 0.58)
        m2 = strokes((31.0, 57.0, 13.0), (0.36, 0.42, 0.10), (0.12, 0.34, 0.4), 0.50, 0.58)
        m3 = strokes((83.0, 19.0, 41.0), (0.30, 0.30, 0.14), (0.16, 0.30, 0.4), 0.60, 0.68)
        m4 = strokes((17.0, 91.0, 67.0), (0.26, 0.30, 0.16), (0.20, 0.26, 0.4), 0.61, 0.69)
        k_ = 0.5 + 0.5 * BROKEN            # CD: hue shift and opacity each go down, together about half
        hsv_ = b.n('ShaderNodeSeparateColor', mode='HSV')
        ng.links.new(c2, hsv_.inputs[0])
        # terracotta (orange, strong chroma) never goes toward lemon
        terr = b.math('MULTIPLY', b.mapr(hsv_.outputs[0], 0.10, 0.13, 1, 0), b.mapr(hsv_.outputs[1], 0.40, 0.55, 0, 1))
        m1 = b.math('MULTIPLY', m1, b.math('SUBTRACT', 1.0, terr))
        c2 = b.mixc(b.math('MULTIPLY', m1, 0.5 * k_), c2, hshift(c2, 0.05 * k_, 1.0 + 0.25 * k_))       # toward lemon / lemon-green
        c2 = b.mixc(b.math('MULTIPLY', m2, 0.5 * k_), c2, hshift(c2, -0.05 * k_, 1.0 + 0.25 * k_))      # toward peach-rose / rose / blue-green
        c2 = b.mixc(b.math('MULTIPLY', m3, 0.30 * k_), c2, srgb('#C9D8F6'), blend='MULTIPLY')    # pale cobalt touch
        c2 = b.mixc(b.math('MULTIPLY', m4, 0.30 * k_), c2, srgb('#FFE2D2'), blend='MULTIPLY')    # pale rose touch
    if VLV >= 3:
        # style4v2: a cast shadow is not one flat blue: blue-green passages in the glaze
        gn_ = wnoise(b.vm('MULTIPLY', b.vm('ADD', P, (61.0, 7.0, 3.0)).outputs[0], (0.16, 0.07, 0.16)).outputs[0], 1.0)
        scol = b.mixc(b.mapr(gn_, 0.50, 0.62, 0, 0.6, smooth=True), scol, srgb('#77BDC9'))
    if VLV >= 1:
        sstr = b.math('MULTIPLY', sstr, 1.25 * GK_SHADOW, clamp=True)
    if VLV >= 2:
        scol = b.mixc(0.6, scol, srgb('#A9B9EC') if ITALY else srgb('#7C9FE6'))        # B: cobalt cast shadow, not grey
    out = b.mixc(sstr, c2, scol, blend='MULTIPLY')
    out = b.mixc(b.math('MULTIPLY', sstr, gi.outputs['Cool']), out, srgb('#7F93B8'))
    if VLV >= 3:
        # warm reflected touches inside the cast shadow, soft
        wn_ = wnoise(b.vm('MULTIPLY', b.vm('ADD', P, (19.0, 83.0, 11.0)).outputs[0], (0.07, 0.15, 0.12)).outputs[0], 1.0)
        out = b.mixc(b.math('MULTIPLY', sstr, b.mapr(wn_, 0.52, 0.66, 0, 0.34, smooth=True)), out, srgb('#F3CFA8'))
    ao = b.n('ShaderNodeAmbientOcclusion')
    ao.inputs['Distance'].default_value = 5.0
    ao.samples = 4
    ao.only_local = False
    aodark = b.math('MULTIPLY', b.mapr(ao.outputs['AO'], 0.3, 0.75, 1.0, 0.0), 0.42 * min(GK_SHADOW, 1.15))
    out = b.mixc(aodark, out, srgb('#7F97D0') if ITALY else srgb('#3F63A6'))
    if VLV >= 3:
        # C: soft occlusion in corners, under eaves, in windows and arches
        ao2 = b.n('ShaderNodeAmbientOcclusion')
        ao2.inputs['Distance'].default_value = 1.4
        ao2.samples = 8
        ao2.only_local = False
        onp = b.mapr(density, 0.02, 0.3, 0, 1)       # only on paint: the paper margin stays paper
        out = b.mixc(b.math('MULTIPLY', b.math('MULTIPLY', b.mapr(ao2.outputs['AO'], 0.35, 0.85, 1.0, 0.0), 0.38 * min(GK_SHADOW, 1.15)), onp), out, srgb('#6F8AC8') if ITALY else srgb('#34529C'))
        # C: aerial perspective by distance from the camera: lighter, bluer, less chroma
        cdn = b.n('ShaderNodeCameraData')
        vd = cdn.outputs['View Distance']
        aer = b.mapr(b.math('DIVIDE', vd, gi.outputs['AerD']), 1.08, 1.7, 0.0, 0.34, smooth=True)
        out = b.mixc(b.math('MULTIPLY', aer, onp), out, srgb('#CFE0F4'))
        near = b.mapr(b.math('DIVIDE', vd, gi.outputs['AerD']), 1.02, 0.94, 0.0, 0.22, smooth=True)
        hs = b.n('ShaderNodeHueSaturation')
        hs.inputs['Saturation'].default_value = 1.25
        ng.links.new(out, hs.inputs['Color'])
        out = b.mixc(b.math('MULTIPLY', near, onp), out, hs.outputs[0])
    # mask passes for the check script
    gp = b.n('ShaderNodeCombineColor')
    for i in range(3):
        ng.links.new(density, gp.inputs[i])
    gc = b.n('ShaderNodeCombineColor')
    for i in range(3):
        ng.links.new(sstr, gc.inputs[i])
    o1 = b.mixc(gi.outputs['MaskPaint'], out, gp.outputs[0])
    o2 = b.mixc(gi.outputs['MaskCast'], o1, gc.outputs[0])
    em = b.n('ShaderNodeEmission')
    ng.links.new(o2, em.inputs[0])
    hidden = b.math('MULTIPLY', b.math('MULTIPLY', b.math('LESS_THAN', a_sh.outputs['Fac'], 0.5), b.math('GREATER_THAN', a_cb.outputs['Fac'], 0.5)), gi.outputs['HideBody'])
    trn = b.n('ShaderNodeBsdfTransparent')
    ms = b.n('ShaderNodeMixShader')
    ng.links.new(hidden, ms.inputs[0])
    ng.links.new(em.outputs[0], ms.inputs[1])
    ng.links.new(trn.outputs[0], ms.inputs[2])
    ng.links.new(ms.outputs[0], go.inputs[0])
    return ng


GRP = build_group()
MATS = {}


VAR_RES = {'WALL': (1.0, 1.0), 'ROOF': (0.8, 0.4), 'TOWER': (0.7, 0.5), 'DOME': (0.4, 0.0), 'GROUND': (0.6, 0.15), 'SLOPE': (0.6, 0.08), 'STONE': (1.0, 0.6),
           'VAULT': (1.0, 0.5), 'FLAT': (1.0, 0.6), 'SAND': (0.8, 0.4), 'ROCK': (1.0, 0.4), 'SHRUBC': (1.0, 0.3), 'ROOF2': (0.8, 0.6), 'CYP': (0.8, 0.0), 'SHRUB': (0.8, 0.0)}


def mk_mat(name, tint, dense, c0, c1, gain=1.0, scale=(0.01, 0.01, 0.01), building=0.0, shadow_max=1e5, tint_nodes=None):
    m = bpy.data.materials.new('gk_' + name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    b = NB(nt)
    g = b.n('ShaderNodeGroup')
    g.node_tree = GRP
    if tint_nodes:
        t_out, d_out = tint_nodes(b, g)
        b.set(g.inputs['Tint'], t_out)
        b.set(g.inputs['Dense'], d_out)
    else:
        g.inputs['Tint'].default_value = tint
        g.inputs['Dense'].default_value = dense
    g.inputs['Cover0'].default_value = c0
    g.inputs['Cover1'].default_value = c1
    g.inputs['ShadowGain'].default_value = gain
    g.inputs['ShadowMaxD'].default_value = shadow_max
    g.inputs['Building'].default_value = building
    g.inputs['Cool'].default_value = {'GROUND': 0.85, 'SLOPE': 0.85, 'CYP': 0.5, 'SAND': 0.45, 'STONE': 0.3, 'FLAT': 0.3, 'SHRUBC': 0.6}.get(name, 0.0)
    g.inputs['StrokeScale'].default_value = scale
    g.inputs['Var'].default_value, g.inputs['Reserve'].default_value = VAR_RES.get(name, (0.0, 0.0))
    out = b.n('ShaderNodeOutputMaterial')
    nt.links.new(g.outputs[0], out.inputs[0])
    try:
        m.surface_render_method = 'DITHERED'
    except Exception:
        pass
    MATS[name] = m
    return m


def mix_paper(hexc, f):
    p, c = srgb(PAPER_HEX), srgb(hexc)
    return tuple(p[i] * (1 - f) + c[i] * f for i in range(3)) + (1,)


def mul(hexa, hexb):
    a, b = srgb(hexa), srgb(hexb)
    return tuple(a[i] * b[i] for i in range(3)) + (1,)


SHADE = ((srgb('#A9B6E2') if TARGET else srgb('#C2CFEE')) if ITALY else srgb('#B9C7E0')) if AM else srgb('#C2C8F2')
SHADE2 = srgb('#C2CCDC') if AM else srgb('#C4C8EA')


def attr(b, name):
    return b.n('ShaderNodeAttribute', attribute_name=name, attribute_type='GEOMETRY').outputs['Fac']


def inrange(b, x, lo, hi, w=0.012):
    return b.math('MULTIPLY', b.mapr(x, lo - w, lo + w, 0, 1), b.mapr(x, hi - w, hi + w, 1, 0))


def facade(b, base, dense):
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    Nx, Ny, Nz = sep3(b, geo.outputs['Normal'])
    vert = b.mapr(b.math('ABSOLUTE', Nz), 0.25, 0.35, 1, 0)
    pw = attr(b, 'gk_pw')
    pw1 = b.math('SUBTRACT', 1.0, b.math('ABSOLUTE', b.math('SUBTRACT', pw, 1.0)))
    sd = attr(b, 'gk_seed')
    sk = b.math('MULTIPLY', sd, 91.0)
    hs1 = hash3(b, sk, 3.0, 5.0)
    hs2 = hash3(b, sk, 11.0, 2.0)
    hs3 = hash3(b, sk, 7.0, 13.0)
    cw = b.math('ADD', 2.4, b.math('MULTIPLY', hs1, 0.8))
    ch = b.math('ADD', 3.0, b.math('MULTIPLY', hs2, 0.3))
    zmn, zmx = attr(b, 'gk_zmin'), attr(b, 'gk_zmax')
    hs4 = hash3(b, sk, 19.0, 29.0)
    s_ = b.math('ADD', b.math('MULTIPLY', Px, b.math('MULTIPLY', Ny, -1.0)), b.math('MULTIPLY', Py, Nx))
    u = b.math('DIVIDE', s_, cw)
    v = b.math('DIVIDE', b.math('SUBTRACT', Pz, zmn), ch)
    iu, iv = b.math('FLOOR', u), b.math('FLOOR', v)
    fu, fv = b.math('FRACT', u), b.math('FRACT', v)
    _wn = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
    b.nt.links.new(b.vm('SCALE', geo.outputs['Position'], 2.3).outputs[0], _wn.inputs['Vector'])
    _wn.inputs['Scale'].default_value = 1.0
    _wn.inputs['Detail'].default_value = 0.0
    _wj = b.math('MULTIPLY', b.math('SUBTRACT', _wn.outputs[0], 0.5), 0.09)
    fu, fv = b.math('ADD', fu, _wj), b.math('ADD', fv, b.math('MULTIPLY', _wj, -0.7))
    h1 = hash3(b, iu, iv, sk)
    h2 = hash3(b, iv, b.math('ADD', iu, 17.0), sk)
    drop = b.math('ADD', 0.08, b.math('MULTIPLY', hs3, 0.12))
    zmask = b.math('MULTIPLY', b.math('GREATER_THAN', b.math('SUBTRACT', Pz, zmn), 0.4), b.math('GREATER_THAN', b.math('SUBTRACT', zmx, Pz), 0.9))
    colkeep = b.math('GREATER_THAN', hash3(b, iu, sk, 3.0), drop)
    keep = b.math('MULTIPLY', b.math('MULTIPLY', colkeep, b.math('GREATER_THAN', h1, 0.06)), zmask)
    if TARGET:
        keep = b.math('MULTIPLY', keep, b.math('SUBTRACT', 1.0, attr(b, 'r7_win')))      # faces with real r7 windows: no painted grid
    if TARGET and os.environ.get('GK_NO_PAINT_WINDOWS', '0') == '1':
        keep = b.math('MULTIPLY', keep, 0.0)       # facades carry real r7 windows: no painted window grid
    fdist = b.vm('DISTANCE', geo.outputs['Position'], FOCUS).outputs['Value']
    shfade = b.mapr(fdist, 90, 150, 1, 0)
    dxm = b.math('MULTIPLY', b.math('ABSOLUTE', b.math('SUBTRACT', fu, 0.5)), cw)       # metres from cell centre
    half = b.math('ADD', 0.38, b.math('MULTIPLY', hs2, 0.22))                            # window half width
    h_lo = b.math('ADD', 0.24, b.math('MULTIPLY', hs3, 0.1))
    h_hi = b.math('ADD', 0.62, b.math('MULTIPLY', hs1, 0.14))
    A = lambda x, d: b.math('ADD', x, d)
    rowv = b.math('MULTIPLY', b.mapr(fv, A(h_lo, -0.012), A(h_lo, 0.012), 0, 1), b.mapr(fv, A(h_hi, -0.012), A(h_hi, 0.012), 1, 0))
    win = b.math('MULTIPLY', b.math('MULTIPLY', b.math('SUBTRACT', 1.0, b.mapr(dxm, half, A(half, 0.05), 0, 1)), rowv), keep)
    side = b.math('MULTIPLY', b.math('MULTIPLY', b.math('SUBTRACT', 1.0, b.mapr(dxm, A(half, 0.38), A(half, 0.43), 0, 1)), rowv), keep)
    state_open = b.math('LESS_THAN', h2, 0.35)
    state_closed = b.math('MULTIPLY', b.math('GREATER_THAN', h2, 0.35), b.math('LESS_THAN', h2, 0.55))
    state_none = b.math('GREATER_THAN', h2, 0.55)
    sc_ = b.mixc(b.mapr(hs4, 0.65, 0.651, 0, 1), srgb('#2E7D5B'), srgb('#3F6FB5'))
    sc_ = b.mixc(b.mapr(hs4, 0.85, 0.851, 0, 1), sc_, srgb('#B5543A'))
    m_all = b.math('MULTIPLY', vert, pw1)
    shm_open = b.math('MULTIPLY', b.math('MULTIPLY', b.math('MULTIPLY', b.math('SUBTRACT', side, win), state_open), m_all), shfade)
    shm_closed = b.math('MULTIPLY', b.math('MULTIPLY', b.math('MULTIPLY', win, state_closed), m_all), shfade)
    wm = b.math('MULTIPLY', b.math('MULTIPLY', win, b.math('SUBTRACT', 1.0, state_closed)), m_all)
    hw_ = hash3(b, iu, iv, 21.0)
    open_c = b.mixc(b.mapr(hw_, 0.30, 0.301, 0, 1), srgb('#34509C'), srgb('#4A78BC'))
    open_c = b.mixc(b.mapr(hw_, 0.55, 0.551, 0, 1), open_c, srgb('#2C4486'))
    open_c = b.mixc(b.mapr(hw_, 0.74, 0.741, 0, 1), open_c, srgb('#3E8FA8'))
    open_c = b.mixc(b.mapr(hw_, 0.90, 0.901, 0, 1), open_c, srgb('#7FA6DA'))
    open_c = b.mixc(b.mapr(fv, h_lo, h_hi, 0.0, 0.38), open_c, srgb('#9CC0E6'))
    sc_d = b.mixc(1.0, sc_, SHADE2, blend='MULTIPLY')
    shm = b.math('MAXIMUM', shm_open, shm_closed)
    # painterly wash variation (low-frequency) on the wall itself
    nz = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
    b.nt.links.new(b.vm('SCALE', geo.outputs['Position'], 1 / 7.0).outputs[0], nz.inputs['Vector'])
    nz.inputs['Scale'].default_value = 1.0
    nz.inputs['Detail'].default_value = 3.0
    wv = b.mixc(b.mapr(nz.outputs[0], 0.35, 0.65, 0, 1), srgb('#FAF1E1'), srgb('#FFFFFF'))
    base2 = b.mixc(1.0, base, wv, blend='MULTIPLY')
    dense2 = b.mixc(1.0, dense, wv, blend='MULTIPLY')
    # bottom pooling: darker toward the ground line is skipped (no reference floor)
    t = b.mixc(shm, base2, sc_)
    t = b.mixc(wm, t, open_c)
    d = b.mixc(shm, dense2, sc_d)
    d = b.mixc(wm, d, open_c)
    return t, d


def church(b, base, dense):
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    Nx, Ny, Nz = sep3(b, geo.outputs['Normal'])
    vert = b.mapr(b.math('ABSOLUTE', Nz), 0.25, 0.35, 1, 0)
    s_ = b.math('ADD', b.math('MULTIPLY', Px, b.math('MULTIPLY', Ny, -1.0)), b.math('MULTIPLY', Py, Nx))
    cwid = 5.4
    fu = b.math('FRACT', b.math('DIVIDE', s_, cwid))
    iu = b.math('FLOOR', b.math('DIVIDE', s_, cwid))
    zz = b.math('MULTIPLY', b.math('FRACT', b.math('DIVIDE', Pz, 8.0)), 8.0)
    dxm = b.math('MULTIPLY', b.math('ABSOLUTE', b.math('SUBTRACT', fu, 0.5)), cwid)
    # arched window: rect + half circle on top
    def arch(hw, z0, z1):
        rect = b.math('MULTIPLY', b.math('SUBTRACT', 1.0, b.mapr(dxm, hw, hw + 0.04, 0, 1)), b.math('MULTIPLY', b.mapr(zz, z0 - 0.03, z0 + 0.03, 0, 1), b.mapr(zz, z1 - 0.03, z1 + 0.03, 1, 0)))
        dz = b.math('SUBTRACT', zz, z1)
        rr = b.math('SQRT', b.math('ADD', b.math('MULTIPLY', dxm, dxm), b.math('MULTIPLY', dz, dz)))
        cap = b.math('MULTIPLY', b.math('SUBTRACT', 1.0, b.mapr(rr, hw, hw + 0.04, 0, 1)), b.mapr(zz, z1 - 0.03, z1 + 0.03, 0, 1))
        return b.math('MAXIMUM', rect, cap)
    # style3 (realism patch 2): no painted windows on base house, apse and sea wall; pink nave flanks with lunettes
    flank = b.math('MULTIPLY', b.math('MULTIPLY', b.math('MULTIPLY', b.mapr(b.math('ABSOLUTE', Nx), 0.5, 0.6, 0, 1), b.mapr(Py, 8.8, 9.2, 0, 1)), inrange(b, Pz, 27.2, 47.0, 0.1)), vert)
    def lun(r_, zf):
        dz_ = b.math('SUBTRACT', Pz, zf)
        rr_ = b.math('SQRT', b.math('ADD', b.math('MULTIPLY', dxm, dxm), b.math('MULTIPLY', dz_, dz_)))
        return b.math('MULTIPLY', b.math('SUBTRACT', 1.0, b.mapr(rr_, r_, r_ + 0.05, 0, 1)), b.mapr(dz_, -0.04, 0.04, 0, 1))
    glass = b.math('MULTIPLY', b.math('MAXIMUM', lun(1.1, 33.0), lun(1.1, 40.5)), flank)
    frame = b.math('MULTIPLY', b.math('MAXIMUM', lun(1.4, 32.85), lun(1.4, 40.35)), flank)
    basehouse = b.math('MULTIPLY', b.mapr(Pz, 27.0, 27.4, 1, 0), vert)
    # piazza: white clock gable of San Salvatore de' Birecto (world position from a K1 probe)
    gd_ = b.vm('DISTANCE', geo.outputs['Position'], (-24.5, 40.5, 17.0)).outputs['Value']
    gable = b.mapr(gd_, 6.0, 6.6, 1, 0)
    cr_ = b.vm('DISTANCE', geo.outputs['Position'], (-24.55, 39.8, 18.9)).outputs['Value']
    clock_face = b.mapr(cr_, 1.0, 1.06, 1, 0)
    clock_ink = b.math('MAXIMUM', inrange(b, cr_, 0.82, 1.03, 0.02), b.mapr(cr_, 0.16, 0.2, 1, 0))
    # pilasters between bays
    pil = b.math('MULTIPLY', b.math('LESS_THAN', b.math('MINIMUM', fu, b.math('SUBTRACT', 1.0, fu)), 0.045), vert)
    pil_edge = b.math('MULTIPLY', b.math('LESS_THAN', b.math('MINIMUM', fu, b.math('SUBTRACT', 1.0, fu)), 0.06), vert)
    # stone courses
    course = b.math('MULTIPLY', b.mapr(b.math('FRACT', b.math('DIVIDE', Pz, 0.55)), 0.06, 0.09, 1, 0), vert)
    # cornice band
    corn = b.math('MULTIPLY', b.mapr(zz, 7.45, 7.5, 0, 1), vert)
    nz = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
    b.nt.links.new(b.vm('SCALE', geo.outputs['Position'], 1 / 4.0).outputs[0], nz.inputs['Vector'])
    nz.inputs['Scale'].default_value = 1.0
    nz.inputs['Detail'].default_value = 3.0
    wv = b.mixc(b.mapr(nz.outputs[0], 0.35, 0.65, 0, 1), srgb('#FBEBCB') if ITALY else srgb('#F6E2C2'), srgb('#FFFFFF'))
    def build(basec, shade):
        c = b.mixc(1.0, basec, wv, blend='MULTIPLY')
        c = b.mixc(flank, c, srgb('#EFA48C'))
        c = b.mixc(basehouse, c, srgb('#F4EEE0'))
        c = b.mixc(b.math('MULTIPLY', course, 0.14), c, srgb('#CDB48E'))
        c = b.mixc(pil_edge, c, srgb('#D5BE98'))
        c = b.mixc(pil, c, srgb('#FFFAEA'))
        c = b.mixc(corn, c, srgb('#EAD3A6'))
        c = b.mixc(frame, c, srgb('#FBF3E6'))
        if shade:
            c = b.mixc(1.0, c, srgb('#E6DEF0') if ITALY else SHADE, blend='MULTIPLY')
        gl = srgb('#3F5FA8')
        c = b.mixc(glass, c, gl)
        c = b.mixc(gable, c, srgb('#FCF8EE') if not shade else mul('#FCF8EE', '#C9D4EA'))
        c = b.mixc(clock_face, c, srgb('#FFFDF6'))
        return b.mixc(clock_ink, c, srgb('#2B4A7A'))
    return build(base, False), build(base, True)


OCULI = [(87.28, 40.45), (86.51, 42.31), (84.65, 43.08), (82.79, 42.31), (82.02, 40.45), (82.79, 38.59), (84.65, 37.82), (86.51, 38.59)]


def tower_tint(b, g):
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    Nx, Ny, Nz = sep3(b, geo.outputs['Normal'])
    vert = b.mapr(b.math('ABSOLUTE', Nz), 0.25, 0.35, 1, 0)
    s_ = b.math('ADD', b.math('MULTIPLY', Px, b.math('MULTIPLY', Ny, -1.0)), b.math('MULTIPLY', Py, Nx))
    # style3 (realism patch 1): no painted window grid, real openings exist. Two tones: ochre frame, cream panel.
    ax_, ay_ = 84.65, 40.45
    s_c = b.math('ADD', b.math('MULTIPLY', ax_, b.math('MULTIPLY', Ny, -1.0)), b.math('MULTIPLY', ay_, Nx))
    dc = b.math('ABSOLUTE', b.math('SUBTRACT', s_, s_c))
    shaft = b.mapr(Pz, 55.6, 55.8, 1, 0)
    panel = b.math('MAXIMUM', b.math('MULTIPLY', shaft, b.mapr(dc, 3.2, 3.4, 1, 0)), b.math('SUBTRACT', 1.0, shaft))
    band = 0.0
    for z0_, z1_ in ((35.2, 35.8), (44.6, 45.5), (55.7, 56.6), (65.3, 65.8), (72.4, 72.9)):
        band = b.math('MAXIMUM', band, inrange(b, Pz, z0_, z1_, 0.04))
    panel = b.math('MULTIPLY', b.math('MULTIPLY', panel, b.math('SUBTRACT', 1.0, band)), vert)
    course = b.math('MULTIPLY', b.mapr(b.math('FRACT', b.math('DIVIDE', Pz, 1.1)), 0.07, 0.1, 1, 0), vert)
    def build(framec, panelc, coursec):
        c = b.mixc(panel, framec, panelc)
        return b.mixc(b.math('MULTIPLY', course, 0.17), c, coursec)
    tl_, td_ = build(srgb('#DFA53E'), srgb('#F6E7C4'), srgb('#C98F3A')), build(srgb('#C9964E'), mul('#F6E7C4', '#B9C7E0'), srgb('#B88A52'))
    if ITALY:
        # round 4: the octagonal top storey has plain dark-navy round openings, no clock-face disc, no ring, no marks
        om = 0.0
        for _cx, _cy in OCULI:
            om = b.math('MAXIMUM', om, b.mapr(b.vm('DISTANCE', geo.outputs['Position'], (_cx, _cy, 69.3)).outputs['Value'], 0.95, 0.85, 0, 1))
        navy = srgb('#23407F')
        tl_, td_ = b.mixc(om, tl_, navy), b.mixc(om, td_, navy)
    return tl_, td_


def wall_ramp(b):
    at = b.n('ShaderNodeAttribute', attribute_name='gk_t', attribute_type='GEOMETRY')
    ramp = b.n('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'CONSTANT'
    cols = (['#F6E7C6' if TARGET else '#FAF1DE', '#FAF0DA' if TARGET else '#FBF4E6', '#F6AC74', '#F0BA38', '#EC8590', '#F6DA40', '#E0653C', '#9FDCC2'] if ITALY else ['#FAF1DE', '#FBF4E6', '#F8EDD8', '#F9EEDA', '#F6E3A8', '#F3C9A0', '#EFAE96', '#E6BE78']) if AM else ['#F7E3B4', '#F8D66B', '#F5B585', '#EE9AA8', '#B7A5E3', '#FCF3E0', '#F2A765', '#DDA6D6']
    el_ = ramp.color_ramp.elements
    el_[0].position = 0.0
    el_[0].color = srgb(cols[0])
    el_[1].position = 1.0 / 8
    el_[1].color = srgb(cols[1])
    for i in range(2, 8):
        e = el_.new(i / 8.0)
        e.color = srgb(cols[i])
    b.nt.links.new(at.outputs['Fac'], ramp.inputs[0])
    return ramp.outputs[0]


def arch_recess(b):
    # round 4: the back walls seen through the beach arcade arches (south-facing, y 2..12, z < 11, x -40..40)
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    Nx, Ny, Nz = sep3(b, geo.outputs['Normal'])
    m = b.math('MULTIPLY', b.math('MULTIPLY', inrange(b, Px, -40.0, 40.0, 1.0), inrange(b, Py, -9.0, 12.5, 0.5)), b.mapr(Pz, 11.6, 11.0, 0, 1))
    m = b.math('MULTIPLY', m, b.mapr(Ny, -0.3, -0.5, 0, 1))
    return b.math('MULTIPLY', m, b.mapr(b.math('ABSOLUTE', Nz), 0.35, 0.2, 0, 1))


RECESS = None


def recess_col():
    return mul('#E9C9A8', '#BFCBEA')       # peach back wall under lilac-cobalt at about 50 %


def wall_tint(b, g):
    r = wall_ramp(b)
    dense = b.mixc(1.0, r, SHADE, blend='MULTIPLY')
    t1, d1 = facade(b, r, dense)
    t2, d2 = church(b, r, dense)
    cm = b.mapr(attr(b, 'gk_pw'), 1.5, 1.9, 0, 1)
    tt, dd = b.mixc(cm, t1, t2), b.mixc(cm, d1, d2)
    if ITALY:
        _nz = sep3(b, b.n('ShaderNodeNewGeometry').outputs['Normal'])[2]
        _top = b.math('MULTIPLY', b.mapr(_nz, 0.8, 0.92, 0, 1), 0.9)       # flat roofs: whitewash, cooler than the facades
        _tc = '#F2E0BA' if TARGET else '#FAF5EC'
        tt, dd = b.mixc(_top, tt, srgb(_tc)), b.mixc(_top, dd, mul(_tc, '#C9CDEB'))
        rc_ = arch_recess(b)
        tt, dd = b.mixc(rc_, tt, recess_col()), b.mixc(rc_, dd, recess_col())
    return tt, dd


def roof_tint(b, g):
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    Nx, Ny, Nz = sep3(b, geo.outputs['Normal'])
    flat = b.mapr(Nz, 0.85, 0.95, 0, 1)
    stripe = b.mapr(b.math('FRACT', b.math('DIVIDE', Pz, 0.45)), 0.16, 0.2, 1, 0)
    base, dense = ((srgb('#CC9068'), srgb('#AE6E50')) if TARGET else (srgb('#DA683B'), srgb('#B94C34'))) if AM else (srgb('#E2673B'), srgb('#B94A3C'))
    row = b.math('FLOOR', b.math('DIVIDE', Pz, 0.45))
    s2_ = b.math('ADD', b.math('MULTIPLY', Px, b.math('MULTIPLY', Ny, -1.0)), b.math('MULTIPLY', Py, Nx))
    tile = b.math('FLOOR', b.math('DIVIDE', s2_, 1.1))
    th = hash3(b, row, tile, 5.0)
    rh = hash3(b, row, 3.0, 9.0)
    base = b.mixc(b.math('MULTIPLY', rh, 0.45), base, srgb('#DCA068') if TARGET else srgb('#EE9448'))
    base = b.mixc(b.mapr(th, 0.55, 1.0, 0.0, 0.55), base, srgb('#F4C08C') if TARGET else srgb('#F6B878'))
    base = b.mixc(b.mapr(th, 0.25, 0.0, 0.0, 0.35), base, srgb('#C98558') if TARGET else srgb('#C8503A'))
    dense = b.mixc(b.math('MULTIPLY', rh, 0.35), dense, srgb('#C8704A'))
    tl = b.mixc(b.math('MULTIPLY', stripe, 0.5 if TARGET else 0.36), base, srgb('#C27650') if TARGET else srgb('#B24A38'))
    dl = b.mixc(b.math('MULTIPLY', stripe, 0.5 if TARGET else 0.36), dense, srgb('#9A5A4A') if TARGET else srgb('#8E3F46'))
    sd = attr(b, 'gk_seed')
    fl = (srgb('#FBF4E4') if ITALY else b.mixc(b.mapr(sd, 0.5, 0.501, 0, 1), srgb('#F7F1E4'), srgb('#EDE0C8'))) if AM else b.mixc(b.mapr(sd, 0.5, 0.501, 0, 1), srgb('#EBC1A2'), srgb('#CFC8DE'))
    fld = b.mixc(1.0, fl, srgb('#C9CDEB') if ITALY else SHADE, blend='MULTIPLY')
    return b.mixc(flat, tl, fl), b.mixc(flat, dl, fld)


def ground_tint(b, g):
    geo = b.n('ShaderNodeNewGeometry')
    P = geo.outputs['Position']
    Px, Py, Pz = sep3(b, P)
    Nx, Ny, Nz = sep3(b, geo.outputs['Normal'])
    def noise(scale, detail=2.0, off=(0, 0, 0)):
        nz = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
        vec = b.vm('ADD', P, off).outputs[0] if any(off) else P
        b.nt.links.new(b.vm('SCALE', vec, scale).outputs[0], nz.inputs['Vector'])
        nz.inputs['Scale'].default_value = 1.0
        nz.inputs['Detail'].default_value = detail
        return nz.outputs[0]
    pga = b.n('ShaderNodeAttribute', attribute_name='gk_perg')
    pg = pga.outputs['Fac']
    wla = b.n('ShaderNodeAttribute', attribute_name='gk_twall')
    pg_wall = wla.outputs['Fac']
    deep = b.mapr(noise(1 / 35.0), 0.45, 0.58, 0, 0.75)
    sage = b.mixc(deep, srgb('#9AA872') if AM else srgb('#8FB37E'), srgb('#3F6A45') if AM else srgb('#4C8A5A'))
    # soft painted vegetation masses over the terrace geometry
    mass = b.mapr(noise(1 / 6.0, 3.0, (13, 5, 2)), 0.5, 0.62, 0, 0.6)
    sage = b.mixc(mass, sage, srgb('#4D7048') if AM else srgb('#3E7E52'))
    vo = b.n('ShaderNodeTexVoronoi', voronoi_dimensions='3D', feature='F1')
    b.nt.links.new(b.vm('SCALE', P, 1 / 3.5).outputs[0], vo.inputs['Vector'])
    crown = b.mapr(vo.outputs['Distance'], 0.42, 0.5, 1, 0)
    cs = b.n('ShaderNodeSeparateColor')
    b.nt.links.new(vo.outputs['Color'], cs.inputs[0])
    lemon = b.mapr(cs.outputs[0], 0.88, 0.89, 0, 1)
    dot = b.math('MULTIPLY', lemon, b.mapr(vo.outputs['Distance'], 0.16, 0.2, 1, 0))
    terr = b.mapr(Nz, 0.6, 0.75, 0, 1)
    tcol = b.mixc(crown, srgb('#AABD74') if AM else srgb('#A9C77F'), srgb('#56784A') if AM else srgb('#4C8A5A'))
    tcol = b.mixc(dot, tcol, srgb('#F6D83C'))
    # lemon pergola rows: light green strips with yellow dots
    wob = b.math('MULTIPLY', noise(1 / 9.0, 1.0, (3, 9, 1)), 1.2)
    row = b.math('FRACT', b.math('ADD', b.math('DIVIDE', Pz, 2.2), wob))
    perg = b.math('MULTIPLY', b.mapr(row, 0.10, 0.14, 0, 1), b.mapr(row, 0.30, 0.34, 1, 0))
    pm = b.math('MULTIPLY', perg, b.mapr(noise(1 / 22.0, 1.0, (7, 1, 4)), 0.38, 0.46, 0, 1))
    pdots = b.math('MULTIPLY', b.math('MULTIPLY', pm, b.mapr(cs.outputs[1], 0.5, 0.52, 0, 1)), b.mapr(vo.outputs['Distance'], 0.3, 0.34, 1, 0))
    tcol = b.mixc(b.math('MULTIPLY', pm, 0.6), tcol, srgb('#A6C47E') if ITALY else srgb('#A4BF7E'))
    tcol = b.mixc(pdots, tcol, srgb('#E3D060') if ITALY else srgb('#F6D83C'))
    c = b.mixc(b.math('MULTIPLY', terr, 0.9), sage, tcol)
    wl = b.math('FRACT', b.math('ADD', b.math('DIVIDE', Pz, 3.0), b.math('MULTIPLY', noise(1 / 14.0, 1.0, (9, 2, 6)), 0.5)))
    wline = b.math('MULTIPLY', b.mapr(wl, 0.0, 0.02, 0, 1), b.mapr(wl, 0.05, 0.08, 1, 0))
    c = b.mixc(b.math('MULTIPLY', wline, 0.55), c, srgb('#6C8658'))
    wl2 = b.math('MULTIPLY', b.mapr(wl, 0.08, 0.1, 0, 1), b.mapr(wl, 0.12, 0.14, 1, 0))
    c = b.mixc(b.math('MULTIPLY', wl2, 0.0), c, srgb('#E6DAC0'))       # style3: no white contour lines on the slope
    # irregular terrace edge: fade the geometric wall faces into vegetation
    rock = b.mapr(Nz, 0.45, 0.25, 0, 1)
    rock = b.math('MULTIPLY', rock, b.mapr(noise(1 / 3.0, 2.0, (5, 5, 5)), 0.45, 0.6, 0.0, 1.0))
    cliff = b.math('MULTIPLY', b.mapr(Nz, 0.4, 0.3, 0, 1), b.mapr(Pz, 55, 70, 0, 1))
    rock = b.math('MAXIMUM', rock, b.math('MULTIPLY', cliff, b.mapr(noise(1 / 12.0, 2.0, (2, 8, 3)), 0.4, 0.55, 0, 1)))
    stone_c = b.mixc(b.math('MULTIPLY', b.mapr(b.math('FRACT', b.math('DIVIDE', Pz, 0.5)), 0.0, 0.08, 1, 0), 0.12), srgb('#E4D8BE'), srgb('#9C9A8C'))
    c = b.mixc(rock, c, stone_c)
    # r5: west slope - the coarse carved steps of the terrain (6-8 m) get one calm olive wash, not blotchy stone
    west = b.math('MULTIPLY', b.mapr(Px, -85, -110, 0, 1, smooth=True), b.mapr(Pz, 14, 22, 0, 1))
    riser = b.math('MULTIPLY', b.math('MULTIPLY', west, b.mapr(Nz, 0.6, 0.4, 0, 1, smooth=True)), b.math('SUBTRACT', 1.0, pg_wall))
    calm = b.mixc(b.mapr(noise(1 / 18.0, 1.0, (4, 4, 9)), 0.4, 0.62, 0, 1, smooth=True), srgb('#8FA862'), srgb('#7C9A5C'))
    c = b.mixc(b.math('MULTIPLY', riser, 0.85), c, calm)
    if ITALY:
        # less green: a third of the saturation goes, silvery olive groves, ochre dry grass and limestone patches
        hs_ = b.n('ShaderNodeHueSaturation')
        hs_.inputs['Saturation'].default_value = 0.8 if TARGET else 0.74
        hs_.inputs['Value'].default_value = 0.78 if TARGET else 0.97
        if TARGET:
            hs_.inputs['Hue'].default_value = 0.46
        b.nt.links.new(c, hs_.inputs['Color'])
        c = hs_.outputs[0]
        flat_i = b.mapr(Nz, 0.55, 0.8, 0, 1)
        dry = b.math('MULTIPLY', b.mapr(noise(1 / 26.0, 1.0, (23, 5, 8)), 0.58, 0.70, 0, 0.25 if TARGET else 0.42), flat_i)
        c = b.mixc(dry, c, srgb('#BDB470') if TARGET else srgb('#D4D890'))
        silver = b.math('MULTIPLY', b.mapr(noise(1 / 40.0, 1.0, (31, 9, 2)), 0.50, 0.62, 0, 0.65), flat_i)
        c = b.mixc(silver, c, srgb('#A9AE72') if TARGET else srgb('#B8C4A4'))
        lime = b.math('MULTIPLY', b.mapr(Nz, 0.7, 0.45, 0, 1), b.mapr(noise(1 / 9.0, 2.0, (5, 3, 1)), 0.45, 0.58, 0, 0.7))
        c = b.mixc(lime, c, srgb('#E3DCCB'))
    # r5: lemon pergola canopy (leaf dabs + lemons) and pale timber posts
    canopy = b.mixc(crown, srgb('#A0BC74') if ITALY else srgb('#C3D56C'), srgb('#78A056') if ITALY else srgb('#7FA650'))
    canopy = b.mixc(b.mapr(vo.outputs['Distance'], 0.2, 0.24, 1, 0), canopy, srgb('#88B25C') if ITALY else srgb('#F6D83C'))
    c = b.mixc(b.mapr(pg, 0.75, 0.9, 0, 1), c, canopy)
    c = b.mixc(b.math('MULTIPLY', b.mapr(pg, 0.25, 0.4, 0, 1), b.mapr(pg, 0.75, 0.6, 0, 1)), c, srgb('#D9CCAE'))
    return c, b.mixc(1.0, c, srgb('#D5DCE6') if AM else SHADE, blend='MULTIPLY')


def slope_tint(b, g):
    t, d = ground_tint(b, g)
    # style3 (realism patch 4): bare limestone on steep terrain behind the church and on the west headland
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    Nz = sep3(b, geo.outputs['Normal'])[2]
    def box(x0, x1, y0, y1, z0, z1):
        return b.math('MULTIPLY', b.math('MULTIPLY', inrange(b, Px, x0, x1, 4.0), inrange(b, Py, y0, y1, 4.0)), inrange(b, Pz, z0, z1, 4.0))
    rock = b.math('MULTIPLY', b.mapr(Nz, 0.62, 0.48, 0, 1, smooth=True), b.math('MAXIMUM', box(58, 125, 45, 115, 30, 120), box(-400, -110, 60, 300, 60, 250)))
    nz = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
    b.nt.links.new(b.vm('MULTIPLY', geo.outputs['Position'], (0.5, 0.5, 0.06)).outputs[0], nz.inputs['Vector'])
    nz.inputs['Scale'].default_value = 1.0
    nz.inputs['Detail'].default_value = 1.0
    rc = b.mixc(b.mapr(nz.outputs[0], 0.4, 0.6, 0, 1), (srgb('#CBC2A6') if TARGET else srgb('#E3E6C4')) if ITALY else srgb('#EAD9B8'), (srgb('#A9A28E') if TARGET else srgb('#D4DAAE')) if ITALY else srgb('#DCC9A2'))     # vertical strokes
    def big(sc_, off):
        n_ = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
        b.nt.links.new(b.vm('SCALE', b.vm('ADD', geo.outputs['Position'], off).outputs[0], sc_).outputs[0], n_.inputs['Vector'])
        n_.inputs['Scale'].default_value = 1.0
        n_.inputs['Detail'].default_value = 1.0
        return n_.outputs[0]
    olive = b.mapr(big(1 / 42.0, (11.0, 3.0, 7.0)), 0.52, 0.62, 0, 0.5, smooth=True)       # darker olive groves
    olive = b.math('MULTIPLY', olive, b.mapr(Nz, 0.55, 0.75, 0, 1))
    lemon = b.math('MULTIPLY', b.mapr(big(1 / 30.0, (41.0, 17.0, 5.0)), 0.54, 0.62, 0, 0.42, smooth=True), b.mapr(Nz, 0.7, 0.85, 0, 1))   # lemon terraces
    t = b.mixc(lemon, b.mixc(olive, t, srgb('#8E9E76') if ITALY else srgb('#5F8249')), (srgb('#A8A458') if TARGET else srgb('#CBD27E')) if ITALY else srgb('#C6D066'))
    d = b.mixc(lemon, b.mixc(olive, d, mul('#5F8249', '#C4D0EA')), mul('#C6D066', '#C4D0EA'))
    return b.mixc(rock, t, rc), b.mixc(rock, d, b.mixc(1.0, srgb('#D2D8B0') if ITALY else srgb('#C9B894'), srgb('#C4D0EA'), blend='MULTIPLY'))


def mulshade(hexc):
    c = srgb(hexc)
    return tuple(c[i] * SHADE[i] for i in range(3)) + (1,)


def dome_tint(b, g):
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    cx, cy, zmin, rad = DOME_PAR
    ph = b.math('ARCTAN2', b.math('SUBTRACT', Py, cy), b.math('SUBTRACT', Px, cx))
    nsc = max(8, int(round(2 * math.pi * rad / 1.25)))
    u = b.math('MULTIPLY', ph, nsc / (2 * math.pi))
    v = b.math('DIVIDE', b.math('SUBTRACT', Pz, zmin), 1.1)
    a = b.math('FRACT', b.math('ADD', u, v))
    c2 = b.math('FRACT', b.math('SUBTRACT', u, v))
    ca = b.math('GREATER_THAN', a, 0.5)
    cc = b.math('GREATER_THAN', c2, 0.5)
    chk = b.math('ABSOLUTE', b.math('SUBTRACT', ca, cc))
    ea = b.math('MINIMUM', a, b.math('SUBTRACT', 1.0, a))
    ec = b.math('MINIMUM', c2, b.math('SUBTRACT', 1.0, c2))
    # style3 (realism patch 3): yellow field, green diamond lattice, a green dot in each diamond, no blue
    edge = b.mapr(b.math('MINIMUM', ea, ec), 0.045, 0.08, 1, 0)
    da_, dc_ = b.math('SUBTRACT', a, 0.5), b.math('SUBTRACT', c2, 0.5)
    dot = b.mapr(b.math('SQRT', b.math('ADD', b.math('MULTIPLY', da_, da_), b.math('MULTIPLY', dc_, dc_))), 0.06, 0.09, 1, 0)
    yh = hash3(b, b.math('FLOOR', b.math('ADD', u, v)), b.math('FLOOR', b.math('SUBTRACT', u, v)), 1.0)
    col = b.mixc(b.math('MULTIPLY', yh, 0.5), srgb('#F1CB45'), srgb('#F6DC72'))        # tile to tile value change
    col = b.mixc(b.math('MAXIMUM', edge, dot), col, srgb('#2E9A6B'))
    return col, b.mixc(1.0, col, SHADE, blend='MULTIPLY')


def simple(hexa, hexd=None):
    def f(b, g):
        t = srgb(hexa)
        d = srgb(hexd) if hexd else mulshade(hexa)
        n = b.n('ShaderNodeRGB')
        n.outputs[0].default_value = t
        n2 = b.n('ShaderNodeRGB')
        n2.outputs[0].default_value = d
        return n.outputs[0], n2.outputs[0]
    return f


# land mask for the sea: R sigma 2 m, G sigma 8 m, B sigma 40 m
def build_land():
    pts = []
    for o in bpy.data.objects:
        if o.type != 'MESH' or o.name in ('gk_sea',) or o.name.startswith('boat') or o.name.startswith('gk_festival'):
            continue
        vv, pc_, lv_, ls_ = mesh_arrays(o)
        pts.append(vv[vv[:, 2] > 0.3][:, :2])
        pts.append(pc_[pc_[:, 2] > 0.3][:, :2])
    pts = np.concatenate(pts)
    sel = pts[(np.abs(pts[:, 0]) < 700) & (pts[:, 1] > -400) & (pts[:, 1] < 500)]
    x0, x1 = sel[:, 0].min() - 60, sel[:, 0].max() + 60
    y0, y1 = sel[:, 1].min() - 60, sel[:, 1].max() + 60
    N = 2048
    Wm = max(x1 - x0, y1 - y0)
    x1, y1 = x0 + Wm, y0 + Wm
    h, _, _ = np.histogram2d(sel[:, 1], sel[:, 0], bins=N, range=[[y0, y1], [x0, x1]])
    m = (h > 0).astype(np.float32)
    for _ in range(2):
        m2 = m.copy()
        m2[1:] = np.maximum(m2[1:], m[:-1]); m2[:-1] = np.maximum(m2[:-1], m[1:])
        m2[:, 1:] = np.maximum(m2[:, 1:], m[:, :-1]); m2[:, :-1] = np.maximum(m2[:, :-1], m[:, 1:])
        m = m2
    ppm = N / Wm
    chans = [np.clip(blur(m, sg * ppm), 0, 1) for sg in (2.0, 8.0, 40.0)]
    img = bpy.data.images.new('gk_land', N, N, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    arr = np.stack(chans + [np.ones_like(m)], 2).astype(np.float32)
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    LOG('land mask', round(x0), round(x1), round(y0), round(y1))
    return img, (x0, y0, Wm)


def blur(a, sigma):
    h, w = a.shape
    ky = np.fft.rfftfreq(w)
    kx = np.fft.fftfreq(h)
    g = np.exp(-2 * (math.pi * sigma) ** 2 * (kx[:, None] ** 2 + ky[None, :] ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * g, s=a.shape)


LAND_IMG, LAND_BOX = build_land()

# dome parameters
_lm = bpy.data.objects['landmarks']
_fc, _ = FACE_CLASS['landmarks']
_v, _pc, _lv, _ls = mesh_arrays(_lm)
_dm = np.where(_fc == 'DOME')[0]
_dv = _v[np.unique(np.concatenate([_lv[_ls[i]:_ls[i] + 3] for i in _dm]))] if len(_dm) else np.array([[0, 0, 0.0]])
_cx, _cy = _dv[:, 0].mean(), _dv[:, 1].mean()
DOME_PAR = (float(_cx), float(_cy), float(_dv[:, 2].min()), float(np.hypot(_dv[:, 0] - _cx, _dv[:, 1] - _cy).max()))
LOG('dome', DOME_PAR, len(_dm))


def sea_tint(b, g):
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    x0, y0, Wm = LAND_BOX
    uv = comb3(b, b.math('DIVIDE', b.math('SUBTRACT', Px, x0), Wm), b.math('DIVIDE', b.math('SUBTRACT', Py, y0), Wm), 0.0)
    im = b.n('ShaderNodeTexImage')
    im.image = LAND_IMG
    im.interpolation = 'Linear'
    im.extension = 'EXTEND'
    b.nt.links.new(uv, im.inputs['Vector'])
    sp = b.n('ShaderNodeSeparateColor')
    b.nt.links.new(im.outputs['Color'], sp.inputs[0])
    r2, r8, r40 = sp.outputs[0], sp.outputs[1], sp.outputs[2]
    nmid = b.mapr(r40, 0.10, 0.34, 0, 1) if TARGET else b.mapr(r40, 0.03, 0.14, 0, 1)
    nnear = b.mapr(r8, 0.12, 0.40, 0, 1) if TARGET else b.mapr(r8, 0.04, 0.22, 0, 1)
    c = ((b.mixc(nmid, srgb('#1F66BA'), srgb('#2E92CC')) if TARGET else b.mixc(nmid, srgb('#1F55BE'), srgb('#3480D6'))) if ITALY else b.mixc(nmid, srgb('#134896'), srgb('#1E7FC8'))) if AM else b.mixc(nmid, srgb('#1B4FAE'), srgb('#1F8FD3'))
    c = b.mixc(nnear, c, (srgb('#3FD0C4') if TARGET else srgb('#2FD0D0') if ITALY else srgb('#3FC4CC')) if AM else srgb('#49C6D8'))
    # ripples stretched along X
    n1 = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
    b.nt.links.new(b.vm('MULTIPLY', geo.outputs['Position'], (0.05, 0.4, 1.0)).outputs[0], n1.inputs['Vector'])
    n1.inputs['Scale'].default_value = 1.0
    n1.inputs['Detail'].default_value = 1.0
    dark = b.math('MULTIPLY', b.mapr(n1.outputs[0], 0.50, 0.60, 0, 1), 0.45)
    c = b.mixc(dark, c, srgb('#17479C'))
    if TARGET:
        c = b.mixc(b.mapr(Py, -90.0, -220.0, 0, 0.55), c, srgb('#1B4A98'))        # darker ultramarine toward the bottom edge
    n2 = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
    b.nt.links.new(b.vm('MULTIPLY', b.vm('ADD', geo.outputs['Position'], (31.0, 7.0, 3.0)).outputs[0], (0.15, 0.9, 1.0)).outputs[0], n2.inputs['Vector'])
    n2.inputs['Scale'].default_value = 1.0
    n2.inputs['Detail'].default_value = 0.0
    glint = b.math('MULTIPLY', b.mapr(n2.outputs[0], 0.76, 0.80, 0, 1), 0.3)
    c = b.mixc(glint, c, PAPER)
    if TARGET:
        # sun-glint path east of the church: pale streaks over a soft band
        gband = b.math('MULTIPLY', b.mapr(b.math('ABSOLUTE', b.math('SUBTRACT', Px, 100.0)), 45.0, 12.0, 0, 1), b.mapr(Py, -22.0, -40.0, 0, 1))
        gband = b.math('MULTIPLY', gband, b.mapr(Py, -380.0, -90.0, 0, 1))
        gstr = b.mapr(n2.outputs[0], 0.50, 0.64, 0, 1)
        c = b.mixc(b.math('MULTIPLY', gband, b.math('MULTIPLY', gstr, 0.9)), c, srgb('#F2FAF5'))
        c = b.mixc(b.math('MULTIPLY', gband, 0.12), c, srgb('#7BBBC6'))
    # foam: bands off the shore broken by noise
    n3 = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
    b.nt.links.new(b.vm('SCALE', geo.outputs['Position'], 0.35).outputs[0], n3.inputs['Vector'])
    n3.inputs['Scale'].default_value = 1.0
    n3.inputs['Detail'].default_value = 2.0
    nb = n3.outputs[0]
    f1 = b.math('MULTIPLY', b.mapr(r2, 0.20, 0.30, 0, 1), b.mapr(r2, 0.45, 0.60, 1, 0))
    f1 = b.math('MULTIPLY', f1, b.mapr(nb, 0.35, 0.45, 0, 1))
    f2 = b.math('MULTIPLY', b.mapr(r8, 0.10, 0.13, 0, 1), b.mapr(r8, 0.16, 0.19, 1, 0))
    f2 = b.math('MULTIPLY', f2, b.mapr(nb, 0.55, 0.62, 0, 1))
    foam = b.math('MAXIMUM', f1, b.math('MULTIPLY', f2, 0.8))
    c = b.mixc(foam, c, PAPER)
    return c, c


def window_tint(b, g):
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    gr = b.mapr(b.math('FRACT', b.math('DIVIDE', Pz, 4.0)), 0.0, 1.0, 0.0, 0.45)
    c = b.mixc(gr, srgb('#1F2D63'), srgb('#6F93D0'))
    # style3 (realism review 1): dome drum windows are small rectangles, not tall arches
    dcx, dcy, dzmin, drad = DOME_PAR
    ddx, ddy = b.math('SUBTRACT', Px, dcx), b.math('SUBTRACT', Py, dcy)
    drr = b.math('SQRT', b.math('ADD', b.math('MULTIPLY', ddx, ddx), b.math('MULTIPLY', ddy, ddy)))
    drum = b.math('MULTIPLY', b.mapr(drr, drad + 1.2, drad + 1.6, 1, 0), b.mapr(Pz, dzmin - 8.0, dzmin - 7.5, 0, 1))
    small = inrange(b, Pz, dzmin - 3.6, dzmin - 2.2, 0.03)
    c = b.mixc(drum, c, b.mixc(small, srgb('#F3E2BF'), srgb('#2B4288')))
    cd_ = b.mixc(drum, c, b.mixc(small, mul('#F3E2BF', '#B9C7E0'), srgb('#2B4288')))
    if ITALY:
        rc_ = arch_recess(b)
        c, cd_ = b.mixc(rc_, c, recess_col()), b.mixc(rc_, cd_, recess_col())
    return c, cd_


def stone_tint(b, g):
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    Nx, Ny, Nz = sep3(b, geo.outputs['Normal'])
    roof = b.math('MULTIPLY', b.mapr(Nz, 0.85, 0.95, 0, 1), b.mapr(Pz, 7, 9, 0, 1))
    h = hash3(b, b.math('FLOOR', b.math('DIVIDE', Px, 7.0)), b.math('FLOOR', b.math('DIVIDE', Py, 7.0)), 5.0)
    rc = b.mixc(b.mapr(h, 0.7, 0.701, 0, 1), srgb('#F4EBDA'), srgb('#E3A47E'))
    base = srgb('#DCD1BE')
    t = b.mixc(roof, base, rc)
    wallf = b.math('MULTIPLY', b.mapr(b.math('ABSOLUTE', Nz), 0.30, 0.20, 0, 1), b.mapr(Pz, 1.5, 3.0, 0, 1))
    t = b.mixc(wallf, t, srgb('#CBCDCB'))              # masonry walls: blue-grey, so the bastion arches read
    if TARGET:
        # warm grey masonry with ochre and blue-grey patches and block courses (world-anchored)
        P_ = geo.outputs['Position']
        def nz_(sc, off, det=2.0):
            n_ = b.n('ShaderNodeTexNoise', noise_dimensions='3D')
            b.nt.links.new(b.vm('SCALE', b.vm('ADD', P_, off).outputs[0], sc).outputs[0], n_.inputs['Vector'])
            n_.inputs['Scale'].default_value = 1.0
            n_.inputs['Detail'].default_value = det
            return n_.outputs[0]
        sw = b.mixc(b.mapr(nz_(1 / 6.0, (3.0, 9.0, 2.0)), 0.45, 0.62, 0, 1), srgb('#B4B1AB'), srgb('#9D9DA1'))
        sw = b.mixc(b.mapr(nz_(1 / 9.0, (17.0, 5.0, 8.0)), 0.55, 0.68, 0, 0.7), sw, srgb('#C8B08A'))
        sw = b.mixc(b.mapr(nz_(1 / 7.0, (41.0, 23.0, 4.0)), 0.58, 0.70, 0, 0.6), sw, srgb('#8D96AE'))
        sx_ = b.math('ADD', b.math('MULTIPLY', Px, b.math('MULTIPLY', Ny, -1.0)), b.math('MULTIPLY', Py, Nx))
        course = b.mapr(b.math('FRACT', b.math('DIVIDE', Pz, 0.9)), 0.0, 0.05, 1, 0)
        joint = b.mapr(b.math('FRACT', b.math('ADD', b.math('DIVIDE', sx_, 1.7), b.math('MULTIPLY', b.math('FLOOR', b.math('DIVIDE', Pz, 0.9)), 0.37))), 0.0, 0.04, 1, 0)
        sw = b.mixc(b.math('MULTIPLY', b.math('MAXIMUM', course, joint), 0.3), sw, srgb('#7A7B86'))
        t = b.mixc(wallf, t, sw)
    d = b.mixc(1.0, t, srgb('#D0CFE0') if TARGET else srgb('#B9C7E0'), blend='MULTIPLY')
    return t, d


mk_mat('WALL', None, None, 1.0, 0.9, 1.0, building=1.0, tint_nodes=wall_tint)
mk_mat('ROOF', None, None, 1.0, 0.9, 0.6, building=1.0, tint_nodes=roof_tint)
mk_mat('DOME', None, None, 1.0, 1.0, 0.6, tint_nodes=dome_tint)
mk_mat('TOWER', None, None, 1.0, 1.0, 1.0, tint_nodes=tower_tint)
def ground_hi_tint(b, g):
    t, d = ground_tint(b, g)
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    hi = b.math('MULTIPLY', b.mapr(Pz, 42, 55, 0, 1), b.mapr(Py, 110, 140, 0, 1))
    t, d = b.mixc(hi, t, srgb('#93AE64')), b.mixc(hi, d, mul('#93AE64', '#C4D0EA'))
    # piazza and the lanes around it are paved (realism review 2, item 4)
    pz = b.math('MULTIPLY', b.math('MULTIPLY', inrange(b, Px, -34.0, 34.0, 1.0), inrange(b, Py, 22.0, 60.0, 1.0)), inrange(b, Pz, 5.0, 19.0, 0.5))
    _pc = '#F3E6CC' if ITALY else '#EADFC8'
    return b.mixc(pz, t, srgb(_pc)), b.mixc(pz, d, mul(_pc, '#C4D0EA'))


mk_mat('GROUND', None, None, 1.0, 0.9, 0.40, scale=(0.012, 0.012, 0.004), tint_nodes=ground_hi_tint)
mk_mat('STONE', None, None, 1.0, 0.9, 1.0, scale=(0.01, 0.03, 0.03), tint_nodes=stone_tint)
mk_mat('VAULT', srgb('#FBF4E4' if ITALY else '#F7F1E4'), mul('#FBF4E4', '#C9CDEB') if ITALY else mul('#F7F1E4', '#CFD8E6'), 1.0, 0.9, 1.0)
for _k, _h in R6_TINT.items():
    mk_mat(_k, srgb(_h), mul(_h, '#CFD8F0' if ITALY else '#C2C8F2'), 1.0, 1.0, 1.0)
mk_mat('ANCHOR', srgb('#C4583A'), srgb('#A85248'), 1.0, 1.0, 0.3)
mk_mat('DARK', srgb('#1C2B56'), srgb('#1C2B56'), 1.0, 1.0, 0.0)
mk_mat('FLAT', srgb('#DDD6CC'), mul('#DDD6CC', '#BCC9DE'), 1.0, 0.9, 0.0, scale=(0.01, 0.03, 0.03))
mk_mat('SAND', srgb('#F2E8D0' if TARGET else '#F3DCA8'), mul('#F2E8D0' if TARGET else '#F3DCA8', '#BCC9DE'), 1.0, 0.9, 1.0, scale=(0.01, 0.03, 0.03))
mk_mat('SLOPE', None, None, 1.0, 0.9, 0.40, scale=(0.012, 0.012, 0.004), tint_nodes=slope_tint)
mk_mat('CYP', srgb('#2A5B45'), mul('#2A5B45', '#BCC9DE'), 1.0, 1.0, 0.0, scale=(0.02, 0.02, 0.02), building=0.0)
mk_mat('SEA', None, None, 1.0, 0.9, 0.5, scale=(0.006, 0.03, 0.04), tint_nodes=sea_tint)
mk_mat('WINDOW', None, None, 1.0, 1.0, 0.0, tint_nodes=window_tint)
for i, h in enumerate(('#F2705E', '#2F6FD0', '#F7DA4A') if ITALY else ('#F0483E', '#17AFAE', '#F6C12F')):
    mk_mat('ACC%d' % i, srgb(h), mul(h, '#A9A4EA'), 1.0, 1.0, 1.0)
def boat_tint(b, g):
    geo = b.n('ShaderNodeNewGeometry')
    Px, Py, Pz = sep3(b, geo.outputs['Position'])
    tc_ = b.n('ShaderNodeTexCoord')
    _ox, _oy, _oz = sep3(b, tc_.outputs['Object'])
    band = b.math('MULTIPLY', b.mapr(_oz, 0.40, 0.44, 0, 1), b.mapr(_oz, 0.62, 0.66, 1, 0))
    h = hash3(b, b.math('FLOOR', b.math('DIVIDE', Px, 3.0)), b.math('FLOOR', b.math('DIVIDE', Py, 3.0)), 3.0)
    col = b.mixc(b.mapr(h, 0.33, 0.331, 0, 1), srgb('#F2705E') if ITALY else srgb('#F0483E'), srgb('#2F6FD0'))
    col = b.mixc(b.mapr(h, 0.66, 0.661, 0, 1), col, srgb('#F7DA4A') if ITALY else srgb('#17AFAE'))
    if ITALY:
        col = b.mixc(b.mapr(h, 0.50, 0.501, 0, 1), col, srgb('#5CC9A7'))
        col = b.mixc(b.mapr(h, 0.83, 0.831, 0, 1), col, srgb('#F7DA4A'))
        t = b.mixc(band, col, srgb('#FDFBF5'))       # bright hull, white band
    else:
        t = b.mixc(band, srgb('#FDFBF5'), col)
    return t, b.mixc(1.0, t, SHADE, blend='MULTIPLY')


mk_mat('BOAT', None, None, 1.0, 1.0, 1.0, tint_nodes=boat_tint)
mk_mat('FOAM', srgb('#FBF8F1'), srgb('#FBF8F1'), 1.0, 1.0, 0.0)
mk_mat('SHRUBC', srgb('#6F8F58'), mul('#6F8F58', '#B9C7E0'), 1.0, 1.0, 1.0)
mk_mat('ROOF2', srgb('#DA683B'), mul('#DA683B', '#B9C7E0'), 1.0, 1.0, 1.0)
mk_mat('WHITEU', srgb('#FDFBF5'), mul('#FDFBF5', '#C2C8F2'), 1.0, 1.0, 1.0)
mk_mat('POLE', srgb('#EDE6D6'), mul('#EDE6D6', '#C2C8F2'), 1.0, 1.0, 1.0)
mk_mat('SKIN', srgb('#F2C7A5'), mul('#F2C7A5', '#C2C8F2'), 1.0, 1.0, 1.0)
mk_mat('SHRUB', srgb('#3F8F5B'), mul('#3F8F5B', '#C2C8F2'), 1.0, 1.0, 1.0)
mk_mat('BOUG0', srgb('#D9357F'), mul('#D9357F', '#C2C8F2'), 1.0, 1.0, 1.0)
mk_mat('BOUG1', srgb('#EE5C9E'), mul('#EE5C9E', '#C2C8F2'), 1.0, 1.0, 1.0)
mk_mat('BOUG2', srgb('#F08A3C'), mul('#F08A3C', '#C2C8F2'), 1.0, 1.0, 1.0)
mk_mat('ROCK', srgb('#D6CDBB'), mul('#D6CDBB', '#B4BCCF'), 1.0, 1.0, 0.0)
# line-only: opaque shadow caster, invisible to the camera
lo = bpy.data.materials.new('gk_LINEONLY')
lo.use_nodes = True
lo.node_tree.nodes.clear()
tb = lo.node_tree.nodes.new('ShaderNodeBsdfTransparent')
oo = lo.node_tree.nodes.new('ShaderNodeOutputMaterial')
lo.node_tree.links.new(tb.outputs[0], oo.inputs[0])
try:
    lo.use_transparent_shadow = False
except Exception as e:
    LOG('transparent shadow', e)
MATS['LINEONLY'] = lo

# assign: per object, one slot per class
CLASS_ORDER = ['FLAT', 'GROUND', 'WALL', 'ROOF', 'DOME', 'TOWER', 'STONE', 'DARK', 'SAND', 'SLOPE', 'CYP', 'SEA', 'WINDOW', 'ACC0', 'ACC1', 'ACC2', 'BOAT', 'ROCK', 'VAULT', 'SHRUBC', 'ANCHOR'] + list(R6_TINT) + ['LINEONLY']
for o in bpy.data.objects:
    if o.type != 'MESH':
        continue
    if o.name == 'gk_sea':
        o.data.materials.clear()
        o.data.materials.append(MATS['SEA'])
        continue
    if o.name not in FACE_CLASS:
        continue
    fc, mi = FACE_CLASS[o.name]
    me = o.data
    if o.name == 'terrain':
        # slope faces: green/sage by albedo is in the shader; 'Calce' faces of terrain stay walls
        pass
    present = [c for c in CLASS_ORDER if (fc == c).any()]
    if not present:
        present = ['WALL']
    me.materials.clear()
    for c in present:
        me.materials.append(MATS[c])
    newmi = np.array([present.index(c) for c in fc], dtype=np.int32) if len(fc) else np.zeros(0, np.int32)
    # faster: map
    lut = {c: i for i, c in enumerate(present)}
    newmi = np.fromiter((lut[c] for c in fc), dtype=np.int32, count=len(fc))
    me.polygons.foreach_set('material_index', newmi)
    me.update()
    if present == ['LINEONLY']:
        o['gk_lineonly'] = True
    LOG('classes', o.name, {c: int((fc == c).sum()) for c in present})

# line-only objects are invisible to the camera but still shade (props has umbrellas as ACC faces, stays visible)

# ---------------------------------------------------------------- runtime helpers (gk2_*)
import bmesh
LIFE = {}
dg0 = bpy.context.evaluated_depsgraph_get()
_boxes = UMB_ISLANDS.get('boxes', [])
if _boxes:
    _mn = np.min([b_[0] for b_ in _boxes], axis=0)
    _mx = np.max([b_[1] for b_ in _boxes], axis=0)
else:
    _mn, _mx = np.array([20, -60, 0.0]), np.array([80, -20, 3.0])
BEACH_RECT = (_mn[0] - 12, _mn[1] - 12, _mx[0] + 12, _mx[1] + 12)
rs_l = np.random.RandomState(SEED + 5150)
life_coll = bpy.data.collections.new('gk2_life')
sc.collection.children.link(life_coll)


def ground_at(x, y, z0=120.0):
    ok, loc, nrm, idx, ob, mat = sc.ray_cast(dg0, Vector((x, y, z0)), Vector((0, 0, -1)))
    return (loc.z, ob.name if ob else None, nrm.z if ok else 0) if ok else (None, None, 0)


def new_obj(name, bm, mats, loc, rot=(0, 0, 0), scl=(1, 1, 1)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(MATS[m])
    o = bpy.data.objects.new(name, me)
    life_coll.objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    o.scale = scl
    o['gk2'] = True
    return o


def bm_sphere(r=1.0, seg=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(4, seg // 2), radius=r)
    return bm


def bm_box(sx, sy, sz):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    return bm


def bm_cyl(r, d, seg=8):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=d)
    return bm


# umbrellas: round striped canopy + pole + sunbeds
nu = 0
for i, (a_, b_) in enumerate(_boxes):
    cx, cy = (a_[0] + b_[0]) / 2, (a_[1] + b_[1]) / 2
    gz, gn, _nz = ground_at(cx, cy)
    if gz is None or gn == 'gk_sea':
        gz = float(a_[2])
    r = float(np.clip(min(b_[0] - a_[0], b_[1] - a_[1]) * 0.5, 1.2, 2.0))
    acc = ['ACC0', 'ACC1', 'ACC2'][i % 3]
    pole = new_obj('gk2_pole%d' % i, bm_cyl(0.05, 2.2, 6), ['POLE'], (cx, cy, gz + 1.1))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=r, radius2=0.0, depth=0.55)
    for k, f in enumerate(bm.faces):
        f.material_index = 0 if (k % 2 == 0) else 1
    new_obj('gk2_can%d' % i, bm, [acc, 'WHITEU'], (cx, cy, gz + 2.3), rot=(0, 0, rs_l.uniform(0, 1.5)))
    ang = rs_l.uniform(-0.2, 0.2)
    for sgn in (-1, 1):
        new_obj('gk2_bed%d_%d' % (i, sgn), bm_box(0.7, 1.9, 0.14), ['WHITEU' if sgn < 0 else acc], (cx + sgn * 1.05, cy, gz + 0.32), rot=(0, 0, ang))
    nu += 1
LIFE['umbrellas'] = nu


def pick(n, region, test, tries=4000):
    out = []
    for _ in range(tries):
        if len(out) >= n:
            break
        x, y = rs_l.uniform(region[0], region[2]), rs_l.uniform(region[1], region[3])
        r_ = test(x, y)
        if r_ is not None:
            out.append(r_)
    return out


# boats on water (hull + coloured band), 5 on sand
def sea_test(x, y):
    for dx, dy in ((0, 0), (7, 0), (-7, 0), (0, 7), (0, -7)):
        gz, gn, _ = ground_at(x + dx, y + dy)
        if gn not in ('gk_sea', None):
            return None
    return (x, y, 0.0)


def sand_test(x, y):
    gz, gn, nz = ground_at(x, y)
    if gn in ('shore', 'terrain', 'props') and gz is not None and 0.2 < gz < 2.5 and nz > 0.9:
        gz2, gn2, _ = ground_at(x, y - 9)
        if gn2 == 'gk_sea' or gz2 is not None and gz2 < 0.2:
            return (x, y, gz)
    return None


reg_sea = (BEACH_RECT[0] - 30, BEACH_RECT[1] - 70, BEACH_RECT[2] + 70, BEACH_RECT[1] + 5)
nb = 0
for (x, y, z) in pick(10, reg_sea, sea_test) + pick(5, BEACH_RECT, sand_test):
    ang = rs_l.uniform(-0.5, 0.5) + (0.0 if z == 0.0 else 1.57)
    hull = bm_sphere(1.0, 14)
    for v_ in hull.verts:
        x_, y_, z_ = v_.co
        v_.co = (z_, y_ * (1.0 - 0.25 * abs(z_)), max(x_, 0.0) * 0.7)     # poles on X: pointed bow and stern, flat bottom
    new_obj('gk2_boat%d' % nb, hull, ['BOAT'], (x, y, z + 0.05), rot=(0, 0, ang), scl=(2.4, 0.85, 0.8))
    if z == 0.0:
        new_obj('gk2_wake%d' % nb, bm_sphere(1.0, 12), ['FOAM'], (x - 0.9 * math.cos(ang), y - 0.9 * math.sin(ang), 0.02), rot=(0, 0, ang), scl=(4.2, 1.5, 0.02))
    nb += 1
LIFE['boats'] = nb
# people
np_ = 0
for (x, y, z) in pick(34, BEACH_RECT, sand_test, 8000) + pick(0, BEACH_RECT, sand_test):
    col = ['ACC0', 'ACC1', 'ACC2', 'WHITEU'][np_ % 4]
    new_obj('gk2_man%d' % np_, bm_sphere(0.3, 8), [col], (x, y, z + 0.85), scl=(1.0, 1.0, 2.5))
    new_obj('gk2_head%d' % np_, bm_sphere(0.2, 8), ['SKIN'], (x, y, z + 1.65))
    np_ += 1
LIFE['people'] = np_


# cars and scooters on the road
def road_test(x, y):
    gz, gn, nz = ground_at(x, y)
    if gn in ('gk_lower_road', 'gk_ss163_west', 'gk_ss163_east', 'gk_ss163_junction') and nz > 0.9:
        best, ba = -1, 0.0
        for a2 in np.linspace(0, math.pi, 12, endpoint=False):
            h = 0
            for t in (-5, -3, 3, 5):
                g2, n2, _ = ground_at(x + t * math.cos(a2), y + t * math.sin(a2))
                h += (n2 == gn)
            if h > best:
                best, ba = h, a2
        if best >= 4:
            return (x, y, gz, ba)
    return None


rb = (-150, -140, 150, 20)
cars = pick(9, rb, road_test, 6000)
nc = 0
for k, (x, y, z, a2) in enumerate(cars):
    if k < 5:
        col = ['ACC0', 'ACC1', 'ACC2', 'WHITEU', 'ACC1'][k]
        new_obj('gk2_car%d' % k, bm_box(4.2, 1.8, 1.3), [col], (x, y, z + 0.75), rot=(0, 0, a2))
    else:
        new_obj('gk2_scoot%d' % k, bm_box(1.8, 0.6, 1.1), ['ACC%d' % (k % 3)], (x, y, z + 0.6), rot=(0, 0, a2))
    nc += 1
LIFE['cars_scooters'] = nc


# bougainvillea and shrubs on terraces / roofs near the focus
def top_test(x, y):
    gz, gn, nz = ground_at(x, y)
    if gn in ('gk_terraces', 'terrain') and nz > 0.85 and gz is not None and 2 < gz < 120 and math.hypot(x - 70, y - 13) > 35:
        return (x, y, gz)
    return None


reg_town = (FOCUS[0] - 200, FOCUS[1] - 20, FOCUS[0] + 150, FOCUS[1] + 200)
nbg = 0
for (x, y, z) in pick(36, reg_town, top_test, 12000):
    mm = ['BOUG0', 'BOUG1', 'BOUG2'][0 if rs_l.rand() < 0.4 else (1 if rs_l.rand() < 0.7 else 2)]
    for j in range(3):
        new_obj('gk2_boug%d_%d' % (nbg, j), bm_sphere(0.6, 8), [mm], (x + rs_l.uniform(-0.8, 0.8), y + rs_l.uniform(-0.8, 0.8), z + 0.5), scl=(1.0, 1.0, 0.7))
    nbg += 1
LIFE['bougainvillea'] = nbg
nsh = 0
for (x, y, z) in pick(20, reg_town, top_test, 12000):
    new_obj('gk2_shrub%d' % nsh, bm_sphere(1.0, 8), ['SHRUB'], (x, y, z + 0.6), scl=(1.0, 1.0, 0.8))
    nsh += 1
LIFE['shrubs'] = nsh


def slope_test(x, y):
    gz, gn, nz = ground_at(x, y)
    if gn == 'terrain' and nz > 0.8 and gz is not None and 25 < gz < 170 and math.hypot(x - 70, y - 13) > 45:
        for dx, dy in ((8, 0), (-8, 0), (0, 8), (0, -8)):
            g2, n2, _ = ground_at(x + dx, y + dy)
            if n2 != 'terrain':
                return None
        return (x, y, gz)
    return None


reg_sl = (-320, -40, 320, 320)
ncy = 0
for (gx_, gy_, gz_) in pick(8, reg_sl, slope_test, 20000):
    for j in range(int(rs_l.randint(3, 6))):
        x, y = gx_ + rs_l.uniform(-5, 5), gy_ + rs_l.uniform(-5, 5)
        z, nm_, _n = ground_at(x, y)
        if nm_ != 'terrain':
            continue
        bmc = bmesh.new()
        bmesh.ops.create_cone(bmc, cap_ends=True, segments=7, radius1=1.0, radius2=0.05, depth=8.0)
        new_obj('gk2_cyp%d' % ncy, bmc, ['CYP'], (x, y, z + 3.6), scl=(1.0, 1.0, float(rs_l.uniform(0.8, 1.3))))
        ncy += 1
LIFE['cypresses'] = ncy
nhs = 0
for (x, y, z) in []:
    ang = rs_l.uniform(0, 3.14)
    new_obj('gk2_hs%d' % nhs, bm_box(6, 8, 6), ['WHITEU'], (x, y, z + 2.5), rot=(0, 0, ang))
    bmr = bmesh.new()
    bmesh.ops.create_cone(bmr, cap_ends=True, segments=4, radius1=5.4, radius2=0.2, depth=2.4)
    new_obj('gk2_hr%d' % nhs, bmr, ['ROOF2'], (x, y, z + 6.6), rot=(0, 0, ang + 0.785), scl=(0.75, 1.0, 1.0))
    nhs += 1
LIFE['small_houses'] = nhs
LOG('life', LIFE)
# live-3D: GK_LIVE_HIDE="prefix1,prefix2" takes objects whose name starts with a prefix out of the render and out of the exported geometry
_LIVE_HIDE = [q_ for q_ in os.environ.get('GK_LIVE_HIDE', '').split(',') if q_]
if _LIVE_HIDE:
    _nh = 0
    for _o in bpy.data.objects:
        if _o.name.startswith(tuple(_LIVE_HIDE)):
            _o.hide_render = True
            _nh += 1
    LOG('live hide', _LIVE_HIDE, _nh, 'objects')
if ITALY:
    # graphic light: the hill and the terraces do not cast onto the town
    for _on in ('terrain', 'gk_cliff_w', 'gk_terraces'):
        if _on in bpy.data.objects:
            bpy.data.objects[_on].visible_shadow = False
if GK_HERO == 'live':
    # live-3D fix (realism review): the west-edge house at (-123..-108, -20..0) sits in the slope; terrain in front of its wall
    # shows as an arch-shaped gap with green hill. Lower the few terrain vertices around it (in memory only).
    _te = bpy.data.objects['terrain']
    _tco = np.empty(len(_te.data.vertices) * 3, np.float32)
    _te.data.vertices.foreach_get('co', _tco)
    _tco = _tco.reshape(-1, 3)
    def _sm(t_):
        t_ = np.clip(t_, 0, 1)
        return t_ * t_ * (3 - 2 * t_)
    _wf = _sm((_tco[:, 0] + 127.0) / 4.0) * _sm((-104.0 - _tco[:, 0]) / 4.0) * _sm((_tco[:, 1] + 24.0) / 4.0) * _sm((4.0 - _tco[:, 1]) / 4.0)
    _tco[:, 2] -= 6.0 * _wf
    _te.data.vertices.foreach_set('co', _tco.ravel())
    _te.data.update()
    bpy.context.view_layer.update()
    LOG('live west-house terrain fix', int((_wf > 0).sum()), 'verts')

# ---------------------------------------------------------------- sheet mask (section 7)
def blur(a, sigma):
    h, w = a.shape
    ky = np.fft.rfftfreq(w)
    kx = np.fft.fftfreq(h)
    g = np.exp(-2 * (math.pi * sigma) ** 2 * (kx[:, None] ** 2 + ky[None, :] ** 2))
    return np.fft.irfft2(np.fft.rfft2(a) * g, s=a.shape)


def smoothstep(a, e0, e1):
    t = np.clip((a - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# (cx, cy, length/W, width px (at 2560), angle deg)
STROKES = {
    'K1': [(0.34, 0.95, 0.40, 230, 2.5), (0.72, 0.955, 0.34, 190, -3.0), (0.55, 0.96, 0.50, 220, 1.0),
           (0.30, 0.04, 0.34, 190, -9.0), (0.76, 0.04, 0.34, 210, 7.0), (0.57, 0.02, 0.30, 170, -2.0),
           (0.05, 0.40, 0.30, 190, 86.0), (0.06, 0.66, 0.26, 170, 84.0), (0.95, 0.35, 0.28, 180, 92.0), (0.94, 0.65, 0.26, 170, 88.0)],
}
STROKES['K2'] = STROKES['K1']
STROKES['K3'] = STROKES['K1']
STROKES['CHURCH'] = [(0.30, 0.97, 0.45, 220, 2.0), (0.78, 0.97, 0.40, 200, -2.0), (0.10, 0.45, 0.30, 190, 86.0), (0.90, 0.40, 0.30, 190, 94.0)]
SHAPE = {'HERO': (0.5, 0.5, 0.6, 0.6), 'K1': (0.50, 0.50, 0.46, 0.45), 'K2': (0.50, 0.50, 0.46, 0.45), 'K3': (0.53, 0.50, 0.45, 0.45), 'CHURCH': (0.50, 0.50, 0.47, 0.46)}


_EN = {}


def edge_noise():
    if 'n' not in _EN:
        rs = np.random.RandomState(SEED + 321)
        def fld(sig):
            f = blur(rs.randn(H, W).astype(np.float32), sig * S)
            return f / f.std()
        _EN['n'] = (0.012 * fld(90) + 0.006 * fld(30) + 0.0025 * fld(8)).astype(np.float32)
    return _EN['n']


def build_shape(name, grow=0.0):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    cx, cy, ax, ay = SHAPE[name]
    ex = 5.0
    gx, gy = grow / W, grow / W   # grow in px, isotropic enough
    ux = np.abs(xx / W - cx) / (ax + grow / W)
    uy = np.abs(yy / H - cy) / (ay + grow / H)
    rr = (ux ** ex + uy ** ex) ** (1.0 / ex)
    inside = rr <= 1.0 + edge_noise()
    if FULL:
        inside = np.ones_like(inside)
    for (sx, sy, ln, wd, ang) in []:
        cxp, cyp = sx * W, sy * H
        half = ln * W / 2
        r0 = wd * S / 2 + grow
        th = math.radians(ang)
        dx, dy = xx - cxp, yy - cyp
        t = dx * math.cos(th) + dy * math.sin(th)
        nrm = -dx * math.sin(th) + dy * math.cos(th)
        u = np.clip((t / half + 1) / 2, 0, 1)
        prof = 1 - 0.7 * np.maximum(smoothstep(u, 0.75, 1.0), smoothstep(1 - u, 0.75, 1.0))
        tc = np.clip(t, -half, half)
        # distance to the segment, radius from the taper at the clamped point
        uc = np.clip((tc / half + 1) / 2, 0, 1)
        prc = 1 - 0.7 * np.maximum(smoothstep(uc, 0.75, 1.0), smoothstep(1 - uc, 0.75, 1.0))
        dd = np.sqrt((t - tc) ** 2 + nrm ** 2)
        inside |= dd <= r0 * prc
    return inside


def edge_ramp():
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    top, side = 56 * S, 90 * S
    r = np.clip((yy - top) / (40 * S), 0, 1) * np.clip((xx - side) / (40 * S), 0, 1) * np.clip((W - side - xx) / (40 * S), 0, 1) * np.clip((H - top - yy) / (40 * S), 0, 1)
    if FULL:
        r = np.ones_like(r)
    return r


def build_masks(name):
    sig = 18 * S
    colour = smoothstep(blur(build_shape(name).astype(np.float32), sig), 0.35, 0.65) * edge_ramp()
    ink = smoothstep(blur(build_shape(name, grow=80 * S).astype(np.float32), sig), 0.35, 0.65) * edge_ramp()
    return colour.astype(np.float32), ink.astype(np.float32)


def write_gray_png(path, a):
    """a: float 0..1, top row first -> 16-bit gray PNG through PPM + magick."""
    d = (np.clip(a, 0, 1) * 65535 + 0.5).astype('>u2')
    h, w = a.shape
    p = path + '.pgm'
    with open(p, 'wb') as f:
        f.write(b'P5 %d %d 65535\n' % (w, h))
        f.write(d.tobytes())
    subprocess.run([MAGICK, p, '-depth', '16', path], check=True)
    os.remove(p)


def write_rgb(path, a, quality=None):
    d = (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    h, w, _ = a.shape
    p = path + '.ppm'
    with open(p, 'wb') as f:
        f.write(b'P6 %d %d 255\n' % (w, h))
        f.write(d.tobytes())
    args = [MAGICK, p]
    if quality:
        args += ['-quality', str(quality), '-sampling-factor', '4:4:4']
    subprocess.run(args + [path], check=True)
    os.remove(p)


def read_img(path, rgba=True):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1].copy()     # top row first


CAM_PARAMS = {}
BASE_MAT = {}


def apply_cam_params(name):
    global COVER_FAR
    prm = CAM_PARAMS.get(name, {})
    COVER_FAR = prm.get('far', 230.0)
    GRP.nodes['gk_cover_map'].inputs[2].default_value = COVER_FAR
    if VLV:
        # GK_CHURCH_SUN=own (default): the close-up of the church has its own low west sun so every apse facet gets
        # its own value; =shared keeps the K1-K3 sun
        az_, el_ = (CHURCH_SUN if (name == 'CHURCH' and os.environ.get('GK_CHURCH_SUN', 'own') == 'own') else (SUN_AZ, SUN_EL))
        ts_ = Vector((math.sin(math.radians(az_)) * math.cos(math.radians(el_)), math.cos(math.radians(az_)) * math.cos(math.radians(el_)), math.sin(math.radians(el_))))
        GRP.nodes['gk_to_sun'].inputs[1].default_value = ts_
        sun.rotation_euler = ts_.to_track_quat('Z', 'Y').to_euler()
        LOG('sun', name, az_, el_)
    set_cyp(0.0 if prm.get('quiet_hills') else 0.9)
    for n in MATS['TOWER'].node_tree.nodes:
        if n.bl_idname == 'ShaderNodeGroup':
            n.inputs['SheetBypass'].default_value = 1.0 if name == 'CHURCH' else 0.0
    for mt_ in MATS.values():
        for n in mt_.node_tree.nodes:
            if n.bl_idname == 'ShaderNodeGroup' and 'HideBody' in n.inputs:
                n.inputs['HideBody'].default_value = 0.0 if (name == 'CHURCH' or FULL) else 1.0
                n.inputs['AerD'].default_value = CAMS[name][2]
    for mn in ('WALL', 'ROOF'):
        for n in MATS[mn].node_tree.nodes:
            if n.bl_idname == 'ShaderNodeGroup':
                n.inputs['Building'].default_value = 0.0 if name == 'CHURCH' else 1.0
    if FULL:
        # full bleed: no bare paper far from the focus (the brush cover thins out there), in any class
        for mt_ in MATS.values():
            for n in mt_.node_tree.nodes:
                if n.bl_idname == 'ShaderNodeGroup' and 'Cover1' in n.inputs and n.inputs['Cover0'].default_value > 0.5:
                    n.inputs['Cover1'].default_value = max(n.inputs['Cover1'].default_value, 1.0)
    for mn in ('GROUND', 'SLOPE'):
        for n in MATS[mn].node_tree.nodes:
            if n.bl_idname == 'ShaderNodeGroup':
                if mn not in BASE_MAT:
                    BASE_MAT[mn] = (n.inputs['Cover0'].default_value, n.inputs['Cover1'].default_value, n.inputs['ShadowGain'].default_value)
                c0, c1, g = BASE_MAT[mn]
                if prm.get('quiet_hills'):
                    c0, c1, g = c0 * 0.35, c1 * 0.2, g * 0.2
                elif VLV:
                    c1 = 1.0        # style4v2: cover 0.9 far from the focus let the stretched brush noise open pale paper streaks on the hill
                n.inputs['Cover0'].default_value, n.inputs['Cover1'].default_value, n.inputs['ShadowGain'].default_value = c0, c1, g


def set_cyp(c0):
    for n in MATS['CYP'].node_tree.nodes:
        if n.bl_idname == 'ShaderNodeGroup':
            n.inputs['Cover0'].default_value = c0


def bake_sheet(cmask, name=None):
    """Buildings are inside the sheet whole or not at all: sample the mask at the body centre."""
    n_in = n_out = 0
    # style3 round 4 (realism review 2): nothing may float. Visibility of every body, then every small part
    # (window frames, ledges, parapets, roof slabs) follows the smallest body whose box holds it.
    Bb0 = np.array(BODIES) if BODIES else np.zeros((0, 10))
    shb0 = np.zeros(len(Bb0), np.float32)
    for i_, bb in enumerate(Bb0):
        cr = np.array([[x_, y_, z_] for x_ in (bb[0], bb[2]) for y_ in (bb[1], bb[3]) for z_ in (bb[4], bb[5])])
        pcr, _ = project(cr)
        pc0, _ = project(np.array([[(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2, (bb[4] + bb[5]) / 2]]))
        xi0 = int(np.clip(pc0[0, 0], 0, W - 1)); yi0 = int(np.clip(pc0[0, 1], 0, H - 1))
        ok_ = (pcr[:, 0].min() > 90 * S + 190 * S) and (pcr[:, 0].max() < W - 90 * S - 190 * S) and (pcr[:, 1].min() > 56 * S + 150 * S)
        inn_ = (pc0[0, 0] > 90 * S + 300 * S) and (pc0[0, 0] < W - 90 * S - 300 * S) and (pc0[0, 1] > 56 * S + 110 * S)
        shb0[i_] = 1.0 if (cmask[yi0, xi0] > 0.5 and ok_ and inn_) else 0.0
    order0 = np.argsort(Bb0[:, 6]) if len(Bb0) else []
    HID_BOXES = []
    VIS_BOXES = []
    n_follow = 0
    for o in bpy.data.objects:
        if o.type != 'MESH' or 'gk_cx' not in o.data.attributes:
            continue
        me = o.data
        n = len(me.polygons)
        c = np.empty((3, n), np.float32)
        for ax, nm in enumerate(('gk_cx', 'gk_cy', 'gk_cz')):
            me.attributes[nm].data.foreach_get('value', c[ax])
        dcen = np.linalg.norm(c.T - np.array(FOCUS), axis=1)
        set_face_attr(me, 'gk_cb', np.ones_like(dcen))
        px, _ = project(c.T)
        pcf = mesh_arrays(o)[1]
        pxf, _ = project(pcf)
        key = np.round(c.T * 50).astype(np.int64)
        uk, invb = np.unique(key, axis=0, return_inverse=True)
        invb = invb.ravel()
        xmn = np.full(len(uk), 1e9); xmx = np.full(len(uk), -1e9); ymn = np.full(len(uk), 1e9); ymx = np.full(len(uk), -1e9)
        np.minimum.at(xmn, invb, pxf[:, 0]); np.maximum.at(xmx, invb, pxf[:, 0])
        np.minimum.at(ymn, invb, pxf[:, 1]); np.maximum.at(ymx, invb, pxf[:, 1])
        okb = (xmn > 90 * S + 190 * S) & (xmx < W - 90 * S - 190 * S) & (ymn > 56 * S + 150 * S)
        xi = np.clip(px[:, 0].astype(int), 0, W - 1)
        yi = np.clip(px[:, 1].astype(int), 0, H - 1)
        v = (cmask[yi, xi] > 0.5).astype(np.float32)
        inner = (px[:, 0] > 90 * S + 300 * S) & (px[:, 0] < W - 90 * S - 300 * S) & (px[:, 1] > 56 * S + 110 * S)
        v *= inner
        v *= okb[invb]
        if 'gk_own' in me.attributes:
            ow = np.empty(n, np.float32)
            me.attributes['gk_own'].data.foreach_get('value', ow)
            v *= (ow > 0.5)
        if o.name == 'shore':
            low_ = pcf[:, 2] < 3.0
            xf_ = np.clip(pxf[:, 0].astype(int), 0, W - 1)
            yf_ = np.clip(pxf[:, 1].astype(int), 0, H - 1)
            v = np.where(low_, (cmask[yf_, xf_] > 0.3).astype(np.float32), v)
        if name != 'CHURCH' and not FULL and (o.name == 'town' or o.name.startswith('gk_roof_')):
            part = np.ones(n, bool)
            if 'gk_isbody' in me.attributes:
                ib = np.empty(n, np.float32)
                me.attributes['gk_isbody'].data.foreach_get('value', ib)
                part = ib < 0.5
            found_ = ~part
            for i_ in order0:
                bb = Bb0[i_]
                m = (~found_) & (pcf[:, 0] > bb[0] - 0.8) & (pcf[:, 0] < bb[2] + 0.8) & (pcf[:, 1] > bb[1] - 0.8) & (pcf[:, 1] < bb[3] + 0.8) & (pcf[:, 2] > bb[4] - 1.0) & (pcf[:, 2] < bb[5] + 3.0)
                if shb0[i_] < 0.5:
                    n_follow += int((m & (v > 0.5)).sum())
                    v[m] = 0.0
                found_ |= m
        if FULL:
            v[:] = 1.0          # full bleed: every body is whole and visible
        if o.name == 'terrain':
            v[:] = 1.0          # style3 round 4: the hill is never a hidden body (pale streak above the town)
        if o.name == 'town' and name != 'CHURCH' and not FULL:
            # hidden islands of the town, by their real per-face result (covers islands that are not in BODIES)
            gmn = np.full((len(uk), 3), 1e9); gmx = np.full((len(uk), 3), -1e9)
            np.minimum.at(gmn, invb, pcf); np.maximum.at(gmx, invb, pcf)
            gv = np.bincount(invb, weights=v, minlength=len(uk)) / np.maximum(np.bincount(invb, minlength=len(uk)), 1)
            gs = gmx - gmn
            for g_ in np.where((gv < 0.5) & (gs[:, 0] > 4) & (gs[:, 1] > 4) & (gs[:, 2] > 3))[0]:
                HID_BOXES.append((gmn[g_, 0], gmn[g_, 1], gmx[g_, 0], gmx[g_, 1], gmn[g_, 2], gmx[g_, 2]))
            for g_ in np.where((gv >= 0.5) & (gs[:, 0] > 2) & (gs[:, 1] > 2) & (gs[:, 2] > 2))[0]:
                VIS_BOXES.append((gmn[g_, 0], gmn[g_, 1], gmx[g_, 0], gmx[g_, 1], gmn[g_, 2], gmx[g_, 2]))
        set_face_attr(me, 'gk_sh', v)
        n_in += int(v.sum())
        n_out += int(n - v.sum())
    if 'glass' in bpy.data.objects and BODIES:
        go_ = bpy.data.objects['glass']
        pcg = mesh_arrays(go_)[1]
        pxg, _ = project(pcg)
        Bb = np.array(BODIES)
        shb = np.zeros(len(Bb), np.float32)
        for i_, bb in enumerate(Bb):
            cr = np.array([[x_, y_, z_] for x_ in (bb[0], bb[2]) for y_ in (bb[1], bb[3]) for z_ in (bb[4], bb[5])])
            pcr, _ = project(cr)
            cx_, cy_, cz_ = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2, (bb[4] + bb[5]) / 2
            pc0, _ = project(np.array([[cx_, cy_, cz_]]))
            xi0 = int(np.clip(pc0[0, 0], 0, W - 1)); yi0 = int(np.clip(pc0[0, 1], 0, H - 1))
            ok_ = (pcr[:, 0].min() > 90 * S + 190 * S) and (pcr[:, 0].max() < W - 90 * S - 190 * S) and (pcr[:, 1].min() > 56 * S + 150 * S)
            inn_ = (pc0[0, 0] > 90 * S + 300 * S) and (pc0[0, 0] < W - 90 * S - 300 * S) and (pc0[0, 1] > 56 * S + 110 * S)
            shb[i_] = 1.0 if (cmask[yi0, xi0] > 0.5 and ok_ and inn_) else 0.0
        shg = np.zeros(len(pcg), np.float32)
        found = np.zeros(len(pcg), bool)
        for i_ in np.argsort(Bb[:, 6]):
            bb = Bb[i_]
            m = (~found) & (pcg[:, 0] > bb[0] - 0.8) & (pcg[:, 0] < bb[2] + 0.8) & (pcg[:, 1] > bb[1] - 0.8) & (pcg[:, 1] < bb[3] + 0.8) & (pcg[:, 2] > bb[4] - 1.0) & (pcg[:, 2] < bb[5] + 1.0)
            shg[m] = shb[i_]
            found |= m
        if name == 'CHURCH' or FULL:
            shg[:] = 1.0
        set_face_attr(go_.data, 'gk_cb', np.ones(len(pcg)))
        set_face_attr(go_.data, 'gk_sh', shg)
        LOG('glass hidden', int((shg < 0.5).sum()), 'of', len(pcg))
    n_box = 0
    for o in bpy.data.objects:
        if not HID_BOXES or o.type != 'MESH' or not (o.name in ('town', 'glass') or o.name.startswith('gk_roof_')) or 'gk_sh' not in o.data.attributes:
            continue
        me = o.data
        n = len(me.polygons)
        pcf = mesh_arrays(o)[1]
        v = np.empty(n, np.float32)
        me.attributes['gk_sh'].data.foreach_get('value', v)
        part = np.ones(n, bool)
        if 'gk_isbody' in me.attributes:
            ib = np.empty(n, np.float32)
            me.attributes['gk_isbody'].data.foreach_get('value', ib)
            part = ib < 0.5
        hit = np.zeros(n, bool)
        for bb in HID_BOXES:
            hit |= (pcf[:, 0] > bb[0] - 0.8) & (pcf[:, 0] < bb[2] + 0.8) & (pcf[:, 1] > bb[1] - 0.8) & (pcf[:, 1] < bb[3] + 0.8) & (pcf[:, 2] > bb[4] - 1.0) & (pcf[:, 2] < bb[5] + 3.0)
        if o.name.startswith('gk_roof_') and VIS_BOXES:
            # a roof stays only when a visible town body is under it
            sup = np.zeros(n, bool)
            for bb in VIS_BOXES:
                sup |= (pcf[:, 0] > bb[0] - 1.0) & (pcf[:, 0] < bb[2] + 1.0) & (pcf[:, 1] > bb[1] - 1.0) & (pcf[:, 1] < bb[3] + 1.0) & (pcf[:, 2] > bb[4] - 1.0) & (pcf[:, 2] < bb[5] + 4.0)
            hit |= ~sup
        hit &= part & (v > 0.5)
        v[hit] = 0.0
        n_box += int(hit.sum())
        set_face_attr(me, 'gk_sh', v)
        if 'gk_cb' not in me.attributes:
            set_face_attr(me, 'gk_cb', np.ones(n))
    LOG('hidden town islands', len(HID_BOXES), 'faces hidden with them', n_box)
    LOG('sheet bake faces inside/outside', n_in, n_out, 'parts hidden with their body', n_follow)


# ---------------------------------------------------------------- ink (section 6)
def make_collection(name, objs):
    c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if c.name not in [x.name for x in sc.collection.children]:
        sc.collection.children.link(c)
    for o in objs:
        if o.name not in c.objects:
            c.objects.link(o)
    return c


def collect_ink_sets():
    obj = bpy.data.objects
    names = [o.name for o in obj if o.type == 'MESH']
    pick = lambda pred: [obj[n] for n in names if pred(n)]
    focus = pick(lambda n: n in ('landmarks', 'shore', 'gk_bastion_niches', 'gk_anchor', 'gk_anchor_rock') or n.startswith('gk_tower_'))
    far = pick(lambda n: n == 'terrain' or n == 'gk_cliff_w' or (TARGET and n in R7_FAR) or n.startswith('gk_left_') or n in ('gk_terraces', 'gk_bando', 'gk_cypresses'))
    fs = set(o.name for o in focus) | set(o.name for o in far)
    skip = ('gk_sea', 'glass', 'gk_long_house_glass', 'gull', 'gk_dragone_rocks', 'gk_parapet_posts', 'gk_tower_t4_frames')
    town = [obj[n] for n in names if n not in fs and n not in skip and not n.startswith('gk_festival')]
    return focus, town, far


INK_MAT = bpy.data.materials.new('gk_ink')
bpy.data.materials.create_gpencil_data(INK_MAT)
INK_MAT.grease_pencil.color = srgb('#14203A')
INK_MAT.grease_pencil.show_fill = False
INK_MATS = [INK_MAT]
for nm_, hx in (('gk_ink_cobalt', '#2B4A7A'), ('gk_ink_terra', '#C4563A'), ('gk_ink_green', '#3F7A6E')):
    m_ = bpy.data.materials.new(nm_)
    bpy.data.materials.create_gpencil_data(m_)
    m_.grease_pencil.color = srgb(hx)
    m_.grease_pencil.show_fill = False
    INK_MATS.append(m_)
SP_MATS = []
for nm_, hx in (('gk_sp_blue', '#9AA6DE'), ('gk_sp_orange', '#EFA677')):
    m_ = bpy.data.materials.new(nm_)
    bpy.data.materials.create_gpencil_data(m_)
    m_.grease_pencil.color = srgb(hx)
    m_.grease_pencil.show_fill = False
    SP_MATS.append(m_)


def lineart_strokes(include, source_all, layer_name, contour=True, crease=False):
    """Run one Line Art pass, return list of (n,3) world point arrays and radius arrays."""
    inc = set(o.name for o in include)
    for o in source_all:
        try:
            o.lineart.usage = 'INCLUDE' if o.name in inc else 'OCCLUSION_ONLY'
            if _LIVE_HIDE and o.name.startswith(tuple(_LIVE_HIDE)):
                o.lineart.usage = 'EXCLUDE'
            elif o.name.startswith(R6_NOINK):
                o.lineart.usage = 'OCCLUSION_ONLY'
        except Exception as e:
            LOG('lineart usage', e)
    gd = bpy.data.grease_pencils.new('gk_la_tmp')
    gp = bpy.data.objects.new('gk_la_tmp', gd)
    sc.collection.objects.link(gp)
    gd.materials.append(INK_MAT)
    ly = gd.layers.new(layer_name)
    ly.frames.new(1)
    la = gp.modifiers.new('la', 'LINEART')
    la.source_type = 'SCENE'
    la.target_layer = layer_name
    la.target_material = INK_MAT
    la.use_contour = contour
    la.use_crease = crease
    if crease:
        la.crease_threshold = math.radians(140)
    la.use_intersection = False
    la.use_material = False
    la.use_edge_mark = False
    la.use_loose = False
    la.chaining_image_threshold = 0.01
    la.radius = 0.2
    bpy.context.view_layer.update()
    dgx = bpy.context.evaluated_depsgraph_get()
    ev = gp.evaluated_get(dgx)
    dr = ev.data.layers[layer_name].frames[0].drawing
    res = []
    npts = len(dr.attributes['position'].data)
    allp = np.empty(npts * 3, np.float32)
    dr.attributes['position'].data.foreach_get('vector', allp)
    allp = allp.reshape(-1, 3).astype(float)
    offs = np.array([x.value for x in dr.curve_offsets], dtype=np.int64)
    for i in range(len(offs) - 1):
        res.append(allp[offs[i]:offs[i + 1]].copy())
    sc.collection.objects.unlink(gp)
    bpy.data.objects.remove(gp)
    bpy.data.grease_pencils.remove(gd)
    return res


def pcurve(d, pts):
    return float(np.interp(d, [p[0] for p in pts], [p[1] for p in pts]))


def smooth_noise(n, rs, amp, win=9):
    z = rs.randn(n + win * 2)
    k = np.ones(win) / win
    z = np.convolve(np.convolve(z, k, 'same'), k, 'same')[win:win + n]
    z = z / (z.std() + 1e-6) * amp * 0.6
    return z


def bake_ink(name, ink_mask, paint0, base=None):
    a, e, D, tgt, fov = CAMS[name]
    mpp = 2 * D * math.tan(math.radians(fov) / 2) / W
    rs = np.random.RandomState(SEED + 4000 + ord(name[-1]))
    focus, town, far = collect_ink_sets()
    all_m = [o for o in bpy.data.objects if o.type == 'MESH' and o.name not in ('gk_sea',)]
    for o in all_m:
        try:
            o.lineart.usage = 'OCCLUSION_ONLY'
        except Exception:
            pass
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.name.startswith(R6_NOINK):
            try:
                o.lineart.usage = 'OCCLUSION_ONLY'
            except Exception:
                pass
        if o.type == 'MESH' and (o.name in ('glass', 'gk_long_house_glass', 'gull') or o.name.startswith('gk_festival') or (_LIVE_HIDE and o.name.startswith(tuple(_LIVE_HIDE)))):
            try:
                o.lineart.usage = 'EXCLUDE'
            except Exception:
                pass
    layers = [('focus', focus, True), ('town', town, False), ('far', far, False)]
    kept = []     # (pts world, px width at stroke, opacity at stroke)
    n_interior = 0
    n_hidden = 0
    eye_ = cam.matrix_world.translation.copy()
    dgi_ = bpy.context.evaluated_depsgraph_get()
    stats = {}
    cam_right = np.array(cam.matrix_world.to_3x3() @ Vector((1, 0, 0)))
    cam_up = np.array(cam.matrix_world.to_3x3() @ Vector((0, 1, 0)))
    for lname, objs, crease in layers:
        raw = lineart_strokes(objs, [o for o in all_m if o.name not in ('glass', 'gk_long_house_glass', 'gull') and not o.name.startswith('gk_festival')], lname, True, crease)
        cnt0 = len(raw)
        out = []
        for pts in raw:
            if len(pts) < 2:
                continue
            scr, z = project(pts)
            cum = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(scr, axis=0), axis=1))])
            seglen = float(cum[-1])
            if seglen > 1e-3:
                # resample to ~5 px so pressure, wobble and gaps work on straight edges too
                nn_ = max(2, int(seglen / (5 * S)) + 1)
                tt_ = np.linspace(0, seglen, nn_)
                pts = np.stack([np.interp(tt_, cum, pts[:, k_]) for k_ in range(3)], 1)
                scr, z = project(pts)
            mid = pts[len(pts) // 2]
            if (pts[:, 2] < 4.0).all() and (pts[:, 0] > BEACH_RECT[0]).all() and (pts[:, 0] < BEACH_RECT[2]).all() and (pts[:, 1] > BEACH_RECT[1]).all() and (pts[:, 1] < BEACH_RECT[3]).all():
                continue
            d = float(np.linalg.norm(mid - np.array(FOCUS)))
            if lname == 'far':
                if seglen < 60 * S:
                    continue
            else:
                if seglen < 14 * S and not (ANCHOR_C is not None and float(np.linalg.norm(mid - ANCHOR_C)) < ANCHOR_R):
                    continue
                if seglen < 8 * S and d > 60:
                    continue
                if seglen < 22 * S and d > 100:
                    continue
                if lname == 'town' and (seglen < 20 * S or (seglen < 90 * S and float(np.linalg.norm(scr[0] - scr[-1])) < 0.3 * seglen)):
                    continue          # no scribbly little loops
            if name != 'CHURCH' and lname != 'focus':
                hid_ = False
                for q_ in (pts[len(pts) // 4], mid, pts[(3 * len(pts)) // 4]):
                    dv_ = Vector(q_) - eye_
                    dl_ = dv_.length
                    ok_, _l, _n, ix_, ob_, _m = sc.ray_cast(dgi_, eye_, dv_ / dl_, distance=dl_ + 1.0)
                    if ok_ and ob_.type == 'MESH' and 'gk_sh' in ob_.data.attributes and 'gk_cb' in ob_.data.attributes and ix_ < len(ob_.data.polygons):
                        if ob_.data.attributes['gk_sh'].data[ix_].value < 0.5 and ob_.data.attributes['gk_cb'].data[ix_].value > 0.5:
                            hid_ = True
                            break
                if hid_:
                    n_hidden += 1
                    continue          # outline of a body the sheet hides: no empty wire boxes
            mat_i = 1
            frac = 0.5
            is_anchor = ANCHOR_C is not None and float(np.linalg.norm(mid - ANCHOR_C)) < ANCHOR_R
            if base is not None and not is_anchor and len(scr) >= 2:
                tg = np.gradient(scr, axis=0)
                nrm = np.stack([-tg[:, 1], tg[:, 0]], 1)
                nrm /= (np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-6)
                def smp(off):
                    q = scr + nrm * off
                    return base[np.clip(q[:, 1].astype(int), 0, H - 1), np.clip(q[:, 0].astype(int), 0, W - 1)]
                ca_, cb_ = smp(3.0 * S + 1.0), smp(-3.0 * S - 1.0)
                frac = float((np.abs(ca_ - cb_).max(-1) > (INK_EDGE_THR if lname == 'focus' else 0.05)).mean())
                if frac < (0.5 if lname == 'focus' else 0.3):
                    n_interior += 1
                    continue          # same colour both sides: interior wireframe line, not a painted edge
                cm_ = 0.5 * (ca_ + cb_).mean(0)
                mx__, mn__ = float(cm_.max()), float(cm_.min())
                sat__ = (mx__ - mn__) / max(mx__, 1e-6)
                hue__ = math.degrees(math.atan2(math.sqrt(3) * (cm_[1] - cm_[2]), 2 * cm_[0] - cm_[1] - cm_[2])) % 360
                if 5 <= hue__ <= 38 and sat__ > 0.33:
                    mat_i = 2
                elif 60 <= hue__ <= 170 and sat__ > 0.18:
                    mat_i = 3
                elif lname == 'focus' and seglen > 80 * S:
                    mat_i = 0
            kp = pcurve(d, [(0, 0.9), (40, 0.9), (120, 0.7), (300, 0.5), (301, 0.4), (5000, 0.4)])
            if lname == 'far':
                kp = min(kp, 0.9)
            if rs.rand() > kp:
                continue
            if lname == 'far':
                f = rs.uniform(0.20, 0.40)
                n = len(pts)
                cut = int(n * f)
                if cut > 0 and n - cut > 2:
                    pts = pts[cut:] if rs.rand() < 0.5 else pts[:n - cut]
                    scr, z = project(pts)
            if is_anchor:
                mat_i = 0
            if lname == 'town':      # house silhouettes and eaves: bold cobalt, 1.6-2.6 px with pressure
                px = pcurve(d, [(0, 2.8), (60, 2.7), (150, 2.4), (300, 1.6), (5000, 1.2)]) * S * float(np.clip(seglen / (90 * S), 0.38, 1.0)) * (0.75 + 0.3 * frac) * 0.87
                op = pcurve(d, [(0, 1.0), (150, 0.95), (300, 0.6), (5000, 0.4)])
            else:
                px = pcurve(d, [(0, 2.0), (40, 2.0), (150, 1.7), (400, 1.3), (5000, 1.3)]) * S * (1.0 if mat_i == 0 else 0.8) * float(np.clip(seglen / (70 * S), 0.5, 1.0))
                op = pcurve(d, [(0, 0.9), (60, 0.85), (300, 0.6), (5000, 0.6)])
            if TARGET and lname == 'far':
                px *= 0.65         # landscape (terraces, cliffs): softer, thinner line than the buildings
                op *= 0.55
            # jitter, smoothed along the stroke
            n = len(pts)
            jx = smooth_noise(n, rs, 0.7 * S, win=25)
            jy = smooth_noise(n, rs, 0.7 * S, win=25)
            pts = pts + (jx[:, None] * cam_right + jy[:, None] * cam_up) * mpp * (z[:, None] / D)
            scr, z = project(pts)
            # sheet mask on ink
            xi = np.clip(scr[:, 0].astype(int), 0, W - 1)
            yi = np.clip(scr[:, 1].astype(int), 0, H - 1)
            mv = ink_mask[yi, xi]
            if True:
                xi0 = np.clip(scr[:, 0].astype(int), 0, W - 1)
                yi0 = np.clip(scr[:, 1].astype(int), 0, H - 1)
                if paint0[yi0, xi0].mean() < (0.1 if d <= 60 else (0.25 if d <= 100 else 0.5)):
                    continue
                if d > 100 and (paint0[yi0, xi0] > 0.45).mean() < 0.85:
                    continue          # no ink loops on bare paper in the sheet edge
            good = np.where(mv >= 0.25)[0]
            if len(good) < 2:
                continue
            pts, scr, mv = pts[good[0]:good[-1] + 1], scr[good[0]:good[-1] + 1], mv[good[0]:good[-1] + 1]
            if mv.mean() < 0.1:
                continue
            if len(pts) >= 3 and rs.rand() < 0.25:      # overshoot past the corner
                k_ = rs.uniform(0.4, 0.9)
                pts = np.vstack([pts, pts[-1] + (pts[-1] - pts[-2]) * k_])
                scr = np.vstack([scr, scr[-1] + (scr[-1] - scr[-2]) * k_])
                mv = np.concatenate([mv, mv[-1:]])
            if is_anchor:
                px, op = 1.25 * S, 0.9          # thin navy line: the rust fill carries the anchor
            elif float(pts[:, 2].max()) < 6.0:
                px, op = min(px, 1.3 * S), min(op, 0.75)      # umbrellas, boats, people: thin, or the beach turns to mush
            n = len(pts)
            tt_ = np.linspace(0, 1, n)
            prof = 0.32 + 0.68 * np.sin(np.pi * tt_) ** 0.6           # taper at both ends
            prof = prof * (1.0 + smooth_noise(n, rs, 0.45, win=15))  # slow pressure change
            if rs.rand() < 0.5 and seglen > 60 * S:
                prof = prof * (1.0 + 0.45 * np.exp(-((tt_ - rs.choice([0.1, 0.9])) / 0.09) ** 2))   # swell near one end
            prof = np.clip(prof, 0.25, 1.4)
            pieces = [(0, n)]
            if seglen > 80 * S and n > 18 and rs.rand() < 0.55:        # a lost stretch
                g0 = int(rs.randint(5, n - 9))
                gl = int(rs.randint(2, 5))
                pieces = [(0, g0), (g0 + gl, n)]
            for a0, a1 in pieces:
                if a1 - a0 < 2:
                    continue
                pf = prof[a0:a1].copy()
                pf[0] *= 0.5
                pf[-1] *= 0.5
                out.append((pts[a0:a1], scr[a0:a1], px, op, mv[a0:a1], seglen * (a1 - a0) / n, mat_i, pf))
        stats[lname] = [cnt0, len(out)]
        kept += [(lname,) + x for x in out]
    # double lines: grid 3 px, longest first
    kept.sort(key=lambda t: -t[6])
    taken = {}
    final = []
    dropped = 0
    cell = 4 * S
    for t in kept:
        scr = t[2]
        cells = set(map(tuple, (scr // cell).astype(int)))
        hit = sum(1 for c in cells if c in taken)
        if hit > 0.5 * len(cells):
            dropped += 1
            continue
        for c in cells:
            taken[c] = 1
        final.append(t)
    stats['double_dropped'] = dropped
    stats['final'] = len(final)
    stats['interior_dropped'] = n_interior
    stats['hidden_body_dropped'] = n_hidden
    stats['by_ink'] = [sum(1 for t in final if t[7] == i_) for i_ in range(4)]
    LOG('ink strokes', stats)
    return final, stats, mpp


INK_EDGE_THR = 0.10
_an = bpy.data.objects.get('gk_anchor')
if _an is not None:
    _bb = np.array([_an.matrix_world @ Vector(c_) for c_ in _an.bound_box])
    ANCHOR_C, ANCHOR_R = _bb.mean(0), float(np.linalg.norm(_bb.max(0) - _bb.min(0))) / 2 + 0.5
else:
    ANCHOR_C, ANCHOR_R = None, 0.0


def _rad(t, mpp):
    return t[3] * mpp / 2 * t[8] * INK_W


def set_points(dr, P, R, O):
    dr.attributes['position'].data.foreach_set('vector', P.astype(np.float32).ravel())
    for nm, arr in (('radius', R), ('opacity', O)):
        at = dr.attributes.get(nm) or dr.attributes.new(nm, 'FLOAT', 'POINT')
        at.data.foreach_set('value', arr.astype(np.float32))


def build_ink_object(final, mpp):
    if 'gk_ink' in bpy.data.objects:
        o = bpy.data.objects['gk_ink']
        bpy.data.objects.remove(o)
    gd = bpy.data.grease_pencils.new('gk_ink')
    gp = bpy.data.objects.new('gk_ink', gd)
    sc.collection.objects.link(gp)
    for m_ in INK_MATS:
        gd.materials.append(m_)
    ly = gd.layers.new('ink')
    dr = ly.frames.new(1).drawing
    sizes = [len(t[1]) for t in final]
    if sizes:
        dr.add_strokes(sizes)
    P = np.concatenate([t[1] for t in final]) if final else np.zeros((0, 3))
    R = np.concatenate([_rad(t, mpp) for t in final]) if final else np.zeros(0)
    O = np.concatenate([np.clip(t[4] * t[5], 0, 1) for t in final]) if final else np.zeros(0)
    set_points(dr, P, R, O)
    if sizes:
        mi_ = dr.attributes.get('material_index') or dr.attributes.new('material_index', 'INT', 'CURVE')
        mi_.data.foreach_set('value', np.array([t[7] for t in final], dtype=np.int32))
    gp.show_in_front = True
    gp.use_grease_pencil_lights = False
    return gp


def add_spatters(name, gp, ink_dr_gp):
    """22 single-point dots on the camera-facing plane through FOCUS."""
    rs = np.random.RandomState(SEED + 9000)
    fwd = np.array(cam.matrix_world.to_3x3() @ Vector((0, 0, -1)))
    right = np.array(cam.matrix_world.to_3x3() @ Vector((1, 0, 0)))
    up = np.array(cam.matrix_world.to_3x3() @ Vector((0, 1, 0)))
    f = np.array(FOCUS)
    fpx, _ = project(f[None])
    fpx = fpx[0]
    vs = CAMS[name][2] / 1650.0
    sizes = [0.6 * vs] * 2 + [0.35 * vs] * 6 + [0.15 * vs] * 14
    mats = [0] * 17 + [1] * 3 + [2] * 2
    pos = []
    tries = 0
    while len(pos) < 22 and tries < 5000:
        tries += 1
        r = rs.uniform(18, 70) * vs
        # loose diagonal cluster: lower right and upper left
        ang = math.radians(rs.choice([-35, 145]) + rs.randn() * 14)
        p = f + right * r * math.cos(ang) + up * r * math.sin(ang)
        px, _ = project(p[None])
        px = px[0]
        if px[0] < 0.1 * W or px[0] > 0.9 * W or px[1] < 0.1 * H or px[1] > 0.9 * H:
            continue
        if px[0] < 0.5 * W and px[1] > 0.5 * H:
            continue
        if np.hypot(px[0] - fpx[0], px[1] - fpx[1]) < 200 * S:
            continue
        pos.append(p)
    gd = gp.data
    sp0 = len(gd.materials) - 1
    mats = [m__ + sp0 if m__ else 0 for m__ in mats]
    for mm in SP_MATS:
        gd.materials.append(mm)
    ly = gd.layers.new('spatter')
    dr = ly.frames.new(1).drawing
    dr.add_strokes([1] * len(pos))
    set_points(dr, np.array(pos), np.array(sizes[:len(pos)]) * 0.5, np.ones(len(pos)))
    mi = dr.attributes.get('material_index') or dr.attributes.new('material_index', 'INT', 'CURVE')
    mi.data.foreach_set('value', np.array(mats[:len(pos)], dtype=np.int32))
    LOG('spatters', len(pos))


# ---------------------------------------------------------------- render helpers
def vis_state(ink_on):
    for o in bpy.data.objects:
        if o.name == 'gk_ink':
            o.hide_render = not ink_on
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.get('gk_lineonly'):
            o.visible_camera = False


def set_mask_mode(p, c):
    for m in MATS.values():
        if m.node_tree:
            for n in m.node_tree.nodes:
                if n.bl_idname == 'ShaderNodeGroup':
                    n.inputs['MaskPaint'].default_value = p
                    n.inputs['MaskCast'].default_value = c


def render_to(path, samples=None):
    if samples:
        sc.eevee.taa_render_samples = samples
    sc.render.filepath = path
    t = time.time()
    bpy.ops.render.render(write_still=True)
    return time.time() - t


def isolated_patches(paint, thr=0.25, reach=60):
    """Boolean full-res mask of small paint components with no larger paint nearby (stray patches)."""
    q = max(int(4 * S), 1)
    pm = paint[::q, ::q] > thr
    hq, wq = pm.shape
    big = hq * wq
    lab = np.where(pm, np.arange(big).reshape(hq, wq), big)
    while True:
        new = lab.copy()
        for sa, sb in (((slice(1, None), slice(None)), (slice(None, -1), slice(None))), ((slice(None, -1), slice(None)), (slice(1, None), slice(None))),
                       ((slice(None), slice(1, None)), (slice(None), slice(None, -1))), ((slice(None), slice(None, -1)), (slice(None), slice(1, None)))):
            new[sa] = np.where(pm[sa] & pm[sb], np.minimum(new[sa], lab[sb]), new[sa])
        flat = new.ravel()
        okf = flat < big
        f2 = flat.copy()
        f2[okf] = flat[flat[okf]]
        new = f2.reshape(hq, wq)
        if np.array_equal(new, lab):
            break
        lab = new
    bigm = np.zeros_like(pm)
    smalls = []
    for i in np.unique(lab[pm]):
        ys, xs = np.where(lab == i)
        if ((ys.max() - ys.min() + 1) * q < 80 * S and (xs.max() - xs.min() + 1) * q < 80 * S) or len(ys) * q * q < 9000 * S * S:
            smalls.append((ys, xs))
        else:
            bigm[ys, xs] = True
    dil = bigm.copy()
    for _ in range(int(reach * S)):
        d2 = dil.copy()
        d2[1:] |= dil[:-1]; d2[:-1] |= dil[1:]; d2[:, 1:] |= dil[:, :-1]; d2[:, :-1] |= dil[:, 1:]
        dil = d2
    er = np.zeros_like(pm)
    for ys, xs in smalls:
        if not dil[int(ys.mean()), int(xs.mean())]:
            er[ys, xs] = True
    for _ in range(3):
        e2 = er.copy()
        e2[1:] |= er[:-1]; e2[:-1] |= er[1:]; e2[:, 1:] |= er[:, :-1]; e2[:, :-1] |= er[:, 1:]
        er = e2
    full = np.kron(er, np.ones((q, q), bool))[:paint.shape[0], :paint.shape[1]]
    if full.shape != paint.shape:
        full = np.pad(full, ((0, paint.shape[0] - full.shape[0]), (0, paint.shape[1] - full.shape[1])))
    return full


# ---------------------------------------------------------------- grain
def grain_for(w, h):
    p = OUT + '.grain_%d.png' % w
    if not os.path.exists(p):
        subprocess.run([MAGICK, TEX + '10_24AM.jpg', '-resize', '%dx%d^' % (w, h), '-gravity', 'center', '-extent', '%dx%d' % (w, h), p], check=True)
    g = read_img(p)[:, :, :3]
    g = g / g.reshape(-1, 3).mean(0)
    return 1.0 + 0.7 * (g - 1.0)



# ---------------------------------------------------------------- style3: transparent multicolour dabs (numpy)
ACCENTS = np.array([[int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)] for h in
                    ('#5FA8D3', '#49B6B0', '#F6D860', '#F3B08A', '#EE8C6E', '#E77FA0', '#8DB86B', '#7FA6DA')])
_DAB = {}


def dab_points():
    """World-anchored dab seeds (same set for every camera): area-weighted points on the classed meshes."""
    if 'p' in _DAB:
        return _DAB
    rs = np.random.RandomState(SEED + 777)
    P_, K_, T_ = [], [], []
    for o in bpy.data.objects:
        if o.type != 'MESH' or o.name not in FACE_CLASS or o.name == 'gk_sea' or o.get('gk_lineonly'):
            continue
        me = o.data
        npoly = len(me.polygons)
        if npoly == 0:
            continue
        ar = np.empty(npoly)
        me.polygons.foreach_get('area', ar)
        v, pc, lv, ls = mesh_arrays(o)
        tot = float(ar.sum())
        terr = o.name == 'terrain'
        n = int(min(9000 if terr else 14000, tot / (60.0 if terr else 9.0)))
        if n < 1:
            continue
        idx = rs.choice(npoly, n, p=ar / tot)
        a_, b_, c_ = v[lv[ls[idx]]], v[lv[ls[idx] + 1]], v[lv[ls[idx] + 2]]
        r1, r2 = rs.rand(n, 1), rs.rand(n, 1)
        fl = (r1 + r2) > 1
        r1, r2 = np.where(fl, 1 - r1, r1), np.where(fl, 1 - r2, r2)
        q = a_ + (b_ - a_) * r1 + (c_ - a_) * r2
        mw = np.array(o.matrix_world)
        q = q @ mw[:3, :3].T + mw[:3, 3]
        nr = np.cross(b_ - a_, c_ - a_) @ mw[:3, :3].T
        nr /= (np.linalg.norm(nr, axis=1, keepdims=True) + 1e-9)
        tg = np.cross(nr, np.array([0.0, 0.0, 1.0]))            # along the contour / along the facade
        tl = np.linalg.norm(tg, axis=1, keepdims=True)
        tg = np.where(tl > 0.05, tg / np.maximum(tl, 1e-9), np.array([1.0, 0.0, 0.0]))
        wall = (np.abs(nr[:, 2]) < 0.35) & (rs.rand(n) < 0.65)
        tg[wall] = np.array([0.0, 0.0, 1.0])                    # walls: mostly vertical pulls
        T_.append(tg)
        P_.append(q)
        K_.append(np.full(n, 1 if terr else 0))
    p = np.concatenate(P_)
    k = np.concatenate(K_)
    n = len(p)
    _DAB.update(p=p, k=k, t=np.concatenate(T_), L=np.where(k == 1, rs.uniform(6, 15, n), rs.uniform(3.5, 8.0, n)), asp=np.where(k == 1, rs.uniform(2.6, 4.4, n), rs.uniform(1.9, 3.0, n)),
                mode=rs.rand(n), alpha=rs.rand(n), acc=rs.randint(0, len(ACCENTS), n), dang=rs.randn(n) * 0.28,
                keep=rs.rand(n), br=rs.rand(n, 12), ph=rs.rand(n, 2))
    LOG('dab seeds', n)
    return _DAB


def paint_dabs(raw, pnt, name):
    Dd = dab_points()
    a, e, D, tgt, fov = CAMS[name]
    mpp = 2 * D * math.tan(math.radians(fov) / 2) / W
    scr, z = project(Dd['p'])
    eye = cam.matrix_world.translation
    dgx = bpy.context.evaluated_depsgraph_get()
    lum = raw @ np.array([0.2126, 0.7152, 0.0722])
    scr2, _z2 = project(Dd['p'] + Dd['t'] * 1.5)
    ang_w = np.arctan2(scr2[:, 1] - scr[:, 1], scr2[:, 0] - scr[:, 0])       # world direction of the dab on screen
    out = raw.copy()
    fdist = np.linalg.norm(Dd['p'] - np.array(FOCUS), axis=1)
    cnt = [0, 0, 0]
    order = np.argsort(-z)
    for i in order:
        x, y = scr[i]
        if not (4 <= x < W - 4 and 4 <= y < H - 4):
            continue
        xi, yi = int(x), int(y)
        kp_ = np.interp(fdist[i], [0, 150, 400], [0.62, 0.52, 0.34]) * (0.5 if Dd['k'][i] == 0 else float(pnt[yi, xi]) ** 1.5)
        if Dd['keep'][i] > kp_:
            continue
        if pnt[yi, xi] < 0.3 or lum[yi, xi] < 0.32:
            continue
        pw_ = Vector(Dd['p'][i])
        dv = pw_ - eye
        dl = dv.length
        ok_, loc_, _n, _ix, _ob, _mt = sc.ray_cast(dgx, eye, dv / dl, distance=dl + 2.0)
        if ok_ and (loc_ - eye).length < dl - 1.2:
            continue                                   # hidden behind something
        Lp = float(np.clip(Dd['L'][i] / (mpp * z[i] / D), 12 * S, 95 * S))
        Wp = max(4.0 * S, Lp / Dd['asp'][i])
        th = ang_w[i] + Dd['dang'][i] * 0.45
        hw = int(Lp / 2 + 3)
        x0, x1, y0, y1 = max(0, xi - hw), min(W, xi + hw + 1), max(0, yi - hw), min(H, yi + hw + 1)
        yy, xx = np.mgrid[y0:y1, x0:x1]
        dx, dy = xx - x, yy - y
        u = dx * math.cos(th) + dy * math.sin(th)
        v_ = -dx * math.sin(th) + dy * math.cos(th)
        vn = np.clip((v_ / Wp + 0.5), 0, 0.999)
        bidx = (vn * 12).astype(int)
        bristle = Dd['br'][i][bidx]                                         # dry-brush streaks along the dab
        endl = Lp / 2 * (0.72 + 0.28 * bristle) + 2.0 * S * np.sin(v_ * 1.3 / S + 6.28 * Dd['ph'][i, 0])
        m = np.clip((Wp / 2 - np.abs(v_)) / (1.2 * S) + 0.5, 0, 1) * np.clip((endl - np.abs(u)) / (1.5 * S) + 0.5, 0, 1)
        m = m * (0.55 + 0.45 * (bristle > 0.22))
        sub = out[y0:y1, x0:x1]
        c0 = raw[max(0, yi - 1):yi + 2, max(0, xi - 1):xi + 2].reshape(-1, 3).mean(0)
        sim = np.exp(-((raw[y0:y1, x0:x1] - c0) ** 2).sum(-1) / (2 * (0.06 if Dd['k'][i] == 0 else 0.075) ** 2))   # stay inside the colour shape
        m = m * sim * np.clip(pnt[y0:y1, x0:x1] * 2.0, 0, 1)
        md = Dd['mode'][i]
        if Dd['k'][i] == 0:
            m = m * 0.7                   # town: keep the houses firm
            if 0.60 <= md < 0.84 and lum[yi, xi] < 0.72:
                md = 0.0                  # lift only on lit pale walls
            if md >= 0.84 and Dd['alpha'][i] > 0.5:
                md = 0.0                  # fewer foreign-hue accents on houses
        if 0.60 <= md < 0.84 and pnt[yi, xi] < 0.75:
            continue                      # no paper holes in the thin sheet edge
        if Dd['k'][i] == 1 and 0.60 <= md < 0.84:
            md = 0.0                      # slope: fewer paper holes, more glaze
        if md < 0.60:        # glaze: darker, more saturated, hue pushed toward a neighbour
            t = c0 / max(float(c0.max()), 1e-3)
            t = 0.72 * t ** 1.6 + 0.28 * ACCENTS[Dd['acc'][i]]
            al = (0.20 + 0.26 * Dd['alpha'][i]) * m
            out[y0:y1, x0:x1] = sub * (1 - al[..., None] * (1 - t))
            cnt[0] += 1
        elif md < 0.84:      # lift: paper comes back
            al = (0.18 + 0.30 * Dd['alpha'][i]) * m
            out[y0:y1, x0:x1] = sub + (PAPER_RGB - sub) * al[..., None]
            cnt[1] += 1
        else:                # accent: a pure neighbour hue, thin
            t = ACCENTS[Dd['acc'][i]]
            al = (0.16 + 0.20 * Dd['alpha'][i]) * m
            out[y0:y1, x0:x1] = sub * (1 - al[..., None] * (1 - t))
            cnt[2] += 1
    LOG('dabs glaze/lift/accent', cnt)
    return np.clip(out, 0, 1)


# ---------------------------------------------------------------- main
vis_state(False)
info = {}
for name in VIEWS:
    tv = time.time()
    set_camera(name)
    apply_cam_params(name)
    if os.environ.get('GK_PROBE'):
        dgp = bpy.context.evaluated_depsgraph_get()
        fr = [cam.matrix_world @ v_ for v_ in cam.data.view_frame(scene=sc)]
        # view_frame order: top-right, bottom-right, bottom-left, top-left
        tr_, br_, bl_, tl_ = fr
        for pp in os.environ['GK_PROBE'].split(';'):
            px_, py_ = [float(q) for q in pp.split(',')]
            u_, v_ = px_ / 2560.0, py_ / 1440.0
            pt = tl_ + (tr_ - tl_) * u_ + (bl_ - tl_) * v_
            d_ = (pt - cam.matrix_world.translation).normalized()
            ok_, loc_, nr_, ix_, ob_, mt_ = sc.ray_cast(dgp, cam.matrix_world.translation, d_)
            mn_ = None
            if ok_ and ob_ and ob_.type == 'MESH':
                pl = ob_.data.polygons[ix_]
                mn_ = ob_.material_slots[pl.material_index].material.name if ob_.material_slots and ob_.material_slots[pl.material_index].material else None
                cl_ = FACE_CLASS.get(ob_.name, (None,))[0]
                cl_ = cl_[ix_] if cl_ is not None else None
            else:
                cl_ = None
            if ok_ and ob_.type == 'MESH':
                att_ = {k_: round(ob_.data.attributes[k_].data[ix_].value, 2) for k_ in ('gk_sh', 'gk_cb', 'gk_own', 'gk_seed') if k_ in ob_.data.attributes}
                LOG('ATTR', att_)
            LOG('PROBE', name, pp, ob_.name if ok_ else None, mn_, cl_, [round(x, 1) for x in loc_] if ok_ else None)
        sys.exit(0)
    cmask, imask = build_masks(name)
    if name == 'CHURCH':
        tp = np.concatenate([mesh_arrays(o_)[1] for o_ in bpy.data.objects if o_.name.startswith('gk_tower_')])
        tpx, _ = project(tp)
        tm = np.zeros((H, W), np.float32)
        tm[np.clip(tpx[:, 1].astype(int), 0, H - 1), np.clip(tpx[:, 0].astype(int), 0, W - 1)] = 1
        imask = np.maximum(imask, (blur(tm, 25 * S) > 0.01).astype(np.float32))
    write_rgb(OUT + 'sheet-mask-%s.png' % name, np.stack([cmask, edge_ramp(), cmask * (0.0 if BROKEN else 1.0)], 2))
    MASK_IMG.source = 'FILE'
    MASK_IMG.filepath = OUT + 'sheet-mask-%s.png' % name
    MASK_IMG.reload()
    MASK_IMG.colorspace_settings.name = 'Non-Color'
    bake_sheet(cmask, name)
    LOG(name, 'masks', round(time.time() - tv, 1))
    # paint pass first (no ink): far ink is kept only over painted paper
    vis_state(False)
    set_mask_mode(1, 0)
    render_to(OUT + '.tmp-%s-paint.png' % name, samples=min(SAMPLES, 32))
    a = read_img(OUT + '.tmp-%s-paint.png' % name)
    paint0 = blur(a[:, :, 0] * a[:, :, 3], 5 * S).astype(np.float32)
    paint0 = np.clip(paint0 * 2.0, 0, 1)
    write_gray_png(OUT + '%s-paint.png' % name, a[:, :, 0] * a[:, :, 3])
    os.remove(OUT + '.tmp-%s-paint.png' % name)
    set_mask_mode(0, 0)
    vis_state(False)
    render_to(OUT + '.tmp-%s-base.png' % name, samples=min(SAMPLES, 16))
    a = read_img(OUT + '.tmp-%s-base.png' % name)
    base_rgb = (a[:, :, :3] * a[:, :, 3:4] + PAPER_RGB * (1 - a[:, :, 3:4])).astype(np.float32)
    os.remove(OUT + '.tmp-%s-base.png' % name)
    final, stats, mpp = bake_ink(name, imask, paint0, base_rgb)
    if BROKEN:
        # detail protection for the broken-colour strokes: the base render above has none (blue channel 0); now the
        # blue channel carries 1 - 0.8 * edge density, so strokes calm down on windows, pilasters, cornices, dense facades
        lb_ = base_rgb @ np.array([0.2126, 0.7152, 0.0722])
        gxb = np.abs(np.diff(lb_, axis=1, prepend=lb_[:, :1])); gyb = np.abs(np.diff(lb_, axis=0, prepend=lb_[:1]))
        detb = np.clip((blur(((gxb + gyb) > 0.035).astype(np.float32), 7.0 * S) - 0.05) / 0.15, 0, 1)
        write_rgb(OUT + 'sheet-mask-%s.png' % name, np.stack([cmask, edge_ramp(), 1.0 - 0.8 * detb], 2))
        MASK_IMG.reload()
    gp = build_ink_object(final, mpp)
    add_spatters(name, gp, None)
    # masks first (no ink)
    for tag, (p, c) in (('cast', (0, 1)),):
        vis_state(False)
        set_mask_mode(p, c)
        render_to(OUT + '.tmp-%s-%s.png' % (name, tag), samples=min(SAMPLES, 32))
        a = read_img(OUT + '.tmp-%s-%s.png' % (name, tag))
        al = a[:, :, 3]
        write_gray_png(OUT + '%s-%s.png' % (name, tag), a[:, :, 0] * al)
        os.remove(OUT + '.tmp-%s-%s.png' % (name, tag))
    set_mask_mode(0, 0)
    vis_state(not NOINK)
    if LIVE_EXPORT:
        exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'live_export.py')).read())
    rt = render_to(OUT + '.tmp-%s.png' % name, samples=SAMPLES)
    a = read_img(OUT + '.tmp-%s.png' % name)
    os.remove(OUT + '.tmp-%s.png' % name)
    al = a[:, :, 3:4]
    raw = a[:, :, :3] * al + PAPER_RGB * (1 - al)
    pnt = read_img(OUT + '%s-paint.png' % name)[:, :, 0]
    # style3 round 4: no pale see-through streaks on the hill inside the sheet (K1/K2 above the town)
    pq = np.clip(pnt, 0.2, 1.0)[:, :, None]
    c_ = np.clip(PAPER_RGB + (raw - PAPER_RGB) / pq, 0, 1)          # colour without the paper mixed in
    hue0 = np.degrees(np.arctan2(np.sqrt(3) * (c_[..., 1] - c_[..., 2]), 2 * c_[..., 0] - c_[..., 1] - c_[..., 2])) % 360
    sat0 = (c_.max(-1) - c_.min(-1)) / np.maximum(c_.max(-1), 1e-6)
    inner_ = blur(cmask, 30.0 * S) > 0.97
    fillm = inner_ & (pnt > 0.2) & (pnt < 0.9) & (hue0 > 55) & (hue0 < 165) & (sat0 > 0.18)
    fw = blur(fillm.astype(np.float32), 6.0 * S)[:, :, None]
    raw = raw + (0.92 * c_ + 0.08 * PAPER_RGB - raw) * fw
    pnt = np.maximum(pnt, fw[:, :, 0] * 0.92)
    LOG('hill see-through px filled', int(fillm.sum()))
    lum_ = raw @ np.array([0.2126, 0.7152, 0.0722])
    coloured = ((np.abs(raw - PAPER_RGB).max(-1) > 0.012) & (lum_ > 0.45)).astype(np.float32)
    er = isolated_patches(np.maximum(coloured, pnt), thr=0.5)
    er &= lum_ > 0.5
    LOG('isolated patches erased px', int(er.sum()))
    if name == 'CHURCH' or FULL:
        er[:] = False
    else:
        raw[er] = PAPER_RGB
    mx_, mn_ = raw.max(-1), raw.min(-1)
    sat_ = (mx_ - mn_) / np.maximum(mx_, 1e-6)
    hue_ = np.degrees(np.arctan2(np.sqrt(3) * (raw[..., 1] - raw[..., 2]), 2 * raw[..., 0] - raw[..., 1] - raw[..., 2])) % 360
    brown_ = (hue_ >= 10) & (hue_ <= 45) & (sat_ > 0.35) & (mx_ < 0.70)
    # style3 round 4: only thin fringes go to navy; a brown mass (cast shadow on terracotta) becomes a rose shadow
    mass_ = brown_ & (blur(brown_.astype(np.float32), 3.0 * S) > 0.5)
    fr_ = brown_ & ~mass_
    if VLV:
        # variants: a shadow on terracotta or ochre is a clean soft-edged glaze. Soft membership instead of a hard
        # threshold (no ragged edge), hue replaced and the tile pattern kept through luminance; only truly thin
        # fringes go to navy (the hard rule drew a dotted outline around the patch).
        bs_ = np.clip((hue_ - 4) / 8, 0, 1) * np.clip((52 - hue_) / 8, 0, 1) * np.clip((sat_ - 0.26) / 0.14, 0, 1) * np.clip((0.76 - mx_) / 0.10, 0, 1)
        mw_ = np.clip(blur(bs_.astype(np.float32), 4.0 * S) * 2.5 - 0.25, 0, 1)
        fr_ = brown_ & (mw_ < 0.05)
        raw[fr_] = 0.5 * raw[fr_] + 0.5 * np.array([20, 32, 58]) / 255.0
        lw_ = raw @ np.array([0.2126, 0.7152, 0.0722])
        tw_ = np.clip((30 - hue_) / 8, 0, 1)[:, :, None]
        col_ = tw_ * np.array([0.74, 0.50, 0.58]) + (1 - tw_) * np.array([0.58, 0.63, 0.80])      # cobalt-rose on tile, cobalt on ochre
        tgt_ = np.clip(col_ * (lw_ * 1.12 / (col_ @ np.array([0.2126, 0.7152, 0.0722])))[:, :, None], 0, 1)
        w_ = blur((bs_ * mw_).astype(np.float32), 1.5 * S)[:, :, None]
        raw = raw + (tgt_ - raw) * np.clip(w_ * 1.3, 0, 1) * 0.8
        mass_ = mass_ & False
    else:
        raw[fr_] = 0.5 * raw[fr_] + 0.5 * np.array([20, 32, 58]) / 255.0     # AA fringe of ink over yellow
    terr_ = mass_ & (hue_ < 26)
    raw[terr_] = 0.4 * raw[terr_] + 0.6 * np.array([0.80, 0.50, 0.52])
    och_ = mass_ & ~terr_
    raw[och_] = 0.45 * raw[och_] + 0.55 * np.array([0.62, 0.64, 0.74])
    LOG('brown fringe px fixed', int(brown_.sum()))
    pnt[er] = 0
    write_gray_png(OUT + '%s-paint.png' % name, pnt)
    raw0_ = raw.copy()
    raw = paint_dabs(raw, pnt, name)
    if VLV >= 3:
        # C: detail protection: where the picture has detail (windows, pilasters, cornices, lattice) the dabs thin out
        l0 = raw0_ @ np.array([0.2126, 0.7152, 0.0722])
        gx_ = np.abs(np.diff(l0, axis=1, prepend=l0[:, :1])); gy_ = np.abs(np.diff(l0, axis=0, prepend=l0[:1]))
        det = blur(((gx_ + gy_) > 0.035).astype(np.float32), 7.0 * S)
        det = np.clip((det - 0.06) / 0.16, 0, 1)[:, :, None]
        raw = raw + (raw0_ - raw) * 0.85 * det
        LOG('detail mask mean', float(det.mean()))
    write_rgb(OUT + '%s-raw.png' % name, raw)
    fin = np.clip(raw * grain_for(W, H), 0, 1)
    _g = fin.mean(-1, keepdims=True)
    _pm = np.abs(raw - PAPER_RGB).max(-1, keepdims=True) > 0.03
    _sat = 1.46
    if TARGET:
        _bl = np.clip((fin[..., 2:3] - fin[..., 0:1] - 0.05) / 0.15, 0, 1)
        _sat = TG_SAT + (1.46 - TG_SAT) * _bl
    fin = np.where(_pm, np.clip(_g + (fin - _g) * _sat, 0, 1), fin)
    fin = np.where(_pm, np.clip((fin - 0.55) * GK_CONTRAST + 0.55, 0, 1), fin)
    if TARGET:
        fin = np.where(_pm, np.clip(fin, 0, 1) ** TG_GAMMA * np.array(TG_WARM, np.float32), fin)
    write_rgb(OUT + '%s.png' % name, fin)
    write_rgb(OUT + '%s.jpg' % name, fin, quality=92)
    # info for the check script
    fpx, _ = project(np.array(FOCUS)[None])
    def box_of(pts):
        px, _ = project(pts)
        return [float(px[:, 0].min()), float(px[:, 1].min()), float(px[:, 0].max()), float(px[:, 1].max())]
    boxes = {}
    lm = bpy.data.objects['landmarks']
    fcl, _mi = FACE_CLASS['landmarks']
    v, pc, lv, ls = mesh_arrays(lm)
    dm = fcl == 'DOME'
    verts = np.unique(np.concatenate([lv[ls[i]:ls[i] + 3] for i in np.where(dm)[0][::20]])) if dm.any() else []
    boxes['dome'] = box_of(v[verts]) if len(verts) else None
    boxes['umbrellas'] = [box_of(np.array([[b[0][0], b[0][1], b[0][2]], [b[1][0], b[1][1], b[1][2]]])) for b in UMB_ISLANDS.get('boxes', [])]
    boxes['boats'] = []
    for o in bpy.data.objects:
        if o.name.startswith('boat.'):
            bb = np.array([o.matrix_world @ Vector(c) for c in o.bound_box])
            boxes['boats'].append(box_of(bb))
    if name == 'HERO':
        json.dump({'size': [W, H], 'fov_h': HERO_FOV, 'sun': [SUN_AZ, SUN_EL], **HERO_AIM['px']}, open(OUT + 'anchors-%s.json' % GK_HERO, 'w'), indent=1)
    info[name] = {'focus_px': [float(fpx[0][0]), float(fpx[0][1])], 'boxes': boxes, 'ink_stats': stats, 'render_s': rt,
                  'total_s': time.time() - tv, 'W': W, 'H': H, 'body_counts': body_counts, 'focus': list(FOCUS), 'focus_note': FOCUS_NOTE}
    json.dump(info[name], open(OUT + '%s-info.json' % name, 'w'), indent=1)
    LOG(name, 'done', 'render', round(rt, 1), 'total', round(time.time() - tv, 1))
if os.environ.get('GK_SAVE_COPY'):
    bpy.ops.wm.save_as_mainfile(filepath=ROOT + 'blender/Atrani-gaku-style.blend', copy=True)
LOG('all done', round(time.time() - T0, 1))
