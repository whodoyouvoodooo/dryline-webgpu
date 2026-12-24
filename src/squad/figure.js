// The four of them to look at: one light body and one rifle shared by all (public/models/squad.bin, tools/squad.js), in three
// levels of detail, each on its own copy of the player's skeleton with the same motion matching, aiming and hand placement.
import * as THREE from 'three/webgpu';
import { attribute, texture, uniform, uv, varying, vec3, vec4, mix, step, float } from 'three/tsl';
import { Guns } from '../guns/gun.js';
import { puppet } from './puppet.js';
import { stains, stained } from '../blood/blood.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), COLORS = [0x59664a, 0x4a5f78, 0x7d4a38, 0x86775a], AT = 'position normal uv tint skinIndex skinWeight'.split(' ');

async function parts() { // the file: a table of contents, then each part's numbers one after another
  const r = await fetch('/models/squad.bin'); if (!r.ok) throw new Error('public/models/squad.bin is missing. With the game running: node tools/bake-squad.mjs');
  const b = await r.arrayBuffer(), n = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), KIND = [[Float32Array, 3], [Int8Array, 4], [Float32Array, 2], [Uint8Array, 4], [Uint8Array, 4], [Uint8Array, 4]]; let o = 4 + n;
  for (const p of head.parts) {
    const at = {}; KIND.forEach(([T, size], k) => { const a = new T(b, o, p.vertices * size); o += Math.ceil(a.byteLength / 4) * 4; at[AT[k]] = new THREE.BufferAttribute(a, size, k === 1 || k === 3 || k === 5); }); if (p.name === 'gun') { delete at.skinIndex; delete at.skinWeight; }
    p.geometry = p.levels.map((c) => { const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new THREE.BufferAttribute(new Uint32Array(b, o, c), 1)); o += c * 4; return g; });
  }
  return head;
}

// One rifle: what Body needs from a gun, with both hands where they rest.
class Rifle {
  constructor(head, grips) { this.head = head; this.grips = grips; this.now = true; this.root = new THREE.Object3D(); this.root.matrixAutoUpdate = false; this.hands = head.hands.map((h) => ({ wrist: V(...h.wrist), sleeve: V(...h.sleeve), elbow: V(...h.elbow), fingers: h.fingers.map((f) => f.map((p) => V(...p))) })); }
  place(eye, p, pull) { Guns.prototype.place.call(this, eye, p, pull); }
  hand(k) { const M = this.root.matrixWorld, w = (v) => v.clone().applyMatrix4(M), h = this.hands[k]; return { wrist: w(h.wrist), sleeve: w(h.sleeve), elbow: w(h.elbow), fingers: h.fingers.map((f) => f.map(w)) }; }
  fit(k) { const x = this.grips?.[k ? 'right' : 'left']; return x ? { x, w: 1 } : null; }
  muzzle() { const f = this.head.flash; return V(f[0], f[1], f[2] + 1).applyMatrix4(this.root.matrixWorld); }
}
class Bones extends THREE.Skeleton { update() {} } // Figure writes the matrices itself, ragdoll included

const BONES = [['Head', 'Head', 0.165], ['Hips', 'Spine', 0.19], ['Spine', 'Spine2', 0.185], ['Spine2', 'Neck', 0.2], ...['Left', 'Right'].flatMap((s) => [[s + 'UpLeg', s + 'Leg', 0.123], [s + 'Leg', s + 'Foot', 0.105], [s + 'Arm', s + 'ForeArm', 0.097], [s + 'ForeArm', s + 'Hand', 0.09]])];
const POSE = { x: 1.2, y: -1.5, z: 1.7, pitch: 0, yaw: 0, roll: 0 };

export class Figures {
  static async load(body, guns, scene) {
    const head = await parts(), hair = body.shell.find((o) => /hair/i.test(o.name) && !/brow/i.test(o.name)).userData.raw, tint = varying(attribute('tint', 'vec4')), dye = tint.rgb.mul(tint.rgb);
    const skin = new THREE.MeshStandardNodeMaterial({ roughness: 0.55 }); skin.colorNode = texture(body.maps.color, uv()).rgb.mul(vec3(0.95, 0.88, 0.85));
    const strands = new THREE.MeshStandardNodeMaterial({ map: hair.map, alphaMap: hair.alphaMap, alphaTest: hair.alphaTest || 0.45, side: THREE.DoubleSide, roughness: 0.6 }); const lock = texture(hair.map, uv()); strands.colorNode = vec4(lock.rgb.mul(dye), lock.a); // dark at the roots, as painted
    const steel = new THREE.MeshStandardNodeMaterial(), mr = uv(); steel.colorNode = dye; steel.metalnessNode = mr.x.mul(mr.x).max(0.2); steel.roughnessNode = mr.y.mul(mr.y).clamp(0.3, 0.9);
    const list = COLORS.map((c, i) => { const shirt = uniform(new THREE.Color(c)), wear = new THREE.MeshStandardNodeMaterial(), own = step(0.02, tint.a); wear.colorNode = mix(shirt, dye, own); wear.roughnessNode = mix(float(0.9), tint.a.max(0.12), own); const own2 = body.twin(); own2.tempo = [1, 0.95, 1.05, 0.98][i]; own2.breath = i * 2.3; const spots = stains(), skin2 = skin.clone(); skin2.colorNode = skin.colorNode; stained(skin2, spots); stained(wear, spots); return new Figure(own2, head, { skin: skin2, gear: wear, hair: strands, gun: steel, spots }, new Rifle(head, guns.grips?.[head.i]), scene); });
    if (body.mm.gpu) for (const f of list) f.body.mm.gpu = body.mm.gpu.share(); return list;
  }
}

class Figure {
  constructor(body, head, mats, rifle, scene) {
    this.body = body; this.rifle = rifle; this.stains = mats.spots; this.names = head.bones; this.level = 1; this.sphere = new THREE.Sphere(V(), 1.35); this.group = new THREE.Group(); scene.add(this.group); body.parts = head.bones.map((n) => body.bones.get(n)); body.model.updateMatrixWorld(true);
    this.inv = body.parts.map((b) => b.matrixWorld.clone().invert()); const bones = new Bones(body.parts, this.inv); this.skeleton = bones;
    this.meshes = head.parts.map((p) => { const gun = p.name === 'gun', m = gun ? new THREE.Mesh(p.geometry[1], mats.gun) : new THREE.SkinnedMesh(p.geometry[1], mats[p.name]); if (gun) { m.matrixAutoUpdate = false; this.gun = m; } else m.bind(bones, new THREE.Matrix4()); m.boundingSphere = this.sphere; m.castShadow = p.name !== 'skin'; m.receiveShadow = true; m.userData.levels = p.geometry; this.group.add(m); return m; });
    this.group.visible = false; this.m = new THREE.Matrix4(); this.wait = 0;
  }
  // `size`: how tall the figure stands on the screen, 0 to 1.
  detail(size) { const l = size > 0.42 ? 0 : size > (this.level === 2 ? 0.17 : 0.14) ? 1 : 2; if (l !== this.level) { this.level = l; for (const m of this.meshes) m.geometry = m.userData.levels[l]; } }

  // r: one of the squad (squad.js). Leaves its muzzle and the balls that shots are tested against.
  pose(dt, r, boxes) {
    const b = this.body, g = this.rifle; r.ready = r.ground = true; r.floorAt = () => 0; const aim = { yaw: r.yaw, pitch: r.pitch + (!r.active || !r.hp ? -0.35 : r.fire * 0.38) };
    if (!r.doll?.dead) {
      b.move(dt, r, aim, true); b.aim(dt, aim, { run: 0, low: r.walk.low, floorPose: 0, zoom: 0, armed: 1, studio: false, gaze: r.gaze || 0, pace: Math.hypot(...r.v) * 0.25 });
      g.place(b.eye, POSE, b.pull); for (let i = 0; i < 6 && b.reach(g, i ? 0 : dt) > 0.001; i++) g.place(b.eye, POSE, b.pull); b.grip(g); b.model.updateMatrixWorld(true); r.muzzle = g.muzzle().toArray();
    }
    const d = puppet(b, g, r, dt, boxes), out = this.skeleton.boneMatrices, M = this.m;
    b.parts.forEach((bone, j) => { M.multiplyMatrices(bone.matrixWorld, this.inv[j]); if (d) M.premultiply(d.bind[j].offset); M.toArray(out, j * 16); });
    this.gun.matrix.copy(d ? d.gun : g.root.matrix); this.gun.matrixWorldNeedsUpdate = true; this.sphere.center.copy(d ? d.nodes[0].p : b.B('Hips').getWorldPosition(V()));
    if (this.skeleton.boneTexture) this.skeleton.boneTexture.needsUpdate = true; r.parts = []; if (!r.hp) return;
    if (d) r.muzzle = V(...r.muzzle).applyMatrix4(d.hand.offset).toArray();
    const at = (k) => (d ? d.nodes.find((n) => n.name === k).p : b.B(k).getWorldPosition(V()));
    for (const [name, end, radius] of BONES) { const a = at(name), z = at(end), n = name === end ? 1 : 4; for (let i = 0; i < n; i++) r.parts.push([...a.clone().lerp(z, i / 3).toArray(), radius, name === 'Head', name]); }
  }
}
