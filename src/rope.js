// A hook on a rope (F). Held, she swings on it: a real pendulum, with Shift to reel in, S to let out, and a rope that bends round edges. Tapped, it pulls
// her straight to the hook: up over the edge if it sits on one, or onto the wall beside it. Let go, or Space, and she keeps the speed she had.
import * as THREE from 'three/webgpu';
import { basis } from './body.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), { damp, clamp, smoothstep, lerp } = THREE.MathUtils, CHEST = 1.25, SEGS = 30, SHOT = 85, TAP = 0.2, PULL = 13;
export const FAR = 45;
const CONE = [2, 4.2].flatMap((a, r) => Array.from({ length: 8 }, (_, i) => { const t = ((i + r * 0.5) * Math.PI) / 4; return [Math.sin(t) * a * (Math.PI / 180), Math.cos(t) * a * (Math.PI / 180)]; })); // where else to look when nothing is right in the middle

export class Rope {
  constructor(scene, range, say, hud) {
    Object.assign(this, { range, say, at: null, on: 0, long: 0, shot: 0, swung: 0, count: 0, pins: [], zip: false, held: 0, taut: false, pull: V(0, 1, 0), lost: 0, seen: 0, aim: null, t: 0 }); const m = new THREE.MeshStandardNodeMaterial({ color: 0x23282d, roughness: 0.7 });
    this.line = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0085, 0.0085, 1, 6).translate(0, 0.5, 0), m, SEGS); this.hook = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 8).rotateX(Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: 0xe08a3a, roughness: 0.5, metalness: 0.4 })); this.line.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const o of [this.line, this.hook]) { o.frustumCulled = false; scene.add(o); } this.#hide(); if (hud) { this.mark = document.createElement('div'); this.mark.id = 'hook'; hud.append(this.mark); }
  }
  #hide() { const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < SEGS; i++) this.line.setMatrixAt(i, z); this.line.instanceMatrix.needsUpdate = true; this.hook.scale.setScalar(1e-4); }
  // What a hook thrown this way would catch: {p, n, box, edge}; or null. An edge just above the spot is taken instead of the bare wall.
  find(eye, dir) {
    const good = (h) => { if (!h || h.t < 2 || h.t > FAR) return null; const b = h.box, q = { p: h.p.clone(), n: h.n.clone(), box: b, edge: false }; if (!b || b.cell) return h.n.y > 0.5 ? null : q; const top = b.max[1];
      if (h.n.y > 0.5) { // looking down on a roof: its nearest edge, if there is one close by
        let best = 1.6; const p = h.p, at = q.p.clone(); for (const [i, k] of [['x', 0], ['z', 2]]) for (const s of [-1, 1]) { const e = s > 0 ? b.max[k] : b.min[k], d = Math.abs(p[i] - e), facing = (eye[i] - e) * s; if (facing > 0.3 && d < best) { best = d; q.p.copy(at); q.p[i] = e; q.p.y = top; q.n = V(i === 'x' ? s : 0, 0, i === 'z' ? s : 0); q.edge = true; } } return q.edge ? q : null; }
      if (Math.abs(h.n.y) < 0.3 && top - h.p.y < Math.max(0.9, Math.min(1.8, h.t * 0.07)) && this.#open(h.p, h.n, top)) { q.p.y = top; q.edge = true; } return q; };
    const main = good(this.range.cast(eye, dir, FAR)); if (main) return main; const right = V(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right).normalize(); for (const [a, b] of CONE) { const q = good(this.range.cast(eye, dir.clone().addScaledVector(right, a).addScaledVector(up, b).normalize(), FAR)); if (q) return q; } return null;
  }
  #open(p, n, top) { return !this.range.cast(V(p.x + n.x * 0.05, top + 0.12, p.z + n.z * 0.05), n.clone().negate(), 0.3); }
  throw(eye, dir) { const h = this.find(eye, dir); this.shot = 0; this.say('whoosh', 0.45, 1.5); if (!h) { this.lost = 0.42; this.missed = eye.clone().addScaledVector(dir, 17); this.say('click', 0.2, 1.4); return false; } this.at = h.p.clone(); this.box = h.box; this.n = h.n; this.edge = h.edge; this.pins = []; this.flown = 0; this.far = h.p.distanceTo(eye); this.zip = false; this.held = 0; this.hit = false; this.taut = false; this.lost = 0; this.stuck = 0; this.count++; return true; }
  drop() { if (!this.at) return; this.at = this.box = null; this.pins = []; this.zip = this.taut = false; this.say('click', 0.2, 1.1); }
  #leave(pl) { const s = Math.hypot(pl.v[0], pl.v[2]); pl.loose = 0.9; pl.took = Math.max(4.3, s); pl.carry = Math.max(pl.carry, s); }

  // Called before walking while it holds. True when it has moved her.
  drive(dt, k, pl) {
    if (!this.at) return false; const { p, v, walk: h } = pl; if (this.box?.off) { this.drop(); this.#leave(pl); return false; } const c = V(p[0], p[1] + CHEST, p[2]);
    if (this.shot < 1) { this.flown += SHOT * dt; this.shot = Math.min(1, this.flown / Math.max(1, this.far)); if (this.shot < 1) return false; } if (!this.hit) { this.hit = true; this.say('clank', 0.32, 1.25); this.long = c.distanceTo(this.at) + 0.05; if (pl.ground && this.at.y > c.y + 1.5) { v[1] = Math.max(v[1], 3.9); pl.ground = false; this.say('step', 0.24, 1.1); } }
    if (k.jump && !pl.ground) { const s = Math.hypot(...v); this.drop(); v[1] = Math.max(v[1] + 1.6, Math.min(v[1], 0) * 0.3 + 4.2); if (s > 1) { v[0] *= 1.06; v[2] *= 1.06; } this.#leave(pl); this.say('whoosh', 0.3, 1.1); k.jump = false; return false; }
    if (this.zip) return this.#reel(dt, k, pl, c);
    this.#bend(c); const pin = this.pins.at(-1)?.p ?? this.at; let l = c.distanceTo(pin), d = pin.clone().sub(c).divideScalar(Math.max(l, 0.01)); this.pull.copy(d); this.taut = l > this.long - 0.12;
    const floor = pl.floorAt(p[0], p[2], p[1] + 0.33), near = p[1] - floor < 0.55 && v[1] < 0.5 && this.at.y > c.y + 1; this.long = clamp(this.long - dt * (k.reel ? 9 : near ? 3.2 : 0) + dt * (k.forward < -0.4 && !pl.ground && !k.reel ? 4.5 : 0), 1.7, FAR + 4); if (pl.ground && l < this.long && !k.reel) return false; // slack, on her feet: she just walks
    // Small steps, so that nothing is lost or gained at the end of the rope however fast she goes.
    const n = Math.max(1, Math.ceil(dt * 180)), e = dt / n, s = Math.sin(k.yaw), o = Math.cos(k.yaw), push = V(k.right * o - k.forward * s, 0, -k.forward * o - k.right * s), q = V(...v), at = c.clone(); if (push.lengthSq() > 1) push.normalize(); for (let i = 0; i < n; i++) {
      q.y -= PULL * e; d = pin.clone().sub(at); l = d.length(); d.divideScalar(Math.max(l, 0.01)); const f = push.clone().addScaledVector(d, -push.dot(d)); q.addScaledVector(f, 5.2 * e); // she swings her legs: along the arc only
      if (l >= this.long) { const out = -q.dot(d); if (out > 0) q.addScaledVector(d, out); const want = Math.min(9.5, (l - this.long) * 16), now = q.dot(d); if (now < want) q.addScaledVector(d, want - now); } at.addScaledVector(q, e); }
    q.multiplyScalar(Math.exp(-dt * 0.06)); if (q.length() > 22) q.setLength(22); return this.#carry(dt, pl, q, h);
  }
  // Moves her through the capsule's own way of not going through things.
  #carry(dt, pl, q, h) { pl.v = [q.x, q.y, q.z]; const was = pl.ground; pl.ground = false; pl.glide(dt); this.swung += dt; h.vy = pl.ground ? 0 : pl.v[1]; h.low = damp(h.low, 0, 12, dt); h.slide = h.dive = 0; h.glide = damp(h.glide, 0, 14, dt); pl.duck = false; pl.pace = Math.hypot(pl.v[0], pl.v[2]); if (pl.ground && !was) this.say('step', 0.25, 0.9); return true; }

  // Tapped: straight there. Quick to start, slowing before the wall, and then over the edge or onto the wall.
  #reel(dt, k, pl, c) {
    const { p, v, walk: h } = pl, d = this.at.clone().add(V(this.n.x, 0, this.n.z).multiplyScalar(0.42)); if (this.edge) d.y += 0.1; else if (this.n.y < -0.3) d.y -= 0.9; d.sub(c); const l = d.length(); d.divideScalar(Math.max(l, 0.01)); this.pull.copy(this.at).sub(c).normalize(); this.taut = true; this.long = l;
    if (l < 2.3 || this.stuck > 0.12) { const T = pl.tricks, into = [-this.n.x, -this.n.z], flat = Math.hypot(...into) > 0.7; if (flat && T?.enabled) { const go = this.edge && this.at.y - p[1] < 2.25 && T.climb.roomy(pl, this.box, this.n, this.at.y); if (go && T.grab(pl, into, this.say) || l < 1.7 && T.climb.grab(pl, into, this.say, 1.3)) { if (T.climb.live) T.climb.auto = this.edge; this.drop(); return true; } } }
    if (l < 0.75 || this.stuck > 0.5) { const s = Math.hypot(...v); this.drop(); if (s > 1) { v[1] = Math.max(v[1] * 0.6, 3.4); } this.#leave(pl); return false; }
    const fast = Math.min(19, 5 + l * 2.6), q = V(...v).lerp(d.clone().multiplyScalar(fast), 1 - Math.exp(-dt * 5.5)); q.y -= 2.2 * dt; const was = [...p]; this.#carry(dt, pl, q, h); this.stuck = Math.hypot(p[0] - was[0], p[1] - was[1], p[2] - was[2]) < fast * dt * 0.25 ? this.stuck + dt : 0; return true;
  }

  // Something in between: the rope lies over its edge, and she swings from there; back round, and it comes free.
  #bend(c) {
    const pin = this.pins.at(-1), from = pin?.p ?? this.at, d = from.clone().sub(c), l = d.length(); if (l < 1.2) return; d.divideScalar(l); if (pin) { const before = this.pins.at(-2)?.p ?? this.at, e = before.clone().sub(c), m = e.length(); if (e.divideScalar(m).cross(pin.way).dot(pin.side) > 0 && !this.#blocked(c, before)) { this.pins.pop(); this.long += pin.kept - 0; return; } }
    if (this.pins.length > 2) return; const h = this.range.cast(c, d, l - 0.25); if (!h?.box || h.box.cell || h.box === this.box && h.p.distanceTo(from) < 0.5) return; const b = h.box, hit = this.range.cast(from.clone().addScaledVector(d, -0.03), d.clone().negate(), l) ?? h, mid = h.p.clone().add(hit.p).multiplyScalar(0.5); let best = 1.4, at = null; // the edge nearest to where the rope passes through the corner
    for (const [i, j, m] of [['x', 'y', 'z'], ['z', 'y', 'x'], ['x', 'z', 'y']]) for (const s of [0, 1]) for (const t of [0, 1]) { const A = { x: 0, y: 1, z: 2 }, q = mid.clone(); q[i] = s ? b.max[A[i]] + 0.03 : b.min[A[i]] - 0.03; q[j] = t ? b.max[A[j]] + 0.03 : b.min[A[j]] - 0.03; q[m] = clamp(q[m], b.min[A[m]], b.max[A[m]]); const w = q.distanceTo(mid); if (w < best && q.distanceTo(from) > 0.4 && !this.#blocked(c, q)) { best = w; at = q; } }
    if (!at) return; const kept = at.distanceTo(from), way = from.clone().sub(at).normalize(), side = d.clone().cross(way); if (side.lengthSq() < 1e-8) return; this.pins.push({ p: at, kept, way, side: side.normalize().negate() }); this.long = Math.max(1.7, this.long - kept);
  }
  #blocked(a, b) { const d = b.clone().sub(a), l = d.length(); return !!this.range.cast(a, d.divideScalar(l), l - 0.12); }

  step(dt, k, eye, dir, pl) {
    this.t += dt; if (k.press) { if (this.at) { this.drop(); if (!pl.ground) this.#leave(pl); } else { const C = pl.tricks?.climb, on = C?.live; if (this.throw(eye, dir) && on) { C.free(pl, [C.n[0] * 1.4, 1.5, C.n[1] * 1.4], 0.5); C.rest = 0.5; } } }
    else if (this.at && !this.zip) { if (k.hold) this.held += dt; else if (this.held < TAP) { this.zip = true; this.pins = []; } else { this.drop(); if (!pl.ground) this.#leave(pl); } }
    if (this.at && pl.tricks?.act) this.drop(); this.lost = Math.max(0, this.lost - dt); this.on = damp(this.on, this.at || this.lost > 0.12 ? 1 : 0, 16, dt); if (this.on < 0.01) this.on = 0;
    if ((this.seen -= dt) <= 0) { this.seen = 0.08; this.aim = k.can && !this.at ? this.find(eye, dir) : null; }
  }
  // A small ring where the hook would catch; a bar under it when it is an edge.
  show(camera) { if (!this.mark) return; const q = this.aim?.p.clone().project(camera), on = q && q.z < 1 && Math.abs(q.x) < 1 && Math.abs(q.y) < 1; this.mark.classList.toggle('on', !!on); if (!on) return; this.mark.classList.toggle('edge', this.aim.edge); this.mark.style.transform = `translate(${((q.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px,${((0.5 - q.y * 0.5) * innerHeight).toFixed(1)}px)`; }

  // Her left hand holds it, the right one below it when it is free, and the rope runs from there.
  hands(body, eye, free) {
    const A = body.arm?.[0]; if (!A) return; const wp = (b) => b.getWorldPosition(V()), goal = this.pins.at(-1)?.p ?? this.at ?? (this.lost > 0 ? this.missed : null); if (goal) this.last = goal; if (this.on > 0.02 && this.last) {
      const chest = body.B('Spine2').getWorldQuaternion(new THREE.Quaternion()).multiply(body.rest.Spine2.q.clone().invert()), left = V(1, 0, 0).applyQuaternion(chest), ahead = V(0, 0, 1).applyQuaternion(chest), both = (this.both = damp(this.both ?? 0, free && this.taut ? 1 : 0, 9, 1 / 60)), from = wp(body.B('Spine2')).addScaledVector(ahead, 0.13), line = this.last.clone().sub(from).normalize(); if (line.y < 0.1) { line.y = 0.1; line.normalize(); }
      { const was = this.grip, t = was && this.on > 0.05 ? was.angleTo(line) : 0; if (t > 0.2) line.copy(was.clone().applyQuaternion(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(was, line), 0.2 / t))); this.grip = line.clone(); } // an edge can turn the rope at once, but not her hands
      for (const a of body.arm) { const w = smoothstep(this.on, 0, 0.8) * (a.k ? both : 1); if (w < 0.02) continue; const L = a.a + a.b, S = wp(a.up), at = S.clone().addScaledVector(line, L * 0.93).lerp(from.clone().addScaledVector(line, a.k ? L * 0.62 : L * 0.98), both); // both fists on the one line
        const q = basis(ahead.clone().addScaledVector(left, a.k ? 0.5 : -0.5).addScaledVector(line, -ahead.dot(line)), line.clone().negate()).multiply(a.frame.clone().invert()).multiply(body.rest[a.s + 'Hand'].q); body.limb(a, at, q, left.clone().multiplyScalar(a.k ? -0.8 : 0.8).add(V(0, -0.7, 0)), w); a.curl.forEach((js, n) => js.forEach(({ b, l, axis }, m) => b.quaternion.slerp(l.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis, n === 4 ? [0.4, 0.4, 0.4][m] : [1.15, 1.35, 0.8][m])), w))); a.hand.updateMatrixWorld(true); } }
    if (!goal) { if (this.drawn) this.#hide(); this.drawn = false; return; } this.drawn = true; const f = A.fingers[1][0], hand = f ? wp(A.hand).lerp(wp(f), 0.8) : wp(A.hand), end = this.at ?? this.missed, out = this.at ? this.shot : Math.sin(Math.PI * clamp(this.lost / 0.42, 0, 1)), stops = [hand, ...this.pins.map((x) => x.p).reverse(), hand.clone().lerp(end, this.at && this.pins.length ? 1 : out)]; if (this.at && this.pins.length) stops[stops.length - 1] = end.clone();
    const lens = stops.slice(1).map((x, i) => x.distanceTo(stops[i])), all = Math.max(0.01, lens.reduce((a, b) => a + b, 0)), flying = 1 - (this.at ? this.shot : 0), slack = this.at && this.shot >= 1 && !this.zip ? clamp(this.long - lens[0], 0, 6) : 0, side = end.clone().sub(hand).cross(V(0, 1, 0)).normalize(), at = (s) => { let i = 0; while (i < lens.length - 1 && s > lens[i]) s -= lens[i++]; const u = clamp(s / Math.max(0.01, lens[i]), 0, 1), q = stops[i].clone().lerp(stops[i + 1], u), bow = Math.sin(Math.PI * u); if (!i) { q.y -= bow * (Math.sqrt(slack * lens[0]) * 0.5 + 0.004 * lens[0]); if (flying > 0) { const a = 0.5 * flying * Math.min(1, lens[0] / 6) * bow; q.addScaledVector(side, a * Math.sin(u * 19 - this.t * 40)); q.y += a * 0.7 * Math.cos(u * 15 - this.t * 34); } } return q; };
    const m = new THREE.Matrix4(), up = V(0, 1, 0), pts = Array.from({ length: SEGS + 1 }, (_, i) => at((all * i) / SEGS)); for (let i = 0; i < SEGS; i++) { const d = pts[i + 1].clone().sub(pts[i]), l = Math.max(1e-4, d.length()); this.line.setMatrixAt(i, m.compose(pts[i], new THREE.Quaternion().setFromUnitVectors(up, d.divideScalar(l)), V(1, l * 1.02, 1))); } this.line.instanceMatrix.needsUpdate = true;
    const d = pts[SEGS].clone().sub(pts[SEGS - 1]).normalize(); this.hook.scale.setScalar(1); this.hook.position.copy(pts[SEGS]).addScaledVector(d, -0.05); this.hook.quaternion.setFromUnitVectors(V(0, 0, 1), d);
  }
}
