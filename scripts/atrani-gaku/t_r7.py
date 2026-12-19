"""Round r7 master builder: Atrani-gaku-r6.blend -> OUT (default blender/Atrani-gaku-r7-hills.blend).

Run: Blender -b --factory-startup --python scripts/atrani-gaku/t_r7.py -- [OUT.blend] [phases]
  phases: comma list; any module t_r7_<phase>.py exposing build(ctx) can be run by name. Default order:
  hills, houses, shore (those that exist), then any other t_r7_*.py. Each phase is deterministic and removes its own
  old gk_r7_* objects first. The r6 source is never written.
"""
import sys
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import gk  # noqa: E402

MAIN = gk.MAIN
SRC = MAIN / 'blender' / 'Atrani-gaku-r6.blend'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = Path(argv[0]) if argv else MAIN / 'blender' / 'Atrani-gaku-r7-hills.blend'
assert OUT.name not in ('Atrani.blend', 'Atrani-web.blend', 'Atrani-gaku.blend') and not OUT.name.startswith('Atrani-gaku-r6'), OUT
ORDER = ['hills', 'houses', 'shore']
AVAILABLE = [p for p in ORDER if (HERE / f't_r7_{p}.py').exists()]
AVAILABLE += sorted(f.stem[5:] for f in HERE.glob('t_r7_*.py') if f.stem[5:] not in ORDER and f.stem[5:] != 'clay')
PHASES = argv[1].split(',') if len(argv) > 1 and argv[1] else AVAILABLE


def main():
    bpy.ops.wm.open_mainfile(filepath=str(SRC))
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT), copy=False)
    gk.coll()
    ctx = {'out': OUT}
    for ph in PHASES:
        if not (HERE / f't_r7_{ph}.py').exists():
            gk.log(f'r7: phase {ph} not available, skipped')
            continue
        mod = __import__(f't_r7_{ph}')
        gk.log(f'r7: phase {ph}')
        mod.build(ctx)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT))
    tt = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    gk.log(f'r7 TOTAL tris {tt}')
    Path(str(OUT) + '.log').write_text('\n'.join(gk.LOG))
    print('SAVED', OUT)


main()
