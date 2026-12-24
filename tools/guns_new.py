"""Builds the weapons that are not in the original pack, on the hands and animations of the ones that are:
  67 AR-15    a separate model (ar15.zip) on the M4A1's bones, so it reloads with the M4A1's motions
  68 M61A1    six 20 mm barrels, clamps, rotor and housing made here, on the minigun's grips, drive motor, feeder and belt
  69 KARAMBIT a separate model (karambit-knife.zip) that hangs on her own finger, see src/knife.js
and gives gun 63, the Javelin, the launch unit its hands were made to hold.
Run: python tools/guns_new.py <folder>   The folder holds ar.npz and kar.npz (tools/blend_mesh.py) and their maps in ar/ and kar/.
Then: python tools/guns_ao.py 63 67 68 69   and, with the game running: node tools/bake-grips.mjs 63 67 68 69"""
import json,os,sys,zipfile,numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
G=os.path.dirname(os.path.dirname(os.path.abspath(__file__))).replace('\\','/')+'/public/guns/';SRC=sys.argv[1].replace('\\','/')+'/';RNG=np.random.default_rng(61)
rack=json.load(open(G+'rack.json',encoding='utf8'));hd=json.load(open(G+'hd/hd.json',encoding='utf8'));data=json.load(open(G+'data.json',encoding='utf8'));att=json.load(open(G+'att/att.json',encoding='utf8'))
unit=lambda v:np.asarray(v,float)/(np.linalg.norm(v,axis=-1,keepdims=True)+1e-12)
def turn(axis,a):x,y,z=unit(axis);c,s=np.cos(a),np.sin(a);K=np.array([[0,-z,y],[z,0,-x],[-y,x,0]]);return np.eye(3)+s*K+(1-c)*K@K
def pose(R=np.eye(3),t=(0,0,0),about=(0,0,0)):M=np.eye(4);M[:3,:3]=R;M[:3,3]=np.asarray(about)-R@np.asarray(about)+np.asarray(t);return M

class Bundle:
    """One gun: vertices with a bone and a material each, triangles, and one row of bone matrices per frame."""
    def __init__(s,i):
        s.info=json.loads(json.dumps(rack['rack'][i]));h=hd[str(i)];z=zipfile.ZipFile(G+s.info['file']);raw=np.frombuffer(z.read(z.namelist()[0]),np.uint32);N,C=s.info['vertices'],s.info['count'];s.nb=s.info['stride']//3
        s.V=raw[:N*6].reshape(N,6).copy();s.I=raw[N*6:N*6+C].reshape(-1,3).astype(np.int64);s.rows=raw[N*6+C:].copy().view(np.float32).reshape(-1,s.nb,12);s.more=[(n,z.read(n)) for n in z.namelist()[1:]];s.first=z.namelist()[0]
        b=open(f'{G}hd/{i:02d}.bin','rb').read();s.uv=np.frombuffer(b,'<f4',N*2).reshape(N,2).copy();s.n=np.frombuffer(b,'<i2',N*4,N*8).reshape(N,4).copy();s.t=np.frombuffer(b,'<i2',N*4,N*16).reshape(N,4).copy();s.mats=list(h['materials']);s.brass=h['brass'];s.bone0=h['bone'];s.m=np.full(N,-1)
        for a,c,k in h['runs']:s.m[a:a+c]=k
    P=property(lambda s:s.V[:,:3].copy().view(np.float32));bone=property(lambda s:s.V[:,3]>>24);hand=property(lambda s:(s.V[:,5]&0x8000)>0)
    def keep(s,ok):
        new=np.cumsum(ok)-1;t=ok[s.I].all(1);s.I=new[s.I[t]]
        for k in('V','uv','n','t','m'):setattr(s,k,getattr(s,k)[ok])
    def mat(s,name,color=None,mr=None,normal=None,mode='OPAQUE'):
        for k,m in enumerate(s.mats):
            if m['name']==name:return k
        s.mats.append({'name':name,'mode':mode,'color':color,'mr':mr,'normal':normal});return len(s.mats)-1
    def add(s,bone,mat,P,N,T,U):
        """Triangle corners; equal ones become one vertex."""
        P,N,T,U=[np.asarray(x,np.float32) for x in(P,N,T,U)];key=np.c_[np.round(P*4000),np.round(N*200),np.round(U*8192),np.sign(T[:,3:])].astype(np.int64);_,a,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);inv=inv.ravel();k=len(a);V=np.zeros((k,6),np.uint32);V[:,:3]=P[a].view(np.uint32);q=(np.round(unit(N[a])*127).astype(np.int64)&255);V[:,3]=q[:,0]|q[:,1]<<8|q[:,2]<<16|bone<<24
        s.I=np.r_[s.I,inv.reshape(-1,3)+len(s.V)];s.V=np.r_[s.V,V];s.uv=np.r_[s.uv,U[a]];s.n=np.r_[s.n,np.c_[np.round(unit(N[a])*32767),np.full(k,32767)].astype(np.int16)];s.t=np.r_[s.t,np.c_[np.round(unit(T[a,:3])*32767),np.sign(T[a,3])*32767].astype(np.int16)];s.m=np.r_[s.m,np.full(k,mat)]
    def save(s,i,name=None):
        o=np.argsort(s.m,kind='stable') if name else np.arange(len(s.m));back=np.empty(len(o),np.int64);back[o]=np.arange(len(o));V,uv,n,t,m=s.V[o],s.uv[o],s.n[o],s.t[o],s.m[o];I=back[s.I].astype(np.uint32)
        if name:s.info.update(name=name,file=f'{i:02d}-{name}.zip')
        s.info.update(vertices=len(V),count=int(I.size),stride=s.nb*3);b=V.tobytes()+I.tobytes()+s.rows.astype('<f4').tobytes()
        with zipfile.ZipFile(G+s.info['file'],'w',zipfile.ZIP_STORED) as z:
            for n_,d in [(s.first,b)]+([] if name else s.more):z.writestr(zipfile.ZipInfo(n_,(1980,1,1,0,0,0)),d)
        open(f'{G}hd/{i:02d}.bin','wb').write(uv.astype('<f4').tobytes()+n.astype('<i2').tobytes()+t.astype('<i2').tobytes());cut=np.r_[0,np.where(np.diff(m))[0]+1,len(m)];runs=[[int(a),int(b-a),int(m[a])] for a,b in zip(cut[:-1],cut[1:]) if m[a]>=0];used=sorted({r[2] for r in runs}) if name else range(len(s.mats))
        hd[str(i)]={'model':hd.get(str(i),{}).get('model',name),'materials':[s.mats[k] for k in used],'runs':[[a,c,list(used).index(k)] for a,c,k in runs],'brass':s.brass,'bone':s.bone0}
        while len(rack['rack'])<=i:rack['rack'].append(None);rack['kit'].append(None)
        rack['rack'][i]=s.info;print(i,s.info['name'],len(V),'vertices',I.size//3,'triangles')

# ---- shapes: each gives triangle corners as position, normal, tangent, uv in inches / TILE
TILE=6.
def flat(q,n=None):
    """Quads (k,4,3) with a normal per corner."""
    q=np.asarray(q,float);n=np.repeat(unit(np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]))[:,None],4,1) if n is None else np.asarray(n,float);i=[0,1,2,0,2,3];P=q[:,i].reshape(-1,3);N=n[:,i].reshape(-1,3);f=unit(np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]));T=np.repeat(unit(q[:,1]-q[:,0]),6,0);B=np.cross(np.repeat(f,6,0),T);U=np.c_[(P*T).sum(1),-(P*B).sum(1)]/TILE;return P,N,np.c_[T,np.ones(len(P))],U
def join(*l):return tuple(np.concatenate(x) for x in zip(*l))
def lathe(prof,seg=48,sharp=28):
    """prof: (z, radius) from back to front, about z. Edges sharper than `sharp` degrees stay hard."""
    prof=np.asarray(prof,float);d=unit(np.diff(prof,axis=0));fn=np.c_[-d[:,1],d[:,0]];a=np.linspace(0,2*np.pi,seg+1);out=[];s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(prof,axis=0),axis=1))]
    for k in range(len(d)):
        if np.abs(prof[k+1]-prof[k]).sum()<1e-6:continue
        ends=[]
        for j,o in((k,k-1),(k+1,k+1)):
            m=fn[k]
            if 0<=o<len(d) and fn[k]@fn[o]>np.cos(np.radians(sharp)):m=unit(fn[k]+fn[o])
            ends.append(m)
        def ring(j,m):z,r=prof[j];return np.c_[r*np.cos(a),r*np.sin(a),np.full(seg+1,z)],np.c_[m[1]*np.cos(a),m[1]*np.sin(a),np.full(seg+1,m[0])]
        (p0,n0),(p1,n1)=ring(k,ends[0]),ring(k+1,ends[1]);q=np.stack([p0[:-1],p0[1:],p1[1:],p1[:-1]],1);n=np.stack([n0[:-1],n0[1:],n1[1:],n1[:-1]],1);i=[0,1,2,0,2,3];rr=max(prof[k,1],prof[k+1,1],.3);u=a*max(1,round(2*np.pi*rr/TILE))/(2*np.pi)
        U=np.stack([np.c_[u[:-1],np.full(seg,s[k]/TILE)],np.c_[u[1:],np.full(seg,s[k]/TILE)],np.c_[u[1:],np.full(seg,s[k+1]/TILE)],np.c_[u[:-1],np.full(seg,s[k+1]/TILE)]],1);t=np.c_[-np.sin(a),np.cos(a),0*a,np.ones(seg+1)];T=np.stack([t[:-1],t[1:],t[1:],t[:-1]],1)
        P,N,T,U=[x[:,i].reshape(len(q)*6,-1) for x in(q,n,T,U)];A=np.linalg.norm(np.cross(P[1::3]-P[::3],P[2::3]-P[::3]),axis=1)>1e-9;A=np.repeat(A,3);out.append((P[A],N[A],T[A],U[A]))
    return join(*out)
def box(size,c=(0,0,0),r=.06):
    """A box with rounded edges."""
    h=np.asarray(size,float)/2;r=min(r,h.min()*.9);Q=[];Ns=[];ax=np.eye(3)
    for k in range(3):
        for s in(1,-1):
            u,v=ax[(k+1)%3],ax[(k+2)%3];n=ax[k]*s;w=[(-1,-1),(1,-1),(1,1),(-1,1)];w=w if s>0 else w[::-1];Q.append([n*h+u*a*(h-r)+v*b*(h-r) for a,b in w]);Ns.append([n]*4)
    for k in range(3):
        u,v=ax[(k+1)%3],ax[(k+2)%3]
        for a in(1,-1):
            for b in(1,-1):
                A=u*a*h+v*b*(h-r);B=u*a*(h-r)+v*b*h;e=ax[k]*(h-r);q=[A-e,B-e,B+e,A+e];n=[u*a,v*b,v*b,u*a]
                if a*b<0:q=q[::-1];n=n[::-1]
                Q.append(q);Ns.append(n)
    P,N,T,U=flat(Q,Ns);C=[]
    for a in(1,-1):
        for b in(1,-1):
            for d in(1,-1):
                g=np.array([a,b,d],float);t=[g*(h-r)+ax[k]*g[k]*r for k in range(3)];n=[ax[k]*g[k] for k in range(3)]
                if a*b*d<0:t=t[::-1];n=n[::-1]
                C.append((np.array(t),np.array(n),np.tile(np.r_[unit(t[1]-t[0]),1],(3,1)),np.array(t)[:,:2]/TILE))
    P,N,T,U=join((P,N,T,U),*C);return P+np.asarray(c),N,T,U
def move(m,M):P,N,T,U=m;R=M[:3,:3];return P@R.T+M[:3,3],N@R.T,np.c_[T[:,:3]@R.T,T[:,3]],U
at=lambda x,y,z,R=np.eye(3):pose(R,(x,y,z))
bolts=lambda n,r,z,s=.16,h=.14,a0=0:join(*[move(lathe([(0,0),(0,s),(h*.7,s),(h,s*.75),(h,0)][::1],6,5),at(r*np.cos(a),r*np.sin(a),z)) for a in a0+np.arange(n)*2*np.pi/n])
def check(m,name):
    P,N,*_=m;n=np.cross(P[1::3]-P[::3],P[2::3]-P[::3]);bad=((n*N[::3]).sum(1)<0).mean();assert bad<.02,(name,'inside out',bad);return m

# ---- surfaces
def noise(n,cells,seed):
    r=np.random.default_rng(seed).random((cells,cells));x=np.arange(n)*cells/n;i=x.astype(int);f=x-i;f=f*f*(3-2*f);a,b=np.meshgrid(i,i,indexing='ij');u,v=np.meshgrid(f,f,indexing='ij');w=lambda p,q:r[p%cells,q%cells];return (w(a,b)*(1-u)+w(a+1,b)*u)*(1-v)+(w(a,b+1)*(1-u)+w(a+1,b+1)*u)*v
def webp(a,name,q=92):Image.fromarray(np.clip(a,0,255).astype(np.uint8)).save(G+'hd/'+name,quality=q,method=6);return name
def bumps(h,k):gy,gx=np.gradient(np.pad(h,1,mode='wrap'));gx,gy=gx[1:-1,1:-1]*k,gy[1:-1,1:-1]*k;n=unit(np.stack([-gx,gy,np.ones_like(gx)],-1));return n*127.5+127.5
def made(name):
    f=[name+k for k in('_c.webp','_mr.webp','_n.webp')];return f if '--fresh' not in sys.argv and all(os.path.exists(G+'hd/'+x) for x in f) else None
def surface(name,color,rough,metal,chip,bare=(.46,.45,.43),grain=1.,n=1024):
    """A worn coat over steel: fine grain, long faint scratches, stains, and chips where it has gone."""
    if made(name):return made(name)
    f=sum(noise(n,c,k+len(name))*w for k,(c,w) in enumerate([(256,.35),(64,.2),(16,.25),(6,.2)]));fine=np.random.default_rng(5).random((n,n));m=Image.new('L',(n,n),0);d=ImageDraw.Draw(m)
    for _ in range(170):
        x,y,a,l=*RNG.random(2)*n,RNG.normal(1.45,.5),RNG.exponential(70)+12;e=(x+np.cos(a)*l,y+np.sin(a)*l)
        for ox in(-n,0,n):
            for oy in(-n,0,n):d.line([(x+ox,y+oy),(e[0]+ox,e[1]+oy)],fill=int(RNG.integers(40,150)),width=1)
    scr=np.asarray(m,float)/255;c=sum(noise(n,q,q+3)*w for q,w in((90,.4),(40,.35),(9,.25)));worn=np.clip((c-(1-chip))*26,0,1);stain=noise(n,7,77)*.5+noise(n,19,78)*.5
    k=np.clip(worn+scr*.55,0,1)[...,None];base=np.asarray(color)*(.8+.32*f[...,None]+.1*(fine[...,None]-.5)*grain)*(1-.22*np.clip(stain-.5,0,1)[...,None]*2);col=base*(1-k)+np.asarray(bare)*(.8+.4*f[...,None])*k;r=rough+.16*(f-.5)+.12*(stain-.5)+.05*(fine-.5);r=r*(1-k[...,0])+.36*k[...,0];mt=metal*(1-k[...,0])+k[...,0]
    return webp(255*col**(1/2.2),name+'_c.webp'),webp(255*np.stack([np.ones_like(r),np.clip(r,.05,1),np.clip(mt,0,1)],-1),name+'_mr.webp'),webp(bumps(np.asarray(Image.fromarray((fine*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1)),float)/255*.9*grain-worn*.5-scr*.5+f*1.2,1.),name+'_n.webp',95)
def plate(name,lines,w=1024,h=448):
    im=Image.new('RGB',(w,h),(52,54,52));d=ImageDraw.Draw(im);d.rounded_rectangle((14,14,w-15,h-15),26,outline=(168,166,156),width=6)
    for x in(44,w-44):
        for y in(44,h-44):d.ellipse((x-15,y-15,x+15,y+15),fill=(120,118,112),outline=(30,30,30),width=3)
    y=58
    for t,s in lines:f=ImageFont.truetype('arialbd.ttf',s);d.text((w/2,y),t,font=f,fill=(196,193,182),anchor='ma');y+=s*1.28
    a=np.asarray(im,float);g=a.mean(-1)/255;f=noise(1024,30,9)[:h,:w];mr=np.stack([g*0+1,.44+.2*f,.35+.6*(g>.4)],-1);return webp(a*(.86+.25*f[...,None]),name+'_c.webp',95),webp(255*mr,name+'_mr.webp'),webp(bumps(g*1.6,1.4),name+'_n.webp',95)
def maps(name,color,rough,metal,normal,size,ao=None,fix=None):
    if made(name):return made(name)
    L=lambda f,m:np.asarray(Image.open(f).convert(m).resize((size,size),Image.LANCZOS),float);c=L(color,'RGB');r,m=L(rough,'L'),L(metal,'L');c,r,m=fix(c,r,m) if fix else (c,r,m);return webp(c,name+'_c.webp'),webp(np.stack([L(ao,'L') if ao else r*0+255,r,m],-1),name+'_mr.webp'),webp(L(normal,'RGB'),name+'_n.webp',95)
def loose(P):
    """Numbers the pieces that do not touch each other."""
    _,inv=np.unique(np.round(P/np.ptp(P,0).max()*20000).astype(int),axis=0,return_inverse=True);inv=inv.ravel();lab=np.arange(inv.max()+1);t=inv.reshape(-1,3)
    while True:
        m=lab[t].min(1);new=lab.copy()
        for k in range(3):np.minimum.at(new,t[:,k],m)
        new=new[new]
        if (new==lab).all():break
        lab=new
    return np.unique(lab[inv],return_inverse=True)[1]

def ar15():
    b=Bundle(0);d=np.load(SRC+'ar.npz');S=7.3;up=np.array([.0436,.999,0]);right=np.array([-.999,.0436,0]);fwd=np.array([0,0,1.]);O=np.array([-3.131,-2.898,0])+up*(1.25-.0)      # O: top of the rail, over the bore
    R=np.stack([-fwd,right,up],1);f=lambda p:(p-np.array([0,.0095,1.232]))*S@R.T+O+fwd*(14+.13*S);P,N,T,U=f(d['P']),d['N']@R.T,np.c_[d['T'][:,:3]@R.T,d['T'][:,3]*np.sign(np.linalg.det(R))],np.c_[d['U'][:,0],1-d['U'][:,1]];part=loose(d['P']);bone=np.full(len(P),27)
    for k in range(part.max()+1):
        s=part==k;lo,hi=d['P'][s].min(0),d['P'][s].max(0);c=(lo+hi)/2
        bone[s]=1 if hi[0]<-2.02 else 0 if hi[0]<-.01 and lo[0]<-.3 else 2 if hi[0]<.38 and c[2]<.55 else 22 if lo[0]>.92 and hi[0]<1.09 and lo[2]>1.16 else 21 if .5<lo[0] and hi[0]<.66 and hi[2]<.83 else 28 if lo[0]<-.1 and hi[0]>.5 and lo[2]>1 else 27
    sight=np.zeros(len(P),bool);tall=(P-O)@up
    for k in range(part.max()+1):s=part==k;sight[s]=tall[s].min()>-.35 and (P[s,2].min()>28 and P[s,2].max()<29.2 or P[s,2].min()>8.9 and P[s,2].max()<10)
    bone=np.where(np.isin(part,(57,62)),23,bone)+100*sight                                                  # the fire selector turns on its own: a bone nothing else uses
    hinge=np.array([-3.87,-2.93,13.]);lid=np.isin(part,(30,31,32,34));Q=turn([0,0,1],np.radians(148));P[lid]=(P[lid]-hinge)@Q.T+hinge;N[lid]=N[lid]@Q.T;T[lid,:3]=T[lid,:3]@Q.T          # the lid of the port hangs open on its rod, as after the first round
    import guns_paint as gp;steel={0,2,3,4,1,15,16,18,27,33,35,36,37,38,39,40,41,42,43,47,57,58,60,61,62,63,65,66,64,70,71,72,73};coat=lambda k:'bolt' if k==17 else 'bronze' if k==5 else 'steel' if k in steel or sight[part==k].any() else 'polymer' if k in(19,20,21,56) or k>=76 else 'black'
    ask=gp.letters([(True,13.45,-4.98,.32,'<>','cut'),(True,13.45,-5.36,.15,'DRYLINE','cut','bahnschrift.ttf'),(True,13.45,-5.56,.075,'DL-15   CAL. 5.56 MM','cut','bahnschrift.ttf'),(True,10.75,-4.62,.07,'SER. NO. DL 001567','cut','bahnschrift.ttf'),(True,9.27,-3.6,.1,'SEMI','red'),(True,10.1,-3.96,.1,'SAFE','white'),(True,8.44,-3.84,.1,'AUTO','red'),(True,12.3,-2.86,.13,'DRYLINE  ARMS','white','bahnschrift.ttf'),(False,13.45,-5.0,.13,'5.56 x 45 MM','cut','bahnschrift.ttf'),(False,13.45,-5.22,.07,'RANGE USE ONLY','cut','bahnschrift.ttf')])
    edge=gp.ridges(P,part);tone=lambda p,w:np.where(np.isin(w,(0,2,3,4)),np.clip((p[:,2]-29.6)/3.9,.02,1),0.)
    def coats(k,n,size):
        f='ar15_'+n.lower()
        if made(f):return made(f)
        s=d['M']==k;c,mr,nn=gp.paint(P[s],N[s],U[s],part[s],coat,a+n+'_Normal.png',size,ask,edge,tone);return webp(c,f+'_c.webp',94),webp(mr,f+'_mr.webp',94),webp(nn,f+'_n.webp',95)
    b.keep(b.hand);names=[str(x) for x in d['names']];a=SRC+'ar/Ar15_LOW_1_'
    from concurrent.futures import ThreadPoolExecutor as Pool
    with Pool(4) as pool:painted=list(pool.map(lambda x:coats(x[0],x[1],1024 if x[1]=='AR2' else 2048),enumerate(names)))
    for k,n in enumerate(names):
        s=d['M']==k;m=b.mat('ar15_'+n.lower(),*painted[k])
        for q in np.unique(bone[s]):
            v=s&(bone==q);mm=m
            if q==2 or q>=100:e=dict(b.mats[m]);e['name']='ar15_mag' if q==2 else 'ar15_sight';mm=next((i for i,x in enumerate(b.mats) if x['name']==e['name'] and x['color']==e['color']),None);mm=len(b.mats) if mm is None else mm;b.mats+= [e] if mm==len(b.mats) else []
            b.add(int(q)%100,mm,P[v],N[v],T[v],U[v])
            if q==2:M=lambda t:np.r_[np.array(att['guns'][0][t]['m']),[[0,0,0,1]]];X=M('j_mag2')@np.linalg.inv(M('j_mag1'));b.add(3,mm,P[v]@X[:3,:3].T+X[:3,3],N[v]@X[:3,:3].T,np.c_[T[v,:3]@X[:3,:3].T,T[v,3]],U[v])
    tip=P[bone==1];b.info['flash']=[float(x) for x in np.r_[f(np.array([[0,.0095,1.09]]))[0,:2],tip[:,2].max()]];v=P[part==57];c=(v.min(0)+v.max(0))/2;b.info['dial']={'bone':23,'at':[float(x) for x in c],'way':[float(x) for x in right]};b.save(67,'ar15');mag=P[bone==2];g=json.loads(json.dumps(att['guns'][0]));bore=np.array(b.info['flash']);g['tag_silencer']['m']=[[0,.0436,-.999,bore[0]],[0,.999,.0436,bore[1]],[1,0,0,float(tip[:,2].min())]];g['mag'].update(mats=['ar15_mag'],lo=mag.min(0).round(2).tolist(),hi=mag.max(0).round(2).tolist());g['past']=1
    h=P[bone==0];low=h[(h[:,2]>17)&(h[:,2]<24)][:,1].min()
    for t in('tag_folding_grip','tag_grip_attach'):g[t]['m'][1][3]=float(low);g[t]['gap']=.05
    g['side']=[float(h[:,0].min())-.02,-2.9,22.75];while_=len(att['guns'])
    for _ in range(while_,70):att['guns'].append(None)
    att['guns'][67]=g;att['mags']['67']=att['mags']['0'];rack['kit'][67]=['AR-15','SEMI',30,.11,.0125,19,-3.013,.258,.27,1];data['67']=dict(json.loads(json.dumps(data['0'])),RPM=545,RecoilSeed=1515);print('  flash',b.info['flash'])
    np.savez(SRC+'ar_placed.npz',P=P,bone=bone,part=part)

STEEL=dict(color=(.052,.053,.056),rough=.46,metal=.75,chip=.26,bare=(.27,.27,.26));PAINT=dict(color=(.088,.093,.086),rough=.56,metal=.2,chip=.27,bare=(.21,.21,.20));DRAB=dict(color=(.070,.078,.050),rough=.70,metal=.04,chip=.22,bare=(.12,.12,.11),grain=1.6)
def m61():
    b=Bundle(13);P=b.P;names=[m['name'] for m in b.mats];brl=(b.bone==0)&~b.hand;Q=P[brl];spin=[np.linalg.inv(np.vstack([w[2],[0,0,0,1]]))@np.vstack([w[0],[0,0,0,1]]) for w in b.rows[4:20].reshape(-1,b.nb,3,4)]      # how the old barrels turn in the body: what stays put is the axis
    A=np.concatenate([w[:3,:3]-np.eye(3) for w in spin]);axis=np.linalg.svd(A)[2][2];axis*=np.sign(axis[2]);cen=[np.linalg.lstsq(np.r_[A,np.eye(3)[2:]*10],np.r_[-np.concatenate([w[:3,3] for w in spin]),[200]],rcond=None)[0]]
    X=unit(np.cross([0,1,0],axis));Y=np.cross(axis,X);O=cen[0]-axis*(cen[0][2]-20)/axis[2];M=np.eye(4);M[:3,:3]=np.stack([X,Y,axis],1);M[:3,3]=O-axis*20;print('  axis',axis.round(4),'through',O.round(3))      # own space: z along the bore, 20 where the bracket is
    body=np.array([names[k]=='weapon_vm_lm_dblmg_body' if k>=0 else False for k in b.m]);ok=~brl&~body;tri=b.I[body[b.I[:,0]]].reshape(-1);lab=loose(P[tri]);
    for k in range(lab.max()+1):
        v=tri[lab==k];z=(P[v]-M[:3,3])@axis
        if z.min()>17.4:ok[v]=True
    b.keep(ok);steel,paint=b.mat('vulcan_steel',*surface('vulcan_steel',**STEEL)),b.mat('vulcan_housing',*surface('vulcan_housing',**PAINT));tag=b.mat('vulcan_plate',*plate('vulcan_plate',[('GUN, AUTOMATIC, 20 MM',62),('M61A1',104),('6 BARRELS   ROTARY   ELECTRIC FIRING',36),('ROTATE BY HAND ONLY WITH FEEDER CLEAR',32)]))
    put=lambda bone,mat,m,n='':b.add(bone,mat,*check(move(m,M),n))
    ring,tip=1.32,60.4                                                                                                                # six barrels, 40 inches of them ahead of the rotor
    barrel=lathe([(20.5,.0),(20.5,.6),(25.2,.6),(25.5,.54),(33.0,.52),(33.4,.49),(44.8,.46),(45.1,.43),(tip-1.7,.41),(tip-1.6,.47),(tip-.12,.47),(tip,.41),(tip,.395),(tip-.06,.39),(tip-2.2,.38),(tip-2.2,0)],28)
    for a in np.arange(6)*np.pi/3+np.pi/6:
        put(0,steel,move(barrel,at(ring*np.cos(a),ring*np.sin(a),0)),'barrel')
        for z in(26.6,28.2):put(0,steel,move(lathe([(z,.5),(z,.63),(z+.32,.63),(z+.32,.5)],24),at(ring*np.cos(a),ring*np.sin(a),0)),'collar')
    put(0,steel,lathe([(18.6,0),(18.6,1.7),(19.0,1.92),(22.3,1.92),(22.5,2.06),(23.5,2.06),(23.7,1.92),(24.1,1.62),(24.1,0)],60),'rotor')
    put(0,steel,lathe([(22,.0),(22,.52),(tip-3,.44),(tip-2.6,0)],20),'shaft')
    def clamp(z,r,w):
        put(0,steel,lathe([(z,0),(z,r-.22),(z+.12,r-.08),(z+.12,r),(z+w-.12,r),(z+w-.12,r-.08),(z+w,r-.22),(z+w,0)],72),'clamp')
        for k in range(6):
            a=k*np.pi/3;C,S_=np.cos(a),np.sin(a);R=turn([0,0,1],a);put(0,steel,move(box((.34,.62,w*.62),(0,0,0),.05),at(r*C,r*S_,z+w/2,R)),'lug');put(0,steel,move(lathe([(-w*.5-.1,0),(-w*.5-.1,.13),(-w*.5+.02,.17),(w*.5-.02,.17),(w*.5+.1,.13),(w*.5+.1,0)],6,5),at((r-.42)*C,(r-.42)*S_,z+w/2)),'clamp bolt')
    clamp(38.6,2.06,.95);clamp(tip-3.6,1.98,1.5);clamp(30.2,2.0,.55)
    # the housing: end plate, bolt track, the two flanges, ribs and covers
    H=[(7.6,0),(7.6,.95),(7.75,1.1),(8.35,1.1),(8.35,1.75),(8.55,1.95),(9.3,1.95),(9.3,2.42),(9.42,2.5),(10.1,2.5),(10.22,2.42),(10.22,2.12),(12.9,2.12),(13.1,2.3),(13.1,2.5),(13.22,2.58),(13.9,2.58),(14.02,2.5),(14.02,2.24),(16.9,2.24),(17.1,2.42),(18.7,2.42),(18.8,2.3),(18.8,1.95),(18.8,0)];put(2,paint,lathe(H,84),'housing')
    put(2,steel,move(bolts(12,2.22,0,.13,.12),at(0,0,10.1)),'bolts');put(2,steel,move(bolts(12,2.3,0,.13,.12,.26),at(0,0,13.9)),'bolts');put(2,steel,move(join(*[move(lathe([(0,0),(0,.13),(-.0,.13)],6),at(0,0,0))]) if 0 else bolts(6,.72,0,.12,.1),at(0,0,7.6,turn([1,0,0],np.pi))),'bolts')
    for k in range(10):
        a=k*2*np.pi/10+.2;R=turn([0,0,1],a);put(2,paint,move(box((.26,.2,2.5),(0,0,0),.05),at(2.2*np.cos(a),2.2*np.sin(a),11.6,R)),'rib')
    for a in(np.pi/2+.0,np.pi*.5+1.15):
        R=turn([0,0,1],a);put(2,paint,move(box((.34,1.5,2.35),(0,0,0),.09),at(2.28*np.cos(a),2.28*np.sin(a),15.45,R)),'cover')
        for u in(-.55,.55):
            for w in(-.95,.95):c=np.array([2.45*np.cos(a),2.45*np.sin(a),15.45+w])+R@np.array([0,u,0]);put(2,steel,move(lathe([(0,0),(0,.11),(.07,.11),(.09,.08),(.09,0)],6,5),at(*c,R@turn([0,1,0],np.pi/2))),'screw')
    a=np.pi*.5+.0;R=turn([0,0,1],a);w,h=2.05,.9;q=np.array([[0,h/2,-w/2],[0,h/2,w/2],[0,-h/2,w/2],[0,-h/2,-w/2]])[:,[0,1,2]];c=np.array([2.455*np.cos(a),2.455*np.sin(a),15.45]);p=q@R.T+c;uv=np.array([[1,1],[0,1],[0,0],[1,0]],float);uv=np.array([[0,1],[1,1],[1,0],[0,0]],float)
    n=R@[1,0,0];P4=p[[0,1,2,0,2,3]];U4=uv[[0,1,2,0,2,3]]
    if np.cross(P4[1]-P4[0],P4[2]-P4[0])@n<0:P4,U4=P4[::-1],U4[::-1]
    put(2,tag,(P4,np.tile(n,(6,1)),np.tile(np.r_[unit(p[1]-p[0]),1],(6,1)),U4),'plate')
    f=M@[0,0,tip,1];b.info['flash']=[float(x) for x in f[:3]];b.info['spin']={'bone':0,'at':[float(x) for x in M[:3,3]+axis*20],'way':[float(x) for x in axis],'with':2};b.save(68,'m61a1');rack['rack'][13]['spin']=dict(b.info['spin'])
    rack['kit'][68]=['M61A1 VULCAN','AUTO',300,.02,.0105,7,-2.4,.38,.14,1.9];d=json.loads(json.dumps(data['13']));d.update(RPM=3000,Recoil=1.5,RecoilKick=2.6,ShellScale=.11,ShellModel='shell_50cal',RecoilSeed=20102);[d['sound'][k].update(pitch=[.6,.7]) for k in('fire','far','inside') if k in d['sound']];data['68']=d;print('  flash',b.info['flash'])

def karambit():
    """The knife alone, its ring round the origin: +x to the blade, +y the way the edge curves, +z through the ring. src/knife.js hangs
    it on her index finger and has all of its motions; the bundle only says how long each one takes."""
    b=Bundle(13);b.rows=np.tile(np.eye(4)[:3].reshape(-1),(1,b.nb,1)).astype(np.float32);b.keep(b.hand);d=np.load(SRC+'kar.npz');S=7.6/np.ptp(d['P'][:,0]);R=np.array([[-1,0,0],[0,0,-1],[0,-1,0.]]);ring=np.array([1.697,0,.405]);P=(d['P']-ring)*S@R.T
    def steel(c,r,m):
        g=c.mean(-1,keepdims=True);sat=np.clip((c.max(-1,keepdims=True)-c.min(-1,keepdims=True)-14)/40,0,1);return c*(1-sat)+(78+.36*g)*sat*np.array([.97,.985,1.]),r*(1-sat[...,0])+np.clip(r*.8+22,58,120)*sat[...,0],m*(1-sat[...,0])+252*sat[...,0]
    a=SRC+'kar/karambit_one_Karambit_';m=b.mat('karambit',*maps('karambit',a+'BaseColor.png',a+'Roughness.png',a+'Metallic.png',a+'Normal.png',2048,fix=steel));b.add(2,m,P,d['N']@R.T,np.c_[d['T'][:,:3]@R.T,d['T'][:,3]],np.c_[d['U'][:,0],1-d['U'][:,1]])
    b.info.update(clips={k:[0,1,t] for k,t in dict(idle=.1,shoot1=.5,slash2=.5,slash3=.6,stab=.84,draw=.8,lookat01=3.3).items()},flash=[float(v) for v in P[np.argmax(P[:,0])]]);b.info.pop('spin',None);b.brass=None;b.save(69,'karambit')
    rack['kit'][69]=['KARAMBIT','BLADE',1,.4,.004,12,0,0,0,.8/.43];data['69']={'RPM':140,'Recoil':0,'sound':{},'cue':{},'camera':{}};print('  ring round the origin, tip',np.round(b.info['flash'],2),'handle back',P[:,1].min().round(2))

def javelin():
    """The command launch unit: sight box with day and thermal lenses, eyepiece, screen hood, and a grip for each hand."""
    b=Bundle(63)
    if any(m['name']=='clu_shell' for m in b.mats):print('63 already has its launch unit');return
    ids=np.unique(b.bone[b.hand]);c=lambda k:b.P[(b.bone==ids[k])&b.hand].mean(0);drab,dark,lens=b.mat('clu_shell',*surface('clu_shell',**DRAB)),b.mat('clu_rubber',*surface('clu_rubber',(.022,.022,.021),.82,.0,.12,(.05,.05,.05),2.)),b.mat('clu_lens',webp(np.full((16,16,3),(9,13,20)),'clu_lens_c.webp'))
    body=b.P[(b.bone==0)&~b.hand];axis=unit(np.linalg.svd(body-body.mean(0),full_matrices=False)[2][0]);axis*=np.sign(axis[2]);X=unit(np.cross([0,1,0],axis));Y=np.cross(axis,X);R0=np.stack([X,Y,axis],1);main=11 if (b.bone[~b.hand]==11).sum()>3000 else 0;put=lambda m,s,n='':b.add(main,m,*check(s,n))
    grips=[]
    for o in(0,17):
        t,m,q=[np.array([c(o+2+3*f+s) for f in range(1,4)]) for s in range(3)];along=unit(q[2]-q[0]);O=(t.mean(0)+m.mean(0)+q.mean(0))/3;grips.append((O,along))
    mid=(grips[0][0]+grips[1][0])/2;top=mid[1]+3.6;cen=np.array([mid[0],top+2.35,mid[2]+.6]);B=lambda s,o,r=.25:move(box(s,o,r),pose(R0,cen));L=lambda prof,x,y,seg=40:move(lathe(prof,seg),pose(R0,cen)@at(x,y,0))
    W=abs(grips[0][0][0]-grips[1][0][0])+2.3
    put(drab,B((W,4.3,6.6),(0,0,0),.45),'box');put(drab,B((W*.62,1.1,5.2),(-W*.05,2.5,-.2),.3),'top');put(dark,B((W+.12,.5,.5),(0,0,3.0),.12),'band');put(dark,B((W+.12,.5,.5),(0,0,-3.0),.12),'band')
    for x,r in((-W*.24,1.75),(W*.27,1.15)):
        put(drab,L([(3.1,0),(3.1,r+.25),(4.6,r+.25),(4.75,r+.1),(4.75,r-.12),(4.0,r-.2),(4.0,0)],x,0,48),'objective');put(dark,L([(4.35,r+.24),(4.35,r+.33),(4.62,r+.33),(4.62,r+.24)],x,0,48),'rim');put(lens,L([(4.05,0),(4.05,r-.2),(4.12,r-.2),(4.22,(r-.2)*.6),(4.26,0)],x,0,40),'glass')
    put(dark,L([(-5.9,0),(-5.9,.62),(-6.0,.72),(-6.0,1.0),(-5.6,1.05),(-4.3,.82),(-4.1,.95),(-3.2,.95),(-3.2,0)],-W*.2,.5,36),'eyepiece')
    for k in range(4):put(dark,B((.55,.42,.16),(W*.12+k*.78,.8,-3.36),.05),'key')
    put(dark,L([(-3.7,0),(-3.7,.42),(-3.6,.48),(-3.2,.48),(-3.2,0)],W*.3,-.9,24),'dial');put(drab,B((2.2,1.7,.5),(W*.24,-.0,-3.32),.15),'panel')
    # up to the tube, and the two grips down into the hands
    q=body.mean(0);h=(q-cen)@R0;put(drab,B((2.6,max(.8,h[1]-2.0),3.4),(h[0]*.55,(h[1]-.6)/2+.6,-.3),.25),'neck');put(dark,B((3.4,.9,4.2),(h[0],h[1]-2.95,-.3),.2),'saddle')
    for O,a in grips:
        a=a*np.sign(-a[1]);z=unit(axis-a*(axis@a));x=np.cross(-a,z);Rg=np.stack([x,-a,z],1);J=np.linspace(-2.35,2.6,12);prof=[]
        put(dark,move(join(box((1.12,5.4,1.5),(0,.35,0),.42),*[box((1.2,.1,1.56),(0,y,0),.04) for y in np.arange(-1.7,1.9,.42)]),pose(Rg,O)),'grip');put(drab,move(box((1.5,.5,1.9),(0,-2.45,0),.2),pose(Rg,O)),'foot');put(drab,move(box((1.9,1.5,2.4),(0,3.2,0),.3),pose(Rg,O)),'root');put(dark,move(box((.5,.62,.3),(0,1.75,.86),.1),pose(Rg,O)),'trigger')
    b.save(63)

want=[a for a in sys.argv[2:] if a[0]!='-'] or ['ar15','m61','karambit','javelin']
for w in want:globals()[w]()
for f,o in(('rack.json',rack),('hd/hd.json',hd),('data.json',data),('att/att.json',att)):
    if None in (o.get('rack') or []):raise SystemExit('build all three the first time')
    json.dump(o,open(G+f,'w',encoding='utf8'),separators=(',',':'),ensure_ascii=False)
