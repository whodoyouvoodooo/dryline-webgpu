// Whole-body strikes: jab, cross, a lunging left, a roundhouse kick and a right hook, and the stance they start from and end in.
// Recorded (LAFAN1 re-solved, see tools/melee.py). They are laid over the walking body, so hips, back and legs do the work that
// the arms alone cannot. On the move the legs keep walking and only the upper body strikes.
import * as THREE from 'three/webgpu';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), UP = V(0, 1, 0), { clamp, damp, smoothstep } = THREE.MathUtils, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const LOWER = /Hips|Leg|Foot|Toe/, wq = (b) => b.getWorldQuaternion(Q()), wp = (b) => b.getWorldPosition(V()), setWorld = (b, q) => { b.quaternion.copy(wq(b.parent).invert().multiply(q)); b.updateMatrixWorld(true); };

// What each blow is worth: seconds until it lands, seconds in all, force, reach in metres, and how hard the view feels it.
export const BLOWS = { jab: { hit: 0.17, all: 0.4, force: 0.85, reach: 1.5, jolt: 0.6 }, cross: { hit: 0.2, all: 0.56, force: 1.15, reach: 1.55, jolt: 0.9 }, lunge: { hit: 0.25, all: 0.62, force: 1.3, reach: 1.75, jolt: 1.1 }, smash: { hit: 0.25, all: 0.68, force: 1.6, reach: 1.6, jolt: 1.35 }, upper: { hit: 0.21, all: 0.54, force: 1.5, reach: 1.4, jolt: 1.3 }, hook: { hit: 0.21, all: 0.56, force: 1.2, reach: 1.45, jolt: 1 }, kick: { hit: 0.31, all: 0.82, force: 1.9, reach: 1.8, jolt: 1.5 },
  fore: { hit: 0.13, all: 0.5, force: 1, reach: 1.8, jolt: 0.55 }, step: { hit: 0.13, all: 0.5, force: 1, reach: 1.8, jolt: 0.55 }, up: { hit: 0.15, all: 0.6, force: 1.15, reach: 1.8, jolt: 0.7 }, spin: { hit: 0.27, all: 0.84, force: 2.1, reach: 1.95, jolt: 1 }, // with the knife
  butt: { hit: 0.2, all: 0.64, force: 1.5, reach: 1.55, jolt: 1.2 } }; // the last one with the stock of a long gun, posed in feel.js

export class Strikes {
  static async load() { const r = await fetch('/data/melee.bin'); if (!r.ok) throw new Error('public/data/melee.bin is missing. Run: python tools/melee.py'); return new Strikes(await r.arrayBuffer()); }
  constructor(buf) {
    const dv = new DataView(buf), n = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))); this.bones = head.bones; this.dv = dv; this.at = 8 + n; this.row = 12 + head.bones.length * 8;
    this.clips = Object.fromEntries(head.clips.map((c) => [c.name, c])); this.on = 0; this.legs = 0; this.t = 0; this.clip = this.home = 'guard'; this.seam = 1; this.now = null; this.lead = V(); this.feet = [1, 1];
  }
  // One moment of a clip: hips and world turns, still facing +z.
  #sample(c, f) {
    f = clamp(f, 0, c.frames - 1.001); const i = Math.floor(f), u = f - i, a = this.at + (c.start + i) * this.row, b = a + this.row, d = this.dv, hips = V(); for (const [k, s] of [['x', 0], ['y', 4], ['z', 8]]) hips[k] = d.getFloat32(a + s, true) * (1 - u) + d.getFloat32(b + s, true) * u;
    const rot = this.bones.map((_, j) => { const q = (o) => new THREE.Quaternion(d.getInt16(o + 2, true), d.getInt16(o + 4, true), d.getInt16(o + 6, true), d.getInt16(o, true)).normalize(); return q(a + 12 + j * 8).slerp(q(b + 12 + j * 8), u); }); return { hips, rot, feet: [c.feet[0][i], c.feet[1][i]] };
  }
  start(name) { this.from = this.now; this.seam = 0; this.clip = name; this.t = 0; }
  // Clip time for game time: the blow lands exactly when the game says so, whatever the recording's own pace.
  #frame() { return this.moment(this.clip, this.t); }
  moment(clip, t) { const c = this.clips[clip], b = BLOWS[clip]; if (!b) return (t * 60) % (c.frames - 1); return t < b.hit ? (t / b.hit) ** 1.12 * c.hit : c.hit + ((t - b.hit) / (b.all - b.hit)) * (c.frames - 1 - c.hit); }
  get part() { return this.clips[this.clip].part; }

  // `up`: fists are raised. `still`: 1 standing, 0 walking. `held`: time stops for a moment when a blow lands.
  step(dt, up, still, held) {
    if (!held) this.t += dt; const b = BLOWS[this.clip]; if (b && this.t >= b.all) { this.start(this.home); } else if (!b && this.clip !== this.home) this.start(this.home); this.seam = Math.min(1, this.seam + dt / (this.clip === this.home ? 0.24 : 0.085));
    this.on = damp(this.on, up ? 1 : 0, up ? 15 : 8, dt); if (this.on < 0.004) this.on = 0; const kick = this.clip === 'kick' ? 1 : 0; this.legs = damp(this.legs, Math.max(still, kick * (1 - ease((this.t - 0.62) / 0.2))), kick ? 20 : 9, dt);
    if (!this.on) { this.now = null; return; } let s = this.#sample(this.clips[this.clip], this.#frame()); if (this.from && this.seam < 1) { const u = ease(this.seam); s = { hips: this.from.hips.clone().lerp(s.hips, u), rot: s.rot.map((q, j) => this.from.rot[j].clone().slerp(q, u)), feet: s.feet }; } this.now = s;
  }

  // Lays the pose over the walking one, right after the retargeting. `first`: seen through her eyes, where the arms are posed for the view.
  over(body, player, yaw, first) {
    if (!this.now) return false; const R = body.retarget, s = this.now, turn = Q().setFromAxisAngle(UP, yaw + Math.PI), was = R.order.map((k) => R.bones[k === 'LeftToe' ? 'LeftToeBase' : k === 'RightToe' ? 'RightToeBase' : k].quaternion.clone()), hips = R.bones.Hips, home = hips.position.clone(), k = body.scale;
    const pose = { pos: [], rot: [] }, h = s.hips.clone(); h.z *= first ? 0.45 : 1; h.applyQuaternion(turn); // Entity first, as in the motion database
    pose.pos[1] = [h.x + player.p[0] / k, h.y, h.z + player.p[2] / k]; s.rot.forEach((q, j) => { const w = turn.clone().multiply(q); pose.rot[j + 1] = [w.w, w.x, w.y, w.z]; }); R.apply(pose);
    const low = this.on * this.legs, top = this.on; R.order.forEach((n, i) => { const b = R.bones[n === 'LeftToe' ? 'LeftToeBase' : n === 'RightToe' ? 'RightToeBase' : n], w = LOWER.test(n) ? low : first ? top * 0.35 : top; if (w < 1) { const to = b.quaternion.clone(); b.quaternion.copy(was[i]).slerp(to, w); } });
    hips.position.lerpVectors(home, hips.position, low); hips.updateMatrixWorld(true); return low > 0.5;
  }

  // The last centimetres: the fist or foot really meets what it hits. `goal` in the world.
  land(body, goal) {
    const b = BLOWS[this.clip]; if (!b || !goal || !this.on) return 0; const w = this.on * ease(this.t / b.hit) * (1 - ease((this.t - b.hit - 0.05) / 0.14)); if (w < 0.01) return 0; const p = this.part, leg = p.endsWith('Foot'), s = p.startsWith('Left') ? 'Left' : 'Right', B = (n) => body.B(s + n), [u, l, e] = leg ? [B('UpLeg'), B('Leg'), B('Foot')] : [B('Arm'), B('ForeArm'), B('Hand')];
    const tip = leg ? wp(e) : wp(B('HandMiddle1')), move = goal.clone().sub(tip), far = move.length(); if (far > 0.3) move.multiplyScalar(0.3 / far); const S = wp(u), M = wp(l), E = wp(e), to = E.clone().addScaledVector(move, w), a = S.distanceTo(M), c = M.distanceTo(E), dir = to.sub(S), D = clamp(dir.length(), Math.abs(a - c) + 0.02, (a + c) * 0.996); dir.normalize();
    const pole = M.clone().sub(S); pole.addScaledVector(dir, -pole.dot(dir)); if (pole.lengthSq() < 1e-6) pole.set(0, leg ? 1 : -1, 0); pole.normalize(); const x = (a * a - c * c + D * D) / (2 * D), mid = S.clone().addScaledVector(dir, x).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - x * x))), end = S.clone().addScaledVector(dir, D), keep = wq(e);
    setWorld(u, Q().setFromUnitVectors(M.sub(S).normalize(), mid.clone().sub(S).normalize()).multiply(wq(u))); setWorld(l, Q().setFromUnitVectors(wp(e).sub(wp(l)).normalize(), end.sub(mid).normalize()).multiply(wq(l))); setWorld(e, keep); return far;
  }
}
