"""Fit the fingerless tactical gloves from BarcodeGames' AKM (Sketchfab) to the Petite hands. Run: python tools/gloves.py
Each glove joint is turned and stretched onto Petite's, the result is wrapped a millimetre or two outside her skin,
and it takes its joint weights from the skin beneath, so the two bend as one. Writes public/gloves/."""
import os,sys,json,struct,subprocess,tempfile,glob,re,numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix,diags
from scipy.sparse.csgraph import dijkstra
from PIL import Image
G='C:/Users/whodo/GAME';SRC=G+'/Code Repos/Games/notsrike/public/weapons/akm';OUT=G+'/dryline-webgpu/public/gloves';os.makedirs(OUT,exist_ok=True)
code=open(G+'/dryline-webgpu/tools/anatomy.py',encoding='utf8').read();code=code[code.index("BASE="):code.index('A=GLB(')];code=re.sub(r';OUT=.*','',code);exec(code)
J=os.path.join(tempfile.gettempdir(),'glove.json')
subprocess.run(['C:/Program Files/Blender Foundation/Blender 5.3/blender.exe','-b','--factory-startup','-P',G+'/dryline-webgpu/tools/glove_export.py','--',SRC+'/akm.fbx',J],stdout=subprocess.DEVNULL,check=True)
d=json.load(open(J));m=next(x for x in d['meshes'] if x['m'][0]=='Glove_D')
# joints, in y-up metres-ish space
yup=lambda a:np.stack([a[...,0],a[...,2],-a[...,1]],-1);AP={re.sub(r'_0\d+$','',k):yup(np.array(v['h'])) for k,v in d['bones'].items()}
B=GLB(BASE);bi=next(i for i,n in enumerate(B.N) if 'body' in n.get('name','').lower() and 'mesh' in n);bj=B.g['skins'][B.N[bi]['skin']]['joints'];bn=[B.N[j]['name'] for j in bj];BP={n.replace('mixamorig',''):B.world(j)[:3,3] for n,j in zip(bn,bj)}
q=B.g['meshes'][B.N[bi]['mesh']]['primitives'][0]['attributes'];SK=B.acc(q['POSITION']).astype(float);SN=B.acc(q['NORMAL']).astype(float);SJ=B.acc(q['JOINTS_0']).astype(int);SW=B.acc(q['WEIGHTS_0']).astype(float);SW/=SW.sum(1,keepdims=True)
V=yup(np.array(m['v'],float));N=yup(np.array(m['n'],float));F=np.array(m['f']);UV=np.array(m['uv']);unit=lambda v:v/np.linalg.norm(v)
def swing(a,b):
    a,b=unit(a),unit(b);c=np.cross(a,b);e=a@b;K=np.array([[0,-c[2],c[1]],[c[2],0,-c[0]],[-c[1],c[0],0]]);return np.eye(3)+K+K@K/(1+e)
def frame(x,y):
    x=unit(x);z=unit(np.cross(x,y));return np.stack([x,np.cross(z,x),z],1)
FIT={}
for s in('Left','Right'):
    h=s+'Hand';ta=AP[h+'Pinky1']-AP[h+'Index1'];tb=BP[h+'Pinky1']-BP[h+'Index1'];da=AP[h+'Middle1']-AP[h];db=BP[h+'Middle1']-BP[h];lat=np.linalg.norm(tb)/np.linalg.norm(ta)
    R=frame(db,tb)@frame(da,ta).T;u=unit(da);L=R@(lat*(np.eye(3)-np.outer(u,u))+np.linalg.norm(db)/np.linalg.norm(da)*np.outer(u,u));FIT[h]=(L,BP[h]-L@AP[h]);FIT[s+'ForeArm']=FIT[h]
    for f in('Thumb','Index','Middle','Ring','Pinky'):
        for i in(1,2,3):
            a=h+f+str(i);c=h+f+str(i+1);x=AP[c]-AP[a];y=(BP[c]-BP[a]) if i<3 else (BP[a]-BP[h+f+'2'])*np.linalg.norm(x)/np.linalg.norm(AP[a]-AP[h+f+'2'])
            u=unit(x);S=lat*(np.eye(3)-np.outer(u,u))+np.linalg.norm(y)/np.linalg.norm(x)*np.outer(u,u);L=swing(R@x,y)@R@S;FIT[a]=(L,BP[a]-L@AP[a])
        FIT[h+f+'4']=FIT[h+f+'3']
P=np.zeros_like(V);Q=np.zeros_like(N)
for i,w in enumerate(m['w']):
    t=0
    for g,k in w:
        g=re.sub(r'_0\d+$','',g)
        if g in FIT:L,o=FIT[g];P[i]+=k*(L@V[i]+o);Q[i]+=k*(L@N[i]);t+=k
    P[i]/=t;Q[i]=unit(Q[i])
print('fitted',P.min(0).round(3),P.max(0).round(3),'joint',BP['LeftHand'].round(3),BP['LeftHandMiddle3'].round(3))
# weld seams, smooth over the surface
_,inv=np.unique(np.round(V*1e5).astype(int),axis=0,return_inverse=True);inv=inv.ravel();n=inv.max()+1;first=np.zeros(n,int);first[inv]=np.arange(len(V))
e=inv[np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]])];und=np.sort(e,1);ue,cnt=np.unique(und,axis=0,return_counts=True)
W=coo_matrix((np.ones(len(ue)*2),(np.r_[ue[:,0],ue[:,1]],np.r_[ue[:,1],ue[:,0]])),(n,n)).tocsr();D=diags(1/np.maximum(np.asarray(W.sum(1)).ravel(),1))@W
p=P[first].copy();qn=np.zeros((n,3));np.add.at(qn,inv,Q);qn/=np.linalg.norm(qn,axis=1,keepdims=True)
near=(np.abs(SK[:,0])>abs(BP['LeftHand'][0])-.09);HK,HN,HJ,HW=SK[near],SN[near],SJ[near],SW[near];tree=cKDTree(HK)
def gap(x):
    dd,ii=tree.query(x,24);ok=np.einsum('ijk,ik->ij',HN[ii],qn)>-.1;ww=np.where(ok,1,1e-4)/(dd+1e-4)**2;ww/=ww.sum(1,keepdims=True);nn=np.einsum('ij,ijk->ik',ww,HN[ii]);nn/=np.linalg.norm(nn,axis=1,keepdims=True)
    return np.einsum('ij,ij->i',x-np.einsum('ij,ijk->ik',ww,HK[ii]),nn),nn,ii,ww
g0,*_=gap(p);print('gap before mm',np.percentile(g0*1000,[1,25,50,75,99]).round(1))
for it in range(40):
    g,nn,_,_=gap(p);want=np.clip(g,.0014,.0042);mv=(want-g)[:,None]*nn
    for _ in range(3 if it<25 else 1):mv=.5*mv+.5*(D@mv)
    p+=mv*.7
for _ in range(6):g,nn,_,_=gap(p);p+=np.maximum(.0011-g,0)[:,None]*nn
g,_,ii,ww=gap(p);print('gap after mm',np.percentile(g*1000,[1,25,50,75,99]).round(1))
# weights from the skin beneath
full=np.zeros((n,len(bn)));
for k in range(ii.shape[1]):
    for c in range(4):np.add.at(full,(np.arange(n),HJ[ii[:,k],c]),ww[:,k]*HW[ii[:,k],c])
top=np.argsort(-full,1)[:,:4];tw=np.take_along_axis(full,top,1);tw/=tw.sum(1,keepdims=True)
# distance along the surface to an open edge, so the skin shows again at the finger holes
edge=np.unique(ue[cnt==1]);ln=np.linalg.norm(p[ue[:,0]]-p[ue[:,1]],axis=1);C=coo_matrix((np.r_[ln,ln]+1e-9,(np.r_[ue[:,0],ue[:,1]],np.r_[ue[:,1],ue[:,0]])),(n,n)).tocsr();rim=dijkstra(C,indices=edge,min_only=True) if len(edge) else np.ones(n);print('open edge vertices',len(edge),'rim max mm',(rim[np.isfinite(rim)].max()*1000).round())
rim=np.where(np.isfinite(rim),rim,0)
# fresh normals on the welded surface; tangents for the normal map
fn=np.cross(p[inv[F[:,1]]]-p[inv[F[:,0]]],p[inv[F[:,2]]]-p[inv[F[:,0]]]);vn=np.zeros((n,3));[np.add.at(vn,inv[F[:,k]],fn) for k in range(3)];vn/=np.linalg.norm(vn,axis=1,keepdims=True)
flip=np.sign(np.sum(vn*qn));print('winding',flip,'agree',(np.einsum('ij,ij->i',vn,qn)*flip>0).mean().round(3))
if flip<0:F=F[:,::-1];vn=-vn
pos,nor=p[inv],vn[inv];uv=np.c_[UV[:,0],1-UV[:,1]]
e1,e2=pos[F[:,1]]-pos[F[:,0]],pos[F[:,2]]-pos[F[:,0]];d1,d2=uv[F[:,1]]-uv[F[:,0]],uv[F[:,2]]-uv[F[:,0]];r=d1[:,0]*d2[:,1]-d2[:,0]*d1[:,1];r=np.where(np.abs(r)<1e-12,1e-12,r)
sd=((e1*d2[:,1:]-e2*d1[:,1:])/r[:,None]);bd=((e2*d1[:,:1]-e1*d2[:,:1])/r[:,None]);tan=np.zeros_like(pos);bit=np.zeros_like(pos)
for k in range(3):np.add.at(tan,F[:,k],sd);np.add.at(bit,F[:,k],bd)
tan-=nor*np.einsum('ij,ij->i',tan,nor)[:,None];tan/=np.maximum(np.linalg.norm(tan,axis=1,keepdims=True),1e-9);hand=np.where(np.einsum('ij,ij->i',np.cross(nor,tan),bit)<0,-1,1)
head=json.dumps({'vertices':len(pos),'indices':F.size,'bones':[x for x in bn]}).encode();head+=b' '*(-len(head)%4)
with open(OUT+'/glove.bin','wb') as f:
    f.write(struct.pack('<4sI',b'GLOV',len(head))+head)
    for a in(pos,nor,np.c_[tan,hand],uv,tw[inv],rim[inv]):f.write(np.asarray(a,'<f4').tobytes())
    f.write(top[inv].astype('<u4').tobytes());f.write(F.astype('<u4').tobytes())
pick=lambda k:Image.open(glob.glob(f'{SRC}/*Glove_{k}.png')[0]).convert('RGB')
pick('D').save(OUT+'/color.webp',quality=95);pick('N').save(OUT+'/normal.webp',quality=97)
g,s=(np.asarray(pick(k))[...,0] for k in('Gloss','Specular'));Image.fromarray(np.dstack([g,s,g])).save(OUT+'/gloss.webp',quality=92);print({f:os.path.getsize(OUT+'/'+f)//1024 for f in os.listdir(OUT)})
