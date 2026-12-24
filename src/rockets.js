// What flies: rockets, 40 mm grenades, the top-attack missile and the smoke canister, and what happens where they land.
// The fire ball and its smoke are volumes (clouds.js, kind 1); sparks, rubble, the trail and the flash are effects.js.
import * as THREE from 'three/webgpu';
import { clouds } from './clouds.js';
import { away, say } from './sound.js';
const V = (...a) => new THREE.Vector3(...a), Z = V(0, 0, 1), rnd = (a, b) => a + Math.random() * (b - a), { clamp } = THREE.MathUtils;

// speed: metres a second off the tube, then the most it reaches; push: seconds until the motor lights; size: metres of fire ball.
const ROUND = {
  rocket: { speed: 38, top: 82, gain: 120, push: 0.06, drop: 1.2, size: 2.2, trail: 0.34 }, shell: { speed: 58, top: 58, gain: 0, push: 9, drop: 10, size: 1.5, trail: 0 },
  missile: { speed: 13, top: 46, gain: 60, push: 0.34, drop: 5, size: 2.5, trail: 0.3, turn: 4.4 }, heat: { speed: 66, top: 66, gain: 0, push: 9, drop: 3, size: 2, trail: 0.9 }, can: { speed: 12.5, top: 13, gain: 0, push: 9, drop: 13, size: 0, trail: 0 },
};
export const LAUNCHERS = { 14: 'rocket', 63: 'missile', 64: 'shell', 65: 'rocket', 66: 'heat' };

const lathe = (p, n = 18) => new THREE.LatheGeometry(p.map(([r, z]) => new THREE.Vector2(r, z)), n).rotateX(Math.PI / 2), paint = (color, metalness = 0.2, roughness = 0.55) => new THREE.MeshStandardNodeMaterial({ color, metalness, roughness, side: THREE.DoubleSide });
function models() {
  const green = paint(0x46502f), dark = paint(0x23262a, 0.6, 0.45), brass = paint(0xb98a3c, 0.9, 0.32), sand = paint(0x6f6a4c), grey = paint(0x8a9096, 0.5, 0.4), group = (...m) => { const g = new THREE.Group(); for (const [geo, mat] of m) { const o = new THREE.Mesh(geo, mat); o.castShadow = true; o.frustumCulled = false; g.add(o); } return g; };
  const fins = (n, len, span, z, sweep = 0.03) => { const g = []; for (let i = 0; i < n; i++) { const s = new THREE.Shape([[0.012, 0], [span, -sweep], [span, -sweep - len * 0.5], [0.012, -len]].map((q) => new THREE.Vector2(...q))), f = new THREE.ExtrudeGeometry(s, { depth: 0.0016, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 0, z).rotateZ((i / n) * Math.PI * 2); g.push(f); } return g; };
  return {
    rocket: () => group([lathe([[0, 0.5], [0.006, 0.49], [0.011, 0.44], [0.03, 0.33], [0.0425, 0.22], [0.0425, 0.16], [0.02, 0.04], [0.02, -0.12]]), green], [lathe([[0.02, -0.12], [0.02, -0.36], [0.013, -0.4], [0, -0.4]]), dark], ...fins(4, 0.12, 0.1, -0.26).map((f) => [f, grey])),
    missile: () => group([lathe([[0, 0.54], [0.03, 0.52], [0.052, 0.47], [0.0625, 0.42], [0.0625, -0.5], [0.045, -0.54], [0, -0.54]], 24), sand], [lathe([[0.0632, 0.3], [0.0632, 0.26]]), dark], ...fins(8, 0.16, 0.15, 0.08).map((f) => [f, dark]), ...fins(4, 0.1, 0.14, -0.4).map((f) => [f, dark])),
    heat: () => group([lathe([[0, 0.3], [0.012, 0.29], [0.03, 0.2], [0.042, 0.12], [0.042, -0.14], [0.02, -0.2], [0, -0.2]], 22), green], ...fins(6, 0.1, 0.07, -0.12).map((f) => [f, grey])),
    shell: () => group([lathe([[0, 0.058], [0.01, 0.056], [0.0175, 0.042], [0.02, 0.026]]), brass], [lathe([[0.02, 0.026], [0.02, -0.036], [0, -0.036]]), green]),
    can: () => group([lathe([[0, 0.064], [0.022, 0.064], [0.029, 0.055], [0.029, -0.055], [0.022, -0.064], [0, -0.064]], 24), grey], [lathe([[0.0296, 0.03], [0.0296, 0.012]]), sand], [lathe([[0.01, 0.064], [0.012, 0.085], [0, 0.088]]), dark]),
  };
}

export class Rockets {
  // host: { fx, range, squad, feel, pad, camera, lens, eye(): where the player's eye is, hear(p): [distance, side], score(n) }
  constructor(scene, host) {
    Object.assign(this, host); this.host = host; this.scene = scene; this.live = []; this.spent = {}; this.shocks = []; this.late = []; this.make = models(); this.warm = [];
    for (const k of Object.keys(ROUND)) { const m = this.make[k](); m.scale.setScalar(1e-4); m.position.y = -1; scene.add(m); (this.spent[k] = []).push(m); } // so that the first shot needs no new shader
  }
  #model(k) { const m = this.spent[k].pop() ?? this.make[k](); m.scale.setScalar(1); m.visible = true; if (!m.parent) this.scene.add(m); return m; }

  // `from`: the muzzle; `eye`, `aim`: the sight line. The round flies to where that line meets something.
  fire(gun, from, eye, aim, along) {
    const kind = LAUNCHERS[gun], R = ROUND[kind], wall = this.range.cast(eye, aim, 220), man = this.squad?.contact(eye, aim, wall?.t ?? 220), goal = man ? man.p.clone() : wall ? wall.p.clone() : eye.clone().addScaledVector(aim, 120), far = eye.distanceTo(goal), start = far < 1.4 || !from ? eye.clone().addScaledVector(aim, 0.25) : from.clone();
    const dir = goal.clone().sub(start).normalize(); if (R.drop && kind !== 'missile') { const t = far / ((R.speed + R.top) / 2); dir.y += Math.min(0.35, (0.5 * R.drop * t * t) / Math.max(far, 1)) * (kind === 'shell' ? 0.35 : 1); dir.normalize(); } // sights are set for this much drop; the lobbed shell still falls short far out
    if (kind === 'missile') dir.y += 0.28;
    this.live.push({ kind, R, p: start, v: dir.normalize().multiplyScalar(R.speed), age: 0, gone: 0, goal, man: man?.agent, low: false, model: this.#model(kind), roll: 0 }); if (kind !== 'shell') this.#back(start, along ?? aim, kind); else this.fx.puffs(start, aim, 5, 0.1);
  }
  toss(eye, aim) { const v = aim.clone().multiplyScalar(ROUND.can.speed); v.y += 3; this.live.push({ kind: 'can', R: ROUND.can, p: eye.clone().addScaledVector(aim, 0.35), v, age: 0, gone: 0, model: this.#model('can'), roll: 0, spin: V(rnd(-9, 9), rnd(-5, 5), rnd(6, 14)) }); say('whoosh', 0.2, 1.15); }

  // Hot gas out of the back of the tube, and the dust it lifts.
  #back(p, dir, kind) {
    const rear = p.clone().addScaledVector(dir, -1.25), out = dir.clone().negate(), wall = this.range.cast(rear, out, 4), soft = kind === 'missile' ? 0.55 : 1; this.fx.jet(rear, out, 0.55 * soft); for (let i = 0; i < 16 * soft; i++) this.fx.puff1({ p: rear.clone().addScaledVector(out, rnd(0, Math.min(1.6, wall?.t ?? 9))), v: out.clone().multiplyScalar(rnd(2, 10)).add(V(rnd(-1.4, 1.4), rnd(-0.6, 1.2), rnd(-1.4, 1.4))), life: rnd(0.9, 1.9), size: rnd(0.16, 0.34), grow: rnd(1.6, 2.8), a: rnd(0.25, 0.5), c: rnd(0.7, 0.86) });
    const f = this.range.cast(rear, V(0, -1, 0), 3); if (f) for (let i = 0; i < 10 * soft; i++) { const a = rnd(0, 6.283); this.fx.puff1({ p: f.p.clone().addScaledVector(out, rnd(0, 1.6)).add(V(0, 0.08, 0)), v: V(Math.cos(a) * rnd(0.6, 3), rnd(0.1, 0.5), Math.sin(a) * rnd(0.6, 3)).addScaledVector(out, 2), life: rnd(0.8, 1.6), size: rnd(0.2, 0.4), grow: 2, a: 0.3, c: 0.66 }); }
  }

  step(dt) {
    for (const f of this.late.splice(0)) f();
    const eye = this.eye();
    this.live = this.live.filter((r) => {
      const { R } = r; r.age += dt; const burn = r.age > R.push; if (burn && !r.lit) { r.lit = true; this.fx.jet(r.p.clone(), r.v.clone().normalize().negate(), 0.3); if (r.kind === 'missile') { const [d, s] = this.hear(r.p); away('rocket', d, s, 0.5, 1); } }
      let sp = r.v.length(); if (burn && r.kind !== 'can') sp = Math.min(R.top, sp + R.gain * dt);
      if (R.turn && burn) { // up and over, then down onto it
        if (r.man?.hp) r.goal.set(r.man.p[0], r.man.p[1] + 1, r.man.p[2]); const to = r.goal.clone().sub(r.p), flat = Math.hypot(to.x, to.z), high = Math.min(11, 3 + flat * 0.34); r.full ??= flat; if (flat < r.full * 0.62 || r.p.y > r.goal.y + high) r.low = true; const want = r.low ? to.normalize() : V(to.x, flat * 0.9, to.z).normalize(), way = r.v.clone().normalize(), a = way.angleTo(want); if (a > 1e-4) { way.lerp(want, Math.min(1, (R.turn * (r.low ? 1.7 : 1) * dt) / a)).normalize(); r.v.copy(way); } r.v.setLength(sp);
      } else { r.v.setLength(sp); r.v.y -= R.drop * dt * (burn ? 0.4 : 1); }
      const step = r.v.length() * dt, dir = r.v.clone().normalize(), hit = this.range.cast(r.p, dir, step + 0.03), man = r.kind !== 'can' && this.squad?.contact(r.p, dir, hit?.t ?? step + 0.03), was = r.p.clone();
      if (r.kind === 'can') { if (hit) { r.p.copy(hit.p).addScaledVector(hit.n, 0.035); const k = r.v.dot(hit.n); r.v.addScaledVector(hit.n, -1.35 * k).multiplyScalar(0.55); if (Math.abs(k) > 1) { const [d, s] = this.hear(r.p); away('clank', d, s, 0.4, rnd(0.9, 1.1)); } } else r.p.addScaledVector(r.v, dt); r.model.rotateOnAxis(r.spin.clone().normalize(), r.spin.length() * dt); r.model.position.copy(r.p); if (r.age > 0.55 && !r.open) { r.open = true; this.smoke?.(r.p); const [d, s] = this.hear(r.p); away('screen', d, s, 0.52); } if (r.age > 9) { this.#drop(r); return false; } return true; }
      if (man || hit) { const at = man || hit; r.p.copy(at.p); this.#wake(r, was, dir); this.boom(at.p, man ? dir.clone().negate() : hit.n, R.size, man || null, hit); this.#drop(r); return false; }
      r.p.addScaledVector(dir, step); r.gone += step; r.roll += dt * (r.kind === 'rocket' ? 14 : r.kind === 'shell' ? 30 : 2); r.model.position.copy(r.p); r.model.quaternion.setFromUnitVectors(Z, dir).multiply(new THREE.Quaternion().setFromAxisAngle(Z, r.roll)); this.#wake(r, was, dir); if (r.age > 6 || r.p.distanceTo(this.camera.position) > 260) { this.#drop(r); return false; } return true;
    });
    const s = this.lens.shock.value; this.shocks = this.shocks.filter((k) => (k.age += dt) < 0.36); const k = this.shocks[this.shocks.length - 1]; s.w = 0; if (k) { const q = k.p.clone().project(this.camera), d = Math.max(0.8, k.p.distanceTo(this.camera.position)); if (q.z < 1) s.set(q.x * 0.5 + 0.5, 0.5 - q.y * 0.5, ((k.size * 1.2 + k.age * 34) / d) * 0.9, (1 - k.age / 0.36) ** 2 * Math.min(1, 9 / d)); }
  }
  #drop(r) { r.model.visible = false; this.spent[r.kind].push(r.model); }
  // Smoke and fire behind a burning motor, evenly along the way it went.
  #wake(r, was, dir) {
    if (!r.R.trail || (!r.lit && r.kind !== 'heat')) return; const len = was.distanceTo(r.p); r.left = (r.left ?? 0) + len; while (r.left > r.R.trail) { r.left -= r.R.trail; const p = r.p.clone().addScaledVector(dir, -r.left - 0.45); this.fx.puff1({ p, v: dir.clone().multiplyScalar(-rnd(0.5, 3)).add(V(rnd(-0.35, 0.35), rnd(-0.1, 0.4), rnd(-0.35, 0.35))), life: rnd(1.5, 2.8), size: rnd(0.1, 0.17), grow: rnd(1.7, 3), a: r.kind === 'heat' ? 0.22 : rnd(0.45, 0.65), c: rnd(0.78, 0.92), hot: r.kind !== 'heat' }); }
    if (r.kind !== 'heat') this.fx.flame(r.p.clone().addScaledVector(dir, -0.42), dir.clone().negate());
  }

  // `size`: metres of fire ball. `man`: who it hit, if anyone.
  boom(p, n, size, man, hit) {
    const at = p.clone().addScaledVector(n, 0.12), floor = this.range.cast(at.clone().add(V(0, 0.02, 0)), V(0, -1, 0), 20), low = floor ? floor.p.y : 0, high = at.y - low > 1.3; clouds.blast(at, size / 1.7); this.late.push(() => clouds.add([at.x + n.x * size * 0.3, high ? at.y - size * 0.42 : low + 0.02, at.z + n.z * size * 0.3], { kind: high ? 2 : 1, size })); // a frame later: the walls are breaking in this one
    this.fx.boom(at, n, size); if (hit && !man) this.range.scorch(hit, size * 0.9); if (floor && at.y - low < size) this.range.scorch({ p: floor.p, n: V(0, 1, 0) }, size * 1.15); this.shocks.push({ p: at, size, age: 0 });
    const [d, side] = this.hear(at), near = Math.max(0, 1 - d / 22); away('boom', d, side, 1.15, rnd(0.86, 1) * (size > 2 ? 0.92 : 1.12), this.range.veil?.(this.eye(), at) ?? 0); this.feel.jolt += 0.075 * near * near * (Math.random() < 0.5 ? -1 : 1); this.feel.quake = Math.max(this.feel.quake ?? 0, near); this.pad?.kick(0.3 + 0.7 * near); this.feel.duress = Math.min(1, this.feel.duress + 0.5 * near);
    const R = size * 2.1; let won = 0;
    if (this.squad) for (const u of this.squad.units) { if (!u.ready || u.rest || !u.hp || !u.parts?.length) continue; const c = u.parts.find((q) => q[5] === 'Spine2') ?? u.parts[0], q = V(c[0], c[1], c[2]), way = q.clone().sub(at), l = way.length(); if (l > R || (u !== man?.agent && l > 0.3 && this.range.cast(at, way.clone().normalize(), l - 0.1))) continue; this.squad.tag({ agent: u, t: l, head: false, part: c[5], dir: way.normalize().add(V(0, 0.35, 0)).normalize(), p: q }, 'launcher', u === man?.agent ? 1.2 : 1.15 * (1 - l / R)); won += 10; }
    for (const t of this.range.plates) { const l = t.mesh.position.distanceTo(at); if (l < R * 0.8 && (hit?.plate === t || !this.range.cast(at, t.mesh.position.clone().sub(at).normalize(), l - 0.4))) { t.flash = 0.2; won += hit?.plate === t ? 10 : 5; } } if (won) this.score(won);
  }
}
