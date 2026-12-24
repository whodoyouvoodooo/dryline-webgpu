"""Parkour for src/parkour.js: vaults, climbs, rolls, flips and a wall run, from Storror's motion capture and the Unity pack "Parkour Animation Set 1.1".
Run: python tools/move_clips.py <out/assets of the extracted game> <pack0.npz> [pack1.npz ...]   ->  public/data/parkour.bin
  the pack is a .unitypackage (a tar): lay its animations/*.fbx in one folder, then blender -b -P tools/blend_pack.py -- <folder> pack0.npz
Every clip was looked at on her skeleton and measured first. In the file it runs along +z, 60 a second. Vaults and climbs have the front edge of the
obstacle at z = 0 and the floor they start from at y = 0; the marks say when a foot leaves the floor, each hand lies on the edge and a foot is down again.
The vaults keep half a second of the run before and after, so that the game can join them, and leave them, on whichever foot she is."""
import os,sys,glob,re,json,numpy as np;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import mocap as M,psa_moves as P,storror_clips as S,check_clips as C
from storror_clips import I,N,un,MANNY,NEXT,swing
from scipy.interpolate import CubicSpline
from scipy.spatial.transform import Rotation as Ro
T_='TP_'
# kind, first and last frame used, foot off, foot down, edge (z), top (y), floor beyond (y), left hand on it, right hand on it, [how far to lift it so that the floor is 0, both hands on it a second time]. Frames at 30 a second, as measured.
PICK={
 'VaultSpeedStep_355':('vault',15,48,18,38,3.74,.77,0,(26,28),None),'VaultSpeedStep_748':('vault',33,66,36,54,6.10,.77,0,(40,42),None),'VaultSpeedStep_1537':('vault',19,52,23,39,3.66,.54,0,(28,31),None),'VaultSpeedStep_1046':('vault',10,42,13,34,3.0,1.04,0,None,(20,23)),
 'VaultLazyVault_1103':('vault',24,64,29,51,3.31,.76,0,(33,42),(41,43)),'VaultThiefPass_346':('vault',9,52,14,36,1.96,.8,0,(16,30),(28,30)),
 'VaultDashVault_123':('vault',14,52,18,40,3.84,.77,0,(30,32),(30,32)),'VaultDashVault_108':('vault',12,50,16,38,3.21,.8,0,(29,32),(29,32)),'VaultCatPass_2828':('vault',19,62,23,50,3.28,.89,0,(31,34),(31,34)),'VaultCatPass_110':('vault',21,60,26,47,4.01,.74,0,(28,30),(28,30)),
 'VaultReverseVault_9841':('spin',17,58,21,45,3.38,.96,0,None,(23,28)),
 'VaultDashVault_162':('vault',6,57,21,41,3.72,.76,0,(32,34),(32,34)),'VaultDashVault_846':('vault',13,64,28,48,4.92,.85,0,(39,41),(39,41)),'VaultCatPass_5073':('vault',12,66,27,50,4.18,.9,0,(33,36),(33,36)),'VaultCatPass_3523':('vault',11,65,26,50,2.87,.93,0,(29,36),(28,36)),
 'VaultCatPass_118':('vault',10,64,24,48,5.15,.66,0,(37,39),(36,38)),'VaultThiefPass_12896':('vault',13,68,28,52,3.08,.99,0,(43,47),(38,47)),'VaultReverseVault_71':('spin',9,63,24,48,4.99,.85,0,None,(33,37)),
 'VaultDashVault_89':('vault',18,80,32,64,4.73,1.18,-.94,(42,47),(43,47),-.94),'VaultCatPass_152':('vault',21,84,36,68,4.69,1.05,-1.04,(39,42),(39,42)),'VaultLazyVault_63':('vault',21,85,36,69,4.24,1.15,-1.05,(40,52),(49,52)),
 'VaultDoubleKong_585':('double',14,67,29,60,5.88,1.01,0,(32,34),(32,34),0,(46,48)),'VaultDoubleKong_575':('double',24,77,39,70,7.23,1.01,0,(42,44),(42,44),0,(56,58)),
 'VaultSpeedStep_209':('onto',15,56,30,42,4.21,1.05,1.05,(39,43),None,1.07),'VaultCatPass_119':('onto',14,56,28,42,3.57,1.07,1.07,(30,36),(30,35),1.08),'VaultCatPass_5083':('onto',13,62,28,45,5.66,.97,.97,(39,41),(39,41)),'VaultLazyVault_78':('onto',7,54,22,40,3.25,1.1,1.1,(31,36),(35,37),1.11),
 T_+'vault-high-twohand-run-to-run':('over',0,45,2,41,1.66,1.6,0,(9,19),(9,19)),
 'ClimbStepUp_54527':('step',15,38,19,28,3.36,.36,.36,None,None),'ClimbWallPop_27009':('onto',31,72,35,51,4.36,.93,.93,(42,46),(42,46)),'ClimbWallPop_19219':('onto',20,63,26,41,2.71,.9,.9,(29,40),(29,40)),
 'ClimbWallPop_1640':('climb',13,49,17,31,1.47,.94,.94,(18,28),(18,28)),'ClimbWallPop_1587':('climb',19,72,22,49,3.99,1.82,1.82,(31,46),(31,46)),'ClimbWallPop_2844':('climb',27,82,31,57,4.86,1.82,1.82,(39,54),(39,54)),
 T_+'mantle-high-climbup-run-to-run':('climb',0,36,2,27,1.66,1.59,1.59,(9,18),(9,18)),T_+'mantle_reallyhigh_sprint-to-wallplant-upjump-ledgegrab-climbup':('climb',16,80,19,68,5.15,3.34,3.34,(40,50),(40,50)),
 'ClimbClimbUp_5750':('hang',0,66,0,41,.52,.83,.83,(0,36),(0,36)),
 'LandingRolling_4895':('roll',0,52,0,42,0,0,0,None,None),'LandingRolling_4638':('roll',0,62,0,46,0,0,0,None,None),T_+'landing-hardhands-fallfwd-to-sprint':('hard',8,22,8,20,0,0,0,None,None),
 'FlipFront_4310':('front',1,40,4,27,0,0,0,None,None),'FlipSide_816':('side',21,60,24,46,0,0,0,None,None),'FlipBack_64':('back',1,42,3,26,0,0,0,None,None),
 'FallingSlide_WallRun_0_WallRun_Loop':('wall',0,19,0,19,0,0,0,None,None),T_+'wall-plant-right-to-forward-leap':('leap',0,14,2,14,0,0,0,None,None)}
def pack(files,TP,TR):
    """The Unity clips on her skeleton: every bone's turn since the bind pose, set on the T-pose, as in storror_clips.py."""
    leg=lambda p:np.linalg.norm(p[I['LeftUpLeg']]-p[I['LeftLeg']])+np.linalg.norm(p[I['LeftLeg']]-p[I['LeftFoot']]);out={}
    for f in files:
        z=np.load(f);n=[str(x) for x in z['names']];ix=[n.index(MANNY[x]) for x in N];r=z['|rest'][ix].astype(float);l=r[I['LeftUpLeg'],:3,3]-r[I['RightUpLeg'],:3,3];l/=np.linalg.norm(l);U=np.array([0,0,1.]);A=np.stack([l,U,np.cross(l,U)]);rp=r[:,:3,3]@A.T;T=np.tile(np.eye(3),(22,1,1))
        for j,x in enumerate(N):
            side=next((s for s in('Left','Right') if x.startswith(s)),'');c=x[len(side):];c='ForeArm' if c=='Hand' else c
            if side and c in('UpLeg','Leg','Arm','ForeArm'):u,v=I[side+c],I[side+NEXT[c]];T[j]=swing(TP[v]-TP[u],rp[v]-rp[u])
        for name in z.files:
            if '|' in name or name=='names' or T_+name not in PICK:continue
            fps=float(z[name+'|fps']);w=z[name][:,ix].astype(float);k=leg(TP)/leg(w[0,:,:3,3]);p=w[:,:,:3,3]@A.T*k;R=A@un(w[:,:,:3,:3])@np.swapaxes(un(r[:,:3,:3]),-1,-2)@A.T@T@TR;q=M.unroll(Ro.from_matrix(R.reshape(-1,3,3)).as_quat().reshape(-1,22,4)[...,[3,0,1,2]]);h=p[:,0]
            if abs(fps-30)>.02:t=np.arange(len(h))/fps;Z=np.arange(0,t[-1]+1e-6,1/30);h=CubicSpline(t,h)(Z);q=M.unit(CubicSpline(t,q)(Z))
            out[T_+name]=(h,q)
    return out
def level(h,q):
    d=h[-1]-h[0];y=-np.arctan2(d[0],d[2]);y=np.array([np.cos(y/2),0,np.sin(y/2),0]);return M.rot(np.broadcast_to(y,(len(h),4)),h-h[0]*[1,0,1]),M.mul(np.broadcast_to(y,q.shape),q)
if __name__=='__main__':
    TP,TR,bone=S.skeleton();r=P.rest(sys.argv[1]+'/rig/_psk/SKM_SPP_BaseFemale_BodyMesh.psk');L=pack(sys.argv[2:],TP,TR);assert L.keys()=={k for k in PICK if k.startswith(T_)},'clips of the pack are missing'
    for n in PICK:
        if n.startswith(T_):continue
        fs=[f for f in glob.glob(sys.argv[1]+'/parkour/*/_psa/*.psa') if n.split('_')[-1] in os.path.basename(f) and not re.search('_Mirrored|Montage',f)];got=[]
        for f in fs:
            c=S.convert((f,r,TP,TR,bone))
            if (c[0]+'_').startswith(n+'_'):got.append(c)
        assert got,(n,fs);L[n]=got[0][1:3]
    head=[];body=[];at=0
    for n,(kind,a,b,off,down,edge,top,rise,lh,rh,*more) in PICK.items():
        h,q=level(*L[n]);h=h-[0,0,edge]+[0,more[0] if more else 0,0];
        if kind in('vault','spin','double','step','onto') and not n.startswith(T_):a,b=min(a,max(0,off-15)),b if '19219' in n else max(b,min(len(h)-1,down+16))
        g=S.pose(h,q,bone);low=g[:,[I['LeftToe'],I['RightToe']],1].min(1);path=kind in('vault','spin','double','over','step','onto','climb','hang')
        if n.startswith('ClimbWallPop_1587') or n.startswith('ClimbWallPop_2844') or n.startswith('ClimbWallPop_1640'):h=h+[0,rise,0] # these were recorded with y = 0 on top
        elif kind in('front','side','back','roll'):h=h-[0,max(-.05,np.percentile(low,3)-.02),0]
        a_,b_=a*2,min(b*2,(len(h)-1)*2);t=np.arange(len(h))/30;T=np.arange(0,t[-1]+1e-6,1/60);h=CubicSpline(t,h)(T);q=M.unit(CubicSpline(t,M.unroll(q))(T))
        if kind=='wall':h[:,0]-=np.linspace(h[0,0],h[-1,0],len(h));h[:,1]-=np.linspace(0,h[-1,1]-h[0,1],len(h));u=np.clip((np.arange(len(h))-len(h)+9)/8,0,1)[:,None,None];q=M.unroll(q);s=np.sign((q[-1]*q[0]).sum(-1,keepdims=True));q=M.unit(q+(q[0]*s-q[-1])*u*u*(3-2*u)) # its end runs into its start
        fr=C.frames(h[::2],q[::2],bone,TR);h,q=h[a_:b_+1],M.unit(q[a_:b_+1]);g=S.pose(h,q,bone);h=h-[h[0,0],0,0] if path else h-[h[0,0],0,h[0,2]];g=S.pose(h,q,bone);u,d=(off-a)*2,min((down-a)*2,len(h)-1);v=np.gradient(h[:,2])*60
        c=dict(name=n.replace(T_,'pack ')[:60],kind=kind,start=at,frames=len(h),up=u,down=d,top=top,rise=rise,vin=round(float(v[:max(4,u)].mean()),2),vout=round(float(v[-8:].mean()),2),hands=[x and [(x[0]-a)*2,(x[1]-a)*2] for x in(lh,rh)])
        for k,x in enumerate(c['hands']):
            if x:p=g[x[0]:x[1]+1,I[('Left','Right')[k]+'Hand']].mean(0);x+=[round(float(e),3) for e in p]
        if len(more)>1:x=[(e-a)*2 for e in more[1]];c['again']=[x+[round(float(e),3) for e in g[x[0]:x[1]+1,I[s+'Hand']].mean(0)] for s in('Left','Right')]
        if kind in('roll','hard','front','back','side'):
            s=g[:,I['Neck']]-g[:,I['Hips']];w=np.unwrap(np.arctan2(s[:,0] if kind=='side' else s[:,2],s[:,1]));c['turn']=np.round(w,3).tolist()
        if kind in('front','back','side','leap'):
            s=np.clip((np.arange(len(h))-u)/max(1,d-u),0,1);T=(d-u)/60;c['float']=np.round(h[:,1]-((h[u,1]*(1-s)+h[d,1]*s)+4.9*T*T*s*(1-s)),3).tolist();c['stand']=[round(float(h[u,1]),3),round(float(h[d,1]),3)] # how the hips ride above a thrown ball that leaves and lands with them
        pt=np.concatenate([g[:,I[s+b]][:,[1,2]] for s in('Left','Right') for b in('Toe','Foot','Leg')],1);Q=np.round(q*32767).astype('<i2');E=np.clip(np.round(pt*1000),-32000,32000).astype('<i2')
        for i in range(len(h)):body.append(h[i].astype('<f4').tobytes()+Q[i].tobytes()+E[i].tobytes())
        at+=len(h);head.append(c);tl=g[:,[I['LeftToe'],I['RightToe']],1].min(1);print('%-46s %-5s %3d fr in %.1f out %.1f | off %d on %d | hips from the edge %.2f at the start, %.2f foot off, %.2f at the end | toes %.2f start %.2f down | jerk %d knee %d | hands %s'%(c['name'][:46],kind,len(h),c['vin'],c['vout'],u,d,h[0,2],h[u,2],h[-1,2],tl[:u+1].min(),tl[d:].min()-rise,fr['jerk'][a:b].max(),fr['knee'][a:b].min(),c['hands']))
    j=json.dumps(dict(bones=N,clips=head),separators=(',',':')).encode();j+=b' '*(-len(j)%4)
    with open(M.G+'/public/data/parkour.bin','wb') as o:o.write(b'MOVE'+np.uint32(len(j)).tobytes()+j+b''.join(body))
    print(len(head),'moves,',at,'frames,',os.path.getsize(M.G+'/public/data/parkour.bin')//1000,'KB')
