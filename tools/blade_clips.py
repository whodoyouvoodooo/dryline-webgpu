"""Puts knife moves and two punches from other rigs on the skeleton of the motion data and keeps them in mocap/blade.npz, for tools/melee.py.
Run: python tools/blade_clips.py <folder of tools/blend_anim.py's files>
Sources: Paragon animations on Unreal's Manny (Epic Games; licensed for use with Unreal Engine), see CREDITS.md."""
import os,sys,glob,numpy as np;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import mocap as M
from scipy.interpolate import CubicSpline
from scipy.spatial.transform import Rotation as Ro
G=M.G;N=M.NAMES[1:];I={n:i for i,n in enumerate(N)}
MANNY=dict(Hips='pelvis',Spine='spine_02',Spine1='spine_03',Spine2='spine_05',Neck='neck_01',Head='head',**{f'{s}{a}':f'{b}_{s[0].lower()}' for s in('Left','Right') for a,b in dict(UpLeg='thigh',Leg='calf',Foot='foot',Toe='ball',Shoulder='clavicle',Arm='upperarm',ForeArm='lowerarm',Hand='hand').items()})
MIXAMO=dict(Hips='Hips',Spine='Spine',Spine1='Spine1',Spine2='Spine2',Neck='Neck',Head='Head',**{s+a:s+a+('Base' if a=='Toe' else '') for s in('Left','Right') for a in('UpLeg','Leg','Foot','Toe','Shoulder','Arm','ForeArm','Hand')});LONG=dict(MIXAMO,Spine1='Spine2',Spine2='Spine3')
NEXT=dict(UpLeg='Leg',Leg='Foot',Foot='Toe',Shoulder='Arm',Arm='ForeArm',ForeArm='Hand')
# name, file, first and last frame, frame where the edge is through the middle, the arm that cuts
CLIPS=[('stance','Kallari_Idle_Combat_NonAdditive',0,230,0),('fore','Kallari_Attack_Melee_C',0,30,8),('back','Countess_Primary_Attack_A_Normal',0,22,6),('up','Countess_Primary_Attack_Normal',0,22,5),('spin','Kallari_Attack_Melee_A',0,32,6),('step','Countess_Primary_Attack_B_Normal',0,24,5),
    ('smash','a_hard_punch_v1',14,52,28,LONG),('upper','05_01_004_Hit_punch_R_03',116,150,130,MIXAMO)]
def tpose():
    n,gp,gr=M.bvh(G+'/mocap/fight/fightAndSports1_subject4.bvh.zip');ix=[n.index(M.SRC.get(x,x)) for x in N];P,Q=gp[:,ix],gr[:,ix];s=np.linalg.norm(P[:,I['LeftHand']]-P[:,I['RightHand']],axis=1)-3*abs(P[:,I['LeftHand'],1]-P[:,I['LeftArm'],1])-3*abs(P[:,I['RightHand'],1]-P[:,I['RightArm'],1]);k=int(s.argmax())
    l=P[k,I['LeftArm']]-P[k,I['RightArm']];a=np.arctan2(l[2],l[0]);q=np.array([np.cos(a/2),0,np.sin(a/2),0]);p=M.rot(np.broadcast_to(q,(22,4)),P[k]-P[k,0]);print('T-pose at frame',k,'span',np.linalg.norm(p[I['LeftHand']]-p[I['RightHand']]).round(2));return p,Ro.from_quat(M.mul(np.broadcast_to(q,(22,4)),Q[k])[:,[1,2,3,0]]).as_matrix()
def swing(a,b):a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);v=np.cross(a,b);K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+K+K@K/(1+a@b)
if __name__=='__main__':
    TP,TR=tpose();leg=lambda P:np.linalg.norm(P[I['LeftUpLeg']]-P[I['LeftLeg']])+np.linalg.norm(P[I['LeftLeg']]-P[I['LeftFoot']]);out={}
    for name,f,a,b,hit,*rig in CLIPS:
        rig=rig[0] if rig else MANNY;z=np.load(glob.glob(f'{sys.argv[1]}/*{f}.npz')[0]);n=[str(x) for x in z['names']];ix=[n.index(rig[x]) for x in N];r=z['rest'][ix].astype(float);W=z['W'][a:b+1][:,ix].astype(float);un=lambda R:R/np.linalg.norm(R,axis=-2,keepdims=True)
        l=r[I['LeftUpLeg'],:3,3]-r[I['RightUpLeg'],:3,3];l/=np.linalg.norm(l);U=np.array([0,0,1.]);A=np.stack([l,U,np.cross(l,U)]);rp=r[:,:3,3]@A.T;k=leg(TP)/leg(rp);p=W[:,:,:3,3]@A.T*k;foot=min(rp[I['LeftToe'],1],rp[I['RightToe'],1])*k
        if rig is not MANNY:foot=np.percentile(p[:,[I['LeftToe'],I['RightToe']],1],5) # their rest pose does not stand on the floor
        D=A@un(W[:,:,:3,:3])@np.swapaxes(un(r[:,:3,:3]),-1,-2)@A.T;R=np.empty((len(p),22,3,3))
        for j,x in enumerate(N):
            side=next((s for s in('Left','Right') if x.startswith(s)),'');c=x[len(side):];c='ForeArm' if c=='Hand' else c;s=np.eye(3)
            if side and c in('UpLeg','Leg','Arm','ForeArm'):u,v=I[side+c],I[side+NEXT[c]];s=swing(TP[v]-TP[u],rp[v]-rp[u])
            R[:,j]=D[:,j]@s@TR[j]
        t=np.arange(len(p))/float(z['fps']);T=np.arange(0,t[-1]+1e-6,1/60);h=p[:,0]-[0,foot,0];h0=h[0]*[1,0,1];q=Ro.from_matrix(R.reshape(-1,3,3)).as_quat().reshape(-1,22,4)[...,[3,0,1,2]];q=M.unroll(q)
        out[name+'_hips']=CubicSpline(t,h-h0)(T).astype(np.float32);out[name+'_rot']=M.unit(CubicSpline(t,q)(T)).astype(np.float32);out[name+'_hit']=round((hit-a)/float(z['fps'])*60)
        print(name,f,len(T),'frames, blow at',out[name+'_hit'],'hips',out[name+'_hips'][0].round(2),'travel',np.ptp(out[name+'_hips'],axis=0).round(2))
        if rig is not MANNY:
            if '-v' in sys.argv:h_=p[:,I['RightHand']]-p[:,I['Hips']];v_=np.linalg.norm(np.gradient(h_,axis=0),axis=1)*30;print([(i+a,h_[i].round(2).tolist(),round(float(v_[i]),1)) for i in range(len(p))])
            continue
        # where the cutting hand goes as the eyes see it: right, up and ahead of the head in metres, the way the hand points and its palm
        g=lambda b_:z['W'][a:b+1][:,n.index(b_),:3,3].astype(float)@A.T*k;ne=lambda v:v/np.linalg.norm(v,axis=1,keepdims=True);al=ne(g('middle_01_r')-g('hand_r'));pa=ne(np.cross(al,g('pinky_01_r')-g('index_01_r')));w=g('hand_r')-g('head')-[0,.07,0];E=[-1,1,1]
        out[name+'_view']=CubicSpline(t,np.concatenate([w*E,al*E,pa*E],1))(T).astype(np.float32)
        if '-v' in sys.argv:
            for i in range(0,min(len(T),40),2):print('  ',i,out[name+'_view'][i].round(2))
    np.savez_compressed(G+'/mocap/blade.npz',**out);print(os.path.getsize(G+'/mocap/blade.npz')//1000,'KB')
