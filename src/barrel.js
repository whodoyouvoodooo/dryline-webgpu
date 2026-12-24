// The gun seen from outside: it points at what the middle of the picture is on, and it is tucked in where there is no room for it.
import * as THREE from 'three/webgpu';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), { clamp, damp, smoothstep } = THREE.MathUtils, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// Metres from the shoulder to the muzzle, by class.
const LONG = { pistol: 0.62, smg: 0.7, rifle: 0.88, shotgun: 0.95, marksman: 1.3, lmg: 1.2, launcher: 1.05 }, RING = [[0, 0], [0.055, 0], [-0.055, 0], [0, 0.055], [0, -0.075]];

export class Barrel {
  constructor(range, squad) { Object.assign(this, { range, squad, yaw: 0, pitch: 0, room: 0, goal: V(0, 1, -20), stop: null, by: 0, bp: 0 }); }

  // A capsule from the end of the barrel back to the shoulder, tested as five lines: 0 with room for all of it, 1 with 40 cm too little.
  tight(eye, aim, kind, out) {
    const l = (LONG[kind] ?? 0.88) + (out ? 0.14 : 0), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(aim.pitch, aim.yaw, 0, 'YXZ')), d = V(0, 0, -1).applyQuaternion(q); let t = l;
    for (const [x, y] of out ? RING : RING.slice(0, 1)) { const h = this.range.cast(eye.clone().add(V(out ? 0.13 + x : 0, out ? y - 0.16 : 0, 0).applyQuaternion(q)), d, l); if (h && h.t < t) t = h.t; }
    return (this.room = clamp((l - t) / 0.42, 0, 1.35));
  }

  // What the middle of the picture is on. `skip`: how far the camera stands behind her.
  sighted(from, dir, skip) { const far = this.range.cast(from, dir, 150, skip), man = this.squad?.contact(from, dir, far?.t ?? 150); return man && man.t > skip ? man.p.clone() : far ? far.p : from.clone().addScaledVector(dir, 150); }

  // How far to turn the arms and the gun so that the barrel, which sits beside the camera's line, points at the same spot.
  turn(dt, on, from, dir, skip, muzzle, look, along) {
    let y = 0, p = 0; if (on && muzzle) {
      const goal = this.goal.copy(this.sighted(from, dir, skip)), way = goal.clone().sub(muzzle), l = way.length(), k = smoothstep(l, 0.5, 1.6) * (1 - clamp(this.room, 0, 1)); y = clamp(wrap(Math.atan2(-way.x, -way.z) - look.yaw), -0.32, 0.32) * k; p = clamp(Math.asin(clamp(way.y / Math.max(l, 0.01), -1, 1)) - look.pitch, -0.3, 0.3) * k;
      if (along && k > 0.9) { const u = along.clone().normalize(), lim = (x) => clamp(x, -0.07, 0.07), w = way.clone().divideScalar(l); this.by = lim(this.by + wrap(Math.atan2(-w.x, -w.z) - Math.atan2(-u.x, -u.z)) * Math.min(1, dt * 2.5)); this.bp = lim(this.bp + (Math.asin(clamp(w.y, -1, 1)) - Math.asin(clamp(u.y, -1, 1))) * Math.min(1, dt * 2.5)); } y += this.by * k; p += this.bp * k; // what the pose itself is off by
      const h = l > 0.05 ? this.range.cast(muzzle, way.divideScalar(l), l) : null; this.stop = h && h.t < l - 0.3 ? h.p : null; // something nearer in the way that the camera looks past
    } else this.stop = null;
    this.yaw = damp(this.yaw, y, on ? 13 : 20, dt); this.pitch = damp(this.pitch, p, on ? 13 : 20, dt);
  }

  // Where a round starts: at the muzzle, or at the eye while the muzzle is on the wrong side of a wall.
  source(eye, muzzle) { const w = muzzle.clone().sub(eye), l = w.length(); return l < 0.05 || !this.range.cast(eye, w.divideScalar(l), l) ? muzzle : eye; }
}
