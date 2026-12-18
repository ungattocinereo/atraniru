import bpy, sys
from mathutils import Vector
def bb(o):
    pts=[o.matrix_world@Vector(c) for c in o.bound_box]
    mn=[min(p[i] for p in pts) for i in range(3)]; mx=[max(p[i] for p in pts) for i in range(3)]
    return ' '.join(f'{a:.0f}..{b:.0f}' for a,b in zip(mn,mx))
print('FILE',bpy.data.filepath,'unit',bpy.context.scene.unit_settings.scale_length)
for c in bpy.data.collections: print('COLL',c.name,len(c.objects))
for o in sorted(bpy.data.objects,key=lambda o:o.name):
    extra=''
    if o.type=='MESH': extra=f'v={len(o.data.vertices)} f={len(o.data.polygons)} mats={[m.name for m in o.data.materials if m][:12]}'
    if o.type=='CAMERA': extra=f'lens={o.data.lens} loc={tuple(round(x,1) for x in o.location)} rot={tuple(round(x,3) for x in o.rotation_euler)}'
    if o.type=='LIGHT': extra=f'{o.data.type} rot={tuple(round(x,3) for x in o.rotation_euler)}'
    print('OBJ',o.type,repr(o.name),bb(o) if o.type=='MESH' else '',extra, 'coll=',[c.name for c in o.users_collection])
