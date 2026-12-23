"""Collect the game's assets from the folders they already live in. Run: python tools/assets.py"""
import os,shutil,json,re,subprocess
from PIL import Image
Image.MAX_IMAGE_PIXELS=None
G='C:/Users/whodo/GAME';O=G+'/dryline-webgpu/public';S=G+'/spawn'
def cp(a,b):
    os.makedirs(os.path.dirname(b),exist_ok=True)
    if not os.path.exists(b) or os.path.getsize(b)!=os.path.getsize(a):shutil.copyfile(a,b)
cp(S+'/ai4anim-webgpu-assets/cdn/value.82de4ef68279fff34c5f5b7baf90e3a5f88e652f85d23489ed5c09c4b0a0c070.glb',O+'/models/petite.glb')
cp(G+'/motion-matching-web/public/data/database.bin',O+'/data/database.bin')
for n in ('basecolor','normal','metalrough'):cp(f'{G}/motion-matching-web/public/wardrobe/skin/g9_{n}.jpg',f'{O}/skin/g9_{n}.jpg')
# guns: rack.js and kit.js are the FPS's own tables
E="import {rack} from 'file:///%s/game-24/rack.js';import {kit} from 'file:///%s/game-24/kit.js';console.log(JSON.stringify({rack,kit}))"%(S,S)
d=json.loads(subprocess.check_output(['node','--input-type=module','-e',E]))
for i,r in enumerate(d['rack']):
    cp(f"{S}/game-24-assets/{r['file']}",f"{O}/guns/{i:02d}-{r['name']}.zip");r['file']=f"{i:02d}-{r['name']}.zip"
json.dump(d,open(O+'/guns/rack.json','w'),separators=(',',':'))
os.makedirs(O+'/sounds',exist_ok=True)
for f in os.listdir(S+'/game-24-assets/cdn'):
    if f.endswith('.mp3'):cp(f'{S}/game-24-assets/cdn/{f}',f'{O}/sounds/{f}');print(f)
# range layout
def yml(p):
    out={};k=None
    for l in open(p,encoding='utf8'):
        if m:=re.match(r'^(\w+):\s*$',l):k=m[1];out[k]={}
        elif m:=re.match(r'^\s+([\w/]+):\s*(.+?)\s*$',l):
            v=m[2]
            try:v=json.loads(re.sub(r'(?<![\d])\.(\d)',r'0.\1',re.sub(r'(\w+):(?=\s)',r'"\1":',v)))
            except Exception:pass
            out[k][m[1]]=v
    return out
R=yml(S+'/game-24/range.yml');json.dump(R,open(O+'/data/range.json','w'),separators=(',',':'))
kinds={}
for k,v in R.items():kinds.setdefault(tuple(x for x in v if x not in('at','size','color')),[]).append(k)
for a,b in kinds.items():print(a,len(b),b[:12],R[b[0]])
# surfaces
A=G+'/Game Assets/Asset Packs/sketchfab/'
for name,d in {'floor':'c59eebfd164e43ba9f090d5f58db0483','wall':'0d281e7933db416dafbdd854cf2fc69a'}.items():
    fs=os.listdir(A+d);print(name,[f for f in fs if not re.search('png$',f)][:8])
    for want,outn in (('basecolor','color'),('normal','normal'),('roughness','rough')):
        f=[x for x in fs if x.lower().endswith(want+'.png')][0];o=f'{O}/textures/{name}_{outn}.jpg'
        os.makedirs(O+'/textures',exist_ok=True)
        if not os.path.exists(o):Image.open(A+d+'/'+f).convert('L' if want=='roughness' else 'RGB').resize((2048,2048),Image.LANCZOS).save(o,quality=90)
