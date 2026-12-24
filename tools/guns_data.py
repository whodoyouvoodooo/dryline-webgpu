"""Everything else the ARC9 pack knows about each gun, for the game. Run: python -I tools/guns_data.py [folder with the zips]
Reads the weapons' Lua (timed sound cues, recoil, sprint pose, casing and flash type), the sound files, the animators' camera
track (tag_camera) and the effect sprites. Writes public/guns/data.json, public/guns/snd/ and public/fx/."""
import zipfile,re,json,struct,os,sys,subprocess,tempfile,collections,numpy as np
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)));import vtf
from PIL import Image
G=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));D=sys.argv[1] if len(sys.argv)>1 else 'C:/Users/whodo/Documents/Codex/2026-12-21/d/outputs'
M=zipfile.ZipFile(D+'/ARC9-COD2019-main.zip');S=zipfile.ZipFile(D+'/ARC9-COD2019-Shared-main.zip');GL=zipfile.ZipFile(D+'/ARC9-COD2019-Weapon-GLBs.zip')
rack=json.load(open(G+'/public/guns/rack.json',encoding='utf8'))['rack'];hd=json.load(open(G+'/public/guns/hd/hd.json'))
lua={n:M.read(n).decode(errors='replace') for n in M.namelist() if n.endswith('.lua') and '_mokas' not in n}
strip=lambda t:re.sub(r'--\[\[.*?\]\]','',re.sub(r'(?m)^\s*--(?!\[).*$|(?<=[\s,}])--(?!\[)[^\n]*','',t),flags=re.S)
files={n.split('/sound/',1)[1].lower():n for n in M.namelist() if '/sound/' in n and n[-4:] in('.wav','.ogg')}
def block(t,i):                       # the {...} that opens at or after i
    a=t.index('{',i);d=0
    for k in range(a,len(t)):
        d+=(t[k]=='{')-(t[k]=='}')
        if d==0:return t[a:k+1]
def num(s):                           # "18/30", "0.4 * 2"
    s=s.strip();return eval(s,{'__builtins__':{}}) if re.fullmatch(r'[\d.\s/*+()-]+',s) else None
clean=lambda s:s.lstrip('^)#*').lower().replace('\\','/')
# named sounds and tables of files
tables={};named={}
for t in map(strip,lua.values()):
    for m in re.finditer(r'(?:ARC9\.)?([\w.]+)\s*=\s*\{(\s*"[^{}]*?)\}',t):tables[m[1]]=[clean(x) for x in re.findall(r'"([^"]+\.(?:wav|ogg))"',m[2])]
    for m in re.finditer(r'sound\.Add\s*\(',t):
        b=block(t,m.end());n=re.search(r'name\s*=\s*"([^"]+)"',b)
        if not n:continue
        f=[clean(x) for x in re.findall(r'"([^"]+\.(?:wav|ogg))"',b)];v=re.search(r'volume\s*=\s*([\d.]+)',b);p=re.search(r'pitch\s*=\s*\{?\s*(\d+)\s*(?:,\s*(\d+))?',b)
        r=re.search(r'sound\s*=\s*ARC9\.(\w+)',b);f=f or (tables.get(r[1],[]) if r else [])
        named[n[1].lower()]={'files':f,'gain':float(v[1]) if v else 1,'pitch':[int(p[1])/100,int(p[2] or p[1])/100] if p else [1,1]}
use=set();miss=collections.Counter()
def have(l):
    o=[]
    for f in l:
        if f in files:use.add(f);o.append(f)
        else:miss[f]+=1
    return o
def expand(t,loc):                    # a sound expression: path .. "x", "x", a named sound
    out=[]
    for m in re.finditer(r'(?:(\w+)\s*\.\.\s*)?"([^"]+)"',t):
        s=(loc.get(m[1],'')+m[2]);out+=named[s.lower()]['files'] if s.lower() in named else [clean(s)]
    return out
weapon={}
for n,t in lua.items():
    if '/lua/weapons/' in n:
        m=re.search(r'SWEP\.ViewModel\s*=\s*"[^"]*/c_([\w]+)\.mdl"',t)
        if m:weapon[m[1].lower()]=(n,strip(t))
def glb(b):n=struct.unpack_from('<I',b,12)[0];return json.loads(b[20:20+n]),memoryview(b)[28+n:]
def mat(q):x,y,z,w=np.moveaxis(q,-1,0);return np.stack([1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)],-1).reshape(*q.shape[:-1],3,3)
def camera(model,clips):              # how the animators turned the camera in each clip: pitch, yaw, roll at 30 a second
    g,b=glb(GL.read(f'main_c_{model}.glb'));N=[x.get('name') for x in g['nodes']];par={c:i for i,x in enumerate(g['nodes']) for c in x.get('children',[])}
    if 'tag_camera' not in N:return {}
    k=N.index('tag_camera');P=np.eye(3);j=par.get(k)
    while j is not None:P=mat(np.array(g['nodes'][j].get('rotation',[0,0,0,1]),float))@P;j=par.get(j)
    def acc(i):a=g['accessors'][i];v=g['bufferViews'][a['bufferView']];c={'SCALAR':1,'VEC4':4}[a['type']];return np.frombuffer(b,np.float32,a['count']*c,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,c)
    out={}
    for a in g['animations']:
        if a['name'] not in clips:continue
        for c in a['channels']:
            if c['target'].get('node')==k and c['target']['path']=='rotation':
                s=a['samplers'][c['sampler']];q=acc(s['output']).astype(float);t=acc(s['input']).ravel()
                if len(q)<2:continue
                q=q*np.sign((q@q[0])+1e-9)[:,None];R=P@mat(q);R=R@R[0].T     # turn from the first pose, along the gun: x ahead, y up, z right
                e=np.stack([np.arctan2(R[:,1,0],R[:,0,0]),np.arctan2(-R[:,2,0],np.hypot(R[:,0,0],R[:,1,0])),np.arctan2(R[:,2,1],R[:,2,2])],1)
                if np.abs(e).max()<.002:continue
                T=np.linspace(0,t[-1],max(2,int(t[-1]*20)));out[a['name']]=[[round(float(x),4) for x in np.interp(T,t,e[:,c])] for c in range(3)]
    return out
KEYS='RPM Recoil RecoilUp RecoilSide RecoilSeed RecoilPatternDrift RecoilRandomUp RecoilRandomSide RecoilKick RecoilAutoControl VisualRecoil VisualRecoilUp VisualRecoilSide VisualRecoilRoll VisualRecoilPunch AimDownSightsTime SprintToFireTime ShellScale'.split()
out={};note=[]
for i,info in enumerate(rack):
    model=hd[str(i)]['model'];w=weapon.get(model)
    if not w:note.append((i,model,'no lua'));continue
    n,t=w;base=re.search(r'SWEP\.Base\s*=\s*"([^"]+)"',t);loc=dict(re.findall(r'local\s+(\w+)\s*=\s*"([^"]+)"',t));e={}
    for k in KEYS:
        m=re.search(rf'SWEP\.{k}\s*=\s*([^\n,]+)',t);v=num(m[1]) if m else None
        if v is not None:e[k]=v
    for k in('SprintPos','SprintAng'):
        m=re.search(rf'SWEP\.{k}\s*=\s*\w+\(([^)]+)\)',t);e.update({k:[float(x) for x in m[1].split(',')]} if m and re.fullmatch(r'[\d.,\s-]+',m[1]) else {})
    for k in('MuzzleParticle','ShellModel'):
        m=re.search(rf'SWEP\.{k}\s*=\s*"([^"]+)"',t)
        if m:e[k]=m[1].split('/')[-1].replace('.mdl','')
    snd={}
    for k,key in(('fire','ShootSound'),('layer','LayerSound'),('far','DistantShootSound'),('inside','LayerSoundIndoor'),('quiet','ShootSoundSilenced'),('quietlayer','LayerSoundSilenced'),('quietfar','DistantShootSoundSilenced'),('aim','EnterSightsSound'),('unaim','ExitSightsSound'),('mag','DropMagazineSounds'),('case','ShellSounds'),('press','TriggerDownSound')):
        m=re.search(rf'SWEP\.{key}\s*=\s*',t)
        if not m:continue
        r=t[m.end():m.end()+400];r=block(t,m.end()) if r.startswith('{') else r.split('\n')[0];q=re.match(r'ARC9\.(\w+)',r)
        nm=re.match(r'\s*"([^"]+)"',r);x=named.get(nm[1].lower()) if nm else None;f=have(x['files'] if x else tables.get(q[1],[]) if q else expand(r,loc))
        if f:snd[k]={'files':sorted(set(f)),'gain':x['gain'] if x else 1,'pitch':x['pitch'] if x else [1,1]}
    if 'fire' not in snd:             # not named in the scripts: take it from the gun's own folder
        f=have(sorted(x for x in files if loc.get('path') and x.startswith(loc['path'].lower()) and re.search(r'_fire_plr_\d+\.wav',x))[:1])
        if f:snd['fire']={'files':f,'gain':1,'pitch':[.95,1.05]}
    cue={};A=re.search(r'SWEP\.Animations\s*=\s*\{',t)
    if A:
        a=block(t,A.start())
        for m in re.finditer(r'\["([\w]+)"\]\s*=\s*\{',a):
            b=block(a,m.end()-1);s=re.search(r'Source\s*=\s*(?:"([^"]+)"|\{([^}]*)\})',b);ev=re.search(r'EventTable\s*=\s*\{',b)
            if not s or not ev:continue
            src=[s[1]] if s[1] else re.findall(r'"([^"]+)"',s[2]);l=[]
            for x in re.finditer(r'\{([^{}]*?\bs\s*=[^{}]*)\}',block(b,ev.start())):
                tm=re.search(r'\bt\s*=\s*([\d.\s/*+()-]+)',x[1]);sx=re.search(r'\bs\s*=\s*(.*)',x[1],re.S);f=have(expand(re.split(r',\s*\w+\s*=',sx[1])[0],loc)) if sx else []
                v=num(tm[1]) if tm else 0
                if f and v is not None:l.append([round(v,3),f[0]])
            for c in src:
                if c in info['clips'] and l and c not in cue:cue[c]=sorted(l)
    e['sound']=snd;e['cue']=cue;e['camera']=camera(model,info['clips']);out[i]=e
for i,e in out.items():               # a pair is two of the single pistol
    if 37<=i<=43:
        o=next(x for k,x in out.items() if k<37 and rack[k]['name']==rack[i]['name'])
        for k,v in o.items():e.setdefault(k,v)
        for k,v in o['sound'].items():e['sound'].setdefault(k,v)
print('suppressed',sum('quiet' in e['sound'] for e in out.values()),'without',[(i,rack[i]['name']) for i,e in out.items() if 'quiet' not in e['sound']]);print(len(out),'guns with data;',note);print('cues',sum(bool(e['cue']) for e in out.values()),'camera',sum(bool(e['camera']) for e in out.values()),'fire',sum('fire' in e['sound'] for e in out.values()),'layer',sum('layer' in e['sound'] for e in out.values()),'far',sum('far' in e['sound'] for e in out.values()),'case',sum('case' in e['sound'] for e in out.values()))
print('no fire sound:',[(i,rack[i]['name']) for i,e in out.items() if 'fire' not in e['sound']],'no reload cue',[(i,rack[i]['name']) for i,e in out.items() if 'reload' not in e['cue']]);print('missing files',len(miss),list(miss)[:6])
print(collections.Counter(e.get('MuzzleParticle') for e in out.values()));print(collections.Counter(e.get('ShellModel') for e in out.values()))
extra=[f for f in files if re.search(r'shared/weapmvmt/(small|medium|large)/',f)];use|=set(extra);out['move']={k:sorted(f for f in extra if f'/{k}/' in f) for k in('small','medium','large')};print({k:len(v) for k,v in out['move'].items()},extra[:3])
SND=G+'/public/guns/snd';os.makedirs(SND,exist_ok=True);tmp=tempfile.mkdtemp();short={};
for f in sorted(use):b=re.sub(r'[^\w.]','_',f.split('/')[-1]);b=b if b not in short.values() else f.split('/')[-2]+'_'+b;short[f]=b
def save(f):
    o=f'{SND}/{short[f][:-4]}.ogg'
    if os.path.exists(o):return
    b=M.read(files[f]);
    if f.endswith('.ogg'):open(o,'wb').write(b);return
    p=os.path.join(tmp,short[f]);open(p,'wb').write(b);subprocess.run(['ffmpeg','-v','error','-y','-i',p,'-c:a','libopus','-b:a','128k',o],check=True);os.remove(p)
for f in use:
    if f.endswith('.ogg'):save(f)
with ThreadPoolExecutor(4) as ex:list(ex.map(save,[f for f in sorted(use) if f.endswith('.wav')]))
def ren(x):return {k:ren(v) for k,v in x.items()} if isinstance(x,dict) else [ren(v) for v in x] if isinstance(x,list) else short[x][:-4] if isinstance(x,str) and x in short else x
json.dump(ren(out),open(G+'/public/guns/data.json','w'),separators=(',',':'));print('sounds',len(use),sum(os.path.getsize(f'{SND}/{x}') for x in os.listdir(SND))//10**6,'MB, data',os.path.getsize(G+'/public/guns/data.json')//1000,'kB')
FX=G+'/public/fx';os.makedirs(FX,exist_ok=True)
for name,src in(('ring','mw2019_vfx_desert_eagle_atlas'),('front','mw2019_vfx_flash_muzzle_front_sheet_2'),('side','mw2019_vfx_flash_muzzle_side_sheet_1_e'),('star','ins_muzzleflash_split'),('dust','mw2019_vfx_vol_dust_impact_anim_2'),('puff','mw2019_vfx_vol_dust_impact_anim_4_c_radial'),('smoke','mw2019_vfx_vol_smoke_roll_anim_1_c'),('wisp','mw2019_vfx_vol_smoke_wispy_mist_loop_1'),('flecks','flecks_01'),('sparks','ins_burstspark')):
    f=next(x for x in M.namelist() if x.endswith(src+'.vtf'));im=vtf.read(M.read(f))[0][0];im.save(f'{FX}/{name}.webp',quality=90,exact=True)
print({f:os.path.getsize(FX+'/'+f)//1000 for f in os.listdir(FX)})
