"""Turns a model file into plain arrays for tools/guns_new.py. Run with Blender:
  blender -b -P tools/blend_mesh.py -- model.fbx out.npz
Per triangle corner: position, normal, tangent with its sign, texture coordinates, material and object number."""
import bpy,bmesh,sys,numpy as np
src,out=sys.argv[sys.argv.index('--')+1:][:2];bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.fbx(filepath=src);C=[[] for _ in range(6)];names=[];objs=[]
for o in bpy.context.scene.objects:
    if o.type!='MESH':continue
    me=o.data;b=bmesh.new();b.from_mesh(me);bmesh.ops.triangulate(b,faces=b.faces);b.to_mesh(me);b.free();me.calc_tangents();n=len(me.loops)
    def get(col,key,w,d=np.float32):a=np.empty(len(col)*w,d);col.foreach_get(key,a);return a.reshape(-1,w) if w>1 else a
    co=get(me.vertices,'co',3);vi=get(me.loops,'vertex_index',1,np.int32);nn=get(me.loops,'normal',3);tt=get(me.loops,'tangent',3);s=get(me.loops,'bitangent_sign',1);uv=get(me.uv_layers.active.data,'uv',2);pm=get(me.polygons,'material_index',1,np.int32)
    W=np.array(o.matrix_world);R=W[:3,:3];nn=nn@np.linalg.inv(R);nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-9;tt=tt@R.T;tt/=np.linalg.norm(tt,axis=1,keepdims=True)+1e-9;ms=[]
    for m in (me.materials or [None]):
        q=m.name if m else 'none'
        if q not in names:names.append(q)
        ms.append(names.index(q))
    for l,a in zip(C,(co[vi]@R.T+W[:3,3],nn,np.c_[tt,s],uv,np.repeat(np.array(ms)[pm],3),np.full(n,len(objs)))):l.append(a)
    objs.append(o.name)
np.savez(out,**{k:np.concatenate(v) for k,v in zip('PNTUMO',C)},names=names,objs=objs);print('SAVED',out,names,objs)
