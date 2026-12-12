"""Screen-space helpers of the watercolour frames: blur, noise, resampling, loose drops."""
import numpy as np

from watercolor_textures import step


def blur(a, sigma):
    """Gaussian blur with mirrored borders."""
    a = a if a.ndim == 3 else a[..., None]
    pad = int(sigma * 3) + 1
    p = np.pad(a, ((pad, pad), (pad, pad), (0, 0)), 'reflect')
    fy = np.fft.fftfreq(p.shape[0])[:, None, None]
    fx = np.fft.rfftfreq(p.shape[1])[None, :, None]
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))
    r = np.fft.irfft2(np.fft.rfft2(p, axes=(0, 1)) * g, s=p.shape[:2], axes=(0, 1))[pad:-pad, pad:-pad]
    return r.astype(np.float32)


def field(h, w, cell, seed, octaves=1, stretch=1.0):
    """Smooth noise, mean 0, standard deviation 1; features of about `cell` px, `stretch` x wider."""
    rng, out, amp = np.random.default_rng(seed), np.zeros((h, w), np.float32), 1.0
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None]
    for _ in range(octaves):
        g = np.exp(-((fx * stretch) ** 2 + fy ** 2) * (cell ** 2) * 2.0)
        n = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((h, w))) * g, s=(h, w))
        out += (amp * n / n.std()).astype(np.float32)
        cell, amp = cell / 2.2, amp * 0.5
    return out / out.std()


def sample(img, y, x):
    h, w = img.shape[:2]
    y, x = np.clip(y, 0, h - 1.001), np.clip(x, 0, w - 1.001)
    j, i = y.astype(int), x.astype(int)
    a, b = (y - j)[..., None], (x - i)[..., None]
    return ((img[j, i] * (1 - b) + img[j, i + 1] * b) * (1 - a)
            + (img[j + 1, i] * (1 - b) + img[j + 1, i + 1] * b) * a)


def splash(h, w, k, count, seed=5):
    """Loose drops around the picture: amount of pigment per pixel, with a darker tide line."""
    rng, out = np.random.default_rng(seed), np.zeros((h, w), np.float32)
    for _ in range(count):
        a = rng.uniform(0, 2 * np.pi)
        r = rng.uniform(0.90, 1.12)
        cx, cy = w * (0.5 + 0.48 * r * np.cos(a)), h * (0.5 + 0.48 * r * np.sin(a))
        s = k * np.exp(rng.normal(1.6, 0.75))
        x0, x1, y0, y1 = int(cx - 2 * s - 2), int(cx + 2 * s + 3), int(cy - 2 * s - 2), int(cy + 2 * s + 3)
        x0, y0 = max(x0, 0), max(y0, 0)
        if x0 >= min(x1, w) or y0 >= min(y1, h):
            continue
        yy, xx = np.mgrid[y0:min(y1, h), x0:min(x1, w)]
        t = np.arctan2(yy - cy, xx - cx)
        rad = s * (1 + 0.12 * np.sin(3 * t + a * 5) + 0.07 * np.sin(5 * t + a * 9))
        d = np.hypot(yy - cy, xx - cx)
        drop = step(rad - d, -0.8, 0.8) * (0.55 + 0.45 * np.exp(-np.maximum(rad - d, 0) / (1.5 * k + 0.1 * s)))
        tile = out[y0:min(y1, h), x0:min(x1, w)]
        np.maximum(tile, drop * rng.uniform(0.35, 0.9), out=tile)
    return out
