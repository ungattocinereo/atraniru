"""Seamless placeholder textures for watercolor_bake.py, used until the painted ones exist.

Every texture is (size, size, 3) sRGB values 0..1, tileable. Run on its own to look at them:
Blender -b --factory-startup --python scripts/atrani-blender/watercolor_textures.py -- <out dir>
"""
import numpy as np

SIZE = 1024


def noise(rng, scale, size=SIZE, aniso=(1.0, 1.0), power=2.0):
    """Tileable smooth noise, 0..1, features of about `scale` px."""
    f = np.fft.fft2(rng.standard_normal((size, size)))
    fy = np.fft.fftfreq(size)[:, None] * scale * aniso[1]
    fx = np.fft.fftfreq(size)[None] * scale * aniso[0]
    n = np.real(np.fft.ifft2(f * np.exp(-(np.sqrt(fx ** 2 + fy ** 2) ** power) * 3.0)))
    rank = (n - n.mean()) / n.std()
    return np.clip(0.5 + rank * 0.22, 0, 1)


def step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def wash(rng, scale=260, contrast=1.0, aniso=(1, 1)):
    """Pigment density around 0: soft pools, drying lines, granulation."""
    big = noise(rng, scale, aniso=aniso) * 0.7 + noise(rng, scale / 3, aniso=aniso) * 0.3
    back = noise(rng, scale * 0.8, aniso=aniso)
    line = np.exp(-((back - 0.56) / 0.012) ** 2) * step(noise(rng, scale), 0.45, 0.65)   # drying line
    bloom = step(back, 0.56, 0.60) * 0.25
    grain = (noise(rng, 3.2) - 0.5) * 0.35 + (noise(rng, 7) - 0.5) * 0.25
    return contrast * ((big - 0.5) * 1.5 + line * 0.35 - bloom + grain * 0.5)


def tint(density, light, dark):
    """Maps density (about -0.6..0.8) to a colour between paper-light and pigment-dark."""
    t = np.clip(0.42 + density * 0.62, 0, 1)[..., None]
    return np.array(light) * (1 - t) + np.array(dark) * t


def facades(rng):
    return tint(wash(rng, 300), (1.0, 0.995, 0.985), (0.80, 0.79, 0.80))


def roofs(rng):
    """Rows of pantiles: broken strokes along v, shifted from column to column."""
    y, x = np.mgrid[0:SIZE, 0:SIZE] / SIZE
    cols = 8
    wob = (noise(rng, 120) - 0.5) * 0.16
    cx = x * cols + wob
    i = np.floor(cx).astype(int) % cols
    stroke = np.abs((cx % 1) - 0.5)
    tone = rng.random((cols, 12))
    row = y * 12 + rng.random(cols)[i] + wob
    d = (tone[i, np.floor(row).astype(int) % 12] - 0.5) * 0.7
    gap = step(stroke, 0.36, 0.46) * step(noise(rng, 60), 0.3, 0.6)
    course = np.exp(-(((row % 1) - 0.06) / 0.06) ** 2) * 0.5
    return tint(d + wash(rng, 220, 0.6) + gap * 0.75 + course, (1.0, 0.80, 0.66), (0.78, 0.40, 0.28))


def stone(rng):
    """Courses of rough blocks, each its own small wash."""
    y, x = np.mgrid[0:SIZE, 0:SIZE] / SIZE
    rows = 14
    wob = (noise(rng, 70) - 0.5) * 0.35
    ry = y * rows + wob
    j = np.floor(ry).astype(int) % rows
    per = 7
    cx = x * per + rng.random(rows)[j] + wob * 0.5
    i = np.floor(cx).astype(int) % per
    tone = (rng.random((rows, per))[j, i] - 0.5) * 0.9
    joint = np.maximum(step(np.abs((ry % 1) - 0.5), 0.40, 0.48), step(np.abs((cx % 1) - 0.5), 0.45, 0.49))
    broken = step(noise(rng, 50), 0.35, 0.6)
    return tint(tone + wash(rng, 200, 0.6) + joint * broken * 0.8, (0.99, 0.93, 0.83), (0.74, 0.62, 0.50))


def paving(rng):
    return tint(wash(rng, 240, 0.8), (0.98, 0.97, 0.95), (0.80, 0.78, 0.79))


def beach(rng):
    speck = step(noise(rng, 5), 0.72, 0.85) * 0.7
    return tint(wash(rng, 280, 0.9) + speck, (0.95, 0.91, 0.89), (0.66, 0.60, 0.62))


def rocks(rng):
    return tint(wash(rng, 180, 1.2), (1.0, 0.98, 0.94), (0.72, 0.70, 0.74))


def hills(rng):
    """Dabs of sap green over a pale first wash."""
    dab = step(noise(rng, 34, aniso=(0.7, 1.3)), 0.52, 0.60) * 0.45
    dab2 = step(noise(rng, 22), 0.62, 0.68) * 0.4
    return tint(wash(rng, 320, 1.0) + dab + dab2 - 0.2, (0.90, 0.93, 0.72), (0.50, 0.64, 0.36))


def cliff(rng):
    """Long vertical dry-brush strokes."""
    s = step(noise(rng, 40, aniso=(0.35, 3.0)), 0.5, 0.62) * 0.5
    return tint(wash(rng, 260, 0.9, aniso=(0.6, 1.6)) + s - 0.15, (0.98, 0.94, 0.87), (0.72, 0.65, 0.60))


def vegetation(rng):
    return tint(wash(rng, 150, 1.3), (0.80, 0.90, 0.62), (0.34, 0.54, 0.34))


def sea_a(rng):
    """Broad horizontal brush bands with skipped white paper."""
    skip = step(noise(rng, 46, aniso=(5.0, 0.55)), 0.66, 0.74)
    d = wash(rng, 260, 1.1, aniso=(2.6, 0.7)) - skip * 0.9
    return tint(d, (0.97, 0.99, 0.99), (0.50, 0.74, 0.82))


def sea_b(rng):
    """Short ripples for the second, counter-moving layer."""
    r = step(noise(rng, 26, aniso=(3.4, 0.5)), 0.58, 0.66)
    return tint(r * 0.8 - 0.35 + wash(rng, 200, 0.4), (1.0, 1.0, 1.0), (0.66, 0.82, 0.88))


def paper(rng):
    tooth = (noise(rng, 5) - 0.5) * 0.6 + (noise(rng, 11) - 0.5) * 0.5 + (noise(rng, 90) - 0.5) * 0.3
    return np.clip(np.array((0.975, 0.955, 0.915)) + tooth[..., None] * 0.07, 0, 1)


MAKERS = {'facades': facades, 'roofs': roofs, 'stone': stone, 'paving': paving, 'beach': beach, 'rocks': rocks,
          'hills': hills, 'cliff': cliff, 'vegetation': vegetation, 'sea-a': sea_a, 'sea-b': sea_b, 'paper': paper}


def make(name):
    seed = 1837 + sorted(MAKERS).index(name)
    return np.clip(MAKERS[name](np.random.default_rng(seed)), 0, 1).astype(np.float32)


if __name__ == '__main__':
    import sys
    from pathlib import Path
    import bpy
    out = Path(sys.argv[sys.argv.index('--') + 1])
    out.mkdir(parents=True, exist_ok=True)
    for key in MAKERS:
        rgb = make(key)
        img = bpy.data.images.new(key, SIZE, SIZE, alpha=False)
        px = np.ones((SIZE, SIZE, 4), np.float32)
        px[..., :3] = rgb[::-1]
        img.pixels.foreach_set(px.ravel())
        img.filepath_raw = str(out / f'{key}.png')
        img.file_format = 'PNG'
        img.save()
