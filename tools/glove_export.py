"""Blender step of tools/gloves.py: writes the glove of BarcodeGames' AKM (geometry, weights, rest joints) as plain JSON."""
import bpy,sys,json
src,out=sys.argv[sys.argv.index('--')+1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.fbx(filepath=src,use_anim=False)
arm=next(o for o in bpy.data.objects if o.type=='ARMATURE');print('objects',[(o.name,o.type,len(o.data.vertices) if o.type=='MESH' else 0,[s.material.name for s in o.material_slots]) for o in bpy.data.objects])
A=arm.matrix_world;bones={b.name:{'h':list(A@b.head_local),'t':list(A@b.tail_local),'p':b.parent.name if b.parent else None} for b in arm.data.bones}
res={'bones':bones,'meshes':[]}
for o in bpy.data.objects:
    if o.type!='MESH':continue
    keep=[i for i,s in enumerate(o.material_slots) if s.material and ('love' in s.material.name or 'and' in s.material.name)]
    if not keep:continue
    m=o.data;uv=m.uv_layers.active.data;N=m.corner_normals;vid={};V=[];nr=[];U=[];W=[];F=[];M=[];w=o.matrix_world;w3=w.to_3x3().inverted().transposed();g=[x.name for x in o.vertex_groups]
    m.calc_loop_triangles()
    for t in m.loop_triangles:
        if t.material_index not in keep:continue
        f=[]
        for l in t.loops:
            v=m.loops[l].vertex_index;u=tuple(round(c,5) for c in uv[l].uv);n=(w3@N[l].vector).normalized();k=(v,u,tuple(round(c,2) for c in n))
            if k not in vid:
                vid[k]=len(V);V.append([round(c,10) for c in w@m.vertices[v].co]);nr.append([round(c,4) for c in n]);U.append(u);W.append([[g[e.group],round(e.weight,4)] for e in m.vertices[v].groups if e.weight>.004])
            f.append(vid[k])
        F.append(f);M.append(o.material_slots[t.material_index].material.name)
    res['meshes'].append({'name':o.name,'v':V,'n':nr,'uv':U,'w':W,'f':F,'m':M})
json.dump(res,open(out,'w'));print('meshes',[(m['name'],len(m['v']),len(m['f']),sorted(set(m['m']))) for m in res['meshes']]);print('bones',[(k,v['p'],[round(c,3) for c in v['h']]) for k,v in bones.items()])
