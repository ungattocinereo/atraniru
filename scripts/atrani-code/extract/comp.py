import numpy as np, sys
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
def load(n):
    p=np.fromfile(f'out/{n}.pos.f32',np.float32).reshape(-1,3); c=np.fromfile(f'out/{n}.col.f32',np.float32).reshape(-1,4); i=np.fromfile(f'out/{n}.idx.u32',np.uint32).reshape(-1,3)
    return p,c,i
def comps(n,q=0.03):
    p,c,i=load(n)
    key=np.round(p/q).astype(np.int64); _,inv=np.unique(key,axis=0,return_inverse=True); inv=inv.ravel()
    t=inv[i]; nv=inv.max()+1
    r=np.concatenate([t[:,0],t[:,1]]); cc=np.concatenate([t[:,1],t[:,2]])
    g=coo_matrix((np.ones(len(r)),(r,cc)),shape=(nv,nv))
    k,lab=connected_components(g,directed=False)
    return p,c,i,lab[t[:,0]],k
if __name__=='__main__':
    for n in ['town','landmarks','props','shore']:
        p,c,i,tl,k=comps(n)
        cnt=np.bincount(tl)
        print(n,'components',k,'tri/comp top',np.sort(cnt)[::-1][:15])
