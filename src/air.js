// In the air there is nothing to push against. What speed she has she keeps; the keys only bend her path, a little at a time. And it shows: she tips
// into the way she steers, the legs trail behind a swing on the rope, and on a long fall the arms and legs go round.
import * as THREE from 'three/webgpu';
import { V, Q, Y, turnY, turnX, wq, wp, setWorld } from './body.js';
import { leg } from './climb.js';
const { clamp, damp, smoothstep } = THREE.MathUtils, STEER = 8.2, BRAKE = 6.4, LEAST = 4.3; // metres a second, each second; and what a jump on the spot can still pick up

// The new sideways speed, from the one she has and the one the keys ask for. `took`: how fast she left the ground.
export function drift(v, x, z, dt, took = 0, loose = false) {
  const want = Math.hypot(x, z), now = Math.hypot(v[0], v[2]); if (want < 0.1) { const k = Math.exp(-dt * 0.08); return [v[0] * k, v[2] * k]; }
  const most = Math.max(LEAST, took), s = want > most ? most / want : 1, dx = x * s - v[0], dz = z * s - v[2], d = Math.hypot(dx, dz); if (d < 1e-6) return [v[0], v[2]]; const back = now > 0.5 ? clamp(-(dx * v[0] + dz * v[2]) / (d * now), 0, 1) : 0, a = (STEER + (BRAKE - STEER) * back) * (loose ? 0.4 : 1), k = Math.min(1, (a * dt) / d); return [v[0] + dx * k, v[2] + dz * k];
}

export class Air {
  constructor() { Object.assign(this, { tip: V(), rate: V(), on: 0, long: 0, turn: 0, was: null, t: 0, trail: V(), hang: 0 }); }
  stop() { this.tip.set(0, 0, 0); this.rate.set(0, 0, 0); this.on = this.long = this.hang = 0; this.was = null; }
  // Lean of the whole body, as a sideways vector: its length is the angle.
  step(dt, player, rope, busy) {
    const v = player.v, up = !player.ground && !busy && player.walk.dive <= 0, to = V(); this.t += dt; const a = this.was && dt > 0 ? V((v[0] - this.was[0]) / dt, 0, (v[2] - this.was[2]) / dt).clampLength(0, 14) : V(); this.was = [v[0], 0, v[2]];
    const taut = rope?.at && rope.taut && up; if (taut) { const d = rope.pull; to.set(d.x, 0, d.z).multiplyScalar(Math.min(1, 0.95)); if (d.y < 0.35) to.multiplyScalar(0.8); } else if (up) { const s = Math.hypot(v[0], v[2]); to.copy(a).multiplyScalar(0.034); if (s > 1) to.addScaledVector(V(v[0] / s, 0, v[2] / s), clamp(v[1] * 0.022, -0.13, 0.08) * smoothstep(s, 1, 6)); } to.clampLength(0, taut ? 0.85 : 0.32);
    this.on = damp(this.on, up ? 1 : 0, up ? 7 : 12, dt); const k = taut ? 60 : 46; this.rate.addScaledVector(to.sub(this.tip), k * dt).multiplyScalar(Math.exp(-dt * 11)); this.tip.addScaledVector(this.rate, dt); this.trail.lerp(taut ? V(-v[0], 0, -v[2]).multiplyScalar(0.05).clampLength(0, 0.6) : V(), 1 - Math.exp(-dt * 6)); this.hang = damp(this.hang, taut ? 1 : 0, taut ? 6 : 9, dt); this.long = damp(this.long, up && !taut && v[1] < -7.5 ? 1 : 0, up ? 4 : 14, dt);
  }
  // Seen from outside only: through her own eyes the picture tips a little instead (main.js).
  over(body) {
    const l = this.tip.length() * this.on, legs = this.trail.length(); if (l < 0.004 && legs < 0.01 && this.long < 0.02 && this.hang < 0.01) return; const hips = body.B('Hips'); if (l > 0.004) { const mid = wp(body.B('Spine1')), at = wp(hips), q = Q().setFromAxisAngle(Y.clone().cross(this.tip).normalize(), l); at.sub(mid).applyQuaternion(q).add(mid); setWorld(hips, q.multiply(wq(hips))); hips.position.copy(hips.parent.worldToLocal(at)); hips.updateMatrixWorld(true); }
    if (this.hang > 0.01) { // on the rope nobody runs: the legs hang, trail behind the swing, one knee more bent than the other
      const f = V(0, 0, 1).applyQuaternion(wq(hips).multiply(body.rest.Hips.q.clone().invert())).setY(0).normalize(), yaw = turnY(Math.atan2(f.x, f.z)), out = V(f.z, 0, -f.x), tall = body.stand;
      ['Left', 'Right'].forEach((s, k) => { const g = wp(body.B(s + 'UpLeg')).add(V(0, -tall * (k ? 0.74 : 0.84), 0)).addScaledVector(this.trail, k ? 0.95 : 0.7).addScaledVector(f, (k ? -0.16 : 0.03) + 0.03 * Math.sin(this.t * 2.1 + k * 2)).addScaledVector(out, k ? -0.02 : 0.02); leg(body, s, g, yaw.clone().multiply(turnX(k ? 0.95 : 0.7)).multiply(body.rest[s + 'Foot'].q), f.clone().addScaledVector(out, k ? -0.15 : 0.15), this.hang); });
    } else if (legs > 0.01 || this.long > 0.02) { const side = V(1, 0, 0).applyQuaternion(wq(hips).multiply(body.rest.Hips.q.clone().invert())), axis = Y.clone().cross(this.trail).normalize().negate(); ['Left', 'Right'].forEach((s, k) => { const b = body.B(s + 'UpLeg'); if (legs > 0.01) setWorld(b, Q().setFromAxisAngle(axis, legs * (k ? 1 : 0.7)).multiply(wq(b))); if (this.long > 0.02) setWorld(b, Q().setFromAxisAngle(side, 0.42 * this.long * Math.sin(this.t * 7.5 + k * Math.PI)).multiply(wq(b))); }); }
  }
  hands(body, free) {
    const w = this.long * (free ? 0.8 : 0); if (w < 0.03) return; const chest = wq(body.B('Spine2')).multiply(body.rest.Spine2.q.clone().invert()), left = V(1, 0, 0).applyQuaternion(chest), ahead = V(0, 0, 1).applyQuaternion(chest); for (const A of body.arm) { const s = A.k ? -1 : 1, t = this.t * 8 + A.k * 2.2, S = wp(A.up), d = left.clone().multiplyScalar(s * 0.85).addScaledVector(ahead, 0.5 * Math.cos(t)).add(V(0, 0.15 + 0.5 * Math.sin(t), 0)).normalize(); body.limb(A, S.clone().addScaledVector(d, (A.a + A.b) * 0.86), wq(A.hand), V(0, -1, 0).addScaledVector(ahead, -0.4), w); A.hand.updateMatrixWorld(true); }
  }
}
