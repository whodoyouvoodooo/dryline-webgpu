"""Recorded jumps from Storror's motion capture, for src/leaps.js: from the push off the floor, through the air, to the first steps after landing.
Run: python tools/leap_clips.py <out/assets of the extracted game> [-all]   ->  public/data/leaps.bin (60 a second, laid out like melee.bin)
Take-off and landing are where the toes leave the floor and come back, looked for around the makers' own marks. Only jumps that land as high as they start are used; each is measured first (tools/check_clips.py)."""
import os,sys,glob,re,json,numpy as np;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import mocap as M,psa_moves as P,storror_clips as S,check_clips as C
from storror_clips import I,N
from concurrent.futures import ProcessPoolExecutor
from scipy.interpolate import CubicSpline
BEFORE,AFTER=5,13 # frames kept around the air, 30 a second
# seen on her and found good: she runs on out of these, or comes down upright. The others gather for a second jump, swing both arms like a long jumper or land in a squat
PICK={'JumpRunning_98_Drew_131024_Jumps-008':'run','JumpStride_7745_TobyJumps04':'run','JumpRunning_1382_TobyKT01b':'run','JumpRunning_412_TobyKT01b':'run','JumpRunning_3011_TobyKT01b':'run','JumpRunning_2783_DrewCraw_eyPK1-010':'run','JumpRunning_12787_DrewCraw_eyPK1-010':'stand','JumpRunning_11818_DrewCraw_eyPK1-010':'stand'}
def one(job):
    f,r,TP,TR,bone=job;name,h,q,cut,info=S.convert((f,r,TP,TR,bone));a=json.load(open(f.replace('_psa','_json')[:-4]+'.json',encoding='utf8'));a=next(x for x in a if x['Type']=='AnimSequence')['Properties'];at={e['NotifyName']:e.get('LinkValue',0) for e in a['Notifies']};n=len(h)
    if 'TakeOffAnimNotify' not in at or 'LandingAnimNotify' not in at:return name,None,'no marks'
    T,L=round(at['TakeOffAnimNotify']*30),round(at['LandingAnimNotify']*30);g=S.pose(h,q,bone);low=g[:,[I['LeftToe'],I['RightToe']],1].min(1)
    # the marks are the players' moments, a step early or late: the true ones are where the toes leave the floor and come back
    fl=np.median(low[max(0,T-6):T+2]);up=np.flatnonzero(low[max(0,T-2):L+3]>low[max(0,T-6):T+2].min()+.07)+max(0,T-2)
    if L-T<8 or len(up)<6:return name,None,'hardly leaves the floor'
    t,l=up[0]-1,up[-1]+1
    if l+4>=n or t<1:return name,None,'cut off at the landing'
    step=low[l:min(n,l+6)].min()-low[max(0,t-4):t+1].min()
    if abs(step)>.13:return name,None,'lands %.2f m %s'%(abs(step),'higher' if step>0 else 'lower')
    a_,b_=max(0,t-BEFORE),min(n,l+AFTER);fr=C.frames(h,q,bone,TR);v=np.linalg.norm(np.gradient(h[:,[0,2]],axis=0),axis=1)*30;yaw=np.unwrap(np.arctan2(*(g[:,I['LeftUpLeg']]-g[:,I['RightUpLeg']])[:,[0,2]].T));why=[]
    if np.degrees(np.ptp(yaw[t:l+1]))>75:why.append('spins %.0f'%np.degrees(np.ptp(yaw[t:l+1])))
    if fr['jerk'][a_:b_].max()>260:why.append('jerks %.0f'%fr['jerk'][a_:b_].max())
    if fr['knee'][a_:b_].min()<-6:why.append('knee %.0f'%fr['knee'][a_:b_].min())
    if fr['bow'][a_:b_].max()>70:why.append('bows %.0f'%fr['bow'][a_:b_].max())
    return name,dict(h=h[a_:b_]-[0,low[max(0,t-4):t+1].min()-S.GROUND,0],q=q[a_:b_],t=t-a_,l=l-a_,vin=v[max(0,t-4):t+1].mean(),vout=v[l:l+6].mean(),top=(h[t:l+1,1]).max()-h[t,1],jerk=fr['jerk'][a_:b_].max(),step=step),', '.join(why)
if __name__=='__main__':
    TP,TR,bone=S.skeleton();r=P.rest(sys.argv[1]+'/rig/_psk/SKM_SPP_BaseFemale_BodyMesh.psk');fs=[f for f in sorted(glob.glob(sys.argv[1]+'/parkour/Jump/_psa/*.psa')) if not re.search('_Mirrored|Montage',f)]
    with ProcessPoolExecutor(5) as ex:L=list(ex.map(one,[(f,r,TP,TR,bone) for f in fs]))
    ok=[(n,c) for n,c,w in L if c and not w]
    for n,c,w in L:print(('ok       ' if c and not w else 'left out ')+n[:52].ljust(53),w if w or not c else 'air %.2f s, in %.1f out %.1f m/s, up %.2f, jerk %.0f, step %.2f'%((c['l']-c['t'])/30,c['vin'],c['vout'],c['top'],c['jerk'],c['step']))
    if '-all' in sys.argv:np.savez(sys.argv[-1],names=[n for n,_ in ok],bone=bone,**{n+k:v for n,c in ok for k,v in(('|h',c['h']),('|q',c['q']),('|m',np.array([c['t'],c['l'],c['vin'],c['vout']])))});sys.exit()
    head=[];body=[];n=0;swap=[I[('Right'+x[4:]) if x.startswith('Left') else ('Left'+x[5:]) if x.startswith('Right') else x] for x in N];lost=set(PICK)-{n for n,_ in ok};assert not lost,lost
    for name,kind in PICK.items():
        c=dict(ok)[name];t=np.arange(len(c['h']))/30;T=np.arange(0,t[-1]+1e-6,1/60);h=CubicSpline(t,c['h'])(T);q=M.unit(CubicSpline(t,M.unroll(c['q']))(T));a,b=int(c['t'])*2,int(c['l'])*2
        g=S.pose(h,q,bone);d=h[b]-h[a] if kind=='run' else np.cross((g[a:b,I['LeftUpLeg']]-g[a:b,I['RightUpLeg']]).mean(0),[0,1,0]);y=-np.arctan2(d[0],d[2]);y=np.array([np.cos(y/2),0,np.sin(y/2),0]);h=M.rot(np.broadcast_to(y,(len(h),4)),h-h[a]*[1,0,1]);q=M.mul(np.broadcast_to(y,q.shape),q) # flying towards +z
        for m in(0,1):
            if m:h=h*[-1,1,1];q=M.unroll(q[:,swap]*[1,1,-1,-1])
            g=S.pose(h,q,bone);low=g[:,[I['LeftToe'],I['RightToe']],1].min(1);head.append(dict(name=name+('_mirror' if m else ''),kind=kind,start=n,frames=len(h),up=a,down=b,reach=np.round(h[:,1]-low+S.GROUND,4).tolist()));n+=len(h);Q=np.round(M.unit(q)*32767).astype('<i2');body+=[h[i].astype('<f4').tobytes()+Q[i].tobytes() for i in range(len(h))]
    j=json.dumps(dict(bones=N,clips=head)).encode();j+=b' '*(-len(j)%4)
    with open(M.G+'/public/data/leaps.bin','wb') as o:o.write(b'LEAP'+np.uint32(len(j)).tobytes()+j+b''.join(body))
    print(len(head),'jumps,',n,'frames,',os.path.getsize(M.G+'/public/data/leaps.bin')//1000,'KB')
