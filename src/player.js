// The capsule: walking, sprinting, jumping, crouching, sliding and diving.
// Walking, jumping and crouching ported from the Dryline FPS (game-24, walk.js), speeds as tuned in game-45 (pack/move.js); the slide
// and the dive are new here. Collision is against the range's boxes.
import { drift } from './air.js';
const LEAP = 3.3, FALL = 10.4, ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }; // the dive: off the floor at 3.3 m/s, 0.63 s in the air

export class Player {
  constructor(boxes) {
    this.boxes = boxes; this.lively = true; this.r = 0.3; this.p = [0, 0, 1.2]; this.v = [0, 0, 0]; this.ground = true;
    this.walk = { low: 0, slide: 0, dip: 0, dive: 0, bank: 0, floorPose: 0, rest: 0, vy: 0, glide: 0, slid: 0, phase: '', at: 0 };
    Object.assign(this, { pace: 0, sat: 0, push: 0, carry: 0, drop: 0, leap: 0, flight: 0, arc: 0, rise: 0.6, back: false, slideFor: 0.84, scuffAt: 0 }); this.tune = { speed: 1, tempo: 1 };
    this.wants = 0; this.stood = 0; this.duck = false; this.dip = 0; this.skid = [0, 0]; this.dir = [0, 0];
  }

  // Height of whatever is under a point, no higher than `top`.
  floorAt(x, z, top, r = 0) {
    let h = 0;
    for (const b of this.boxes) if (b.max[1] <= top && b.max[1] > h && x > b.min[0] - r && x < b.max[0] + r && z > b.min[2] - r && z < b.max[2] + r) h = b.max[1];
    return h;
  }

  #blocked(x, y, z, tall) {
    const r = this.r;
    for (const b of this.boxes) if (b.max[1] > y + 0.32 && b.min[1] < y + tall && x > b.min[0] - r && x < b.max[0] + r && z > b.min[2] - r && z < b.max[2] + r) return true;
    return false;
  }

  hits(x, y, z, tall) { return this.#blocked(x, y, z, tall); }
  glide(dt) { this.#move(dt); }
  // Room to stand up here?
  clear() { return !this.#blocked(this.p[0], this.p[1], this.p[2], 1.6); }

  // `say` plays a sound, `scuff(kind)` raises dust: 'slide', 'skid' or 'land'.
  step(dt, k, f, say, scuff = () => {}) {
    const h = this.walk, v = this.v, p = this.p;
    h.rest = Math.max(0, h.rest - dt); this.pace = Math.hypot(v[0], v[2]); this.sat = Math.max(0, Math.min(1, this.sat + (h.slide > 0 ? dt / 0.17 : -dt / 0.2))); h.glide = ease(this.sat);
    k.sneak = this.duck; if (this.rope?.at && this.rope.drive(dt, k, this)) return; if (this.tricks?.drive(dt, k, f, this, say, scuff)) return; const poise = this.parkour ? this.tricks?.balance : null; if (poise?.fell(this, say)) return;
    if (k.dive) this.leap = 0.2; else this.leap -= dt; // a little early still counts
    if (this.leap > 0 && this.ground && !h.rest && h.dive <= 0) {
      let u = k.right, w = k.forward, n = Math.hypot(u, w); if (n < 0.2) { u = 0; w = n = 1; }
      const s = Math.sin(k.yaw), c = Math.cos(k.yaw); this.dir = [(u * c - w * s) / n, (-u * s - w * c) / n]; this.back = w / n < -0.5;
      this.flight = Math.max(5.8, Math.min(8.8, this.pace * 0.96)) * (this.back ? 0.72 : 1); h.bank = u / n; h.dive = 1; h.phase = 'air'; h.at = 0; h.slide = this.wants = this.stood = this.leap = 0; this.duck = false; v[1] = LEAP; this.ground = false; say('whoosh', 0.56, 0.61); say('step', 0.3, 0.86);
    }
    if (h.dive > 0) return this.#dive(dt, k, say, scuff);
    h.floorPose = 0;
    if (k.jump) { this.wants = 0.135; this.duck = false; } else this.wants -= dt;
    if (this.ground) this.stood = 0.118; else this.stood -= dt;
    if (k.crouch) this.drop = 0.24; else this.drop -= dt;
    if (h.slide > 0) { if (k.crouch) { h.slide = 0; this.duck = true; this.drop = 0; } } // a second press ends it in a crouch
    else if (this.drop > 0) {
      const fast = f.run > 0.52 && this.pace > 3; if (fast && this.stood > 0 && !h.rest) { // out of a sprint, and faster out of a tactical one; also when pressed just before landing
        const high = Math.min(1, f.high ?? 0); h.slide = this.slideFor = 0.84 + 0.12 * high; h.slid = 0; this.skid = [v[0] / this.pace, v[2] / this.pace]; this.push = Math.max(this.pace, 8.4) + 0.8 + 0.3 * high; this.duck = false; this.drop = 0; this.scuffAt = 0; say('slide', 0.34, 0.92); say('step', 0.24, 0.7); scuff('slide');
      } else if (k.crouch && !(fast && !this.ground)) { if (!this.duck || this.clear()) this.duck = !this.duck; this.drop = 0; }
    }
    if (h.slide > 0) {
      h.slide = Math.max(0, h.slide - dt); h.slid += dt; if ((this.scuffAt -= dt) < 0 && this.ground && this.pace > 4.5) { this.scuffAt = 0.055; scuff('skid'); } if (h.slid > 0.4 && h.slid - dt <= 0.4) say('slide', 0.17, 0.78);
      if (h.slid > 0.12 && this.pace < 2.2) h.slide = 0; // ran into something
      if (h.slide <= 0) { h.rest = 0.32; this.duck = !!k.low || !this.clear(); if (!this.duck) say('step', 0.2, 0.9); }
    }
    let off = false; if (this.wants > 0 && this.stood > 0) { off = !!poise?.beam; this.cut = false; this.carry = h.slide > 0 ? this.pace * 0.94 : 0; v[1] = 5.2 * (this.spring ?? 1); this.ground = false; this.stood = this.wants = h.slide = 0; say('step', 0.16, 1.3); } // a jump out of a slide keeps its speed
    else if (!this.ground) { if (v[1] > 0 && k.jumpUp && this.cut === false) this.cut = true; v[1] -= (13 + (v[1] < 0 ? 3.6 : this.cut ? 15 : 0)) * dt; this.carry *= Math.exp(-dt * 0.6); } else this.carry = 0;
    const skidding = h.slide > 0; h.low += (Number(this.duck || skidding) - h.low) * (1 - Math.exp(-dt * (skidding ? 16 : 13))); this.dip *= Math.exp(-dt * 11);
    const s = Math.sin(k.yaw), c = Math.cos(k.yaw), r = k.right, a = k.forward, tune = this.tune.speed * (this.boost ?? 1);
    // Z is a slow walk on purpose; sprinting overrides it.
    const speed = Math.max(this.carry * Math.min(1, Math.hypot(r, a)), tune * ((k.stroll ? 2.1 : 5.95) * (1 - f.run) + (8.65 + 0.85 * (f.high ?? 0)) * f.run) * (1 - 0.4 * f.zoom) * (1 - 0.445 * h.low) * (a < -0.1 && !k.free ? 0.89 + 0.11 * f.run : 1)) / Math.max(1, Math.hypot(r, a));
    let x = (r * c - a * s) * speed, z = (-a * c - r * s) * speed;
    if (skidding) { // holds its speed at first, then the floor wins; leaning steers it a little
      const u = 1 - h.slide / this.slideFor, go = this.push * tune * (1 - 0.7 * u * u), [dx, dz] = this.skid, lean = -s * dx - c * dz > 0 ? r * dt * 1.1 * (1 - 0.5 * u) : 0, nx = dx - dz * lean, nz = dz + dx * lean, n = Math.hypot(nx, nz); this.skid = [nx / n, nz / n]; x = this.skid[0] * go; z = this.skid[1] * go;
    }
    if (this.parkour && !skidding && this.wall) { // a wall met at a slant turns her along it, instead of taking half her speed
      const [i, j] = this.wall, n = Math.hypot(x, z); if (i && !j && i * x > 0 && Math.abs(z) > n * 0.35) z = Math.sign(z) * Math.max(Math.abs(z), n * 0.94); else if (j && !i && j * z > 0 && Math.abs(x) > n * 0.35) x = Math.sign(x) * Math.max(Math.abs(x), n * 0.94);
    }
    if (off && Math.hypot(x, z) > 1) { const n = Math.hypot(x, z), go = Math.min(n, Math.max(4.6, this.pace)); v[0] = (x / n) * go; v[2] = (z / n) * go; poise.stop(); } // off a beam she pushes herself the way she means to go
    if (this.ground) { this.took = Math.max(this.pace, this.carry); this.cut = false; if (poise && !skidding) [x, z] = poise.steer(dt, this, x, z, k); } else { if (poise) poise.beam = null; if (off) this.took = Math.hypot(v[0], v[2]); }
    if ((this.rush = (this.rush || 0) - dt) > 0) { x = x * 0.4 + this.toward[0]; z = z * 0.4 + this.toward[1]; } // the step into a blow
    if (this.ground || skidding || this.rush > 0) { const e = 1 - Math.exp(-dt * (skidding || this.rush > 0 ? 27 : k.free ? 12 : 16)); v[0] += (x - v[0]) * e; v[2] += (z - v[2]) * e; } else { this.loose = (this.loose || 0) - dt; [v[0], v[2]] = drift(v, x, z, dt, Math.max(this.took || 0, this.carry), this.loose > 0); poise?.guide(dt, this); }
    const down = this.ground ? 0 : -v[1]; this.#move(dt);
    if (this.ground && down > 5 && this.tricks?.land(down, k, this, say, scuff)) return;
    if (down > 3 && this.ground) { this.dip = Math.min(1, down * 0.094); say('step', 0.3, 0.78); }
    h.dip = this.dip; h.vy = this.ground ? 0 : v[1];
  }

  // In the air, down on the floor for as long as X or C is held, and up again over one knee.
  #dive(dt, k, say, scuff) {
    const h = this.walk, v = this.v; h.at += dt; this.dip *= Math.exp(-dt * 10); if (k.jump) this.wants = 0.3; else this.wants -= dt;
    if (h.phase === 'air') {
      h.floorPose = ease(h.at / 0.24); h.low = h.floorPose; const go = this.flight * Math.exp(-h.at * 0.22); v[0] = this.dir[0] * go; v[2] = this.dir[1] * go; v[1] -= FALL * dt; this.arc = Math.max(this.arcWas ?? 0, Math.min(1, (LEAP - v[1]) / (2 * LEAP))); this.arcWas = this.arc; this.#move(dt);
      if (this.ground && h.at > 0.18) { h.phase = 'down'; h.at = 0; this.arcWas = 0; this.dip = 0.9; this.flight *= 0.7; say('slide', 0.55, 0.79); say('step', 0.5, 0.52); scuff('land'); }
    } else if (h.phase === 'down') {
      h.floorPose = h.low = 1; const go = this.flight * Math.exp(-h.at * 4.6); v[0] = this.dir[0] * go; v[2] = this.dir[1] * go; v[1] -= FALL * dt; this.#move(dt); if ((this.scuffAt = (this.scuffAt ?? 0) - dt) < 0 && go > 1.6) { this.scuffAt = 0.07; scuff('skid'); }
      if (h.at > 0.34 && (!(k.low || k.prone) || this.wants > 0)) { h.phase = 'up'; h.at = 0; this.rise = this.back ? 0.66 : 0.6; this.wants = 0; say('whoosh', 0.12, 0.72); }
    } else {
      const u = h.at / this.rise; h.floorPose = 1 - ease(u / 0.85); h.low = 1; v[0] *= Math.exp(-dt * 9); v[2] *= Math.exp(-dt * 9); v[1] -= FALL * dt; this.#move(dt); if (u > 0.45 && u - dt / this.rise <= 0.45) say('step', 0.17, 0.84);
      if (u >= 1) { h.dive = h.floorPose = 0; h.phase = ''; h.rest = 0.5; this.duck = !!k.low || !this.clear(); }
    }
    h.dip = this.dip; h.vy = this.ground ? 0 : v[1];
  }

  // Slid down beside an edge, too close to it to move: out again, the short way.
  #out(dt, tall) {
    const { p, r } = this, y = p[1]; for (const b of this.boxes) {
      if (!(b.max[1] > y + 0.32 && b.min[1] < y + tall && p[0] > b.min[0] - r && p[0] < b.max[0] + r && p[2] > b.min[2] - r && p[2] < b.max[2] + r)) continue; const go = [[0, b.min[0] - r - p[0]], [0, b.max[0] + r - p[0]], [2, b.min[2] - r - p[2]], [2, b.max[2] + r - p[2]]].sort((a, c) => Math.abs(a[1]) - Math.abs(c[1]));
      for (const [i, d] of go) { const q = [...p]; q[i] += d + Math.sign(d) * 0.002; if (Math.abs(d) > 0.7 || this.#blocked(q[0], y, q[2], tall)) continue; p[i] += Math.sign(d) * Math.min(Math.abs(d) + 0.002, 3.5 * dt); return; }
    }
  }

  #move(dt) {
    const p = this.p, v = this.v, tall = 1.65 - 0.6 * this.walk.low;
    if (this.parkour) this.#out(dt, tall); const x = p[0] + v[0] * dt, wall = [0, 0]; if (this.#blocked(x, p[1], p[2], tall)) { wall[0] = Math.sign(v[0]); v[0] = 0; } else p[0] = x;
    const z = p[2] + v[2] * dt; if (this.#blocked(p[0], p[1], z, tall)) { wall[1] = Math.sign(v[2]); v[2] = 0; } else p[2] = z; this.wall = wall;
    if (v[1] > 0 && this.#blocked(p[0], p[1] + v[1] * dt, p[2], tall) && !this.#blocked(p[0], p[1], p[2], tall)) v[1] = this.walk.vy = 0; // her head on a ceiling
    const floor = this.floorAt(p[0], p[2], p[1] + 0.33, this.r * 0.6); p[1] += v[1] * dt;
    if (p[1] <= floor && v[1] <= 0) { p[1] = this.ground || floor - p[1] > 0.02 ? p[1] + (floor - p[1]) * Math.min(1, dt * 18 + (v[1] < -2 ? 1 : 0)) : floor; if (p[1] > floor - 0.02) p[1] = floor; v[1] = 0; this.ground = true; } else if (p[1] > floor + 0.02) this.ground = false;
  }
}
