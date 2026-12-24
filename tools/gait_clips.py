"""Puts walks, runs, sprints and crouched moves recorded on Unreal's mannequins on the skeleton of the motion data, for tools/mocap.py.
Run: python tools/gait_clips.py <folder with tools/blend_moves.py's .npz files>   ->  mocap/gait.npz (30 a second)
Sources: Epic's Game Animation Sample and the women's moves of Lyra (Epic Games; licensed for use with Unreal Engine), see CREDITS.md."""
import os,sys,glob,re,numpy as np;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import mocap as M
from blade_clips import MANNY,NEXT,N,I,tpose,swing
from scipy.spatial.transform import Rotation as Ro
SKIP=re.compile(r'Idle_Break|Transition_(Crouch|Stand)|_360|Troy|Shuffle_RFF|Switch') # fidgets, changes of height and pirouettes: nothing the player asks for by moving
LEG=[(I[s+a],I[s+b]) for s in('Left','Right') for a,b in(('UpLeg','Leg'),('Leg','Foot'),('Arm','ForeArm'),('ForeArm','Hand'))]
un=lambda R:R/np.linalg.norm(R,axis=-2,keepdims=True)
if __name__=='__main__':
    TP,TR=tpose();leg=lambda P:np.linalg.norm(P[I['LeftUpLeg']]-P[I['LeftLeg']])+np.linalg.norm(P[I['LeftLeg']]-P[I['LeftFoot']]);out={};stat={};off=[]
    par=[-1]+[M.PAR[j+1]-1 for j in range(1,22)];bone=np.array([[0,0,0]]+[Ro.from_matrix(TR[p]).inv().apply(TP[j]-TP[p]) for j,p in enumerate(par) if p>=0])
    for file in sorted(glob.glob(sys.argv[1]+'/*.npz')):
        z=np.load(file);n=[str(x) for x in z['names']];ix=[n.index(MANNY[x]) for x in N];r=z['|rest'][ix].astype(float)
        l=r[I['LeftUpLeg'],:3,3]-r[I['RightUpLeg'],:3,3];l/=np.linalg.norm(l);U=np.array([0,0,1.]);A=np.stack([l,U,np.cross(l,U)]);rp=r[:,:3,3]@A.T;k=leg(TP)/leg(rp);foot=min(rp[I['LeftToe'],1],rp[I['RightToe'],1])*k;low=min(TP[I['LeftToe'],1],TP[I['RightToe'],1]);print(os.path.basename(file),'size',round(k,3),'toe at rest',round(foot,3),'ours',round(low-0,3))
        S=np.tile(np.eye(3),(22,1,1))
        for j,x in enumerate(N):
            side=next((s for s in('Left','Right') if x.startswith(s)),'');c=x[len(side):];c='ForeArm' if c=='Hand' else c
            if side and c in('UpLeg','Leg','Arm','ForeArm'):u,v=I[side+c],I[side+NEXT[c]];S[j]=swing(TP[v]-TP[u],rp[v]-rp[u])
        rest=np.swapaxes(un(r[:,:3,:3]),-1,-2)
        for name in z.files:
            if '|' in name or name=='names' or SKIP.search(name) or name in out:continue
            fps=float(z[name+'|fps']);W=z[name][:,ix].astype(float);assert abs(fps-30)<.01,(name,fps);p=W[:,:,:3,3]@A.T*k
            R=A@un(W[:,:,:3,:3])@rest@A.T@S@TR;q=Ro.from_matrix(R.reshape(-1,3,3)).as_quat().reshape(-1,22,4)[...,[3,0,1,2]];h=p[:,0]-[0,foot,0]
            if re.search(r'_Loop|_(Jog|Walk)_(Fwd|Bwd|Left|Right)$',name) and len(h)>8 and not re.search('Idle',name): # a cycle: played three times over, each round carrying on where the last one ended
                step=(h[-1]-h[0])*[1,0,1]
                yaw=lambda v:np.arctan2(v[0],v[2]);side=p[:,I['LeftUpLeg']]-p[:,I['RightUpLeg']];turn=yaw(side[-1])-yaw(side[0]);turn=(turn+np.pi)%(2*np.pi)-np.pi
                gap=np.degrees(2*np.arccos(np.clip(np.abs((M.mul(np.array([np.cos(turn/2),0,np.sin(turn/2),0])[None],q[0])*q[-1]).sum(-1)),0,1))).max()
                if gap<14:
                    H,Q=[h],[q];P0,a0=h[-1],turn
                    for _ in range(2):y=np.array([np.cos(a0/2),0,np.sin(a0/2),0]);H.append((M.rot(np.broadcast_to(y,(len(h),4)),(h-h[0]*[1,0,1]))+P0*[1,0,1])[1:]);Q.append(M.mul(np.broadcast_to(y,q.shape),q)[1:]);P0,a0=H[-1][-1],a0+turn
                    h,q=np.concatenate(H),np.concatenate(Q);p=None
            v=np.linalg.norm(np.gradient(h[:,[0,2]],axis=0),axis=1)*30;turning=np.degrees(2*np.arccos(np.clip(np.abs((q[1:,0]*q[:-1,0]).sum(-1)),0,1)))*30;busy=np.where((v>.12)|(np.append(turning,0)>25))[0]
            if len(busy) and 'Idle_Loop' not in name:a,b=max(0,busy[0]-8),min(len(h),busy[-1]+28);h,q=h[a:b],q[a:b] # half a second to settle, not five
            if len(h)<34:off.append((name,len(h)));continue
            q=M.unroll(q);g=np.empty((len(h),22,3));g[:,0]=h
            for j,b in enumerate(par):
                if b>=0:g[:,j]=g[:,b]+M.rot(q[:,b],np.broadcast_to(bone[j],(len(h),3)))
            toe=g[:,[I['LeftToe'],I['RightToe']],1].min()
            if p is not None and len(p)==len(h):d=M.unit(g[:,[b for a,b in LEG]]-g[:,[a for a,b in LEG]]);e=M.unit(p[:,[b for a,b in LEG]]-p[:,[a for a,b in LEG]]);bend=np.degrees(np.arccos(np.clip((d*e).sum(-1),-1,1)))
            else:bend=np.zeros(1)
            out[name]=(h.astype(np.float32),np.round(M.unit(q)*32767).astype(np.int16));kind=re.sub(r'_(Lfoot|Rfoot|LFoot|RFoot).*','',name);stat[name]=(len(h),np.percentile(v,95),np.median(h[:,1]),h[:,1].min(),toe,bend.mean(),bend.max())
    s=np.array(list(stat.values()));print(len(out),'clips',int(s[:,0].sum()),'frames',round(s[:,0].sum()/1800,1),'min; limbs off by',s[:,5].mean().round(1),'mean',s[:,6].max().round(1),'most; lowest toe',np.percentile(s[:,4],[0,50,100]).round(3));print('too short:',len(off),off[:12])
    for w in('Neutral_Walk','Relaxed_Walk','Neutral_Run','Relaxed_Run','Neutral_Sprint','Relaxed_Sprint','Neutral_Crouch','avoid','Stand_','MF_Unarmed_Walk','MF_Unarmed_Jog','MF_Rifle','MF_Pistol'):
        x=np.array([v for k_,v in stat.items() if w in k_]);print(f'{w:16s} {len(x):4d} clips {int(x[:,0].sum()):6d} frames  speed median {np.median(x[:,1]):.2f} top {x[:,1].max():.2f}  hips {np.median(x[:,2]):.2f} lowest {x[:,3].min():.2f}')
    names=list(out);st=np.cumsum([0]+[len(out[n][0]) for n in names]);np.savez_compressed(M.G+'/mocap/gait.npz',names=names,start=st,hips=np.concatenate([out[n][0] for n in names]),rot=np.concatenate([out[n][1] for n in names]));print(os.path.getsize(M.G+'/mocap/gait.npz')//10**6,'MB')
