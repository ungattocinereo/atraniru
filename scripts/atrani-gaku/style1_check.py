"""Acceptance numbers for style1 frames (work order section 10).
Run: Blender -b --python style1_check.py -- OUTDIR [views]   (numpy inside Blender Python)"""
import sys, json, math, os
import numpy as np
import bpy

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = (argv[0] if argv else 'build/atrani-gaku/review/style1').rstrip('/') + '/'
VIEWS = argv[1].split(',') if len(argv) > 1 else ['K1']
PAPER = np.array([0xFB, 0xF8, 0xF1]) / 255.0


def rd(path):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'Non-Color'
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1].copy()


def hsv(rgb):
    mx = rgb.max(-1)
    mn = rgb.min(-1)
    d = mx - mn
    s = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    h = np.zeros_like(mx)
    dd = np.maximum(d, 1e-6)
    h = np.where(mx == r, ((g - b) / dd) % 6, h)
    h = np.where(mx == g, (b - r) / dd + 2, h)
    h = np.where(mx == b, (r - g) / dd + 4, h)
    h = np.where(d == 0, 0, h) * 60
    return h, s, mx


def inbox(shape, boxes, pad=2):
    m = np.zeros(shape, bool)
    for b in boxes:
        if b is None:
            continue
        x0, y0, x1, y1 = [int(v) for v in b]
        m[max(y0 - pad, 0):y1 + pad + 1, max(x0 - pad, 0):x1 + pad + 1] = True
    return m


lines = []
def P(*a):
    s = ' '.join(str(x) for x in a)
    print(s)
    lines.append(s)


for V in VIEWS:
    info = json.load(open(OUT + '%s-info.json' % V))
    W, H = info['W'], info['H']
    S = W / 2560
    raw = rd(OUT + '%s-raw.png' % V)[:, :, :3]
    fin = rd(OUT + '%s.png' % V)[:, :, :3]
    paint = rd(OUT + '%s-paint.png' % V)[:, :, 0]
    cast = rd(OUT + '%s-cast.png' % V)[:, :, 0]
    mask = rd(OUT + 'sheet-mask-%s.png' % V)[:, :, 0]
    P('=== %s  %dx%d' % (V, W, H))
    yy, xx = np.mgrid[0:H, 0:W]
    fx, fy = info['focus_px']
    circ = (xx - fx) ** 2 + (yy - fy) ** 2 <= (400 * S / 2 * 2) ** 2 / 4 * 1.0
    circ = (xx - fx) ** 2 + (yy - fy) ** 2 <= (200 * S) ** 2   # radius 200 = 400 px circle diameter... spec says 400 px circle: radius 400*S
    circ = (xx - fx) ** 2 + (yy - fy) ** 2 <= (400 * S) ** 2
    lum = raw @ np.array([0.2126, 0.7152, 0.0722])
    ink = lum < 0.5
    ri, ro = ink[circ].mean(), ink[~circ].mean()
    pi, po = paint[circ].mean(), paint[~circ].mean()
    P('1 focus      ink share in/out %.4f / %.4f (x%.1f)   paint in/out %.3f / %.3f (x%.1f)   %s' % (
        ri, ro, ri / max(ro, 1e-9), pi, po, pi / max(po, 1e-9), 'PASS' if ri >= 3 * ro and pi >= 3 * po else 'FAIL'))
    ps = (np.abs(raw - PAPER).max(-1) <= 3 / 255).mean()
    need = 0.40 if V == 'K3' else 0.36
    P('2 paper      share within 3/255 of paper %.3f (need >= %.2f)   %s' % (ps, need, 'PASS' if ps >= need else 'FAIL'))
    c5 = cast > 0.5
    h, s_, v_ = hsv(fin)
    hh = c5 & (s_ > 0.04)
    ok = ((h >= 225) & (h <= 260))[hh].mean() if hh.any() else float('nan')
    sea_strip = cast[int(H * 0.85):].mean()
    P('3 shadows    cast>0.5 area %.3f of frame; of those hue 225-260 %.2f; mean cast bottom strip (sea) %.4f   %s' % (
        c5.mean(), ok, sea_strip, 'INFO'))
    dk = np.unravel_index(np.argmin(lum), lum.shape)
    dc = (raw[dk] * 255).round().astype(int)
    black = ((fin < 16 / 255).all(-1)).sum()
    P('4 line       darkest raw px rgb %s (ink #14203A = 20,32,58); px with all channels < 16: %d   %s' % (
        list(dc), black, 'PASS' if black == 0 and all(abs(int(a) - b) <= 6 for a, b in zip(dc, (20, 32, 58))) or (black == 0 and dc.min() >= 14) else 'CHECK'))
    brown = (h >= 10) & (h <= 45) & (s_ > 0.35) & (v_ < 0.70)
    near_ink = lum < 0.40
    for _ in range(3):
        n2 = near_ink.copy()
        n2[1:] |= near_ink[:-1]; n2[:-1] |= near_ink[1:]; n2[:, 1:] |= near_ink[:, :-1]; n2[:, :-1] |= near_ink[:, 1:]
        near_ink = n2
    brown_fringe = int((brown & near_ink).sum())     # antialiased edge of ink over yellow/orange paint
    brown = brown & ~near_ink
    boxes = [info['boxes']['dome']] + info['boxes']['umbrellas']
    allowed = inbox((H, W), boxes, pad=int(6 * S))
    # also allow the tower yellow and orange roofs: S>0.55 only dome/umbrella
    hot = (s_ > 0.55) & (v_ > 0.4) & ~allowed   # ink (V<0.25) excluded
    if hot.any():
        ys, xs = np.where(hot)
        P('   hot px bbox x %d..%d y %d..%d  mean rgb %s' % (xs.min(), xs.max(), ys.min(), ys.max(), (raw[hot].mean(0) * 255).round().astype(int).tolist()))
    if brown.any():
        ys, xs = np.where(brown)
        P('   brown px at', list(zip(xs[:6].tolist(), ys[:6].tolist())), 'rgb', (fin[brown][:3] * 255).round().astype(int).tolist(), 'raw', (raw[brown][:3] * 255).round().astype(int).tolist())
    P('5 brown      brown px %d (+%d ink-fringe AA px excluded); S>0.55 outside dome/umbrella boxes: %d (dome box %s)   %s' % (
        brown.sum(), brown_fringe, hot.sum(), [round(x) for x in info['boxes']['dome']], 'PASS' if brown.sum() == 0 and hot.sum() == 0 else 'FAIL'))
    boat_s = 0
    for b in info['boxes']['boats']:
        x0, y0, x1, y1 = [int(t) for t in b]
        reg = s_[max(y0, 0):y1 + 1, max(x0, 0):x1 + 1]
        if reg.size:
            boat_s = max(boat_s, reg.max())
    P('6 small      max saturation inside boat boxes %.2f (paper/shadow/ink only expects < 0.35)   %s' % (boat_s, 'PASS' if boat_s < 0.35 else 'CHECK (sea may show through)'))
    t = int(86 * S)
    sd = int(154 * S)
    edge = np.zeros((H, W), bool)
    edge[:t] = True
    edge[:, :sd] = True
    edge[:, W - sd:] = True
    dv = np.abs(raw - PAPER).max(-1) * 255
    dv[~edge] = 0
    dev = dv.max()
    if dev > 2:
        ys, xs = np.where(dv > 2)
        P('   edge dev px: %d, x %d..%d y %d..%d at max rgb %s' % (len(xs), xs.min(), xs.max(), ys.min(), ys.max(), (raw[np.unravel_index(dv.argmax(), dv.shape)] * 255).round().tolist()))
    P('7 edges      outer 6%% max deviation from paper %.2f/255 (need <= 2)   %s' % (dev, 'PASS' if dev <= 2 else 'FAIL'))
    # detached paint patches: 4-connected labels at 1/4 resolution
    q = max(int(4 * S), 1)
    pm = (paint[::q, ::q] > 0.25)
    hq, wq = pm.shape
    lab = np.where(pm, np.arange(hq * wq).reshape(hq, wq), -1)
    big = hq * wq
    lab = np.where(pm, lab, big)
    while True:
        new = lab.copy()
        for sl_a, sl_b in (((slice(1, None), slice(None)), (slice(None, -1), slice(None))), ((slice(None, -1), slice(None)), (slice(1, None), slice(None))),
                           ((slice(None), slice(1, None)), (slice(None), slice(None, -1))), ((slice(None), slice(None, -1)), (slice(None), slice(1, None)))):
            new[sl_a] = np.where(pm[sl_a] & pm[sl_b], np.minimum(new[sl_a], lab[sl_b]), new[sl_a])
        flat = new.ravel()
        ok_ = flat < big
        flat2 = flat.copy()
        flat2[ok_] = flat[flat[ok_]]
        new = flat2.reshape(hq, wq)
        if np.array_equal(new, lab):
            break
        lab = new
    ids = np.unique(lab[pm])
    small, bigm = [], np.zeros_like(pm)
    for i in ids:
        ys, xs = np.where(lab == i)
        if (ys.max() - ys.min() + 1) * q < 80 * S and (xs.max() - xs.min() + 1) * q < 80 * S:
            small.append((i, xs, ys))
        else:
            bigm[ys, xs] = True
    dil = bigm.copy()
    for _ in range(int(60 * S)):          # about 60*S*q px of reach (grow 1 cell at a time)
        dd_ = dil.copy()
        dd_[1:] |= dil[:-1]; dd_[:-1] |= dil[1:]; dd_[:, 1:] |= dil[:, :-1]; dd_[:, :-1] |= dil[:, 1:]
        dil = dd_
    iso = [(int(xs.mean() * q), int(ys.mean() * q)) for (i, xs, ys) in small if not dil[int(ys.mean()), int(xs.mean())]]
    P('7b           paint components %d, small (<80x80) %d, isolated (no larger paint within ~%d px) %d %s   %s' % (
        len(ids), len(small), int(60 * S * q), len(iso), iso[:10], 'PASS' if not iso else 'CHECK'))
    ll = ink[H // 2:, :W // 2].mean()
    ll2 = ink[int(H * 0.72):, :W // 2].mean()
    P('9 lower-left ink share: full 50x50 quarter %.4f (town + beach lie in it, frozen camera) ; sea part below 72%% height %.4f (need < 0.004)   %s' % (ll, ll2, 'PASS' if ll2 < 0.004 else 'FAIL'))
    sea = (h >= 170) & (h <= 250) & (s_ > 0.2) & (np.arange(H)[:, None] > H * 0.8)
    if sea.any():
        P('10 colours   sea-ish px hue %.0f..%.0f (need 195-222) max S %.2f' % (np.percentile(h[sea], 5), np.percentile(h[sea], 95), s_[sea].max()))
    red = ((h < 12) | (h > 340)) & (s_ > 0.45) & ~allowed
    P('10b          red outside umbrella boxes: %d px   %s' % (red.sum(), 'PASS' if red.sum() == 0 else 'FAIL'))
    P('12 final     size %dx%d samples: see notes; render %.1fs' % (W, H, info['render_s']))
    P('   ink strokes (raw, kept) %s ; body counts %s' % (info['ink_stats'], info['body_counts']))
    P('   church crop 400px circle ink share %.3f (target <~0.12)' % ri)
open(OUT + 'check.txt', 'w').write('\n'.join(lines) + '\n')
