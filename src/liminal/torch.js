// The flashlight in the hand. The mouse moves where she means to point it; the thing itself has weight and is only pulled there, so it lags,
// swings past and settles, and the head turns after it. With the right button held the head stays still and the arm swings it.
import * as THREE from 'three/webgpu';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp;
const REST = V(0.18, -0.165, -0.42), LONG = 0.17;
export class Torch {
  constructor() {
    this.yaw = this.pitch = 0; this.a = [0, 0, 0]; this.w = [0, 0, 0]; this.at = REST.clone(); this.v = V(); this.free = [0, 0]; this.on = true; this.glow = 1; this.flick = 0; this.knock = 0; this.scene = new THREE.Scene(); this.hold = new THREE.Group(); this.scene.add(this.hold);
    const mat = (color, roughness, metalness = 0) => new THREE.MeshStandardNodeMaterial({ color, roughness, metalness }), body = mat(0x23262a, 0.42, 0.7), rib = mat(0x15171a, 0.6, 0.5), skin = mat(0xb9b6b0, 0.8), sleeve = mat(0x6d7276, 0.95); this.lens = new THREE.MeshBasicNodeMaterial({ color: 0xffffff });
    const add = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); this.hold.add(o); return o; }, turn = (l) => new THREE.LatheGeometry(l.map(([r, y]) => new THREE.Vector2(r, y)), 36).rotateX(-Math.PI / 2); // its length runs along -z
    add(turn([[0, -0.1], [0.0135, -0.1], [0.0155, -0.097], [0.0155, 0.075], [0.0175, 0.08], [0.0175, 0.09], [0.026, 0.112], [0.0275, 0.116], [0.0275, 0.146], [0.0262, 0.149], [0.0235, 0.149], [0.0225, 0.142]]), body); for (let k = 0; k < 16; k++) add(new THREE.TorusGeometry(0.0156, 0.0011, 6, 28), rib, 0, 0, 0.082 - k * 0.0085); for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.283; add(new THREE.BoxGeometry(0.006, 0.0024, 0.02), rib, Math.sin(a) * 0.0275, Math.cos(a) * 0.0275, -0.13, 0, 0, -a); }
    add(new THREE.CircleGeometry(0.0226, 32).rotateY(Math.PI), this.lens, 0, 0, -0.143); add(new THREE.CylinderGeometry(0.0055, 0.0062, 0.005, 16), mat(0xc8541a, 0.6), 0, 0.0168, -0.058);
    // the hand: four fingers round it, the thumb by the switch
    for (let k = 0; k < 4; k++) { const z = -0.034 + k * 0.0205, r = 0.0235 - Math.abs(k - 1.3) * 0.0008, thick = 0.0094 - k * 0.0006, f = add(new THREE.TorusGeometry(r, thick, 10, 22, 3.75), skin, 0, 0, z, 0, 0, 1.95); f.scale.z = 1.08; const e = 1.95; add(new THREE.SphereGeometry(thick, 12, 10), skin, Math.cos(e) * r, Math.sin(e) * r, z); }
    add(new THREE.CapsuleGeometry(0.0185, 0.052, 6, 14).rotateX(Math.PI / 2), skin, 0.0235, -0.014, 0.004); add(new THREE.CapsuleGeometry(0.0165, 0.04, 6, 14).rotateX(Math.PI / 2), skin, 0.0165, -0.0285, 0.018); const thumb = add(new THREE.CapsuleGeometry(0.0098, 0.032, 6, 12).rotateX(Math.PI / 2), skin, 0.0105, 0.0215, -0.018, 0.16, 0.32); thumb.renderOrder = 1; add(new THREE.SphereGeometry(0.0118, 12, 10), skin, 0.0185, 0.014, 0.004);
    add(new THREE.CapsuleGeometry(0.0225, 0.05, 6, 16).rotateX(Math.PI / 2), skin, 0.021, -0.03, 0.058, 0.4); const cuff = add(new THREE.CylinderGeometry(0.031, 0.047, 0.36, 24, 1).rotateX(Math.PI / 2), sleeve, 0.031, -0.1, 0.262, 0.4, 0.06); cuff.renderOrder = 1; add(new THREE.TorusGeometry(0.0305, 0.005, 8, 28), sleeve, 0.0205, -0.0325, 0.094, 0.4, 0.06);
    this.sky = new THREE.HemisphereLight(0xffffff, 0x8b867c, 1); this.key = new THREE.DirectionalLight(0xffffff, 1); this.key.position.set(-0.4, 1, 0.5); this.scene.add(this.sky, this.key);
  }
  flip() { this.on = !this.on; this.w[1] += 0.9; this.flick = this.on ? 0.16 : 0; }
  // `turned`: how far the view has just turned. `free`: the arm is moved by hand. Returns what it bumped into, 0 to 1.
  step(dt, { mouse, free, bob, speed, drop, reach }) {
    if (free) { this.free[0] = clamp(this.free[0] - mouse[0] * 1.15, -0.95, 0.8); this.free[1] = clamp(this.free[1] - mouse[1] * 1.15, -0.75, 0.7); } else for (const k of [0, 1]) this.free[k] *= Math.exp(-dt * 7);
    // Turned the other way first: the wrist has not yet noticed that the view moved.
    if (!free) { this.a[0] = clamp(this.a[0] + mouse[0] * 0.8, -0.6, 0.6); this.a[1] = clamp(this.a[1] + mouse[1] * 0.8, -0.5, 0.5); this.v.x += mouse[0] * 0.35; this.v.y -= mouse[1] * 0.3; }
    let hit = 0; const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n, [fx, fy] = this.free, aim = [fx + bob[0] * 0.9, fy + bob[1] * 1.1 - speed * 0.05, -fx * 0.5 + bob[0] * 2], want = REST.clone().add(V(-fx * 0.34, fy * 0.3 - Math.abs(fx) * 0.03, -Math.abs(fx) * 0.05 + Math.max(0, fy) * 0.05)).add(V(bob[0] * 0.8, bob[1] * 0.7 + drop * 0.5, 0));
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) { this.w[k] += ((aim[k] - this.a[k]) * (k === 2 ? 90 : 150) - this.w[k] * (k === 2 ? 9 : 13.5)) * h; this.a[k] += this.w[k] * h; }
      this.v.addScaledVector(want.clone().sub(this.at), 170 * h).multiplyScalar(Math.exp(-15 * h)); this.at.addScaledVector(this.v, h);
      const room = reach?.(this) ?? 1; if (room < LONG) { const deep = LONG - room; this.at.z += deep; if (this.v.z < 0) { hit = Math.max(hit, clamp(-this.v.z / 2 + Math.hypot(this.w[0], this.w[1]) / 7, 0, 1)); this.v.z *= -0.25; this.w[0] *= -0.3; this.w[1] = -this.w[1] * 0.3 + 0.5; } this.at.z = Math.min(this.at.z, -0.115); }
    }
    if (hit > 0.35 && Math.random() < hit * 0.5) this.flick = 0.12 + Math.random() * 0.25; this.flick = Math.max(0, this.flick - dt); const goal = this.on ? (this.flick > 0 && Math.random() < 0.55 ? 0.12 : 1) : 0; this.glow += (goal - this.glow) * (1 - Math.exp(-dt * (goal ? 55 : 28)));
    this.hold.position.copy(this.at); this.hold.rotation.set(this.a[1], this.a[0], this.a[2], 'YXZ'); this.lens.color.setRGB(0.1 + 2.4 * this.glow, 0.11 + 2.2 * this.glow, 0.12 + 1.9 * this.glow); return hit;
  }
  get way() { return V(0, 0, -1).applyEuler(this.hold.rotation); }
}
