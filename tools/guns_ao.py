"""Bakes how open each gun vertex is to the sky into the spare fourth number of its normal (public/guns/hd/NN.bin).
Run after guns_hd.py: python tools/guns_ao.py [gun numbers]   Each gun is posed in its idle, drawn as depth from 96 directions, and every
vertex counts, weighted by the angle, from how many of them it is visible."""
import json,os,sys,zipfile,time,numpy as np
from concurrent.futures import ProcessPoolExecutor
G=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));RES=320
def bake(a):
    i,info=a;z=zipfile.ZipFile(G+'/public/guns/'+info['file']);b=z.read(z.namelist()[0]);raw=np.frombuffer(b,np.uint32);f=np.frombuffer(b,np.float32);N=info['vertices'];nb=info['stride']//3
    v=raw[:N*6].reshape(N,6);bone=v[:,3]>>24;P=f[:N*6].reshape(N,6)[:,:3].astype(np.float32);uv0=(v[:,5]&0x8000)>0
    row=N*6+info['count']+info['clips']['idle'][0]*nb*12;M=f[row:row+nb*12].reshape(nb,3,4);path=f'{G}/public/guns/hd/{i:02d}.bin';h=np.fromfile(path,np.uint8);n16=h[N*8:N*16].view('<i2').reshape(N,4)
    P=np.einsum('nij,nj->ni',M[bone,:,:3],P)+M[bone,:,3];Q=np.einsum('nij,nj->ni',M[bone,:,:3],n16[:,:3]/32767.);Q/=np.maximum(np.linalg.norm(Q,axis=1,keepdims=True),1e-6)
    I=raw[N*6:N*6+info['count']].reshape(-1,3).astype(int);I=I[~uv0[I[:,0]]];rng=np.random.default_rng(i);A=P[I[:,0]];E1=P[I[:,1]]-A;E2=P[I[:,2]]-A;ar=np.linalg.norm(np.cross(E1,E2),axis=1);keep=np.where(~uv0)[0]
    # leave parked spares, far off, out of the picture box
    lo,hi=np.percentile(P[keep],[.2,99.8],axis=0);c=(lo+hi)/2;R=np.linalg.norm(hi-lo)/2*1.02;K=600000;t=rng.choice(len(I),K,p=ar/ar.sum());u=rng.random((K,2));m=u.sum(1)>1;u[m]=1-u[m];S=(A[t]+E1[t]*u[:,:1]+E2[t]*u[:,1:]).astype(np.float32);S=S[(np.abs(S-c)<R).all(1)]-c
    X=P[keep]-c+Q[keep]*R*.004;X=X.astype(np.float32);qn=Q[keep].astype(np.float32);seen=np.zeros(len(keep),np.float32);tot=np.zeros(len(keep),np.float32);D=96
    for k in range(D):
        y=1-2*(k+.5)/D;r=np.sqrt(1-y*y);p=k*2.399963;d=np.array([r*np.cos(p),y,r*np.sin(p)],np.float32);s=np.cross(d,[0,1,0] if abs(y)<.9 else [1,0,0]);s/=np.linalg.norm(s);w=np.cross(d,s);B=np.stack([s,w,d],1).astype(np.float32)
        a=S@B;g=((a[:,:2]/R+1)*.5*RES).astype(np.int32).clip(0,RES-1);cell=g[:,0]*RES+g[:,1];o=np.argsort(a[:,2],kind='stable');Z=np.full(RES*RES,-1e9,np.float32);Z[cell[o]]=a[o,2]
        x=X@B;g=((x[:,:2]/R+1)*.5*RES).astype(np.int32).clip(0,RES-1);l=np.maximum(qn@d,0);seen+=l*(Z[g[:,0]*RES+g[:,1]]<x[:,2]+R*.012);tot+=l
    ao=np.zeros(N);ao[keep]=seen/np.maximum(tot,1e-6);n16[:,3]=(ao*32767).astype(np.int16);h.tofile(path);return i,np.percentile(ao[keep],[5,25,50,75,95]).round(2).tolist()
if __name__=='__main__':
    t=time.time();rack=json.load(open(G+'/public/guns/rack.json',encoding='utf8'))['rack'];only=[int(a) for a in sys.argv[1:]]
    with ProcessPoolExecutor(4) as ex:
        for r in ex.map(bake,[x for x in enumerate(rack) if not only or x[0] in only]):
            if only or r[0]%11==0:print(r,flush=True)
    print('done',round(time.time()-t),'s')
