"""Attachments for the guns. Run: python -I tools/attachments.py [folder with the zips]
Takes a choice from the MW2 attachment pack (GLB, KTX2 maps) and finds where each gun carries them: both sides name the
same mount points (tag_holo, tag_silencer, tag_folding_grip, tag_laser_attach ...), so a part sits where the game put it.
Writes public/guns/att/: NN.bin per part (positions, texture coordinates, normals, tangents, indices), its maps, and att.json."""
import zipfile,json,struct,os,sys,io,re,numpy as np
from PIL import Image
from concurrent.futures import ProcessPoolExecutor
G=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=G+'/public/guns/att';os.makedirs(OUT,exist_ok=True)
D=sys.argv[1] if len(sys.argv)>1 and sys.argv[1]!='guns' else 'C:/Users/whodo/Documents/Codex/2026-12-21/d/outputs';CM=1/2.54
# slot, name, file, mount points in order of choice, note
A2=['tag_acog_2','tag_holo'];HO=['tag_holo','tag_reflex'];RX=['tag_reflex','tag_holo'];VG=['tag_folding_grip','tag_grip_attach'];AG=['tag_folding_grip','tag_grip_attach'];SI=['tag_silencer'];LA=['tag_laser_attach'];SC=['tag_scope'];MG=['tag_mag_attach']
PARTS=[('optic','Micro dot','optics/minired_4',RX),('optic','Slim micro dot','optics/minired5',RX),('optic','Red dot','optics/reflex_2',RX),('optic','Reflex','optics/reflex_1',RX),('optic','Closed reflex','optics/reflex_5',RX),('optic','Soviet reflex','optics/reflex_3',RX),
 ('optic','Holographic','optics/sz_lonewolf_optic',HO),('optic','Compact holographic','optics/holo1',HO),('optic','Tube sight 2x','optics/forge_tac_delta_4',A2),('optic','Prism scope 3.4x','optics/schlager_3_4x',A2),('optic','Combat scope 4x','optics/sz_bullseye_optic',A2),('optic','Marksman scope 6x','optics/scope8',SC),('optic','Sniper scope 8x','optics/scope1',SC),
 ('muzzle','Suppressor','muzzles/sup9',SI),('muzzle','Heavy suppressor','muzzles/sup2',SI),('muzzle','Short suppressor','muzzles/sup30',SI),('muzzle','Pistol suppressor','muzzles/sup6',SI),('muzzle','Compensator','muzzles/comp12',SI),('muzzle','Muzzle brake','muzzles/comp22',SI),('muzzle','Flash hider','muzzles/flash9',SI),('muzzle','Three-prong hider','muzzles/flash14',SI),('muzzle','Breacher','melee/melee1',SI),
 ('grip','Vertical grip','underbarrel/gripvert2',VG),('grip','Ribbed vertical grip','underbarrel/merc_foregrip',VG),('grip','Stubby grip','underbarrel/gripverts1',VG),('grip','Short square grip','underbarrel/gripverts4',VG),('grip','Angled grip','underbarrel/gripang2',AG),('grip','Swept grip','underbarrel/gripang5',AG),
 ('laser','Laser box','lasers_lights/laser1',LA),('laser','Tan laser box','lasers_lights/laser10',LA),('laser','Pistol laser','lasers_lights/psflashlight',LA),('laser','Small pistol laser','lasers_lights/laser4',LA),
 ('mag','Extended STANAG','magazines/m4_xmag',MG),('mag','5.56 drum','magazines/lachman556_drummag',MG),('mag','Extended 7.62','magazines/kastov762_xmag',MG),('mag','7.62 drum','magazines/rpk_xmag',MG),('mag','Extended 7.62 NATO','magazines/taqv_xmag',MG),('mag','7.62 NATO drum','magazines/taqv_drummag',MG),('mag','Extended 9 mm','magazines/mp5_xmag',MG),('mag','9 mm drum','magazines/mp5_drummag',MG),
 ('mag','.45 drum','magazines/fennec45_drum',MG),('mag','Extended pistol','magazines/x12_xmag',MG),('mag','Pistol drum','magazines/x12_drummag',MG),('mag','Extended M13','magazines/m13b_xmag',MG)]
CT={5121:np.uint8,5123:np.uint16,5125:np.uint32,5126:np.float32}
def glb(b):n=struct.unpack_from('<I',b,12)[0];return json.loads(b[20:20+n]),memoryview(b)[28+n:]
def acc(g,b,i,n):
    a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];t=CT[a['componentType']];w=n*t().nbytes;st=v.get('byteStride',0) or w
    return np.lib.stride_tricks.as_strided(np.frombuffer(b,np.uint8,(a['count']-1)*st+w,v.get('byteOffset',0)+a.get('byteOffset',0)),(a['count'],w),(st,1)).copy().view(t)
def worlds(g):
    N=g['nodes'];par={c:i for i,x in enumerate(N) for c in x.get('children',[])};M={}
    def loc(x):
        if 'matrix' in x:return np.array(x['matrix'],float).reshape(4,4).T
        a,b,c,d=x.get('rotation',[0,0,0,1]);m=np.eye(4);m[:3,:3]=np.array([[1-2*(b*b+c*c),2*(a*b-c*d),2*(a*c+b*d)],[2*(a*b+c*d),1-2*(a*a+c*c),2*(b*c-a*d)],[2*(a*c-b*d),2*(b*c+a*d),1-2*(a*a+b*b)]])*np.array(x.get('scale',[1,1,1]));m[:3,3]=x.get('translation',[0,0,0]);return m
    def w(i):
        if i not in M:M[i]=w(par[i])@loc(N[i]) if i in par else loc(N[i])
        return M[i]
    return [w(i) for i in range(len(N))],par
written={}
def lips(P,y,z):                      # the top of a magazine: height, and the middle of its upper inch along the bore
    c=np.round(P/.02).astype(int);top=np.percentile(P[:,y],99.7);q=P[(P[:,y]>top-1.1)&(P[:,y]<top+.05)];return [round(float(top),3),round(float((np.percentile(q[:,z],1)+np.percentile(q[:,z],99))/2),3),round(float(np.percentile(q[:,z],99)-np.percentile(q[:,z],1)),3)]
MAGS={0:[32,33],19:[32,33],20:[32,33],21:[32,33],24:[32,33],22:[43,33],1:[34,35],17:[34,35],2:[36,37],18:[36,37],3:[38,39],28:[39],5:[40],30:[40],6:[41,42],33:[41,42]}
def parts(which=None):
    Z=zipfile.ZipFile(f'{D}/MW2-Attachments-KTX2.zip');out=[]
    sheet=Image.open(io.BytesIO(Z.read('previews/contact-sheet.png'))).convert('RGB');order=[l.split(',')[0] for l in Z.read('manifest.csv').decode().splitlines()[1:]]
    for k,(slot,name,f,tags) in enumerate(PARTS):
        if which and k not in which:continue
        g,b=glb(Z.read(f+'.glb'));W,_=worlds(g);names=[x.get('name') for x in g['nodes']];pos=[];uv=[];nor=[];tan=[];idx=[];runs=[];o=0;mats=[]
        size={}
        for m in g['meshes']:
            for p in m['primitives']:size[p['material']]=size.get(p['material'],0)+g['accessors'][p['attributes']['POSITION']]['count']
        body=max(size,key=size.get)
        def save(t):
            im=g['images'][g['textures'][t]['extensions']['KHR_texture_basisu']['source']];v=g['bufferViews'][im['bufferView']];q=v.get('byteOffset',0);w=bytes(b[q:q+v['byteLength']]);fn=f"{f.split('/')[1]}_{g['images'].index(im)}.ktx2";open(f'{OUT}/{fn}','wb').write(w);written[fn]=(len(w),struct.unpack_from('<2I',w,20));return '../att/'+fn
        for node,x in enumerate(g['nodes']):
            if 'mesh' not in x:continue
            for p in g['meshes'][x['mesh']]['primitives']:
                if slot=='mag' and p['material']!=body:continue
                a=p['attributes'];P=acc(g,b,a['POSITION'],3)
                # in this pack the vertices already lie in the same axes as the guns: x to the muzzle, y up, z to the right
                pos.append(P*CM);uv.append(acc(g,b,a['TEXCOORD_0'],2));nor.append(acc(g,b,a['NORMAL'],3));tan.append(acc(g,b,a['TANGENT'],4) if 'TANGENT' in a else np.tile(np.float32([1,0,0,1]),(len(P),1)))
                i=acc(g,b,p['indices'],1).ravel().astype(np.uint32)+o;s=sum(len(q) for q in idx);idx.append(i);o+=len(P);m=p['material']
                if m not in mats:mats.append(m)
                runs.append([s,len(i),mats.index(m)])
        P=np.concatenate(pos);N=np.concatenate(nor);T=np.concatenate(tan);I=np.concatenate(idx);look=[]
        for m in mats:
            m=g['materials'][m];r=m['pbrMetallicRoughness'];look.append(dict(name=m['name'],mode=m.get('alphaMode','OPAQUE'),color=save(r['baseColorTexture']['index']) if 'baseColorTexture' in r else None,mr=save(r['metallicRoughnessTexture']['index']) if 'metallicRoughnessTexture' in r else None,normal=save(m['normalTexture']['index']) if 'normalTexture' in m else None))
        e=dict(slot=slot,name=name,file=f,vertices=len(P),indices=len(I),runs=runs,materials=look,box=[P.min(0).round(2).tolist(),P.max(0).round(2).tolist()],tags=tags)
        gl=[i for i,m in enumerate(look) if m['mode']=='BLEND' or 'Glass' in m['name']]
        if gl:
            Q=np.concatenate([P[I[s:s+n]] for s,n,m in runs if m in gl]);e['glass']=[Q.min(0).round(3).tolist(),Q.max(0).round(3).tolist()];o=np.argsort(Q[:,0]);cut=np.where(np.diff(Q[o,0])>.35)[0]+1;e['lens']=[]
            for l in np.split(o,cut):
                a,c=Q[l].min(0),Q[l].max(0)
                if min(c[1]-a[1],c[2]-a[2])>.35:e['lens'].append([round(float(x),3) for x in(*(a+c)/2,(c[1]-a[1])/2,(c[2]-a[2])/2,a[0],c[0])]) # middle, half height, half width, back, front
        for i,n in enumerate(names):
            if n and n.startswith(('tag_flash','tag_laser')) and n!='tag_laser_attach':e['tip']=(W[i][:3,3]*CM).round(3).tolist()
            if slot=='mag' and n in MG+['j_mag1','tag_clip']:e.setdefault('own',{})[n]=(W[i][:3,3]*CM).round(3).tolist()
            if n=='tag_ik_loc_le_foregrip':m=W[i].copy();m[:3,3]*=CM;e['hand']=m[:3].round(4).tolist()
        # how open each vertex is: sampled as depth from 64 directions, like tools/guns_ao.py
        A=P[I[0::3]];E1=P[I[1::3]]-A;E2=P[I[2::3]]-A;ar=np.linalg.norm(np.cross(E1,E2),axis=1);rng=np.random.default_rng(k);K=250000;t=rng.choice(len(A),K,p=ar/ar.sum());u=rng.random((K,2));z=u.sum(1)>1;u[z]=1-u[z];S=A[t]+E1[t]*u[:,:1]+E2[t]*u[:,1:];c=(P.min(0)+P.max(0))/2;R=np.linalg.norm(P.max(0)-P.min(0))/2*1.02;seen=np.zeros(len(P));tot=seen+0;RES=200
        for j in range(64):
            y=1-2*(j+.5)/64;r=np.sqrt(1-y*y);a=j*2.399963;d=np.array([r*np.cos(a),y,r*np.sin(a)]);s=np.cross(d,[0,1,0] if abs(y)<.9 else [1,0,0]);s/=np.linalg.norm(s);B=np.stack([s,np.cross(d,s),d],1);q=(S-c)@B;h=((q[:,:2]/R+1)*.5*RES).astype(int).clip(0,RES-1);cell=h[:,0]*RES+h[:,1];zb=np.full(RES*RES,-1e9);np.maximum.at(zb,cell,q[:,2]);q=(P-c+N*R*.006)@B;h=((q[:,:2]/R+1)*.5*RES).astype(int).clip(0,RES-1);l=np.maximum(N@d,0);seen+=l*(zb[h[:,0]*RES+h[:,1]]<q[:,2]+R*.018);tot+=l
        ao=seen/np.maximum(tot,1e-6);n4=np.round(np.c_[N,ao]*32767).astype('<i2');t4=np.round(np.c_[T[:,:3],np.sign(T[:,3])]*32767).astype('<i2')
        with open(f'{OUT}/{k:02d}.bin','wb') as fo:fo.write(P.astype('<f4').tobytes()+np.concatenate(uv).astype('<f4').tobytes()+n4.tobytes()+t4.tobytes()+I.astype('<u4').tobytes())
        c=order.index(f+'.glb');sheet.crop((12+c%8*250,52+c//8*192,248+c%8*250,208+c//8*192)).resize((168,111),Image.LANCZOS).save(f'{OUT}/{k:02d}.webp',quality=82)
        if slot=='mag':e['lips']=lips(P,1,0)
        out.append(e);print(k,slot,name,len(P),len(I)//3,e['box'],e.get('lens'),e.get('tip'),e.get('own'),[m['name'] for m in look],round(float(np.median(ao)),2),flush=True)
    return out
def guns():
    rack=json.load(open(G+'/public/guns/rack.json',encoding='utf8'))['rack'];src={};out=[]
    for z in('ARC9-COD2019-Selected-Guns-KTX2.zip','ARC9-COD2019-Remaining-Models-KTX2.zip'):
        Z=zipfile.ZipFile(f'{D}/{z}')
        for n in Z.namelist():
            if 'main_c_' in n:src[n.split('main_c_')[1][:-4]]=(Z,n)
    hd=json.load(open(G+'/public/guns/hd/hd.json'));want=sorted({t for p in PARTS for t in p[3]}|{'tag_ik_loc_le','j_mag1','j_mag2'})
    for i,info in enumerate(rack):
        name=info['name'];keys=[k for k in src if k.split('_',1)[1]==name and k.startswith('akimbo')==(37<=i<=43)] or [k for k in src if k.endswith(name)];Zf,n=src[keys[0]];g,b=glb(Zf.read(n))
        z=zipfile.ZipFile(G+'/public/guns/'+info['file']);raw=np.frombuffer(z.read(z.namelist()[0]),np.uint32);N=info['vertices'];v=raw[:N*6].reshape(N,6);bone=v[:,3]>>24;P=v[:,:3].copy().view(np.float32).astype(float)
        # the same vertices in both files: runs in hd.json are in the order of the bundle, texture coordinates tell which part of the GLB is which
        ex=np.fromfile(f'{G}/public/guns/hd/{i:02d}.bin','<f4',N*2).reshape(N,2);A=np.full((N,3),np.nan);J=np.zeros(N,int)-1;sk=g['skins'][0];prim=[p for m in g['meshes'] for p in m['primitives']];q=0
        hand=(v[:,5]&0x8000)>0;ok=np.where(~hand)[0];o=0
        for p in prim:
            x=acc(g,b,p['attributes']['TEXCOORD_0'],2);k=ok[o:o+len(x)]
            if len(k)<len(x) or np.abs(ex[k]-x).max()>1e-4:continue
            A[k]=acc(g,b,p['attributes']['POSITION'],3);j=acc(g,b,p['attributes']['JOINTS_0'],4);w=acc(g,b,p['attributes']['WEIGHTS_0'],4);J[k]=j[np.arange(len(k)),w.argmax(1)];o+=len(x)
        if o!=len(ok):print('no match',i,name,o,len(ok));out.append(None);continue
        nm=[x.get('name') for x in g['nodes']];ib=g['accessors'][sk['inverseBindMatrices']];bv=g['bufferViews'][ib['bufferView']];IB=np.frombuffer(b,np.float32,ib['count']*16,bv.get('byteOffset',0)+ib.get('byteOffset',0)).reshape(-1,4,4).transpose(0,2,1).astype(float);par={c:q for q,x in enumerate(g['nodes']) for c in x.get('children',[])}
        cnt=np.bincount(bone[ok]);main=int(cnt.argmax());of={}
        for jj in np.unique(J[ok]):k=ok[J[ok]==jj];of[sk['joints'][jj]]=int(np.bincount(bone[k]).argmax())
        def frame(c):
            k=ok[bone[ok]==c];ca,cp=A[k].mean(0),P[k].mean(0);U,_,Vt=np.linalg.svd((A[k]-ca).T@(P[k]-cp));R=(U@Vt).T;return R,cp-R@ca,np.abs(A[k]@R.T+cp-R@ca-P[k]).max()
        e={}
        for t in want:
            if t not in nm or nm.index(t) not in sk['joints']:continue
            node=nm.index(t);B=np.linalg.inv(IB[sk['joints'].index(node)]);up=node
            while up in par and up not in of:up=par[up]
            c=of.get(up,main)
            if t=='tag_ik_loc_le' or cnt[c]<60:c=main
            R,tr,err=frame(c)
            if err>.05:
                for d in [main,*np.argsort(-cnt)[:12]]:
                    if cnt[d]>=60 and (x:=frame(int(d)))[2]<.02:c=int(d);R,tr,err=x;break
            if err>.05:print('  loose',i,name,t,round(err,3))
            X=R if np.linalg.det(R)>0 else R;m=np.c_[R@(B[:3,:3] if t=='tag_ik_loc_le' else np.eye(3)),R@B[:3,3]+tr];e[t]=dict(bone=c,m=m.round(4).tolist())
        e['main']=main;mats=[m['name'] for m in hd[str(i)]['materials']];mat=np.zeros(N,int)
        for a,c,m in hd[str(i)]['runs']:mat[a:a+c]=m
        F=raw[N*6:N*6+info['count']].reshape(-1,3).astype(int);F=F[~hand[F[:,0]]];tri=P[F];sights=np.array([bool(re.search('sights?(_|$)',m)) for m in mats]);keep=~sights[mat[F[:,0]]];rng=np.random.default_rng(1);U=rng.random((len(F),12,2));z=U.sum(2)>1;U[z]=1-U[z];S=tri[:,None,0]+(tri[:,None,1]-tri[:,None,0])*U[...,:1]+(tri[:,None,2]-tri[:,None,0])*U[...,1:]
        # how far the gun's own surface lies below a rail, or above an underside, where a part goes on: a riser fills that
        def under(t,up,z0,z1):
            h=np.array(e[t]['m'])[:,3];q=S[keep].reshape(-1,3);q=q[(np.abs(q[:,0]-h[0])<.4)&(q[:,2]>h[2]+z0)&(q[:,2]<h[2]+z1)&(np.abs(q[:,1]-h[1])<2.2)];return None if len(q)<8 else round(float(h[1]-np.percentile(q[:,1],97)) if up else float(np.percentile(q[:,1],3)-h[1]),2)
        if i==51:
            q=S[keep].reshape(-1,3);q=q[(np.abs(q[:,0]-info['flash'][0])<.35)&(q[:,2]>8)&(q[:,2]<13)];top=float(np.percentile(q[:,1],96));base=e['tag_folding_grip']
            for t,z in(('tag_holo',9.5),('tag_reflex',9.5),('tag_acog_2',8.5),('tag_scope',9.5)):e[t]=dict(bone=main,m=[[*row[:3],v] for row,v in zip(base['m'],(info['flash'][0],round(top,3),z))])
            e.pop('tag_laser_attach')
        # on the longest guns the grip rail is further out than an arm goes: bring the grip back to the first flat place along the underside
        for t in('tag_folding_grip','tag_grip_attach'):
            if t in e and e[t]['m'][2][3]>21.5:
                h=[r[3] for r in e[t]['m']];q=S[keep].reshape(-1,3);q=q[(np.abs(q[:,0]-h[0])<.4)&(np.abs(q[:,1]-h[1])<2.2)]
                low=lambda z:np.array([np.percentile(w[:,1],3) if len(w:=q[(q[:,2]>=z+d)&(q[:,2]<z+d+.4)])>5 else 99 for d in np.arange(-.4,2,.4)])
                was=np.median(low(h[2]))
                for z in np.arange(19.5,h[2],.25):
                    l=low(z)
                    if np.ptp(l)<.2 and abs(np.median(l)-was)<.7:print('  grip',i,name,t,round(h[2],1),'->',z,round(float(np.median(l)-was),2));e[t]['m'][2][3]=float(z);e[t]['m'][1][3]=round(float(h[1]+np.median(l)-was),4);break
        for t,up,a,c in(('tag_holo',1,0,2.4),('tag_reflex',1,0,1.9),('tag_acog_2',1,0,3.5),('tag_scope',1,-1,3),('tag_folding_grip',0,0,1.6),('tag_grip_attach',0,0,1.6)):
            if t in e:e[t]['gap']=under(t,up,a,c)
        # a flat stretch on the right of the handguard, as far forward as there is one, for a laser: across, up, along
        if 'tag_silencer' in e and not(i in(6,7) or 32<=i<=43):
            bx,by,bz=(r[3] for r in e['tag_silencer']['m']);q=S[keep].reshape(-1,3);q=q[(np.abs(q[:,1]-by)<.42)&(np.abs(q[:,0]-bx)<2.6)];zs=np.arange(9,bz-.2,.25);w=np.array([bx-np.percentile(q[(q[:,2]>=z)&(q[:,2]<z+.25),0],1) if ((q[:,2]>=z)&(q[:,2]<z+.25)).sum()>6 else 0 for z in zs])
            for n in range(len(zs)-13,-1,-1):
                l=w[n:n+13]
                if l.min()>.5 and l.max()<2.3 and l.max()-l.min()<.3:e['side']=[round(float(v),2) for v in(bx-l.max(),by,zs[n])];break
        k=ok[[bool(re.search('mag|clip|drum',mats[m])) for m in mat[ok]]]
        if 'j_mag1' in e and len(k):
            q=k[bone[k]==e['j_mag1']['bone']]
            if len(q):e['mag']=dict(lips=lips(P[q][:,[2,1,0]],1,0),mats=sorted({mats[m] for m in mat[q]}),lo=P[q].min(0).round(2).tolist(),hi=P[q].max(0).round(2).tolist())
        out.append(e)
        if i%6==0:print(i,name,'main',main,{t:(x['bone'],np.array(x['m'])[:,3].round(2).tolist()) for t,x in e.items() if isinstance(x,dict) and 'm' in x},'flash',info['flash'],flush=True)
    return out
if __name__=='__main__':
    
    with ProcessPoolExecutor(4) as ex:                  # three processes for the parts, one for the guns; `guns` alone keeps the parts as they are
        job=ex.submit(guns);P=json.load(open(OUT+'/att.json'))['parts'] if 'guns' in sys.argv else [None]*len(PARTS)
        if None in P:
            for j,l in enumerate(ex.map(parts,[list(range(j,len(PARTS),6)) for j in range(6)])):P[j::6]=l
        T=job.result()
    for i,l in MAGS.items():print(i,'magazine',T[i]['mag']['lips'],[(k,P[k]['lips']) for k in l])
    json.dump(dict(parts=P,guns=T,mags=MAGS),open(OUT+'/att.json','w'),separators=(',',':'));print(len(os.listdir(OUT)),'files',sum(os.path.getsize(f'{OUT}/{x}') for x in os.listdir(OUT))//10**6,'MB',sum(x is None or 'tag_holo' not in x for x in T),'guns without a rail')
