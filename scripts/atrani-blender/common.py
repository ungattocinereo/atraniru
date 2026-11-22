"""Shared constants for the Atrani Blender pipeline (prepare -> bake -> export).

Every script in this folder runs inside Blender (`Blender -b ... --python`),
imports this module and resolves paths from the repository root.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# The nine groups of the web scene. Each one is a collection in the working
# copy; every group except `boats` holds a single merged mesh of the same name.
GROUPS = ('terrain', 'town', 'landmarks', 'shore', 'props',
          'glass', 'lamps', 'boats', 'gull')

SOURCE = ROOT / 'blender' / 'Atrani.blend'        # never written
WORK = ROOT / 'blender' / 'Atrani-web.blend'      # working copy
BUILD_DIR = ROOT / 'build' / 'atrani-blender'     # scratch output, reports
OUT_DIR = ROOT / 'public' / 'models' / 'atrani-blender'  # web assets (task 3)

# Crop rectangle of the relief and the slope vegetation, metres, world XY:
# (x_min, y_min, x_max, y_max). Task 10: y_min moved from -140 to -360 so the
# western headland runs down into the sea (the DEM reaches z 0 at y -300..-350)
# instead of ending in mid-air in front of the hero view.
FRAME = (-560.0, -360.0, 520.0, 760.0)

HERO_CAMERA = '01 | Dal mare - Hero'
