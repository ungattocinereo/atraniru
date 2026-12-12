# Height maps of the ground, the outline of the quay, and the lists of trees and rocks.
import numpy as np, cv2
from scipy import ndimage as ndi
from comp import comps
from hmap import raster

np.random.seed(2)
Ht, Ct, _ = raster(['terrain'], dens=12); np.savez('out/hm_terrain.npz', H=Ht, C=Ct)
Hs, Cs, _ = raster(['shore'], dens=30); np.savez('out/hm_shore.npz', H=Hs, C=Cs)

# the quay: everything of the shore mesh that stands higher than 10 m
plat = Hs > 10
lab, n = ndi.label(plat); sz = ndi.sum(plat, lab, range(1, n + 1))
m = (lab == 1 + np.argmax(sz)).astype(np.uint8)
np.save('out/platmask.npy', cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)))

for name in ['props', 'town', 'landmarks', 'shore']:
    p, c, i, tl, k = comps(name)
    col = (c[i[:, 0], :3] + c[i[:, 1], :3] + c[i[:, 2], :3]) / 3
    cnt = np.bincount(tl); o = np.argsort(tl, kind='stable'); bd = np.searchsorted(tl[o], np.arange(k + 1))
    trees, rocks = [], []
    for l in range(k):
        if cnt[l] < 12: continue
        s = o[bd[l]:bd[l + 1]]; v = p[i[s]].reshape(-1, 3); mn = v.min(0); mx = v.max(0); d = mx - mn; cm = col[s].mean(0)
        if cm[1] > cm[0] * 1.15 and cm[1] > cm[2] * 1.2 and d[1] > 1.5 and max(d[0], d[2]) < 14:
            trees.append((*((mn + mx) / 2)[[0, 2]], mn[1], d[1], max(d[0], d[2]), *cm))
        if name == 'shore' and 55 < cnt[l] < 110 and abs(cm[0] * 255 - 195) < 14 and abs(cm[2] * 255 - 134) < 12 and d[1] > 2:
            rocks.append((*((mn + mx) / 2), *(d / 2)))
    np.save(f'out/trees_{name}.npy', np.array(trees)); np.save(f'out/rocks_{name}.npy', np.array(rocks))
    print(name, 'trees', len(trees), 'rocks', len(rocks))
