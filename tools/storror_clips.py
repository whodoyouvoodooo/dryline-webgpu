"""Puts Storror's motion capture (STORROR Parkour PRO, on Unreal's MetaHuman skeleton) on the skeleton of the motion data, for tools/mocap.py.
Run: python tools/storror_clips.py <out/assets of the extracted game> [all.npz]   ->  mocap/storror.npz (30 a second)
Takes are cut where their makers marked them as not for motion matching; each stretch is measured (tools/check_clips.py) and left out if it is faulty.
With all.npz every clip is kept there too, whole and unjudged, to look at."""
import os,sys,glob,re,numpy as np;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import mocap as M,psa_moves as P
from blade_clips import MANNY,NEXT,N,I,tpose,swing
from concurrent.futures import ProcessPoolExecutor
from scipy.spatial.transform import Rotation as Ro
from scipy.interpolate import CubicSpline
par=[-1]+[M.PAR[j+1]-1 for j in range(1,22)];un=lambda R:R/np.linalg.norm(R,axis=-2,keepdims=True);LIMB=[(I[s+a],I[s+b]) for s in('Left','Right') for a,b in(('UpLeg','Leg'),('Leg','Foot'),('Arm','ForeArm'),('ForeArm','Hand'))]
def files(top):
    a=top+'/parkour/';fs=glob.glob(a+'MMMain/_psa/*.psa')+[f for d in('MotionMatching','MMStart','TurnInPlace') for f in sorted(glob.glob(a+d+'/_psa/*.psa')) if not re.search('_Mirrored|/Montage|MatchingBalance|MatchingClimb|MatchingS[hqw]',f.replace('\\','/'))];seen={};out=[]
    for f in fs: # the same stretch of a take is often kept twice, as a start and as a movement: the longer one stays
        n=os.path.basename(f)[:-4];m=re.match(r'[A-Za-z]+?_?(\d+_.+)$',re.sub(r'^(MotionMatching\w+?|MMStart|TurnInPlace\w+?)_(?=\d+_)','X_',n));k=m[1] if m and not n.startswith(('SKMM','Drew')) else n
        if k in seen:
            if os.path.getsize(f)>os.path.getsize(seen[k]):out[out.index(seen[k])]=f;seen[k]=f
        else:seen[k]=f;out.append(f)
    return out
def convert(job):
    f,r,TP,TR,bone=job;W,fps,cut,_=P.clip(f);ix=[P.WANT.index(MANNY[x]) for x in N];W=W[:,ix];r=r[ix];leg=lambda p:np.linalg.norm(p[I['LeftUpLeg']]-p[I['LeftLeg']])+np.linalg.norm(p[I['LeftLeg']]-p[I['LeftFoot']])
    l=r[I['LeftUpLeg'],:3,3]-r[I['RightUpLeg'],:3,3];l/=np.linalg.norm(l);U=np.array([0,0,1.]);A=np.stack([l,U,np.cross(l,U)]);rp=r[:,:3,3]@A.T;k=leg(TP)/leg(W[0,:,:3,3]);p=W[:,:,:3,3]@A.T*k;S=np.tile(np.eye(3),(22,1,1))
    for j,x in enumerate(N):
        side=next((s for s in('Left','Right') if x.startswith(s)),'');c=x[len(side):];c='ForeArm' if c=='Hand' else c
        if side and c in('UpLeg','Leg','Arm','ForeArm'):u,v=I[side+c],I[side+NEXT[c]];S[j]=swing(TP[v]-TP[u],rp[v]-rp[u])
    R=A@un(W[:,:,:3,:3])@np.swapaxes(un(r[:,:3,:3]),-1,-2)@A.T@S@TR;q=M.unroll(Ro.from_matrix(R.reshape(-1,3,3)).as_quat().reshape(-1,22,4)[...,[3,0,1,2]]);h=p[:,0]
    if abs(fps-30)>.02:t=np.arange(len(h))/fps;T=np.arange(0,t[-1]+1e-6,1/30);h=CubicSpline(t,h)(T);q=M.unit(CubicSpline(t,q)(T));p=CubicSpline(t,p.reshape(len(t),-1))(T).reshape(-1,22,3);cut=np.interp(T,t,cut)>.5
    g=pose(h,q,bone);low=np.minimum(g[:,I['LeftToe'],1],g[:,I['RightToe'],1]);still=np.linalg.norm(np.gradient(g[:,[I['LeftToe'],I['RightToe']]],axis=0),axis=2).min(1)*30<.25;floor=np.median(low[still]) if still.sum()>4 else np.percentile(low,10)
    d=M.unit(g[:,[b for a,b in LIMB]]-g[:,[a for a,b in LIMB]]);e=M.unit(p[:,[b for a,b in LIMB]]-p[:,[a for a,b in LIMB]]);bend=np.degrees(np.arccos(np.clip((d*e).sum(-1),-1,1))).max()
    return os.path.basename(f)[:-4],h-[0,floor-GROUND,0],q,cut,dict(fps=fps,size=k,floor=floor,bend=bend)
GROUND=.028 # how high the toe joint of a planted foot stands in the clips she already has
def pose(h,q,bone):
    g=np.empty((len(h),22,3));g[:,0]=h
    for j,b in enumerate(par):
        if b>=0:g[:,j]=g[:,b]+M.rot(q[:,b],np.broadcast_to(bone[j],(len(h),3)))
    return g
def skeleton():TP,TR=tpose();return TP,TR,np.array([[0,0,0]]+[Ro.from_matrix(TR[p]).inv().apply(TP[j]-TP[p]) for j,p in enumerate(par) if p>=0])
if __name__=='__main__':
    TP,TR,bone=skeleton();r=P.rest(sys.argv[1]+'/rig/_psk/SKM_SPP_BaseFemale_BodyMesh.psk');fs=files(sys.argv[1]);print(len(fs),'files; T-pose toe',TP[I['LeftToe'],1].round(3),'foot',TP[I['LeftFoot'],1].round(3))
    with ProcessPoolExecutor(5) as ex:L=list(ex.map(convert,[(f,r,TP,TR,bone) for f in fs]))
    import check_clips as C
    def save(path,L):st=np.cumsum([0]+[len(x[1]) for x in L]);np.savez_compressed(path,names=[x[0] for x in L],start=st,hips=np.concatenate([x[1] for x in L]).astype(np.float32),rot=np.round(np.concatenate([x[2] for x in L])*32767).astype(np.int16),cut=np.concatenate([x[3] for x in L]),bone=bone,rest=TR);return st[-1]
    if len(sys.argv)>2:save(sys.argv[2],L)
    good=[];n=bad=0
    for name,h,q,cut,info in L:
        for a,b in C.runs(~cut):
            c=np.ones(len(h),bool);c[a:b]=False;m=C.measure(h,q,bone,TR,c) if b-a>=15 and min(len(h),b+30)-max(0,a-30)>=34 else None;why=C.faults(m) if m else 'too short';n+=b-a
            if why:bad+=1;print('left out',f'{name[:58]:58s} {a:5d}-{b:<5d}',why);continue
            i,j=max(0,a-30),min(len(h),b+30);good.append((f'ST_{name}_{a}',h[i:j],q[i:j],c[i:j])) # a second more on either side, played on into but never chosen
    k=save(M.G+'/mocap/storror.npz',good);print(len(good),'stretches kept,',bad,'left out;',round(sum((~x[3]).sum() for x in good)/1800,1),'of',round(n/1800,1),'min;',k,'frames',os.path.getsize(M.G+'/mocap/storror.npz')//10**5/10,'MB')
