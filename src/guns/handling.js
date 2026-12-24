import { kin, blade } from './tables.js';
// The weight of a gun in the hands. The spring layer is ported from notsrike's ViewModelMotion.ts (damped springs, sub-stepped);
// what drives it follows Infinity Ward's own account of Modern Warfare (2019): the head turns first and the gun follows,
// it never hangs still, and what the camera, the gun and the aim do on a shot are three different things.
// Purely visual, except that nothing here ever moves the aim.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export class Spring {
  constructor(k, ratio) { this.k = k; this.c = 2 * Math.sqrt(k) * ratio; this.x = this.v = 0; }
  kick(v) { this.v += v; }
  step(dt, to = 0) { const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n; for (let i = 0; i < n; i++) { this.v += (this.k * (to - this.x) - this.c * this.v) * h; this.x += this.v * h; } return this.x; }
  still() { this.x = this.v = 0; }
}
// 0 to 1 numbers that a gun repeats every time: its recoil can be learned
const seeded = (seed, n) => { let h = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(n + 1, 0xc2b2ae35)) >>> 0; h = Math.imul(h ^ (h >>> 15), 0x27d4eb2f) >>> 0; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

// weight: how slowly it follows. back: inches it travels on a shot. up, roll: radians. cam: how hard the head feels it.
const CLASS = {
  pistol: { weight: 0.62, back: 0.8, up: 0.02, roll: 0.03, cam: 0.8 }, smg: { weight: 0.8, back: 0.85, up: 0.014, roll: 0.03, cam: 0.6 }, rifle: { weight: 1, back: 1.15, up: 0.017, roll: 0.036, cam: 0.8 },
  marksman: { weight: 1.25, back: 1.9, up: 0.042, roll: 0.05, cam: 1.5 }, shotgun: { weight: 1.15, back: 2.3, up: 0.06, roll: 0.06, cam: 1.9 }, lmg: { weight: 1.6, back: 1, up: 0.011, roll: 0.026, cam: 0.8 }, launcher: { weight: 1.7, back: 2.4, up: 0.05, roll: 0.05, cam: 2 },
};
export const classOf = (id, i = kin(id)) => (blade(i) || i === 6 || i === 7 || (i >= 32 && i <= 43) ? 'pistol' : i === 3 || i === 4 || i === 5 || (i >= 25 && i <= 31) ? 'smg' : i === 8 || i === 9 || (i >= 44 && i <= 47) ? 'shotgun' : i === 10 || i === 11 || (i >= 48 && i <= 54) || i === 62 ? 'marksman' : i === 12 || i === 13 || (i >= 55 && i <= 61) ? 'lmg' : i === 14 || i >= 63 ? 'launcher' : 'rifle');

export class Handling {
  constructor(data) {
    this.data = data; this.t = 0; this.gun = -1; this.w = CLASS.rifle; this.shots = 0; this.regrip = 3; this.stepAt = 0; this.wasGround = true; this.vy = 0; this.sprint = 0;
    const s = (k, r) => new Spring(k, r);
    this.yaw = s(190, 0.62); this.pitch = s(210, 0.66); this.lean = s(120, 0.6);                       // following the view
    this.back = s(330, 0.6); this.rise = s(240, 0.5); this.side = s(210, 0.52); this.twist = s(200, 0.45);  // the shot, in the gun
    this.cp = s(260, 0.42); this.cy = s(230, 0.45); this.cr = s(190, 0.38);                             // the shot, in the head
    this.px = s(68, 0.7); this.py = s(120, 0.5); this.pr = s(75, 0.55); this.pp = s(110, 0.5);          // strides, strafing, landings
    this.cam = { pitch: 0, yaw: 0, roll: 0 }; this.out = { x: 0, y: 0, z: 0, roll: 0, pitch: 0, yaw: 0 };
  }

  equip(i) { this.gun = i; this.kind = classOf(i); this.w = CLASS[this.kind]; this.d = this.data[i] ?? {}; this.shots = 0; }

  // One shot, `burst` shots into the burst. `power` is the pack's own recoil for this gun.
  // The thumb pushes a lever: the gun gives a little.
  nudge() { this.twist.kick(0.7); this.py.kick(-2.4); }
  shot(power, zoom, burst, left) {
    const w = this.w, d = this.d, seed = (d.RecoilSeed ?? this.gun * 977 + 13) | 0, a = seeded(seed, burst) * 2 - 1, b = seeded(seed + 7, burst) * 2 - 1, big = this.kind === 'pistol' ? clamp(((d.RecoilKick ?? 1.5) / 1.5) ** 0.55, 0.85, 2) : 1 /* a .50 is not a 9 mm */, p = clamp(power * 42, 0.75, 1.5) * big, hip = 1 - zoom, first = burst < 2 ? 1.18 : 1, way = burst % 2 ? 1 : -1; this.shots++;
    this.back.kick(w.back * p * first * (1 - 0.3 * zoom) * 34);                                          // straight back, hard: the hands give before the shoulder does
    this.rise.kick(w.up * p * first * (1 - 0.72 * zoom) * 30); this.side.kick((a * 0.7 + way * 0.3) * 0.014 * p * (1 - 0.7 * zoom) * 28); this.twist.kick((b * 0.6 + way * 0.7) * w.roll * p * (1 - 0.35 * zoom) * 26 * (left ? -1 : 1));
    this.cp.kick(0.0062 * w.cam * p * first * 30 * (0.7 + 0.3 * hip)); this.cy.kick(a * 0.0034 * w.cam * p * 28); this.cr.kick((way * 0.75 + b * 0.5) * 0.0105 * w.cam * p * 26);
  }

  frame(dt, s) {
    this.t += dt; const { look, zoom, tired = 0, trigger: f, walk, player, clip, at } = s, t = this.t, w = this.w.weight, hip = 1 - zoom, o = this.out;
    // The view has turned by this much. The gun is told now and arrives a few frames later, and a little too far.
    if (this.ly !== undefined && dt > 0) { this.yaw.x -= Math.atan2(Math.sin(look.yaw - this.ly), Math.cos(look.yaw - this.ly)); this.pitch.x -= look.pitch - this.lp; this.lean.kick(clamp((look.yaw - this.ly) / dt, -9, 9) * 0.075); }
    this.ly = look.yaw; this.lp = look.pitch; const most = 0.13 / Math.sqrt(w);
    this.yaw.x = clamp(this.yaw.x, -most * 1.7, most * 1.7); this.pitch.x = clamp(this.pitch.x, -most * 1.2, most * 1.2);
    const slow = dt / Math.sqrt(w), ly = this.yaw.step(slow) * (1 - 0.86 * zoom), lp = this.pitch.step(slow) * (1 - 0.86 * zoom), lean = this.lean.step(slow);
    // Body movement: leaning into a strafe, trailing behind a start, each footfall, the landing.
    const v = player.v, c = Math.cos(look.yaw), n = Math.sin(look.yaw), right = v[0] * c - v[2] * n, ahead = -v[0] * n - v[2] * c;
    if (f.lastStep !== this.stepAt && f.move > 0.15) { this.stepAt = f.lastStep; this.foot = -(this.foot ?? 1); const k = f.move * (0.5 + 0.6 * f.run); this.py.kick(-5.5 * k); this.pr.kick(this.foot * 0.28 * k); this.pp.kick(-0.24 * k); }
    if (player.ground && !this.wasGround) { const k = clamp(-this.vy / 5, 0.2, 1.6); this.py.kick(-26 * k); this.pp.kick(-1.1 * k); this.pr.kick(0.5 * k); this.cp.kick(-0.13 * k); this.cr.kick(0.09 * k); }
    this.wasGround = player.ground; if (!player.ground) this.vy = walk.vy; const strafe = this.pr.step(dt, clamp(-right * 0.012, -0.075, 0.075)), sx = this.px.step(dt, clamp(-right * 0.1, -0.5, 0.5)), sy = this.py.step(dt), sp = this.pp.step(dt, clamp(-walk.vy * 0.012, -0.05, 0.07));
    // Never quite still: breath, pulse, small muscles, and every few seconds the grip settles.
    const calm = hip * (1 - 0.6 * f.move), wob = (a, b, e) => Math.sin(t * a) * 0.55 + Math.sin(t * b + 1.3) * 0.3 + Math.sin(t * e + 4.1) * 0.15;
    if ((this.regrip -= dt) < 0 && hip > 0.9 && f.load <= 0 && f.check <= 0) { this.regrip = 3.5 + 4 * seeded(this.gun, Math.floor(t)); const g = seeded(9, Math.floor(t * 3)) - 0.5; this.twist.kick(g * 0.42); this.py.kick(-1.6); this.side.kick(g * 0.2); }
    const back = this.back.step(dt), rise = this.rise.step(dt), side = this.side.step(dt), twist = this.twist.step(dt);
    o.x = sx * hip - ly * 9 * hip + wob(0.83, 1.9, 3.7) * 0.07 * calm; o.y = sy * hip * 0.3 + lp * 8 * hip + wob(1.55, 2.6, 5.1) * 0.06 * calm + rise * 3.2 * hip; o.z = -back + ahead * -0.028 * hip;
    o.roll = twist + (lean * 0.55 + strafe) * (1 - 0.8 * zoom) + wob(0.7, 1.33, 2.9) * 0.013 * calm; o.pitch = rise + lp + sp * hip + wob(1.1, 2.3, 4.7) * 0.0055 * calm; o.yaw = -ly + side + wob(0.61, 1.47, 3.1) * 0.006 * calm; // here to the right is positive
    if (tired > 0.01) { this.puff = (this.puff ?? 0) + dt * (3.2 + 2.6 * tired); const b = Math.sin(this.puff) * tired * hip * (1 - 0.7 * f.run); o.y += 0.2 * b; o.pitch += 0.009 * b; o.z -= 0.08 * b; } // out of breath
    // The animators moved the head as well, in reloads, draws and inspections.
    const k = this.d?.camera?.[clip], m = this.cam; let a = [0, 0, 0];
    if (k && at > 0 && at < 1) { const q = at * (k[0].length - 1), i = Math.floor(q), u = q - i, soft = Math.min(1, at * 10, (1 - at) * 8); a = k.map((l) => (l[i] * (1 - u) + l[Math.min(l.length - 1, i + 1)] * u) * soft); }
    this.mix = (this.mix ?? [0, 0, 0]).map((x, i) => x + (a[i] - x) * (1 - Math.exp(-dt * 22)));
    m.pitch = this.cp.step(dt) + this.mix[0]; m.yaw = this.cy.step(dt) + this.mix[1]; m.roll = this.cr.step(dt) - this.mix[2] - lean * 0.12 * hip; return o;
  }
}
