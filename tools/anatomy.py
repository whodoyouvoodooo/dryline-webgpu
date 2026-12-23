"""Rig the Atlas anatomy to the MetaHuman-derived "Petite" skeleton.

in : Atlas GLB (69 joints, own rest pose), Petite base.glb (52 mixamorig joints, skin surface)
out: public/models/anatomy.glb: same tissues and textures, Petite's rest pose, skeleton and proportions.

1 fit    each Atlas bone is turned, stretched and moved onto its Petite counterpart; vertices blend the fits
2 wrap   the Atlas skin is drawn onto the Petite skin (non-rigid closest point, smoothed over the mesh)
3 carry  everything under the skin follows the skin around it
4 tuck   whatever still pokes out is pushed back below the surface
5 bind   weights move to Petite's joints; heart, lungs, diaphragm and jaw keep joints of their own
"""
import sys,json,struct,time,numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix,diags
T0=time.time();G='C:/Users/whodo/GAME'
ATLAS=G+'/spawn/game-28-assets/cdn/value.35c7996829513115ebf107fcbf4c9d76591b891ca37a2667bcfef83ec37fe665.glb'
BASE=G+'/motion-matching-web/public/wardrobe/base.glb';OUT=G+'/dryline-webgpu/public/models/anatomy.glb'
CT={5121:np.uint8,5123:np.uint16,5125:np.uint32,5126:np.float32};NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
class GLB:
    def __init__(s,p):
        b=open(p,'rb').read();n=struct.unpack_from('<I',b,12)[0];s.g=json.loads(b[20:20+n]);s.b=memoryview(b)[28+n:]
        s.N=s.g['nodes'];s.par={c:i for i,x in enumerate(s.N) for c in x.get('children',[])};s.W={}
    def acc(s,i):
        a=s.g['accessors'][i];v=s.g['bufferViews'][a['bufferView']];d=np.dtype(CT[a['componentType']]);k=NC[a['type']];st=v.get('byteStride',0) or d.itemsize*k
        o=v.get('byteOffset',0)+a.get('byteOffset',0);raw=np.frombuffer(s.b,np.uint8,(a['count']-1)*st+d.itemsize*k,o)
        x=np.lib.stride_tricks.as_strided(raw,(a['count'],d.itemsize*k),(st,1)).copy().view(d).reshape(a['count'],k)
        return x.astype(np.float32)/np.iinfo(d).max if a.get('normalized') else x
    def local(s,n):
        if 'matrix' in n:return np.array(n['matrix'],float).reshape(4,4).T
        x,y,z,w=n.get('rotation',[0,0,0,1]);R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
        M=np.eye(4);M[:3,:3]=R*np.array(n.get('scale',[1,1,1]));M[:3,3]=n.get('translation',[0,0,0]);return M
    def world(s,i):
        if i not in s.W:s.W[i]=(s.world(s.par[i]) if i in s.par else np.eye(4))@s.local(s.N[i])
        return s.W[i]
A=GLB(ATLAS);B=GLB(BASE)
aj=A.g['skins'][0]['joints'];an=[A.N[j]['name'] for j in aj];AP={n:A.world(j)[:3,3] for n,j in zip(an,aj)}
bi=next(i for i,n in enumerate(B.N) if 'body' in n.get('name','').lower() and 'mesh' in n);bs=B.N[bi]['skin'];bj=B.g['skins'][bs]['joints'];bn=[B.N[j]['name'].replace('mixamorig','') for j in bj]
BP={n:B.world(j)[:3,3] for n,j in zip(bn,bj)};ibm=B.acc(B.g['skins'][bs]['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
q=B.g['meshes'][B.N[bi]['mesh']]['primitives'][0]['attributes'];SK=B.acc(q['POSITION']).astype(float);SN=B.acc(q['NORMAL']).astype(float)
M=B.world(bi)
print('petite skin',SK.min(0).round(3),SK.max(0).round(3),'ibm check',max(np.abs(ibm[i]@B.world(j)-np.eye(4)).max() for i,j in enumerate(bj)).round(5))
unit=lambda v:v/np.linalg.norm(v)
def swing(a,b):
    a,b=unit(a),unit(b);c=np.cross(a,b);d=a@b;K=np.array([[0,-c[2],c[1]],[c[2],0,-c[0]],[-c[1],c[0],0]]);return np.eye(3)+K+K@K/(1+d)
def frame(x,y):
    x=unit(x);z=unit(np.cross(x,y));return np.stack([x,np.cross(z,x),z],1)
# ---- 1 fit
nm=lambda n:n.replace('Little','Pinky')
FIT={}
def seg(n,c,lat,twist=None):               # stretch along n->c, scale `lat` across
    a,b=AP[n],BP[nm(n)];da,db=AP[c]-a,BP[nm(c)]-b
    R=swing(da,db) if twist is None else frame(db,twist[1])@frame(da,twist[0]).T
    u=unit(da);S=lat*(np.eye(3)-np.outer(u,u))+np.linalg.norm(db)/np.linalg.norm(da)*np.outer(u,u);L=R@S
    FIT[n]=(L,b-L@a)
def box(n,s):                               # trunk and head: upright, scaled about the joint
    L=np.diag(s);FIT[n]=(L,BP[n]-L@AP[n])
hy=(BP['Head'][1]-BP['Hips'][1])/(AP['Head'][1]-AP['Hips'][1])
sx=BP['LeftArm'][0]/AP['LeftArm'][0];hx=BP['LeftUpLeg'][0]/AP['LeftUpLeg'][0]
r=lambda a,b,s:(BP[b][s]-BP[a][s])/(AP[b][s]-AP[a][s])
box('Hips',[hx,1,.95]);box('Spine',[hx*.98,r('Spine','Spine1',1),.93]);box('Spine1',[sx*.92,r('Spine1','Spine2',1),.9]);box('Spine2',[sx*.94,r('Spine2','Neck',1),.92])
for n,s in (('Spine',.012),('Spine1',-.02),('Spine2',.02)):   # Petite's spine joints wander in z; the column should not
    L,t=FIT[n];t=t.copy();t[2]=np.interp(AP[n][1],[AP['Hips'][1],AP['Neck'][1]],[BP['Hips'][2],BP['Neck'][2]])-(L@AP[n])[2];FIT[n]=(L,t)
box('Neck',[.93,r('Neck','Head',1),.93]);box('Head',[1,1,1])
hs=(SK[:,1].max()-BP['Head'][1])/(1.703-AP['Head'][1]);box('Head',[hs*.97,hs,hs*.97])
for s in ('Left','Right'):
    k={'Left':1,'Right':-1}[s];sh=s+'Shoulder';L=np.diag([sx,1,.92]);FIT[sh]=(L,BP[s+'Arm']-L@AP[s+'Arm'])
    seg(s+'Arm',s+'ForeArm',.86);seg(s+'ForeArm',s+'Hand',.86)
    tw=(AP[s+'HandLittle1']-AP[s+'HandIndex1'],BP[s+'HandPinky1']-BP[s+'HandIndex1']);seg(s+'Hand',s+'HandMiddle1',np.linalg.norm(tw[1])/np.linalg.norm(tw[0]),tw)
    for f in ('Index','Middle','Ring','Little','Thumb'):
        h=s+'Hand'+f;seg(h+'1',h+'2',.86,tw);seg(h+'2',h+'3',.86,tw)
        L,_=FIT[h+'2'];FIT[h+'3']=(L,BP[nm(h)+'3']-L@AP[h+'3'])
    seg(s+'UpLeg',s+'Leg',.95);seg(s+'Leg',s+'Foot',.92);seg(s+'Foot',s+'ToeBase',.93,(np.array([k,0,0.]),np.array([k,0,0.])))
    L,_=FIT[s+'Foot'];FIT[s+'ToeBase']=(L,BP[s+'ToeBase']-L@AP[s+'ToeBase'])
HOST={'Bowel':'Spine','Urinary':'Spine','Bile':'Spine1','Diaphragm':'Spine1','Liver':'Spine1','Stomach':'Spine1','Heart':'Spine2','LeftLung':'Spine2','RightLung':'Spine2','Brain':'Head','Jaw':'Head',**{s+e:'Head' for s in('Left','Right') for e in('Eye','LowerLid','UpperLid')}}
for o,h in HOST.items():FIT[o]=FIT[h]
FL=np.array([FIT[n][0] for n in an]);FT=np.array([FIT[n][1] for n in an])
parts=[]
for n in A.N:
    if 'mesh' not in n:continue
    p=A.g['meshes'][n['mesh']]['primitives'][0];t=p['attributes'];J=A.acc(t['JOINTS_0']).astype(int);w=A.acc(t['WEIGHTS_0']).astype(float)
    w/=w.sum(1,keepdims=True);v=A.acc(t['POSITION']).astype(float);N=A.acc(t['NORMAL']).astype(float)
    V=np.einsum('vk,vkij,vj->vi',w,FL[J],v)+np.einsum('vk,vki->vi',w,FT[J])
    parts.append(dict(name=n['name'],mat=p['material'],J=J,w=w,v0=v,n0=N,V=V,uv=A.acc(t['TEXCOORD_0']),I=A.acc(p['indices']).reshape(-1,3).astype(int)))
P={p['name']:p for p in parts};print('fit',round(time.time()-T0,1),{k:P[k]['V'].max(0).round(3).tolist() for k in('Skin','Cranium')})
# ---- helpers
def weld(p):                                 # vertices split by UV seams move as one
    _,inv=np.unique(np.round(p['v0'],5),axis=0,return_inverse=True);return inv.ravel()
def smoother(I,inv,n):
    e=inv[np.concatenate([I[:,[0,1]],I[:,[1,2]],I[:,[2,0]]])];e=np.concatenate([e,e[:,::-1]]);W=coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)).tocsr();W.data[:]=1
    d=np.asarray(W.sum(1)).ravel();d[d==0]=1;return diags(1/d)@W
def normals(V,I,inv,n0=None):
    f=np.cross(V[I[:,1]]-V[I[:,0]],V[I[:,2]]-V[I[:,0]]);N=np.zeros((inv.max()+1,3))
    for k in range(3):np.add.at(N,inv[I[:,k]],f)
    N=N[inv];l=np.linalg.norm(N,axis=1,keepdims=True);l[l==0]=1;return N/l
tree=cKDTree(SK)
def onskin(V,N=None,k=10):
    d,i=tree.query(V,k=k,workers=-1);c=d.copy()
    if N is not None:c=d+.03*(1-np.einsum('vkj,vj->vk',SN[i],N))
    b=c.argmin(1);r=np.arange(len(V));return i[r,b]
# ---- 2 wrap
S=P['Skin'];inv=weld(S);n=inv.max()+1;first=np.zeros(n,int);first[inv]=np.arange(len(inv));X=S['V'][first].copy();X0=X.copy();L=smoother(S['I'],inv,n)
for it in range(24):
    N=normals(X[inv],S['I'],inv)[first];i=onskin(X,N);nn=SN[i];D=SK[i]-X
    if it<16:D=nn*np.einsum('ij,ij->i',D,nn)[:,None]*.8+D*.2     # slide first, land last
    bad=np.einsum('ij,ij->i',nn,N)<.2;D[bad]=0
    for _ in range(max(1,14-it)):D=.35*D+.65*(L@D)
    X+=D*(.6 if it<16 else .9)
d=tree.query(X)[0];print('wrap',round(time.time()-T0,1),'skin gap mm: median',(np.median(d)*1e3).round(2),'p95',(np.percentile(d,95)*1e3).round(2))
disp=X-X0
# ---- 3 carry, 4 tuck
kt=cKDTree(X0)
DEPTH={'Skin':0,'Veins':.0012,'Arteries':.003,'SuperficialMuscle':.002,'AxialMuscle':.0035,'DeepMuscle':.005,'Compression':-.0035,'Hands':.003,'Legs':.004,'Eyes':None}
rep={}
for p in parts:
    inv=weld(p);m=inv.max()+1;first=np.zeros(m,int);first[inv]=np.arange(len(inv));Y=p['V'][first].copy()
    if p['name']=='Skin':Y=X.copy()
    else:
        d,i=kt.query(Y,k=48,workers=-1);w=1/(d+.004)**3;w/=w.sum(1,keepdims=True);Y+=np.einsum('vk,vkj->vj',w,disp[i])
        L=smoother(p['I'],inv,m);dep=DEPTH.get(p['name'],.007)
        if dep is not None:
            out0=0
            for it in range(6):
                i=onskin(Y);h=np.einsum('ij,ij->i',Y-SK[i],SN[i]);near=np.linalg.norm(Y-SK[i],axis=1)<.05;over=np.where(near,np.maximum(0,h+dep),0)
                if it==0:out0=(near&(h>0)).mean()
                push=-SN[i]*over[:,None]
                if it<5:                      # spread the push so the surface stays smooth
                    q=push
                    for _ in range(3):q=.5*q+.5*(L@q)
                    push=np.where((over>0)[:,None],.6*push+.4*q,q)
                Y+=push
            i=onskin(Y);h=np.einsum('ij,ij->i',Y-SK[i],SN[i]);rep[p['name']]=(round(out0*100,1),round(float((h>.0005).mean()*100),2))
    p['Y']=Y[inv];p['N']=normals(p['Y'],p['I'],inv);flip=np.einsum('ij,ij->i',p['N'],normals(p['v0'],p['I'],inv))  # orientation sanity only
    if p['name']=='SuperficialMuscle' or p['name']=='DeepMuscle':   # open sheets: keep the authored side
        s=np.sign(np.einsum('ij,ij->i',normals(p['v0'],p['I'],inv),p['n0']));s[s==0]=1;p['N']*=s[:,None]
print('tuck',round(time.time()-T0,1),'% outside before/after:',rep)
# ---- 5 bind
keep=['Heart','LeftLung','RightLung','Diaphragm','Jaw'];names=bn+keep;ix={x:i for i,x in enumerate(names)}
remap=np.array([ix[nm(n)] if nm(n) in ix else ix[HOST[n]] for n in an])
org={k:(lambda y,k=k:y)(FIT[k][0]@AP[k]+FIT[k][1]) for k in keep}
bin_=bytearray();views=[];accs=[]
def view(b,target=None):
    while len(bin_)%4:bin_.append(0)
    views.append({'buffer':0,'byteOffset':len(bin_),'byteLength':len(b),**({'target':target} if target else {})});bin_.extend(b);return len(views)-1
def acc(x,ct,ty,target=None,norm=False,mm=False):
    a={'bufferView':view(x.tobytes(),target),'componentType':ct,'count':len(x) if ty!='SCALAR' else x.size,'type':ty}
    if norm:a['normalized']=True
    if mm:a['min']=x.min(0).tolist();a['max']=x.max(0).tolist()
    accs.append(a);return len(accs)-1
nodes=[];jn=[]
for j,n in zip(bj,bn):                       # Petite's joints, local transforms untouched
    x={k:v for k,v in B.N[j].items() if k in('name','translation','rotation','scale','matrix')};x['children']=[bj.index(c) for c in B.N[j].get('children',[]) if c in bj]
    if not x['children']:del x['children']
    nodes.append(x);jn.append(len(nodes)-1)
IB=[ibm[i] for i in range(len(bn))]
host={'Heart':'Spine2','LeftLung':'Spine2','RightLung':'Spine2','Diaphragm':'Spine1','Jaw':'Head'}
for k in keep:
    h=ix[host[k]];W=np.eye(4);W[:3,3]=org[k];Lc=ibm[h]@W;nodes.append({'name':'anatomy'+k,'matrix':Lc.T.ravel().tolist()});jn.append(len(nodes)-1);nodes[h].setdefault('children',[]).append(len(nodes)-1);IB.append(np.linalg.inv(W))
top=B.par.get(bj[0]);root={'name':'Skeleton','children':[0]}
if top is not None:root['matrix']=B.world(top).T.ravel().tolist()
nodes.append(root);roots=[len(nodes)-1]
meshes=[];tri=0
for p in parts:
    if p['name']=='Skin':continue            # Petite wears her own
    J=remap[p['J']];W=p['w'].copy()
    for a in range(4):                        # joints that now coincide share one slot
        for b in range(a):
            s=J[:,a]==J[:,b];W[s,b]+=W[s,a];W[s,a]=0
    J[W==0]=0;w8=np.round(W*255).astype(int);w8[np.arange(len(W)),W.argmax(1)]+=255-w8.sum(1)
    I=p['I'].astype(np.uint32).ravel();tri+=len(I)//3
    prim={'attributes':{'POSITION':acc(p['Y'].astype(np.float32),5126,'VEC3',34962,mm=True),'NORMAL':acc(p['N'].astype(np.float32),5126,'VEC3',34962),'TEXCOORD_0':acc(p['uv'].astype(np.float32),5126,'VEC2',34962),'JOINTS_0':acc(J.astype(np.uint8),5121,'VEC4',34962),'WEIGHTS_0':acc(w8.astype(np.uint8),5121,'VEC4',34962,True)},'indices':acc(I,5125,'SCALAR',34963),'material':p['mat']}
    meshes.append({'name':p['name'],'primitives':[prim]});nodes.append({'name':p['name'],'mesh':len(meshes)-1,'skin':0});roots.append(len(nodes)-1)
sib=acc(np.stack(IB).transpose(0,2,1).reshape(-1,16).astype(np.float32),5126,'MAT4')
used=sorted({t for m in meshes for t in [A.g['materials'][m['primitives'][0]['material']]] for t in []})
imgs=[]
for im in A.g['images']:
    v=A.g['bufferViews'][im['bufferView']];o=v.get('byteOffset',0);imgs.append({'name':im.get('name',''),'mimeType':im['mimeType'],'bufferView':view(bytes(A.b[o:o+v['byteLength']]))})
g={'asset':{'version':'2.0','generator':'dryline-webgpu tools/anatomy.py','copyright':A.g['asset'].get('copyright','')+' | Skeleton: MetaHuman-derived (Humanoit "Petite"), Epic Games terms apply'},
 'extensionsUsed':A.g.get('extensionsUsed',[]),'extensionsRequired':A.g.get('extensionsRequired',[]),'scene':0,'scenes':[{'nodes':roots}],'nodes':nodes,'meshes':meshes,'skins':[{'joints':jn,'inverseBindMatrices':sib,'skeleton':0}],
 'materials':A.g['materials'],'textures':A.g['textures'],'samplers':A.g.get('samplers',[]),'images':imgs,'accessors':accs,'bufferViews':views,'buffers':[{'byteLength':len(bin_)}]}
if not g['samplers']:del g['samplers']
while len(bin_)%4:bin_.append(0)
j=json.dumps(g,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
with open(OUT,'wb') as f:f.write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(bin_)));f.write(struct.pack('<I4s',len(j),b'JSON')+j);f.write(struct.pack('<I4s',len(bin_),b'BIN\0'));f.write(bin_)
print('wrote',len(meshes),'meshes',tri,'triangles',round(len(bin_)/1e6,1),'MB in',round(time.time()-T0,1),'s')
np.savez_compressed(sys.argv[1],SK=SK,**{p['name']:p['Y'] for p in parts}) if len(sys.argv)>1 else None
