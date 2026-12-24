"""Turns animation files into plain arrays for tools/melee.py. Run with Blender:
  blender -b -P tools/blend_anim.py -- outdir a.fbx b.fbx ...
Per clip: bone names, parents, rest matrices and every frame's matrices, all in the world of the file (y up is not enforced)."""
import bpy,sys,os,numpy as np
out,*src=sys.argv[sys.argv.index('--')+1:]
for f in src:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:bpy.ops.import_scene.fbx(filepath=f,automatic_bone_orientation=False)
    except Exception as e:print('FAIL',f,e);continue
    arm=[o for o in bpy.context.scene.objects if o.type=='ARMATURE']
    if not arm:print('NO ARMATURE',f);continue
    a=max(arm,key=lambda o:len(o.data.bones));act=a.animation_data and a.animation_data.action
    if not act:print('NO ACTION',f);continue
    s,e=[int(round(x)) for x in act.frame_range];B=list(a.data.bones);n=[b.name for b in B];fps=bpy.context.scene.render.fps/bpy.context.scene.render.fps_base
    W=np.empty((e-s+1,len(B),4,4),np.float32)
    for i in range(s,e+1):
        bpy.context.scene.frame_set(i);m=a.matrix_world
        for j,b in enumerate(B):W[i-s,j]=np.array(m@a.pose.bones[b.name].matrix)
    m=a.matrix_world;rest=np.array([np.array(m@b.matrix_local) for b in B],np.float32);par=[n.index(b.parent.name) if b.parent else -1 for b in B]
    name=os.path.splitext(os.path.basename(f))[0];hero=os.path.basename(os.path.dirname(f))
    while hero in('Attack','Emote','Ability','Evade','idleAO'):f=os.path.dirname(f);hero=os.path.basename(os.path.dirname(f))
    np.savez_compressed(os.path.join(out,f'{hero.replace("Manny","")}_{name}.npz'.replace(' ','_')),W=W,rest=rest,names=n,par=par,fps=fps);print('SAVED',hero,name,W.shape,'fps',fps)
