"""The Wojak sight as a part for the guns: "Wojak Sight Pic Rail Edition" by Sbarash (Thingiverse 6444002, CC BY), two printed pieces for a picatinny rail.
Run after tools/attachments.py: python tools/wojak_sight.py [folder of the sight]  ->  public/guns/att/NN.bin, NN.webp and its entry in att.json"""
import sys,os,json,numpy as np
from PIL import Image,ImageDraw
G=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O=G+'/public/guns/att';A=[x for x in sys.argv[1:] if x!='-try'];D=A[0] if A else 'D:/GAME/Actual game stuff/Wojak Sight Pic Rail Edition - 6444002';MM=1/25.4
RAIL=2.8;APART=2.35 # millimetres from the model's zero to the top of the rail it clamps on; inches between the two pieces
def stl(f):b=open(f'{D}/files/pic_wojak_sight_{f}.stl','rb').read();n=int.from_bytes(b[80:84],'little');return np.frombuffer(b,np.dtype([('n','<f4',3),('v','<f4',(3,3)),('a','<u2')]),n,84)['v'].astype(float)
def put(T,back,ahead):v=T.copy();v[:,:,1]-=back;v[:,:,2]-=RAIL;return v[:,:,[1,2,0]]*MM+[ahead,0,0] # x to the muzzle, y up, z to the right
r,f=stl('rear'),stl('front');R=put(r,r[:,:,1].min(),-.35);F=put(f,f[:,:,1].min(),-.35+APART);T=np.concatenate([R,F]);rear=np.arange(len(T))<len(R)
mid=T.mean(1);n=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]);a=np.linalg.norm(n,axis=1);keep=a>1e-9;T,mid,n,a,rear=T[keep],mid[keep],n[keep],a[keep],rear[keep];n/=a[:,None]
fig=T[:,:,1].min(1)>(9.2-RAIL)*MM;side=mid[:,2]>9*MM
him=rear&(fig|side)&(mid[:,0]>-.35+19.9*MM);bar=~rear&fig;kind=np.where(him,1,np.where(bar,2,0)) # him, the front ring, and the two clamps
# smooth normals over the curved parts, hard edges elsewhere
P=T.reshape(-1,3);key=np.unique(np.round(P,4),axis=0,return_inverse=True)[1].ravel();fn=np.repeat(n*a[:,None],3,0);tri=np.repeat(np.arange(len(T)),3);N=np.zeros_like(P);order=np.argsort(key);cut=np.flatnonzero(np.diff(key[order]))+1
for g in np.split(order,cut):
    d=n[tri[g]];w=(d@d.T)>.82;N[g]=w@fn[g]
N/=np.linalg.norm(N,axis=1)[:,None]+1e-12
# how open each point is, as in tools/attachments.py: the cut lines of his face come out dark
rng=np.random.default_rng(3);K=1500000;t=rng.choice(len(T),K,p=a/a.sum());u=rng.random((K,2));z=u.sum(1)>1;u[z]=1-u[z];S=T[t,0]+(T[t,1]-T[t,0])*u[:,:1]+(T[t,2]-T[t,0])*u[:,1:];seen=np.zeros(len(P));tot=seen+0;RES=700;c=(P.min(0)+P.max(0))/2;L=np.linalg.norm(P.max(0)-P.min(0))/2*1.02
C=T.mean(1)[tri];Q=P*.9+C*.1
for j in range(96):
    y=1-2*(j+.5)/96;q=np.sqrt(1-y*y);b=j*2.399963;d=np.array([q*np.cos(b),y,q*np.sin(b)]);s=np.cross(d,[0,1,0] if abs(y)<.9 else [1,0,0]);s/=np.linalg.norm(s);B=np.stack([s,np.cross(d,s),d],1);p=(S-c)@B;h=((p[:,:2]/L+1)*.5*RES).astype(int).clip(0,RES-1);e=h[:,0]*RES+h[:,1];zb=np.full(RES*RES,-1e9);np.maximum.at(zb,e,p[:,2]);p=(Q-c+N*.006)@B;h=((p[:,:2]/L+1)*.5*RES).astype(int).clip(0,RES-1);l=np.maximum(N@d,0);seen+=l*(zb[h[:,0]*RES+h[:,1]]<p[:,2]+.012);tot+=l
ao=seen/np.maximum(tot,1e-6)
o=np.argsort(np.repeat(kind,3),kind='stable');P,N,ao=P[o],N[o],ao[o];count=[int((kind==k).sum()*3) for k in range(3)];runs=[];s=0
for k in range(3):runs.append([s,count[k],k]);s+=count[k]
tan=np.cross([0,1,0],N);tan[np.linalg.norm(tan,axis=1)<1e-3]=[1,0,0];tan/=np.linalg.norm(tan,axis=1)[:,None]
# through his ring and over the front bar: the line of sight
tip=(22.4-RAIL)*MM;hole=[round(-.35+22.5*MM,3),round(tip,3),0.0,.19,.19,round(-.35+20*MM,3),round(-.35+25*MM,3)]
look=[dict(name='wojak_clamp',plain=[.022,.024,.027],rough=.62),dict(name='wojak_him',plain=[.78,.76,.71],rough=.7),dict(name='wojak_post',plain=[.75,.09,.03],rough=.55)]
J=json.load(open(O+'/att.json',encoding='utf8'));J['parts']=[p for p in J['parts'] if p['file']!='printed/wojak'];k=len(J['parts'])
J['parts'].append(dict(slot='optic',name='Wojak sight',file='printed/wojak',vertices=len(P),indices=len(P),runs=runs,materials=look,box=[P.min(0).round(2).tolist(),P.max(0).round(2).tolist()],tags=['tag_reflex','tag_holo'],lens=[hole]))
uv=P[:,[2,1]]
if '-try' not in sys.argv:
    with open(f'{O}/{k:02d}.bin','wb') as w:w.write(P.astype('<f4').tobytes()+uv.astype('<f4').tobytes()+np.round(np.c_[N,ao]*32767).astype('<i2').tobytes()+np.round(np.c_[tan,np.ones(len(P))]*32767).astype('<i2').tobytes()+np.arange(len(P),dtype='<u4').tobytes())
    json.dump(J,open(O+'/att.json','w',encoding='utf8'),separators=(',',':'))
def draw(d,up,W,H,scale,at,file): # a small picture, back to front
    d=np.array(d,float);d/=np.linalg.norm(d);x=np.cross(d,up);x/=np.linalg.norm(x);y=np.cross(x,d);V=P.reshape(-1,3,3);im=Image.new('RGB',(W*3,H*3),(38,41,45));D_=ImageDraw.Draw(im);q=np.stack([(V-at)@x*scale*3+W*1.5,H*1.5-(V-at)@y*scale*3],-1);m=N.reshape(-1,3,3).mean(1);g=ao.reshape(-1,3).mean(1);col=np.repeat(np.array([l['plain'] for l in look]),[c//3 for c in count],0);li=(.35+.75*np.clip(m@(np.array([-.5,.7,-.4])/.95),0,1))*np.clip(g*1.5-.2,.04,1)
    for i in np.argsort(-((V-at)@d).mean(1)):
        if m[i]@d<0:D_.polygon([tuple(p) for p in q[i]],fill=tuple(int(v) for v in np.clip((col[i]*li[i])**.45*255,0,255)))
    im.resize((W,H),Image.LANCZOS).save(file,quality=86)
draw([1,-.22,-.45],[0,1,0],168,111,62,np.array([1,.32,.15]),f'{O}/{k:02d}.webp' if '-try' not in sys.argv else 'wj1.png');
if '-try' in sys.argv:draw([1,0,0],[0,1,0],700,600,340,np.array([0,.75,.25]),'wj2.png')
print(k,len(P)//3,'triangles',J['parts'][-1]['box'],hole,'open',np.percentile(ao,[5,50,95]).round(2),count)
