"""Reads ActorX animations (.psa, with CUE4Parse's .json beside them) for tools/gait_clips.py, in the form tools/blend_moves.py writes.
Run: python tools/psa_moves.py <list of .psa files> <mesh .psk of the same skeleton, for the rest pose> <out.npz>
Per clip also `name|out`: the frames its makers left out of their own motion matching (PoseSearchExcludeFromDatabase)."""
import os,sys,json,struct,numpy as np
from scipy.spatial.transform import Rotation as Ro
WANT=['pelvis','spine_01','spine_02','spine_03','spine_05','neck_01','head']+[f'{b}_{s}' for s in'lr' for b in('thigh','calf','foot','ball','clavicle','upperarm','lowerarm','hand')]
def chunks(f):
    b=open(f,'rb').read();o=0;out={}
    while o+32<=len(b):
        n=b[o:o+20].split(b'\0')[0].decode();_,s,c=struct.unpack_from('<iii',b,o+20);o+=32;out[n]=(s,c,b[o:o+s*c]);o+=s*c
    return out
def bones(ch):s,c,d=ch;return [d[i*s:i*s+64].split(b'\0')[0].decode() for i in range(c)],[struct.unpack_from('<i',d,i*s+72)[0] for i in range(c)]
def world(names,par,pos,quat,root=1):
    """World matrices of WANT. ActorX is right handed with y turned round, and keeps every rotation but the first bone's the other way about."""
    W={};n=len(pos)
    def get(i):
        if i not in W:
            M=np.tile(np.eye(4),(n,1,1));q=quat[:,i].astype(float);top=i==0;M[:,:3,:3]=Ro.from_quat(q*([1,1,1,1] if top and root>0 else [-1,-1,-1,1])).as_matrix();M[:,:3,3]=pos[:,i];W[i]=M if top else get(par[i])@M
        return W[i]
    return np.stack([get(names.index(w)) for w in WANT],1)
def rest(psk):
    s,c,d=chunks(psk)['REFSKELT'];names,par=bones((s,c,d));v=np.array([struct.unpack_from('<7f',d,i*s+76) for i in range(c)]);return world(names,par,v[None,:,4:],v[None,:,:4])[0]
def clip(f,root=1):
    p=chunks(f);names,par=bones(p['BONENAMES']);k=np.frombuffer(p['ANIMKEYS'][2],np.float32).reshape(-1,len(names),8);j=json.load(open(f.replace('_psa','_json')[:-4]+'.json',encoding='utf8'));a=next(x for x in j if x['Type']=='AnimSequence')['Properties'];n=len(k);fps=(n-1)/a['SequenceLength'];out=np.zeros(n,bool);t=np.arange(n)/fps
    for e in a.get('Notifies',[]):
        if e['NotifyName']=='PoseSearchExcludeFromDatabase':b=e['EndLink'];s0=e.get('LinkValue',0);out|=(t>=s0-1e-3)&(t<=s0+e['duration']+1e-3)
    return world(names,par,k[...,:3],k[...,3:7],root),fps,out,a
if __name__=='__main__':
    O={'|rest':rest(sys.argv[2]).astype(np.float32)};fs=[l.strip() for l in open(sys.argv[1],encoding='utf8') if l.strip()]
    for f in fs:
        n=os.path.basename(f)[:-4];W,fps,out,_=clip(f);O[n]=W.astype(np.float32);O[n+'|fps']=fps;O[n+'|out']=out
    np.savez(sys.argv[3],names=WANT,**O);print(len(fs),'clips')
