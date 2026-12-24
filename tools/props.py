"""Models from the asset folders, made to fit the greybox look: no textures, only how light or dark each part is and which parts are
the coloured ones. In the game the coloured parts become orange, grey or whatever the thing is meant to be.
 1. blender -b --factory-startup -P tools/props.py -- <kits folder> <props folder> <tmp folder> <part> <parts>
 2. python tools/props.py <tmp folder>      -> public/data/props.bin
File: 'PROP', u32 length of the JSON, JSON padded to 4, then for each model positions f32x3, normals i8x4, tone and accent u8x4, indices u32."""
import sys, os, glob, json, struct
import numpy as np
# name in the game: file, most triangles, size wanted (m, None: as it is) along which axis, collision ('box', a voxel size, or None)
PICK = {
 'ac': ('SM_ACUnitAA_01', 1500, .98, 'y', 'box'), 'accage': ('SM_ACUnitBB_01', 1700, 1.1, 'y', 'box'), 'acflat': ('SM_ACUnitBA_01', 1400, .92, 'y', 'box'),
 'vent': ('SM_AirconRoofdamaged_01', 443, .95, 'y', .16), 'cabinet': ('SM_ElectricalBox_01', 340, None, 'y', .14), 'pipes': ('q_Pipes', 688, None, 'y', .2),
 'bend': ('SM_RT_Prop_A_Pipe_B_01', 700, None, 'y', .16), 'tank': ('q_WaterTank_Floor', 784, None, 'y', .3), 'tankhigh': ('q_WaterTank_Platform', 872, None, 'y', .3),
 'tower': ('q_WaterTower', 1158, None, 'y', .4), 'bench': ('SM_Brutalist_Bench_001', 422, None, 'y', .14), 'planter': ('SM_ConcreteFlowerbed_01', 341, .84, 'y', 'box'),
 'fence': ('q_MetalFence', 218, 2.4, 'y', 'box'), 'pallet': ('q_Pallet', 176, None, 'y', 'box'), 'boxes': ('q_CardboardBoxes_1', 108, None, 'y', 'box'),
 'crate': ('q_Crate', 264, .9, 'y', 'box'), 'ladder': ('SM_LadderFoldedA', 864, None, 'y', 'box'), 'bike': ('SM_BicycleBikeA', 1500, None, 'y', None),
 'container': ('q_Container_Long', 1336, 2.35, 'y', 'box'), 'cube': ('q_Container_Small', 920, 2.35, 'y', 'box'), 'sacks': ('q_SackTrench', 448, 1.1, 'y', .3),
 'sackslow': ('q_SackTrench_Small', 224, .9, 'y', .3), 'barrel': ('q_Barrel', 700, .95, 'y', 'box'), 'tyres': ('q_Wheels_Stack', 900, .72, 'y', 'box'),
 'scaffold': ('SM_Scaffolding_A_01', 1120, 2.75, 'y', None), 'rail2': ('SM_Plaza_Railing_2M_01', 314, 1.08, 'y', 'box'), 'rail4': ('SM_Plaza_Railing_4M_01', 467, 1.08, 'y', 'box'),
 'barrier': ('q_Barrier_Single', 232, .8, 'y', 'box'), 'plastic': ('q_PlasticBarrier', 852, .85, 'y', 'box'), 'board': ('q_TrafficBarrier_1', 732, None, 'y', 'box'),
 'cone': ('q_TrafficCone', 168, .55, 'y', None), 'fuel': ('q_ExplodingBarrel', 516, .98, 'y', 'box'), 'gas': ('q_GasTank', 1004, .85, 'y', 'box'), 'can': ('q_GasCan', 500, .5, 'y', None),
 'wreck': ('q_Debris_BrokenCar', 2000, None, 'y', .3), 'light': ('q_StreetLight', 324, 6.2, 'y', None), 'signal': ('q_TrafficLight_1', 849, 4.6, 'y', None),
 'stop': ('SM_BusStop_CabinLargeA', 806, None, 'y', None), 'stall': ('SM_FoodTruckCaravanA', 1239, None, 'y', None),
 'sedan': ('car_NormalCar1', 1300, None, 'y', None), 'hatch': ('car_NormalCar2', 1300, None, 'y', None), 'suv': ('car_SUV', 1300, None, 'y', None), 'sport': ('car_SportsCar', 1300, None, 'y', None),
 'taxi': ('car_Taxi', 1300, None, 'y', None), 'pickup': ('q_Vehicle_Pickup', 1600, None, 'y', None), 'van': ('q_Vehicle_Truck', 1600, None, 'y', None)}

def solids(P, T, cell):
    """Boxes that fill the model: surface points into a grid, the inside filled, then the largest boxes first."""
    a, b, c = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]; area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2; r = np.random.default_rng(1); n = np.maximum(3, (area / (cell * cell) * 24).astype(int)); k = np.repeat(np.arange(len(T)), n); u, v = r.random(len(k)), r.random(len(k)); f = u + v > 1; u[f], v[f] = 1 - u[f], 1 - v[f]
    S = a[k] + (b - a)[k] * u[:, None] + (c - a)[k] * v[:, None]; lo = P.min(0); I = np.floor((S - lo) / cell + 1e-6).astype(int); size = I.max(0) + 1; count = np.zeros(size, int); np.add.at(count, tuple(I.T), 1); G = np.zeros(size + 2, bool); G[1:-1, 1:-1, 1:-1] = count > 2
    out = np.zeros_like(G); out[0] = out[-1] = True; out[:, 0] = out[:, -1] = True; out[:, :, 0] = out[:, :, -1] = True
    while True:
        o = out.copy()
        for ax in range(3): o |= np.roll(out, 1, ax) | np.roll(out, -1, ax)
        o &= ~G
        o |= out
        if (o == out).all(): break
        out = o
    F = (~out)[1:-1, 1:-1, 1:-1]; total = F.sum(); boxes = []; left = F.copy()
    while left.sum() > total * .05 and len(boxes) < 9:
        best = (0, None); seeds = np.argwhere(left)
        for s in seeds[:: max(1, len(seeds) // 160)]:
            lo_, hi_ = s.copy(), s + 1; go = True
            while go:
                go = False
                for ax in (1, 0, 2):
                    for way in (0, 1):
                        l, h = lo_.copy(), hi_.copy()
                        if way: h[ax] += 1
                        else: l[ax] -= 1
                        if l[ax] < 0 or h[ax] > F.shape[ax]: continue
                        if F[l[0]:h[0], l[1]:h[1], l[2]:h[2]].all(): lo_, hi_ = l, h; go = True
            won = left[lo_[0]:hi_[0], lo_[1]:hi_[1], lo_[2]:hi_[2]].sum()
            if won > best[0]: best = (won, (lo_, hi_))
        if best[0] < 2: break
        l, h = best[1]; left[l[0]:h[0], l[1]:h[1], l[2]:h[2]] = False; m = np.all((I >= l) & (I < h), 1); q = S[m]
        if len(q): boxes.append([*np.round(q.min(0), 3).tolist(), *np.round(q.max(0), 3).tolist()])
    return boxes

def blender():
    import bpy
    kits, props, tmp, part, parts = sys.argv[sys.argv.index('--') + 1:]; files = {}; want = {v[0] for v in PICK.values()}
    for r, _, f in os.walk(props):
        for x in f:
            if x[:-4] in want: files[x[:-4]] = os.path.join(r, x)
    for d in glob.glob(kits + '/Toon Shooter*') + glob.glob(kits + '/Zombie Apoc*') + glob.glob(kits + '/Realistic Car*'):
        for r, _, f in os.walk(d):
            for x in f:
                b, e = os.path.splitext(x)
                if e == '.gltf' and 'q_' + b in want: files.setdefault('q_' + b, os.path.join(r, x))
                if e == '.obj' and 'car_' + b in want: files.setdefault('car_' + b, os.path.join(r, x))
    for name in sorted(PICK)[int(part)::int(parts)]:
        src, most, size, _, hull = PICK[name]; bpy.ops.wm.read_factory_settings(use_empty=True); p = files[src]
        bpy.ops.wm.obj_import(filepath=p) if p.endswith('.obj') else bpy.ops.import_scene.gltf(filepath=p)
        M = [o for o in bpy.context.scene.objects if o.type == 'MESH']; tris = sum(len(q.vertices) - 2 for o in M for q in o.data.polygons); P, NN, C, seen = [], [], [], {}
        for o in M:
            bpy.context.view_layer.objects.active = o
            for m in list(o.modifiers): o.modifiers.remove(m)
            o.shape_key_clear() if o.data.shape_keys else None
            if tris > most:
                w = o.modifiers.new('w', 'WELD'); w.merge_threshold = 1e-4; m = o.modifiers.new('d', 'DECIMATE'); m.ratio = most / tris
            e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = e.to_mesh(); me.calc_loop_triangles(); W = np.array(o.matrix_world); NM = np.linalg.inv(W[:3, :3]).T; flip = np.linalg.det(W[:3, :3]) < 0
            co = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ W[:3, :3].T + W[:3, 3]; nl = np.empty(len(me.loops) * 3, 'f'); me.corner_normals.foreach_get('vector', nl); nl = nl.reshape(-1, 3) @ NM.T; uv = me.uv_layers.active; cols = []
            for m in list(o.data.materials) or [None]:
                c, img = (.62, .62, .62), None
                if m and m.use_nodes:
                    b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
                    if b:
                        s = b.inputs['Base Color']; c = tuple(s.default_value)[:3]
                        if s.is_linked:
                            n = s.links[0].from_node
                            while n and n.type != 'TEX_IMAGE': n = next((l.from_node for i in n.inputs for l in i.links if l.from_node.type in ('TEX_IMAGE', 'MIX', 'MIX_RGB')), None)
                            if n and n.image and n.image.size[0]:
                                k = n.image.name; seen.setdefault(k, np.array(n.image.pixels[:], 'f').reshape(n.image.size[1], n.image.size[0], -1)); img = seen[k]
                cols.append((c, img))
            for t in me.loop_triangles:
                L = list(t.loops)[::-1] if flip else list(t.loops); c, img = cols[min(t.material_index, len(cols) - 1)]
                if img is not None and uv:
                    q = np.mean([uv.data[l].uv[:] for l in L], 0) % 1; c = img[min(int(q[1] * img.shape[0]), img.shape[0] - 1), min(int(q[0] * img.shape[1]), img.shape[1] - 1), :3]
                for l in L: P.append(co[me.loops[l].vertex_index]); NN.append(nl[l]); C.append(c)
            e.to_mesh_clear()
        P, NN, C = np.array(P, 'f')[:, [0, 2, 1]], np.array(NN, 'f')[:, [0, 2, 1]], np.array(C, 'f'); P[:, 2] *= -1; NN[:, 2] *= -1; NN /= np.maximum(np.linalg.norm(NN, axis=1, keepdims=True), 1e-9)
        d = P.max(0) - P.min(0)
        if d[0] > d[2] * 1.05: P = np.stack([P[:, 2], P[:, 1], -P[:, 0]], 1); NN = np.stack([NN[:, 2], NN[:, 1], -NN[:, 0]], 1) # long side along z
        P *= size / d[1] if size else 1; lo, hi = P.min(0), P.max(0); P -= [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]
        light = np.clip(C @ [.3, .55, .15], 0, 1) ** .4545; high, low = C.max(1), C.min(1); accent = ((high - low) / np.maximum(high, 1e-3) > .55) & (high > .06)
        np.savez(f'{tmp}/{name}.npz', P=P, N=NN, light=light, accent=accent); print('PROP', name, tris, len(P) // 3, np.round(P.max(0) - P.min(0), 2), 'accent %.2f' % accent.mean(), 'light %.2f..%.2f' % (light.min(), light.max()), flush=True)

def pack(tmp):
    rows, blob = [], bytearray()
    for name in PICK:
        z = np.load(f'{tmp}/{name}.npz'); P, NN, light, accent = z['P'], z['N'], z['light'], z['accent']; plain = ~accent
        tone = np.ones(len(P)); span = light[plain] if plain.any() else light
        if span.max() - span.min() > .08: tone[plain] = .5 + .62 * (light[plain] - span.min()) / (span.max() - span.min()) # dark stays darker than light, but nothing is black
        if accent.any(): tone[accent] = .8 + .35 * (light[accent] - light[accent].min()) / max(.08, np.ptp(light[accent]))
        key = np.concatenate([np.round(P * 2000), np.round(NN * 40), np.round(tone * 100)[:, None], accent[:, None]], 1).astype('i4'); _, first, idx = np.unique(key, axis=0, return_index=True, return_inverse=True); idx = idx.reshape(-1).astype('u4'); T = np.arange(len(P)).reshape(-1, 3)
        hull = PICK[name][4]; box = [*np.round(P.min(0), 3).tolist(), *np.round(P.max(0), 3).tolist()]; boxes = [] if hull is None else [box] if hull == 'box' else solids(P, T, hull)
        p, n = P[first].astype('<f4'), np.zeros((len(first), 4), 'i1'); n[:, :3] = np.round(NN[first] * 127); s = np.zeros((len(first), 4), 'u1'); s[:, 0] = np.clip(tone[first] * 160, 0, 255); s[:, 1] = accent[first] * 255
        rows.append(dict(name=name, vertices=len(first), indices=len(idx), at=len(blob), size=np.round(P.max(0) - P.min(0), 3).tolist(), boxes=boxes)); blob += p.tobytes() + n.tobytes() + s.tobytes() + idx.astype('<u4').tobytes(); print(f'{name:10s} {len(idx) // 3:5d} triangles {len(first):5d} vertices  {rows[-1]["size"]}  {len(boxes)} boxes')
    j = json.dumps(rows, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); os.makedirs('public/data', exist_ok=True); open('public/data/props.bin', 'wb').write(b'PROP' + struct.pack('<I', len(j)) + j + blob); print(len(rows), 'models', (8 + len(j) + len(blob)) // 1024, 'KB')

if '--' in sys.argv: blender()
else: pack(sys.argv[1])
