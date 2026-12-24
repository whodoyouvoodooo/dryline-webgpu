// A hook on a rope. Held, it pulls taut and carries you round its hook like a pendulum; let go, and you keep the speed you had.
import * as THREE from 'three/webgpu';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), { damp, clamp, smoothstep } = THREE.MathUtils, FAR = 34, CHEST = 1.25;
export class Rope {
  constructor(scene, range, say) {
    Object.assign(this, { range, say, at: null, on: 0, long: 0, shot: 0, swung: 0, count: 0 }); const m = new THREE.MeshStandardNodeMaterial({ color: 0x23282d, roughness: 0.7 }); this.line = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 6).translate(0, 0.5, 0), m); this.hook = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 8).rotateX(Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: 0xe08a3a, roughness: 0.5, metalness: 0.4 }));
    for (const o of [this.line, this.hook]) { o.scale.setScalar(1e-4); o.frustumCulled = false; scene.add(o); }
  }
  throw(eye, dir) { const h = this.range.cast(eye, dir, FAR); if (!h || h.t < 1.6 || h.p.y < 1.5) { this.say('click', 0.25, 1.4); return false; } this.at = h.p.clone(); this.box = h.box; this.n = h.n.clone(); this.shot = 0; this.long = h.t; this.count++; this.say('whoosh', 0.45, 1.5); return true; }
  drop() { if (!this.at) return; this.at = null; this.box = null; this.say('click', 0.2, 1.1); }
  // Called instead of walking while it holds. True when it has moved her.
  drive(dt, k, pl) {
    if (!this.at) return false; const { p, v, walk: h } = pl; if (this.box && this.box.off) { this.drop(); return false; } this.shot = Math.min(1, this.shot + dt * 9); if (this.shot < 1) return false; if (!this.hit) { this.hit = true; this.say('clank', 0.3, 1.3); }
    const c = V(p[0], p[1] + CHEST, p[2]), d = this.at.clone().sub(c), l = d.length(); if (this.fresh) { this.long = l + 0.15; this.fresh = false; } this.long = Math.max(1.9, Math.min(this.long, l + 0.6) - dt * (k.reel ? 8.5 : 2.2)); d.divideScalar(l);
    if (pl.ground && l < this.long && !k.reel) return false; if (k.jump && !pl.ground) { this.drop(); v[1] = Math.max(v[1], 0) + 3.4; this.#leave(pl); return false; }
    const s = Math.sin(k.yaw), o = Math.cos(k.yaw); v[0] += (k.right * o - k.forward * s) * 6 * dt; v[2] += (-k.forward * o - k.right * s) * 6 * dt; v[1] -= 13 * dt; const q = V(...v).multiplyScalar(Math.exp(-dt * 0.12)); if (l > this.long) { const out = -q.dot(d); if (out > 0) q.addScaledVector(d, out); const want = Math.min(9, (l - this.long) * 14), now = q.dot(d); if (now < want) q.addScaledVector(d, (want - now) * Math.min(1, dt * 20)); }
    const inward = q.dot(d); if (l < 3.2 && inward > 2) q.addScaledVector(d, (2 - inward) * Math.min(1, dt * 14)); // up to the hook, not past it
    const w = q.length(); if (w > 19) q.multiplyScalar(19 / w); pl.v = [q.x, q.y, q.z]; const was = pl.ground; pl.ground = false; pl.glide(dt); this.swung += dt; if (l < 2.1 && w < 2 && this.at.y > c.y) pl.v[1] = Math.max(pl.v[1], 0); h.vy = pl.ground ? 0 : pl.v[1]; h.low = damp(h.low, 0, 12, dt); h.slide = h.dive = 0; pl.duck = false; pl.pace = Math.hypot(pl.v[0], pl.v[2]); if (pl.ground && !was) this.say('step', 0.25, 0.9); return true;
  }
  #leave(pl) { pl.loose = 1.1; pl.carry = Math.max(pl.carry, Math.hypot(pl.v[0], pl.v[2])); }
  step(dt, k, eye, dir, pl) {
    if (k.press && !this.at) { if (this.throw(eye, dir)) { this.fresh = true; this.hit = false; } } else if (this.at && !k.hold) { this.drop(); if (!pl.ground) this.#leave(pl); } if (this.at && pl.tricks?.act) this.drop(); this.on = damp(this.on, this.at ? 1 : 0, 14, dt); if (this.on < 0.01) this.on = 0;
  }
  // Her left hand holds it, and the rope runs from there.
  hands(body, eye) {
    const A = body.arm?.[0]; if (!A) return; const wp = (b) => b.getWorldPosition(V()); if (this.at) this.last = this.at; if (this.on > 0.02 && this.last) { const up = wp(A.up), d = this.last.clone().sub(up).normalize(), L = A.a + A.b; if (d.y < 0.15) { d.y = 0.15; d.normalize(); } const q = A.hand.getWorldQuaternion(new THREE.Quaternion()), along = wp(A.hand).sub(wp(A.fore)).normalize(); q.premultiply(new THREE.Quaternion().setFromUnitVectors(along, d)); body.limb(A, up.clone().addScaledVector(d, L * 0.93), q, V(-d.z, -0.6, d.x), smoothstep(this.on, 0, 0.8)); A.hand.updateMatrixWorld(true); A.grip?.forEach?.((js) => js.forEach?.(({ b, l }) => b.quaternion.slerp(l, this.on))); }
    if (!this.at) { this.line.scale.setScalar(1e-4); this.hook.scale.setScalar(1e-4); return; } const from = wp(A.hand), to = from.clone().lerp(this.at, this.shot), d = to.clone().sub(from), l = Math.max(0.01, d.length()); d.divideScalar(l); this.line.position.copy(from); this.line.scale.set(1, l, 1); this.line.quaternion.setFromUnitVectors(V(0, 1, 0), d); this.hook.scale.setScalar(1); this.hook.position.copy(to).addScaledVector(d, -0.07); this.hook.quaternion.setFromUnitVectors(V(0, 0, 1), d);
  }
}
