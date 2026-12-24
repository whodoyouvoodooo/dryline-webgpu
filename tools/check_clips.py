"""Measures recorded clips on her skeleton for faults: python tools/check_clips.py clips.npz [reference.npz]
Per clip, away from what its makers cut out: how far planted feet stand off the floor and slide, how much joints jerk or jump, knees that bend the wrong way, still frames, height of the hips, speed."""
import os,sys,numpy as np;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import mocap as M
from storror_clips import pose,I
KEYS='secs used speed hips floor_lo floor_hi slide jerk jump knee still arms bow air'.split()
FEET=[I['LeftToe'],I['RightToe']];ENDS=[I[x] for x in('LeftFoot','RightFoot','LeftHand','RightHand','Head')]
def runs(x):e=np.flatnonzero(np.diff(np.r_[0,x.astype(int),0]));return list(zip(e[::2],e[1::2]))
def frames(h,q,bone,rest):
    """What is measured in each frame, 30 a second."""
    g=pose(h,q,bone);v=np.gradient(g,axis=0)*30;toe=g[:,FEET];tv=np.linalg.norm(v[:,FEET][...,[0,2]],axis=-1);n=len(h)
    e=(g-g[:,:1])[:,ENDS];a=np.zeros((n,5));a[1:-1]=np.linalg.norm(e[2:]-2*e[1:-1]+e[:-2],axis=-1)*900
    lo=M.mul(M.inv(q[:,par_]),q);lo[:,0]=q[:,0];d=np.zeros((n,22));d[1:]=np.degrees(2*np.arccos(np.clip(np.abs((lo[1:]*lo[:-1]).sum(-1)),0,1)))
    dd=np.zeros((n,22));dd[1:-1]=np.abs(d[2:]-d[1:-1]);knee=np.full(n,180.)
    for s in('Left','Right'): # bend of the knee about the thigh's own sideways axis; below nought it bends forwards
        t=I[s+'UpLeg'];x=M.rot(q[:,t],np.broadcast_to(rest[t].T@[1.,0,0],(n,3)));u=M.unit(g[:,I[s+'Leg']]-g[:,t]);w=M.unit(g[:,I[s+'Foot']]-g[:,I[s+'Leg']]);knee=np.minimum(knee,np.degrees(np.arctan2((np.cross(u,w)*x).sum(-1),(u*w).sum(-1))))
    still=np.r_[False,(d[1:].max(1)<1e-3)&(np.linalg.norm(np.diff(h,axis=0),axis=1)<1e-5)]
    return dict(g=g,toe=toe,tv=tv,jerk=a.max(1),jump=d.max(1),snap=dd.max(1),knee=knee,still=still,speed=np.linalg.norm(v[:,0][:,[0,2]],axis=1),low=toe[...,1].min(1),bow=np.degrees(np.arccos(np.clip(M.unit(g[:,I['Neck']]-g[:,0])[:,1],-1,1))),lift=(g[:,[I['LeftHand'],I['RightHand']],1]-g[:,[I['LeftArm'],I['RightArm']],1]).max(1))
par_=[0]+[M.PAR[j+1]-1 for j in range(1,22)]
def planted(f):t=f['toe'];return (f['tv']<.35)&(np.abs(np.gradient(t[...,1],axis=0))*30<.25)
def support(f,use,level):
    """How fast the foot she stands on moves, in the worst fifth of the frames with a foot on the floor: a planted foot is at rest."""
    k=use&(f['low']<level+.02);v=f['tv'][k].min(1);return np.percentile(v,80) if len(v)>3 else np.nan
def measure(h,q,bone,rest,cut=None):
    f=frames(h,q,bone,rest);use=np.ones(len(h),bool) if cut is None else ~cut;use[[0,-1]]=False;p=planted(f)&use[:,None]
    y=f['toe'][...,1][p];y=y if len(y)>3 else np.full(4,np.nan);t=support(f,use,np.median(y) if y[0]==y[0] else .028);q_=lambda x,k:np.percentile(x[use],k) if use.any() else np.nan
    return [len(h)/30,use.mean(),q_(f['speed'],95),q_(f['g'][:,0,1],50),*np.percentile(y,[3,97]),t,q_(f['jerk'],99),q_(f['snap'],100),q_(f['knee'],0),float(f['still'][use].mean()) if use.any() else 1,q_(f['lift'],50),q_(f['bow'],100),max([b-a for a,b in runs((f['low']>.028+.07)&use)],default=0)/30]
# speed up to; how much the standing foot may slide and the hands and feet may jerk: the worst 5 of 100 of the clips she already had (gait.npz)
LIMITS=[(.3,.12,45),(2.2,.30,74),(4.5,.94,114),(99,1.01,182)]
def faults(m):
    """Why a stretch is not good enough, or nothing."""
    r=dict(zip(KEYS,m));_,slide,jerk=next(l for l in LIMITS if r['speed']<l[0]);w=[]
    if r['slide']>slide:w.append('foot slides %.2f m/s'%r['slide'])
    if r['jerk']>jerk:w.append('jerks %.0f m/s2'%r['jerk'])
    if r['floor_hi']-r['floor_lo']>.07:w.append('floor uneven by %.2f m'%(r['floor_hi']-r['floor_lo']))
    if r['knee']<-6:w.append('knee bends %.0f degrees the wrong way'%-r['knee'])
    if r['still']>.02:w.append('frozen')
    if r['bow']>62:w.append('doubled over, %.0f degrees'%r['bow'])
    if r['speed']<2.2 and r['air']>.12:w.append('hops, %.2f s in the air'%r['air'])
    return ', '.join(w)
def load(p):z=np.load(p);return z,[str(n) for n in z['names']]
if __name__=='__main__':
    z,names=load(sys.argv[1]);o=np.load(sys.argv[2]) if len(sys.argv)>2 else z;b,rest=o['bone'],o['rest'];st=z['start'];hh,rr=z['hips'],z['rot'];cc=z['cut'] if 'cut' in z.files else None;rows=[]
    for i,n in enumerate(names):s=slice(st[i],st[i+1]);rows.append(measure(hh[s].astype(float),M.unit(rr[s]/32767.),b,rest,None if cc is None else cc[s]))
    R=np.array(rows);line=lambda t,r:print(t[:52].ljust(52),' '.join(f'{x:8.3f}' for x in r));print(' '*52,' '.join(f'{k:>8s}' for k in KEYS))
    for a_,b_ in((0,.3),(.3,2.2),(2.2,4.5),(4.5,99)):
        k=(R[:,2]>=a_)&(R[:,2]<b_)
        if k.sum()>2:
            for c in(5,50,95):line(f'{k.sum()} clips up to {b_} m/s, {c} of 100',np.nanpercentile(R[k],c,axis=0))
    if '-all' in sys.argv:
        for n,r in zip(names,rows):line(n.replace('MotionMatching',''),r)
