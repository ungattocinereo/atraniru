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
    with open(_d + 'geom.bin', 'wb') as _f:
        _f.write(struct.pack('<II', _nv, _nt))
        _f.write(_P.tobytes())
        _f.write(_I.tobytes())
    json.dump({'verts': _nv, 'tris': _nt, 'objects': _objs}, open(_d + 'geom.json', 'w'))
    LOG('live geom', _nv, 'verts', _nt, 'tris', len(_objs), 'objects')
    # ink: every stroke of gk_ink (layers ink + spatter) as world points with radius (metres) and opacity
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
            _strokes.append({'layer': _ly.name, 'mat': int(_mi[_i]), 'p': np.round(_pp[_a:_b], 3).tolist(),
                             'r': np.round(_rr[_a:_b], 4).tolist(), 'o': np.round(_oo[_a:_b], 3).tolist()})
            _ipts += _b - _a
    json.dump({'colors_linear': _cols, 'strokes': _strokes}, open(_d + 'ink-%s.json' % _tag, 'w'))
    LOG('live ink', len(_strokes), 'strokes', _ipts, 'points')
