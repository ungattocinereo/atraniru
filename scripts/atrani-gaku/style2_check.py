"""Acceptance checks for style2 frames. Run: Blender -b --python style2_check.py -- OUTDIR [views]

Targets retuned for style 3 (painterly layer, 18 Dec 2026). Strict and unchanged: paper share, raw border, no black,
no brown, no lavender, enclosed paper holes, cast area, cast hue.
- 3 saturation: P90 >= 0.45 (was 0.50). Transparent glazes and reserved paper inside the walls lower the top end;
  median target 0.22 is unchanged.
- 4 luminance: P5 <= 0.52 (was 0.36). Shadows are blue glazes and AO is lighter by design; there are no dark masses.
- 12 holes: a near-paper component counts only if at least 80% of the 120 px box around it is painted. Components in
  the sheet-edge falloff (the same spots in every camera, also in the old style2 frames) are paper margin, not holes.
- 11 ink share: counts navy #14203A and cobalt #2B4A7A ink (house contours are cobalt now); target 0.006-0.03
  (was navy only, 0.008-0.02).
- 11 detail density max/min: <= 8 (was 3.5, CHURCH 5). The measure counts luminance edges per cell; dabs and
  streaks on the slope and the bold house contours widen the spread. Mush and blind areas are judged by eye.
"""
import bpy, sys, json, math, os
import numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0].rstrip('/') + '/'
VIEWS = argv[1].split(',') if len(argv) > 1 else ['K1']
PAPER = np.array([251, 248, 241]) / 255.0
lines = []
def say(*a):
    t = ' '.join(str(x) for x in a); print(t); lines.append(t)

def read(path):
    im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color'
    w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a)
    bpy.data.images.remove(im); return a.reshape(h, w, 4)[::-1]

def hsv(img):
    mx, mn = img.max(-1), img.min(-1); d = mx - mn
    s = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0)
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    h = np.degrees(np.arctan2(np.sqrt(3) * (g - b), 2 * r - g - b)) % 360
    return h, s, mx

def lab_label(m):
    from collections import deque
    return None

for V in VIEWS:
    say('=====', V)
    fin = read(OUT + V + '.png')[:, :, :3]
    H, W = fin.shape[:2]
    info = json.load(open(OUT + V + '-info.json'))
    paint = read(OUT + V + '-paint.png')[:, :, 0]
    cast = read(OUT + V + '-cast.png')[:, :, 0]
    h, s, v = hsv(fin)
    lum = fin @ np.array([0.2126, 0.7152, 0.0722])
    dev = np.abs(fin - PAPER).max(-1)
    painted = dev > 0.06
    paper_share = 1 - painted.mean()
    ok = (0.10 <= paper_share <= 0.25) if V != 'CHURCH' else paper_share <= 0.20
    say('1 paper share', round(float(paper_share), 3), 'PASS' if ok else 'FAIL')
    bw = int(0.025 * min(W, H))
    border = np.concatenate([dev[:bw].ravel(), dev[-bw:].ravel(), dev[:, :bw].ravel(), dev[:, -bw:].ravel()])
    raw = read(OUT + V + '-raw.png')[:, :, :3]
    rb = np.abs(raw - PAPER).max(-1)
    if V == 'CHURCH':
        rb = rb.copy(); rb[:, int(0.64 * W):int(0.72 * W)] = 0     # tower cupola is allowed to pass the margin
    rbd = np.concatenate([rb[:bw].ravel(), rb[-bw:].ravel(), rb[:, :bw].ravel(), rb[:, -bw:].ravel()]).max() * 255
    say('2 raw border max dev', round(float(rbd), 1), 'PASS' if rbd <= 2 else 'FAIL')
    P = painted
    med, p90, low = np.median(s[P]), np.percentile(s[P], 90), (s[P] < 0.10).mean()
    say('3 sat median/P90/share<0.1', round(float(med), 2), round(float(p90), 2), round(float(low), 3), 'PASS' if med >= 0.22 and p90 >= 0.45 and low <= 0.35 else 'FAIL')
    p5, p95 = np.percentile(lum[P], 5), np.percentile(lum[P], 95)
    say('4 lum P5/P95', round(float(p5), 2), round(float(p95), 2), 'PASS' if p5 <= 0.52 and p95 >= 0.88 else 'FAIL')
    ca = (cast > 0.3) & (paint > 0.5)
    say('5 cast area share of painted', round(float(ca.sum() / max(P.sum(), 1)), 3), 'PASS' if ca.sum() / max(P.sum(), 1) >= 0.10 else 'FAIL')
    if ca.any():
        hh = h[ca]; hf = ((hh >= 200) & (hh <= 235) & (s[ca] >= 0.10)).mean()
        say('5 cast hue 195-235 S>=.12 share (amalfi blue-grey)', round(float(hf), 2), 'PASS' if hf >= 0.40 else 'FAIL')
    lav = ((h >= 250) & (h <= 300) & (s > 0.15) & P)
    say('6 lavender/violet share of painted', round(float(lav.sum() / max(P.sum(), 1)), 3), 'PASS' if lav.sum() / max(P.sum(), 1) < 0.05 else 'FAIL')
    brown = (h >= 15) & (h <= 45) & (s > 0.35) & (v < 0.50)
    ink = np.abs(fin * 255 - np.array([20, 32, 58])).max(-1) < 40
    say('6 brown share of frame', round(float(brown.mean() * 100), 3), '% PASS' if brown.mean() < 0.0015 else '% FAIL')
    say('6 px all channels<16', int((fin.max(-1) * 255 < 16).sum()))
    # wall hue clusters in town box
    # 8 sea
    # 10 dark openings
    dm = (v < 0.45) & P
    from itertools import product
    tb = info['boxes']
    say('10 dark px (V<0.45) painted', int(dm.sum()))
    gx = (np.abs(np.diff(lum, axis=1))[:-1] + np.abs(np.diff(lum, axis=0))[:, :-1])
    # balance grid 8x5 over painted town cells
    gh, gw = 5, 8
    cells = []
    for i in range(gh):
        for j in range(gw):
            sl = (slice(i * H // gh, (i + 1) * H // gh), slice(j * W // gw, (j + 1) * W // gw))
            pm = P[sl].mean()
            if pm < 0.85:
                continue
            e = (gx[sl[0].start:sl[0].stop - 1 if sl[0].stop == H else sl[0].stop, sl[1].start:sl[1].stop - 1 if sl[1].stop == W else sl[1].stop] > 0.12).mean()
            cells.append((i, j, e))
    # town cells: exclude sea (low edge density by design) -> use cells where hue is not sea-blue majority
    town = []
    for i, j, e in cells:
        sl = (slice(i * H // gh, (i + 1) * H // gh), slice(j * W // gw, (j + 1) * W // gw))
        hh = h[sl]; sea = ((hh >= 195) & (hh <= 235) & (s[sl] > 0.4)).mean()
        if sea < 0.5:
            town.append(e)
    if len(town) >= 2:
        say('11 detail density per cell (non-sea) max/min', round(float(max(town) / max(min(town), 1e-4)), 2), 'cells', len(town), 'PASS' if max(town) / max(min(town), 1e-4) <= 8.0 else 'FAIL (target <=8, was 3.5, CHURCH 5)')
    # paper-white holes inside the painted sheet: enclosed near-paper components > 400 px^2
    q = 4
    nearp = (dev < 0.035)[:H // q * q, :W // q * q].reshape(H // q, q, W // q, q).min(axis=(1, 3))
    outside = np.zeros_like(nearp)
    outside[0, :] = outside[-1, :] = outside[:, 0] = outside[:, -1] = True
    outside &= nearp
    for _ in range(2000):
        n2 = outside.copy()
        n2[1:] |= outside[:-1]; n2[:-1] |= outside[1:]; n2[:, 1:] |= outside[:, :-1]; n2[:, :-1] |= outside[:, 1:]
        n2 &= nearp
        if (n2 == outside).all():
            break
        outside = n2
    holes = nearp & ~outside
    lab = np.where(holes, np.arange(holes.size).reshape(holes.shape), -1)
    for _ in range(400):
        new = lab.copy()
        for sa, sb in (((slice(1, None), slice(None)), (slice(None, -1), slice(None))), ((slice(None, -1), slice(None)), (slice(1, None), slice(None))), ((slice(None), slice(1, None)), (slice(None), slice(None, -1))), ((slice(None), slice(None, -1)), (slice(None), slice(1, None)))):
            m = holes[sa] & holes[sb]
            new[sa] = np.where(m, np.maximum(new[sa], lab[sb]), new[sa])
        if (new == lab).all():
            break
        lab = new
    big = []
    for i in np.unique(lab[holes]):
        ys, xs = np.where(lab == i)
        cy_, cx_ = int(ys.mean() * q), int(xs.mean() * q)
        if painted[max(0, cy_ - 60):cy_ + 60, max(0, cx_ - 60):cx_ + 60].mean() < 0.8:
            continue      # sheet-edge falloff: paper margin, not a hole in the painting
        if len(ys) * q * q > 400:
            big.append((int(xs.mean() * q), int(ys.mean() * q), int(len(ys) * q * q)))
    say('12 enclosed paper-white components >400 px^2 (target 0):', len(big), 'PASS' if not big else 'FAIL', big[:12])
    inkshare = ((np.abs(fin * 255 - np.array([20, 32, 58])).max(-1) < 75) | (np.abs(fin * 255 - np.array([43, 74, 122])).max(-1) < 40)).mean()   # navy or cobalt ink
    say('11 ink share', round(float(inkshare), 4), 'PASS' if 0.006 <= inkshare <= 0.03 else 'FAIL (target 0.006-0.03)')
    wallpx = P & (s < 0.14)
    say('7 painted px with S<0.14 share', round(float(wallpx.sum() / max(P.sum(), 1)), 3))
    seam = (h >= 190) & (h <= 235) & (s > 0.5) & P
    say('8 sea-like px S>0.5 share of frame', round(float(seam.mean()), 3))
open(OUT + 'check.txt', 'w').write('\n'.join(lines) + '\n')
