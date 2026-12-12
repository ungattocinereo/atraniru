import numpy as np
from comp import load
from PIL import Image
X0,X1,Z0,Z1,S=-215,145,-290,95,0.5
W=int((X1-X0)/S);Hh=int((Z1-Z0)/S)
def raster(names,dens=40,filt=None):
    H=np.full((Hh,W),-99,np.float32);C=np.zeros((Hh,W,3),np.float32);N=np.zeros((Hh,W,3),np.float32)
    for n in names:
        p,c,i=load(n)
        a,b,cc=p[i[:,0]],p[i[:,1]],p[i[:,2]]
        nr=np.cross(b-a,cc-a);ar=np.linalg.norm(nr,axis=1)/2;nr/=(2*ar[:,None]+1e-12)
        col=(c[i[:,0],:3]+c[i[:,1],:3]+c[i[:,2],:3])/3
        keep=ar>0
        if filt is not None: keep&=filt(n,a,b,cc,nr,col)
        idx=np.where(keep)[0]
        k=np.maximum(1,np.ceil(ar[idx]*dens)).astype(int);k=np.minimum(k,200000)
        ti=np.repeat(idx,k);r1=np.sqrt(np.random.rand(len(ti)));r2=np.random.rand(len(ti))
        pts=a[ti]*(1-r1)[:,None]+b[ti]*(r1*(1-r2))[:,None]+cc[ti]*(r1*r2)[:,None]
        gx=((pts[:,0]-X0)/S).astype(int);gz=((pts[:,2]-Z0)/S).astype(int)
        ok=(gx>=0)&(gx<W)&(gz>=0)&(gz<Hh);gx,gz,ti,y=gx[ok],gz[ok],ti[ok],pts[ok,1]
        o=np.argsort(y);gx,gz,ti,y=gx[o],gz[o],ti[o],y[o]
        m=y>H[gz,gx]  # approximate; last (highest) wins
        H2=H.copy();H2[gz,gx]=np.maximum(H[gz,gx],0)  # placeholder
        cur=H[gz,gx]
        sel=y>=cur
        H[gz[sel],gx[sel]]=y[sel];C[gz[sel],gx[sel]]=col[ti[sel]];N[gz[sel],gx[sel]]=nr[ti[sel]]
    return H,C,N
if __name__=='__main__':
    np.random.seed(1)
    Ht,Ct,Nt=raster(['town','landmarks']);np.savez('out/hm_town.npz',H=Ht,C=Ct,N=Nt)
    Hg,Cg,Ng=raster(['terrain','shore']);np.savez('out/hm_ground.npz',H=Hg,C=Cg,N=Ng)
    def show(H,C,fn):
        v=np.clip((H+5)/160,0,1);im=np.dstack([v,v,v])*0.5+C*0.5;im[H<-50]=1
        Image.fromarray((im*255).astype(np.uint8)).save(fn,quality=85)
    show(Ht,Ct,'out/hm_town.jpg');show(Hg,Cg,'out/hm_ground.jpg')
    print(W,Hh,(Ht>-50).mean())
