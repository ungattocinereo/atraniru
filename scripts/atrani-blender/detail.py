"""Preserve near-mesh surface classes through GLB without another vertex buffer.

Only the export session changes albedo alpha. The working Blender file and the
RGB used for baked light stay intact. Alpha 255 retains generic legacy shading.
Classes use 246–254, keeping near surfaces out of the low-alpha relief range.
"""
from collections import Counter

import numpy as np

from style import CAP, SHELL, TERRACE, TRIM

PLASTER, TILE, STONE, PAVING, SAND, WOOD, CLOTH, TERRACE_TILE, TRIM_COAT = range(1, 10)
FABRIC_COLOURS = np.array([(247, 236, 223), (224, 126, 94), (111, 173, 164), (237, 189, 94)]) / 255


def surface(obj, polygon, material, cls, colour):
    x, y, z = polygon.center
    nz = polygon.normal.z
    r, g, b = colour
    if obj.startswith('boat.'):
        return WOOD if material.startswith('Legno,') else 255
    if material.startswith('Coppi') and 0.12 < nz < 0.998 and polygon.area > 0.7:
        return TILE
    if material.startswith('Muratura'):
        return STONE if nz < 0.92 else PAVING
    if obj == 'town' and material.startswith(('Calce', 'Coppi')):
        if cls == TERRACE:
            return TERRACE_TILE
        if cls == SHELL:
            return PLASTER if nz < 0.88 else 255
        if cls in (CAP, TRIM):
            return TRIM_COAT
    if obj == 'landmarks' and material.startswith('Calce') and nz < 0.8:
        return PLASTER
    if material.startswith('Pietra, sabbia'):
        if obj == 'shore' and -1.1 < z < 3.4 and nz > 0.6 and r < .57 and r > g + .022 and g > b + .015:
            return SAND
        if obj in ('shore', 'town', 'landmarks') and nz > 0.62 and 0.67 < r and 0.018 < r - g < .13 and 0.035 < g - b < .20:
            return PAVING
    # The source lido uses these four exact pigments on canopy panels. The
    # height, beach extent and upper faces exclude boats, railings and poles.
    if obj == 'props' and material.startswith(('Calce', 'Legno,')) and -25 < x < 34 and -51 < y < -5 and 1.6 < z < 5.5 and nz > .35:
        if np.min(np.max(np.abs(FABRIC_COLOURS - colour), axis=1)) < .024:
            return CLOTH
    return 255


def embed_detail(obj):
    name, me = obj.name, obj.data
    if name not in ('town', 'landmarks', 'shore', 'props') and not name.startswith('boat.'):
        return
    albedo = me.color_attributes['albedo']
    if albedo.domain != 'CORNER':
        raise ValueError(f'{name} needs corner albedo before detail export')
    colours = np.empty(len(albedo.data) * 4, dtype=np.float32)
    albedo.data.foreach_get('color_srgb', colours)
    rgba = colours.reshape(-1, 4)
    if not np.all(rgba[:, 3] == 1):
        raise ValueError(f'{name} already uses albedo alpha')
    materials = [m.name if m else '' for m in me.materials]
    classes = me.attributes.get('style_cls')
    stats = Counter()
    for p in me.polygons:
        start = p.loop_start
        tag = surface(name, p, materials[p.material_index] if materials else '',
                      classes.data[p.index].value if classes else -1, rgba[start, :3])
        if tag != 255:
            rgba[start:start+p.loop_total, 3] = (255 - tag) / 255
        stats[tag] += 1
    albedo.data.foreach_set('color_srgb', colours)
    print(f'[detail] {name}: {dict(sorted(stats.items()))}')
