// Parkour: vaults, climbs, ledges, wall runs, rolls and flips, recorded (tools/move_clips.py) and fitted to whatever stands there.
// Space does it when something is in reach, and jumps when nothing is. For a vault or a climb, three things are worked out, much as Storror
// Parkour Pro does it. The line over the thing: any line will do, square on, at a slant or across a corner. The recording and the frame of it to
// begin with: the one whose legs are where hers are, move as hers do, and reach the edge as she does. And the path of the hips: it starts with the
// place and the speed she has, bends so that the hands meet the edge and again so that the feet meet the floor beyond, and ends in the direction
// she was going. The capsule follows that path. The recorded pose is laid over the running one, as in leaps.js, the hands are put on the edge, and
// at the end the running picks up on the foot she comes down on.
import * as THREE from 'three/webgpu';
import { V, Q, turnY, wq, wp } from './body.js';
import { Climb } from './climb.js';
import { Balance } from './balance.js';
const { clamp, damp, smoothstep, lerp } = THREE.MathUtils, BONE = { LeftToe: 'LeftToeBase', RightToe: 'RightToeBase' }, REACH = [0.03, 0.09, 0.08], wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
export const LIMIT = { step: 0.34, vault: 1.28, thin: 1.5, deep: 2.7, over: 1.95, climb: 3.7, drop: 2.6 }; // metres: what is low enough to step on, vault, climb; how thick a thing is still vaulted, and in two leaps; how deep it may go down beyond
const FAN = [[0, 0], [0, 0.22], [0, -0.22], [0.16, 0], [-0.16, 0], [0.34, 0], [-0.34, 0], [0.55, 0], [-0.55, 0]], rot = (d, a) => [d[0] * Math.cos(a) - d[1] * Math.sin(a), d[0] * Math.sin(a) + d[1] * Math.cos(a)], yawOf = (d) => Math.atan2(d[0], d[1]), OVER = { vault: 1, spin: 1, over: 1, double: 1 }; // where she looks for something: ahead, at both shoulders, then to the sides

export class Parkour {
  static async load() { const r = await fetch('/data/parkour.bin'); if (!r.ok) throw new Error('public/data/parkour.bin is missing. Run: python tools/move_clips.py'); return new Parkour(await r.arrayBuffer()); }
  constructor(buf) {
    const dv = new DataView(buf), n = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))); this.dv = dv; this.at = 8 + n; this.bones = head.bones; this.row = 12 + head.bones.length * 8 + 24;
    const other = (b) => (b.startsWith('Left') ? 'Right' + b.slice(4) : b.startsWith('Right') ? 'Left' + b.slice(5) : b); this.swap = head.bones.map((b) => head.bones.indexOf(other(b)));
    const other2 = (l) => l && [l[1], l[0]].map((h) => h && [h[0], h[1], -h[2], h[3], h[4]]), flip = (c) => ({ ...c, flip: true, hands: other2(c.hands), again: other2(c.again) }); this.clips = head.clips.flatMap((c) => [c, flip(c)]); this.k = 1; for (const c of this.clips) this.#study(c);
    this.k = 1; this.on = 0; this.act = this.clip = null; this.f = 0; this.due = this.held = this.rollFor = this.left = 0; this.put = false; this.last = ''; this.enabled = true; this.spin = true; this.count = 0; this.told = () => {}; this.wall = null; this.planted = [0, 0]; this.sag = V(); this.head = { pitch: 0, roll: 0 }; this.climb = new Climb(this); this.balance = new Balance(this);
  }

  hip(c, i) { const o = this.at + (c.start + clamp(Math.round(i), 0, c.frames - 1)) * this.row, d = this.dv; return [d.getFloat32(o, true) * (c.flip ? -1 : 1) * this.k, d.getFloat32(o + 4, true) * this.k, d.getFloat32(o + 8, true) * this.k]; }
  // Toe, ankle and knee of both legs: [height, along]
  feet(c, i) { const o = this.at + (c.start + clamp(i, 0, c.frames - 1)) * this.row + 12 + this.bones.length * 8; return [0, 1, 2, 3, 4, 5].map((j) => [this.dv.getInt16(o + j * 4, true) * 0.001 * this.k, this.dv.getInt16(o + j * 4 + 2, true) * 0.001 * this.k]); }
  turn(c, f, j) {
    f = clamp(f, 0, c.frames - 1.001); const i = Math.floor(f), b = c.flip ? this.swap[j] : j, s = c.flip ? -1 : 1, d = this.dv, q = (k) => { const o = this.at + (c.start + k) * this.row + 12 + b * 8; return new THREE.Quaternion(d.getInt16(o + 2, true), s * d.getInt16(o + 4, true), s * d.getInt16(o + 6, true), d.getInt16(o, true)).normalize(); };
    return q(i).slerp(q(i + 1), f - i);
  }
  track(a, f) { f = clamp(f, 0, a.length - 1.001); const i = Math.floor(f); return lerp(a[i], a[i + 1], f - i); }

  // What the matching needs of a clip: when the hands touch and leave, where the hips are, and at each frame ankles and knees as seen from the
  // hips [height, along] with the speed of the ankles.
  #study(c) {
    const h = c.hands.filter(Boolean), n = c.frames; c.hit = h.length ? Math.min(...h.map((x) => x[0])) : c.down; c.off = h.length ? Math.max(...h.map((x) => x[1])) : c.down; c.z = []; c.legs = []; const raw = [...Array(n).keys()].map((i) => { const p = this.hip(c, i), f = this.feet(c, i), l = c.flip ? 3 : 0, r = 3 - l; c.z.push(p[2]); return [f[l + 1], f[r + 1], f[l + 2], f[r + 2]].flatMap(([y, z]) => [y - p[1], z - p[2]]); });
    c.go = Math.max(0.5, ((c.z[c.down] - c.z[c.up]) * 60) / Math.max(1, c.down - c.up)); // how fast it crosses, by itself
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); c.legs.push([...raw[i], ...[0, 1, 2, 3].map((j) => ((raw[b][j] - raw[a][j]) * 60) / Math.max(1, b - a))]); }
  }
  // The same of her, as she runs.
  #look(body, player, dt) {
    const h = wp(body.B('Hips')), sp = Math.hypot(player.v[0], player.v[2]), d = sp > 1 ? [player.v[0] / sp, player.v[2] / sp] : this.fore ?? [0, 1], k = body.scale, l = ['LeftFoot', 'RightFoot', 'LeftLeg', 'RightLeg'].flatMap((n) => { const q = wp(body.B(n)).sub(h); return [q.y / k, (q.x * d[0] + q.z * d[1]) / k]; }), was = this.legs; if (!(dt > 0)) return;
    this.legs = [...l, ...[0, 1, 2, 3].map((j) => (was ? lerp(was[8 + j], clamp((l[j] - was[j]) / dt, -9, 9), 0.6) : 0))];
  }
  // How far her legs are from frame `i` of the clip: about 0.1 for the same moment of a stride, 2 for the opposite one.
  #apart(c, i, rate) { const a = this.legs, b = c.legs[i]; if (!a) return 0; let s = 0; for (let j = 0; j < 8; j++) s += (a[j] - b[j]) ** 2; for (let j = 8; j < 12; j++) s += (a[j] - b[j] * rate) ** 2 * 0.008; return s; }

  // What stands in the way along `d` from `p`: the nearest box, with whatever is stacked on it or stands right behind it.
  ahead(player, p, d, far, pad = 0.06) {
    const found = []; for (const b of player.boxes) {
      const top = b.max[1] - p[1]; if (top < 0.05 || b.min[1] > p[1] + LIMIT.climb + 0.6) continue; let a = -1e9, z = 1e9, side = 0;
      for (const [i, v] of [[0, d[0]], [2, d[1]]]) { const lo = b.min[i] - pad - p[i], hi = b.max[i] + pad - p[i]; if (Math.abs(v) < 1e-5) { if (lo > 0 || hi < 0) { a = 1e9; } continue; } const t0 = (v > 0 ? lo : hi) / v, t1 = (v > 0 ? hi : lo) / v; if (t0 > a) { a = t0; side = i; } z = Math.min(z, t1); }
      if (a >= z || z < 0.05 || a > far + 0.6 || a < -0.3) continue; found.push({ a, z, top, low: b.min[1] - p[1], side, b });
    }
    found.sort((x, y) => x.a - y.a); const first = found.find((o) => o.top > LIMIT.step && o.low < 1.05 && o.a <= far); if (!first) return null;
    let { top, a, z, side } = first; for (let go = true; go; ) { go = false; for (const o of found) if (o.top > top + 0.02 && o.a < a + 0.5 && o.low < top + 0.45) { if (o.a > a + 0.12 || o.a < a) { a = o.a; side = o.side; } top = o.top; z = o.z; go = true; } } // steps up to a higher edge: that one counts
    for (let go = true; go; ) { go = false; for (const o of found) if (o.z > z + 0.01 && o.a < z + 0.3 && o.top > top - LIMIT.step && o.top < top + 0.05) { z = o.z; go = true; } }
    const n = side ? [0, -Math.sign(d[1])] : [-Math.sign(d[0]), 0]; return { top, a, z, n, cos: -(d[0] * n[0] + d[1] * n[1]), box: first.b };
  }

  // The line over it, or up it, and the clips that would do; or null. `gun`: her right hand is taken. `out`: where she means to go afterwards.
  plan(player, d, speed, far, how) {
    const p = [...player.p], done = new Set(); for (const [turn, off] of FAN) {
      const r = rot(d, turn), q = off ? [p[0] - d[1] * off, p[1], p[2] + d[0] * off] : p, o = this.ahead(player, q, r, turn ? far * 0.7 : far); if (!o || o.top > LIMIT.climb || o.cos < 0.16 || Math.abs(Math.sin(turn)) * o.a > 0.6) continue;
      const id = o.n + ',' + o.top; if (done.has(id) && !turn) continue; done.add(id); const m = this.#line(player, p, q, r, o, speed, d, how); if (m) return m; if (!turn && !off && o.top > LIMIT.over) break; // a wall too high to go over: not round it either
    } return null;
  }
  #line(player, p, q, r, o, speed, d, { gun, first, out }) {
    const { n, top } = o, t = [-n[1], n[0]], i = n[0] ? 2 : 0, b = o.box, C = [q[0] + r[0] * (o.a + 0.06 / o.cos), q[2] + r[1] * (o.a + 0.06 / o.cos)], j = i ? 1 : 0, wide = b.max[i] - b.min[i], to = wide < 0.52 ? (b.min[i] + b.max[i]) / 2 : clamp(C[j], b.min[i] + 0.26, b.max[i] - 0.26); C[j] += clamp(to - C[j], -0.4, 0.4); // both hands find room, even close to a corner
    const straight = [-n[0], -n[1]], side = straight[0] * r[1] - straight[1] * r[0], angle = Math.acos(clamp(o.cos, -1, 1)) * (side > 0 ? 1 : -1), y = p[1] + top;
    const go = (most, part = 1) => { const slant = clamp(angle * part, -most, most), way = rot(straight, slant), cos = Math.cos(slant), at = (z) => [C[0] + way[0] * z, C[1] + way[1] * z], dist = (C[0] - p[0]) * way[0] + (C[1] - p[2]) * way[1], x = this.ahead(player, [C[0] - way[0] * 0.3, p[1], C[1] - way[1] * 0.3], way, 0.6, 0.002), thick = x ? Math.max(0.02, x.z - Math.max(x.a, 0.2)) : 0.1; return { way, slant, cos, dist, lat: Math.abs((C[0] - p[0]) * way[1] - (C[1] - p[2]) * way[0]), at, top, y, thick, C, n, t, box: b, out, room: (z, h, tall) => { const [u, w] = at(z); return !player.hits(u, h, w, tall); } }; };
    const pick = (g, kinds, ok, extra) => { let l = this.clips.filter((c) => (this.only ? c.name === this.only : kinds.includes(c.kind) && ok(c))); if (this.only && l.some(ok)) l = l.filter(ok); return l.length ? { ...g, ...extra, clips: l } : null; }, tall = 1.6;
    if (top > 0.4 && top <= LIMIT.over) for (const part of Math.abs(angle) > 0.15 ? [1, 0.5, 0] : [1]) { // over it
      const g = go(top > LIMIT.vault ? 0.34 : 0.87, part), { thick, cos } = g, deep = thick >= LIMIT.thin; if (thick > LIMIT.deep || (deep && !(top > 0.62 && top <= LIMIT.vault && speed > 4.4))) continue; const far = Math.max(1.5, thick + 0.35 + 0.4 / cos), [x, z] = g.at(far), floor = player.floorAt(x, z, y - 0.2) - p[1], down = top - floor;
      if (!(down > 0.36 && !(top < 0.75 && floor < -LIMIT.drop) && g.room(0.1, y + 0.04, 0.8) && g.room(thick / 2, y + 0.04, 0.8) && g.room(thick + 0.35, y + 0.04, 0.8) && g.room(far, p[1] + floor + 0.02, 1.3))) continue;
      const one = (c) => !!c.hands[0] && !c.hands[1], left = (c) => c.hands[0] && (!c.hands[1] || c.hands[0][0] < c.hands[1][0] - 6), extra = { floor, free: floor < -0.4 };
      if (top <= LIMIT.vault) { const both = this.dice < (gun ? 0.3 : 0.6) || thick > 0.75, m = pick(g, deep ? ['double'] : !gun && !first && speed > 5 && Math.abs(g.slant) < 0.4 && (this.dice * 7) % 1 < 0.2 ? ['spin'] : thick > 1.2 && speed > 4.4 ? ['vault', 'double'] : ['vault'], (c) => (gun ? (both ? c.hands[0] && c.hands[1] && !c.flip : left(c)) : true) && (thick < (speed > 6.5 ? 1.05 : 0.6) || !one(c)) && Math.abs(c.top * this.k - top) < 0.5 && (c.rise > -0.5 || floor < -0.5), extra); if (m) return m; }
      else if (speed > 3.5 && thick < 0.9) return pick(g, ['over'], () => true, extra);
    }
    for (const part of Math.abs(angle) > 0.3 ? [1, 0] : [1]) { // up onto it
      const low = top < 0.62, g = go(low ? 0.9 : top <= 1.32 && speed > 2.4 ? 0.6 : 0.26, part); if (!g.room(0.42 / g.cos, y + 0.04, tall)) continue; const extra = { floor: top, free: false };
      const deep = (z) => { const [x, w] = g.at(z); return player.floorAt(x, w, y + 0.05) > y - LIMIT.step; }; // something to run on up there, not just an edge above a drop
      if (low) { if (speed > 3 && deep(0.7) && g.room(1.0, y + 0.04, tall)) return pick(g, ['step'], () => true, extra); continue; }
      if (top <= 1.32 && speed > 2.4 && deep(0.6) && g.room(1.2, y + 0.04, tall)) return pick(g, ['onto'], () => true, extra);
      if (!deep(0.6) && player.floorAt(...g.at(g.thick + 0.6), y) < p[1] - LIMIT.drop) continue; const s = Math.abs(g.slant) > 0.26 ? go(0.26, part) : g; return pick(s, ['climb'], (c) => (top < 1.36 ? c.top < 1 : top < 2.45 ? c.top > 1.4 && c.top < 2 : top < 2.75 ? c.top > 1.7 && c.top < 2 : c.top > 3), extra);
    } return null;
  }

  // The clip and the frame to begin it with. The lower the cost the less has to be bent: how far she still has to go against how far the clip goes
  // until the hands touch, her speed against its speed, her legs against its legs, and what stands there against what it was recorded on.
  match(m, speed) {
    let best = null; const v = Math.max(speed, 1.3), k = this.k, near = Math.sign(-m.slant) || 1; m.clips.forEach((c, at) => {
      const need = m.dist + c.z[c.hit] * k; let fixed = Math.abs(c.top * k - m.top) * 1.3 + (c.name === this.last ? 0.45 : 0) + ((this.dice * 97 + at * 0.618) % 1) * 0.4 + (c.kind === 'climb' ? 0 : Math.max(0, Math.log(v / (c.go * k * 1.35))) * 2.6); if (OVER[c.kind]) { fixed += Math.abs(clamp(c.z[c.down] * k - 0.55, 0.3, 9) - Math.max(m.thick, 0.3)) * 0.7 + (c.rise < -0.5 ? Math.abs(c.rise - m.floor) * 0.4 : m.free ? 0.25 : 0); const l = c.hands[0], r = c.hands[1], hand = !r || (l && l[0] < r[0] - 6) ? 1 : !l || r[0] < l[0] - 6 ? -1 : 0; fixed += Math.abs(m.slant) * (hand === near ? 0 : hand ? 0.9 : 0.6); } // the nearer hand goes down first
      for (let s = 0; s <= c.hit - 6; s += 2) {
        const go = (c.z[c.hit] - c.z[s]) * k; if (go < 0.05) continue; const st = Math.max(need, 0.05) / go; if (st > 1.75 || (st < 0.35 && s < c.hit - 6)) continue; const vc = (go * 60) / (c.hit - s), rate = Math.min(clamp(v / (vc * Math.max(st, 0.6)), 0.88, 1.6), Math.max(0.55, (c.hit - s) / 9.6)), time = (c.hit - s) / 60 / rate, haste = Math.hypot(Math.max(need, 0), m.lat * 1.5) / time / Math.max(v, 3.5), l = Math.log(st), q = Math.log(v / (vc * st * rate)); const over = OVER[c.kind] && c.hit < c.down ? ((m.thick + 0.42 / m.cos - c.z[c.hit] * k) * 60 * rate) / (c.down - c.hit) / Math.max(v, 3.5) : 0; if (haste > 1.35 || over > 1.6) continue; // nobody is flung at it, or over it: rather a moment later, or another move
        const legs = this.#apart(c, s, rate), fit = 2.4 * l * l + 1.2 * q * q + 0.8 * Math.log(rate) ** 2 + legs * 0.7 + Math.max(0, s - c.up) * 0.05 + Math.max(0, haste - 1) ** 2 * 8 + Math.max(0, over - 1.05) ** 2 * 5, cost = fit + fixed; if (!best || cost < best.cost) best = { c, s, st, rate, cost, fit, legs, time, need };
      }
    }); return best;
  }

  // Seconds until she lands, by the pull in player.js.
  fall(player) { const { p, v } = player, up = Math.max(0, v[1]), peak = p[1] + (up * up) / 26, time = (h) => up / 13 + (Math.sqrt(Math.max(0, (v[1] < 0 ? v[1] * v[1] : 0) + 33.2 * (peak - h))) + Math.min(0, v[1])) / 16.6, t = time(player.floorAt(p[0], p[2], p[1] + 0.33)); return time(Math.min(peak, player.floorAt(p[0] + v[0] * t, p[2] + v[2] * t, peak + 0.1))); }

  // Lays out the whole move before it begins: where the hips are, and which way she faces, at each recorded frame.
  begin(player, m, speed, say, { c, s, rate = 1, st = 1 }, from = false) {
    const { way, dist, top, thick } = m, n = c.frames, H = [...Array(n).keys()].map((i) => this.hip(c, i)), { hit, off, down } = c, over = !!OVER[c.kind], ix = [...Array(n).keys()], sum = (a, i, j) => { let t = 0; for (let k = i + 1; k <= j; k++) t += a[k]; return t; };
    const soft = (l, m) => l.map((_, i) => { let t = 0, w = 0; for (let j = Math.max(s, i - m); j <= Math.min(n - 1, i + m); j++) { t += l[j]; w++; } return w ? t / w : l[i]; }), wide = (l, m) => l.map((_, i) => Math.max(...l.slice(Math.max(0, i - m), i + m + 1)));
    if (!over && !from) rate = clamp(rate, 1, c.kind === 'climb' ? 1.5 : 1.6); let stop = Math.min(n - 1, down + (over ? 2 : 6)); const up_ = c.kind === 'climb' || c.kind === 'hang', last = over ? clamp(speed, 3, 9.6) : up_ ? clamp(speed * 0.8, 2.4, 6.6) : clamp(speed, 2.4, 9.2); // how fast she leaves it: as fast as she came, but for a climb
    const after = from ? 1.3 : up_ ? Math.max(rate, clamp(speed / 4.6, 1.35, 1.8)) : over ? Math.max(rate, clamp(speed / (c.go * this.k), 1, 1.6)) : Math.max(rate, clamp(speed / (c.go * this.k), 1.2, 1.7)), R = ix.map((i) => lerp(rate, after, smoothstep(i, hit, hit + 10))); // frames of it a frame
    // Along the line: stretched before the edge and beyond it, eased from one into the other. While a hand is down she can only go as far as the arm lets her.
    const slow = over ? clamp(0.72 / Math.max(0.05, H[off][2] - H[hit][2]), 0.8, Math.max(0.8, Math.min(st, 1.5))) : 1, out = over ? clamp(last / (c.vout * this.k * after), 0.75, 2.1) : clamp(last / (c.vout * this.k * after), 0.9, 1.45), q = soft(soft(ix.map((i) => (from ? 1 : i <= hit ? st : i <= off ? slow : out)), 5), 5), d = ix.map((i) => (i > s ? (H[i][2] - H[i - 1][2]) * q[i] : 0));
    if (!c.again || !over) for (let i = off + 1; i < n; i++) d[i] = lerp(d[i], last / 60 / R[i], smoothstep(i, down - 10, down + 2)); if (!from && !up_) for (let i = s + 1; i < n; i++) d[i] = i <= hit ? lerp(d[i], (dist + H[hit][2]) / (hit - s), 0.4) : Math.max(d[i], ((over && c.kind !== 'over' || c.kind === 'step' ? 0.86 : i > off ? 0.66 : c.kind === 'over' ? 0 : 0.3) * Math.min(speed, 9.2)) / 60 / R[i]); // what she brought she keeps: no stop on top
    const add = (i0, i1, more) => { if (i1 <= i0) return; const w = ix.map((i) => (i > i0 && i <= i1 ? Math.sin((Math.PI * (i - i0)) / (i1 - i0 + 1)) : 0)), t = sum(w, 0, n - 1); for (let i = i0 + 1; i <= i1; i++) d[i] += (more * w[i]) / t; };
    if (!from) add(s, hit, dist + H[hit][2] - sum(d, s, hit)); const Z = Array(n).fill(0), Y = Array(n); Z[s] = from ? H[s][2] : -dist; for (let i = s + 1; i < n; i++) Z[i] = Z[i - 1] + d[i]; if (over) { const more = thick + 0.42 / m.cos - Z[down]; if (more > 0) { add(hit, down - 1, more); for (let i = s + 1; i < n; i++) Z[i] = Z[i - 1] + d[i]; } }
    const base = top - c.top * this.k, end = m.floor - c.rise * this.k, start = from ? player.stood_ - H[s][1] : 0, up = Math.min(Math.max(s, c.up - 4), hit - 6);
    for (let i = 0; i < n; i++) Y[i] = H[i][1] + (from ? lerp(start, base, smoothstep(i, s, s + 18)) : i <= hit ? base * smoothstep(i, up, hit) : m.free ? base : lerp(base, end, smoothstep(i, off, down)));
    // no foot, ankle or knee through the thing: the path rises where one would be
    const slack = 0.12 * Math.abs(Math.tan(m.slant ?? 0)), need = Array(n).fill(0), hold = Array(n).fill(0); for (let i = s; i < n; i++) if (!from || i > s + 16) this.feet(c, i).forEach(([y, z], j) => { const at = z + Z[i] - H[i][2]; const lift = y + Y[i] - H[i][1]; const short = top + REACH[j % 3] + (over ? 0 : 0.03) - lift; if (short > 0 && at > -0.02 - slack && at < thick + 0.02 + slack && (over || j % 3 < 2 || i < off)) { if (short < 0.16 || at > 0.24 || (!over && i > off + 6)) need[i] = Math.max(need[i], short); else hold[i] = Math.max(hold[i], at + slack + 0.03); } else if (j % 3 === 0 && (at < 0 || !m.free)) need[i] = Math.max(need[i], (at < 0 ? 0 : m.floor) + 0.015 - lift); });
    const lift = soft(wide(need, 6), 6), back = soft(wide(hold, 5), 5); for (let i = s; i < n; i++) Z[i] -= Math.min(0.2, back[i]) * smoothstep(i, s, s + 5); // or she keeps a little further off until it is over
    for (let i = 0; i < n; i++) Y[i] += Math.min(over || i > off ? 0.6 : 0.12, lift[i]) * (from ? 1 : smoothstep(i, s, s + 5)) * (over && !m.free ? 1 - smoothstep(i, down - 6, down) : 1);
    for (let i = down; i > off; i--) Y[i - 1] = Math.min(Y[i - 1], Y[i] + (over && top > LIMIT.vault ? 99 : 7) / 60 / R[i]); // she comes down no faster than off a wall
    if (m.free) for (let i = off; i < stop; i++) if (Z[i] > thick + 0.3 / m.cos) { stop = i; break; }
    // On the ground plan: from where she is, as fast as she is, onto that line; and off it again the way she was going, once nothing is in the way.
    const { p, v } = player, X = Array(n), W = Array(n), A = Array(n), sp = Math.hypot(v[0], v[2]), a1 = yawOf(way), a0 = a1 + clamp(wrap((sp > 1.2 ? yawOf([v[0], v[2]]) : from ? a1 : yawOf(this.fore ?? way)) - a1), -1.7, 1.7), turn = m.out ? clamp(wrap(yawOf(m.out) - a1), -1.1, 1.1) : 0, till = from ? Math.min(hit + 18, s + 18) : hit, T = (till - s) / 60 / rate, w0 = ((Z[Math.min(n - 1, s + 1)] - Z[s]) * 60) * rate, box = m.box; let grip = 0; for (let i = hit, z = 0; i < n && z < 0.85; i++) { z += Math.max(0, d[i + 1] ?? 1); grip++; } // the faster, the shorter a hand stays
    const e = [p[0] - m.at(Z[s])[0], p[2] - m.at(Z[s])[1]], de = [v[0] - way[0] * w0, v[2] - way[1] * w0]; for (const part of [1, 0.6, 0.3, 0]) {
      let x, z, clear = true; for (let i = s; i < n; i++) {
        const a = a1 + turn * part * smoothstep(i, off, down + 3); if (i <= off) [x, z] = m.at(Z[i]); else { x += Math.sin(a) * (Z[i] - Z[i - 1]); z += Math.cos(a) * (Z[i] - Z[i - 1]); } const u = clamp((i - s) / (till - s), 0, 1), h0 = (1 + 2 * u) * (1 - u) ** 2, h1 = u * (1 - u) ** 2 * T;
        X[i] = x + e[0] * h0 + de[0] * h1; W[i] = z + e[1] * h0 + de[1] * h1; A[i] = a + wrap(a0 - a1) * (1 - smoothstep(i, s, Math.max(s + 6, hit - 4)));
        if (part && i > down - 6 && i <= stop && (m.free && box && X[i] > box.min[0] - 0.31 && X[i] < box.max[0] + 0.31 && W[i] > box.min[2] - 0.31 && W[i] < box.max[2] + 0.31 || player.hits(X[i], p[1] + (m.free ? top - 0.4 : m.floor) + 0.03, W[i], 1.4))) clear = false;
      } if (clear) break;
    }
    { const y = p[1] + (m.free ? top - 0.4 : m.floor) + 0.03; if (player.hits(X[stop], y, W[stop], 1.4)) out: for (let r = 0.06; r < 0.8; r += 0.06) for (let j = 0; j < 16; j++) { const b = A[stop] + (j & 1 ? -1 : 1) * Math.ceil(j / 2) * 0.3927, x = Math.sin(b) * r, z = Math.cos(b) * r; if (player.hits(X[stop] + x, y, W[stop] + z, 1.4)) continue; for (let i = off; i < n; i++) { const u = smoothstep(i, off, stop); X[i] += x * u; W[i] += z * u; } break out; } } // she comes down beside whatever stands there
    if (from) for (let i = s; i < n; i++) { const u = clamp((i - s) / 18, 0, 1); Y[i] += v[1] * T * u * (1 - u) ** 2; }
    const hip = [Y[s], m.free ? player.stood_ : Y[stop] - m.floor], h = c.hands, two = h[1] && !(h[0] && h[0][0] < h[1][0] - 6);
    this.since = 0; this.planted = [0, 0]; this.act = { type: 'path', m, c, X, W, A, Z, Y, H, s, stop, hit, off, hip, from: [...p], way, rate, R, grip: up_ ? 999 : grip, over, vy: 0, box, last, time: Math.max(0.05, (hit - s) / 60 / rate), two: !!two || !over }; this.clip = c; this.f = s; this.turned = A[s]; this.rel = null; this.hold = 0; this.last = c.name; this.live = true; this.speed = speed;
    this.edge = { ...m, c, x: H[s][0] }; player.ground = false; player.walk.slide = player.wants = player.stood = 0; player.duck = false; this.due = 0; this.count++;
    this.told(c.kind === 'double' ? 'vault' : c.kind, c.name, top); this.log?.({ c: c.name, flip: !!c.flip, s, st, rate, slant: m.slant, turn });
  }

  // The player's part of it. True while a move leads the capsule, instead of the keys.
  drive(dt, k, f, player, say, scuff) {
    const { v, p, walk: w } = player, busy = w.dive > 0 || w.floorPose > 0; player.stood_ = this.stand ?? 0.93; this.held = k.hold ? this.held + dt : 0; if (player.ground) this.wall = null; if (k.crouch && !player.ground) this.rollFor = 0.45; else this.rollFor -= dt; if (this.climb.drive(dt, k, player, say, scuff)) return true;
    if (this.act) return this.#lead(dt, k, player, say, scuff); if (!this.enabled || busy) { this.due = 0; return false; }
    if (this.live) this.#air(dt, player); const sp = Math.hypot(v[0], v[2]), s = Math.sin(k.yaw), c = Math.cos(k.yaw), key = Math.hypot(k.right, k.forward), want = key > 0.2 ? [(k.right * c - k.forward * s) / key, (-k.right * s - k.forward * c) / key] : [-s, -c], d = sp > 1.6 ? [v[0] / sp, v[2] / sp] : want, fore = d[0] * -s + d[1] * -c > -0.2 || k.free, how = { gun: k.gun, first: k.first, out: key > 0.2 ? want : d }; this.fore = want;
    if (player.stood > 0 || player.ground) {
      if (!(k.jump || this.due > 0 || this.held > 0.22) || !fore) return false; if (k.jump || this.due <= 0) this.dice = Math.random();
      if (k.jump && sp > 4.4 && k.forward > 0.3 && this.#wallBeside(player, d, sp, say)) return true;
      const far = 1.4 + sp * 0.62; let m = this.plan(player, d, sp, far, how); if (!m && sp > 1.6 && key > 0.2 && d[0] * want[0] + d[1] * want[1] < 0.96) m = this.plan(player, want, sp, far * 0.6, how); if (!m) { this.due = 0; return false; } // what she runs at, or what she means to
      const b = this.match(m, sp), left = b ? b.need / Math.max(sp, 0.5) : 9, good = b && (left < 0.2 || b.fit < lerp(1.5, 0.42, smoothstep(left, 0.24, 0.6))); // the nearer the edge, the less particular
      if (good && (sp >= 1.5 || m.dist < 1.3) || sp < 0.6 && m.dist < 1.3 && b) { this.begin(player, m, sp, say, b); return this.#lead(dt, k, player, say, scuff); }
      if (sp < 1.5) { this.due = 0; return false; } this.due = k.jump ? 0.7 : this.due - dt; if (k.jump) k.jump = false; return false; // a few steps to go: she does it when she gets there
    }
    // in the air: an edge to grab, a wall to run along, or a flip
    if (k.forward > 0.2 || k.free && key > 0.2) if (k.jump || this.held > 0 || v[1] < -2.5) if (this.#grab(player, want, say)) return this.#lead(dt, k, player, say, scuff);
    if (k.jump && k.forward > 0.3 && sp > 3.6 && this.#wallBeside(player, d, sp, say)) return true;
    if (k.jump && !this.live && player.stood <= 0) { const t = this.fall(player); if (t > 0.42) { const kind = k.forward < -0.3 || sp < 1.2 ? 'back' : Math.abs(k.right) > Math.abs(k.forward) + 0.2 ? 'side' : 'front', l = this.clips.filter((c) => c.kind === kind), c = l.find((c) => !!c.flip === (kind === 'side' && k.right < 0)) ?? l[0]; this.#float(c, kind === 'back' ? Math.atan2(-s, -c0(k)) : Math.atan2(d[0], d[1]), true, player); say('whoosh', 0.42, 0.8); this.told(kind === 'back' ? 'backflip' : kind === 'side' ? 'sideflip' : 'frontflip', c.name, 0); player.wants = 0; k.jump = false; this.count++; } }
    return false;
  }

  // For climb.js and rope.js: an edge within reach, the next step of a move just begun, and the pose a move takes over from.
  grab(player, d, say) { return this.enabled && this.#grab(player, d, say); }
  lead(dt, k, player, say, scuff) { return this.#lead(dt, k, player, say, scuff); }
  keep(body, at, p) { const R = body.retarget; this.was = null; this.out = { q: R.order.map((n) => R.bones[BONE[n] ?? n].quaternion.clone()), at: at.clone().sub(V(...p)) }; }

  #float(c, yaw, put, player) { this.since = 0; this.clip = c; this.f = c.up; this.u = 0; this.live = true; this.air = true; this.turned = yaw; this.put = put; this.edge = null; this.last = c.name; this.speed = Math.hypot(player.v[0], player.v[2]); this.hold = 0; this.rate = 1; }
  // Off the ground the clip is played by how much of the flight is over, though no slower than it was recorded.
  #air(dt, player) {
    if (!this.air) return; const left = this.fall(player), c = this.clip; if (player.ground) { this.live = this.air = false; this.f = c.down; this.rate = 1.15; this.joins = this.moved = true; return; }
    this.u = Math.min(1, this.u + ((1 - this.u) * dt) / Math.max(dt, Math.min(left, (1 - this.u) * 0.86))); this.f = lerp(c.up, c.down, this.u);
  }

  // An edge in front of her chest or above her head: up over it from wherever she hangs.
  #grab(player, d, say) {
    const p = [...player.p], o = this.ahead(player, p, d, 0.62); if (!o || o.cos < 0.6 || o.top < 0.7 || o.top > 2.3) return false; const n = o.n, way = [-n[0], -n[1]], dist = (o.a + 0.06 / o.cos) * o.cos, y = p[1] + o.top, C = [p[0] + way[0] * dist, p[2] + way[1] * dist], at = (z) => [C[0] + way[0] * z, C[1] + way[1] * z], [x, z] = at(0.42); if (dist > 0.62 || player.hits(x, y + 0.04, z, 1.6)) return false;
    const c = o.top < 1.05 ? this.clips.find((c) => c.kind === 'hang' && !!c.flip === (Math.random() < 0.5)) ?? this.clips.find((c) => c.kind === 'hang') : this.clips.filter((c) => c.kind === 'climb' && c.top > 1.7 && c.top < 2)[Math.floor(Math.random() * 4)];
    const hit = Math.min(...c.hands.map((h) => h[0])), want = this.stand - o.top; let s = hit; for (let i = hit; i < c.down; i++) if (Math.abs(this.hip(c, i)[1] - c.top * this.k - want) < Math.abs(this.hip(c, s)[1] - c.top * this.k - want) - 0.005) s = i;
    this.begin(player, { way, dist, at, C, n, t: [-n[1], n[0]], slant: 0, cos: 1, box: o.box, top: o.top, thick: (o.z - o.a - 0.12) * o.cos, y, floor: o.top, free: false }, Math.hypot(player.v[0], player.v[2]), say, { c, s: Math.max(1, s) }, true); say('step', 0.35, 0.7); return true;
  }

  // A long, high face close by her side, that she runs along rather than at.
  #wallBeside(player, d, sp, say) {
    const p = player.p; for (const b of player.boxes) {
      if (b === this.wall?.b && !player.ground || b.max[1] < p[1] + 1.85 || b.min[1] > p[1] + 0.6) continue;
      for (const i of [0, 2]) { const j = 2 - i, lo = b.min[i] - p[i], hi = b.max[i] - p[i], gap = lo > 0 ? lo : hi < 0 ? -hi : -1, side = lo > 0 ? 1 : -1, along = i ? d[0] : d[1], at = i ? d[1] : d[0]; if (gap < 0.05 || gap > 1.05 || Math.abs(along) < 0.76 || at * side < -0.12) continue; const go = Math.sign(along), left = go > 0 ? b.max[j] - p[j] : p[j] - b.min[j]; if (left < 1.5 || (go > 0 ? p[j] < b.min[j] - 0.3 : p[j] > b.max[j] + 0.3)) continue;
        const way = i ? [go, 0] : [0, go], n = i ? [0, -side] : [-side, 0], cross = way[0] * n[1] - way[1] * n[0], flip = cross > 0 ? false : true; // which hand is on it
        const c = this.clips.find((c) => c.kind === 'wall' && !!c.flip === flip); this.wall = { b }; this.since = 0; this.act = { type: 'wall', c, b, i, j, go, n, way, t: 0, side, speed: Math.max(6.3, sp) }; this.clip = c; this.live = true; this.air = false; this.f = 0; this.turned = Math.atan2(way[0], way[1]); this.put = false; this.edge = null; this.last = c.name; this.hold = 0; this.due = 0; player.v[1] = player.ground || player.stood > 0 ? 3.3 : Math.max(2.1, player.v[1] * 0.6); player.ground = false; player.stood = player.wants = 0; player.walk.slide = 0; player.duck = false; say('step', 0.35, 1.2); say('whoosh', 0.25, 1.1); this.count++; this.told('wallrun', c.name, 0); return true; }
    } return false;
  }

  #lead(dt, k, player, say, scuff) {
    const a = this.act, { v, p, walk: w } = player, c = this.clip; w.low = damp(w.low, 0, 16, dt); w.glide = damp(w.glide, 0, 16, dt); player.sat = 0; player.dip *= Math.exp(-dt * 11); w.dip = player.dip; player.pace = Math.hypot(v[0], v[2]);
    if (a.type === 'wall') {
      a.t += dt; v[1] -= 5.6 * dt; const face = a.side > 0 ? a.b.min[a.i] : a.b.max[a.i], to = face - a.side * 0.4; v[a.i] = clamp((to - p[a.i]) * 12, -5, 5); v[a.j] = a.go * a.speed; const was = p[a.j]; player.glide(dt); p[a.i] += (to - p[a.i]) * (1 - Math.exp(-dt * 10)); this.f = (this.f + dt * 60 * a.speed / (4.36 * this.k * 1.25)) % (c.frames - 1.01); a.foot = (a.foot ?? 0) - dt; if (a.foot < 0) { a.foot = 0.19; say('step', 0.26, 1.1 + Math.random() * 0.2); }
      const past = a.go > 0 ? p[a.j] > a.b.max[a.j] + 0.05 : p[a.j] < a.b.min[a.j] - 0.05, stuck = Math.abs(p[a.j] - was) < a.speed * dt * 0.4, gone = !player.boxes.includes(a.b);
      if (k.jump && a.t > 0.1) { v[a.i] = -a.side * 4.3; player.loose = 0.55; v[a.j] = a.go * Math.max(a.speed, 6.8); v[1] = 5; this.act = null; const l = this.clips.find((q) => q.kind === 'leap' && !!q.flip === !c.flip); this.#float(l, this.turned + (c.flip ? 0.32 : -0.32), false, player); say('step', 0.4, 0.9); say('whoosh', 0.3, 1); k.jump = false; this.told('walljump', l.name, 0); return true; }
      if (player.ground || past || stuck || gone || a.t > 1.25 || k.forward < 0.1 || v[1] < -4.2) { this.act = null; this.live = false; this.rate = 0; this.hold = 0; if (!player.ground) v[a.i] = -a.side * 0.9; }
      w.vy = player.ground ? 0 : v[1]; return true;
    }
    if (a.type === 'ground') { // a roll, or the knees giving way
      const own = (this.hip(c, this.f + a.rate)[2] - this.hip(c, this.f)[2]) * 60 * a.far, go = a.rolls ? lerp(own, a.out, 0.65) : own; v[0] = a.way[0] * go; v[2] = a.way[1] * go; v[1] = player.ground ? 0 : v[1] - 16.6 * dt; player.glide(dt); this.f += dt * 60 * a.rate; if (this.f >= a.stop) { this.act = null; this.live = false; this.moved = true; this.rate = a.rate; this.joins = player.ground; v[0] = a.way[0] * a.out; v[2] = a.way[1] * a.out; } w.vy = 0; return true;
    }
    const last = this.f, step = dt * 60 * this.track(a.R, last), f = Math.min(a.stop, last + step), u = smoothstep(f, a.s, a.stop), hip = lerp(a.hip[0], a.hip[1], u), was = [...p];
    p[0] = this.track(a.X, f); p[2] = this.track(a.W, f); p[1] = a.from[1] + this.track(a.Y, f) - hip; this.turned = this.track(a.A, f); this.rel = hip; this.f = last + step; v[0] = (p[0] - was[0]) / dt; v[2] = (p[2] - was[2]) / dt; a.vy = damp(a.vy, (p[1] - was[1]) / dt, 30, dt); v[1] = 0; w.vy = 0; const at = (x) => last < x && f >= x;
    if (at(c.up) || last === a.s && a.s >= c.up) { say('whoosh', 0.3, 0.9 + Math.random() * 0.2); say('step', 0.24, 1.15); } if (at(a.hit) || c.again && at(c.again[0][0])) { say('step', 0.34, 0.72); say('vest', 0.1, 0.8); if (at(a.hit)) this.touched?.(a); } if (at(c.down)) { say('step', 0.3, 0.86); if (a.over) scuff('land'); }
    if (f >= a.stop) { // the keys take over again, and she keeps going as she went
      this.act = null; this.live = false; this.moved = true; this.rate = a.R[a.stop]; const y = a.A[a.stop], out = a.m.free ? Math.min(a.last, Math.max(3, Math.hypot(v[0], v[2]))) : a.last; v[0] = Math.sin(y) * out; v[2] = Math.cos(y) * out; const over = dt * clamp((last + step - a.stop) / step, 0, 1); p[0] += v[0] * over; p[2] += v[2] * over; if (a.m.free) { this.edge.left = this.hip(c, f)[1]; player.ground = false; v[1] = clamp(a.vy, -3.5, 1.2); } else { p[1] = a.from[1] + a.m.floor; v[1] = 0; player.ground = true; this.joins = true; } player.stood = 0;
    } return true;
  }

  // She has come down at `down` metres a second. With C just before it, or out of a run, she rolls and keeps her speed; otherwise a long fall costs it.
  land(down, k, player, say, scuff) {
    if (!this.enabled || this.act) return false; const { v } = player, sp = Math.hypot(v[0], v[2]), rolls = (this.rollFor > 0 || k.low) && down > 5.9 || down > 9.4 && sp > 4 && k.forward > 0.2; if (!rolls && down < 10.9) return false; const s = Math.sin(k.yaw), c = Math.cos(k.yaw), way = sp > 1.2 ? [v[0] / sp, v[2] / sp] : [-s, -c], l = this.clips.filter((x) => x.kind === (rolls ? 'roll' : 'hard') && !(rolls && x.name === this.last && x.flip === this.clip?.flip)), clip = l[Math.floor(Math.random() * l.length)];
    const rate = rolls ? clamp(sp / 5.2, 1.05, 1.4) : 1, far = clamp(sp / (clip.vin * this.k * rate), rolls ? 0.55 : 0.1, 1.55); this.clip = clip; this.f = 0; this.live = true; this.air = false; this.edge = null; this.last = clip.name; this.turned = Math.atan2(way[0], way[1]); this.put = true; this.hold = 0; this.speed = sp; player.duck = false; player.drop = 0; player.walk.slide = 0; this.rollFor = 0; player.dip = 0;
    this.since = 0; this.act = { type: 'ground', c: clip, way, rate, far, rolls, stop: rolls ? clip.down - 14 : clip.down, out: rolls ? Math.max(3.4, sp) : sp * 0.3 }; if (rolls) { say('slide', 0.36, 0.9); say('step', 0.4, 0.62); } else { say('step', 0.6, 0.5); say('vest', 0.3, 0.7); this.jolt?.(down); } scuff('land'); this.count++; this.told(rolls ? 'roll' : 'hard', clip.name, 0); return true;
  }
  stop(player) { this.climb.stop(); this.balance.stop(); this.act = this.clip = null; this.live = this.air = this.joins = this.joined = false; this.on = this.due = this.left = 0; this.put = false; this.head.pitch = this.head.roll = 0; }

  // How much of the pose shows, and what the head does with it.
  step(dt, body, first, player) {
    this.gun = (body.armed ?? 0) > 0.3; this.k = body.scale; this.stand = body.stand; if (player && !this.act) this.#look(body, player, dt); if (this.climb.step(dt, body)) { this.on = this.climb.on; this.put = this.climb.live; this.left = damp(this.left, 0, 14, dt); this.head.pitch = damp(this.head.pitch, 0, 9, dt); this.head.roll = damp(this.head.roll, this.climb.live ? -this.climb.bob.x * 0.4 : 0, 7, dt); return; } const c = this.clip; if (!c) { this.on = 0; this.left = damp(this.left, 0, 14, dt); this.put = false; this.head.pitch = this.head.roll = 0; return; }
    this.body = body; if (this.live) { const s = Math.min(1, (this.since = (this.since ?? 0) + dt) / (this.act?.type === 'path' ? clamp(this.act.time * 0.8, 0.1, 0.3) : 0.17)); this.on = Math.max(this.on, s * s * (3 - 2 * s)); } else {
      if (this.joins) { this.joins = false; this.joined = !body.mm.join(this.#stride(c, this.f)); } this.hold += dt; if (this.joined && player && c.vout > 1) this.rate = damp(this.rate ?? 1, clamp(Math.hypot(player.v[0], player.v[2]) / (c.vout * this.k), 0.8, 1.7), 9, dt); this.f = Math.min(c.frames - 1.01, this.f + (this.moved ? 0 : dt * 60 * (this.rate ?? 1))); this.moved = false; // underneath, the running has picked up on the same foot: now one can melt into the other
      if (this.joined) this.on = Math.min(this.on, 1 - smoothstep(this.hold, 0.02, 0.36)); else if (this.hold > 0.05) this.on = damp(this.on, 0, 11, dt); if (this.hold > 0.12) this.put = false; if (this.on < 0.01) { this.on = 0; this.clip = null; } }
    { const a = this.act; if (a?.type === 'path') this.put = a.two && this.f > a.hit - 18 && this.f < a.off + 12; if (this.live) this.joined = false; }
    const L = c.hands[0], one = this.edge && L && !this.put && this.act; this.left = damp(this.left, one && this.f > L[0] - 16 && this.f < L[1] + 3 || this.act?.type === 'wall' && !c.flip ? 1 : 0, 24, dt);
    if (c.turn && first && this.spin) { const t0 = c.turn[c.up], t1 = c.turn[c.frames - 1], a = wrap(this.track(c.turn, this.f) - lerp(t0, t1 - Math.round((t1 - t0) / 6.2832) * 6.2832, smoothstep(this.f, c.up, c.down))) * this.on * (c.kind === 'hard' ? 0.35 : 1), side = c.kind === 'side'; this.head.pitch = side ? 0 : -a; this.head.roll = side ? -a * (c.flip ? -1 : 1) : 0; }
    else { const to = this.act?.type === 'wall' ? (c.flip ? 0.16 : -0.16) : this.edge && this.act && c.hands[0] && !c.hands[1] ? 0.07 : 0; const h = this.act?.type === 'path' && c.hands.find(Boolean), down = h && first && this.f > h[0] - 8 && this.f < h[1] ? (c.kind === 'climb' || c.kind === 'hang' ? -0.2 : -0.1) : 0; this.head.pitch = damp(this.head.pitch, down, 8, dt); // a look at the hands
      this.head.roll = damp(this.head.roll, to, 9, dt); }
  }

  // Feet and hips of a clip as the motion matching knows them: where they are from the point under her, and how fast they go.
  #stride(c, f) {
    const n = c.frames - 1, i = clamp(Math.round(f), 2, n - 2), k = this.k, at = (i) => { const p = this.hip(c, i), q = this.feet(c, i), l = c.flip ? 4 : 1; return [q[l], q[5 - l], [p[1], p[2]]].map(([y, z]) => [y / k, z / k]); }, a = at(i - 2), b = at(i + 2), o = at(i), m = this.body.mm.db.featOffset, vel = (j) => [0, (b[j][0] - a[j][0]) * 15, (b[j][1] - a[j][1]) * 15];
    return [m[0], o[0][0], o[0][1] - o[2][1], m[3], o[1][0], o[1][1] - o[2][1], ...vel(0), ...vel(1), ...vel(2)];
  }

  // The recorded pose over the finished running one, hips and all.
  over(body, player, dt) {
    const c = this.clip; if (!c || !this.on) { if (!this.climb.on) this.out = this.old = null; return; } const R = body.retarget, hips = R.bones.Hips, home = hips.getWorldPosition(V()), keep = hips.position.clone(), bone = (n) => R.bones[BONE[n] ?? n], was = R.order.map((n) => bone(n).quaternion.clone()), turn = turnY(this.turned), pose = { pos: [], rot: [] }, f = this.f;
    pose.pos[1] = [0, 0, 0]; this.bones.forEach((_, j) => { const w = turn.clone().multiply(this.turn(c, f, j)); pose.rot[j + 1] = [w.w, w.x, w.y, w.z]; }); R.apply(pose); hips.position.copy(keep);
    const p = player.p, i = Math.floor(clamp(f, 0, c.frames - 1.001)), y = (i) => this.hip(c, i)[1], u = f - i; let h = lerp(y(i), y(i + 1), u), x = 0;
    if (this.edge) x = lerp(this.hip(c, i)[0], this.hip(c, i + 1)[0], u) * 0.6; if (this.act?.type === 'path') h = this.rel; else if (c.float) { h = this.air || c.kind === 'leap' ? body.stand * 0.96 + this.track(c.float, f) * this.k : h; } else if (c.kind === 'wall') h = 0.84 + h - 0.54 * this.k; else if (this.edge?.left !== undefined) h += body.stand - this.edge.left; else if (this.edge) { h -= c.rise * this.k; const low = (i) => { const q = this.feet(c, i); return Math.min(q[0][0], q[3][0]); }; h += Math.max(0, 0.025 + c.rise * this.k - lerp(low(i), low(i + 1), u)); }
    const at = V(p[0], p[1] + h, p[2]).add(V(x, 0, 0).applyQuaternion(turn)).lerp(home, 1 - this.on); R.order.forEach((n, i) => { const to = bone(n).quaternion.clone(); bone(n).quaternion.copy(was[i]).slerp(to, this.on); });
    if (this.was !== c && this.out && this.on > 0.12) { this.old = this.out; this.mix = 0; } this.was = c; if (this.old) { this.mix += dt / 0.22; const m = 1 - smoothstep(this.mix, 0, 1); if (m <= 0) this.old = null; else { R.order.forEach((n, i) => bone(n).quaternion.slerp(this.old.q[i], m)); at.lerp(V(...p).add(this.old.at), m); } } this.out = { q: R.order.map((n) => bone(n).quaternion.clone()), at: at.clone().sub(V(...p)) }; // from one move straight into another
    hips.position.copy(hips.parent.worldToLocal(at)); hips.updateMatrixWorld(true);
    { // her arms are shorter than theirs: the body comes down to the edge by what is missing
      const v = V(); for (let go = 0; go < (/climb|hang/.test(this.clip.kind) ? 3 : 1); go++) { const s = v.clone(); let m = 0; v.set(0, 0, 0); for (const k of [0, 1]) { const h = this.#hold(body, k); if (!h) continue; const d = h.goal.clone().sub(wp(h.A.up)).sub(s), over = d.length() - (h.A.a + h.A.b) * (this.clip.kind === 'climb' || this.clip.kind === 'hang' ? 0.99 : 1.06); if (over > 0) v.addScaledVector(d.normalize(), Math.min(this.act.over && this.edge.c.kind !== 'over' ? 0.16 : 0.5, over) * h.w); m++; } if (m) v.divideScalar(m); v.add(s); } const e = this.edge, a = this.act; if (e && a?.type === 'path' && !a.m.free) for (const n of ['LeftToe', 'RightToe', 'LeftFoot', 'RightFoot']) { // a foot against the face stays outside it, or goes over if there is little to go
        const t = wp(bone(n)), into = -(t.x - e.C[0]) * e.n[0] - (t.z - e.C[1]) * e.n[1] + 0.015, under = e.y + 0.02 - t.y; if (into > 0 && into < 0.24 && under > 0) { if (under < into) v.y = Math.max(v.y, under); else { const back = into - v.x * e.n[0] - v.z * e.n[1]; if (back > 0) { v.x += e.n[0] * back; v.z += e.n[1] * back; } } } }
      this.sag.lerp(v, 1 - Math.exp(-dt * 30)); if (this.sag.lengthSq() > 1e-6) { at.add(this.sag); hips.position.copy(hips.parent.worldToLocal(at)); hips.updateMatrixWorld(true); } }
    const top = this.act?.type === 'path' && !this.act.m.free && f > this.act.off; if (top || (!this.act || this.act.type === 'ground') && player.ground) { let up = 0; for (const n of ['LeftToe', 'RightToe']) { const t = wp(bone(n)); up = Math.max(up, player.floorAt(t.x, t.z, p[1] + 0.33) + 0.022 - t.y); } if (top) up = Math.min(up, (this.rose ?? 0) + 9 * dt); this.rose = up; if (up > 0) { at.y += Math.min(up, 0.4); hips.position.copy(hips.parent.worldToLocal(at)); hips.updateMatrixWorld(true); } } // running on out of it no foot goes through the floor
  }

  // Where a hand belongs on the edge just now, and how firmly.
  #hold(body, k) {
    const e = this.edge, a = this.act; let h = e && a?.type === 'path' && e.c.hands[k]; if (!h || (k && this.gun && !this.put)) return null; const f = this.f, again = e.c.again && f > h[1] + 6; if (again) h = e.c.again[k]; const w = smoothstep(f, h[0] - 6, h[0]) * (1 - smoothstep(f, Math.min(h[1], h[0] + a.grip), Math.min(h[1], h[0] + a.grip) + 6)) * this.on; if (w < 0.01) return null;
    const x = h[2] * this.k * 0.94, goal = V(0, e.y + 0.062), b = e.box; if (again) { const i = (h[0] + h[1]) >> 1, [x0, z0] = e.at(clamp(h[4] * this.k + a.Z[i] - a.H[i][2], 0.3, Math.max(0.3, e.thick - 0.06))); goal.x = x0 + e.way[1] * x; goal.z = z0 - e.way[0] * x; } // side by side along the edge, however she comes at it
    else { const z = clamp(h[4] * this.k, -0.02, Math.max(0.03, e.thick * e.cos - 0.05)); goal.x = e.C[0] + e.t[0] * x - e.n[0] * z; goal.z = e.C[1] + e.t[1] * x - e.n[1] * z; }
    if (b && Math.abs(b.max[1] - e.y) < 0.03) for (const [n, i] of [['x', 0], ['z', 2]]) if (e.t[i / 2]) { const m = Math.min(0.05, (b.max[i] - b.min[i]) / 2); goal[n] = clamp(goal[n], b.min[i] + m, b.max[i] - m); } return { w, A: body.arm[k], goal };
  }
  // The hands on the edge, flat, while they carry her. After the gun has been taken care of.
  hands(body, player) {
    this.climb.hands(body, player); if (this.climb.on) return; this.miss = [0, 0]; for (const k of [0, 1]) {
      const h = this.#hold(body, k); if (!h) continue; const { A, goal } = h, L = A.a + A.b, w = h.w * (1 - smoothstep(wp(A.up).distanceTo(goal), L * 1.1, L * 1.3)); if (w < 0.01) continue; // too far by now: it comes off
      const hint = wp(A.fore).sub(wp(A.up).add(wp(A.hand)).multiplyScalar(0.5)); if (hint.lengthSq() < 1e-4) hint.set(0, -1, 0);
      body.limb(A, goal, wq(A.hand), hint, w); A.curl.forEach((js) => js.forEach(({ b, l }) => b.quaternion.slerp(l, w))); A.hand.updateMatrixWorld(true); if (w > 0.9) { this.miss[k] = wp(A.hand).distanceTo(goal); this.planted[k]++; }
    }
  }
}
const c0 = (k) => Math.cos(k.yaw);
