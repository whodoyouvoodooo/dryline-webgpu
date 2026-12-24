"""Reads many animation files quickly, for tools/gait_clips.py: only the bones that matter, straight from the curves. Run with Blender:
  blender -b -P tools/blend_moves.py -- list.txt out.npz [part of] [parts] [-check]
Per clip: every frame's world matrices of the bones in WANT (file axes, z up), plus the frame rate; and once the rest pose."""
import bpy,sys,os,time,numpy as np
from mathutils import Matrix
WANT=['pelvis','spine_01','spine_02','spine_03','spine_05','neck_01','head']+[f'{b}_{s}' for s in'lr' for b in('thigh','calf','foot','ball','clavicle','upperarm','lowerarm','hand')]
a=sys.argv[sys.argv.index('--')+1:];src=[l.strip() for l in open(a[0],encoding='utf8') if l.strip()];k,n=(int(a[2]),int(a[3])) if len(a)>3 else (0,1);out={};t0=time.time();bad=[]
def curves(act):
    if hasattr(act,'fcurves'):return list(act.fcurves)
    return [c for l in act.layers for s in l.strips for b in s.channelbags for c in b.fcurves]
def quat(q):
    q=q/np.linalg.norm(q,axis=1,keepdims=True);w,x,y,z=q.T;return np.stack([1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)],1).reshape(-1,3,3)
for f in src[k::n]:
    name=os.path.splitext(os.path.basename(f))[0];bpy.ops.wm.read_factory_settings(use_empty=True)
    try:bpy.ops.import_scene.fbx(filepath=f,automatic_bone_orientation=False,use_custom_props=False)
    except Exception as e:bad.append((name,str(e)[:90]));continue
    arm=[o for o in bpy.context.scene.objects if o.type=='ARMATURE']
    if not arm or not(arm[0].animation_data and arm[0].animation_data.action):bad.append((name,'no animation'));continue
    o=max(arm,key=lambda x:len(x.data.bones));act=o.animation_data.action;s,e=[int(round(x)) for x in act.frame_range];N=e-s+1;C={}
    for c in curves(act):
        m=len(c.keyframe_points);v=np.empty(m*2,np.float32);c.keyframe_points.foreach_get('co',v);C[(c.data_path,c.array_index)]=np.interp(np.arange(s,e+1),v[::2],v[1::2])
    def local(path,rest3=None):
        M=np.tile(np.eye(4),(N,1,1));get=lambda p,i,d:C.get((path+p,i),np.full(N,d,float));q=np.stack([get('rotation_quaternion',i,float(i==0)) for i in range(4)],1)
        if (path+'rotation_euler',0) in C:
            x=[get('rotation_euler',i,0.) for i in range(3)];M[:,:3,:3]=np.array([Matrix.Identity(3) if 0 else __import__('mathutils').Euler(v).to_matrix() for v in zip(*x)])
        else:M[:,:3,:3]=quat(q)
        M[:,:3,:3]*=np.stack([get('scale',i,1.) for i in range(3)],1)[:,None,:];M[:,:3,3]=np.stack([get('location',i,0.) for i in range(3)],1);return M
    obj=any(p.startswith(('location','rotation')) for p,_ in C);W={None:local('') if obj else np.tile(np.array(o.matrix_world),(N,1,1))}
    if obj and not any(p.startswith('scale') for p,_ in C):W[None][:,:3,:3]*=np.array(o.scale)
    B={b.name:b for b in o.data.bones}
    def world(b):
        if b is None:return W[None]
        if b.name not in W:r=np.array(b.matrix_local) if b.parent is None else np.linalg.inv(np.array(b.parent.matrix_local))@np.array(b.matrix_local);W[b.name]=world(b.parent)@r@local(f'pose.bones["{b.name}"].')
        return W[b.name]
    lost=[w for w in WANT if w not in B]
    if lost:bad.append((name,'lacks '+','.join(lost[:4])));continue
    G=np.stack([world(B[w]) for w in WANT],1)
    if '-check' in a:
        d=0
        for i in range(0,N,max(1,N//6)):bpy.context.scene.frame_set(s+i);d=max(d,max(abs(np.array(o.matrix_world@o.pose.bones[w].matrix)-G[i,j]).max() for j,w in enumerate(WANT)))
        print('CHECK',name,'largest difference from Blender',d,'root bone',[b.name for b in o.data.bones if b.parent is None],'object moves',obj)
    out[name]=G.astype(np.float32);out[name+'|fps']=bpy.context.scene.render.fps/bpy.context.scene.render.fps_base
    if '|rest' not in out:out['|rest']=np.stack([np.array(o.matrix_world)@np.array(B[w].matrix_local) for w in WANT]).astype(np.float32)
np.savez(a[1],names=WANT,**out);print('DONE',k,sum('|' not in x for x in out),'clips',round(time.time()-t0),'s','not read:',bad)
