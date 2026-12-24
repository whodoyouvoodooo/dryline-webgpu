// Weight in the movement: how crouching, sprinting, jumping and punching carry into the view and the gun.
// Ported from game-45 (follow.js, actor.js, by @justdontcallmezesty with Savi).
import * as THREE from 'three/webgpu';
const { damp, clamp } = THREE.MathUtils;

// The stock strike: drawn back, and out. Turns in radians, places in inches.
export const BUTT = [{ pitch: 0.1, yaw: -0.2, roll: -0.15, x: 1, y: -0.5, z: -3 }, { pitch: 0.2, yaw: 1.1, roll: 0.35, x: -2, y: 1, z: 6 }];
export class Feel {
  constructor() { this.tune = { crouch: 1, sprint: 1, jump: 1 }; this.wall = this.duress = 0; Object.assign(this, { knee: 0, rate: 0, fx: 0, flow: 0, bank: 0, drive: 0, surge: 0, plant: 0, foot: 0, head: 0, speed: 0, tuck: 0, vy: 0, lift: 0, jolt: 0, over: 0, rush: 0, low: false }); }

  // After the capsule has moved. `first`: seen through the eyes, where all of this is felt.
  step(dt, player, f, look, first, say) {
    const w = player.walk, up = player.ground && w.slide <= 0 && w.dive <= 0 && !w.floorPose, on = first ? 1 : 0;
    if (up && on && this.low !== !!player.duck) say('whoosh', 0.105, player.duck ? 0.7 : 0.94); this.low = !!player.duck;
    // The knees follow the switch between standing and crouching, not the recorded clip's changing head height.
    const to = up && player.duck ? 1 : 0, hz = (to ? 24 : 20) / (1 + 0.27 * on), n = Math.max(1, Math.ceil(dt * 150)), h = dt / n; let x = this.knee, v = this.rate;
    for (let i = 0; i < n; i++) { v += ((to - x) * hz * hz - v * hz * 1.55) * h; x += v * h; } this.knee = up ? x : 0; this.rate = up ? v : 0; this.fx = player.lowFX = up ? on * this.tune.crouch : 0;
    const [vx, , vz] = player.v, s = Math.sin(look.yaw), c = Math.cos(look.yaw), pace = f.run * Math.min(1, Math.hypot(vx, vz) / 6.6) * (1 - f.zoom), k = 1 - Math.exp(-dt * (pace > this.flow ? 11 : 21));
    this.surge = this.surge * Math.exp(-9 * dt) + Math.max(0, pace - this.flow) * k; this.flow += (pace - this.flow) * k; this.bank = damp(this.bank, (vx * c - vz * s) / 7, 10, dt); this.drive = damp(this.drive, (-vx * s - vz * c) / 7, 10, dt);
    this.plant *= Math.exp(-22 * dt); if (f.lastStep !== this.foot) { this.plant = 1; this.foot = f.lastStep; } const skim = w.glide * Math.min(1, player.pace / 9.5), air = w.phase === 'air' ? Math.sin(Math.PI * player.arc) : 0; this.air = damp(this.air || 0, air, 14, dt); this.skim = skim; this.rush = on * Math.max(this.flow, skim * 1.15, this.air * 0.6) * (1 - f.zoom) * this.tune.sprint; this.jolt *= Math.exp(-23 * dt);
    // The gun keeps its own momentum when the body leaves the ground or meets it again.
    const free = !w.dive && !w.floorPose; if (free && this.vy <= 0 && w.vy > 2) this.speed -= w.vy * 0.65; if (free && this.vy < -1 && player.ground) this.speed += Math.max(-6, this.vy * 0.85); this.vy = w.vy;
    const m = Math.max(1, Math.ceil(dt * 160)), q = dt / m; for (let i = 0; i < m; i++) { this.speed -= (this.head * 570 + this.speed * 32) * q; this.head += this.speed * q; }
    this.tuck = damp(this.tuck, free && !player.ground ? 1 : 0, player.ground ? 19 : 12, dt); this.amount = on * this.tune.jump * (1 - f.zoom) * (f.load > 0 || f.check > 0 ? 0.25 : 1);
  }

  // The eyes keep a little of the gait, but not each deep bend of a crouched knee. `rel`: eyes from the feet.
  eye(at, rel, player, zoom) {
    const k = Math.min(1, this.fx) * Math.min(1, Math.max(player.walk.low, this.knee) * 2.8); at.y += (1.59 - 0.535 * this.knee - rel.y) * k * 0.94 + this.head * this.amount * (1 - 0.62 * zoom); at.x -= rel.x * 0.38 * k; at.z -= rel.z * 0.38 * k;
  }

  // On top of the framing's pose. Returns how far the left hand has let go of the gun.
  gun(p, dt, { f, fists, pistol, pair, first, ready, live, wall }) {
    // Too close to a wall for the barrel: the gun comes back and the muzzle goes up. Rounds close by make the hands less steady.
    this.wall = damp(this.wall, live ? wall : 0, wall > this.wall ? 13 : 9, dt); this.duress = Math.max(0, this.duress - dt * 0.55); this.quake = Math.max(0, (this.quake || 0) - dt * 1.9); const wl = this.wall * (1 - 0.75 * f.zoom) * (f.load > 0 || f.check > 0 ? 0.3 : 1) * (1 - this.lift);
    if (wl > 0.001) { if (!first) { p.z -= 3.4 * wl; p.pitch += 0.2 * wl; } p.z -= 6.2 * wl; p.y -= 1.6 * wl; p.pitch += 0.82 * wl; p.roll -= 0.16 * wl; } if (this.duress > 0.01) { const n = performance.now() * 0.001, a = this.duress * (1 - f.zoom); p.x += 0.12 * a * Math.sin(n * 23); p.y += 0.1 * a * Math.sin(n * 29 + 1); p.roll += 0.012 * a * Math.sin(n * 19 + 2); }
    const idle = live && p.clip === 'idle', to = idle ? f.run * (1 - f.zoom) * (f.high || 0) : 0; this.lift = damp(this.lift, to, to > this.lift ? 15 : 33, dt); const h = this.lift * this.lift * (3 - 2 * this.lift), beat = Math.sin(f.phase), bounce = Math.cos(2 * f.phase);
    if (idle && !first) { const r = ready * (1 - f.zoom) * (1 - h) * (1 - Math.min(1, f.heat * 4)); p.pitch -= r * (0.19 + 0.16 * f.run); p.y -= r * 1.04; p.yaw += r * 0.14; p.roll -= r * 0.13; }
    if (h > 0.001) { // tactical sprint: muzzle up, receiver turned to the eyes, turning just ahead of the rear grip
      const go = (k, v) => (p[k] += (v - p[k]) * h), arc = Math.sin(f.phase - 0.73), a = this.rush * h, kick = this.surge; go('pitch', (pistol ? 1.05 : 1.23) + 0.05 * beat + 0.03 * bounce); go('roll', 0.31 + 0.038 * beat); go('yaw', -0.31 + 0.045 * beat); go('x', (pistol ? 5.45 : 3.52) + 0.32 * beat); go('y', (pistol ? -4.9 : -2.72) + 0.51 * bounce + 0.36 * beat); go('z', (pistol ? 1 : 3.3) + 0.35 * beat);
      p.roll += a * (0.078 * arc - 0.105 * this.bank + 0.14 * kick); p.pitch += a * (0.043 * arc - 0.052 * this.plant + 0.1 * kick); p.yaw += a * (0.044 * arc + 0.07 * this.bank); p.x += a * (0.48 * arc - 0.56 * this.bank); p.y += a * (0.31 * Math.sin(2 * f.phase) - 0.36 * this.plant - 0.82 * kick); p.z += a * (0.55 * arc + 0.92 * kick);
    }
    if (idle && this.fx) { const hip = this.fx * (1 - f.zoom) ** 2 * (1 - h), a = this.knee * hip, b = this.rate * 0.125 * hip; p.x -= 0.51 * a + 0.31 * b; p.z += 0.83 * a + 0.48 * b; p.y += 0.22 * a + 0.49 * b; p.roll += 0.045 * a + 0.091 * b; p.pitch -= 0.019 * a + 0.042 * b; }
    // In third person the rifle is carried close, elbow bent, against the shoulder it came from.
    if (!first && h > 0.001) { p.z -= h * (pistol ? 3.5 : 7.5); p.y -= h * (pistol ? 1.5 : 3.6); p.x += h * 2.2; p.pitch -= h * (0.12 + 0.08 * beat); } else p.x += h * 0.9;
    // Sliding cants the gun over and lets it chatter; a dive throws both arms out ahead.
    const sk = this.skim * (1 - f.zoom) ** 2, fl = (this.air || 0) * (1 - f.zoom) ** 2, buzz = Math.sin(performance.now() * 0.061) * sk; p.roll -= 0.3 * sk; p.x -= 1.1 * sk; p.y -= 0.55 * sk - 0.05 * buzz; p.z -= 0.9 * sk; p.yaw += 0.05 * sk; p.pitch += 0.05 * sk + 0.004 * buzz; p.z += 2.3 * fl; p.y -= 0.5 * fl; p.roll -= 0.24 * fl; p.pitch += 0.07 * fl;
    const t = this.tuck * this.amount, lag = this.head * this.amount; p.roll -= t * (0.19 - 0.11 * h); p.x -= t * (0.52 - 0.29 * h); p.z += t * (0.68 - 0.46 * h); p.y += lag * 5 + t * (0.39 - 0.6 * h); p.pitch += lag * 0.56 + t * (0.078 - 0.13 * h);
    if (fists.kind === 'butt' && fists.guard > 0) { // the stock comes round: muzzle back over the left shoulder, then the butt goes out and across, and home
      const t = fists.t, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, a = ease(t / 0.1) * (1 - ease((t - 0.1) / 0.09)), b = ease((t - 0.08) / 0.11) * (1 - ease((t - 0.27) / 0.33)); this.butt = b;
const [w, o] = BUTT; for (const k in w) p[k] += w[k] * a + o[k] * b; return 0;
    }
    const g = fists.guard; p.x += g * 3; p.y -= g * 4 + fists.jab * 2; p.pitch -= g * 0.26; p.roll += g * 0.21; return pair ? 0 : Math.min(1, h * 1.45);
  }

  // What the head does: turn, position along the view, and lens.
  view(f, fists) {
    const r = this.rush, swing = Math.sin(f.phase - 0.42), kick = fists.kind === 'kick' && fists.t < fists.blow.all ? Math.sin(Math.PI * Math.min(1, fists.t / fists.blow.all)) : 0;
    const n = performance.now() * 0.001, q = 0.016 * (this.quake || 0) ** 2; return { pitch: this.jolt - 0.13 * kick + q * Math.sin(n * 71), roll: 0.05 * kick + q * 1.3 * Math.sin(n * 53 + 1) + (fists.cross ? -1 : 1) * (0.036 * fists.jab - 0.016 * fists.coil) - this.fx * (1 - f.zoom) * (0.0016 * this.rate + 0.021 * this.bank * this.knee) + r * (-0.042 * this.bank + 0.009 * swing - 0.023 * this.surge),
      ahead: 0.044 * fists.jab - 0.015 * fists.coil, up: r * (0.009 * Math.sin(f.phase * 2 - 0.85) - 0.012 * this.plant - 0.047 * this.surge), side: r * 0.013 * swing, wide: r * (0.045 + 0.09 * this.surge + 0.03 * (f.high || 0) + 0.03 * this.skim) };
  }
}
