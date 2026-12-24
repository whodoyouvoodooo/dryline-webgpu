// Bare hands: the guard, the knuckle crack on putting the gun away, and jab, cross and hook. With a gun in hand only the left arm strikes.
// Ported from game-45 (pack/kin.js `jab`, follow.js, by @justdontcallmezesty with Savi).
import * as THREE from 'three/webgpu';
import { V, Q, X, turnY, turnX, clamp, swing, basis, wq, wp, setWorld } from './body.js';
import { strikePose } from './strikes.js';
import { BLOWS } from './melee.js';
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, damp = THREE.MathUtils.damp;
// The closed fist in palm space: x to the knuckles, y into the palm, z from index to little finger.
const FIST = [[[0.045, 1, 0.102], [-1, 0.105, 0.04], [-0.58, -0.815, 0.02]], [[0.02, 1, 0.032], [-1, 0.15, 0.008], [-0.55, -0.835, 0]], [[-0.03, 1, -0.053], [-1, 0.12, -0.04], [-0.54, -0.84, -0.03]], [[-0.065, 1, -0.079], [-1, 0.08, -0.08], [-0.42, -0.9, -0.06]], [[0.618, 0.79, -0.048], [0.61, 0.56, 0.56], [0.24, -0.08, 0.97]]];

export class Fists {
  constructor() { Object.assign(this, { t: 1, crack: 2, combo: -1, round: 0, kind: 'jab', cross: false, was: false, guard: 0, jab: 0, coil: 0, retract: 0, up: 0, keen: 0, stop: 0, own: 0 }); }
  get blow() { return BLOWS[this.kind]; }
  // The clock of the punches. `free`: no gun. Calls `land` once, when the fist gets there.
  // Four blows make a round: jab, cross (then a hook, then a hard right from behind the shoulder), a lunging left, and a kick or an uppercut. `long`: a long gun, whose stock strikes.
  // Pressed a little early still counts. `start` is told which blow begins.
  step(dt, { swing: key, free, live, busy, long, stand = true }, say, land, start = () => {}) {
    if (key) this.keen = 0.28; else this.keen -= dt; const b0 = this.blow; if ((this.stop -= dt) > 0) dt = 0; // time stands still for an instant when it lands
    let go = this.keen > 0 && this.t >= b0.all * (free ? 0.74 : 0.86) && !busy;
    if (go) { this.combo = free && this.t < 1.25 ? (this.combo + 1) % 4 : 0; if (!this.combo) this.round++; this.kind = free ? ['jab', ['smash', 'cross', 'hook'][this.round % 3], 'lunge', stand && this.round % 2 ? 'kick' : 'upper'][this.combo] : long ? 'butt' : 'jab'; this.cross = ['cross', 'hook', 'smash', 'upper'].includes(this.kind); this.t = 0; this.keen = 0; say('whoosh', 0.45, { kick: 0.95, butt: 1.05, lunge: 1.2, smash: 1.02, upper: 1.12 }[this.kind] ?? 1.38); start(this.kind); }
    if (free && !this.was) { this.crack = 0; if (!key) { this.t = 2; this.combo = -1; this.cross = false; } } this.was = free; if (!free || go) this.crack = 2;
    if (this.crack < 0.428 && this.crack + dt >= 0.428) say('crack', 0.63); this.crack = Math.min(2, this.crack + dt); if (!live) this.t = Math.max(this.t, 1);
    const { hit: at, all } = this.blow, hit = this.t < at && this.t + dt >= at; this.t += dt; const t = this.clock = this.t < at ? (this.t / at) * 0.16 : 0.16 + ((this.t - at) / (all - at)) * 0.32; // the curves below were drawn for a blow that lands at 0.16 s
    this.guard = ease(t / 0.089) * (1 - ease((t - 0.31) / 0.17)); this.jab = ease((t - 0.054) / 0.106) * (1 - ease((t - 0.207) / 0.155)); this.coil = ease(t / 0.058) * (1 - ease((t - 0.058) / 0.078)); this.retract = ease((t - 0.195) / 0.089) * (1 - ease((t - 0.284) / 0.161));
    if (this.kind === 'kick') this.jab = this.coil = this.retract = 0; if (hit) land();
  }

  // Both arms, over whatever they were doing. `raised`: the fists are up.
  pose(b, player, look, raised, free, dt, beat, rushing) {
    this.up = damp(this.up, raised ? 1 : 0, 14, dt); if (this.up < 0.002 && this.guard < 0.002) return;
    const view = turnY(look.yaw).multiply(turnX(look.pitch)), eye = V().setFromMatrixPosition(b.eye), ahead = V(0, 0, -1).applyQuaternion(view), pace = Math.min(1, Math.hypot(player.v[0], player.v[2]) / 5), ct = raised ? this.crack : 2, r = (x, y) => ease((ct - x) / (y - x));
    const clasp = r(0.035, 0.322) * (1 - r(0.72, 1.04)), press = r(0.31, 0.455) * (1 - r(0.59, 0.755)), snap = r(0.42, 0.456) * (1 - r(0.456, 0.53)) + 0.66 * r(0.505, 0.54) * (1 - r(0.54, 0.62)), lock = r(0.065, 0.295) * (1 - r(0.755, 1.02));
    const kick = this.kind === 'kick' && this.guard > 0, take = kick || this.kind === 'butt' ? null : strikePose(this.cross ? 1 : this.kind === 'lunge' ? 2 : 0, this.clock ?? 1), hook = this.kind === 'hook' && take && free, rise = this.kind === 'upper' && take && free, big = this.kind === 'smash' && take && free, sweep = hook ? ease((this.clock - 0.043) / 0.15) * (1 - ease((this.clock - 0.218) / 0.169)) : 0;
    const ready = free ? (1 - clasp) * (1 - this.guard) : 0, run = ready * rushing, drive = take ? clamp(take[4], -0.27, 1.1) * this.guard : 0;
    if (free && take) { const neck = b.B('Neck'), held = wq(neck), chest = b.B('Spine2'); setWorld(chest, turnY((this.cross ? 1 : -1) * (hook ? 0.42 : big ? 0.4 : 0.25) * drive).multiply(wq(chest))); setWorld(neck, held); } // the head stays on the target
    let seam = 0.278 + 0.024 * press - 0.006 * snap; const height = -0.104 + 0.033 * press - 0.009 * snap;
    if (clasp) for (const A of b.arm) { // both shoulders roll forward, and the shorter reach counts for both
      const l = wp(A.up).sub(wp(A.sh)); setWorld(A.sh, swing(l, l.clone().addScaledVector(ahead, clasp * (A.k ? 0.132 : 0.078))).multiply(wq(A.sh)));
      const o = wp(A.up).sub(eye).applyQuaternion(view.clone().invert()), dy = height - 0.012 - 0.014 * press - o.y, dx = (A.k ? 0.091 : -0.091) - o.x; seam = Math.min(seam, Math.sqrt(Math.max(0.04, ((A.a + A.b) * 0.988) ** 2 - dy * dy - dx * dx)) - o.z + 0.004 + 0.009 * press);
    }
    for (const A of b.arm) {
      const whole = Math.max(this.up, !free && (A.k || this.kind === 'butt') ? 0 : this.guard), w = whole * (1 - this.own * (1 - clasp)); if (whole < 0.002) continue; // `own`: how much of the arms the recorded strikes have
      const s = A.k ? 1 : -1, lead = !!A.k === this.cross, d = lead && take ? 0.43 * take[0] + 0.57 * this.jab : 0, coil = lead ? this.coil : 0, cover = free && !lead ? this.jab : 0, back = lead ? this.retract : 0;
      const l = wp(A.up).sub(wp(A.sh)); setWorld(A.sh, Q().slerp(swing(l, l.clone().addScaledVector(ahead, 0.073 * d + 0.034 * (lead ? drive : 0) - 0.021 * coil - 0.029 * cover)), w).multiply(wq(A.sh)));
      // The guard breathes, the arms oppose each stride, and they sink a little at a run.
      const step = s * Math.sin(beat - 0.32), bob = 0.005 * Math.sin(b.t * 2.55 + 0.45 * A.k) + pace * (0.009 * step + 0.006 * Math.sin(2 * beat)), S = wp(A.up), arc = 4 * d * (1 - d);
      const to = V(s * (0.149 + 0.012 * coil + 0.009 * pace - 0.016 * cover), -0.097 + bob + 0.009 * A.k - 0.014 * coil + 0.036 * cover, -0.284 + 0.012 * A.k + 0.03 * coil + 0.017 * cover).lerp(V(-s * 0.009, 0.038, A.k ? -0.59 : -0.56), d);
      if (take && lead) { to.x += s * (0.68 * take[1] + 0.009 * back); to.y += 0.65 * take[2]; } to.y += 0.014 * arc - 0.035 * back; to.z += 0.013 * back; // home again below the line it went out on
      if (kick) { const g = this.guard; to.x += s * 0.03 * g; to.y -= (A.k ? 0.13 : 0.02) * g; to.z += (A.k ? 0.12 : -0.05) * g; } // the arms balance the leg
      to.x += ready * (0.008 * Math.sin(b.t * 1.7) + 0.009 * pace * Math.sin(beat)) + 0.019 * s * run; to.z += 0.026 * step * pace * ready + 0.068 * step * run; to.y += run * (-0.052 - 0.028 * step) - 0.013 * ready + 0.017 * s * ready;
      if (hook && lead) { to.x += 0.078 * this.coil + 0.078 * arc - 0.086 * sweep; to.y += 0.018 * arc - 0.022 * this.coil; to.z += 0.132 * d; }
      if (big && lead) { to.x += s * 0.07 * this.coil; to.y += 0.07 * this.coil + 0.05 * arc - 0.03 * d; to.z += 0.09 * this.coil - 0.03 * d; } // drawn back past the ear, then over the top
      if (rise && lead) { to.x += 0.02 * arc; to.y += -0.11 * this.coil - 0.15 * arc - 0.1 * d * d; to.z += 0.04 * this.coil + 0.06 * d; } // dips, and comes up under the chin
      if (clasp) to.lerp(V(s * 0.091, height - 0.009 - 0.014 * press, -seam + 0.005 + 0.009 * press), clasp);
      const dir = to.applyQuaternion(view).add(eye).sub(S), D = clamp(dir.length(), Math.abs(A.a - A.b) + 0.03, (A.a + A.b) * 0.994); dir.normalize();
      const pole = V(s * (take && lead ? 0.31 + clamp(take[3] * 3, -0.15, 0.9) * this.guard : 0.37), -1, 0.16).applyQuaternion(view); if (hook && lead) pole.lerp(V(1, -0.12, 0.23).applyQuaternion(view), clamp(sweep + 0.64 * this.coil, 0, 1)); if (clasp) pole.lerp(V(s, -0.07, 0.33).applyQuaternion(view), clasp);
      pole.addScaledVector(dir, -pole.dot(dir)).normalize(); const x = (A.a * A.a - A.b * A.b + D * D) / (2 * D), elbow = S.clone().addScaledVector(dir, x).addScaledVector(pole, Math.sqrt(Math.max(0, A.a * A.a - x * x))), wrist = S.clone().addScaledVector(dir, D), low = wrist.clone().sub(elbow).normalize();
      for (const [bone, end, goal] of [[A.up, A.fore, elbow], [A.fore, A.hand, wrist]]) { const q = wq(bone), o = wp(bone), g = swing(wp(end).sub(o), goal.clone().sub(o)).multiply(q); setWorld(bone, q.slerp(g, w)); }
      // The fist turns over as it goes out, and the wrist stays straight behind the first two knuckles.
      const roll = -0.24 + 1.75 * d + 0.21 * back + 0.08 * cover, turn = (f, a) => basis(f, a).multiply(A.frame.clone().invert()).multiply(b.rest[A.s + 'Hand'].q), palm = turn(low, V(s * Math.sin(roll), -Math.cos(roll), 0).applyQuaternion(view)); palm.premultiply(swing(V(-s * 0.08, 0, s * 0.013).applyQuaternion(palm), low));
      if (rise && lead) palm.slerp(turn(V(0, 0.92, -0.4).applyQuaternion(view), V(0, 0.35, 0.94).applyQuaternion(view)), clamp(d * 1.25 + 0.5 * this.coil, 0, 1)); // knuckles up, palm to her
      if (clasp) palm.slerp(turn(V(-s, 0.065 + 0.19 * press, -0.05 - 0.13 * press).applyQuaternion(view), V(0, -1, 0.04 + 0.23 * press).applyQuaternion(view)), lock);
      const e = palm.clone().multiply(wq(A.hand).invert()), k = low.dot(V(e.x, e.y, e.z)), tw = new THREE.Quaternion(low.x * k, low.y * k, low.z * k, e.w); if (tw.lengthSq() > 1e-6) { tw.normalize(); if (tw.w < 0) tw.set(-tw.x, -tw.y, -tw.z, -tw.w); setWorld(A.fore, Q().slerp(tw, 0.56 * w).multiply(wq(A.fore))); }
      setWorld(A.hand, wq(A.hand).slerp(palm, w));
      if (clasp > 0) { // both middle knuckles pinned to one seam, after the forearm has turned
        const pin = V(s * (0.013 - 0.002 * press + 0.001 * snap), height, -seam).applyQuaternion(view).add(eye).sub(wp(A.fingers[1][0])).multiplyScalar(clasp), goal = wp(A.hand).add(pin), ray = goal.clone().sub(S), L = clamp(ray.length(), Math.abs(A.a - A.b) + 0.03, (A.a + A.b) * 0.995); ray.normalize();
        const bend = wp(A.fore).sub(S); bend.addScaledVector(ray, -bend.dot(ray)).normalize(); const h = (A.a * A.a - A.b * A.b + L * L) / (2 * L), mid = S.clone().addScaledVector(ray, h).addScaledVector(bend, Math.sqrt(Math.max(0, A.a * A.a - h * h))), keep = wq(A.hand);
        setWorld(A.up, swing(wp(A.fore).sub(S), mid.sub(S)).multiply(wq(A.up))); setWorld(A.fore, swing(wp(A.hand).sub(wp(A.fore)), goal.sub(wp(A.fore))).multiply(wq(A.fore))); setWorld(A.hand, keep);
      }
      A.fist ??= A.curl.map((js, i) => { let up = Q(); return js.map(({ l }, j) => { const base = up.clone().multiply(l), q = swing(V(1).applyQuaternion(base), V(...FIST[i][j])).multiply(base), local = up.clone().invert().multiply(q); up = q; return local; }); });
      const shut = Math.min(1, whole * 1.8); A.curl.forEach((js, i) => js.forEach(({ b: bone, l }, j) => bone.quaternion.slerp(A.fist[i][j], shut).slerp(l, i === 4 ? 0 : 0.045 * run))); A.hand.updateMatrixWorld(true);
    }
  }
}
