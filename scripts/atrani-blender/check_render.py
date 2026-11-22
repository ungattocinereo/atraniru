"""Check render of the working copy (task 1, step 5). Never saves the .blend.

Blender -b --factory-startup blender/Atrani-web.blend --python scripts/atrani-blender/check_render.py -- <out.png> <full|albedo>
  full   - the file's own materials, Cycles 16 samples, 1200 x 667, hero camera
  albedo - every surface shows the baked `albedo` vertex colour as emission
  dome   - albedo, long lens on the church dome and bell tower
  coast  - albedo with an opaque blue plane at z = -1.5 and a magenta world:
           any magenta along the coast is a hole between land and water
"""
import bpy, sys
args = sys.argv[sys.argv.index('--')+1:]
out, mode = args[0], args[1]
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 16
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 1200, 667, 100
sc.camera = bpy.data.objects['01 | Dal mare - Hero']
sc.render.filepath = out
sc.render.image_settings.file_format = 'PNG'
if mode in ('albedo', 'dome', 'coast'):
    m = bpy.data.materials.new('albedo-view'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'albedo'
    e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(a.outputs['Color'], e.inputs['Color']); nt.links.new(e.outputs[0], o.inputs['Surface'])
    for ob in bpy.data.objects:
        if ob.type == 'MESH':
            for i in range(len(ob.material_slots)): ob.material_slots[i].link = 'OBJECT'; ob.material_slots[i].material = m
    sc.view_settings.view_transform = 'Standard'
if mode == 'dome':
    import mathutils
    cam = sc.camera
    cam.data.lens = 260
    cam.rotation_euler = (mathutils.Vector((74, 22, 52)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
if mode == 'coast':
    bpy.ops.mesh.primitive_plane_add(size=4000, location=(0, 0, -1.5))
    w = bpy.data.materials.new('water-test'); w.use_nodes = True
    w.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.05, 0.2, 0.6, 1)
    bpy.context.object.data.materials.append(w)
    sc.world.use_nodes = True
    bg = [n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND'][0]
    for l in list(bg.inputs['Color'].links): sc.world.node_tree.links.remove(l)
    bg.inputs['Color'].default_value = (1, 0, 1, 1)
    w2 = bpy.data.materials.new('water-emit'); w2.use_nodes = True
    nt = w2.node_tree; nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (0.05, 0.2, 0.6, 1)
    o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0])
    bpy.context.object.data.materials[0] = w2
bpy.ops.render.render(write_still=True)
