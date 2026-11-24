"""Round 3: the hills around the town (`terrain` group), by code.

The client: «the town already looks practically good; the mountains around it do not».
This module replaces the v2 relief recipe (per-vertex colour on a 28k-triangle decimated
DEM, terrace walls as thin cream quads, 2000 uniformly scattered bushes) with:

1. remesh()  - the dense, lifted DEM (prepare.py step 5) becomes a stepped relief:
   * real terraces where they are seen up close (slopes 14..50 deg within ~250 m of the
     town spine): the relief is sliced along iso-height planes at the breakpoints of a
     staircase profile and every vertex is remapped z' = h + w (S(h) - h), so treads are
     exactly flat and risers are steep walls following the contours (no grid jaggies);
   * limestone crags: steep faces away from the town are subdivided and pushed out along
     their downhill normal by a vertically stretched noise (ribs, buttresses);
   * Collapse decimation to the budget with a keep-weight (houses, terraces, town slopes),
     so the triangles go to the steps, the crags and the silhouette, not to far slopes.
   The relief carries no colour any more: its `albedo` corners are (1, 1, 1, 0) - alpha 0
   marks "relief: the colour comes from the terrain albedo atlas" (bake.py, materials.ts).
2. fields    - 1 m grids over FRAME (terrace weight, slope, distance to anything built,
   lanes, sand, crags, plant shadows) saved to BUILD_DIR/hills-fields.npz: the albedo
   atlas is computed from them in bake.py.
3. plants()  - structured vegetation as loose, vertex-coloured pieces (alpha 1): dark
   macchia belts on steep ground, grey-green olive patches on gentle upper slopes, lemon
   trees in rows on the terrace treads with a few dark pergola nets, cypress and umbrella
   pine accents near houses and on ridges, boulders along the rocky coast.
4. albedo()  - the terrain surface colour per texel of the `light` UV layout (numpy):
   terrace walls and treads, strata of the limestone with lilac shadow sides, macchia
   ground, lanes, the wet rock band at the sea, aerial perspective with distance.
"""
import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from common import FRAME

# --- tunables ------------------------------------------------------------------------

CELL = 1.0                         # m, grid of the fields
# The town spine (plan, metres): beach -> church square -> up the Dragone valley.
SPINE = [(70.0, 20.0), (16.0, 0.0), (-40.0, 40.0), (-70.0, 130.0), (-95.0, 230.0), (-110.0, 300.0)]
SPINE_W = [(-40.0, 40.0), (-75.0, -35.0), (-120.0, -110.0)]   # the west car park and the slope above it

# Reference way geometry projected from the local OSM extract.
RAVELLO_ROAD = (
    (  # OSM way 47026781
        (305.7, 257.3), (300.6, 256.2), (296.4, 251.0), (287.7, 223.2),
        (268.0, 202.5), (255.7, 185.6), (248.1, 181.3), (233.3, 175.3),
        (223.4, 178.8), (201.9, 203.1), (200.7, 208.9), (202.5, 211.8),
        (211.0, 212.6), (229.4, 185.9), (237.7, 184.8), (259.9, 202.1),
        (278.6, 232.1), (281.7, 286.8), (272.3, 308.6), (270.8, 317.8),
        (274.1, 330.5), (287.2, 354.1), (290.4, 390.8), (280.7, 431.4),
        (285.7, 441.6), (295.8, 448.4), (324.5, 460.5), (333.7, 467.5),
        (353.5, 491.8), (369.8, 505.8), (408.2, 516.8), (431.0, 528.5),
        (437.8, 534.4), (456.8, 563.5), (467.3, 574.3), (471.3, 585.7),
        (471.3, 596.8), (467.9, 609.6), (462.0, 612.4), (457.1, 609.2),
        (459.0, 580.6), (452.3, 569.5), (430.5, 546.9), (406.4, 537.2),
        (391.8, 533.9), (384.7, 533.8), (355.8, 542.1), (345.2, 542.0),
        (336.6, 538.4), (302.2, 511.7), (236.0, 483.7), (228.0, 478.1),
    ),
    (  # OSM way 361769935
        (162.9, 332.7), (122.2, 307.8), (95.5, 277.3), (90.6, 266.4),
        (84.7, 240.9), (79.0, 231.0), (59.0, 214.6), (49.6, 209.9),
        (24.3, 202.3), (-0.8, 205.9), (-24.2, 227.9), (-35.1, 241.4),
        (-58.7, 278.2), (-62.4, 291.8), (-60.3, 307.3), (-40.8, 334.4),
        (-39.2, 352.8), (-46.2, 367.4), (-68.9, 388.1), (-70.2, 394.1),
        (-65.2, 409.8), (-50.6, 435.2), (-49.3, 449.8), (-51.5, 457.5),
        (-58.1, 466.5), (-86.9, 483.5), (-98.7, 503.3), (-107.6, 561.4),
        (-104.5, 615.1), (-128.8, 660.0), (-138.6, 684.4), (-137.4, 700.5),
        (-129.4, 735.9), (-126.9, 768.6),
    ),
)
HILLSIDE_STEPS = (
    (  # OSM way 1062078330
        (-126.9, 53.7), (-131.5, 51.2), (-145.9, 47.0), (-146.6, 48.0),
        (-148.9, 47.6), (-150.0, 49.7), (-153.0, 49.7), (-155.8, 51.8),
        (-162.8, 60.5), (-169.1, 62.3), (-173.7, 60.9), (-178.7, 65.0),
        (-191.9, 57.6), (-201.6, 56.9), (-209.4, 58.3), (-219.6, 63.0),
        (-229.7, 68.0), (-233.6, 72.1), (-238.9, 88.0), (-237.5, 91.4),
        (-237.9, 94.2), (-247.5, 113.4),
    ),
    (  # OSM way 1062666863
        (-22.7, 117.8), (-37.5, 132.1),
    ),
    (  # OSM way 1064843406
        (-89.0, 189.7), (-77.0, 178.6),
    ),
    (  # OSM way 1443107591
        (-102.6, 221.8), (-94.0, 230.8),
    ),
    (  # OSM way 1321472051
        (-94.0, 230.8), (-94.8, 235.7), (-111.6, 255.6), (-134.0, 293.2),
        (-153.0, 309.1), (-159.2, 312.6), (-162.6, 317.8), (-163.6, 325.4),
    ),
)


def spine_dist(x, y):
    return np.minimum(seg_dist(x, y, SPINE), seg_dist(x, y, SPINE_W))
TERRACE = {
    'dz': 4.0,                     # tier height near the town
    'riser': 0.26,                 # share of a tier taken by the wall (in height)
    'round': 0.22,                 # share of the wall rounded at top and bottom (soft clay)
    'zone': (140.0, 205.0),        # real steps: full within, none beyond (from the spine)
    'slope': (11.0, 15.0, 44.0, 50.0),   # deg: fade in, full, full, fade out
    'clear': (3.0, 9.0),           # m from anything built: no steps, full steps
    'z_from': (3.0, 8.0),          # m above the sea
    'gaps': (0.30, 0.40),          # noise threshold: macchia patches between terrace fields
    'smooth': 4,                   # Laplacian passes on the heights in the zone (round contours)
    'paint_zone': (190.0, 330.0),  # painted terraces (texture only) beyond the real ones
    'hedge_at': 0.40,              # lemon hedge row: share of the tread from its outer edge
}
LEDGE = {'dz': 12.0, 'riser': 0.62, 'round': 0.2, 'within': 380.0}   # limestone cliff bands near the town
CRAG = {'slope': (42.0, 56.0), 'clear': (7.0, 22.0), 'amp': 4.2, 'scale': (10.0, 30.0)}
RELIEF_TRIS = 37_000               # relief after decimation (the plants get the rest)
FAR_TRIS = 10_500                   # of which beyond NEAR_R from the town spine
NEAR_R = 250.0
TERRAIN_TRIS = 59_600              # whole terrain group (tests: <= 60k)
KEEP_FACTOR = 1.0                  # Decimate vertex-group factor

# Plants: budget share and look (sRGB hex; style C, a step darker and less saturated than the
# town so the houses stay the brightest, most saturated thing in the frame).
PLANT_SHARE = {'hedge': 0.50, 'macchia': 0.30, 'olive': 0.07}   # of the plant budget (rest: cypress, pines, boulders)
PLANT = {
    'macchia': ['#557F4E', '#4D7649', '#5F8955', '#4A6F4C'],
    'olive': ['#93A27A', '#8A9C77', '#9DAA82'],
    'lemon_leaf': ['#548A51', '#5E9456', '#4F844D'],
    'lemon': '#F4C64E',
    'cypress': '#3F6A4B',
    'pine': ['#5D8251', '#557A4C'], 'trunk': '#8B6D58',
    'pergola': '#4E6A4E',
    'boulder': ['#E2D3BD', '#D8C7AF', '#CBB9A2'],
}
GROUND = {
    'grass': ['#8DA66C', '#85A265', '#9EAF71'],     # treads, gentle slopes (sage-olive)
    'dry': '#C2BB86',                                # sunny dry patches
    'macchia': '#6F8A58',                            # ground under the macchia belts
    'soil': '#B9A47E',                               # bare earth on treads between rows
    'wall': '#B3A48E', 'wall_top': '#C0B49B', 'wall_foot': '#9F937E',   # dry-stone, warm grey
    'rock': ['#CDB592', '#BA966F', '#D8C6A8', '#A99C93', '#9E8C76'],   # cream, ochre, pale, grey-lilac, umber strata
    'stain': '#9F8670', 'lilac': '#A99BB8',
    'coast_wet': '#8F837C', 'coast_rock': '#DCCCB6',
    'lane': '#E4D6C0', 'sand': '#7E6E66',
    'haze': '#C6CDD6',
}
HAZE = (260.0, 730.0, 0.46)        # aerial perspective: from, full, max blend
SUN_XY = (-0.906, -0.423)          # direction toward the baked sun in plan (style.DAY az 245)


def lin(h):
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def smoothstep(e0, e1, x):
    t = np.clip((np.asarray(x, dtype=np.float64) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# --- noise and grids ---------------------------------------------------------------------

def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.uint64) * np.uint64(73856093) ^ iy.astype(np.uint64) * np.uint64(19349663)
         ^ iz.astype(np.uint64) * np.uint64(83492791) ^ np.uint64(seed * 2654435761 % 2 ** 32))
    h = (h ^ (h >> np.uint64(13))) * np.uint64(1274126177)
    h = h ^ (h >> np.uint64(16))
    return (h & np.uint64(0xFFFF)).astype(np.float64) / 65535.0


def vnoise(x, y, z=None, seed=0):
    """Smooth value noise in 0..1 (2D, or 3D when z is given)."""
    x = np.asarray(x, np.float64)
    y = np.asarray(y, np.float64)
    ix, iy = np.floor(x), np.floor(y)
    fx, fy = x - ix, y - iy
    ux, uy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    ix, iy = ix.astype(np.int64), iy.astype(np.int64)
    if z is None:
        iz = np.zeros_like(ix)
        r = lambda a, b: _hash(ix + a, iy + b, iz, seed)
        return (r(0, 0) * (1 - ux) + r(1, 0) * ux) * (1 - uy) + (r(0, 1) * (1 - ux) + r(1, 1) * ux) * uy
    z = np.asarray(z, np.float64)
    iz = np.floor(z)
    fz = z - iz
    uz = fz * fz * (3 - 2 * fz)
    iz = iz.astype(np.int64)
    out = 0
    for c in (0, 1):
        r = lambda a, b: _hash(ix + a, iy + b, iz + c, seed)
        layer = (r(0, 0) * (1 - ux) + r(1, 0) * ux) * (1 - uy) + (r(0, 1) * (1 - ux) + r(1, 1) * ux) * uy
        out = out + layer * (uz if c else 1 - uz)
    return out


def fbm(x, y, scale, octaves=3, seed=0, z=None):
    tot, amp, norm = 0.0, 1.0, 0.0
    for k in range(octaves):
        f = 2 ** k / scale
        tot = tot + amp * vnoise(np.asarray(x) * f, np.asarray(y) * f,
                                 None if z is None else np.asarray(z) * f, seed + 17 * k)
        norm += amp
        amp *= 0.5
    return tot / norm


def _box1(a, r, ax):
    pad = [(0, 0), (0, 0)]
    pad[ax] = (r + 1, r)
    c = np.cumsum(np.pad(a, pad, mode='edge'), axis=ax, dtype=np.float64)
    n = a.shape[ax]
    hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=ax)
    lo = np.take(c, np.arange(0, n), axis=ax)
    return (hi - lo) / (2 * r + 1)


def blur(a, sigma_m, cell=CELL):
    """~Gaussian blur (three box passes) of a 2D grid, sigma in metres."""
    r = max(1, int(round(sigma_m / cell * 0.95)))
    out = np.asarray(a, np.float64)
    for _ in range(3):
        out = _box1(_box1(out, r, 0), r, 1)
    return out


class Grid:
    """Cell-centred grid over FRAME; row j = y, column i = x."""

    def __init__(self, frame=FRAME, cell=CELL):
        self.x0, self.y0, x1, y1 = frame
        self.cell = cell
        self.nx = int(round((x1 - self.x0) / cell))
        self.ny = int(round((y1 - self.y0) / cell))
        self.xs = self.x0 + (np.arange(self.nx) + 0.5) * cell
        self.ys = self.y0 + (np.arange(self.ny) + 0.5) * cell
        self.X, self.Y = np.meshgrid(self.xs, self.ys)

    def sample(self, a, x, y):
        fx = np.clip((np.asarray(x) - self.x0) / self.cell - 0.5, 0, self.nx - 1.001)
        fy = np.clip((np.asarray(y) - self.y0) / self.cell - 0.5, 0, self.ny - 1.001)
        i, j = np.floor(fx).astype(np.int64), np.floor(fy).astype(np.int64)
        tx, ty = fx - i, fy - j
        return ((a[j, i] * (1 - tx) + a[j, i + 1] * tx) * (1 - ty)
                + (a[j + 1, i] * (1 - tx) + a[j + 1, i + 1] * tx) * ty)


def seg_dist(px, py, poly):
    """Distance from points to a polyline (plan)."""
    best = np.full(np.shape(px), np.inf)
    for (ax, ay), (bx, by) in zip(poly[:-1], poly[1:]):
        dx, dy = bx - ax, by - ay
        t = np.clip(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1)
        best = np.minimum(best, np.hypot(px - ax - t * dx, py - ay - t * dy))
    return best


def mesh_arrays(me):
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    me.calc_loop_triangles()
    tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get('vertices', tri)
    tp = np.empty(len(me.loop_triangles), dtype=np.int64)
    me.loop_triangles.foreach_get('polygon_index', tp)
    return co.reshape(-1, 3), tri.reshape(-1, 3), tp


def raster_heights(G, co, tri, fill=np.nan):
    """Height of the mesh at every cell centre (top-most triangle), by barycentric raster."""
    H = np.full((G.ny, G.nx), -1e9)
    P = co[tri]
    for t in range(len(tri)):
        p = P[t]
        i0 = int(max(0, np.floor((p[:, 0].min() - G.x0) / G.cell - 0.5)))
        i1 = int(min(G.nx - 1, np.ceil((p[:, 0].max() - G.x0) / G.cell - 0.5)))
        j0 = int(max(0, np.floor((p[:, 1].min() - G.y0) / G.cell - 0.5)))
        j1 = int(min(G.ny - 1, np.ceil((p[:, 1].max() - G.y0) / G.cell - 0.5)))
        if i1 < i0 or j1 < j0:
            continue
        X, Y = G.X[j0:j1 + 1, i0:i1 + 1], G.Y[j0:j1 + 1, i0:i1 + 1]
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = p
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-9:
            continue
        l1 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / den
        l2 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / den
        l3 = 1 - l1 - l2
        inside = (l1 >= -1e-6) & (l2 >= -1e-6) & (l3 >= -1e-6)
        if inside.any():
            z = l1 * az + l2 * bz + l3 * cz
            sub = H[j0:j1 + 1, i0:i1 + 1]
            sub[inside] = np.maximum(sub[inside], z[inside])
    H[H < -1e8] = fill
    return H


def raster_mask(G, co, tri):
    M = np.zeros((G.ny, G.nx), bool)
    H = raster_heights(G, co, tri, fill=np.nan)
    M[~np.isnan(H)] = True
    return M


def built_distance(G, kd2, cap=120.0, step=4):
    """Plan distance to anything built (kd2 holds the built points flattened to z = 0),
    queried on a 4 m lattice and interpolated to the grid."""
    sx, sy = G.xs[::step], G.ys[::step]
    out = np.empty((len(sy), len(sx)))
    for j, y in enumerate(sy):
        for i, x in enumerate(sx):
            out[j, i] = min(kd2.find(Vector((x, y, 0.0)))[2], cap)
    gi = np.clip((G.xs - sx[0]) / (sx[1] - sx[0]), 0, len(sx) - 1.001)
    gj = np.clip((G.ys - sy[0]) / (sy[1] - sy[0]), 0, len(sy) - 1.001)
    I, J = np.meshgrid(gi, gj)
    i, j = np.floor(I).astype(int), np.floor(J).astype(int)
    tx, ty = I - i, J - j
    return ((out[j, i] * (1 - tx) + out[j, i + 1] * tx) * (1 - ty)
            + (out[j + 1, i] * (1 - tx) + out[j + 1, i + 1] * tx) * ty)


# --- 1. the stepped relief -----------------------------------------------------------------

def staircase(h, dz=None, r=None, q=None):
    """Terrace profile: z of the stepped surface for original height h (w = 1)."""
    T = TERRACE
    dz = dz or T['dz']
    r = T['riser'] if r is None else r
    q = T['round'] if q is None else q
    tp = np.array([0.0, 1 - r, 1 - r + q * r, 1 - q * r, 1.0])
    rv = np.array([0.0, 0.0, 0.5 * q, 1 - 0.5 * q, 1.0])
    u = np.asarray(h) / dz
    k = np.floor(u)
    return dz * (k + np.interp(u - k, tp, rv)) + dz * (1 - r) / 2


def breakpoints(zmin, zmax, dz=None, r=None, q=None):
    T = TERRACE
    dz = dz or T['dz']
    r = T['riser'] if r is None else r
    q = T['round'] if q is None else q
    out = []
    for m in range(int(math.floor(zmin / dz)), int(math.ceil(zmax / dz)) + 1):
        for t in (m - r, m - r + q * r, m - q * r, float(m)):
            if zmin < t * dz < zmax:
                out.append(t * dz)
    return sorted(out)


def cliff_coordinates(x, y):
    """Along and across the exposed rock face behind the upper yellow houses."""
    dx, dy = x + 56.0, y - 199.0
    return 0.80 * dx - 0.60 * dy, 0.60 * dx + 0.80 * dy


def upper_cliff(x, y, z):
    along, depth = cliff_coordinates(x, y)
    return ((1 - smoothstep(37.0, 66.0, np.abs(along))) *
            (1 - smoothstep(15.0, 41.0, np.abs(depth))) *
            smoothstep(65.0, 96.0, z) * (1 - smoothstep(157.0, 195.0, z)))


def cliff_fissures(x, y, z):
    along, _ = cliff_coordinates(x, y)
    warp = 1.6 * (vnoise(along / 15.0, z / 41.0, seed=611) - .5)
    band = 0.5 + 0.5 * np.cos((along + warp + (z - 105) * 0.085) * 0.85)
    return smoothstep(0.63, 0.95, band)


def fissure_variation(along, height):
    """Break the rhythm of the large rock folds with two independent scales."""
    drift = (2.55 * np.sin(.20 * along + .054 * height)
             + 1.85 * np.sin(.092 * along - .073 * height))
    strength = smoothstep(.24, .75, vnoise(along / 10.0, height / 23.0, seed=617))
    cleft = np.floor((along + .085 * (height - 105) + math.pi / .85) / (2 * math.pi / .85))
    end = 116.0 + 43.0 * vnoise(cleft, cleft * .47, seed=619)
    strength *= 1 - smoothstep(end - 5.0, end + 4.0, height)
    return drift, strength


def refine_cliff_rhythm(me, G, F, relief=None):
    """Fan out the fold spacing and let the weaker creases peter out."""
    p = np.empty((len(me.vertices), 3))
    me.vertices.foreach_get('co', p.ravel())
    x, y, z = p.T
    along, depth = cliff_coordinates(x, y)
    drift, strength = fissure_variation(along, z)
    cliff = upper_cliff(x, y, z) * smoothstep(5.0, 17.0, G.sample(F['D'], x, y))
    if relief is not None:
        cliff *= relief
    lateral = cliff * drift
    inward = 3.3 * cliff * (strength - .82) * cliff_fissures(x, y, z)
    p[:, 0] = x + .8 * lateral + .6 * inward
    p[:, 1] = y - .6 * lateral + .8 * inward
    me.vertices.foreach_set('co', p.ravel())
    me.update()
    return int(np.count_nonzero(cliff > .03))


def western_orchards(x, y):
    """Separated garden plots above the western approach to the viaduct."""
    west = 1 - smoothstep(.75, 1.15, np.hypot((x + 144) / 78, (y + 108) / 79))
    plots = np.maximum.reduce([
        1 - smoothstep(.68, 1.0, np.hypot((x - cx) / rx, (y - cy) / ry))
        for cx, cy, rx, ry in ((-158,-77,32,21), (-142,-114,29,16),
                               (-166,-147,32,18), (-116,-139,22,14))
    ])
    return west, plots


def fields(relief, kd2, focus):
    """Grids over FRAME from the dense relief (before the steps)."""
    G = Grid()
    me = relief.data
    co, tri, tp = mesh_arrays(me)
    H = raster_heights(G, co, tri)
    names = [m.name if m else '' for m in me.materials]
    mi = np.zeros(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get('material_index', mi)
    fmat = np.array([names[i] if names else '' for i in mi])[tp]
    lane = raster_mask(G, co, tri[np.char.startswith(fmat, 'Pietra')])
    # the stone material also covers plazas, the ground under the town and a few big patches on
    # the slopes (the pale blobs of v2): keep only the thin, path-like parts (morphological opening)
    pave = lane.copy()                   # the ground among the houses stays paved (v2 look)
    win = lambda m, r: _box1(_box1(m.astype(np.float64), r, 0), r, 1)
    wide = win(win(lane, 3) > 0.999, 3) > 1e-6
    lane = lane & ~(win(wide, 4) > 1e-6)
    sand = raster_mask(G, co, tri[np.char.startswith(fmat, 'Ghiaia')])
    # the relief's gravel material also runs along the whole coast skirt: sand only on the beaches
    sand &= np.hypot(G.X + 30.0, G.Y + 70.0) < 75.0
    land = ~np.isnan(H)
    Hf = np.where(land, H, -3.0)
    Hs = blur(Hf, 5.0)
    gy, gx = np.gradient(Hs, CELL)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    D = built_distance(G, kd2)
    lane &= D < 20.0                     # retain only source material close to town
    via_cigliano = np.minimum.reduce([seg_dist(G.X, G.Y, p) for p in RAVELLO_ROAD]) < 2.7
    hillside_steps = np.minimum.reduce([seg_dist(G.X, G.Y, p) for p in HILLSIDE_STEPS]) < 1.05
    walkable = land & (slope < 54.0) & (Hf > 4.0)
    local_road = via_cigliano & walkable
    local_steps = hillside_steps & walkable
    lane |= local_road | local_steps

    pave &= D < 5.0
    spine = spine_dist(G.X, G.Y)
    T = TERRACE
    gaps = smoothstep(*T['gaps'], fbm(G.X, G.Y, 70.0, 3, seed=5))
    s0, s1, s2, s3 = T['slope']
    band = smoothstep(s0, s1, slope) * (1 - smoothstep(s2, s3, slope))
    lane_b = np.clip(blur(lane.astype(float), 2.0) * 2.5, 0, 1)
    sand_b = np.clip(blur(sand.astype(float), 3.0) * 3.0, 0, 1)
    crag = upper_cliff(G.X, G.Y, Hf)
    west, gardens = western_orchards(G.X, G.Y)
    base = band * smoothstep(*T['clear'], D) * (1 - lane_b) * (1 - sand_b) * smoothstep(*T['z_from'], Hf) * gaps
    base *= (1 - 0.90 * crag) * (1 - 0.86 * west * (1 - gardens))
    w = blur(base * (1 - smoothstep(*T['zone'], spine)), 3.0)
    w = np.clip((w - 0.05) / 0.85, 0, 1) * land
    paint = blur(base * smoothstep(T['zone'][0] - 40, T['zone'][1], spine)
                 * (1 - smoothstep(*T['paint_zone'], spine)), 3.0) * land
    # near the town the steep faces right behind the houses are crags too (the photos: houses
    # built against the cliff foot), so the thresholds drop there
    nt = 1 - smoothstep(170.0, 260.0, spine)
    rock = (smoothstep(CRAG['slope'][0] - 6 * nt, CRAG['slope'][1] - 8 * nt, slope)
            * smoothstep(CRAG['clear'][0] - 4 * nt, CRAG['clear'][1] - 12 * nt, D) * land)
    rock = np.maximum(rock, 0.95 * crag * smoothstep(4.0, 14.0, D)) * land
    # ridges (convex) and gullies (concave) from the Laplacian of the smoothed heights
    lap = blur(np.gradient(gx, CELL, axis=1) + np.gradient(gy, CELL, axis=0), 6.0)
    return G, {'H': Hf, 'slope': slope, 'D': D, 'lane': lane | pave, 'sand': sand, 'w': w, 'paint': paint,
               'rock': rock, 'spine': spine, 'lap': lap, 'gx': gx, 'gy': gy, 'land': land,
               'ravello_road': local_road, 'hillside_steps': local_steps}


def _vertex_neighbours(me):
    ev = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get('vertices', ev)
    return ev.reshape(-1, 2)


def contours(co, tri, levels_of, keep_vertex):
    """Iso-height polylines of a triangle mesh: levels_of(lo, hi) gives the levels crossing a
    triangle's z range; only triangles whose three vertices pass keep_vertex. Returns a list of
    (level, (n, 3) array) chained polylines."""
    P = co[tri]
    ok = keep_vertex[tri].all(1)
    q = lambda p: (round(p[0] * 50), round(p[1] * 50))
    segs, ends = [], {}
    for ti in np.nonzero(ok)[0]:
        p = P[ti]
        for lvl in levels_of(p[:, 2].min(), p[:, 2].max()):
            pts = []
            for i in range(3):
                a, b = p[i], p[(i + 1) % 3]
                if (a[2] - lvl) * (b[2] - lvl) < 0:
                    pts.append(a + (b - a) * ((lvl - a[2]) / (b[2] - a[2])))
            if len(pts) == 2:
                k = len(segs)
                segs.append((lvl, pts[0], pts[1]))
                for e in (0, 1):
                    ends.setdefault((lvl,) + q(pts[e]), []).append((k, e))
    seen = np.zeros(len(segs), bool)

    def walk(k, e):
        out = []
        while True:
            lvl, a, b = segs[k]
            p = (a, b)[e]
            out.append(p)
            nxt = [x for x in ends.get((lvl,) + q(p), []) if x[0] != k and not seen[x[0]]]
            if not nxt:
                return out
            k, e0 = nxt[0]
            seen[k] = True
            e = 1 - e0
    lines = []
    for k in range(len(segs)):
        if seen[k]:
            continue
        seen[k] = True
        pts = list(reversed(walk(k, 0))) + walk(k, 1)[1:]
        if len(pts) >= 2:
            lines.append((segs[k][0], np.array(pts)))
    return lines


def remove_relief_fragments(me, mask=None):
    """Discard small, high chips disconnected by the terrace cuts and collapse."""
    from style import face_islands

    bm = bmesh.new()
    bm.from_mesh(me)
    loose = []
    for faces in face_islands(bm):
        if len(faces) > 48 or (mask is not None and not all(mask[f.index] for f in faces)):
            continue
        if min(v.co.z for f in faces for v in f.verts) > 150.0 and sum(f.calc_area() for f in faces) < 60:
            loose.extend(faces)
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='FACES')
        bm.to_mesh(me)
        me.update()
    bm.free()
    return len(loose)


def smooth_relief(me, G, F, mask=None):
    """Use continuous light across slopes while keeping terrace risers sharp."""
    count = len(me.polygons)
    normals = np.empty((count, 3))
    centres = np.empty((count, 3))
    me.polygons.foreach_get('normal', normals.ravel())
    me.polygons.foreach_get('center', centres.ravel())
    x, y, z = centres.T
    terrace = G.sample(F['w'], x, y)
    stone_riser = (terrace > 0.35) & (normals[:, 2] < 0.81)
    smooth = ((z > 6.0) & ~stone_riser) | ((z > 1.0) & (normals[:, 2] > .88))
    if mask is not None:
        smooth &= mask
    me.polygons.foreach_set('use_smooth', smooth)


def remesh(relief, kd2, focus, log=print):
    """Stepped terraces, sculpted crags, decimation (see the module doc). Returns (grid, fields, report)."""
    G, F = fields(relief, kd2, focus)
    me = relief.data
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    w = G.sample(F['w'], co[:, 0], co[:, 1])
    # Round nearby contour lines and smooth the broad, distant ridges in height.
    # Keep built ground and the waterline anchored.
    ev = _vertex_neighbours(me)
    x, y, h = co.T
    distant = (smoothstep(210.0, 470.0, G.sample(F['spine'], x, y))
               * smoothstep(20.0, 65.0, h)
               * smoothstep(12.0, 38.0, G.sample(F['D'], x, y)))
    smoothing = np.maximum(0.6 * np.clip(w * 1.5, 0, 1), 0.31 * distant)
    for _ in range(TERRACE['smooth']):
        acc = np.zeros(len(co))
        n = np.zeros(len(co))
        np.add.at(acc, ev[:, 0], co[ev[:, 1], 2])
        np.add.at(acc, ev[:, 1], co[ev[:, 0], 2])
        np.add.at(n, ev[:, 0], 1)
        np.add.at(n, ev[:, 1], 1)
        co[:, 2] += smoothing * (acc / np.maximum(n, 1) - co[:, 2])
    me.vertices.foreach_set('co', co.ravel())
    me.update()
    # 1b. hedge rows of the lemon groves: iso-lines in the middle-outer part of each tread
    me.calc_loop_triangles()
    tri0 = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get('vertices', tri0)
    dz, r_ = TERRACE['dz'], TERRACE['riser']
    hf = TERRACE['hedge_at']

    def hedge_levels(lo, hi):
        return [dz * (m + hf * (1 - r_)) for m in range(int(math.floor(lo / dz)), int(math.ceil(hi / dz)) + 1)
                if lo < dz * (m + hf * (1 - r_)) < hi]
    F['hedges'] = contours(co, tri0.reshape(-1, 3), hedge_levels, w > 0.75)
    # 2. slice along the staircase breakpoints, zone faces only (bands swept bottom-up); the
    #    limestone near the town gets its own, taller staircase: cliff bands with ledges
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    zr = lambda f: (min(v.co.z for v in f.verts), max(v.co.z for v in f.verts))
    def w_terr(c):
        return G.sample(F['w'], c[:, 0], c[:, 1])

    def w_rock(c):
        return (G.sample(F['rock'], c[:, 0], c[:, 1]) * (1 - G.sample(F['w'], c[:, 0], c[:, 1]))
                * (G.sample(F['spine'], c[:, 0], c[:, 1]) < LEDGE['within']))

    def slice_zone(weight_fn, levels_fn):
        bm.verts.ensure_lookup_table()
        bm.verts.index_update()
        weight = weight_fn(np.array([v.co[:] for v in bm.verts]))
        zone = [f for f in bm.faces if max(weight[v.index] for v in f.verts) > 0.01]
        zone.sort(key=lambda f: zr(f)[0])
        if not zone:
            return 0, 0, 0
        levels = levels_fn(min(zr(f)[0] for f in zone), max(zr(f)[1] for f in zone))
        active, idx, cuts = [], 0, 0
        for L in levels:
            while idx < len(zone) and zr(zone[idx])[0] < L:
                active.append(zone[idx])
                idx += 1
            active = [f for f in active if f.is_valid and zr(f)[1] > L]
            if not active:
                continue
            edges = list({e for f in active for e in f.edges})
            verts = list({v for f in active for v in f.verts})
            res = bmesh.ops.bisect_plane(bm, geom=active + edges + verts, dist=1e-4,
                                         plane_co=(0, 0, L), plane_no=(0, 0, 1))
            cuts += len(res['geom_cut'])
            active = [g for g in res['geom'] if isinstance(g, bmesh.types.BMFace) and zr(g)[1] > L + 1e-5]
        return len(zone), len(levels), cuts
    zone_n, n_levels, cuts = slice_zone(w_terr, breakpoints)
    ledge_n, n_ledge_levels, ledge_cuts = slice_zone(
        w_rock, lambda a, b: breakpoints(a, b, LEDGE['dz'], LEDGE['riser'], LEDGE['round']))
    levels = range(n_levels)
    zone = range(zone_n)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    # 3. crags: subdivide the steep faces once, so the ribs have vertices
    bm.verts.ensure_lookup_table()
    pc = np.array([v.co[:] for v in bm.verts])
    rock_v = G.sample(F['rock'], pc[:, 0], pc[:, 1]) * (G.sample(F['spine'], pc[:, 0], pc[:, 1]) < 360.0)
    steep_edges = [e for e in bm.edges if rock_v[e.verts[0].index] > 0.15 and rock_v[e.verts[1].index] > 0.15]
    if steep_edges:
        bmesh.ops.subdivide_edges(bm, edges=steep_edges, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    x, y, h = co[:, 0], co[:, 1], co[:, 2]
    # 4. the steps: z' = h + w (S(h) - h); the original height stays as an attribute, so the
    #    albedo knows where on a tread a texel lies (lemon rows) and where the painted tiers run
    w = G.sample(F['w'], x, y)
    z = h + w * (staircase(h) - h)
    ql = G.sample(F['rock'], x, y) * (1 - w) * smoothstep(LEDGE['within'], LEDGE['within'] - 40.0, G.sample(F['spine'], x, y))
    cliff = upper_cliff(x, y, h) * smoothstep(4.0, 14.0, G.sample(F['D'], x, y))
    z += 0.37 * ql * (1 - 0.90 * cliff) * (staircase(h, LEDGE['dz'], LEDGE['riser'], LEDGE['round']) - h)
    ha = me.attributes.new('hills_h', 'FLOAT', 'POINT')
    ha.data.foreach_set('value', h.astype(np.float32))
    # 5. the crags: out along the downhill normal by a vertically stretched noise
    q = G.sample(F['rock'], x, y) * (1 - w) * (1 - smoothstep(230.0, 450.0, G.sample(F['spine'], x, y)))
    gx, gy = G.sample(F['gx'], x, y), G.sample(F['gy'], x, y)
    gl = np.maximum(np.hypot(gx, gy), 1e-6)
    sxy, sz = CRAG['scale']
    rib = fbm(x / sxy, y / sxy, 1.0, 2, seed=11, z=h / (3.0 * sz)) - 0.5
    blk = vnoise(x / 23.0, y / 23.0, h / 17.0, seed=3) - 0.5
    d = q * CRAG['amp'] * (rib * 2.1 + blk * 0.45)
    x2 = x - gx / gl * d
    y2 = y - gy / gl * d
    _, depth = cliff_coordinates(x, y)
    # Compress the incline across the face while preserving its outer tie-ins.
    step = -0.59 * depth * cliff + 2.65 * cliff * cliff_fissures(x, y, h)
    co = np.column_stack([x2 + 0.60 * step, y2 + 0.80 * step, z])
    me.vertices.foreach_set('co', co.ravel())
    me.update()
    n_before = len(me.polygons)
    # 6. decimate in two passes, so the far slopes keep their share: QEM alone spends nearly every
    #    triangle on the sharp steps. Pass 1: only the far region (the near one is held by a
    #    huge vertex-group weight) down to FAR_TRIS; pass 2: the near region with a keep weight.
    def keep_weights(me_):
        c = np.empty(len(me_.vertices) * 3)
        me_.vertices.foreach_get('co', c)
        c = c.reshape(-1, 3)
        xx, yy = c[:, 0], c[:, 1]
        D_ = G.sample(F['D'], xx, yy)
        sp_ = G.sample(F['spine'], xx, yy)
        w_ = G.sample(F['w'], xx, yy)
        q_ = G.sample(F['rock'], xx, yy)
        near_ = sp_ < NEAR_R
        kn = np.maximum.reduce([1.0 - smoothstep(4.0, 16.0, D_), 0.85 * np.clip(w_ * 1.3, 0, 1), 0.45 * q_,
                                0.5 * (1 - smoothstep(60.0, NEAR_R, sp_)), np.full(len(xx), 0.12)])
        kn = np.minimum(kn, 0.95)          # weight 1.0 locks a vertex in Blender's collapse
        kf = np.maximum.reduce([0.5 * (1 - smoothstep(NEAR_R, 520.0, sp_)), 0.5 * q_,
                                1.0 - smoothstep(4.0, 16.0, D_), np.full(len(xx), 0.1)])
        kf = np.minimum(kf, 0.95)
        return near_, kn, kf

    def decimate(me_target, weights, factor, ratio):
        vg = relief.vertex_groups.new(name='hills_keep')
        for i, k in enumerate(weights):
            if k > 0.001:
                vg.add([i], float(k), 'REPLACE')
        mod = relief.modifiers.new('Decimate', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = min(1.0, ratio)
        mod_ratio = mod.ratio
        mod.use_collapse_triangulate = True
        mod.vertex_group = vg.name
        mod.vertex_group_factor = factor
        mod.invert_vertex_group = True
        relief.data.update()
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        dg.update()
        new = bpy.data.meshes.new_from_object(relief.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        relief.modifiers.clear()
        relief.vertex_groups.clear()
        old = relief.data
        relief.data = new
        bpy.data.meshes.remove(old)
        log('decimate pass', {'ratio': round(mod_ratio, 4), 'factor': factor, 'triangles': len(relief.data.polygons)})
        return relief.data

    near, kn, kf = keep_weights(me)
    lt = np.empty(len(me.polygons) * 3, dtype=np.int64)
    me.polygons.foreach_get('vertices', lt)
    n_near = int(near[lt.reshape(-1, 3)].any(1).sum())
    me = decimate(me, np.where(near, 1.0, kf), 40.0, (n_near + FAR_TRIS) / n_before)
    near, kn, kf = keep_weights(me)
    me = decimate(me, np.where(near, kn, 1.0), KEEP_FACTOR, RELIEF_TRIS / len(me.polygons))
    me = relief.data
    fragments = remove_relief_fragments(me)
    refine_cliff_rhythm(me, G, F)
    # 7. no colour: alpha 0 = "relief, colour from the albedo atlas"
    for a in [a.name for a in me.color_attributes]:
        me.color_attributes.remove(me.color_attributes[a])
    white = np.zeros((len(me.loops), 4), np.float32)
    white[:, :3] = 1.0
    me.color_attributes.new('albedo', 'BYTE_COLOR', 'CORNER').data.foreach_set('color', white.ravel())
    me.color_attributes.new('Pigmento', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', white.ravel())
    smooth_relief(me, G, F)
    co2, tri2, _ = mesh_arrays(me)
    cen = co2[tri2].mean(1)
    spd = G.sample(F['spine'], cen[:, 0], cen[:, 1])
    bands = {f'<{b}': int(((spd >= a) & (spd < b)).sum()) for a, b in ((0, 150), (150, 250), (250, 400), (400, 1e9))}
    rep = {'bands': bands, 'levels': len(levels), 'cut_vertices': cuts, 'ledge_faces': ledge_n,
           'ledge_levels': n_ledge_levels, 'before_decimate': n_before,
           'triangles': len(me.polygons), 'detached_faces_removed': fragments,
           'steep_edges_subdivided': len(steep_edges),
           'dz': TERRACE['dz'], 'zone_faces': len(zone)}
    log('hills relief', rep)
    return G, F, rep


# --- 2. plants -----------------------------------------------------------------------------

def puff(cx, cy, cz, r, h, ang, n=6, two_rings=False):
    """Low clay puff. Returns (verts, faces, t) with t = 0..1 height for the colour shade."""
    v, t = [(cx, cy, cz - 0.25 * h)], [0.0]
    rings = [(0.42, 1.0)] if not two_rings else [(0.30, 1.0), (0.72, 0.72)]
    for k, (hz, rs) in enumerate(rings):
        off = ang + (math.pi / n if k % 2 else 0.0)
        for i in range(n):
            a = off + 2 * math.pi * i / n
            v.append((cx + r * rs * math.cos(a), cy + r * rs * math.sin(a), cz + hz * h))
            t.append(hz)
    v.append((cx, cy, cz + h))
    t.append(1.0)
    f = []
    for i in range(n):
        f.append((0, 1 + (i + 1) % n, 1 + i))
    for k in range(len(rings) - 1):
        a0, a1 = 1 + k * n, 1 + (k + 1) * n
        for i in range(n):
            j = (i + 1) % n
            f.append((a0 + i, a0 + j, a1 + i))
            f.append((a0 + j, a1 + j, a1 + i))
    top = len(v) - 1
    a0 = 1 + (len(rings) - 1) * n
    for i in range(n):
        f.append((a0 + i, a0 + (i + 1) % n, top))
    return v, f, t


def spindle(cx, cy, cz, r, h, ang, n=5):
    """Cypress: a tall rounded spindle (rings at 18 % and 55 %, apex)."""
    v, t = [(cx, cy, cz - 0.4)], [0.0]
    for hz, rs in ((0.18, 1.0), (0.55, 0.78)):
        for i in range(n):
            a = ang + 2 * math.pi * i / n + (0.3 if hz > 0.3 else 0)
            v.append((cx + r * rs * math.cos(a), cy + r * rs * math.sin(a), cz + hz * h))
            t.append(hz)
    v.append((cx, cy, cz + h))
    t.append(1.0)
    f = [(0, 1 + (i + 1) % n, 1 + i) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n
        f += [(1 + i, 1 + j, 1 + n + i), (1 + j, 1 + n + j, 1 + n + i)]
    f += [(1 + n + i, 1 + n + (i + 1) % n, 2 * n + 1) for i in range(n)]
    return v, f, t


def umbrella_pine(cx, cy, cz, r, h, ang):
    """Umbrella pine: a short 3-sided trunk and a wide flat canopy (6-sided)."""
    v, f, t = [], [], []
    tr = 0.45
    for i in range(3):
        a = ang + 2 * math.pi * i / 3
        v.append((cx + tr * math.cos(a), cy + tr * math.sin(a), cz - 0.5))
        t.append(-1.0)
    for i in range(3):
        a = ang + 2 * math.pi * i / 3
        v.append((cx + tr * 0.7 * math.cos(a), cy + tr * 0.7 * math.sin(a), cz + h * 0.72))
        t.append(-1.0)
    for i in range(3):
        j = (i + 1) % 3
        f += [(i, j, 3 + i), (j, 3 + j, 3 + i)]
    k = len(v)
    pv, pf, pt = puff(cx, cy, cz + h * 0.68, r, h * 0.42, ang, n=7)
    v += pv
    t += pt
    f += [tuple(k + i for i in fa) for fa in pf]
    return v, f, t


def slab(cx, cy, cz, ux, uy, a, b, th):
    """Pergola net: a thin flat box a x b, long axis (ux, uy), 10 triangles (no bottom)."""
    vx, vy = -uy, ux
    v = []
    for zz in (cz, cz + th):
        for sa, sb in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            v.append((cx + sa * a / 2 * ux + sb * b / 2 * vx, cy + sa * a / 2 * uy + sb * b / 2 * vy, zz))
    f = [(4, 5, 6), (4, 6, 7)]
    for i in range(4):
        j = (i + 1) % 4
        f += [(i, j, 4 + j), (i, 4 + j, 4 + i)]
    return v, f, [0.6] * 4 + [1.0] * 4


def plants(relief, kd2, G, F, budget, log=print):
    """Structured vegetation over the final relief (see the module doc). Returns the object,
    the plant records (for the albedo's contact shadows) and a report."""
    me = relief.data
    co, tri, _ = mesh_arrays(me)
    bvh = BVHTree.FromPolygons(co.tolist(), tri.tolist())
    down = Vector((0, 0, -1))

    def ground(x, y):
        hit = bvh.ray_cast(Vector((x, y, 2000.0)), down)
        return hit[0].z if hit[0] is not None else None

    rng = random.Random(2311)
    fruit_rng = random.Random(9421)
    nrng = np.random.default_rng(2311)
    X, Y = G.X, G.Y
    slope, D, w, rock, lap = F['slope'], F['D'], F['w'], F['rock'], F['lap']
    land, H, spine = F['land'], F['H'], F['spine']
    x0, y0, x1, y1 = FRAME
    inner = ((X > x0 + 12) & (X < x1 - 12) & (Y > y0 + 12) & (Y < y1 - 12) & land & (H > 1.5))
    lane_b = blur(F['lane'].astype(float), 2.5) > 0.08
    clear = smoothstep(5.0, 12.0, D) * (~lane_b) * (1 - smoothstep(0.3, 0.6, F['sand'].astype(float)))
    patch = fbm(X, Y, 55.0, 3, seed=21)          # belts and quiet areas
    patch2 = fbm(X, Y, 18.0, 2, seed=22)
    # densities per m2
    steep = smoothstep(26.0, 38.0, slope) * (1 - smoothstep(60.0, 68.0, slope))
    gully = smoothstep(0.0, 0.02, lap)            # concave: macchia collects in gullies
    ridge = smoothstep(0.0, 0.025, -lap)
    dm = (steep * (0.55 + 0.45 * gully) * smoothstep(0.38, 0.58, patch + 0.12 * gully)
          + 0.35 * rock * smoothstep(0.55, 0.7, patch2))          # tufts on the crags
    dm *= (1 - np.clip(w * 1.6, 0, 1)) * clear * inner
    do = (smoothstep(8.0, 14.0, slope) * (1 - smoothstep(26.0, 34.0, slope)) * smoothstep(40.0, 80.0, H)
          * smoothstep(0.45, 0.6, fbm(X, Y, 40.0, 2, seed=31)) * (1 - np.clip(w * 1.6, 0, 1)) * clear * inner)
    F['mac'], F['olive'] = dm, do
    near_far = 1.0 - 0.55 * smoothstep(250.0, 650.0, spine)   # fewer pieces far away (bigger ones)
    stats = {}
    recs = []          # (kind, x, y, z, r, h, colour index...)

    def sample_points(dens, spacing, cap):
        """Jittered-grid sampling: one candidate per spacing cell, kept with p = dens * spacing^2."""
        pts = []
        step = spacing
        gx_ = np.arange(x0 + step / 2, x1, step)
        gy_ = np.arange(y0 + step / 2, y1, step)
        PX, PY = np.meshgrid(gx_, gy_)
        PX = PX + nrng.uniform(-0.45, 0.45, PX.shape) * step
        PY = PY + nrng.uniform(-0.45, 0.45, PY.shape) * step
        dd = G.sample(dens, PX, PY) * G.sample(near_far, PX, PY)
        keep = nrng.uniform(0, 1, PX.shape) < np.clip(dd, 0, 1)
        sel = np.column_stack([PX[keep], PY[keep]])
        nrng.shuffle(sel)
        return sel[:cap]

    # --- lemon groves: rows along the treads of the real terraces ---
    T = TERRACE
    verts, faces, cols = [], [], []

    def add(pv, pf, pt, base, kind, x, y, z, r, hh, light=1.0):
        k = len(verts)
        verts.extend(pv)
        faces.extend(tuple(k + i for i in f) for f in pf)
        for tt in pt:
            if tt < 0:                       # trunk
                cols.append(lin(PLANT['trunk']) * (0.8 + 0.2 * light))
                continue
            shade = (0.66 + 0.5 * tt ** 0.8) * light
            cols.append(np.clip(base * shade, 0, 1))
        recs.append((kind, x, y, z, r, hh))
        stats[kind] = stats.get(kind, 0) + 1

    def add_lemon(pv, pf, color):
        # Seat a small fruit in the centre of a visible canopy triangle.
        # The four fruit faces carry their own colour, independent of the foliage.
        a, b, c = (Vector(pv[i]) for i in pf[fruit_rng.choice((7, 8, 11, 12))])
        normal = (b - a).cross(c - a).normalized()
        center = (a + b + c) / 3
        radius = fruit_rng.uniform(0.16, 0.24)
        u = (b - a).normalized()
        v = normal.cross(u)
        base = center - 0.25 * radius * normal
        k = len(verts)
        for i in range(3):
            angle = 2 * math.pi * i / 3
            verts.append(base + radius * (math.cos(angle) * u + math.sin(angle) * v))
        verts.append(center + 1.15 * radius * normal)
        faces.extend([(k, k + 2, k + 1), (k, k + 1, k + 3),
                      (k + 1, k + 2, k + 3), (k + 2, k, k + 3)])
        cols.extend([color * 0.77, color * 0.88, color * 0.93, color])
        stats['fruit'] = stats.get('fruit', 0) + 1

    used = 0
    dz = T['dz']
    r_, q_ = T['riser'], T['round']
    # lemon groves: rows of rounded clay trees along the hedge lines (the middle-outer part of
    # each tread), 3.5 m apart, in grove patches; nearest rows first
    grove = smoothstep(0.22, 0.34, fbm(X, Y, 38.0, 2, seed=41))
    hedge_budget = budget * PLANT_SHARE['hedge']
    lc = [lin(c) for c in PLANT['lemon_leaf']]
    lemon = lin(PLANT['lemon'])
    lines = sorted(F.get('hedges', []), key=lambda l: float(np.min(spine_dist(l[1][:, 0], l[1][:, 1]))))
    for lvl, pts in lines:
        if used >= hedge_budget:
            break
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts[:, :2], axis=0), axis=1))])
        if L[-1] < 6.0:
            continue
        western, _ = western_orchards(float(np.mean(pts[:, 0])), float(np.mean(pts[:, 1])))
        ss = np.arange(rng.uniform(0.8, 2.6), L[-1] - 0.8, 5.0 if western > .32 else 3.35)
        px, py = np.interp(ss, L, pts[:, 0]), np.interp(ss, L, pts[:, 1])
        west, blocks = western_orchards(px, py)
        on = ((G.sample(grove, px, py) > 0.5) & (G.sample(clear, px, py) > 0.9)
              & (G.sample(w, px, py) > np.where(west > .5, .59, .79))
              & ((west < .5) | (blocks > .70)))
        for x, y, o in zip(px, py, on):
            if not o or used >= hedge_budget:
                continue
            x, y = float(x) + rng.uniform(-0.3, 0.3), float(y) + rng.uniform(-0.3, 0.3)
            z = ground(x, y)
            if z is None:
                continue
            scale = 1.22 if western_orchards(x, y)[0] > .5 else 1.0
            rr = scale * rng.uniform(1.7, 2.05)
            hh = scale * rng.uniform(3.3, 4.0)
            base = lc[rng.randrange(len(lc))] * rng.uniform(0.92, 1.06)
            pv, pf, pt = puff(x, y, z + 0.1, rr, hh, rng.uniform(0, 6.3), n=5, two_rings=True)
            add(pv, pf, pt, base, 'lemon', x, y, z, rr, hh)
            used += len(pf)
            if spine_dist(x, y) < 135.0 and used + 4 <= hedge_budget and fruit_rng.random() < 0.7:
                add_lemon(pv, pf, lemon)
                used += 4
    # Pergola roofs on four wooden posts along selected terrace treads.
    perg = sample_points(np.clip(w * 1.3 - 0.4, 0, 1) * clear * inner * smoothstep(0.66, 0.72, fbm(X, Y, 45.0, 2, seed=43)), 11.0, 14)
    for (x, y) in perg:
        if used + 50 > hedge_budget + budget * 0.02:
            break
        z = ground(x, y)
        if z is None:
            continue
        ph = ((z - dz * (1 - r_) / 2) / dz) % 1.0
        if ph > 0.02:
            continue
        gx_, gy_ = float(G.sample(F['gx'], x, y)), float(G.sample(F['gy'], x, y))
        gl = math.hypot(gx_, gy_) or 1
        ux, uy = -gy_ / gl, gx_ / gl            # along the contour
        a = rng.uniform(7.0, 12.0)
        tread = dz * (1 - r_) / max(math.tan(math.radians(float(G.sample(slope, x, y)))), 0.3)
        b = min(max(tread * 0.7, 2.2), 4.5)
        zc = z + 2.2
        pv, pf, pt = slab(x, y, zc, ux, uy, a, b, 0.28)
        legs = []
        for vx, vy, _ in pv[:4]:
            lx, ly = x + 0.93 * (vx - x), y + 0.93 * (vy - y)
            base = ground(lx, ly)
            if base is None or not 0.55 < zc - base < 4.4:
                break
            legs.append((lx, ly, base))
        if len(legs) != 4:
            continue
        for lx, ly, base in legs:
            v, f, t = slab(lx, ly, base - 0.12, ux, uy, 0.28, 0.28, zc - base + 0.20)
            k = len(pv)
            pv.extend(v)
            pf.extend(tuple(k + i for i in face) for face in f)
            pt.extend([-1.0] * len(t))
        add(pv, pf, pt, lin(PLANT['pergola']), 'pergola', x, y, z, max(a, b) / 2, 2.8)
        used += len(pf)
    # macchia: clumps of 1-3 overlapping puffs, bigger far away
    mac_pts = sample_points(dm, 6.5, 6000)
    mac_budget = used + budget * PLANT_SHARE['macchia']
    for (x, y) in mac_pts:
        if used >= mac_budget:
            break
        z = ground(x, y)
        if z is None:
            continue
        far = float(G.sample(spine, x, y))
        sc = 1.0 + 0.6 * smoothstep(200.0, 600.0, far)
        n_p = rng.choice((1, 1, 2, 2, 3))
        base = lin(rng.choice(PLANT['macchia'])) * rng.uniform(0.88, 1.08)
        for k in range(n_p):
            px = x + (rng.uniform(-2.2, 2.2) if k else 0) * sc
            py = y + (rng.uniform(-2.2, 2.2) if k else 0) * sc
            pz = ground(px, py)
            if pz is None:
                continue
            rr = rng.uniform(2.8, 4.8) * sc * (1.0 if k == 0 else 0.75)
            hh = rr * rng.uniform(0.95, 1.25)
            near = far < 260.0
            pv, pf, pt = puff(px, py, pz, rr, hh, rng.uniform(0, 6.3), n=5 if near else 6, two_rings=near)
            add(pv, pf, pt, base * rng.uniform(0.95, 1.05), 'macchia', px, py, pz, rr, hh)
            used += len(pf)
    # olive patches: smaller, grey-green, loose rows
    ol_pts = sample_points(do, 7.0, 900)
    for (x, y) in ol_pts:
        if used >= mac_budget + budget * PLANT_SHARE['olive']:
            break
        z = ground(x, y)
        if z is None:
            continue
        rr = rng.uniform(1.8, 2.6)
        hh = rr * rng.uniform(1.0, 1.25)
        base = lin(rng.choice(PLANT['olive'])) * rng.uniform(0.93, 1.06)
        pv, pf, pt = puff(x, y, z, rr, hh, rng.uniform(0, 6.3), n=5)
        add(pv, pf, pt, base, 'olive', x, y, z, rr, hh)
        used += len(pf)
    # cypress: beside houses and lanes near the town, and along ridges
    dc = ((smoothstep(5.0, 8.0, D) * (1 - smoothstep(14.0, 30.0, D)) * 0.09
           + ridge * smoothstep(20.0, 45.0, slope) * 0.02)
          * (1 - smoothstep(300.0, 420.0, spine)) * inner * (1 - np.clip(w * 2, 0, 1) * 0.6))
    dc *= (H > 9.0) * (1 - F['sand'])          # never on the beaches or the shore works
    cy_pts = sample_points(dc, 9.0, 420)
    for (x, y) in cy_pts:
        if used >= budget * 0.93:
            break
        z = ground(x, y)
        if z is None:
            continue
        hh = rng.uniform(9.0, 14.0)
        rr = hh * rng.uniform(0.13, 0.16)
        pv, pf, pt = spindle(x, y, z, rr, hh, rng.uniform(0, 6.3))
        add(pv, pf, pt, lin(PLANT['cypress']) * rng.uniform(0.9, 1.1), 'cypress', x, y, z, rr, hh)
        used += len(pf)
    # umbrella pines: ridges and headlands, a few
    dp = ridge * smoothstep(10.0, 25.0, slope) * (1 - smoothstep(42.0, 52.0, slope)) * 0.012 * inner \
        * smoothstep(20.0, 40.0, D) * (1 - smoothstep(380.0, 520.0, spine))
    pi_pts = sample_points(dp, 14.0, 40)
    for (x, y) in pi_pts:
        if used >= budget * 0.97:
            break
        z = ground(x, y)
        if z is None:
            continue
        rr = rng.uniform(4.5, 6.0)
        hh = rng.uniform(9.0, 12.0)
        base = lin(rng.choice(PLANT['pine']))
        pv, pf, pt = umbrella_pine(x, y, z, rr, hh, rng.uniform(0, 6.3))
        add(pv, pf, pt, base, 'pine', x, y, z, rr, hh)
        used += len(pf)
    # boulders along the rocky coast (not on the beaches, not near the town's shore works)
    coast = (H > -0.8) & (H < 2.4) & (slope > 16.0) & (D > 14.0) & (~F['sand']) & inner
    bo_pts = sample_points(coast.astype(float) * 0.09, 4.0, 400)
    for (x, y) in bo_pts:
        if used + 8 > budget:
            break
        z = ground(x, y)
        if z is None:
            continue
        rr = rng.uniform(1.2, 2.8)
        hh = rr * rng.uniform(0.6, 0.9)
        base = lin(rng.choice(PLANT['boulder']))
        pv, pf, pt = puff(x, y, z - 0.3, rr, hh, rng.uniform(0, 6.3), n=4)
        add(pv, pf, pt, base, 'boulder', x, y, z, rr, hh)
        used += len(pf)

    mesh = bpy.data.meshes.new('Macchia, limoni e pini')
    mesh.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    mesh.update()
    lv = np.empty(len(mesh.loops), dtype=np.int64)
    mesh.loops.foreach_get('vertex_index', lv)
    c4 = np.ones((len(mesh.loops), 4), np.float32)
    c4[:, :3] = np.clip(np.array(cols)[lv], 0, 1)
    mesh.color_attributes.new('Pigmento', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', c4.ravel())
    mesh.color_attributes.new('albedo', 'BYTE_COLOR', 'CORNER').data.foreach_set('color', c4.ravel())
    mesh.materials.append(bpy.data.materials['Calce e colori del borgo'])
    for p in mesh.polygons:
        p.use_smooth = False
    o = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.scene.collection.objects.link(o)
    o['style_final'] = True
    rep = {'pieces': stats, 'triangles': len(faces), 'budget': budget}
    log('hills plants', rep)
    return o, np.array([(KINDS.index(k), x, y, z, r, h)
                        for k, x, y, z, r, h in recs], dtype=np.float32), rep


KINDS = ['lemon', 'pergola', 'macchia', 'olive', 'cypress', 'pine', 'boulder', 'hedge']


def save_fields(path, G, F, plant_recs):
    np.savez_compressed(
        path, frame=np.array(FRAME, np.float32), cell=np.float32(G.cell),
        **{k: F[k].astype(np.float16 if k not in ('H',) else np.float32)
           for k in ('H', 'slope', 'D', 'w', 'paint', 'rock', 'spine', 'lap', 'gx', 'gy', 'mac', 'olive')},
        lane=F['lane'], sand=F['sand'], ravello_road=F['ravello_road'],
        hillside_steps=F['hillside_steps'], plants=plant_recs)


# --- 4. the albedo atlas ---------------------------------------------------------------------

def load_fields(path):
    d = np.load(path)
    G = Grid(tuple(float(v) for v in d['frame']), float(d['cell']))
    F = {k: d[k].astype(np.float32) for k in d.files if k not in ('frame', 'cell', 'plants')}
    F['lane'] = d['lane'].astype(np.float32)
    F['sand'] = d['sand'].astype(np.float32)
    return G, F, d['plants']


def plant_shadow(G, recs):
    """Soft contact shadow / darker ground under the plants (0 = none, 1 = deep), 1 m grid."""
    S = np.zeros((G.ny, G.nx), np.float32)
    for kind, x, y, z, r, h in recs:
        if int(kind) == 7:               # hedge runs: the painted rows carry their shade
            continue
        if int(kind) in (1, 6):          # pergola nets and boulders: own rule / none
            rr = r * (0.9 if int(kind) == 1 else 0.6)
        else:
            rr = r * 1.15
        i0, i1 = int((x - rr - G.x0) / G.cell), int((x + rr - G.x0) / G.cell) + 1
        j0, j1 = int((y - rr - G.y0) / G.cell), int((y + rr - G.y0) / G.cell) + 1
        i0, j0 = max(i0, 0), max(j0, 0)
        i1, j1 = min(i1, G.nx), min(j1, G.ny)
        if i1 <= i0 or j1 <= j0:
            continue
        dx = G.xs[i0:i1][None, :] - x
        dy = G.ys[j0:j1][:, None] - y
        d = np.sqrt(dx * dx + dy * dy) / rr
        S[j0:j1, i0:i1] = np.maximum(S[j0:j1, i0:i1], np.clip(1.15 - d, 0, 1) ** 0.7)
    return blur(S, 1.2)


def worley(x, y, cell, seed=0):
    """Distance to the nearest jittered point (cells of `cell` metres), in cells; and a hash
    of that point (0..1) for per-blob variation."""
    gx, gy = x / cell, y / cell
    ix, iy = np.floor(gx).astype(np.int64), np.floor(gy).astype(np.int64)
    best = np.full(gx.shape, 9.0)
    hid = np.zeros(gx.shape)
    ox = np.zeros(gx.shape)
    oy = np.zeros(gx.shape)
    z0 = np.zeros_like(ix)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            cx, cy = ix + dx, iy + dy
            px = cx + 0.15 + 0.7 * _hash(cx, cy, z0, seed)
            py = cy + 0.15 + 0.7 * _hash(cx, cy, z0, seed + 1)
            d = np.hypot(gx - px, gy - py)
            m = d < best
            best = np.where(m, d, best)
            hid = np.where(m, _hash(cx, cy, z0, seed + 2), hid)
            ox = np.where(m, gx - px, ox)
            oy = np.where(m, gy - py, oy)
    return best, hid, ox, oy


def mix(a, b, t):
    t = np.asarray(t)[..., None]
    return a * (1 - t) + b * t


def albedo(P, N, Hh, G, F, recs, focus):
    """Linear RGB albedo per texel: P world positions (n, 3), N unit flat normals (n, 3),
    Hh original (pre-step) heights (n,)."""
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    nz = np.clip(N[:, 2], 0, 1)
    sl_true = np.degrees(np.arccos(nz))                 # the actual facet (steps, crag facets)
    smp = lambda k: G.sample(F[k], x, y)
    sl = smp('slope')                                    # smooth slope: colour decisions
    w, paint, rock_f = smp('w'), smp('paint'), smp('rock')
    D, spine = smp('D'), smp('spine')
    lane, sand = smp('lane'), smp('sand')
    mac_d, olive_d = smp('mac'), smp('olive')
    gx, gy = smp('gx'), smp('gy')
    S = G.sample(plant_shadow(G, recs), x, y)
    T = TERRACE
    n1 = fbm(x, y, 45.0, 3, seed=101)
    n2 = fbm(x, y, 9.0, 2, seed=102)
    n3 = fbm(x, y, 2.5, 2, seed=103)
    sunny = np.clip(-(N[:, 0] * SUN_XY[0] + N[:, 1] * SUN_XY[1]), 0, 1)
    # 1. ground: sage-olive patches, drier on sunny gentle ground, darker under the macchia
    g = [lin(c) for c in GROUND['grass']]
    col = mix(g[0], g[1], np.clip(n1 * 2.2 - 0.6, 0, 1))
    col = mix(col, g[2], 0.35 * smoothstep(0.55, 0.8, n2))
    dry = smoothstep(0.55, 0.75, n1) * (1 - smoothstep(18.0, 32.0, sl)) * (0.4 + 0.6 * sunny)
    col = mix(col, lin(GROUND['dry']), 0.3 * dry)
    grass = fbm(x * 1.7, y, 1.15, 2, seed=104)
    col = mix(col, lin(GROUND['dry']), 0.22 * dry * smoothstep(0.56, 0.77, grass))
    col *= (0.93 + 0.14 * n3)[:, None]
    # 2. macchia canopy painted between the 3D puffs: blobs (worley) where the belts are
    f1, hid, ox, oy = worley(x, y, 5.0, seed=201)
    belt = np.clip(mac_d * 2.2, 0, 1)
    rad = 0.5 + 0.25 * belt                               # blobs grow and merge in the belt cores
    blob = 1 - smoothstep(rad - 0.06, rad + 0.04, f1)
    canopy = belt * blob
    mc = [lin(c) for c in PLANT['macchia']]
    lit = np.clip((ox * SUN_XY[0] + oy * SUN_XY[1]) / np.maximum(rad, 0.3), -1, 1)   # sun side of the puff
    ccol = mix(mc[0], mc[2], hid) * (0.72 + 0.22 * (1 - np.clip(f1 / rad, 0, 1)) + 0.16 * lit)[:, None]
    col = mix(col, lin(GROUND['macchia']), 0.6 * smoothstep(0.1, 0.4, belt))
    col = mix(col, ccol, canopy)
    # olive patches: grey-green dots in loose rows
    f2, hid2, _, _ = worley(x, y, 7.0, seed=203)
    od = np.clip(olive_d * 2.2, 0, 1) * (1 - smoothstep(0.32, 0.42, f2))
    oc = [lin(c) for c in PLANT['olive']]
    col = mix(col, mix(oc[0], oc[2], hid2) * (0.85 + 0.25 * (1 - f2 / 0.42))[:, None], 0.85 * od)
    # 3. terraces: tier coordinate from the ORIGINAL height (real steps and painted ones agree)
    dz, r = T['dz'], T['riser']
    t = (Hh / dz) % 1.0                                   # 0..1-r tread (outer -> inner), then wall
    tier = np.floor(Hh / dz)
    real = smoothstep(0.2, 0.55, w)
    pz = np.clip(paint * (1 - smoothstep(40.0, 52.0, sl)), 0, 1) * (1 - real)
    terr = np.maximum(real, pz)
    gl = np.maximum(np.hypot(gx, gy), 1e-4)
    along = (-x * gy + y * gx) / gl                       # local coordinate along the contour
    tread_w = (1 - r) * dz / np.maximum(gl, 0.25)         # metres across a tread
    s_ = np.clip(t / (1 - r), 0, 1)                        # 0 outer edge .. 1 foot of the next wall
    western, plots = western_orchards(x, y)
    sp = 4.4 + 1.45 * western
    a2 = along / sp + 0.5 * (tier % 2)
    da = (a2 - np.floor(a2) - 0.5) * sp
    ds = (s_ - 0.45) * tread_w
    crown = 0.78 + 0.22 * np.cos(2 * math.pi * da / sp)    # merged round crowns along the row
    lem = np.abs(ds) / (np.minimum(1.9, 0.42 * tread_w) * crown * (0.9 + 0.2 * n2))
    grove = smoothstep(0.25, 0.45, fbm(x, y, 34.0, 2, seed=41) + 0.3 * real)
    lc = [lin(c) for c in PLANT['lemon_leaf']]
    leaf = mix(lc[0], lc[1], vnoise(np.floor(a2), tier, seed=8)) * (0.72 + 0.38 * (1 - np.clip(lem, 0, 1)))[:, None]
    dots = (fbm(x, y, 0.7, 1, seed=301) > 0.87) & (lem < 0.6) & (crown > 0.85)
    leaf = np.where(dots[:, None], lin(PLANT['lemon']), leaf)
    soil = mix(col, lin(GROUND['soil']), 0.35 + 0.25 * n2)
    tread_col = mix(soil, col, 0.4)
    tread_col *= (1 - 0.3 * smoothstep(1.35, 1.0, lem) * (lem > 1.0))[:, None]     # contact ring
    crown_gap = 1 - smoothstep(0.30, 0.46, np.abs(da) / sp)
    canopy_mask = grove * (1 - smoothstep(0.83, 1.0, lem))
    canopy_mask *= 1 - western * (1 - 0.47 * plots * crown_gap)
    tread_col = mix(tread_col, leaf, canopy_mask)
    tread_col *= (0.95 + 0.1 * vnoise(tier * 5.3, np.floor(along / 23.0), seed=9))[:, None]
    # walls: steep facets of the real steps; painted: a thin band at the top of the tier
    is_wall_real = smoothstep(38.0, 55.0, sl_true) * real
    up = np.clip((t - (1 - r)) / r, 0, 1)                  # 0 foot .. 1 top of the wall
    wall = mix(lin(GROUND['wall_foot']), lin(GROUND['wall']), smoothstep(0.0, 0.6, up))
    wall = mix(wall, lin(GROUND['wall_top']), smoothstep(0.8, 0.95, up))
    course = np.floor(z / .85)
    block = np.floor(along / 1.65 + .5 * (course % 2))
    mortar = 1 - smoothstep(.035, .14, np.abs((z / .85) % 1.0 - .5))
    grain = vnoise(block, course, seed=612) - .5
    wall *= (0.96 + 0.05 * np.cos(z * 2 * math.pi / 0.9 + 2.5 * n2) +
             0.08 * (n3 - 0.5) + western * (0.18 * grain - 0.105 * mortar))[:, None]
    drape = smoothstep(0.5, 0.62, fbm(along / 2.5, tier * 7.3, 1.0, 2, seed=307) + 0.15 * (up - 0.5))
    wall = mix(wall, lin(GROUND['macchia']) * (0.85 + 0.3 * n3)[:, None], 0.8 * drape)
    pw = 0.085
    pwall = smoothstep(1 - pw - 0.02, 1 - pw + 0.01, t) * (1 - smoothstep(0.985, 1.0, t))
    pshad = smoothstep(0.0, 0.015, t) * (1 - smoothstep(0.05, 0.16, t))   # under the wall top
    tcol = mix(tread_col, wall, np.maximum(is_wall_real, pwall * (1 - real)))
    tcol *= (1 - 0.22 * pshad * (1 - real))[:, None]
    col = mix(col, tcol, terr)
    is_wall = is_wall_real
    # 4. limestone: crags and cliffs - strata, stains, lilac shadow side, green tufts on ledges
    rk = smoothstep(47.0, 60.0, sl) * (1 - real)
    rk = np.maximum(rk, rock_f * (1 - real)) * (1 - 0.4 * canopy)
    rk = np.maximum(rk, smoothstep(58.0, 70.0, sl_true) * (1 - real) * 0.8)
    zw = z + 7.0 * (fbm(x, y, 60.0, 2, seed=111) - 0.5) + 2.0 * (n2 - 0.5)
    bh = 3.4 + 2.2 * vnoise(np.floor(zw / 9.0), 0.5, seed=12)     # strata of varying thickness
    band = np.floor(zw / bh)
    rcs = np.stack([lin(c) for c in GROUND['rock']])
    pick = (vnoise(band * 1.7, np.floor(zw / 9.0) * 0.3, seed=13) * (len(rcs) - 0.001)).astype(np.int64)
    rcol = mix(rcs[2], rcs[np.clip(pick, 0, len(rcs) - 1)], 0.34)
    edge = np.abs((zw / bh) % 1.0 - 0.5) * 2
    rcol *= (1 - 0.08 * smoothstep(0.83, 1.0, edge))[:, None]
    fold = fbm(x, y, 11.0, 3, seed=114, z=z * 0.045)
    groove = 1 - smoothstep(0.29, 0.55, fold)
    lit_rib = smoothstep(0.46, 0.77, fold)
    rcol = mix(rcol, lin(GROUND['stain']), 0.62 * groove)
    rcol *= (0.94 + 0.13 * lit_rib + 0.08 * (n3 - 0.5))[:, None]
    shade_side = np.clip((N[:, 0] * SUN_XY[0] + N[:, 1] * SUN_XY[1]) * 1.4, 0, 1)
    rcol = mix(rcol, lin(GROUND['lilac']), 0.3 * shade_side)
    ledge = 1 - smoothstep(42.0, 56.0, sl_true)                            # flatter facets hold soil
    tuft = np.clip(smoothstep(0.5, 0.64, fbm(x, y, 11.0, 2, seed=115)) + 0.8 * ledge, 0, 1) * (1 - smoothstep(58.0, 70.0, sl_true))
    green_crack = smoothstep(0.53, 0.72, n2) * smoothstep(0.40, 0.74, groove)
    rock_veg = np.maximum(0.65 * tuft, 0.62 * green_crack)
    rcol = mix(rcol, mix(lin(GROUND['macchia']), lin(PLANT['macchia'][1]), n2), rock_veg)
    # Rock exposure includes the visible toe of the cliff. Thin named paths
    # are restored below, but broad inherited pavement tints should not bleach it.
    exposed = upper_cliff(x, y, z) ** 0.46
    along_cliff, _ = cliff_coordinates(x, y)
    drift, strength = fissure_variation(along_cliff, z)
    fissures = cliff_fissures(x - .8 * drift * exposed, y + .6 * drift * exposed, z)
    fissures *= .32 + .68 * strength
    dense_green = fissures * smoothstep(.40, .64, fbm(x, y, 12.0, 2, seed=615, z=z * .42))
    rock_face = mix(lin('#A89A84'), lin('#796B5C'), .20 + .48 * smoothstep(.2, .8, n2))
    rock_face *= (0.93 + .13 * n3)[:, None]
    rock_face = mix(rock_face, lin('#534B42'), .87 * fissures)
    rock_face = mix(rock_face, lin('#45583D'), .77 * dense_green)
    col = mix(col, rcol, rk)
    col = mix(col, rock_face, exposed)
    # 5. coast: wet dark band at the waterline, pale rock skirt above it
    cz = (1 - smoothstep(0.8, 3.0, z)) * (1 - np.clip(sand * 3, 0, 1)) * smoothstep(8.0, 14.0, D)
    ccol = lin(GROUND['coast_rock']) * (0.88 + 0.18 * n3)[:, None]
    ccol = mix(ccol, lin(GROUND['coast_wet']), 1 - smoothstep(-0.3, 0.6, z))
    col = mix(col, ccol, cz)
    # 6. sand, lanes
    sd = np.clip(sand * 1.5, 0, 1) * (1 - smoothstep(3.5, 5.0, z))
    col = mix(col, lin(GROUND['sand']), sd)
    ln = np.clip(lane * 1.6 - 0.2, 0, 1) * (1 - .9 * exposed)
    col = mix(col, lin(GROUND['lane']) * (0.96 + 0.08 * n3)[:, None], ln)
    if 'ravello_road' in F:
        road = smoothstep(0.2, 0.9, smp('ravello_road'))
        steps = smoothstep(0.25, 0.85, smp('hillside_steps'))
        col = mix(col, lin('#AAA091') * (0.96 + 0.08 * n2)[:, None], 0.72 * road)
        step_shade = 0.92 + 0.08 * np.cos(z * 2 * math.pi / 1.1)
        col = mix(col, lin(GROUND['lane']) * step_shade[:, None], steps)
    # 7. contact shadows under the 3D plants (the bake makes the plants transparent)
    col *= (1 - 0.4 * S * (1 - is_wall))[:, None]
    # 8. aerial perspective: lighter, hazier, cooler with distance from the town
    dist = np.hypot(x - focus[0], y - focus[1])
    hz = smoothstep(HAZE[0], HAZE[1], dist) * HAZE[2] + 0.08 * smoothstep(150.0, 400.0, z)
    col = mix(col, lin(GROUND['haze']), hz)
    return np.clip(col, 0, 1)


# --- 5. light-map UVs of the relief and the albedo bake (shared by bake.py and hills_dev.py) ---

WARP = {'centre': (-25.0, 70.0), 'amp': 2.2, 'sigma': 0.17}   # texel density follows visibility


def relief_faces(me):
    """Relief faces: albedo alpha < 0.5 on their corners (hills.remesh); vegetation has alpha 1."""
    ca = me.color_attributes.get('albedo')
    n = len(me.polygons)
    if ca is None:
        return np.ones(n, bool)
    a = np.empty(len(me.loops) * 4, np.float32)
    ca.data.foreach_get('color', a)
    a = a.reshape(-1, 4)[:, 3]
    ls = np.empty(n, dtype=np.int64)
    me.polygons.foreach_get('loop_start', ls)
    return a[ls] < 0.5


def _warp1(u, c, amp, sig):
    """Monotone map of 0..1 onto itself whose slope is (1 + amp e^(-((u-c)/sig)^2)) / norm."""
    xs = np.linspace(0, 1, 2049)
    g = 1 + amp * np.exp(-((xs - c) / sig) ** 2)
    cg = np.concatenate([[0], np.cumsum((g[1:] + g[:-1]) / 2)])
    cg /= cg[-1]
    return np.interp(u, xs, cg)


def warp_uvs(o, mask, centre_world):
    """Separable warp of the relief's light UVs around the UV of `centre_world`: more texels on
    the slopes around and above the town, fewer far away (the island stays inside 0..1)."""
    me = o.data
    d = me.uv_layers['light'].data
    uv = np.empty(len(d) * 2)
    d.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    co, tri, tp = mesh_arrays(me)
    me.calc_loop_triangles()
    tl = np.empty(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get('loops', tl)
    tl = tl.reshape(-1, 3)
    keep = mask[tp]
    cen = co[tri[keep]].mean(1)
    k = int(np.argmin(np.hypot(cen[:, 0] - centre_world[0], cen[:, 1] - centre_world[1])))
    c = uv[tl[keep][k]].mean(0)
    loops = np.zeros(len(uv), bool)
    ls = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get('loop_start', ls)
    lt = np.empty(len(me.polygons), dtype=np.int64)
    me.polygons.foreach_get('loop_total', lt)
    for f in np.nonzero(mask)[0]:
        loops[ls[f]:ls[f] + lt[f]] = True
    lo, hi = uv[loops].min(0), uv[loops].max(0)
    t = (uv[loops] - lo) / np.maximum(hi - lo, 1e-9)
    cc = (c - lo) / np.maximum(hi - lo, 1e-9)
    t[:, 0] = _warp1(t[:, 0], cc[0], WARP['amp'], WARP['sigma'])
    t[:, 1] = _warp1(t[:, 1], cc[1], WARP['amp'], WARP['sigma'])
    uv[loops] = lo + t * (hi - lo)
    d.foreach_set('uv', uv.ravel())
    return [float(v) for v in cc]


def _emit_material(name, kind):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    if kind == 'position':
        nt.links.new(geo.outputs['Position'], em.inputs['Color'])
    elif kind == 'height':   # the relief's height before the steps (hills_h)
        at = nt.nodes.new('ShaderNodeAttribute')
        at.attribute_name = 'hills_h'
        nt.links.new(at.outputs['Fac'], em.inputs['Color'])
    else:   # true (flat) normal, encoded 0..1
        vm = nt.nodes.new('ShaderNodeVectorMath')
        vm.operation = 'MULTIPLY_ADD'
        vm.inputs[1].default_value = (0.5, 0.5, 0.5)
        vm.inputs[2].default_value = (0.5, 0.5, 0.5)
        nt.links.new(geo.outputs['True Normal'], vm.inputs[0])
        nt.links.new(vm.outputs[0], em.inputs['Color'])
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    tex = nt.nodes.new('ShaderNodeTexImage')
    nt.nodes.active = tex
    return m, tex


def _dilate(c, known, iters):
    c = c.copy()
    known = known.copy()
    for _ in range(iters):
        acc = np.zeros_like(c)
        n = np.zeros(known.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx or dy:
                    k = np.roll(known, (dy, dx), (0, 1))
                    acc += np.roll(c, (dy, dx), (0, 1)) * k[..., None]
                    n += k
        grow = ~known & (n > 0)
        c[grow] = acc[grow] / n[grow, None]
        known |= grow
    fill = c[known].mean(0) if known.any() else np.zeros(3)
    c[~known] = fill
    return c


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def bake_albedo(scene, o, mask, size, fields_path, focus, out_png, log=print):
    """Albedo of the relief per texel of its light UVs: bake world position and flat normal
    (emission), evaluate albedo() on the covered texels, grow 8 px over the island edges,
    write an sRGB PNG. The object's materials are restored afterwards."""
    G, F, recs = load_fields(fields_path)
    me = o.data
    saved = [m for m in me.materials]
    saved_idx = np.empty(len(me.polygons), dtype=np.int32)
    me.polygons.foreach_get('material_index', saved_idx)
    res = {}
    prev_engine, prev_samples = scene.render.engine, scene.cycles.samples
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 1
    for kind in ('position', 'normal', 'height'):
        img = bpy.data.images.new(f'hills-{kind}', size, size, float_buffer=True, alpha=False)
        img.colorspace_settings.name = 'Non-Color'
        m, tex = _emit_material(f'hills-{kind}', kind)
        tex.image = img
        tr = bpy.data.materials.new('hills-skip')       # plants: not baked (point UVs)
        me.materials.clear()
        me.materials.append(m)
        me.materials.append(tr)
        me.polygons.foreach_set('material_index', (~mask).astype(np.int32))
        for ob in bpy.context.view_layer.objects:
            ob.select_set(False)
        o.hide_set(False)
        o.hide_render = False
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        # bake only the relief faces: the plants' material has no image node -> give it one
        tr.use_nodes = True
        t2 = tr.node_tree.nodes.new('ShaderNodeTexImage')
        dummy = bpy.data.images.new('hills-dummy', 4, 4, float_buffer=True)
        t2.image = dummy
        tr.node_tree.nodes.active = t2
        bpy.ops.object.bake(type='EMIT', margin=0, target='IMAGE_TEXTURES', uv_layer='light', use_clear=True)
        px = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(px)
        res[kind] = px.reshape(size, size, 4)[..., :3].copy()
        for x in (img, dummy):
            bpy.data.images.remove(x)
        bpy.data.materials.remove(m)
        bpy.data.materials.remove(tr)
    me.materials.clear()
    for m in saved:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', saved_idx)
    scene.render.engine, scene.cycles.samples = prev_engine, prev_samples
    nrm = res['normal'] * 2 - 1
    ln = np.linalg.norm(nrm, axis=-1)
    cover = (ln > 0.5) & (np.abs(res['position']).sum(-1) > 1e-6)
    P = res['position'][cover]
    N = nrm[cover] / ln[cover][:, None]
    col = np.zeros((size, size, 3))
    col[cover] = albedo(P, N, res['height'][cover][:, 0], G, F, recs, focus)
    col = _dilate(col, cover, 8)
    srgb = to_srgb(col)
    img = bpy.data.images.new('terrain-albedo', size, size, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    rgba = np.ones((size, size, 4), np.float32)
    rgba[..., :3] = srgb
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = str(out_png)
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    log(f'terrain albedo {size}px: covered {cover.mean():.1%}')
    return cover
