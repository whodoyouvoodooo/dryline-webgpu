// Things with a shape of their own: air conditioners, tanks, containers, cars (tools/props.py). They come without textures and get the look
// of the place they stand in: the grey grid of the rooftops or the flat colours of the range, with their coloured parts in one paint.
import * as THREE from 'three/webgpu';
import { attribute, float, mix, normalGeometry, positionGeometry, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';

export const ORANGE = [1, 0.27, 0.003], KIT = new Map(), SOFT = new Set(['crate', 'boxes', 'planter', 'plastic', 'barrier', 'pallet', 'board', 'sacks', 'sackslow', 'tyres']);
let data = null;
export async function load() {
  if (KIT.size) return KIT; data = await (await fetch('/data/props.bin')).arrayBuffer(); const long = new DataView(data).getUint32(4, true), rows = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 8, long)));
  for (const r of rows) { let at = 8 + long + r.at; const g = new THREE.BufferGeometry(), n = r.vertices; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data, at, n * 3), 3)); at += n * 12; g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(data, at, n * 4), 4, true)); at += n * 4; g.setAttribute('part', new THREE.BufferAttribute(new Uint8Array(data, at, n * 4), 4, true)); at += n * 4; g.setIndex(new THREE.BufferAttribute(new Uint32Array(data, at, r.indices), 1)); KIT.set(r.name, { ...r, geometry: g }); } return KIT;
}
// A thing at a place, turned by quarters. `base`: the plain parts, `paint`: the coloured ones, both linear and against the grid's own grey.
export const thing = (name, x, y, z, turn = 0, base = [2.6, 2.6, 2.6], paint = null) => ({ name, x, y, z, turn: turn & 3, base, paint: paint ?? base, off: false });
const spin = (t, x, z) => (t === 0 ? [x, z] : t === 1 ? [z, -x] : t === 2 ? [-x, -z] : [-z, x]);
export const across = (name, turn = 0) => { const s = KIT.get(name).size; return turn & 1 ? [s[2], s[0]] : [s[0], s[2]]; };
// What it is to walk on, hide behind and shoot at.
export const solids = (it, extra = {}) => KIT.get(it.name).boxes.map((b) => { const a = spin(it.turn, b[0], b[2]), c = spin(it.turn, b[3], b[5]); return { min: [it.x + Math.min(a[0], c[0]), it.y + b[1], it.z + Math.min(a[1], c[1])], max: [it.x + Math.max(a[0], c[0]), it.y + b[4], it.z + Math.max(a[1], c[1])], kind: SOFT.has(it.name) ? 'slab' : 'rail', skin: 0, tint: it.base, round: 0, ghost: true, item: it, ...extra }; });

export class Props {
  // `grid`: the texture whose lines run over everything, if the place has one; `deep`: it gets darker towards the street.
  constructor(scene, { grid = null, deep = false, most = 420 } = {}) {
    this.scene = scene; this.most = most; this.sets = new Map(); this.M = new THREE.Matrix4(); const m = (this.material = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 })), part = attribute('part', 'vec4'), n = normalGeometry, p = positionGeometry; m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide;
    let col = mix(attribute('coat', 'vec3'), attribute('paint', 'vec3'), smoothstep(0.4, 0.6, part.y)).mul(part.x.mul(1.594));
    if (grid) { const side = n.x.abs().greaterThan(n.z.abs()), lid = n.y.abs().greaterThan(0.7), uv = lid.select(vec2(p.x, p.z), side.select(vec2(p.z, p.y), vec2(p.x, p.y))); col = col.mul(texture(grid, uv.div(2)).rgb); }
    if (deep) col = col.mul(mix(float(0.42), float(1), smoothstep(2, 19, positionWorld.y))); m.colorNode = vec3(col).mul(n.y.mul(0.06).add(1));
  }
  // Room for one kind; the first place is never seen and keeps the shader warm.
  set(name, most = this.most, shade = true) {
    const old = this.sets.get(name); if (old) return old; const g = KIT.get(name).geometry.clone(), mesh = new THREE.InstancedMesh(g, this.material, most); for (const k of ['coat', 'paint']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3)); mesh.castShadow = shade; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 1; mesh.setMatrixAt(0, this.M.makeScale(1e-5, 1e-5, 1e-5)); this.scene.add(mesh); const s = { mesh, items: [], most }; this.sets.set(name, s); return s;
  }
  #put(s, k, it) { const M = this.M; if (it.off) M.makeScale(0, 0, 0); else M.makeRotationY((it.turn * Math.PI) / 2); M.setPosition(it.x, it.y, it.z); s.mesh.setMatrixAt(k, M); it.at = [s, k]; }
  fill(list) {
    for (const s of this.sets.values()) if (!s.own) s.items.length = 0; for (const it of list) { const s = this.set(it.name); if (s.items.length < s.most - 1) s.items.push(it); }
    for (const s of this.sets.values()) { if (s.own) continue; const { coat, paint } = s.mesh.geometry.attributes; s.items.forEach((it, i) => { this.#put(s, i + 1, it); coat.array.set(it.base, (i + 1) * 3); paint.array.set(it.paint, (i + 1) * 3); }); s.mesh.count = s.items.length + 1; s.mesh.instanceMatrix.needsUpdate = coat.needsUpdate = paint.needsUpdate = true; }
  }
  hide(it, off = true) { it.off = off; if (!it.at) return; this.#put(it.at[0], it.at[1], it); it.at[0].mesh.instanceMatrix.needsUpdate = true; }
  // As one plain model, for the export.
  static merged(items, grey = 0.122) {
    const p = [], n = [], c = [], idx = []; for (const it of items) { if (it.off) continue; const g = KIT.get(it.name).geometry, P = g.attributes.position, Q = g.attributes.normal, T = g.attributes.part, at = p.length / 3; for (let i = 0; i < P.count; i++) { const [x, z] = spin(it.turn, P.getX(i), P.getZ(i)), [a, b] = spin(it.turn, Q.getX(i), Q.getZ(i)), l = Math.hypot(a, Q.getY(i), b) || 1; p.push(x + it.x, P.getY(i) + it.y, z + it.z); n.push(a / l, Q.getY(i) / l, b / l); const k = T.getX(i) * 1.594, col = T.getY(i) > 0.5 ? it.paint : it.base; for (let j = 0; j < 3; j++) c.push(Math.min(1, col[j] * k * grey)); } for (const i of g.index.array) idx.push(at + i); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(idx); return g;
  }
}
