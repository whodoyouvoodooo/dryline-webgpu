"""Builds public/data/motion.bin and motion-2.bin from the BVH clips in mocap/ and from mocap/gait.npz and mocap/storror.npz.

Clips: 100STYLE (CC BY 4.0) and LAFAN1 re-solved (CC BY-NC-ND 4.0), both on the "Geno" skeleton at 60 fps.
gait.npz (tools/gait_clips.py) holds 1082 short clips of Epic's, already on that skeleton at 30 fps, with both sides and both feet recorded.
storror.npz (tools/storror_clips.py) holds the stretches of Storror's motion capture that passed tools/check_clips.py.
Steps follow orangeduck's generate_database.py (MIT): mirror, simulation bone, contacts, features.
usage: python tools/mocap.py [lafan]     the LAFAN1 takes (lower-case names) are left out unless asked for: with gait.npz there, feet slide less without them
"""
import sys,os,io,re,glob,json,zipfile,time
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from scipy.signal import savgol_filter
from scipy.interpolate import CubicSpline
from scipy.ndimage import median_filter,gaussian_filter1d
G=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));FPS=60
NAMES='Entity Hips LeftUpLeg LeftLeg LeftFoot LeftToe RightUpLeg RightLeg RightFoot RightToe Spine Spine1 Spine2 Neck Head LeftShoulder LeftArm LeftForeArm LeftHand RightShoulder RightArm RightForeArm RightHand'.split()
PAR=[-1,0,1,2,3,4,1,6,7,8,1,10,11,12,13,12,15,16,17,12,19,20,21]
SRC={'LeftToe':'LeftToeBase','RightToe':'RightToeBase','Spine1':'Spine2','Spine2':'Spine3'}
W=dict(footPos=.75,footVel=1.,hipVel=1.,trajPos=1.,trajDir=1.5)
# quaternions, w first
def mul(a,b):
    aw,ax,ay,az=np.moveaxis(a,-1,0);bw,bx,by,bz=np.moveaxis(b,-1,0)
    return np.stack([aw*bw-ax*bx-ay*by-az*bz,aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,aw*bz+ax*by-ay*bx+az*bw],-1)
def inv(q):return q*np.array([1,-1,-1,-1])
def rot(q,v):t=2*np.cross(q[...,1:],v);return v+q[...,:1]*t+np.cross(q[...,1:],t)
def unit(q):return q/np.linalg.norm(q,axis=-1,keepdims=True)
def unroll(q):
    q=q.copy();s=np.sign(np.sum(q[1:]*q[:-1],-1));s[s==0]=1;q[1:]*=np.cumprod(s,0)[...,None];return q
def angvel(q):
    d=mul(q[2:],inv(q[:-2]));d*=np.where(d[...,:1]<0,-1,1);l=np.linalg.norm(d[...,1:],axis=-1,keepdims=True);a=np.where(l>1e-8,2*np.arctan2(l,d[...,:1])/np.maximum(l,1e-8),2)*d[...,1:]*FPS/2
    return np.concatenate([a[:1],a,a[-1:]])
def linvel(p):v=(p[2:]-p[:-2])*FPS/2;return np.concatenate([v[:1],v,v[-1:]])

def bvh(path):
    with zipfile.ZipFile(path) as z:t=z.read(z.namelist()[0]).decode()
    head,mot=t.split('MOTION',1);names=[];par=[];off=[];ch=[];stack=[];end=False
    for l in head.splitlines():
        w=l.split()
        if not w:continue
        if w[0] in('ROOT','JOINT'):par.append(stack[-1] if stack else -1);names.append(w[1]);off.append([0,0,0]);ch.append([]);cur=len(names)-1
        elif w[0]=='End':end=True
        elif w[0]=='{':stack.append(stack[-1] if end else cur)
        elif w[0]=='}':
            stack.pop();end=False
        elif w[0]=='OFFSET' and not end:off[cur]=[float(x) for x in w[1:4]]
        elif w[0]=='CHANNELS':ch[cur]=w[2:]
    L=mot.split('\n',3);n=int(L[1].split()[1]);ft=float(L[2].split()[2]);D=np.array(L[3].split(),np.float32).astype(np.float64).reshape(n,-1);assert abs(1/ft-FPS)<.5,(path,ft)
    k=0;P=np.repeat(np.array(off)[None],n,0);R=np.zeros((n,len(names),4));R[...,0]=1
    for j,c in enumerate(ch):
        for a in c:
            x=D[:,k];k+=1;i='XYZ'.index(a[0])
            if a.endswith('position'):P[:,j,i]=x
            else:q=np.zeros((n,4));h=np.radians(x)/2;q[:,0]=np.cos(h);q[:,1+i]=np.sin(h);R[:,j]=mul(R[:,j],q)
    gp=np.zeros_like(P);gr=np.zeros_like(R)
    for j,p in enumerate(par):
        if p<0:gp[:,j],gr[:,j]=P[:,j],R[:,j]
        else:gp[:,j]=gp[:,p]+rot(gr[:,p],P[:,j]);gr[:,j]=mul(gr[:,p],R[:,j])
    return names,gp*.01,gr

def convert(path):
    name=os.path.basename(path)[:-8];names,gp,gr=bvh(path);ix=[names.index(SRC.get(n,n)) for n in NAMES[1:]];P=gp[:,ix];Q=gr[:,ix]
    # leave out the calibration T-pose and the settling around it
    I={n:i for i,n in enumerate(NAMES[1:])};span=np.linalg.norm(P[:,I['LeftHand']]-P[:,I['RightHand']],axis=1);up=(span>1.15)&(P[:,[I['LeftHand'],I['RightHand']],1].min(1)>P[:,I['LeftArm'],1]-.3)&(np.linalg.norm(linvel(P[:,I['Hips']]),axis=1)<.5);n=len(P);a,b=30,n-30
    h=np.where(up[:n//4])[0];t=np.where(up[-n//4:])[0]
    if len(h):a=max(a,h[-1]+75)
    if len(t):b=min(b,n-n//4+t[0]-75)
    P,Q=P[a:b],unroll(Q[a:b])
    if name[0].islower(): # as in the original: these takes play 10% faster, which suits a game
        t=np.arange(0,len(P)-1,1.1);i=t.astype(int);f=(t-i)[:,None,None];P=P[i]*(1-f)+P[i+1]*f;Q=unit(Q[i]*(1-f)+Q[i+1]*f)
    return process(name,P,Q,(0,1))

def gait(job):
    name,h,q,cut,bone=job;t=np.arange(len(h))/30;T=np.arange(0,t[-1]+1e-6,1/FPS);q=unit(CubicSpline(t,unit(unroll(q.astype(np.float64)/32767)))(T));P=np.empty((len(T),22,3));P[:,0]=CubicSpline(t,h.astype(np.float64))(T)
    for j in range(1,22):k=PAR[j+1]-1;P[:,j]=P[:,k]+rot(q[:,k],np.broadcast_to(bone[j],(len(T),3)))
    return process(name,P,q,(0,1) if name.startswith(('MF_','ST_')) else (0,),True,None if cut is None else np.interp(T,t,cut)>0)

def process(name,P,Q,sides,short=False,cut=None):
    I={n:i for i,n in enumerate(NAMES[1:])};out=[]
    for m in sides:
        p,q=P,Q
        if m:
            s=[I[('Right'+x[4:]) if x.startswith('Left') else ('Left'+x[5:]) if x.startswith('Right') else x] for x in NAMES[1:]]
            p=P[:,s]*[-1,1,1];q=Q[:,s]*[1,1,-1,-1] # mirror in x; the local frames mirror with it because Geno's joints are symmetric
        q=unroll(q);q=unit(gaussian_filter1d(q,.8,axis=0));p=gaussian_filter1d(p,.8,axis=0) # solver jitter only: under 1.5 frames
        left=p[:,I['LeftUpLeg']]-p[:,I['RightUpLeg']];d=np.stack([-left[:,2]*0+left[:,2]*-1,0*left[:,0],left[:,0]],-1) # left x up = forward
        d=unit(d);d=unit(savgol_filter(d,61,3,axis=0));sp=savgol_filter(p[:,I['Spine2']]*[1,0,1],31,3,axis=0);th=np.arctan2(d[:,0],d[:,2])/2;sr=np.stack([np.cos(th),0*th,np.sin(th),0*th],-1)
        gp2=np.concatenate([sp[:,None],p],1);gr2=np.concatenate([sr[:,None],q],1);lr=np.empty_like(gr2);lp=np.empty_like(gp2)
        for j,k in enumerate(PAR):
            if k<0:lr[:,j],lp[:,j]=gr2[:,j],gp2[:,j]
            else:lr[:,j]=mul(inv(gr2[:,k]),gr2[:,j]);lp[:,j]=rot(inv(gr2[:,k]),gp2[:,j]-gp2[:,k])
        lr=unroll(lr);toe=linvel(gp2[:,[5,9]]);con=median_filter((np.linalg.norm(toe,axis=-1)<.2).astype(np.uint8),(7,1))
        # features, in the frame of the simulation bone
        ri=inv(sr);loc=lambda v:rot(ri,v);N=len(sp);F=np.zeros((N,27))
        F[:,0:3]=loc(gp2[:,4]-sp);F[:,3:6]=loc(gp2[:,8]-sp);F[:,6:9]=loc(linvel(gp2[:,4]));F[:,9:12]=loc(linvel(gp2[:,8]));F[:,12:15]=loc(linvel(gp2[:,1]))
        sa,ra=sp,sr
        if short: # a clip cut off in full stride goes on as it was going, or its end would look like a stop
            v0=linvel(sp)[-12:-2].mean(0);w0=np.clip(angvel(sr)[-12:-2,1].mean(),-3,3)*(np.linalg.norm(v0)>.4);v0=v0*(np.linalg.norm(v0)>.15);y=np.arange(1,61)/FPS*w0;turn=np.stack([np.cos(y/2),0*y,np.sin(y/2),0*y],-1);sa=np.concatenate([sp,sp[-1]+np.cumsum(rot(turn,np.broadcast_to(v0,(60,3))),0)/FPS]);ra=np.concatenate([sr,mul(turn,np.broadcast_to(sr[-1],(60,4)))])
        for j,k in enumerate((20,40,60)):
            t=np.minimum(np.arange(N)+k,len(sa)-1);F[:,[15+j*2,16+j*2]]=loc(sa[t]-sp)[:,[0,2]];F[:,[21+j*2,22+j*2]]=loc(rot(ra[t],np.array([0,0,1.])))[:,[0,2]]
        # The LAFAN1 takes are used for movement only: actors rest, stumble and gesture when they stop
        ok=np.ones(N,np.uint8)
        if short and 'Crouch' in name:ok[gp2[:,1,1]<.55]=0 # they sit down on their heels when they stop; she doesn't
        if cut is not None:ok[cut]=0
        if name[0].islower():
            sp1=np.linalg.norm(linvel(sp),axis=1);soon=np.convolve(sp1,np.ones(31)/31,'same');lean=np.linalg.norm((gp2[:,14]-gp2[:,1])[:,[0,2]],axis=1);ok[(soon<.8)|(sp1<.5)|(lean>.2+.07*soon)|(gp2[:,1,1]<np.median(gp2[:,1,1])-.12)]=0
        out.append(dict(ok=ok,name=name+('_mirror' if m else ''),lp=lp,lr=lr,con=con,F=F,tag=2 if 'Crouch' in name else 1))
    if short:return out
    v=np.linalg.norm(linvel(out[0]['lp'][:,0]),axis=-1);hip=out[0]['lp'][:,1,1]
    print(f"{name:22s} frames {len(P):6d}  speed med {np.median(v):.2f} p95 {np.percentile(v,95):.2f}  hips {np.median(hip):.2f}  feet down {out[0]['con'].mean():.2f}  low toe {gp2[:,[5,9],1].min():.3f}  used {ok.mean():.2f}",flush=True);return out

if __name__=='__main__':
    t0=time.time();fs=[f for f in sorted(glob.glob(G+'/mocap/*.bvh.zip')) if 'lafan' in sys.argv or not os.path.basename(f)[0].islower()];L=[]
    with ProcessPoolExecutor(4) as ex:
        for r in ex.map(convert,fs):L+=r
        bone=np.zeros((22,3));bone[1:]=np.median(L[0]['lp'],0)[2:]
        for file in('gait','storror'):
            z=np.load(f'{G}/mocap/{file}.npz');h,q,at=z['hips'],z['rot'],z['start'];cut=z['cut'] if 'cut' in z.files else None;n0=sum(len(c['lr']) for c in L)
            for r in ex.map(gait,[(str(n),h[at[i]:at[i+1]],q[at[i]:at[i+1]],None if cut is None else cut[at[i]:at[i+1]],bone) for i,n in enumerate(z['names'])],chunksize=16):L+=r
            print(file,len(z['names']),'clips',sum(len(c['lr']) for c in L)-n0,'frames against',n0,'before',flush=True)
    st=np.cumsum([0]+[len(c['lr']) for c in L]);n=int(st[-1]);F=np.concatenate([c['F'] for c in L]);off=F.mean(0);sc=np.empty(27)
    for a,k,w in((0,3,'footPos'),(3,3,'footPos'),(6,3,'footVel'),(9,3,'footVel'),(12,3,'hipVel'),(15,6,'trajPos'),(21,6,'trajDir')):sc[a:a+k]=F[:,a:a+k].std(0).mean()/W[w]
    lp=np.concatenate([c['lp'] for c in L]);bones=np.median(lp,0);move=lp[:,:2].copy().reshape(n,6)[:,[0,2,3,4,5]].astype(np.float32)
    F=np.round(np.clip((F-off)/sc,-15.9,15.9)*2048).astype(np.int16)
    parts=[move,F,np.round(np.concatenate([c['lr'] for c in L])*32767).astype(np.int16),np.concatenate([c['con'] for c in L]).astype(np.uint8),np.concatenate([c['ok'] for c in L])]
    head=json.dumps(dict(frames=n,parents=PAR,bones=bones.round(6).tolist(),clips=[dict(name=c['name'],start=int(st[i]),stop=int(st[i+1]),tag=c['tag']) for i,c in enumerate(L)],offset=off.tolist(),scale=sc.tolist(),packed=2048)).encode();head+=b' '*(-len(head)%4)
    data=b'MOTN'+np.uint32(len(head)).tobytes()+head+b''.join(p.tobytes() for p in parts);cut=(len(data)//2+3)//4*4 # in two files, because GitHub takes none over 100 MB
    for name,d in(('motion.bin',data[:cut]),('motion-2.bin',data[cut:])):open(f"{os.environ.get('OUT',G+'/public/data')}/{name}",'wb').write(d)
    print(n,'frames',round(n/FPS/60,1),'min',len(data)//10**6,'MB',round(time.time()-t0,1),'s')
