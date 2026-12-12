import numpy as np, cv2, json
from scipy import ndimage as ndi
from hmap import X0,Z0,S,W,Hh
R=json.load(open('out/regs.json'))['regs']
Ht=np.load('out/hm_terrain.npz')['H'];sh=np.load('out/hm_shore.npz');Hs,Cs=sh['H'],sh['C']
hexc=lambda c:'%02x%02x%02x'%tuple(int(np.clip(np.nan_to_num(v,nan=0.85),0,1)*255+.5) for v in c)
town=[]
for k,r in enumerate(R):
    P=np.array(r['p']);c=P.mean(0)*S+[X0,Z0];top=r['top'];roof=np.array(r['roof'])
    if 131==k: continue                                   # bell tower: drawn by hand
    if 159==k or 153==k: continue                         # domes: drawn by hand
    green=roof[1]>roof[0]*1.1 and roof[1]>roof[2]*1.2
    church=(55<c[0]<92 and -50<c[1]<8 and top>30)
    win=0 if (church or green) else 1
    kind=2 if green else 0
    if k==168: win=2;kind=3
    pl=r['pl']
    pts=[int(v) for xy in P for v in (xy[0]+int(X0/S),xy[1]+int(Z0/S))]
    town.append([kind,win,hexc(r['wall']),hexc(roof),round(r['base'],1),round(pl[0]*1000),round(pl[1]*1000),round(pl[2],1),pts])
# ground grid 4 m
G=np.where(Ht>-50,Ht,-4.0)
beach=(Hs>-50)&(Hs<10)
G=np.where(beach,np.maximum(G,np.minimum(Hs,3.3)),G)
c=8;gh=G[:Hh//c*c,:W//c*c].reshape(Hh//c,c,W//c,c);gh=np.median(gh.transpose(0,2,1,3).reshape(Hh//c,W//c,-1),-1)
sand=beach[:Hh//c*c,:W//c*c].reshape(Hh//c,c,W//c,c).mean((1,3))>0.4
A='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz+-'
q=np.clip(np.round((gh+6)/0.25),0,4095).astype(int)
gs=''.join(A[v>>6]+A[v&63] for v in q.ravel())
ss=''.join(A[int(''.join('1' if b else '0' for b in row[i:i+6]).ljust(6,'0'),2)] for row in sand for i in range(0,sand.shape[1],6))
# quay platform + asphalt
def poly(mask,eps=1.5,minarea=60):
    cs,_=cv2.findContours(mask.astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE);out=[]
    for cc in cs:
        if cv2.contourArea(cc)<minarea: continue
        out.append(cv2.approxPolyDP(cc,eps,True)[:,0,:])
    return out
Hfill=Hs.copy();bad=~(Hs>10);_,(iy,ix)=ndi.distance_transform_edt(bad,return_indices=True);Hfill=Hs[iy,ix]
Hfill=ndi.median_filter(np.where(Hfill>19,15.5,Hfill),5)
def withy(P,dy=0): return [v for x,y in P for v in (int(x+int(X0/S)),int(y+int(Z0/S)),round(float(Hfill[min(y,Hh-1),min(x,W-1)])+dy,1))]
plat=np.load('out/platmask.npy')
quay=[withy(p) for p in poly(plat)]
lum=Cs.mean(-1);asp=(Hs>10)&(Hs<19)&(lum<0.36)&(Cs[...,0]<0.45)
asp=cv2.morphologyEx(asp.astype(np.uint8),cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
road=[withy(p) for p in poly(asp,1.2,300)]
rocks=np.load('out/rocks_shore.npy');rocks=[[round(float(v),1) for v in r] for r in rocks]
trees=np.concatenate([np.load(f'out/trees_{n}.npy').reshape(-1,8) for n in ['town','props','landmarks','shore']])
trees=[[round(float(t[0]),1),round(float(t[1]),1),round(float(t[2]),1),round(float(t[3]),1),round(float(t[4]),1)] for t in trees]
m=json.load(open('../../../public/models/atrani-blender/manifest.json'))
arches=[[*a['ends'][0],*a['ends'][1],a['crown']] for a in m['festival']['arches']]
D=dict(town=town,grid=dict(x0=X0,z0=Z0,cell=c*S,w=W//c,h=Hh//c,h64=gs,sand=ss),quay=quay,road=road,rocks=rocks,trees=trees,arches=arches)
json.dump(D,open('out/data.json','w'),separators=(',',':'))
import os;print(os.path.getsize('out/data.json'),len(town),'prisms',len(quay),'quay polys',[len(q)//3 for q in quay],'road',[len(q)//3 for q in road],len(rocks),len(trees))
