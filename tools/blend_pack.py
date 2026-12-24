"""Reads the FBX clips of the Unity pack "Parkour Animation Set 1.1" (Threepeat), for tools/move_clips.py. Its armature object is the pelvis itself. Run with Blender:
  blender -b -P tools/blend_pack.py -- <folder of .fbx> out.npz [part of] [parts]
Per clip: every frame's world matrices of the bones in WANT (z up, metres), the frame rate, and once the rest pose."""
import bpy,sys,os,glob,numpy as np
WANT=['pelvis','spine_01','spine_02','spine_03','spine_05','neck_01','head']+[f'{b}_{s}' for s in'lr' for b in('thigh','calf','foot','ball','clavicle','upperarm','lowerarm','hand')]
a=sys.argv[sys.argv.index('--')+1:];k,n=(int(a[2]),int(a[3])) if len(a)>3 else (0,1);out={}
for f in sorted(glob.glob(a[0]+'/*.fbx'))[k::n]:
    name=os.path.basename(f)[:-4];bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.fbx(filepath=f,use_custom_props=False)
    o=next(x for x in bpy.data.objects if x.type=='ARMATURE');sc=bpy.context.scene;s,e=[int(round(x)) for x in o.animation_data.action.frame_range];of=[{'spine_05':'spine_03'}.get(w,w) for w in WANT];W=[]
    for i in range(s,e+1):sc.frame_set(i);m=np.array(o.matrix_world);W.append([m if w=='pelvis' else m@np.array(o.pose.bones[w].matrix) for w in of])
    out[name]=np.array(W,np.float32);out[name+'|fps']=sc.render.fps/sc.render.fps_base
    if '|rest' not in out: # the bind pose, stood upright: the bones are kept in the pelvis' own space
        B={b.name:np.array(b.matrix_local) for b in o.data.bones};p=lambda x:B[x][:3,3];l=p('thigh_l')-p('thigh_r');l/=np.linalg.norm(l);u=p('neck_01')-(p('thigh_l')+p('thigh_r'))/2;u-=l*(u@l);u/=np.linalg.norm(u);R=np.eye(4);R[:3,:3]=np.stack([l,np.cross(u,l),u])*.01 # x to her left, z up
        out['|rest']=np.array([R if w=='pelvis' else R@B[w] for w in of],np.float32)
np.savez(a[1],names=WANT,**out);print('DONE',len(out)//2)
