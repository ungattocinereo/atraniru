"""Stage 1 geometry build: Atrani-web.blend -> Atrani-gaku.blend.

Run: Blender -b --factory-startup --python scripts/atrani-gaku/build_stage1.py -- [OUT.blend] [modules]
Opens the web scene, saves it as OUT (default blender/Atrani-gaku.blend) at once, then only edits OUT.
modules: comma list of t_* module names, default all in ORDER.
"""
import importlib
import sys
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gk  # noqa: E402

# Christmas decorations (lettering, tree, sleigh, garland) are moved to a hidden collection; False leaves them in place
HIDE_FESTIVAL = True
ORDER = ['t_church', 't_west', 't_bastion', 't_shore', 't_roads', 't_left', 't_rocks', 't_town', 't_fix3']
# main dome + drum + lantern relative to the web file ('now' = as scaled there 1.30 z / 1.25 xy; 'half' = 1.15 / 1.125 of life; 'life' = 1.0)
DOME_MODE = 'half'

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
out = Path(argv[0]) if argv else gk.GAKU
mods = argv[1].split(',') if len(argv) > 1 else ORDER
assert out.resolve() != gk.WEB.resolve() and out.name not in ('Atrani.blend', 'Atrani-web.blend')

bpy.ops.wm.open_mainfile(filepath=str(gk.WEB))
bpy.ops.wm.save_as_mainfile(filepath=str(out), copy=False)   # from here on only `out` is touched
gk.coll()
gk.DOME_MODE = DOME_MODE
for name in mods:
    m = importlib.import_module(name)
    gk.log(f'=== {name}')
    m.run()
    gk.forget()
if HIDE_FESTIVAL:
    gk.log('=== t_festival')
    importlib.import_module('t_festival').run()
    gk.forget()
bpy.ops.wm.save_as_mainfile(filepath=str(out))
(Path(str(out) + '.log')).write_text('\n'.join(gk.LOG))
print('SAVED', out)
