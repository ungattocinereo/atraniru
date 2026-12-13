#!/usr/bin/env python3
"""Cut the sumi-e concept painting into depth layers for the diorama hero.

Run from the repo root:  python3 scripts/hero-jp/build_layers.py [debug_dir]
Needs pillow, numpy, opencv-python-headless. Writes webp files to public/images/hero-jp/.
Polygons are hand-placed in the 1344x756 pixel space of the painting.
"""
import sys, os
import numpy as np, cv2
from PIL import Image

SRC = 'docs/concepts/hero-jp'
OUT = 'public/images/hero-jp'
DBG = sys.argv[1] if len(sys.argv) > 1 else None
W, H = 1344, 756
img = cv2.imread(f'{SRC}/concept-sumie.jpg')  # BGR
sea0 = cv2.imread(f'{SRC}/sea.png', 0)
spl0 = cv2.imread(f'{SRC}/splash.png', 0)

def poly(*pts_lists):
    m = np.zeros((H, W), np.uint8)
    for pts in pts_lists:
        cv2.fillPoly(m, [np.array(pts, np.int32)], 255)
    return m
def dil(m, r):
    return cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2*r+1, 2*r+1)))
def ero(m, r):
    return cv2.erode(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2*r+1, 2*r+1)))
def feather(m, s):
    return cv2.GaussianBlur(m, (0, 0), s)

# ---- hand-placed regions, listed back to front ------------------------------------------------
FRONT_TOP = [(0,556),(80,528),(150,503),(250,483),(350,473),(460,469),(672,467),(770,467),(800,472),(835,484),
             (875,500),(930,497),(1000,499),(1040,492),(1072,484),(1090,467),(1082,440),(1060,405),(1040,385),
             (1046,374),(1105,376),(1120,430),(1128,468)]
P_FRONT = FRONT_TOP + [(1135,492),(1166,515),(1172,560),(1160,592),(1130,606),(1100,606),(1050,603),(1035,616),
          (1000,628),(940,632),(918,642),(830,642),(795,634),(768,612),(768,590),(785,572),(786,552),(775,531),
          (360,531),(355,550),(250,542),(175,532),(172,600),(60,648),(0,655)]
P_GROUND = [(x, y+14) for x, y in FRONT_TOP[:15]] + [(1100,500),(1127,476),(1200,468),(1272,461),(1344,456),(1344,756),(0,756)]
P_CHURCH = [(812,300),(905,298),(912,285),(925,268),(937,260),(938,248),(941,240),(948,240),(950,250),(952,260),
            (965,270),(977,290),(980,310),(997,325),(997,226),(1017,212),(1021,188),(1029,188),(1032,212),(1048,226),
            (1050,300),(1050,372),(1040,385),(1060,405),(1082,440),(1090,467),(1085,500),(1000,520),(880,520),
            (830,500),(800,485),(797,440),(812,400)]
P_TOWN = [(0,146),(62,150),(66,156),(100,155),(158,153),(162,165),(168,196),(222,196),(228,205),(240,200),(241,180),
          (271,179),(274,200),(290,208),(305,205),(306,182),(340,178),(372,183),(436,186),(433,150),(418,112),(415,62),
          (456,60),(457,40),(500,40),(502,74),(540,70),(582,76),(585,92),(636,94),(637,36),(666,36),(668,100),(704,100),
          (707,150),(706,192),(712,245),(745,243),(747,238),(766,238),(768,270),(782,275),(784,300),(812,305),(815,312),
          (815,600),(0,600)]
P_UPPER = [(405,30),(720,30),(720,196),(680,192),(640,196),(583,192),(578,170),(560,163),(540,172),(522,190),(436,190),(405,190)]
P_MID = [(290,300),(290,240),(300,200),(320,175),(350,145),(385,107),(417,82),(452,50),(472,30),(497,0),(1210,0),
         (1210,240),(1190,300),(1175,350),(1150,400),(1125,440),(1100,480),(290,480)]

m_front, m_ground, m_church = poly(P_FRONT), poly(P_GROUND), poly(P_CHURCH)
m_townu = poly(P_TOWN)
m_upper = cv2.bitwise_and(m_townu, poly(P_UPPER))
m_town = cv2.bitwise_and(m_townu, cv2.bitwise_not(m_upper))
m_mid = poly(P_MID)
m_far = np.full((H, W), 255, np.uint8)
order = [('far', m_far), ('mid', m_mid), ('upper', m_upper), ('town', m_town), ('church', m_church),
         ('ground', m_ground), ('front', m_front)]

def save_webp(name, bgr, alpha=None, q=82):
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    if alpha is None:
        Image.fromarray(rgb).save(f'{OUT}/{name}.webp', quality=q, method=6)
    else:
        Image.fromarray(np.dstack([rgb, alpha])).save(f'{OUT}/{name}.webp', quality=q, method=6, alpha_quality=90)
    print(name, os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB')

REACH = 34   # how far a layer continues under the layers in front of it, px
for i, (name, m) in enumerate(order):
    nearer = np.zeros((H, W), np.uint8)
    for _, n in order[i+1:]:
        nearer = cv2.bitwise_or(nearer, n)
    own = cv2.bitwise_and(m, cv2.bitwise_not(nearer))
    hole = dil(nearer, 5)
    if name == 'far':
        # the far sheet is opaque: fill the whole covered area, then calm the deep interior
        small = cv2.resize(img, (W//2, H//2), interpolation=cv2.INTER_AREA)
        hs = cv2.resize(hole, (W//2, H//2), interpolation=cv2.INTER_NEAREST)
        fill = cv2.resize(cv2.inpaint(small, hs, 6, cv2.INPAINT_TELEA), (W, H), interpolation=cv2.INTER_CUBIC)
        fill = cv2.GaussianBlur(fill, (0, 0), 5)
        a = feather(hole, 2)[..., None] / 255.0
        out = (img * (1 - a) + fill * a).astype(np.uint8)
        save_webp(name, out, None, q=88)
        layers = {name: (out, None)}
        continue
    visible = cv2.bitwise_or(own, cv2.bitwise_and(nearer, dil(own, REACH)))
    work = cv2.bitwise_and(hole, dil(visible, 6))
    out = cv2.inpaint(img, work, 5, cv2.INPAINT_TELEA) if work.any() else img.copy()
    soft = {'mid': 3.0, 'ground': 2.0}.get(name, 1.1)
    alpha = feather(ero(visible, 1) if soft < 2 else visible, soft)
    # keep colour under transparent pixels close to the edge colour so that filtering never pulls in garbage
    keep = dil(visible, 8)
    out = cv2.inpaint(out, cv2.bitwise_and(cv2.bitwise_not(visible), keep), 3, cv2.INPAINT_TELEA)
    out[keep == 0] = (227, 238, 243)
    save_webp(name, out, alpha, q=90)
    layers[name] = (out, alpha)

# ---- data maps (half size is plenty: they are all soft) -----------------------------------------
# the sea: a hand-placed shoreline (pale washes near the sand cannot be told from paper by colour)
hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
P_SEA = [(150,756),(205,745),(290,722),(370,700),(376,678),(408,668),(412,640),(408,612),(418,600),(430,606),(432,640),
         (440,655),(445,668),(500,672),(550,661),(600,646),(670,627),(722,616),(767,609),(790,620),(830,640),(918,640),
         (1000,626),(1050,602),(1130,604),(1160,590),(1170,560),(1166,515),(1135,492),(1127,476),(1200,468),(1272,461),
         (1344,456),(1344,756)]
sea = cv2.bitwise_and(poly(P_SEA), m_ground)
BOATS = [(577,678,20),(490,706,20),(620,701,32),(665,658,18),(756,648,20),(821,676,22),(901,671,17),(959,672,22),(1043,645,22)]
bob = np.zeros((H, W), np.uint8)
for x, y, r in BOATS:
    cv2.ellipse(bob, (x, y), (r, int(r*.72)), 0, 0, 360, 255, -1)
# shore distance: from sand and rock, never from the edges of the sheet
land = (sea < 128) | (ero(m_front, 3) > 0)
land[:, :3] = False; land[:, -3:] = False; land[-3:, :] = False; land[:460, :] = False
dist = cv2.distanceTransform((~land).astype(np.uint8), cv2.DIST_L2, 5)
shore = np.clip(dist / 48.0, 0, 1)
P_UMB = [(428,546),(792,538),(796,598),(700,626),(560,642),(452,652),(436,600)]
bright = ((hsv[..., 2] > 222) & (hsv[..., 1] < 40)) | (hsv[..., 1] > 110)
umb = cv2.bitwise_and(poly(P_UMB), (bright*255).astype(np.uint8))
umb = feather(dil(umb, 2), 2.5)
# blue channel: things that move as a piece — boats (on the water) and umbrellas (on the sand)
aux1 = np.dstack([feather(sea, 1.5), (shore*255).astype(np.uint8), np.maximum(feather(bob, 4), umb)])
aux2 = np.dstack([feather(spl0, 2), np.zeros((H, W), np.uint8), np.zeros((H, W), np.uint8)])
for n, a in (('aux-sea', aux1), ('aux-paint', aux2)):
    Image.fromarray(a).resize((W//2, H//2), Image.LANCZOS).save(f'{OUT}/{n}.webp', lossless=True, method=6)  # lossless: lossy chroma would leak one map into another
    print(n, os.path.getsize(f'{OUT}/{n}.webp') // 1024, 'KB')
Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)).save(f'{OUT}/still.webp', quality=80, method=6)
print('total', sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) // 1024, 'KB')

if DBG:
    os.makedirs(DBG, exist_ok=True)
    cols = [(200,200,200),(80,200,80),(255,120,0),(0,120,255),(255,0,255),(0,220,220),(255,230,0)]
    ov = cv2.cvtColor(img, cv2.COLOR_BGR2RGB).astype(np.float32)
    lab = np.zeros((H, W), np.int32)
    for i, (name, m) in enumerate(order):
        lab[m > 0] = i
    for i, c in enumerate(cols):
        ov[lab == i] = ov[lab == i]*.55 + np.array(c)*.45
    Image.fromarray(ov.astype(np.uint8)).save(f'{DBG}/regions.png')
    for name, (o, a) in layers.items():
        if a is None: Image.fromarray(cv2.cvtColor(o, cv2.COLOR_BGR2RGB)).save(f'{DBG}/L_{name}.png'); continue
        af = a[..., None]/255.0
        bg = np.array([255, 0, 255])
        Image.fromarray((cv2.cvtColor(o, cv2.COLOR_BGR2RGB)*af + bg*(1-af)).astype(np.uint8)).save(f'{DBG}/L_{name}.png')
    Image.fromarray(aux1).save(f'{DBG}/aux1.png'); Image.fromarray(aux2).save(f'{DBG}/aux2.png')
