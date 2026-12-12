from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
valid=(H>-50)&(H>G+1.2)
idx=np.arange(H.size).reshape(H.shape);pairs=[]
for sa,sb in [((slice(None),slice(0,-1)),(slice(None),slice(1,None))),((slice(0,-1),slice(None)),(slice(1,None),slice(None)))]:
    m=valid[sa]&valid[sb]&(np.abs(H[sa]-H[sb])<0.55)&((N[sa]*N[sb]).sum(-1)>0.93)
    pairs.append(np.stack([idx[sa][m],idx[sb][m]],1))
pairs=np.concatenate(pairs)
k,lab=connected_components(coo_matrix((np.ones(len(pairs)),(pairs[:,0],pairs[:,1])),shape=(H.size,H.size)),directed=False)
lab=lab.reshape(H.shape);lab[~valid]=-1
cnt=np.bincount(lab[valid],minlength=k)
# keep regions with >=14 cells that survive a 1-cell erosion (not a thin wall)
er=ndi.binary_erosion(valid)  # placeholder
keep=[]
objs=ndi.find_objects(lab+1)
for r in np.where(cnt>=14)[0]:
    sl=objs[r]
    if sl is None: continue
    sl=tuple(slice(max(s.start-1,0),s.stop+1) for s in sl)
    m=lab[sl]==r
    if ndi.binary_erosion(m).sum()>=4: keep.append(r)
remap=-np.ones(k,int);remap[keep]=np.arange(len(keep));nreg=len(keep)
L=np.where(lab>=0,remap[np.maximum(lab,0)],-1)
small=valid&(L<0)
dist,(iy,ix)=ndi.distance_transform_edt(L<0,return_indices=True)
fill=small&(dist<=2.5);L[fill]=L[iy[fill],ix[fill]]
