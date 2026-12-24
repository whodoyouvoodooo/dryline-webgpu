"""Cuts the strikes out of the recorded fight takes in mocap/fight/ (LAFAN1 re-solved, CC BY-NC-ND 4.0), adds the ones from other rigs (tools/blade_clips.py), and writes public/data/melee.bin.
Run: python tools/melee.py   Every cut is turned so that the blow goes along +z, with the hips starting over the origin.
Layout: 'MELE', length of the JSON head, the head, then for each frame the hips (3 x float32) and 22 world turns (4 x int16, w first)."""
import os,sys,json,zipfile,numpy as np;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import mocap as M
from concurrent.futures import ProcessPoolExecutor
from scipy.ndimage import gaussian_filter1d
G=M.G;N=M.NAMES[1:];I={n:i for i,n in enumerate(N)};S4='fightAndSports1_subject4';S1='fightAndSports1_subject1'
# name, take, first frame, frame of the blow, last frame, what strikes
CUTS=[('jab',S4,2494,2509,2524,'LeftHand'),('cross',S4,2516,2533,2562,'RightHand'),('lunge',S4,2652,2674,2706,'LeftHand'),('kick',S4,1968,1996,2032,'RightFoot'),('hook',S1,6908,6928,6954,'RightHand')]
def load(n):
    names,gp,gr=M.bvh(f'{G}/mocap/fight/{n}.bvh.zip');ix=[names.index(M.SRC.get(x,x)) for x in N];return n,gp[:,ix],M.unit(gaussian_filter1d(M.unroll(gr[:,ix]),.7,axis=0))
def offsets(P,Q):return [None]+[M.rot(M.inv(Q[0,M.PAR[j+1]-1]),P[0,j]-P[0,M.PAR[j+1]-1]) for j in range(1,22)]
def turn(P,Q,a,c):
    q=np.array([np.cos(a/2),0,np.sin(a/2),0]);P=P-c;return M.rot(np.broadcast_to(q,P.shape[:-1]+(4,)),P),M.mul(np.broadcast_to(q,Q.shape),Q)
if __name__=='__main__':
    with ProcessPoolExecutor(2) as ex:T={n:(P,Q) for n,P,Q in ex.map(load,sorted({c[1] for c in CUTS}))}
    head=[];body=[];f=0;OFF=offsets(*T[S4])
    def add(name,P,Q,hit,part,**more):
        global f
        con=[(np.linalg.norm(np.gradient(P[:,I[s+'Toe']],axis=0),axis=1)*60<.35).astype(int).tolist() for s in('Left','Right')]
        head.append(dict(name=name,start=f,frames=len(P),hit=hit,part=part,feet=con,**more));f+=len(P)
        body.append(b''.join(np.float32(P[t,0]).tobytes()+np.round(Q[t]*32767).astype('<i2').tobytes() for t in range(len(P))))
    for name,n,a,k,b,part in CUTS:
        P,Q=T[n];root=P[:,I['LeftArm' if part.startswith('Left') else 'RightArm']]
        w=slice(k-7,k+8);j=k-7+int(np.argmax(np.linalg.norm(P[w,I[part]]-P[w,I['Hips']]*[1,0,1]-[0,1,0],axis=1)));d=P[j,I[part]]-P[a:k,I['Hips']].mean(0);p,q=turn(P[a:b],Q[a:b],-np.arctan2(d[0],d[2]),P[a,I['Hips']]*[1,0,1])
        e=P[j,I[part]]-P[j,I[part.replace('Hand','Arm').replace('Foot','UpLeg')]];add(name,p,q,j-a,part)
        print(name,'frames',b-a,'blow at',j-a,'reach',round(float(np.linalg.norm(e)),2),'height',round(float(P[j,I[part],1]),2),'ahead of hips',round(float(p[j-a,I[part],2]-p[j-a,I['Hips'],2]),2),'hips travel',p[:,I['Hips'],2].min().round(2),p[:,I['Hips'],2].max().round(2),'feet',p[0,I['LeftFoot'],2].round(2),p[0,I['RightFoot'],2].round(2))
    # the guard: hands up, left foot leading, nearly still, and ending as it began; the last stretch is mixed into the first
    best=None
    for n,(P,Q) in T.items():
        V=np.gradient(P,axis=0)*60;l=P[:,I['LeftUpLeg']]-P[:,I['RightUpLeg']];l=M.unit(l*[1,0,1]);fw=np.stack([-l[:,2],0*l[:,0],l[:,0]],1);dot=lambda v,w:np.einsum('ij,ij->i',v,w)
        ch=P[:,I['Spine2']];ok=np.ones(len(P),bool)
        for s in('Left','Right'):h=P[:,I[s+'Hand']]-ch;ok&=(h[:,1]>.02)&(h[:,1]<.42)&(dot(h,fw)>.1)&(dot(h,fw)<.5)
        st=dot(P[:,I['LeftFoot']]-P[:,I['RightFoot']],fw);ok&=(st>.12)&(st<.7)&(np.linalg.norm((P[:,I['Head']]-P[:,I['Hips']])[:,[0,2]],axis=1)<.24);R=P-P[:,[I['Hips']]]*[1,0,1];R=np.stack([np.einsum('tjk,tk->tj',R,l),R[...,1],np.einsum('tjk,tk->tj',R,fw)],-1);sp=np.linalg.norm(V,axis=2).mean(1)
        for w in(60,80,100,130):
            for a in range(60,len(P)-w-60,3):
                if ok[a:a+w].all():
                    e=np.abs(R[a]-R[a+w]).mean()*6+sp[a:a+w].mean()+.004*(130-w)
                    if best is None or e<best[0]:best=(e,n,a,w)
    e,n,a,w=best;P,Q=T[n];B=16;d=(P[a:a+w,I['LeftHand']]+P[a:a+w,I['RightHand']]).mean(0)/2-P[a:a+w,I['Hips']].mean(0);an=-np.arctan2(d[0],d[2]);c=P[a:a+w,I['Hips']].mean(0)*[1,0,1]
    p,q=turn(P[a-B:a+w],Q[a-B:a+w],an,c);u=(np.arange(B)+1)/(B+1);u=u*u*(3-2*u)
    for i in range(B):s=np.sign(np.sum(q[w+i]*q[i],-1,keepdims=True));p[w+i]=p[w+i]*(1-u[i])+p[i]*u[i];q[w+i]=M.unit(q[w+i]*(1-u[i])+q[i]*s*u[i])
    add('guard',p[B:],q[B:],0,'');print('guard',n,a,w,'score',round(float(e),3),'height of hands',P[a,[I['LeftHand'],I['RightHand']],1].round(2))
    # the knife: stance and cuts from mocap/blade.npz (tools/blade_clips.py). name, first and last frame. `view`: where the hand goes as the eyes see it, sixty times a second
    Z=np.load(G+'/mocap/blade.npz')
    for name,a,b in [('stance',0,553),('fore',4,46),('step',0,40),('up',1,42),('spin',0,62),('smash',10,77),('upper',8,50)]: # the last two are bare-handed
        q=Z[name+'_rot'][a:b];h=Z[name+'_hips'][a:b].astype(float);b=a+len(q);h[:,[0,2]]-=h[0,[0,2]];hit=int(Z[name+'_hit'])-a +(3 if name=='upper' else 0) if name!='stance' else 0;P=np.zeros((len(q),22,3));P[:,0]=h
        if name=='spin':P[:,0,1]=.8+(h[:,1]-.8)*.3 # she turns on the spot instead of leaping
        for j in range(1,22):p=M.PAR[j+1]-1;P[:,j]=P[:,p]+M.rot(q[:,p],np.broadcast_to(OFF[j],(len(q),3)))
        q=q.astype(float)
        if name in('smash','upper'):d=P[hit,I['RightHand']]-P[:hit,0].mean(0);P,q=turn(P,q,-np.arctan2(d[0],d[2]),np.zeros(3))
        if name=='upper': # recorded leaning far back: from the waist up she is set upright again, but for a little
            e=P[:,I['Head']]-P[:,0];x=np.arctan2(-e[:,2],e[:,1])*.8;x=np.maximum(x,0)
            for j in range(1,22):
                if not any(k in N[j] for k in('Leg','Foot','Toe')):q[:,j]=M.unit(M.mul(np.stack([np.cos(x/2),np.sin(x/2),0*x,0*x],1),q[:,j]))
                p=M.PAR[j+1]-1;P[:,j]=P[:,p]+M.rot(q[:,p],np.broadcast_to(OFF[j],(len(q),3)))
        add(name,P,q,hit,'' if name=='stance' else 'RightHand',**({} if name in('stance','smash','upper') else dict(view=np.round(Z[name+'_view'][a:b],3).tolist())));print(name,len(q),'frames, edge through at',hit)
    h=json.dumps(dict(bones=N,clips=head)).encode();h+=b' '*(-len(h)%4)
    with open(G+'/public/data/melee.bin','wb') as o:o.write(b'MELE'+np.uint32(len(h)).tobytes()+h+b''.join(body))
    print(f,'frames',os.path.getsize(G+'/public/data/melee.bin')//1000,'KB')
