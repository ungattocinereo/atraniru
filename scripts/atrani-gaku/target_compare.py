#!/usr/bin/env python3
"""Compare the live hero page with the owner's flat target image.

Usage:
  python3 scripts/atrani-gaku/target_compare.py                      # fresh screenshots via live_shot.mjs
  python3 scripts/atrani-gaku/target_compare.py --desktop A.png --phone B.png [--suffix NAME]

Writes docs/concepts/hero-gaku/live3d-shots/target-vs-desktop-1440x900[-NAME].jpg and
target-vs-phone-390x844[-NAME].jpg (target crop left, result right) and prints a colour table
(desktop only). Pure stdlib: macOS `sips` does the resampling/cropping/JPEG, 24/32-bit BMP is
read and composed here (no Pillow/numpy on this machine).

CROP RECTANGLES (constants below) - how they were found
  Landmarks were measured by eye on zoomed crops, in the target (full 2765x1472 px) and in the
  screenshots (desktop in 1440x900 logical px, phone in 780x1688 = 2x px):
    church dome centre, bell-tower lantern top, red anchor on the beach rocks, the big arch
    of the sea wall (weight 3-4: they decide the framing), plus breakwater ends, the two
    lower-left houses (orange roof, pink) and the main arcade left end (weight 1).
  Least-squares similarity fit (uniform scale + offset, aspect kept) screen = s*target + o gave
    desktop: s=0.5759, o=(-193.4, 60.0)  -> crop x0=336, y0=-104, w=2500, h=1562.5 (target px)
             residuals: dome 4 px, tower 5 px, anchor 3 px, big arch 2 px of 1440 (<0.4 %)
    phone:   s=1.0064, o=(-1719.9, 117.4) -> crop x0=1709, y0=-117, w=775, h=1677.2 (target px)
             residuals <= 7 px of 780 (<1 %)
  The page and the painting differ slightly in perspective, so far points drift by ~1 %.
  Both crops reach outside the painting (desktop: 104 px above, 66 px right; phone: 117 px above,
  ~80 px below); that strip is padded with PAD_COLOUR.

COLOUR REGIONS (desktop 1440x900 frame, x0,y0,x1,y1) - same rectangle in target crop and result.
"""
import argparse, os, subprocess, sys, tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
MAIN = REPO.parent if REPO.name == '.gaku-worktree' else REPO
SCRATCH = MAIN / 'build/atrani-gaku/compare'
TARGET = REPO / 'docs/concepts/hero-gaku/target/greg-target-2026-12-19.jpg'
OUTDIR = REPO / 'docs/concepts/hero-gaku/live3d-shots'
TW, TH = 2765, 1472
PAD_COLOUR = (0xE8, 0xE6, 0xE0)  # neutral pale
GAP, GAP_COLOUR = 6, (0x20, 0x20, 0x20)

# (x0, y0, w, h) in target pixels; may extend outside the image (padded)
CROP_DESKTOP = (336.0, -104.0, 2500.0, 1562.5)   # -> 1440x900
CROP_PHONE = (1709.0, -117.0, 775.0, 1677.2)     # -> 780x1688

# colour sampling regions in the 1440x900 frame
REGIONS = [
    ('deep sea',      (950, 770, 1250, 860)),
    ('shallow sea',   (780, 742, 900, 758)),
    ('left slope',    (40, 300, 140, 420)),
    ('right slope',   (1150, 120, 1350, 260)),
    ('white lit wall', (165, 625, 185, 655)),
    ('church wall',   (1010, 560, 1060, 590)),
    ('tile roof',     (975, 446, 1030, 458)),
]


def sh(*a):
    subprocess.run(list(map(str, a)), check=True, stdout=subprocess.DEVNULL)


# ---------- BMP helpers: image = (w, h, [bytearray BGR rows, top-down]) ----------
def read_bmp(path):
    d = Path(path).read_bytes()
    off = int.from_bytes(d[10:14], 'little')
    w = int.from_bytes(d[18:22], 'little')
    h = int.from_bytes(d[22:26], 'little', signed=True)
    bpp = int.from_bytes(d[28:30], 'little')
    flip = h > 0
    h = abs(h)
    bpr = (w * bpp // 8 + 3) // 4 * 4
    rows = []
    for y in range(h):
        s = off + y * bpr
        r = d[s:s + w * bpp // 8]
        if bpp == 32:
            o = bytearray(3 * w)
            o[0::3], o[1::3], o[2::3] = r[0::4], r[1::4], r[2::4]
            r = o
        elif bpp != 24:
            sys.exit(f'unsupported bmp bpp {bpp}')
        rows.append(bytearray(r))
    if flip:
        rows.reverse()
    return w, h, rows


def write_bmp(path, img):
    w, h, rows = img
    bpr = (3 * w + 3) // 4 * 4
    pad = bytes(bpr - 3 * w)
    body = b''.join(bytes(r) + pad for r in reversed(rows))
    hdr = b'BM' + (54 + len(body)).to_bytes(4, 'little') + bytes(4) + (54).to_bytes(4, 'little')
    hdr += (40).to_bytes(4, 'little') + w.to_bytes(4, 'little') + h.to_bytes(4, 'little')
    hdr += (1).to_bytes(2, 'little') + (24).to_bytes(2, 'little') + bytes(24)
    Path(path).write_bytes(hdr + body)


def canvas(w, h, col):
    row = bytearray(bytes((col[2], col[1], col[0])) * w)
    return (w, h, [bytearray(row) for _ in range(h)])


def to_bmp(src, out, size=None):
    args = ['sips', '-s', 'format', 'bmp']
    if size:
        args += ['-z', size[1], size[0]]
    sh(*args, src, '--out', out)
    return read_bmp(out)


def crop_target(rect, out_w, out_h, tmp):
    """Crop `rect` (target px, may stick out) of the target, scaled to out_w x out_h."""
    x0, y0, w, h = rect
    sc = out_w / w
    ix0, iy0 = max(0, round(x0)), max(0, round(y0))
    ix1, iy1 = min(TW, round(x0 + w)), min(TH, round(y0 + h))
    cw, ch = ix1 - ix0, iy1 - iy0
    c = str(tmp / 'tcrop.jpg')
    sh('sips', '-c', ch, cw, '--cropOffset', iy0, ix0, TARGET, '--out', c)
    dw, dh = round(cw * sc), round(ch * sc)
    dx, dy = round((ix0 - x0) * sc), round((iy0 - y0) * sc)
    piece = to_bmp(c, str(tmp / 'tcrop.bmp'), (dw, dh))
    cv = canvas(out_w, out_h, PAD_COLOUR)
    for y in range(dh):
        yy = y + dy
        if 0 <= yy < out_h:
            sx0 = max(0, -dx)
            n = min(dw, out_w - dx) - sx0
            if n > 0:
                cv[2][yy][(dx + sx0) * 3:(dx + sx0 + n) * 3] = piece[2][y][sx0 * 3:(sx0 + n) * 3]
    return cv


# ---------- tiny 5x7 label font ----------
FONT = {
    't': ("01000", "01000", "11110", "01000", "01000", "01001", "00110"),
    'a': ("00000", "00000", "01110", "00001", "01111", "10001", "01111"),
    'r': ("00000", "00000", "10110", "11001", "10000", "10000", "10000"),
    'g': ("00000", "01111", "10001", "10001", "01111", "00001", "01110"),
    'e': ("00000", "00000", "01110", "10001", "11111", "10000", "01110"),
    'u': ("00000", "00000", "10001", "10001", "10001", "10011", "01101"),
    'l': ("01100", "00100", "00100", "00100", "00100", "00100", "01110"),
    's': ("00000", "00000", "01111", "10000", "01110", "00001", "11110"),
}


def label(img, text, x=10, y=10, k=3):
    w, h, rows = img
    tw, th = len(text) * 6 * k + 2 * k, 9 * k + 2 * k
    for yy in range(y, min(h, y + th)):  # dark plate
        for xx in range(x, min(w, x + tw)):
            p = rows[yy][xx * 3:xx * 3 + 3]
            rows[yy][xx * 3:xx * 3 + 3] = bytes(v // 4 + 10 for v in p)
    for i, ch in enumerate(text):
        for gy, line in enumerate(FONT[ch]):
            for gx, bit in enumerate(line):
                if bit == '1':
                    for sy in range(k):
                        for sx in range(k):
                            px, py = x + k + (i * 6 + gx) * k + sx, y + k + (gy + 1) * k + sy
                            if px < w and py < h:
                                rows[py][px * 3:px * 3 + 3] = b'\xff\xff\xff'


def side_by_side(left, right, out_jpg, tmp):
    lw, h, lr = left
    rw, _, rr = right
    rows = [bytearray(a + bytes((GAP_COLOUR[2], GAP_COLOUR[1], GAP_COLOUR[0])) * GAP + b)
            for a, b in zip(lr, rr)]
    bmp = str(tmp / 'sbs.bmp')
    write_bmp(bmp, (lw + GAP + rw, h, rows))
    for q in (85, 78, 72, 66):  # quality 85 unless the file would exceed ~900 KB
        sh('sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', q, bmp, '--out', out_jpg)
        if os.path.getsize(out_jpg) < 900 * 1024:
            break


def mean_hex(img, rect):
    _, _, rows = img
    x0, y0, x1, y1 = rect
    s = [0, 0, 0]
    n = 0
    for y in range(y0, y1):
        seg = rows[y][x0 * 3:x1 * 3]
        for c in range(3):
            s[c] += sum(seg[c::3])
        n += x1 - x0
    b, g, r = (v / n for v in s)
    return '#%02X%02X%02X' % (round(r), round(g), round(b)), (round(r), round(g), round(b))


def shoot(path, w, h):
    sh('node', REPO / 'scripts/atrani-gaku/live_shot.mjs', path, w, h)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--desktop')
    ap.add_argument('--phone')
    ap.add_argument('--suffix', default='')
    a = ap.parse_args()
    SCRATCH.mkdir(parents=True, exist_ok=True)
    sfx = f'-{a.suffix}' if a.suffix else ''
    d_png = a.desktop or str(SCRATCH / 'live-desktop-1440x900.png')
    p_png = a.phone or str(SCRATCH / 'live-phone-390x844.png')
    if not a.desktop:
        shoot(d_png, 1440, 900)
    if not a.phone:
        shoot(p_png, 390, 844)
    with tempfile.TemporaryDirectory(dir=SCRATCH) as t:
        tmp = Path(t)
        # desktop
        tgt = crop_target(CROP_DESKTOP, 1440, 900, tmp)
        res = to_bmp(d_png, str(tmp / 'res.bmp'), (1440, 900))
        stats = [(n, mean_hex(tgt, r), mean_hex(res, r)) for n, r in REGIONS]
        label(tgt, 'target'); label(res, 'result')
        out = OUTDIR / f'target-vs-desktop-1440x900{sfx}.jpg'
        side_by_side(tgt, res, out, tmp)
        print('wrote', out, os.path.getsize(out) // 1024, 'KB')
        # phone
        tgt = crop_target(CROP_PHONE, 780, 1688, tmp)
        res = to_bmp(p_png, str(tmp / 'resp.bmp'), (780, 1688))
        label(tgt, 'target'); label(res, 'result')
        out = OUTDIR / f'target-vs-phone-390x844{sfx}.jpg'
        side_by_side(tgt, res, out, tmp)
        print('wrote', out, os.path.getsize(out) // 1024, 'KB')
    print('\nmean colour per region (desktop 1440x900 frame)')
    print(f'{"region":<15}{"rect":<20}{"target":<9}{"result":<9}dRGB (result-target)')
    for (n, (th, tr), (rh, rr)), (_, rect) in zip(stats, REGIONS):
        d = tuple(b - c for b, c in zip(rr, tr))
        print(f'{n:<15}{str(rect):<20}{th:<9}{rh:<9}{d[0]:+d},{d[1]:+d},{d[2]:+d}')


if __name__ == '__main__':
    main()
