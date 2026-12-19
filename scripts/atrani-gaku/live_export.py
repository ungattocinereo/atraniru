# Executed inside style2.py (GK_LIVE_EXPORT=dir) just before the final render of a live-3D projector frame.
# Writes for the browser: camera of this frame (always), and once per run when GK_LIVE_GEOM=1: the geometry of
# everything the camera renders (raw binary, one merged triangle soup with per-object ranges) and the ink strokes.
import struct
_d = LIVE_EXPORT.rstrip('/') + '/'
os.makedirs(_d, exist_ok=True)
_tag = os.environ.get('GK_LIVE_TAG', 'C')
_mw = [list(r) for r in cam.matrix_world]
json.dump({'tag': _tag, 'size': [W, H], 'fov_h_deg': math.degrees(cd.angle), 'matrix_world': _mw,
           'az': CAMS[name][0], 'el': CAMS[name][1], 'dist': CAMS[name][2], 'target': list(CAMS[name][3]),
           'pts': {k_: [float(q) for q in v_] for k_, v_ in HERO_AIM.get('pts', {}).items() if v_ is not None},
           'sun': [SUN_AZ, SUN_EL]}, open(_d + 'cam-%s.json' % _tag, 'w'), indent=1)
if os.environ.get('GK_LIVE_GEOM') == '1':
    # env: GK_LIVE_HIDE (see style2.py) objects are skipped through hide_render; GK_LIVE_GLB=path.glb: Draco GLB of the merged
    # positions-only mesh (Z up, Blender world coordinates); GK_LIVE_INKBIN=path.bin: binary ink (layer "ink" only);
    # GK_LIVE_CULL="span_deg,step_deg,margin": keep only triangles/strokes inside the union of the frames of cameras
    # swept around the centre camera by +-span (phone set); GK_LIVE_INKMIN=metres: drop strokes shorter than this.
    _dg = bpy.context.evaluated_depsgraph_get()
    _P, _I, _objs, _nv, _nt = [], [], [], 0, 0
    for _inst in _dg.object_instances:
        _o = _inst.object
        _orig = _o.original
        if _o.type != 'MESH' or not _inst.show_self:
            continue
        if _orig.hide_render or not _orig.visible_camera or _orig.get('gk_lineonly'):
            continue
        _me = _o.to_mesh()
        _me.calc_loop_triangles()
        _n = len(_me.vertices)
        if not _n or not len(_me.loop_triangles):
            _o.to_mesh_clear()
            continue
        _v = np.empty(_n * 3, np.float32)
        _me.vertices.foreach_get('co', _v)
        _m = np.array(_inst.matrix_world)
        _v = _v.reshape(-1, 3) @ _m[:3, :3].T + _m[:3, 3]
        _t = np.empty(len(_me.loop_triangles) * 3, np.int32)
        _me.loop_triangles.foreach_get('vertices', _t)
        _P.append(_v.astype(np.float32))
        _I.append(_t.astype(np.uint32) + _nv)
        _objs.append({'name': _orig.name, 'tri0': _nt, 'tris': len(_t) // 3, 'vert0': _nv, 'verts': _n})
        _nv += _n
        _nt += len(_t) // 3
        _o.to_mesh_clear()
    _P = np.concatenate(_P)
    _I = np.concatenate(_I)
    _cull = os.environ.get('GK_LIVE_CULL', '')
    _frames = []          # (inverse world matrix, f, aspect) of the swept cameras
    if _cull:
        _span, _step, _marg = [float(q_) for q_ in _cull.split(',')]
        _save = CAMS['HERO']
        for _da in np.arange(-_span, _span + 1e-6, _step):
            CAMS['HERO'] = (_save[0] + float(_da),) + _save[1:]
            set_camera('HERO')
            _frames.append((np.array(cam.matrix_world.inverted()), 1.0 / math.tan(cd.angle / 2)))
        CAMS['HERO'] = _save
        set_camera('HERO')

        def _ndc(pts, fr):
            _mi, _f = fr
            v = pts @ _mi[:3, :3].T + _mi[:3, 3]
            z = np.maximum(-v[:, 2], 1.0)
            return np.stack([_f * v[:, 0] / z, _f * (W / H) * v[:, 1] / z], 1)
        _tin = np.zeros(len(_I) // 3, bool)
        _T3 = _I.reshape(-1, 3)
        for _fr in _frames:
            _q = _ndc(_P.astype(np.float64), _fr)
            _a, _b, _c = _q[_T3[:, 0]], _q[_T3[:, 1]], _q[_T3[:, 2]]
            _lo = np.minimum(np.minimum(_a, _b), _c)
            _hi = np.maximum(np.maximum(_a, _b), _c)
            _tin |= (_hi[:, 0] > -_marg) & (_lo[:, 0] < _marg) & (_hi[:, 1] > -_marg) & (_lo[:, 1] < _marg)
        _own = np.repeat(np.arange(len(_objs)), [o_['tris'] for o_ in _objs])
        _T3 = _T3[_tin]
        _own = _own[_tin]
        _used = np.zeros(len(_P), bool)
        _used[_T3.ravel()] = True
        _remap = np.cumsum(_used) - 1
        _P = _P[_used]
        _I = _remap[_T3].astype(np.uint32).ravel()
        _cnt = np.bincount(_own, minlength=len(_objs))
        _objs2, _t0 = [], 0
        for _k, _o_ in enumerate(_objs):
            if _cnt[_k]:
                _objs2.append({'name': _o_['name'], 'tri0': _t0, 'tris': int(_cnt[_k])})
                _t0 += int(_cnt[_k])
        _objs = _objs2
        LOG('live cull: %d -> %d tris, %d verts, %d cameras' % (_nt, len(_I) // 3, len(_P), len(_frames)))
        _nt = len(_I) // 3
        _nv = len(_P)
    with open(_d + 'geom.bin', 'wb') as _f:
        _f.write(struct.pack('<II', _nv, _nt))
        _f.write(_P.tobytes())
        _f.write(_I.tobytes())
    json.dump({'verts': int(_nv), 'tris': int(_nt), 'bbox_min': [float(q_) for q_ in _P.min(0)], 'bbox_max': [float(q_) for q_ in _P.max(0)],
               'objects': _objs}, open(_d + 'geom.json', 'w'))
    LOG('live geom', _nv, 'verts', _nt, 'tris', len(_objs), 'objects')
    if os.environ.get('GK_LIVE_GLB'):
        _me2 = bpy.data.meshes.new('gk_live_merged')
        _me2.from_pydata(_P.tolist(), [], _I.reshape(-1, 3).tolist())
        _me2.update()
        _ob2 = bpy.data.objects.new('gk_live_merged', _me2)
        sc.collection.objects.link(_ob2)
        for _q in bpy.context.view_layer.objects:
            _q.select_set(False)
        _ob2.select_set(True)
        bpy.context.view_layer.objects.active = _ob2
        _bits = int(os.environ.get('GK_LIVE_DRACO_BITS', '14'))
        bpy.ops.export_scene.gltf(filepath=os.environ['GK_LIVE_GLB'], export_format='GLB', use_selection=True, export_yup=False,
                                  export_apply=False, export_materials='NONE', export_normals=False, export_texcoords=False,
                                  export_vertex_color='NONE', export_cameras=False, export_lights=False, export_animations=False,
                                  export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=int(os.environ.get('GK_LIVE_DRACO_LEVEL', '7')),
                                  export_draco_position_quantization=_bits)
        bpy.data.objects.remove(_ob2)
        bpy.data.meshes.remove(_me2)
        LOG('live glb', os.environ['GK_LIVE_GLB'], os.path.getsize(os.environ['GK_LIVE_GLB']), 'bytes')
    # ink: strokes of gk_ink (layers ink + spatter) as world points with radius (metres) and opacity
    _gp = bpy.data.objects['gk_ink']
    _strokes = []
    _cols = [list(m_.grease_pencil.color)[:3] for m_ in _gp.data.materials]
    _ipts = 0
    for _ly in _gp.data.layers:
        _dr = _ly.frames[0].drawing
        _np = len(_dr.attributes['position'].data)
        if not _np:
            continue
        _pp = np.empty(_np * 3, np.float32); _dr.attributes['position'].data.foreach_get('vector', _pp)
        _rr = np.empty(_np, np.float32); _dr.attributes['radius'].data.foreach_get('value', _rr)
        _oo = np.empty(_np, np.float32); _dr.attributes['opacity'].data.foreach_get('value', _oo)
        _of = np.array([x.value for x in _dr.curve_offsets], dtype=np.int64)
        _mi = np.zeros(len(_of) - 1, np.int32)
        if _dr.attributes.get('material_index'):
            _dr.attributes['material_index'].data.foreach_get('value', _mi)
        _pp = _pp.reshape(-1, 3)
        for _i in range(len(_of) - 1):
            _a, _b = int(_of[_i]), int(_of[_i + 1])
            _strokes.append({'layer': _ly.name, 'mat': int(_mi[_i]), 'pa': _pp[_a:_b], 'ra': _rr[_a:_b], 'oa': _oo[_a:_b]})
    _imin = float(os.environ.get('GK_LIVE_INKMIN', '0'))
    _ink = [q_ for q_ in _strokes if q_['layer'] == 'ink']
    _n0 = len(_ink)
    if _imin > 0:
        _ink = [q_ for q_ in _ink if len(q_['pa']) > 1 and float(np.linalg.norm(np.diff(q_['pa'], axis=0), axis=1).sum()) >= _imin]
    if _frames:
        _keepk = []
        for _q_ in _ink:
            _ok_ = False
            for _fr in _frames:
                _qq = _ndc(_q_['pa'].astype(np.float64), _fr)
                if ((np.abs(_qq) < _marg).all(1)).any():
                    _ok_ = True
                    break
            if _ok_:
                _keepk.append(_q_)
        _ink = _keepk
    if os.environ.get('GK_LIVE_INKBIN'):
        _ns = len(_ink)
        _npt = int(sum(len(q_['pa']) for q_ in _ink))
        _padm = (-_ns) % 4
        _pado = (-_npt) % 4
        with open(os.environ['GK_LIVE_INKBIN'], 'wb') as _f:
            _f.write(struct.pack('<II', _ns, _npt))
            _f.write(np.array([len(q_['pa']) for q_ in _ink], '<u4').tobytes())
            _f.write(np.array([q_['mat'] for q_ in _ink], np.uint8).tobytes() + b'\0' * _padm)
            _f.write(np.concatenate([q_['pa'] for q_ in _ink]).astype('<f4').tobytes())
            _f.write(np.concatenate([q_['ra'] for q_ in _ink]).astype('<f4').tobytes())
            _f.write(np.clip(np.round(np.concatenate([q_['oa'] for q_ in _ink]) * 255), 0, 255).astype(np.uint8).tobytes() + b'\0' * _pado)
        json.dump({'colors_linear': _cols, 'strokes': _ns, 'points': _npt, 'strokes_before_filter': _n0}, open(_d + 'ink-%s-info.json' % _tag, 'w'))
        LOG('live ink-bin', _ns, 'strokes', _npt, 'points (of', _n0, ')', os.path.getsize(os.environ['GK_LIVE_INKBIN']), 'bytes')
    else:
        json.dump({'colors_linear': _cols, 'strokes': [{'layer': q_['layer'], 'mat': q_['mat'], 'p': np.round(q_['pa'], 3).tolist(), 'r': np.round(q_['ra'], 4).tolist(),
                                                          'o': np.round(q_['oa'], 3).tolist()} for q_ in _strokes]}, open(_d + 'ink-%s.json' % _tag, 'w'))
        LOG('live ink', len(_strokes), 'strokes')

# ---------------------------------------------------------------------------------------------------------------
# GK_LIVE_INKNOVEL=path.bin (side cameras): the ink strokes of THIS camera that the centre camera cannot see, as ink-bin-v1.
# A stroke counts as novel when most of its sampled points are occluded from the centre eye by more than 2 m.
if os.environ.get('GK_LIVE_INKNOVEL'):
    _a0, _e0, _d0, _t0, _f0 = CAMS['K1']
    _ar, _er = math.radians(_a0), math.radians(_e0)
    _eye0 = Vector(_t0) + _d0 * Vector((math.sin(_ar) * math.cos(_er), -math.cos(_ar) * math.cos(_er), math.sin(_er)))
    _dgn = bpy.context.evaluated_depsgraph_get()
    _gp = bpy.data.objects['gk_ink']
    _cols = [list(m_.grease_pencil.color)[:3] for m_ in _gp.data.materials]
    _skipn = ('glass', 'gk_long_house_glass', 'gull')

    def _occluded(pt):
        v = Vector(pt) - _eye0
        dist = v.length
        dn = v / dist
        org = _eye0.copy()
        for _ in range(4):
            ok_, loc_, n_, i_, ob_, m_ = sc.ray_cast(_dgn, org, dn)
            if not ok_:
                return False
            hd = (loc_ - _eye0).length
            if hd > dist - 2.0:
                return False
            if ob_.name in _skipn or ob_.name.startswith('gk_festival'):
                org = loc_ + dn * 0.05
                continue
            return True
        return False
    _nov, _tot = [], 0
    for _ly in _gp.data.layers:
        if _ly.name != 'ink':
            continue
        _dr = _ly.frames[0].drawing
        _np = len(_dr.attributes['position'].data)
        if not _np:
            continue
        _pp = np.empty(_np * 3, np.float32); _dr.attributes['position'].data.foreach_get('vector', _pp)
        _rr = np.empty(_np, np.float32); _dr.attributes['radius'].data.foreach_get('value', _rr)
        _oo = np.empty(_np, np.float32); _dr.attributes['opacity'].data.foreach_get('value', _oo)
        _of = np.array([x.value for x in _dr.curve_offsets], dtype=np.int64)
        _mi = np.zeros(len(_of) - 1, np.int32)
        if _dr.attributes.get('material_index'):
            _dr.attributes['material_index'].data.foreach_get('value', _mi)
        _pp = _pp.reshape(-1, 3)
        for _i in range(len(_of) - 1):
            _a, _b = int(_of[_i]), int(_of[_i + 1])
            _tot += 1
            _idx = np.unique(np.linspace(_a, _b - 1, min(6, _b - _a)).astype(int))
            _occ = sum(_occluded(tuple(_pp[k_])) for k_ in _idx)
            if _occ * 2 > len(_idx):
                _nov.append({'mat': int(_mi[_i]), 'pa': _pp[_a:_b], 'ra': _rr[_a:_b], 'oa': _oo[_a:_b]})
    _ns = len(_nov)
    _npt = int(sum(len(q_['pa']) for q_ in _nov))
    with open(os.environ['GK_LIVE_INKNOVEL'], 'wb') as _f:
        _f.write(struct.pack('<II', _ns, _npt))
        _f.write(np.array([len(q_['pa']) for q_ in _nov], '<u4').tobytes())
        _f.write(np.array([q_['mat'] for q_ in _nov], np.uint8).tobytes() + b'\0' * ((-_ns) % 4))
        if _ns:
            _f.write(np.concatenate([q_['pa'] for q_ in _nov]).astype('<f4').tobytes())
            _f.write(np.concatenate([q_['ra'] for q_ in _nov]).astype('<f4').tobytes())
            _f.write(np.clip(np.round(np.concatenate([q_['oa'] for q_ in _nov]) * 255), 0, 255).astype(np.uint8).tobytes() + b'\0' * ((-_npt) % 4))
    LOG('live ink novel (not seen from the centre eye)', _ns, 'of', _tot, 'strokes', _npt, 'points')

# ---------------------------------------------------------------------------------------------------------------
# life.json: world coordinates (Blender, Z up, metres) for the life layer of the browser. GK_LIVE_LIFE=path/life.json
if os.environ.get('GK_LIVE_LIFE'):
    from mathutils.bvhtree import BVHTree
    bpy.context.view_layer.update()
    _dgl = bpy.context.evaluated_depsgraph_get()
    _R1 = lambda v: round(float(v), 1)
    # control points of the roads: copy of SS163_WEST / SS163_EAST / LOWER_ROAD in t_roads.py (half widths 3.5 / 3.5 / 3.0)
    _ROADS = {
        'ss163_west': ('gk_ss163_west', 3.5, [(-75, -96), (-88, -104), (-100, -116), (-112, -128), (-128, -141), (-145, -143), (-163, -150),
                                              (-178, -164), (-181, -185), (-181, -225), (-181, -260), (-182, -340)]),
        'ss163_east': ('gk_ss163_east', 3.5, [(106, 113), (120, 121), (135, 131), (160, 140), (185, 150), (205, 152)]),
        'lower_road': ('gk_lower_road', 3.0, [(-128, -141), (-121, -144.8), (-102.6, -134.5), (-91.1, -125.8), (-74.3, -106.1), (-62.6, -92.5),
                                              (-57.9, -79.1), (-53.9, -65.2), (-52, -52), (-46, -41), (-38, -33), (-30, -24), (-28, -15)]),
    }

    def _resample(pts, step):
        out = [pts[0]]
        acc = 0.0
        for i in range(len(pts) - 1):
            a, b = np.array(pts[i], float), np.array(pts[i + 1], float)
            L = float(np.linalg.norm(b - a))
            t = step - acc
            while t < L:
                out.append(tuple(a + (b - a) * (t / L)))
                t += step
            acc = L - (t - step)
        if np.linalg.norm(np.array(out[-1]) - np.array(pts[-1])) > 0.5:
            out.append(tuple(pts[-1]))
        return out

    def _hull(pts):
        p = sorted(set((round(float(x), 2), round(float(y), 2)) for x, y in pts))
        if len(p) < 3:
            return p
        def cr(o, a, b):
            return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
        lo, up = [], []
        for q in p:
            while len(lo) >= 2 and cr(lo[-2], lo[-1], q) <= 0:
                lo.pop()
            lo.append(q)
        for q in reversed(p):
            while len(up) >= 2 and cr(up[-2], up[-1], q) <= 0:
                up.pop()
            up.append(q)
        return lo[:-1] + up[:-1]

    def _world_verts(o):
        me = o.evaluated_get(_dgl).to_mesh()
        v = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('co', v)
        m = np.array(o.matrix_world)
        v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        o.evaluated_get(_dgl).to_mesh_clear()
        return v

    _life = {}
    _life['sea_level_z'] = 0.0
    # roads
    _rd = []
    for _k, (_on, _hw, _ctrl) in _ROADS.items():
        _ob = bpy.data.objects.get(_on)
        if _ob is None:
            continue
        _bvh = BVHTree.FromObject(_ob, _dgl)
        _inv = _ob.matrix_world.inverted()
        _pts, _cov = [], []
        for (x_, y_) in [(p_[0], p_[1]) for p_ in _resample(_ctrl, 4.0)]:
            _zc = None
            _hit = _bvh.ray_cast(_inv @ Vector((x_, y_, 80.0)), Vector((0, 0, -1)), 200.0)
            if _hit[0] is not None:
                _zc = float((_ob.matrix_world @ _hit[0]).z)
            else:
                continue
            _ok, _loc, _n, _i, _o2, _m2 = sc.ray_cast(_dgl, Vector((x_, y_, 140.0)), Vector((0, 0, -1)))
            _over = bool(_ok and _o2 is not None and _o2.name != _on and not _o2.name.startswith('gk_cypress') and _loc.z > _zc + 2.5)
            _cov.append(_over)
            _pts.append([_R1(x_), _R1(y_), _R1(_zc)])
        _rng, _s = [], None
        for _i, _c in enumerate(_cov + [False]):
            if _c and _s is None:
                _s = _i
            elif not _c and _s is not None:
                _rng.append([_s, _i - 1]); _s = None
        _rd.append({'name': _k, 'object': _on, 'half_width': _hw, 'points': _pts, 'covered': _rng})
    _life['roads'] = _rd
    # cars, scooters
    _cols = {'ACC0': '#F0483E', 'ACC1': '#17AFAE', 'ACC2': '#F6C12F', 'WHITEU': '#FDFBF5'}
    _cars = []
    for _o in bpy.data.objects:
        if _o.name.startswith('gk2_car') or _o.name.startswith('gk2_scoot'):
            _mn = _o.data.materials[0].name if _o.data.materials else ''
            _hx = next((v_ for k_, v_ in _cols.items() if k_ in _mn), '#FDFBF5')
            _cars.append({'name': _o.name, 'kind': 'car' if 'car' in _o.name else 'scooter', 'pos': [_R1(q_) for q_ in _o.matrix_world.translation],
                          'heading_deg': _R1(math.degrees(_o.rotation_euler.z)), 'size': [_R1(q_) for q_ in _o.dimensions], 'color': _hx})
    _life['cars'] = _cars
    # boats (the 6 moored boat.* objects of the model and the gk2_boat* scattered by style2)
    _boats = []
    for _o in bpy.data.objects:
        if _o.type != 'MESH' or not (_o.name.startswith('boat.') or _o.name.startswith('gk2_boat')):
            continue
        _v = _world_verts(_o)
        _c = _v.mean(0)
        _sv, _vec = np.linalg.eigh(np.cov((_v[:, :2] - _c[:2]).T))
        _ax = _vec[:, 1]
        _lo, _hi = _v.min(0), _v.max(0)
        _ext = (_v[:, :2] - _c[:2]) @ _ax
        _wd = (_v[:, :2] - _c[:2]) @ np.array([-_ax[1], _ax[0]])
        _gk2 = _o.name.startswith('gk2_boat')
        _boats.append({'name': _o.name, 'pos': [_R1(_c[0]), _R1(_c[1]), _R1(_lo[2])], 'heading_deg': _R1(math.degrees(_o.rotation_euler.z) if _gk2 else math.degrees(math.atan2(_ax[1], _ax[0]))),
                       'size': [_R1(_ext.max() - _ext.min()), _R1(_wd.max() - _wd.min()), _R1(_hi[2] - _lo[2])], 'on_sand': bool(_lo[2] > 0.15),
                       'source': 'scatter' if _gk2 else 'model'})
    _life['boats'] = _boats
    # people
    _life['people'] = [{'pos': [_R1(q_) for q_ in (_o.matrix_world.translation.x, _o.matrix_world.translation.y, _o.matrix_world.translation.z - 0.85)],
                        'color': next((v_ for k_, v_ in _cols.items() if k_ in (_o.data.materials[0].name if _o.data.materials else '')), '#FDFBF5')}
                       for _o in bpy.data.objects if _o.name.startswith('gk2_man')]
    # umbrellas: canopy centres of the scatter, plus the island boxes they were built on
    _life['umbrellas'] = [{'pos': [_R1(q_) for q_ in _o.matrix_world.translation], 'radius': _R1(_o.dimensions.x / 2),
                           'color': next((v_ for k_, v_ in _cols.items() if k_ in _o.data.materials[0].name), '#F0483E')}
                          for _o in bpy.data.objects if _o.name.startswith('gk2_can')]
    _life['umbrella_boxes'] = [[[_R1(q_) for q_ in b_[0]], [_R1(q_) for q_ in b_[1]]] for b_ in UMB_ISLANDS.get('boxes', [])]
    # sand: grid of the ground, mask = sand like style2's sand_test, outline and shoreline traced on the mask edge
    _gx0, _gy0, _gx1, _gy1, _st = -75.0, -90.0, 115.0, 8.0, 1.5
    _nx, _ny = int((_gx1 - _gx0) / _st) + 1, int((_gy1 - _gy0) / _st) + 1
    _sand = np.zeros((_ny, _nx), bool)
    _sea = np.zeros((_ny, _nx), bool)
    for _j in range(_ny):
        for _i in range(_nx):
            _gz, _gn, _nz = ground_at(_gx0 + _i * _st, _gy0 + _j * _st)
            _sand[_j, _i] = bool(_gn in ('shore', 'terrain', 'props') and _gz is not None and 0.2 < _gz < 2.5 and _nz > 0.9)
            _sea[_j, _i] = bool(_gn is None or _gn == 'gk_sea' or (_gz is not None and _gz < 0.2))
    # keep the largest 4-connected component that is in the beach rect
    _lab = np.zeros(_sand.shape, np.int32)
    _nl = 0
    _sizes = [0]
    for _j0 in range(_ny):
        for _i0 in range(_nx):
            if _sand[_j0, _i0] and not _lab[_j0, _i0]:
                _nl += 1
                _stk = [(_j0, _i0)]
                _lab[_j0, _i0] = _nl
                _cnt = 0
                while _stk:
                    _j, _i = _stk.pop()
                    _cnt += 1
                    for _dj, _di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        _jj, _ii = _j + _dj, _i + _di
                        if 0 <= _jj < _ny and 0 <= _ii < _nx and _sand[_jj, _ii] and not _lab[_jj, _ii]:
                            _lab[_jj, _ii] = _nl
                            _stk.append((_jj, _ii))
                _sizes.append(_cnt)
    LOG('sand comps m2', [round(q_ * _st * _st) for q_ in _sizes])
    _keep = [i_ for i_ in range(1, len(_sizes)) if _sizes[i_] * _st * _st >= 150.0]
    _m = np.isin(_lab, _keep)
    # fill pinholes (umbrella/prop cells inside the beach) by closing: a cell with >= 3 sand 4-neighbours joins
    for _ in range(2):
        _p = np.pad(_m, 1)
        _nb = _p[:-2, 1:-1].astype(int) + _p[2:, 1:-1] + _p[1:-1, :-2] + _p[1:-1, 2:]
        _m = _m | (_nb >= 3)

    def _loops(mask, outside_ok):
        # boundary edges between a mask cell and an outside cell, as directed edges (cell corners), chained to loops
        _e = {}
        _P = np.pad(mask, 1)
        for j in range(mask.shape[0]):
            for i in range(mask.shape[1]):
                if not mask[j, i]:
                    continue
                for (dj, di, a, b) in ((-1, 0, (i, j), (i + 1, j)), (1, 0, (i + 1, j + 1), (i, j + 1)), (0, -1, (i, j + 1), (i, j)), (0, 1, (i + 1, j), (i + 1, j + 1))):
                    jj, ii = j + dj, i + di
                    out = not (0 <= jj < mask.shape[0] and 0 <= ii < mask.shape[1] and mask[jj, ii])
                    if out and outside_ok(jj, ii):
                        _e.setdefault(a, []).append(b)
        chains = []
        used = set()
        _tg = set(b_ for v_ in _e.values() for b_ in v_)
        for a0 in [k_ for k_ in _e.keys() if k_ not in _tg] + [k_ for k_ in _e.keys() if k_ in _tg]:
            for b0 in _e[a0]:
                if (a0, b0) in used:
                    continue
                ch = [a0]
                a, b = a0, b0
                while (a, b) not in used:
                    used.add((a, b))
                    ch.append(b)
                    nxt = [c for c in _e.get(b, []) if (b, c) not in used]
                    if not nxt:
                        break
                    a, b = b, nxt[0]
                chains.append(ch)
        return chains

    def _dp(P, tol):
        P = np.array(P, float)
        if len(P) < 3:
            return P
        a, b = P[0], P[-1]
        d = b - a
        L = np.linalg.norm(d)
        dist = np.abs(np.cross(P - a, d)) / L if L > 1e-9 else np.linalg.norm(P - a, axis=1)
        k = int(np.argmax(dist))
        if dist[k] > tol:
            return np.vstack([_dp(P[:k + 1], tol)[:-1], _dp(P[k:], tol)])
        return np.vstack([a, b])

    def _w(c):
        return (_gx0 + c[0] * _st, _gy0 + c[1] * _st)

    _chs = sorted([c for c in _loops(_m, lambda j, i: True) if len(c) > 12], key=len, reverse=True)
    _polys = [[[_R1(p[0]), _R1(p[1])] for p in _dp([_w(c) for c in ch_], 1.2)] for ch_ in _chs]
    _life['beach'] = {'sand_polygon': _polys[0], 'sand_polygons': _polys, 'sand_cell_m': _st, 'sand_area_m2': _R1(_m.sum() * _st * _st)}
    _sh = _loops(_m, lambda j, i: bool(0 <= j < _ny and 0 <= i < _nx and _sea[j, i]) or not (0 <= j < _ny and 0 <= i < _nx))
    _sh = sorted([c for c in _sh if len(c) > 8], key=len, reverse=True)
    _shl = [[[_R1(p[0]), _R1(p[1])] for p in _dp([_w(c) for c in ch_], 1.2)] for ch_ in _sh]
    _life['beach']['shoreline'] = _shl[0] if _shl else []
    _life['beach']['shorelines'] = _shl
    # real waterline: land/sea mask on a 1 m grid from rays (first hit is gk_sea = water); the sea component connected to the
    # south edge; its boundary against land inside the grid is chained, smoothed and resampled every 2 m, west to east.
    _hx0, _hy0, _hx1, _hy1, _hs = -80.0, -130.0, 118.0, 12.0, 1.0
    _hnx, _hny = int((_hx1 - _hx0) / _hs) + 1, int((_hy1 - _hy0) / _hs) + 1
    _wat = np.zeros((_hny, _hnx), bool)
    _hobj = np.empty((_hny, _hnx), object)
    _hz = np.zeros((_hny, _hnx), np.float32)
    for _j in range(_hny):
        for _i in range(_hnx):
            _gz, _gn, _nz = ground_at(_hx0 + _i * _hs, _hy0 + _j * _hs, 150.0)
            _hobj[_j, _i] = _gn
            _hz[_j, _i] = -9 if _gz is None else _gz
            _wat[_j, _i] = bool(_gn is None or _gn == 'gk_sea' or (_gz is not None and _gz < -0.05))
    _sea2 = np.zeros_like(_wat)
    _stk = [(0, _i) for _i in range(_hnx) if _wat[0, _i]]
    for _q in _stk:
        _sea2[_q] = True
    while _stk:
        _j, _i = _stk.pop()
        for _dj, _di in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            _jj, _ii = _j + _dj, _i + _di
            if 0 <= _jj < _hny and 0 <= _ii < _hnx and _wat[_jj, _ii] and not _sea2[_jj, _ii]:
                _sea2[_jj, _ii] = True
                _stk.append((_jj, _ii))
    _hw = lambda c: (_hx0 + c[0] * _hs, _hy0 + c[1] * _hs)
    _hch = _loops(_sea2, lambda j, i: 0 <= j < _hny and 0 <= i < _hnx and not _sea2[j, i])
    LOG('shore chains', sorted([len(c) for c in _hch], reverse=True)[:12], 'sea cells', int(_sea2.sum()), 'water cells', int(_wat.sum()), 'grid', _hnx, _hny)
    _hch = [c for c in _hch if len(c) > 20]
    _hbest = max(_hch, key=len)
    _hp = np.array([_hw(c) for c in _hbest])
    if _hp[0][0] > _hp[-1][0]:
        _hp = _hp[::-1]
    # the chain may carry stray ends along the grid frame: keep as is, smooth with a 5-point mean, resample every 2 m
    _k = 5
    _sm_ = np.array([_hp[max(0, i - _k):i + _k + 1].mean(0) for i in range(len(_hp))])
    _cum = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(_sm_, axis=0), axis=1))])
    _tt = np.arange(0, _cum[-1], 2.0)
    _rs = np.stack([np.interp(_tt, _cum, _sm_[:, 0]), np.interp(_tt, _cum, _sm_[:, 1])], 1)
    _ROCK = ('gk_spit', 'gk_rocks', 'gk_dragone_rocks', 'gk_anchor_rock', 'gk_cliff_w')
    _WALL = ('gk_quay', 'gk_bridge', 'gk_lower_road', 'gk_platform', 'gk_bastion', 'landmarks', 'town', 'gk_anchor', 'gk_west', 'gk_dragone')
    _kinds = []
    for (x_, y_) in _rs:
        _ci, _cj = int(round((x_ - _hx0) / _hs)), int(round((y_ - _hy0) / _hs))
        _nm = None
        for _r in (1, 2, 3):
            for _dj in range(-_r, _r + 1):
                for _di in range(-_r, _r + 1):
                    _jj, _ii = _cj + _dj, _ci + _di
                    if 0 <= _jj < _hny and 0 <= _ii < _hnx and not _wat[_jj, _ii] and _hobj[_jj, _ii] and _nm is None:
                        _nm = _hobj[_jj, _ii]
            if _nm:
                break
        _kinds.append('rock' if (_nm or '').startswith(_ROCK) else ('wall' if (_nm or '').startswith(_WALL) else 'sand'))
    _life['shoreline'] = [[_R1(p[0]), _R1(p[1])] for p in _rs]
    _life['shoreline_kind'] = _kinds
    # structures that sit on the beach: breakwater, quay, platform, stream bed
    def _struct(on, key):
        _o = bpy.data.objects.get(on)
        if _o is None:
            return None
        _v = _world_verts(_o)
        _top = float(_v[:, 2].max())
        return {'object': on, 'outline': [[_R1(x), _R1(y)] for x, y in _hull(_v[:, :2])], 'top_z': _R1(_top), 'bbox_min': [_R1(q) for q in _v.min(0)], 'bbox_max': [_R1(q) for q in _v.max(0)]}
    _life['breakwater'] = {k_: s_ for k_, s_ in ((n_, _struct(n_, n_)) for n_ in ('gk_spit', 'gk_rocks_front', 'gk_rocks_join', 'gk_rocks_east')) if s_}
    _life['quay'] = _struct('gk_quay', 'quay')
    _life['platform'] = _struct('gk_platform', 'platform')
    _life['stream_bed'] = _struct('gk_dragone_bed', 'stream')
    # church
    _pp = HERO_AIM.get('pts', {})
    _life['church'] = {'dome_centre': [_R1(q) for q in _pp['dome_centre']] if _pp.get('dome_centre') is not None else None,
                       'tower_top': [_R1(q) for q in _pp['tower_top']] if _pp.get('tower_top') is not None else None}
    _life['_doc'] = {
        'about': 'World coordinates of the life layer. Blender coordinates, Z up, metres, rounded to 0.1 m. Three.js: if the scene is Y-up swap as the manifest says.',
        'sea_level_z': 'z of the sea surface',
        'roads': 'list of {name, object, half_width (m), points [[x,y,z]...] every 4 m along the centre line of the deck (z is the deck top), covered [[i0,i1]...] index ranges of points that have a building/terrain roof more than 2.5 m above them (hide cars there)}. ss163_west runs from the old SS163 end (-75,-96) to the south-west edge of the model; ss163_east from (106,113) east; lower_road is the descent (the ramp) from SS163 west at (-128,-141, z 18) to the arcade at (-28,-15, z 3.1). Traffic keeps right.',
        'cars': 'cars/scooters of the bake: {name, kind, pos [x,y,z centre], heading_deg (about Z, long axis = +X rotated by it), size [length,width,height], color hex}. They are in the geometry/paint (parked-looking); the life agent may hide them with GK_LIVE_HIDE=gk2_car,gk2_scoot at the next rebake.',
        'boats': '{name, pos [x,y,z bottom], heading_deg (long axis; for source=model the bow end is not known), size [length,width,height], on_sand, source: model (boat.*) or scatter (gk2_boat*)}',
        'people': 'beach walkers of the bake: {pos [x,y,z feet], color hex of the shirt}',
        'umbrellas': 'canopies of the scatter: {pos centre of the canopy cone, radius, color}; umbrella_boxes: [min xyz, max xyz] of the model islands the umbrellas stand on',
        'beach': 'sand_polygon: outline of the biggest sand patch [[x,y]...] (closed, sand level z 0.2..2.5); sand_polygons: all patches >= 150 m2 (largest first; the Dragone stream splits the beach in two); shoreline: longest polyline along the water edge, shorelines: all pieces; sand_cell_m: grid used (outlines are within about 1.5 m)',
        'breakwater': 'gk_spit and rocks: {object, outline (convex hull xy), top_z, bbox_min, bbox_max}',
        'quay': 'gk_quay in the same format (top about 1.2)', 'platform': 'gk_platform (the bastion terrace) same format', 'stream_bed': 'bed of the Dragone stream across the beach, same format',
        'church': 'dome_centre and tower_top (x,y,z)',
        'shoreline': 'ONE ordered polyline [[x,y]...], west to east, a point every 2 m, along the real sea/land boundary at z=0 of the model (1 m grid, smoothed); follows quay, groynes, spit and rocks; shoreline_kind: per point sand / rock / wall (type of the land object next to the point)'}
    json.dump(_life, open(os.environ['GK_LIVE_LIFE'], 'w'), separators=(',', ':'))
    LOG('live life', len(_rd), 'roads', len(_cars), 'cars', len(_boats), 'boats', len(_life['people']), 'people', len(_life['umbrellas']), 'umbrellas')
