// Free climbing: up, down and along any upright face, round its corners, with leaps from hold to hold, hanging from edges and up over them.
// Only the shapes are read (boxes), so it works on whatever stands there. The body is moved by the keys; each hand and foot keeps the hold it
// has until the body has gone too far for it, then reaches for the next one. No recording is needed. If public/data/parkour.bin has clips of the
// kinds in SLOTS (tools/move_clips.py), they play underneath and the hands and feet are fitted to the holds on top of them.
import * as THREE from 'three/webgpu';
import { V, Q, X, turnY, turnX, basis, swing, wq, wp, setWorld } from './body.js';
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils, OFF = 0.43, HANDS = 1.66, REACH = 0.62, wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
export const SLOTS = ['climbidle', 'climbup', 'climbdown', 'climbside', 'hangidle', 'climbleap']; // recorded with the wall at z = 0 and the feet at y = 0; loops, but for the last
// Two hands, two feet: how far to the side of the middle, how high above the soles, how far one may be left behind.
const LIMB = [[-0.23, HANDS, 0.3], [0.23, HANDS, 0.3], [-0.17, 0.2, 0.27], [0.17, 0.2, 0.27]];

// A leg to an ankle: `hint` is where the knee goes, `q` the foot's turn.
export function leg(body, s, goal, q, hint, w = 1) {
  const up = body.B(s + 'UpLeg'), low = body.B(s + 'Leg'), foot = body.B(s + 'Foot'), R = body.rest, a = R[s + 'UpLeg'].p.distanceTo(R[s + 'Leg'].p), b = R[s + 'Leg'].p.distanceTo(R[s + 'Foot'].p), was = [up, low, foot].map((x) => x.quaternion.clone());
  const S = wp(up), dir = goal.clone().sub(S), d = clamp(dir.length(), Math.abs(a - b) + 0.03, (a + b) * 0.995); dir.normalize(); const x = (a * a - b * b + d * d) / (2 * d), y = Math.sqrt(Math.max(0, a * a - x * x)), side = hint.clone().addScaledVector(dir, -hint.dot(dir)).normalize();
  { // the knee comes round its leg only so fast, whatever the new pose wants
    const mem = (body.bends ??= {}), old = mem[s]; if (old && old.tick >= body.tick - 1 && old.tick !== body.tick) { const last = old.v.clone().applyQuaternion(swing(old.d, dir)), t = Math.atan2(dir.dot(last.clone().cross(side)), last.dot(side)), most = 9 * (body.dt || 1 / 60); if (Math.abs(t) > most) side.copy(last.applyAxisAngle(dir, Math.sign(t) * most)).addScaledVector(dir, -side.dot(dir)).normalize(); }
    mem[s] = { v: side.clone(), d: dir.clone(), tick: body.tick }; }
  const knee = S.clone().addScaledVector(dir, x).addScaledVector(side, y), ankle = S.clone().addScaledVector(dir, d);
  // the knee is a hinge: the thigh turns about itself until the hinge lies across the bend
  setWorld(up, swing(wp(low).sub(S), knee.clone().sub(S)).multiply(wq(up))); const along = knee.clone().sub(S).normalize(), bend = along.clone().cross(ankle.clone().sub(knee)); if (bend.lengthSq() > 1e-5) { const hinge = X.clone().applyQuaternion(wq(up).multiply(R[s + 'UpLeg'].q.clone().invert())); hinge.addScaledVector(along, -hinge.dot(along)).normalize(); const t = bend.normalize(); t.addScaledVector(along, -t.dot(along)).normalize(); setWorld(up, swing(hinge, t).multiply(wq(up))); }
  low.quaternion.copy(R[s + 'Leg'].l); low.updateMatrixWorld(true); setWorld(low, swing(wp(foot).sub(knee), ankle.clone().sub(knee)).multiply(wq(low))); setWorld(foot, q);
  if (w < 1) { [up, low, foot].forEach((x, i) => x.quaternion.copy(was[i].slerp(x.quaternion, w))); up.updateMatrixWorld(true); }
}

export class Climb {
  constructor(tricks) { Object.assign(this, { tricks, live: false, on: 0, rest: 0, limbs: LIMB.map(() => ({ at: V(), from: V(), to: V(), t: 1, T: 0.2, kind: 'air' })), v: [0, 0], hop: null, yaw: 0, view: null, t: 0, bob: V(), sway: 0, auto: false }); this.mark = { type: 'climb' }; }
  has(kind) { return this.tricks.clips.find((c) => c.kind === kind); }

  // What is near enough to matter, looked up once a frame.
  #near(player) { const p = player.p; this.list = player.boxes.filter((b) => !b.ghost && b.max[1] > p[1] - 0.6 && b.min[1] < p[1] + 4.4 && b.max[0] > p[0] - 3 && b.min[0] < p[0] + 3 && b.max[2] > p[2] - 3 && b.min[2] < p[2] + 3); }
  // The outermost face at a place on the wall: how far out it is and the box; or null. `u` runs along the wall in the world's own numbers.
  face(u, y, most = this.out + 0.25, least = this.out - OFF - REACH - 0.04) { const { i, j, s } = this; let best = null, o = least; for (const b of this.list) { if (u < b.min[j] || u > b.max[j] || y < b.min[1] || y > b.max[1]) continue; const f = s > 0 ? b.max[i] : -b.min[i]; if (f <= most && f > o) { o = f; best = b; } } return best && { o, b: best }; }
  // How far out the body has to be to pass here, or Infinity if there is no passing.
  #need(u, y, tall = 1.62) { const { i, j, s } = this; let o = -Infinity; for (const b of this.list) { if (b.max[j] <= u - 0.3 || b.min[j] >= u + 0.3 || b.max[1] <= y + 0.33 || b.min[1] >= y + tall) continue; const f = s > 0 ? b.max[i] : -b.min[i], back = s > 0 ? b.min[i] : -b.max[i]; if (back > this.out + 0.31) continue; if (f > this.out + REACH) return Infinity; o = Math.max(o, f); } return o + OFF; }
  // The edge above a place on the wall, no higher than `high`; or null when the wall goes on.
  #edge(u, y, high) { let q = this.face(u, y); if (!q) return null; for (let k = 0; k < 9; k++) { const top = q.b.max[1]; if (top > high) return null; const more = this.face(u, top + 0.06); if (!more) return { y: top, o: q.o, b: q.b }; q = more; } return null; }
  #point(u, y, o) { const { i, j, s } = this, q = V(0, y, 0); q.setComponent(i, s * o); q.setComponent(j, u); return q; }
  #stand(n) { this.n = n; this.i = n[0] ? 0 : 2; this.j = 2 - this.i; this.s = n[0] || n[1]; this.right = [n[1], -n[0]]; this.r = this.right[0] || this.right[1]; }

  // An upright face in front of her that goes on above her head. `far`: how far off she may be.
  find(player, d, far = 0.75) {
    this.#near(player); const p = player.p; let best = null; for (const b of this.list) for (const [i, s] of [[0, 1], [0, -1], [2, 1], [2, -1]]) {
      const n = i ? [0, s] : [s, 0], to = -(d[0] * n[0] + d[1] * n[1]); if (to < 0.5) continue; const j = 2 - i, gap = s * p[i] - (s > 0 ? b.max[i] : -b.min[i]); if (gap < -0.05 || gap > far || p[j] < b.min[j] - 0.15 || p[j] > b.max[j] + 0.15 || b.max[1] < p[1] + 1.25 || b.min[1] > p[1] + 1.5) continue;
      const wide = b.max[j] - b.min[j]; if (wide < 0.5 || b.max[1] - b.min[1] < 0.2) continue; if (!best || gap < best.gap) best = { b, n, gap };
    } return best;
  }

  // Takes hold of it. `y`: where the soles go; `time`: how long she takes to swing in.
  take(player, n, u, y, o, time = 0.24, say) {
    const { p, v } = player, was = this.yaw; this.#stand(n); this.out = this.s * p[this.i]; this.yaw = Math.atan2(-n[0], -n[1]); const to = [...p]; to[this.i] = this.s * (o + OFF); to[this.j] = u; to[1] = y;
    this.live = true; this.t = 0; this.hang = 0; this.v = [0, 0]; this.sway = clamp((v[this.j] * this.r) * 0.05, -0.3, 0.3); this.drop = Math.min(0, v[1]); this.edge = null; this.auto = false; const T = this.tricks; T.act = this.mark; T.clip = T.edge = null; T.live = T.air = T.joins = T.joined = false; T.due = 0; T.on = Math.max(T.on, 0); player.ground = false; player.duck = false; player.wants = player.stood = 0; player.walk.slide = 0; player.carry = 0;
    if (this.on < 0.05) this.turned = this.yaw; else this.turned = was; this.hop = { from: [...p], to, t: 0, T: time, arc: 0, y0: this.turned, y1: this.turned + wrap(this.yaw - this.turned) }; for (const l of this.limbs) l.t = 1, l.kind = 'air', l.fresh = true; say?.('step', 0.34, 0.74); say?.('vest', 0.14, 0.9); T.count++; T.told('climb', 'free climb', 0);
  }
  // In the air, or on the ground with a wall before her that is too high for a single move.
  grab(player, d, say, far) {
    const q = this.find(player, d, far); if (!q) return false; const { p } = player, { b, n } = q; this.#stand(n); this.out = this.s * p[this.i]; const o = this.s > 0 ? b.max[this.i] : -b.min[this.i], u = clamp(p[this.j], b.min[this.j] + Math.min(0.28, (b.max[this.j] - b.min[this.j]) / 2), b.max[this.j] - Math.min(0.28, (b.max[this.j] - b.min[this.j]) / 2)); let y = p[1];
    if (b.max[1] < y + HANDS + 0.1) y = b.max[1] - HANDS; if (b.min[1] > y + HANDS - 0.12) y = b.min[1] - HANDS + 0.14; const need = this.#need(u, y); if (need === Infinity) return false; this.take(player, n, u, y, Math.max(o, need - OFF), 0.2 + 0.1 * Math.min(1, q.gap), say); return true;
  }
  // From the top: down backwards over the edge that lies behind `away` (the way she went over it), to hang from it.
  lower(player, away, top, say, time = 0.62) {
    const p = player.p, n = Math.abs(away[0]) > Math.abs(away[1]) ? [Math.sign(away[0]), 0] : [0, Math.sign(away[1])]; this.#stand(n); this.out = this.s * p[this.i] + 0.5; this.list = player.boxes.filter((b) => !b.ghost && Math.abs(b.max[1] - top) < 0.04 && p[0] > b.min[0] - 0.6 && p[0] < b.max[0] + 0.6 && p[2] > b.min[2] - 0.6 && p[2] < b.max[2] + 0.6); let b = null, o = -Infinity; for (const x of this.list) { const f = this.s > 0 ? x.max[this.i] : -x.min[this.i]; if (f > o) { o = f; b = x; } } if (!b || b.max[this.j] - b.min[this.j] < 0.45) return false;
    const u = clamp(p[this.j], b.min[this.j] + 0.22, b.max[this.j] - 0.22), q = [0, top - HANDS, 0]; q[this.i] = this.s * (o + OFF); q[this.j] = u; if (player.hits(...q, 1.6) || player.floorAt(q[0], q[2], top - 0.2) > q[1] - 0.05) return false;
    this.take(player, n, u, q[1], o, time, say); this.hop.arc = 0.16; this.view = this.#seen(); return true;
  }
  #seen() { return Math.atan2(this.n[0], this.n[1]); } // the view that looks at the wall
  free(player, v, loose = 0.4) { const T = this.tricks; this.live = false; this.hop = null; this.rest = 0.3; this.view = null; if (T.act === this.mark) T.act = null; player.v = v; player.ground = false; player.loose = loose; player.took = Math.max(4.2, Math.hypot(v[0], v[2])); }
  stop() { this.live = false; this.on = 0; this.hop = this.view = null; this.rest = 0; }

  #go(player, u, y, o, time, arc, yaw = this.yaw) { const to = [...player.p]; to[this.i] = this.s * o; to[this.j] = u; to[1] = y; this.hop = { from: [...player.p], to, t: 0, T: time, arc, y0: this.turned, y1: this.turned + wrap(yaw - this.turned) }; }

  // Called before everything else. True while she climbs.
  drive(dt, k, player, say, scuff) {
    const { p, v, walk: w } = player; if (!this.live) { this.rest -= dt; return this.rest <= 0 && !w.floorPose && w.dive <= 0 && this.#start(k, player, say); }
    this.t += dt; this.#near(player); const { i, j, s, r } = this, was = [...p]; w.low = damp(w.low, 0, 14, dt); w.glide = damp(w.glide, 0, 16, dt); w.dip = player.dip *= Math.exp(-dt * 11); player.sat = 0; player.ground = false; player.duck = false; this.out = s * p[i];
    const done = () => { for (const a of [0, 1, 2]) v[a] = (p[a] - was[a]) / dt; player.pace = Math.hypot(v[0], v[2]); w.vy = 0; return true; };
    if (this.hop) { // swinging in, round a corner, or a leap
      const h = this.hop; h.t = Math.min(1, h.t + dt / h.T); const e = h.up ? h.t : h.t * h.t * (3 - 2 * h.t); for (const a of [0, 1, 2]) p[a] = h.via ? (1 - e) * (1 - e) * h.from[a] + 2 * e * (1 - e) * h.via[a] + e * e * h.to[a] : lerp(h.from[a], h.to[a], e); const b = Math.sin(Math.PI * h.t) * h.arc; if (h.up) { const rise = smoothstep(h.t, 0, 0.72), over = smoothstep(h.t, 0.42, 1); p[1] = lerp(h.from[1], h.to[1], rise) + 0.06 * Math.sin(Math.PI * h.t); p[0] = lerp(h.from[0], h.to[0], over); p[2] = lerp(h.from[2], h.to[2], over); } else p[i] += s * b; this.turned = lerp(h.y0, h.y1, e); this.out = s * p[i];
      if (h.t >= 1) { this.hop = null; if (h.up) { done(); this.free(player, [0, 0, 0], 0); player.ground = true; p[1] = h.to[1]; say('step', 0.22, 0.95); return true; } if (h.arc > 0.2) { say('step', 0.36, 0.7); say('vest', 0.16, 0.8); this.bob.y -= 0.09; } } return done();
    }
    if (k.crouch) { this.free(player, [this.n[0] * 0.5, -0.4, this.n[1] * 0.5]); this.rest = 0.45; say('vest', 0.12, 1.1); return false; }
    const c = Math.cos(k.yaw), sn = Math.sin(k.yaw), same = c * this.right[0] - sn * this.right[1], look = -(-sn * this.n[0] - c * this.n[1]), side = k.right * (Math.abs(same) > 0.25 ? Math.sign(same) : 1), up = k.forward, u = p[j], y = p[1]; // the keys as seen from the camera; `look`: 1 at the wall, -1 away from it
    if (k.jump && this.t > 0.15) { k.jump = false; if (this.#leap(player, k, side, up, look, say)) return this.live ? done() : false; }
    const top = this.#edge(u, y + HANDS - 0.25, y + HANDS + 0.45); this.edge = top; if (top && (up > 0.3 || this.auto) && top.y - y < HANDS + 0.12 && this.#top(player, top, say)) return this.live ? done() : this.tricks.act ? this.tricks.lead(dt, k, player, say, scuff) : true;
    // Where the keys want her, a little unevenly: she pulls once her hands have hold.
    const reaching = this.limbs[0].t < 1 || this.limbs[1].t < 1, pull = reaching ? 0.72 : 1.25, n = Math.max(1, Math.hypot(side, up)), fast = k.low ? 0.6 : k.reel ? 1.35 : 1; this.v[0] = damp(this.v[0], (side / n) * 1.35 * pull * fast, 9, dt); this.v[1] = damp(this.v[1], (up / n) * (up > 0 ? 1.5 : 1.75) * pull * fast, 9, dt);
    const wait = this.slack ?? 1; let du = this.v[0] * r * dt * wait, dy = this.v[1] * dt * wait; const lead = Math.sign(du) * 0.24; if (dy > 0 && !this.face(u, y + dy + HANDS)) { dy = 0; if (top) dy = clamp(top.y - HANDS - y, 0, dt); this.v[1] = 0; } if (dy < 0 && !this.face(u, y + dy + HANDS - 0.1)) { dy = 0; this.v[1] = 0; }
    if (du && !this.face(u + du + lead, y + HANDS - 0.1) && !this.face(u + du + lead, y + HANDS - 0.4)) { if (this.#round(player, Math.sign(du), say)) return done(); du = 0; this.v[0] = 0; }
    const pass = (u, y) => { const o = this.#need(u, y); return o === Infinity ? null : o; }; let o = pass(u + du, y + dy); if (o === null && du && dy) { o = pass(u, y + dy); if (o !== null) du = 0; else { o = pass(u + du, y); dy = o === null ? dy : 0; } } if (o === null) { if (du && this.#corner(player, Math.sign(du), say)) return done(); du = dy = 0; this.v = [0, 0]; o = pass(u, y) ?? this.out; }
    if (o === -Infinity) { const f = this.face(u, y + HANDS - 0.1); if (!f && !this.face(u, y + HANDS - 0.4)) { this.free(player, [this.n[0] * 0.6, -0.5, this.n[1] * 0.6]); return false; } o = (f?.o ?? this.out - OFF) + OFF; } // hanging from a ledge with nothing below it; or whatever she held on to is gone
    if (o > this.out + 0.03) { p[i] += s * Math.min(o - this.out, 2.6 * dt); const slow = o - this.out > 0.1 ? 0 : 0.5; du *= slow; dy *= slow; } else p[i] = s * damp(this.out, o, 7, dt); p[j] += du; p[1] += dy; this.out = s * p[i];
    const floor = player.floorAt(p[0], p[2], y + 0.33); if (p[1] <= floor + 0.01 && up < 0) { p[1] = floor; done(); this.free(player, [0, 0, 0], 0); player.ground = true; this.rest = 0.2; say('step', 0.2, 0.9); return true; } if (p[1] < floor) p[1] = floor; return done();
  }

  #start(k, player, say) {
    const T = this.tricks, { p, v } = player; if (T.act || T.live && T.air && T.f < T.clip?.down * 0.4 || !T.enabled) return false; const s = Math.sin(k.yaw), c = Math.cos(k.yaw), key = Math.hypot(k.right, k.forward), want = key > 0.2 ? [(k.right * c - k.forward * s) / key, (-k.right * s - k.forward * c) / key] : [-s, -c];
    if (player.ground) { this.high = p[1]; this.was = [...p]; return false; }
    if (this.high !== undefined && k.sneak && this.was && v[1] <= 0 && p[1] > this.high - 0.4) { const d = Math.hypot(v[0], v[2]); if (d > 0.2 && d < 4.4 && p[1] - player.floorAt(p[0], p[2], p[1] - 0.2) > 1.9 && this.lower(player, [v[0] / d, v[2] / d], this.high, say)) return true; } // crouched and slowly over an edge: she turns and hangs from it
    if (!(key > 0.2 && (k.hold || k.jump) || key > 0.2 && v[1] < -3) || v[1] > 3.4) return false; const q = this.find(player, want, 0.62 + Math.min(0.4, Math.hypot(v[0], v[2]) * 0.05)); if (!q || q.b.max[1] - p[1] < 2.3 && v[1] > -9) { if (q && this.#thin(q.b, q.n) && q.b.max[1] - p[1] > 1.1) return this.grab(player, want, say, 0.9); return false; } // a nearer edge is taken by parkour.js, in one move
    k.jump = false; return this.grab(player, want, say, 1);
  }
  #thin(b, n) { const i = n[0] ? 0 : 2; return b.max[i] - b.min[i] < 0.75; }

  // From hold to hold: Space with a direction. Away from the wall when she looks away from it, or with S.
  #leap(player, k, side, up, look, say) {
    const { p } = player, { j, r } = this, u = p[j], y = p[1]; if (look < -0.2 || up < -0.3 && !side) { const s = Math.sin(k.yaw), c = Math.cos(k.yaw), d = look < -0.2 ? [-s, -c] : this.n; this.free(player, [d[0] * 5.2 + this.n[0], look < -0.2 ? 4.7 : 3.6, d[1] * 5.2 + this.n[1]], 0.5); this.rest = 0.35; say('step', 0.38, 0.9); say('whoosh', 0.32, 1); this.tricks.told('walljump', 'off the wall', 0); return true; }
    const ways = Math.abs(side) > Math.abs(up) + 0.2 ? [[1.55, 0.12], [1.2, 0.1], [0.8, 0]].map(([a, b]) => [a * Math.sign(side) * r, b]) : side ? [[1, 0.85], [0.7, 0.6]].map(([a, b]) => [a * Math.sign(side) * r, b]) : [[0, 1.25], [0, 0.95], [0, 0.6]];
    for (const [a, b] of ways) { const to = [u + a, y + b], f = this.face(to[0], to[1] + HANDS - 0.05, this.out + 0.2) ?? this.face(to[0], to[1] + HANDS - 0.35, this.out + 0.2); if (!f || !this.face(to[0] - 0.2, to[1] + HANDS - 0.35, this.out + 0.2) || !this.face(to[0] + 0.2, to[1] + HANDS - 0.35, this.out + 0.2)) continue; const o = this.#need(...to); if (o === Infinity) continue; const mid = this.#need((u + to[0]) / 2, (y + to[1]) / 2); if (mid === Infinity) continue;
      const l = Math.hypot(a, b); this.#go(player, to[0], to[1], Math.max(o, f.o + OFF), 0.3 + 0.13 * l, 0.28); this.leapt = l; say('whoosh', 0.3, 1.05); say('step', 0.24, 1.1); this.tricks.told('climbleap', 'leap', 0); return true; } return false;
  }
  // Whether there is something to walk on behind an edge, or only the edge.
  roomy(player, b, n, top) { const i = Math.abs(n.x) > 0.7 ? 0 : 2, s = Math.sign(n.getComponent(i)), e = s > 0 ? b.max[i] : b.min[i], q = [player.p[0], 0, player.p[2]]; q[i] = e - s * 0.75; return player.floorAt(q[0], q[2], top + 0.05) > top - 0.34; }
  // Up over the edge: a recorded climb when there is room to walk on, otherwise up to stand on it.
  #top(player, top, say) {
    const { p } = player, { i, s, n } = this, b = top.b, back = s > 0 ? b.min[i] : -b.max[i], u = p[this.j], at = (z) => { const q = [0, 0]; q[i ? 1 : 0] = s * (top.o - z); q[i ? 0 : 1] = u; return q; }, deep = (z) => { const [x, w] = at(z); return player.floorAt(x, w, top.y + 0.05) > top.y - 0.34; };
    if (deep(0.45) && deep(0.75)) { this.live = false; this.view = null; this.tricks.act = null; if (this.tricks.grab(player, [-n[0], -n[1]], say)) { this.hop = null; return true; } this.live = true; this.tricks.act = this.mark; return false; }
    const z = Math.min(0.3, Math.max(0.06, (top.o - back) / 2)), [x, w] = at(z); if (player.hits(x, top.y + 0.02, w, 1.5)) return false; this.hop = { from: [...p], to: [x, top.y, w], t: 0, T: 0.85, arc: 0, up: true, edge: top, y0: this.turned, y1: this.turned }; say('vest', 0.2, 0.85); say('step', 0.2, 1.1); return true;
  }
  // Round an outer corner, onto the next side of the same thing.
  #round(player, dir, say) {
    const { p } = player, { i, j, s } = this, f = this.face(p[j], p[1] + HANDS - 0.1) ?? this.face(p[j], p[1] + HANDS - 0.4); if (!f) return false; const b = f.b, end = dir > 0 ? b.max[j] : b.min[j], deep = Math.min(0.32, (b.max[i] - b.min[i]) / 2), q = [0, p[1], 0]; q[j] = end + dir * OFF; q[i] = s * (f.o - deep); if (Math.abs(end - p[j]) > 0.5 || b.max[i] - b.min[i] < 0.2 || player.hits(q[0], q[1], q[2], 1.6)) return false;
    const n = [0, 0]; n[j ? 1 : 0] = dir; const from = [...p]; this.#stand(n); this.out = this.s * p[this.i]; this.yaw = Math.atan2(-n[0], -n[1]); const via = [0, p[1], 0]; via[j] = end + dir * 0.56; via[i] = s * (f.o + 0.56); this.hop = { from, to: q, via, t: 0, T: 0.7, arc: 0, y0: this.turned, y1: this.turned + wrap(this.yaw - this.turned) }; this.v = [0, 0]; for (const l of this.limbs) if (l.was) { l.old = l.was; l.swap = 0; } this.view = this.#seen(); say('step', 0.2, 1); return true; // the wall has turned under her: every hold eases over from where it was
  }
  // Into an inner corner: over to the wall that stands in the way.
  #corner(player, dir, say) {
    const { p } = player, { j } = this, n = [0, 0]; n[j ? 1 : 0] = -dir; const old = { n: this.n, out: this.out }, q = this.find(player, [-n[0], -n[1]], 0.75); if (!q) return false; this.#stand(n); this.out = this.s * p[this.i]; const o = this.#need(p[this.j], p[1]); if (o === Infinity || !this.face(p[this.j], p[1] + HANDS - 0.1)) { this.#stand(old.n); this.out = old.out; return false; }
    this.yaw = Math.atan2(-n[0], -n[1]); this.#go(player, p[this.j], p[1], o, 0.4, 0); this.v = [0, 0]; for (const l of this.limbs) if (l.was) { l.old = l.was; l.swap = 0; } this.view = this.#seen(); say('step', 0.2, 1); return true; // the wall has turned under her: every hold eases over from where it was
  }

  // Each limb keeps its hold until the body has left it behind; opposite ones move together, never both hands.
  #reach(dt, player, body) {
    const { p } = player, { j, r, limbs: L } = this, hop = this.hop, B = hop && !hop.up ? hop.to : p, goingUp = this.v[1], goingSide = this.v[0] * r, out = this.out; if (hop && !hop.up) this.out = this.s * hop.to[this.i];
    const hold = (n) => { const [side, high] = LIMB[n], hand = n < 2, u = B[j] + side * r + clamp(goingSide * 0.2, -0.2, 0.2), y = B[1] + Math.min(hand ? 1.82 : 9, high + (hand ? clamp(goingUp, -1.2, 1.2) * 0.22 + (n === this.first ? 0.1 : -0.04) : clamp(goingUp, -1, 1.2) * 0.2 + (n === 2 ? 0.1 : 0))); let best = null;
      if (hand) { const e = this.#edge(u, y - 0.35, y + 0.34) ?? (this.face(u, y - 0.6) && this.#edge(u, y - 0.6, y + 0.3)); if (e && e.y < B[1] + 1.88) return { p: this.#point(u, e.y, e.o), kind: 'edge' }; const near = this.face(u, y), deep = this.out - OFF - 0.25; if (near && near.o < deep) { let t = null; for (const b of this.list) { const f = this.s > 0 ? b.max[this.i] : -b.min[this.i]; if (f > deep && f <= this.out - OFF + 0.05 && u > b.min[j] && u < b.max[j] && b.max[1] < y && b.max[1] > B[1] + 0.3 && (!t || b.max[1] > t.y)) t = { y: b.max[1], o: f }; } if (t) return { p: this.#point(u, t.y, t.o), kind: 'edge', press: true }; } } // the wall is out of reach above a box: she pushes herself up on the box // an edge beats any other hold
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const gu = Math.round(u / 0.3) + a, gy = Math.round(y / 0.31) + b, h = Math.sin(gu * 127.1 + gy * 311.7 + this.s * 7 + this.i) * 43758.5453, f = h - Math.floor(h), hu = gu * 0.3 + (f - 0.5) * 0.14, hy = gy * 0.31 + (((f * 7) % 1) - 0.5) * 0.12, d = Math.hypot(hu - u, (hy - y) * 0.9); if ((!best || d < best.d) && Math.abs(hy - y) < 0.3 && (!hand || hy < B[1] + 1.88) && (hu - B[j]) * side * r > 0.03) { const w = this.face(hu, hy); if (w && w.o > this.out - OFF - 0.25) best = { d, p: this.#point(hu, hy, w.o), kind: 'face' }; } }
      if (best) return best; const w = this.face(u, y) ?? this.face(u, y + 0.12); return w && w.o > this.out - OFF - 0.25 ? { p: this.#point(u, y, w.o), kind: 'face' } : null; };
    const ideal = (n) => { const [side, high] = LIMB[n]; return this.#point(B[j] + side * r, B[1] + high, this.out - OFF); };
    if (hop?.up) { for (const n of [0, 1]) { const l = L[n]; if (l.kind !== 'edge') { l.kind = 'edge'; l.t = 0; l.T = 0.12; l.from.copy(l.at); l.to.copy(this.#point(hop.from[j] + LIMB[n][0] * r, hop.edge.y, hop.edge.o)); } } for (const n of [2, 3]) { const l = L[n]; if (l.kind !== 'top' && hop.t > (n === 2 ? 0.36 : 0.56)) { l.kind = 'top'; l.t = 0; l.T = 0.24; l.from.copy(l.at); const o = this.s * hop.to[this.i], along = hop.to[j] + LIMB[n][0] * r * 0.8; l.to.copy(this.#point(along, hop.to[1], o)); } } }
    else { for (const l of L.slice(0, 2)) if (l.kind === 'face' && this.s * (l.t < 1 ? l.to : l.at).getComponent(this.i) < this.out - OFF - 0.2) l.kind = 'air'; // pushed off the wall by something that stands out: that hold is lost
      const busy = (a) => L[a].t < 1, far = L.map((l, n) => { if (l.kind === 'air') return 9; const d = l.at.distanceTo(ideal(n)); return (l.t < 1 ? 0 : d) / LIMB[n][2]; }), order = [0, 1, 2, 3].sort((a, b) => far[b] - far[a]); const still = Math.hypot(...this.v) < 0.15; for (const n of order) { const mate = n ^ 1; if (busy(n) || busy(mate) && L[mate].kind !== 'air' && !hop) continue; if (far[n] < (still ? 1.35 : 1) && !(hop && !hop.set)) continue; const h = hold(n), l = L[n], was = l.kind; if (!h) { if (n > 1) l.kind = 'hang'; else l.kind = 'air'; continue; } if (l.kind !== 'air' && l.kind !== 'hang' && h.p.distanceTo(l.at) < 0.09) continue;
        l.from.copy(was === 'air' || was === 'hang' ? this.#now(body, n, p) : l.at); l.to.copy(h.p); l.kind = h.kind; l.press = !!h.press; l.t = 0; l.T = hop ? Math.max(0.26, hop.T * (n < 2 ? 0.9 : 1.1)) : clamp(0.32 - Math.hypot(...this.v) * 0.07, 0.19, 0.3); if (n < 2 && !hop) this.first = mate; } if (hop) hop.set = true; }
    for (const [n, l] of L.entries()) { if (l.kind === 'hang' || l.kind === 'air') continue; const was = l.t; l.t = Math.min(1, l.t + dt / l.T); const e = smoothstep(l.t, 0, 1), lift = Math.sin(Math.PI * l.t) * (l.kind === 'top' ? 0 : hop?.via && n > 1 ? 0.34 : 0.09); l.at.copy(l.from).lerp(l.to, e); l.at.setComponent(this.i, l.at.getComponent(this.i) + this.s * lift); if (l.kind === 'top') l.at.y += Math.sin(Math.PI * l.t) * 0.16; if (was < 1 && l.t >= 1 && this.say) this.say(n < 2 ? 'vest' : 'step', n < 2 ? 0.05 : 0.09, 1.1 + Math.random() * 0.3); }
    const flat = (n) => Math.hypot(L[n].at.getComponent(j) - ideal(n).getComponent(j), L[n].at.y - ideal(n).y); this.out = out; this.slack = hop ? 1 : 1 - smoothstep(Math.max(...[0, 1].map((n) => (L[n].t < 1 || L[n].press || L[n].kind === 'air' ? 0 : flat(n))), ...[2, 3].map((n) => (/hang|air/.test(L[n].kind) || L[n].t < 1 ? 0 : flat(n) * 0.8))), 0.36, 0.5);
  }
  // Where a hand or foot really is, as a hold: from the last picture, since by now the body stands in the running pose again.
  #now(body, n, p) {
    const l = this.limbs[n], d = V(-this.n[0], 0, -this.n[1]), P = V(...p); if (l.fresh && this.pose) { l.fresh = false; const at = this.pose.ends[n].clone().add(P); return n < 2 ? at.addScaledVector(d, 0.045).add(V(0, 0.1, 0)) : at.addScaledVector(d, 0.165).add(V(0, -0.05, 0)); }
    if (n < 2) return l.at.clone(); if (l.was) return l.was.rel.clone().add(P).addScaledVector(d, 0.165).add(V(0, -0.05, 0)); const at = wp(n < 2 ? body.arm[n].hand : body.B((n === 2 ? 'Left' : 'Right') + 'Foot')); return at.add(V(-this.n[0], 0, -this.n[1]).multiplyScalar(n < 2 ? 0.05 : 0.16));
  }

  step(dt, body) {
    if (this.live) { this.on = Math.min(1, this.on + dt / 0.2); return true; } if (this.tricks.act || this.tricks.live) { this.on = 0; return false; } if (this.on > 0) this.on = Math.max(0, this.on - dt / 0.22); return this.on > 0;
  }

  // Hips, back, head and legs. The arms follow in hands(), after the gun has had its say.
  over(body, player, dt, look) {
    if (!this.on) return; const R = body.retarget, B = body.B, rest = body.rest, hips = B('Hips'), order = R.order.map((n) => R.bones[n === 'LeftToe' ? 'LeftToeBase' : n === 'RightToe' ? 'RightToeBase' : n]).filter(Boolean), p = player.p, from = this.live && this.on < 1 && this.pose, was = order.map((b, n) => (from ? from.q[n] : b.quaternion).clone()), home = from ? from.hips.clone().add(V(...p)) : wp(hips);
    if (this.live) this.#reach(dt, player, body); const L = this.limbs, h = this.hop, up = h?.up ? h.t : 0, d = V(-this.n[0], 0, -this.n[1]), right = V(this.right[0], 0, this.right[1]), turn = turnY(this.turned);
    // the body hangs between its hands: it leans to the side that holds and rises as they pull
    const held = [0, 1].map((n) => (L[n].t >= 1 ? 1 : 0.35)), w = held[0] + held[1], mid = L[0].at.clone().multiplyScalar(held[0] / w).addScaledVector(L[1].at, held[1] / w).sub(V(...p)), side = clamp(mid.dot(right), -0.3, 0.3), leap = h && h.arc > 0.2 ? Math.sin(Math.PI * h.t) : 0;
    this.bob.lerp(V(side * 0.42, clamp((mid.y - HANDS) * 0.3, -0.08, 0.1), 0), 1 - Math.exp(-dt * 8)); const dangling = L[2].kind === 'hang' && L[3].kind === 'hang'; this.hang = damp(this.hang ?? 0, dangling && this.live ? 1 : 0, 8, dt); this.sway += ((this.swayV = ((this.swayV ?? 0) - this.sway * 26 * dt - player.v[this.j] * this.r * dt * 0.9) * Math.exp(-dt * 1.6)) * dt); this.sway = clamp(this.sway, -0.5, 0.5);
    const crouch = Math.sin(Math.PI * clamp((up - 0.35) / 0.65, 0, 1)), lean = lerp(lerp(0.05, -0.04, this.hang), 0.75, up > 0 ? smoothstep(up, 0.15, 0.5) * (1 - smoothstep(up, 0.62, 1)) : 0), roll = -this.bob.x * 0.5 + this.sway * this.hang; const free = turn.clone().multiply(turnX(lean)).multiply(Q().setFromAxisAngle(V(0, 0, 1), roll));
    const clip = this.#clip(dt); if (clip) { const pose = { pos: [], rot: [] }; pose.pos[1] = [0, 0, 0]; this.tricks.bones.forEach((_, n) => { const q = turn.clone().multiply(this.tricks.turn(clip, this.f, n)); pose.rot[n + 1] = [q.w, q.x, q.y, q.z]; }); const keep = hips.position.clone(); R.apply(pose); hips.position.copy(keep); hips.updateMatrixWorld(true); }
    else { for (const b of order) if (!/Shoulder|Arm|Hand/.test(b.name)) b.quaternion.copy(rest[b.name.replace('mixamorig', '')].l); setWorld(hips, free.clone().multiply(rest.Hips.q)); }
    const at = V(...p).addScaledVector(d, lerp(0.1 - 0.07 * leap, 0.02, up)).addScaledVector(right, this.bob.x * (1 - up)); at.y += lerp(body.stand - 0.06 + this.bob.y - 0.05 * leap, body.stand - 0.36 * crouch, smoothstep(up, 0, 0.3)); hips.position.copy(hips.parent.worldToLocal(at)); hips.updateMatrixWorld(true);
    if (!clip) { const twist = clamp((L[1].at.y - L[0].at.y) * 0.55, -0.22, 0.22); for (const [n, a, b] of [['Spine', -0.05, 0.2], ['Spine1', -0.04, 0.4], ['Spine2', -0.03, 0.4]]) { const x = B(n); setWorld(x, turn.clone().multiply(turnX(a - 0.1 * leap)).multiply(Q().setFromAxisAngle(V(0, 0, 1), twist * b - roll * 0.4)).multiply(turn.clone().invert()).multiply(wq(x))); } }
    { const s = V(); for (const A of body.arm) { const l = L[A.k]; if (l.kind === 'air' || l.t < 0.8 || up > 0.5) continue; const to = l.at.clone().addScaledVector(d, -0.05); to.y -= l.kind === 'edge' ? -0.03 : 0.1; to.sub(wp(A.up)); const over = to.length() - (A.a + A.b) * 1.0; if (over > 0) s.addScaledVector(to.normalize(), over); } this.ease = (this.ease ?? V()).lerp(s.clampLength(0, 0.3), 1 - Math.exp(-dt * 22)); { const into = this.ease.dot(d); if (into > 0.05) this.ease.addScaledVector(d, 0.05 - into); } at.add(this.ease); hips.position.copy(hips.parent.worldToLocal(at)); hips.updateMatrixWorld(true); } // she comes to the hold by what her arms lack
    { const y = clamp(wrap(look.yaw + Math.PI - this.turned), -1.15, 1.15), x = clamp(look.pitch, -0.8, 0.7); for (const [n, f] of [['Neck', 0.45], ['Head', 1]]) { const b = B(n); setWorld(b, turn.clone().multiply(turnY(y * f)).multiply(turnX(-x * f * 0.85)).multiply(rest[n].q)); } } // she looks where the player looks
    const settle = () => { if (this.on >= 1) return; order.forEach((b, n) => { if (from && /Leg|Foot|Toe/.test(b.name)) return; b.quaternion.copy(was[n].slerp(b.quaternion, from && /Shoulder|Arm|Hand/.test(b.name) ? 0 : this.on)); }); at.lerp(home, 1 - this.on); hips.position.copy(hips.parent.worldToLocal(at)); hips.updateMatrixWorld(true); };
    if (from) { settle(); [0, 1].forEach((a) => { const l = L[2 + a]; if (!l.was) l.was = { kind: 'start', rel: this.pose.ends[2 + a].clone(), q: this.pose.feet[a].clone(), hint: this.pose.knees[a].clone() }; const s = a ? 'Right' : 'Left', mem = (body.bends ??= {}); if (!mem[s] || mem[s].tick < body.tick - 1) mem[s] = { v: this.pose.knees[a].clone(), d: this.pose.legs[a].clone(), tick: body.tick - 1 }; }); }
    const put = (s, l, kind, goal, q, hint) => { // from standing on a hold to hanging, or back, the foot swings over
      if (!this.live && l.was) return leg(body, s, l.was.rel.clone().add(home0), l.was.q, l.was.hint); // she has let go: the pose goes with her while it fades
      const rel = goal.clone().sub(home0); if (l.was && l.was.kind !== kind) { l.old = l.was; l.swap = 0; } l.swap = Math.min(1, (l.swap ?? 1) + dt / 0.26);
      if (l.old && l.swap < 1) { const e = smoothstep(l.swap, 0, 1); rel.lerpVectors(l.old.rel, rel, e); q = l.old.q.clone().slerp(q, e); const a = l.old.hint.clone().normalize(); hint = a.clone().applyQuaternion(Q().slerp(swing(a, hint.clone().normalize()), e)); }
      l.was = { kind, rel: rel.clone(), q: q.clone(), hint: hint.clone() }; leg(body, s, rel.add(home0), q, hint); }, home0 = V(...p);
    ['Left', 'Right'].forEach((s, a) => { const l = L[2 + a], out = right.clone().multiplyScalar(a ? 1 : -1), foot = rest[s + 'Foot'].q; if (l.kind === 'hang' || l.kind === 'air') { if (clip) return; const g = at.clone().addScaledVector(out, 0.1).add(V(0, -body.stand * 0.86, 0)).addScaledVector(d, -0.05 - 0.05 * a + 0.05 * Math.sin(this.t * 2.1 + a * 2)).addScaledVector(right, this.sway * 0.5); put(s, l, 'hang', g, turn.clone().multiply(turnX(0.75)).multiply(foot), d.clone().multiplyScalar(1).addScaledVector(out, 0.2)); return; }
      const top = l.kind === 'top' ? smoothstep(l.t, 0.2, 1) : 0, goal = l.at.clone().addScaledVector(d, lerp(-0.165, -0.04, top)); goal.y += lerp(0.05, rest[s + 'Foot'].p.y, top); const spread = lerp(0.34, 0.08, top); put(s, l, 'hold', goal, turn.clone().multiply(turnY((a ? -1 : 1) * spread)).multiply(turnX(lerp(-0.3, 0, top))).multiply(foot), d.clone().multiplyScalar(lerp(0.75, -0.4, h?.via ? 1 - smoothstep(h.t, 0.55, 1) : 0)).addScaledVector(out, lerp(0.75, 0.15, top)).add(V(0, 0.35, 0))); });
    if (!from) settle();
    this.tricks.keep(body, at, p);
  }
  // The recording for what she is doing, if there is one, and the frame of it.
  #clip(dt) { const [x, y] = this.v, h = this.hop, kind = h && !h.up && h.arc > 0.2 ? 'climbleap' : Math.hypot(x, y) < 0.15 ? (this.hang > 0.5 ? 'hangidle' : 'climbidle') : Math.abs(x) > Math.abs(y) ? 'climbside' : y > 0 ? 'climbup' : 'climbdown'; const all = this.tricks.clips.filter((c) => c.kind === kind), c = all.find((c) => !!c.flip === (kind === 'climbside' && x < 0)) ?? all[0]; if (!c || h?.up) { this.f = 0; return null; } if (this.playing !== c) { this.playing = c; this.f = 0; } this.f = h ? h.t * (c.frames - 1.01) : (this.f + dt * 60 * clamp(Math.hypot(x, y) || 1, 0.4, 1.6)) % (c.frames - 1.01); return c; }

  hands(body, player) {
    this.miss = [0, 0]; if (!this.live && this.tricks.enabled) { const R = body.retarget; const knee = (s) => { const A = wp(body.B(s + 'UpLeg')), C = wp(body.B(s + 'Foot')); return wp(body.B(s + 'Leg')).sub(A.add(C).multiplyScalar(0.5)).normalize(); }; this.pose = { feet: ['Left', 'Right'].map((s) => wq(body.B(s + 'Foot'))), knees: ['Left', 'Right'].map(knee), legs: ['Left', 'Right'].map((s) => wp(body.B(s + 'Foot')).sub(wp(body.B(s + 'UpLeg'))).normalize()), ends: [...body.arm.map((A) => wp(A.hand)), wp(body.B('LeftFoot')), wp(body.B('RightFoot'))].map((v) => v.sub(V(...player.p))), hips: wp(body.B('Hips')).sub(V(...player.p)), q: R.order.map((n) => R.bones[n === 'LeftToe' ? 'LeftToeBase' : n === 'RightToe' ? 'RightToeBase' : n]).filter(Boolean).map((b) => b.quaternion.clone()) }; if (!this.on) for (const l of this.limbs) l.was = l.old = null; } if (!this.on) return; const d = V(-this.n[0], 0, -this.n[1]), right = V(this.right[0], 0, this.right[1]); for (const A of body.arm) {
      const l = this.limbs[A.k], out = right.clone().multiplyScalar(A.k ? 1 : -1); let w = this.on; if (this.hop?.up) w *= 1 - smoothstep(this.hop.t, 0.66, 0.9); const S = wp(A.up); if (l.kind === 'air' && this.live) l.at.lerp(S.clone().add(V(0, 0.42, 0)).addScaledVector(d, 0.15), 0.22); if (w < 0.01) continue; const edge = l.kind === 'edge' ? smoothstep(l.t, 0.3, 1) : 0, F = V(0, 1, 0).addScaledVector(d, 0.28).lerp(d.clone().add(V(0, -0.25, 0)), edge).addScaledVector(out, -0.12).normalize();
      const q = basis(F, out).multiply(A.frame.clone().invert()).multiply(body.rest[A.s + 'Hand'].q), goal = l.at.clone().addScaledVector(d, lerp(-0.045, -0.055, edge)); goal.y += lerp(-0.1, 0.035, edge); const P = V(...player.p), rel = goal.clone().sub(P), kind = l.kind === 'edge' ? 'edge' : l.kind === 'air' ? 'air' : 'face';
      if (!this.live && l.was) { const e = 1 - this.on; goal.copy(P).add(l.was.rel).lerp(wp(A.hand), e); q.copy(l.was.q).slerp(wq(A.hand), e); w *= smoothstep(this.on, 0, 0.6); rel.copy(l.was.rel); } // let go: the hand comes back to where it would be by now
      else if (l.was && l.was.kind !== kind) { l.old = l.was; l.swap = 0; } l.swap = Math.min(1, (l.swap ?? 1) + 1 / 60 / 0.2); if (this.live && l.old && l.swap < 1) { const e = smoothstep(l.swap, 0, 1); goal.copy(P).add(l.old.rel.clone().lerp(rel, e)); q.copy(l.old.q.clone().slerp(q, e)); } if (this.live || !l.was) l.was = { kind, rel: goal.clone().sub(P), q: q.clone() };
      const L = A.a + A.b; if (w < 0.01) continue;
      body.limb(A, goal, q, out.clone().multiplyScalar(0.75).add(V(0, -0.8, 0)).addScaledVector(d, -0.25), w); const bend = edge > 0.5 ? [0.55, 0.75, 0.35] : [0.35, 0.8, 0.5], open = l.t < 1 ? 0.45 : 1; A.curl.forEach((js, n) => js.forEach(({ b, l, axis }, m) => b.quaternion.slerp(l.clone().multiply(Q().setFromAxisAngle(axis, (n === 4 ? 0.25 : bend[m]) * open)), w))); A.hand.updateMatrixWorld(true); this.miss[A.k] = l.t < 1 || l.swap < 1 ? 0 : wp(A.hand).distanceTo(goal);
    }
  }
}
