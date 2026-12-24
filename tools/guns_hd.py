"""Gives every gun its original textures. Run: python -I tools/guns_hd.py [folder with the ARC9 KTX2 zips]
The animated bundles in public/guns carry a small shared atlas. The first-person GLBs of the same pack hold one full-size
colour, normal and metal/roughness map per part, with the vertices in the same order. This writes, next to the bundles:
  hd/NN.bin   per vertex: exact texture coordinates (2 floats), then all normals, then all tangents (4 x int16 each)
  hd/hd.json  which run of vertices uses which material, and its three maps
  hd/*.ktx2   the maps, once each"""
import zipfile,json,struct,os,sys,numpy as np
G=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=G+'/public/guns/hd';os.makedirs(OUT,exist_ok=True)
D=sys.argv[1] if len(sys.argv)>1 else 'C:/Users/whodo/Documents/Codex/2026-12-21/d/outputs'
rack=json.load(open(G+'/public/guns/rack.json',encoding='utf8'))['rack'];src={}
for z in('ARC9-COD2019-Selected-Guns-KTX2.zip','ARC9-COD2019-Remaining-Models-KTX2.zip'):
    Z=zipfile.ZipFile(f'{D}/{z}')
    for n in Z.namelist():
        if 'main_c_' in n:src[n.split('main_c_')[1][:-4]]=(Z,n)
CT={5121:np.uint8,5123:np.uint16,5125:np.uint32,5126:np.float32}
def glb(b):n=struct.unpack_from('<I',b,12)[0];return json.loads(b[20:20+n]),memoryview(b)[28+n:]
def vec(g,b,i,n=2):
    a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];w=n*4;st=v.get('byteStride',0) or w;assert a['componentType']==5126
    return np.lib.stride_tricks.as_strided(np.frombuffer(b,np.uint8,(a['count']-1)*st+w,v.get('byteOffset',0)+a.get('byteOffset',0)),(a['count'],w),(st,1)).copy().view(np.float32)
out={};worst=0;bad=[];written={}
for i,info in enumerate(rack):
    z=zipfile.ZipFile(G+'/public/guns/'+info['file']);raw=np.frombuffer(z.read(z.namelist()[0]),np.uint32);N=info['vertices'];uv=raw[:N*6].reshape(N,6)[:,5].copy().view(np.uint16).reshape(N,2).copy().view(np.float16).astype(np.float64)
    name=info['name'];keys=[k for k in src if k.split('_',1)[1]==name and k.startswith('akimbo')==(37<=i<=43)] or [k for k in src if k.endswith(name)]
    if len(keys)!=1:bad.append((i,name,keys));continue
    Z,n=src[keys[0]];g,b=glb(Z.read(n));ok=np.where(uv[:,0]>=0)[0]
    for grid in(3,2,4,1,5):       # the atlas has as many squares a side as the parts need
        tile=np.floor(uv*grid+1e-6);loc=uv*grid-tile;exact=uv.astype(np.float32).copy();o=0;runs=[];miss=0
        for m in g['meshes']:
            for p in m['primitives']:
                x=vec(g,b,p['attributes']['TEXCOORD_0']);k=ok[o:o+len(x)]
                if len(k)<len(x):miss+=1;continue
                d=np.abs(np.mod(x,1)-loc[k]);d=np.minimum(d,1-d);inside=((x>=0)&(x<=1)).all(1);c=(d.max(1)[inside]<.02).mean() if inside.any() else 1
                if c<.6:miss+=1;continue   # a spare part the bundle left out (coordinates that wrap were clamped there, so they are not compared)
                exact[k]=x;runs.append((k,p['material'],p['attributes']));o+=len(x)
        if o==len(ok):break
    if o!=len(ok):bad.append((i,name,f'{o}/{len(ok)} vertices, {miss} parts skipped'));continue
    used=sorted({r[1] for r in runs})
    # The bundle keeps normals in 8 bits, too coarse for sharp reflections. Each bone's part is a rigid copy of the original: find that turn, reuse the exact ones.
    P=raw[:N*6].reshape(N,6)[:,:3].copy().view(np.float32).astype(float);bone=raw[:N*6].reshape(N,6)[:,3]>>24;A=np.zeros((N,3));NR=np.zeros((N,3));TA=np.zeros((N,4))
    for k,_,t in runs:
        A[k]=vec(g,b,t['POSITION'],3);NR[k]=vec(g,b,t['NORMAL'],3)
        if 'TANGENT' in t:TA[k]=vec(g,b,t['TANGENT'],4)
    q8=lambda c:np.stack([(raw[:N*6].reshape(N,6)[:,c].astype(np.int64)>>(8*j)&255).astype(np.uint8).view(np.int8)/127. for j in range(3)],1)
    old=q8(3);err=[];nor=np.zeros((N,4));tan=np.zeros((N,4))
    for c in np.unique(bone[ok]):
        k=ok[bone[ok]==c];U,_,Vt=np.linalg.svd(np.r_[NR[k],(A[k]-A[k].mean(0))].T@np.r_[old[k],P[k]-P[k].mean(0)]);R=(U@Vt).T;nor[k,:3]=NR[k]@R.T;tan[k,:3]=TA[k,:3]@R.T;tan[k,3]=TA[k,3]*np.sign(np.linalg.det(R));err.append(np.degrees(np.arccos(np.clip(np.einsum('ij,ij->i',nor[k,:3],old[k])/np.maximum(np.linalg.norm(old[k],axis=1),1e-6),-1,1))).mean())
    worst=max(worst,max(err))
    # where the casings leave, moved into the bundle's space with the part it belongs to
    home=c=int(np.bincount(bone[ok]).argmax());k=ok[bone[ok]==c];ca,cp=A[k].mean(0),P[k].mean(0);U,_,Vt=np.linalg.svd((A[k]-ca).T@(P[k]-cp));R=(U@Vt).T;brass=None;names=[x.get('name') for x in g['nodes']]
    if 'tag_brass' in names:
        sk=g['skins'][0];j=names.index('tag_brass')
        if j in sk['joints']:
            ib=g['accessors'][sk['inverseBindMatrices']];v=g['bufferViews'][ib['bufferView']];m=np.frombuffer(b,np.float32,ib['count']*16,v.get('byteOffset',0)+ib.get('byteOffset',0)).reshape(-1,4,4).transpose(0,2,1)[sk['joints'].index(j)];brass=(R@(np.linalg.inv(m)[:3,3]-ca)+cp).round(3).tolist();mats=[]
    def save(t):
        im=g['images'][g['textures'][t]['extensions']['KHR_texture_basisu']['source']];f=im['name'].split('_')[0][:16]+'_'+im['name'].split('_')[-1][:3]+('b' if 'blend' in im['name'] else '')+'.ktx2'
        if f not in written:v=g['bufferViews'][im['bufferView']];q=v.get('byteOffset',0);w=bytes(b[q:q+v['byteLength']]);open(f'{OUT}/{f}','wb').write(w);written[f]=(len(w),struct.unpack_from('<2I',w,20))
        return f
    for u in used:
        m=g['materials'][u];p=m['pbrMetallicRoughness'];e={'name':m['name'],'mode':m.get('alphaMode','OPAQUE'),'color':save(p['baseColorTexture']['index']) if 'baseColorTexture' in p else None}
        e['mr']=save(p['metallicRoughnessTexture']['index']) if 'metallicRoughnessTexture' in p else None;e['normal']=save(m['normalTexture']['index']) if 'normalTexture' in m else None
        e.update({k:v for k,v in p.items() if 'Factor' in k});e.update({k:m[k] for k in('alphaCutoff','emissiveFactor') if k in m});mats.append(e)
    seg=[]
    for k,u,_ in runs:
        a,c=int(k[0]),len(k);assert k[-1]-k[0]==c-1;seg.append([a,c,used.index(u)])
    if os.path.exists(f'{OUT}/{i:02d}.bin'):   # keep the shading guns_ao.py has baked
        prev=np.fromfile(f'{OUT}/{i:02d}.bin',np.uint8)
        if len(prev)==N*24:nor[:,3]=prev[N*8:N*16].view('<i2').reshape(N,4)[:,3]/32767
    open(f'{OUT}/{i:02d}.bin','wb').write(exact.astype('<f4').tobytes()+(nor*32767).round().clip(-32767,32767).astype('<i2').tobytes()+(tan*32767).round().clip(-32767,32767).astype('<i2').tobytes());out[i]={'model':keys[0],'materials':mats,'runs':seg,'brass':brass,'bone':home}
json.dump(out,open(OUT+'/hd.json','w'),separators=(',',':'))
print(len(out),'guns,',len(written),'maps,',sum(x[0] for x in written.values())//1000000,'MB; mean normal error of the worst part',round(worst,2),'degrees; bad:',bad)
from collections import Counter;print(Counter(x[1] for x in written.values()).most_common(12));print(Counter((m['mode'],m['mr'] is None,m['normal'] is None) for x in out.values() for m in x['materials']));print(max(len(x['materials']) for x in out.values()),[ (x['model'],m['name'],m['mode']) for x in out.values() for m in x['materials'] if m['mode']!='OPAQUE'][:30])
