// Recorded jumps (Storror's motion capture, see tools/leap_clips.py), laid over the running body from take-off to the first steps after
// landing. The flight is the player's: the clip is played by how much of it is over, so she comes down in the pose she was recorded landing in.
import * as THREE from 'three/webgpu';
import { V, Q, turnY, wq } from './body.js';
const { clamp, damp, smoothstep, lerp } = THREE.MathUtils, LEGS = /Leg|Foot|Toe/, HEAD = /Neck|Head/, BONE = { LeftToe: 'LeftToeBase', RightToe: 'RightToeBase' };

export class Leaps {
  static async load() { const r = await fetch('/data/leaps.bin'); if (!r.ok) throw new Error('public/data/leaps.bin is missing. Run: python tools/leap_clips.py'); return new Leaps(await r.arrayBuffer()); }
  constructor(buf) {
    const dv = new DataView(buf), n = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))); this.dv = dv; this.at = 8 + n; this.bones = head.bones; this.row = 12 + head.bones.length * 8; this.clips = head.clips;
    this.on = this.u = this.t = this.gap = this.way = this.head = 0; this.mix = 0; this.up = 1; this.back = false; this.clip = null; this.live = false; this.last = '';
  }
  turn(c, f, j) { // world turn of a bone, flying towards +z
    f = clamp(f, 0, c.frames - 1.001); const i = Math.floor(f), d = this.dv, q = (k) => { const o = this.at + (c.start + k) * this.row + 12 + j * 8; return new THREE.Quaternion(d.getInt16(o + 2, true), d.getInt16(o + 4, true), d.getInt16(o + 6, true), d.getInt16(o, true)).normalize(); };
    return q(i).slerp(q(i + 1), f - i);
  }
  // Backwards a running jump is played from its end to its start: she pushes off the front foot and lands on the one behind.
  get frame() { const c = this.clip, [a, b, s] = this.back ? [c.down, c.up, -1] : [c.up, c.down, 1]; return this.live ? lerp(a, b, this.u) : b + s * (this.t * 60) - this.gap * Math.exp(-this.t * 16); }

  // Of the jumps that suit her speed, the one whose legs are nearest to where hers are; not the same one twice running if another is nearly as near.
  #choose(body, kind, yaw) {
    const home = turnY(yaw + Math.PI).invert(), legs = ['LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg'], R = body.retarget, down = V(0, -1, 0), un = (n) => body.rest[n].q.clone().invert(), now = legs.map((n) => down.clone().applyQuaternion(home.clone().multiply(wq(body.B(n))).multiply(un(n))));
    const near = (c) => legs.reduce((s, n, i) => s + now[i].distanceTo(down.clone().applyQuaternion(this.turn(c, this.back ? c.down : c.up, this.bones.indexOf(n)).multiply(R.C[n]).multiply(R.restRot[n]).multiply(un(n)))), 0);
    return this.clips.filter((c) => c.kind === kind).map((c) => [c, near(c) + (c.name === this.last ? 0.35 : 0)]).sort((a, b) => a[1] - b[1])[0][0];
  }

  // `facing`: her body stays with the view; otherwise she faces where she goes.
  step(dt, body, player, yaw, facing) {
    const { v, p, walk: w } = player, off = w.dive > 0 || w.floorPose > 0 || w.slide > 0 || !!player.tricks?.act || !!player.tricks?.live && player.tricks.on > 0.95;
    if (!this.live && this.was && !player.ground && v[1] > 2.5 && !off && !player.tricks?.live) {
      this.mix = this.on > 0.05 && this.out ? 1 : 0; this.from = this.out; if (!this.on) this.up = 1 - smoothstep(w.low, 0.15, 0.7); // off again before the last landing is over: carry on from that pose
      const run = Math.hypot(v[0], v[2]) > 2.6, wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x)), to = wrap(Math.atan2(-v[0], -v[2]) - yaw), f = V(0, 0, 1).applyQuaternion(wq(body.B('Hips')).multiply(body.rest.Hips.q.clone().invert()));
      this.back = run && facing && Math.abs(to) > 1.8; const turn = this.back ? to - Math.sign(to) * Math.PI : to; this.facing = facing; // sideways the hips turn into it as far as they do in a run (gait.js)
      this.way = !run ? wrap(Math.atan2(-f.x, -f.z) - yaw) : facing ? clamp(turn * 0.86, -1.22, 0.98) : to; this.head = yaw + this.way; this.clip = this.#choose(body, run ? 'run' : 'stand', this.head); this.last = this.clip.name; this.live = true; this.u = this.t = this.gap = 0;
    }
    this.was = player.ground; if (!this.clip) return; this.mix = damp(this.mix, 0, 18, dt); this.up = damp(this.up, 1 - smoothstep(w.low, 0.15, 0.7), 16, dt); if (off) this.live = false; if (this.facing) { const d = yaw + this.way - this.head; this.head += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-14 * dt)); } // the legs come round after the view
   
    if (this.live) { // seconds until she lands, by the pull in player.js, on whatever is there where she will come down
      const up = Math.max(0, v[1]), peak = p[1] + (up * up) / 26, fall = (h) => up / 13 + (Math.sqrt(Math.max(0, (v[1] < 0 ? v[1] * v[1] : 0) + 33.2 * (peak - h))) + Math.min(0, v[1])) / 16.6; let floor = player.floorAt(p[0], p[2], p[1] + 0.33); const t = fall(floor); floor = Math.max(floor, player.floorAt(p[0] + v[0] * t, p[2] + v[2] * t, peak + 0.1));
      this.u = Math.min(1, this.u + Math.min(dt * 4.5, ((1 - this.u) * dt) / Math.max(dt, fall(Math.min(floor, peak))))); if (player.ground) { const f = this.frame; this.live = false; this.t = this.gap = 0; this.gap = this.frame - f; }
    } else this.t += dt; this.ride = this.live ? smoothstep(this.u, 0, 0.3) * (1 - smoothstep(this.u, 0.55, 1)) : damp(this.ride ?? 0, 0, 11, dt); // set down early, on a ledge, she sinks into the landing rather than dropping
    const hold = this.clip.kind === 'run' ? 0.09 : Math.hypot(v[0], v[2]) > 1.5 ? 0.03 : 0.12; this.on = off ? damp(this.on, 0, 22, dt) : this.live ? damp(this.on, 1, 24, dt) : this.t < hold ? this.on : damp(this.on, 0, 13, dt); if (!this.live && this.on < 0.01) { this.on = 0; this.clip = null; }
  }

  // Lays the pose over the running one, right after the retargeting. Seen through her own eyes only the legs move, so the view stays level.
  over(body, player, first) {
    const c = this.clip; if (!c || !this.on) return false; const R = body.retarget, f = this.frame, hips = R.bones.Hips, home = hips.position.clone(), bone = (n) => R.bones[BONE[n] ?? n], was = R.order.map((n) => bone(n).quaternion.clone()), turn = turnY(this.head + Math.PI), k = body.scale, pose = { pos: [], rot: [] };
    pose.pos[1] = [0, 0, 0]; this.bones.forEach((_, j) => { const w = turn.clone().multiply(this.turn(c, f, j)); pose.rot[j + 1] = [w.w, w.x, w.y, w.z]; }); R.apply(pose); hips.position.copy(home);
    const arms = 1 - (body.armed ?? 1), on = this.on * this.up * (first ? 1 - smoothstep(this.live ? this.u : 1, 0.5, 0.95) : 1); // crouched in the air her legs are drawn up already. // her own view doesn't sink with the landing, so there the legs reach for the floor early
    R.order.forEach((n, i) => { const w = on * (LEGS.test(n) ? 1 : HEAD.test(n) || (n === 'Hips' && first) ? 0 : n === 'Hips' ? 1 : first ? 0 : arms); if (w < 1) { const to = bone(n).quaternion.clone(); bone(n).quaternion.copy(was[i]).slerp(to, w); } });
    if (this.mix > 0.01) R.order.forEach((n, i) => { if (LEGS.test(n) || !first) bone(n).quaternion.slerp(this.from[i], this.mix); }); this.out = R.order.map((n) => bone(n).quaternion.clone());
    if (!first) { // how high the hips are above the lower foot: as recorded where she leaves the floor and meets it, riding higher in between while the knees come up
      const i = Math.floor(clamp(f, 0, c.frames - 1.001)), reach = lerp(c.reach[i], c.reach[i + 1], clamp(f - i, 0, 1)) * k, mid = this.ride ?? 0, at = hips.parent.localToWorld(home.clone()); at.y = lerp(at.y, player.p[1] + lerp(reach, Math.max(reach, body.stand), mid), on); hips.position.copy(hips.parent.worldToLocal(at));
    }
    hips.updateMatrixWorld(true); return on > 0.5;
  }
}
