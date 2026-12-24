// Balancing: on anything narrow with a drop on both sides (parapets, the tops of walls and signs, pipes, planks on edge) she keeps to the middle,
// one foot before the other, arms out, leaning against every wobble. The wobble is a pendulum: speed, turns and landings push it, she steadies it.
// Pushed too far she slips, and catches the edge (climb.js). Keys across the beam for a moment, or a jump, take her off it.
import * as THREE from 'three/webgpu';
import { V, Q, basis, wq, wp, setWorld } from './body.js';
import { leg } from './climb.js';
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils, WIDE = 0.72, LONG = 1.1, DROP = 0.38;

export class Balance {
  constructor(tricks) { Object.assign(this, { tricks, beam: null, on: 0, lean: 0, rate: 0, off: 0, rest: 0, t: 0, axis: [0, 1], turned: 0, count: 0 }); }
  stop() { this.beam = this.under = null; this.on = this.lean = this.rate = this.off = this.rest = 0; }

  // The narrow thing under her feet: its middle, its width and which way it runs; or null.
  find(player, want) {
    const p = player.p; let best = null, score = -1; for (const b of player.boxes) {
      if (Math.abs(b.max[1] - p[1]) > 0.035 || p[0] < b.min[0] - 0.2 || p[0] > b.max[0] + 0.2 || p[2] < b.min[2] - 0.2 || p[2] > b.max[2] + 0.2) continue; const w = b.max[0] - b.min[0], l = b.max[2] - b.min[2], i = w < l ? 0 : 2, wide = Math.min(w, l), long = Math.max(w, l); if (wide > WIDE || long < LONG) { if (wide > WIDE && p[0] > b.min[0] && p[0] < b.max[0] && p[2] > b.min[2] && p[2] < b.max[2]) return null; continue; }
      const mid = (b.min[i] + b.max[i]) / 2, drop = [-1, 1].map((s) => { const q = [p[0], p[2]]; q[i / 2] = mid + s * (wide / 2 + 0.34); return p[1] - player.floorAt(q[0], q[1], p[1] + 0.33); }); if (Math.min(...drop) < DROP) continue;
      const axis = i ? [1, 0] : [0, 1], f = Math.abs(axis[0] * want[0] + axis[1] * want[1]) + (b === this.beam?.b ? 0.3 : 0); if (f > score) { score = f; best = { b, i, j: 2 - i, mid, wide, axis, drop }; } // where two meet, the one she is turning into
    } return best;
  }

  // The speeds the keys ask for, turned into speeds along the beam. Called on the ground, before they are applied.
  steer(dt, player, x, z, k) {
    this.under = null; this.t += dt; this.rest -= dt; const on = this.tricks.enabled && player.ground && player.walk.slide <= 0 && player.walk.dive <= 0 && this.rest <= 0, n = Math.hypot(x, z), want = n > 0.1 ? [x / n, z / n] : this.axis, was = this.beam, B = (this.beam = on ? this.find(player, want) : null); if (!B) { this.off = 0; return [x, z]; }
    const { p, v } = player, [ax, az] = B.axis, along = x * ax + z * az, across = B.i ? z : x; this.axis = B.axis;
    if (!was) { this.count++; const hit = B.i ? v[2] : v[0], down = this.down ?? 0; this.rate += clamp(hit * 0.3 + (Math.random() < 0.5 ? -1 : 1) * down * 0.09, -3.4, 3.4); if (Math.abs(hit) > 4.6) { this.slip = Math.sign(hit); this.lean = this.slip * 0.5; this.down = 0; return B.i ? [along, z] : [x, along]; } } this.down = 0;
    if (Math.abs(across) > Math.abs(along) * 1.5 && n > 1) { this.off += dt; if (this.off > 0.24) { this.rest = 0.5; this.beam = null; this.rate = 0; return [x, z]; } } else this.off = Math.max(0, this.off - dt * 2); // she means to step off
    const go = Math.abs(along), top = lerp(4.4, 7.4, smoothstep(B.wide, 0.12, 0.6)) * (n > 7 ? 1.25 : 1), off = p[B.i] - B.mid, kick = (k.yaw - (this.yaw ?? k.yaw)); this.yaw = k.yaw;
    const a = Math.sign(along) * Math.min(go > 0.3 ? Math.max(go, n * 0.8) : 0, top), c = clamp(-off * 8, -2.4, 2.4) + (this.off > 0 ? Math.sign(across) * 0.4 : 0), speed = Math.abs(a), low = player.walk.low;
    // the pendulum: sums of slow sines for her own unrest, stronger on narrow things and at speed, less when she crouches
    const t = this.t, noise = (Math.sin(t * 2.3) + Math.sin(t * 3.7 + 1) + 0.7 * Math.sin(t * 6.1 + 2)) * (0.55 + 0.3 * speed) * lerp(1.35, 0.55, smoothstep(B.wide, 0.12, 0.6)) * (1 - 0.55 * low); this.rate += (noise - this.lean * 24 - this.rate * 3.1) * dt + clamp(kick, -0.3, 0.3) * 0.25; this.lean += this.rate * dt;
    if (Math.abs(this.lean) > 0.62) { this.slip = Math.sign(this.lean); this.lean = Math.sign(this.lean) * 0.62; } else this.slip = 0;
    return B.i ? [a, c] : [c, a];
  }
  // Too far over: down she goes, but her hands find the edge.
  fell(player, say) { if (!this.slip || !this.beam) return false; const { i, b } = this.beam, d = i ? [0, this.slip] : [this.slip, 0]; this.slip = 0; if (!this.tricks.climb.lower(player, d, b.max[1], say, 0.42)) { this.lean *= 0.5; this.rate = 0; return false; } this.beam = null; this.rate = 0; this.tricks.told('slip', 'slipped off', 0); say('whoosh', 0.3, 0.9); return true; }

  // Falling towards something narrow, and nearly right: the last bit is given to her.
  guide(dt, player) {
    const { p, v } = player; this.down = -v[1]; this.under = null; if (v[1] > 1 || !this.tricks.enabled) return; let best = 0.55, go = null; for (const b of player.boxes) {
      const top = b.max[1], h = p[1] - top; if (h < -0.02 || h > 6) continue; const w = b.max[0] - b.min[0], l = b.max[2] - b.min[2], i = w < l ? 0 : 2, j = 2 - i, wide = Math.min(w, l); if (wide > WIDE || Math.max(w, l) < LONG) continue; const t = (v[1] + Math.sqrt(v[1] * v[1] + 33.2 * h)) / 16.6; if (t > 0.6) continue; const a = p[j] + v[j] * t; if (a < b.min[j] - 0.1 || a > b.max[j] + 0.1) continue;
      const miss = (b.min[i] + b.max[i]) / 2 - (p[i] + v[i] * t), d = Math.abs(miss); if (d < best && player.floorAt(...(i ? [a, b.min[2] + wide / 2] : [b.min[0] + wide / 2, a]), top + 0.05) >= top - 0.01) { best = d; go = [i, miss / Math.max(t, 0.08)]; this.under = top; } } if (go) v[go[0]] += clamp(go[1], -7 * dt, 7 * dt);
  }

  // The body: feet on the middle line, hips over them, back against the lean.
  over(body, player, dt, look) {
    const B = this.beam, free = 1 - smoothstep(player.walk.floorPose, 0, 0.2); this.on = damp(this.on, B && !this.tricks.act && !this.tricks.live ? 1 : 0, B ? 9 : 14, dt); if (!B && !this.on) return; if (B) this.last = B; if (this.on < 0.01) { this.on = 0; if (!B) this.lean = this.rate = 0; return; } if (!B) this.lean = damp(this.lean, 0, 6, dt);
    const { i, mid, wide, axis } = this.last, w = this.on * free, hips = body.B('Hips'), along = V(axis[0], 0, axis[1]), side = i ? 'z' : 'x', p = player.p, speed = Math.hypot(player.v[0], player.v[2]), sign = i ? 1 : -1, bend = (a) => Q().setFromAxisAngle(along, a * sign); // `sign`: a lean is positive towards +x or +z
    const feet = ['Left', 'Right'].map((s) => ({ s, at: wp(body.B(s + 'Foot')), q: wq(body.B(s + 'Foot')), knee: wp(body.B(s + 'Leg')), hip: wp(body.B(s + 'UpLeg')) })), at = wp(hips), fwd = V(-Math.sin(look.yaw), 0, -Math.cos(look.yaw)), slow = 1 - smoothstep(speed, 0.5, 2.2); if (this.beam) this.near = p[i] - mid;
    // at rest side by side is too wide: one goes before the other
    const face = fwd.dot(along), gap = feet[0].at.clone().sub(feet[1].at).dot(along), square = Math.abs(face), need = 0.26 * square; if (slow > 0 && Math.abs(gap) < need) { const more = ((need - Math.abs(gap)) / 2) * slow * (gap < 0 ? -1 : 1); feet[0].at.addScaledVector(along, more); feet[1].at.addScaledVector(along, -more); }
    const room = Math.max(0, wide / 2 - 0.05); feet.forEach((f) => { const now = f.at[side], keep = clamp((now - mid) * lerp(0.42, 0.12, square), -room, room); f.at[side] = lerp(now, mid + keep, w);
      // beside the beam there is no floor to hold a foot up: neither heel nor toe goes below the top
      const R = body.rest, foot = R[f.s + 'Foot'], toe = R[f.s + 'ToeBase'], down = toe.p.clone().sub(foot.p).applyQuaternion(f.q.clone().multiply(foot.q.clone().invert())).y; f.at.y = Math.max(f.at.y, lerp(f.at.y, p[1] + Math.max(foot.p.y, toe.p.y - down), w)); });
    const sink = 0.035 + 0.05 * Math.min(1, Math.abs(this.lean) * 3) + 0.02 * slow; at[side] = lerp(at[side], mid - this.lean * 0.2 + (feet[0].at[side] + feet[1].at[side] - 2 * mid) * 0.2, w * 0.9); at.y -= sink * w; hips.position.copy(hips.parent.worldToLocal(at)); setWorld(hips, bend(this.lean * 0.45 * w).multiply(wq(hips)));
    for (const [n, a] of [['Spine', -0.4], ['Spine1', -0.45], ['Spine2', -0.3], ['Neck', 0.35], ['Head', 0.35]]) { const b = body.B(n); setWorld(b, bend(this.lean * a * w).multiply(wq(b))); }
    for (const f of feet) { const hint = f.knee.clone().sub(f.hip.clone().add(f.at).multiplyScalar(0.5)); hint[side] *= 0.3; hint.addScaledVector(V(0, 0, 1).applyQuaternion(f.q.clone().multiply(body.rest[f.s + 'Foot'].q.clone().invert())), 0.25); leg(body, f.s, f.at, f.q, hint, w); }
  }
  // Arms out like a pole, the one on the falling side up. Only when they are free.
  hands(body, free) {
    this.arms = (this.arms ?? 0) + ((free ? 1 : 0) - (this.arms ?? 0)) * 0.15; const w0 = this.on * this.arms; if (w0 < 0.02 || !this.last) return; const { i } = this.last, chest = wq(body.B('Spine2')).multiply(body.rest.Spine2.q.clone().invert()), left = V(1, 0, 0).applyQuaternion(chest).setY(0).normalize(), ahead = V(0, 0, 1).applyQuaternion(chest).setY(0).normalize(), across = left[i ? 'z' : 'x'];
    const much = clamp(0.5 + Math.abs(this.lean) * 2.2, 0, 1); for (const A of body.arm) { const s = A.k ? -1 : 1, S = wp(A.up), up = clamp(this.lean * across * s * 2.4 + 0.03 * Math.sin(this.t * 2.6 + A.k * 1.7) - 0.16, -0.75, 0.8), d = left.clone().multiplyScalar(s).addScaledVector(ahead, 0.16 + 0.06 * Math.sin(this.t * 1.9 + A.k)).add(V(0, up, 0)).normalize(), goal = S.clone().addScaledVector(d, (A.a + A.b) * 0.92), w = w0 * lerp(0.72, 1, much);
      const q = basis(d.clone().add(V(0, 0.12, 0)), ahead.clone().negate()).multiply(A.frame.clone().invert()).multiply(body.rest[A.s + 'Hand'].q); body.limb(A, goal, q, V(0, -0.8, 0).addScaledVector(ahead, -0.6), w); A.curl.forEach((js, n) => js.forEach(({ b, l, axis }, m) => b.quaternion.slerp(l.clone().multiply(Q().setFromAxisAngle(axis, (n === 4 ? 0.05 : [0.08, 0.16, 0.12][m]) + 0.05 * n)), w))); A.hand.updateMatrixWorld(true); }
  }
}
