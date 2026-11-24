"""Reuse illuminated UVs for structural faces whose assigned point is black."""
import math

import bpy
import numpy as np
from mathutils.kdtree import KDTree

# Structural face classes in style.py. Details and emissive surfaces keep their own UV.
from style import CAP, SHELL, TERRACE

BLACK = 0.012
ILLUMINATED = 0.035
RADIUS = 12.0


def read_day(path):
    image = bpy.data.images.load(str(path), check_existing=False)
    image.colorspace_settings.name = 'Non-Color'
    width, height = image.size
    px = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    bpy.data.images.remove(image)
    return px.reshape(height, width, 4)[..., :3].mean(axis=2)


def uv_light(day, uv):
    hi = np.array(day.shape[::-1]) - 1
    px = np.floor(np.clip(uv, 0, 1) * hi + 0.5).astype(int)
    return day[px[:, 1], px[:, 0]]


def repair_black_points(obj, day, log=print):
    mesh = obj.data
    uv_data = mesh.uv_layers['light'].data
    style_classes = mesh.attributes['style_cls'].data
    n = len(mesh.polygons)
    uv = np.empty((len(uv_data), 2))
    uv_data.foreach_get('uv', uv.ravel())
    starts = np.empty(n, dtype=np.int32)
    sizes = np.empty(n, dtype=np.int32)
    classes = np.empty(n, dtype=np.int32)
    centres = np.empty((n, 3), dtype=np.float32)
    normals = np.empty((n, 3), dtype=np.float32)
    areas = np.empty(n, dtype=np.float32)
    mesh.polygons.foreach_get('loop_start', starts)
    mesh.polygons.foreach_get('loop_total', sizes)
    mesh.polygons.foreach_get('center', centres.ravel())
    mesh.polygons.foreach_get('normal', normals.ravel())
    mesh.polygons.foreach_get('area', areas)
    style_classes.foreach_get('value', classes)
    # Sample the centroid of each face in its own UV island.
    sample = np.add.reduceat(uv, starts, axis=0) / sizes[:, None]
    spread = np.maximum.reduceat(uv, starts, axis=0) - np.minimum.reduceat(uv, starts, axis=0)
    point = np.max(spread, axis=1) < 1e-7
    light = uv_light(day, sample)
    matched = []
    for style_class in (SHELL, CAP, TERRACE):
        same = classes == style_class
        sources = np.flatnonzero(same & ~point & (light >= ILLUMINATED))
        if not len(sources):
            continue
        tree = KDTree(len(sources))
        for i in sources:
            tree.insert(centres[i], int(i))
        tree.balance()
        targets = np.flatnonzero(same & point & (areas >= .15) & (light <= BLACK))
        for i in targets:
            best = None
            best_score = math.inf
            anchor = centres[i].copy()
            if abs(normals[i, 2]) < 0.3 and areas[i] > 12.0:
                # Large foundation faces can sit mostly behind the slope. The
                # visible strip is near the upper edge, away from the buried centroid.
                top = max(mesh.vertices[v].co.z for v in mesh.polygons[i].vertices)
                anchor[2] += max(0.0, (top - anchor[2]) * 0.72)
            for _, j, distance in tree.find_range(anchor, RADIUS):
                alignment = float(normals[i] @ normals[j])
                if alignment < .46:
                    continue
                # Keep light from the same plane when possible, not the brighter
                # exterior of a different building on the other side of an alley.
                perpendicular = abs(float((centres[j] - anchor) @ normals[i]))
                score = distance + 2.0 * perpendicular + 3.0 * (1.0 - alignment)
                if score < best_score:
                    best, best_score = j, score
            if best is not None:
                uv[starts[i]:starts[i] + sizes[i]] = sample[best]
                matched.append((int(i), int(best), float(light[best]), round(best_score, 3)))
    if matched:
        uv_data.foreach_set('uv', uv.ravel())
    log(f'{obj.name}: repaired {len(matched)} structural faces with black point UVs')
    return matched


def filtered_light(day, uv):
    # Sample the four bilinear WebGL texels around a normalised UV.
    x, y = np.clip(uv * day.shape[::-1] - .5, 0, np.array(day.shape[::-1]) - 2)
    i, j = int(x), int(y)
    a, b = x-i, y-j
    return (day[j, i] * (1-a) + day[j, i+1] * a) * (1-b) + (day[j+1, i] * (1-a) + day[j+1, i+1] * a) * b


def repair_dragone_sand(obj, day, log=print):
    """Give black collapsed UVs on the exposed sandy river margins a local light sample."""
    me = obj.data
    uv_data = me.uv_layers['light'].data
    uv = np.empty((len(uv_data), 2))
    uv_data.foreach_get('uv', uv.ravel())
    pigment = me.color_attributes['albedo'].data
    charts = []
    black = []
    for face in me.polygons:
        x, y, z = face.center
        if not (-24 < x < 8 and -78 < y < -33 and 0 < z < 3 and face.normal.z > .70):
            continue
        if not me.materials[face.material_index].name.startswith('Pietra, sabbia'):
            continue
        colour = np.array(pigment[face.loop_start].color[:3])
        if not colour[0] > colour[1] + .02 or colour[1] < colour[2] + .01:
            continue
        loops = slice(face.loop_start, face.loop_start + face.loop_total)
        coords = uv[loops]
        point = np.max(np.ptp(coords, axis=0)) < 1e-7
        center = coords.mean(axis=0)
        light = filtered_light(day, center)
        if not point and light > .12:
            charts.append((face, center, colour))
        elif point and light < .014:
            black.append((face, loops, colour))
    if not charts or not black:
        return []
    tree = KDTree(len(charts))
    for i, (face, _, _) in enumerate(charts):
        tree.insert(face.center, i)
    tree.balance()
    repaired = []
    for face, loops, colour in black:
        for _, i, distance in sorted(tree.find_range(face.center, 2.2), key=lambda v: v[2]):
            source, target_uv, source_colour = charts[i]
            if (abs(source.center.z-face.center.z) > .4 or source.normal.dot(face.normal) < .90
                    or np.linalg.norm(colour-source_colour) > .12):
                continue
            uv[loops] = target_uv
            repaired.append((face.index, source.index, round(distance, 3)))
            break
    if repaired:
        uv_data.foreach_set('uv', uv.ravel())
    log(f'{obj.name}: repaired {len(repaired)} black collapsed UVs on the Dragone sand')
    return repaired


def repair_bathing_point_light(obj, day, log=print):
    """Reuse light from the same kind of shore prop when it samples the seabed."""
    mesh = obj.data
    link = [[] for _ in mesh.vertices]
    incident = [[] for _ in mesh.vertices]
    for edge in mesh.edges:
        a, b = edge.vertices
        link[a].append(b)
        link[b].append(a)
    for face in mesh.polygons:
        for index in face.vertices:
            incident[index].append(face.index)

    uv_data = mesh.uv_layers['light'].data
    uv = np.empty((len(uv_data), 2))
    uv_data.foreach_get('uv', uv.ravel())
    seen = set()
    # Nuotatore heads and Boa bathing markers have the same topology and
    # material but distinct dimensions. Keep their lighting sources separate.
    dimensions = {'swimmer': (.309, .357, .375), 'buoy': (.371, .428, .450)}
    donors = {kind: [] for kind in dimensions}
    receivers = {kind: [] for kind in dimensions}
    for v in mesh.vertices:
        x, y, z = v.co
        if v.index in seen or not (-3 < x < 47 and -93 < y < -30 and abs(z) < .5):
            continue
        seen.add(v.index)
        pending = [v.index]
        indices = []
        while pending:
            i = pending.pop()
            indices.append(i)
            for neighbour in link[i]:
                if neighbour not in seen:
                    pending.append(neighbour)
                    seen.add(neighbour)
        if len(indices) != 26:
            continue
        points = np.array([mesh.vertices[i].co[:] for i in indices])
        span = np.sort(np.ptp(points, axis=0))
        kind = next((kind for kind, dims in dimensions.items()
                     if np.max(np.abs(span - dims)) < .02), None)
        if kind is None or points[:, 2].max() > .45:
            continue
        faces = sorted({f for i in indices for f in incident[i]})
        if len(faces) != 48 or any(not mesh.materials[mesh.polygons[i].material_index].name.startswith(
                'Legno, tessuti e vernici') for i in faces):
            continue
        loops = np.array([k for i in faces for k in mesh.polygons[i].loop_indices])
        if np.max(np.ptp(uv[loops], axis=0)) > .005:
            continue
        light = np.array([filtered_light(day, xy) for xy in uv[loops]])
        center = points.mean(axis=0)
        if .12 <= np.median(light) <= .80:
            i = np.argmin(np.abs(light - np.median(light)))
            donors[kind].append((center, uv[loops[i]].copy()))
        elif np.max(light) < .08:
            receivers[kind].append((center, loops))
    count = {}
    for kind in dimensions:
        if not donors[kind]:
            continue
        for center, loops in receivers[kind]:
            best = min(donors[kind], key=lambda item: np.linalg.norm(item[0] - center))
            uv[loops] = best[1]
        count[kind] = len(receivers[kind])
    if any(count.values()):
        uv_data.foreach_set('uv', uv.ravel())
    log(f'{obj.name}: restored light on {count}')
    return sum(count.values())
