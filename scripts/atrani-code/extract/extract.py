import numpy as np, cv2, json
from scipy import ndimage as ndi
from comp import load
from hmap import X0,Z0,S,W,Hh
d=np.load('out/hm_town.npz');H,C,N=d['H'],d['C'],d['N'];G=np.load('out/hm_ground.npz')['H']
exec(open('seg_core.py').read())   # -> L (labels), nreg
ys,xs=np.mgrid[0:Hh,0:W]
regs=[]
top=np.full(nreg,0.0)
planes=[]
for r in range(nreg):
    m=L==r; yy=ys[m];xx=xs[m];h=H[m]
    core=ndi.binary_erosion(m,iterations=1)
    if core.sum()>=8: hc=H[core];xc=xs[core];yc=ys[core]
    else: hc,xc,yc=h,xx,yy
    wx=X0+(xc+0.5)*S;wz=Z0+(yc+0.5)*S
    A=np.stack([wx,wz,np.ones_like(wx)],1)
    # robust plane fit
    sel=np.abs(hc-np.median(hc))<6
    co,_,_,_=np.linalg.lstsq(A[sel],hc[sel],rcond=None)
    res=hc[sel]-A[sel]@co
    slope=np.hypot(co[0],co[1])
    if slope<0.06 or len(hc)<30: co=np.array([0,0,np.median(hc)])
    planes.append(co);top[r]=np.median(hc)
planes=np.array(planes)
# wall colours
P,Cc,I=[],[],[]
pts=[];cols=[]
for n in ['town','landmarks']:
    p,c,i=load(n);a,b,cc=p[i[:,0]],p[i[:,1]],p[i[:,2]]
    nr=np.cross(b-a,cc-a);ar=np.linalg.norm(nr,axis=1)/2;nr/=(2*ar[:,None]+1e-12)
    col=(c[i[:,0],:3]+c[i[:,1],:3]+c[i[:,2],:3])/3
    idx=np.where((np.abs(nr[:,1])<0.35)&(ar>0.5))[0]
    k=np.maximum(1,np.ceil(ar[idx]*3)).astype(int);ti=np.repeat(idx,k)
    r1=np.sqrt(np.random.rand(len(ti)));r2=np.random.rand(len(ti))
    pts.append(a[ti]*(1-r1)[:,None]+b[ti]*(r1*(1-r2))[:,None]+cc[ti]*(r1*r2)[:,None]);cols.append(col[ti])
pts=np.concatenate(pts);cols=np.concatenate(cols)
gx=((pts[:,0]-X0)/S).astype(int);gz=((pts[:,2]-Z0)/S).astype(int)
ok=(gx>2)&(gx<W-3)&(gz>2)&(gz<Hh-3);gx,gz,pts,cols=gx[ok],gz[ok],pts[ok],cols[ok]
best=np.full(len(pts),-1);bt=np.full(len(pts),1e9)
for dy in range(-2,3):
    for dx in range(-2,3):
        r=L[gz+dy,gx+dx];t=np.where(r>=0,top[np.maximum(r,0)],1e9)
        okc=(r>=0)&(t>=pts[:,1]-0.3)&(t<bt)
        best[okc]=r[okc];bt[okc]=t[okc]
wallcol=np.zeros((nreg,3));
for r in range(nreg):
    s=cols[best==r]
    if len(s)>20:
        lum=s.mean(1);s=s[lum>np.percentile(lum,35)]
        wallcol[r]=np.median(s,0)
    else: wallcol[r]=[0.92,0.85,0.75]
out=[]
for r in range(nreg):
    m=(L==r).astype(np.uint8)
    m=cv2.dilate(m,np.ones((3,3),np.uint8))
    cs,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
    c=max(cs,key=cv2.contourArea)
    ap=cv2.approxPolyDP(c,1.3,True)[:,0,:]
    if len(ap)<3: continue
    rc=np.median(C[L==r],0)
    gmin=float(np.percentile(G[L==r],5))
    out.append(dict(p=[[int(x),int(y)] for x,y in ap],pl=[round(float(v),4) for v in planes[r]],top=round(float(top[r]),2),base=round(gmin,1),roof=[round(float(v),3) for v in rc],wall=[round(float(v),3) for v in wallcol[r]],area=int((L==r).sum())))
json.dump(dict(X0=X0,Z0=Z0,S=S,regs=out),open('out/regs.json','w'))
print(len(out),'regions; pts',sum(len(o['p']) for o in out),'pitched',sum(1 for o in out if o['pl'][0] or o['pl'][1]))
