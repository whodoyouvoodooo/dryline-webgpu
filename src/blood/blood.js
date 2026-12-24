// Blood: wounds that spurt, drip and pool, prints of boots that went through it, bodies that drag it along, and bits of flesh.
// The look follows 7vin's (@xounotop) blood: messy, stringy, amber where thin and black where thick. None of it is a fluid solver.
import * as THREE from 'three/webgpu';
import { attribute, float, mix, smoothstep, uniformArray, uniform, length, vec3, vec4, positionGeometry, normalLocal, Loop, Fn, int } from 'three/tsl';
import { noise } from '../noise.js';
import { Surface } from './surface.js';
import { Strands, Solid } from './strands.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), { clamp } = THREE.MathUtils, KEY = 'dryline-blood', STAINS = 12, BITS = 48, FULL = 0.12;
// strands to the front and out of the back, their speed, thickness, how hard the wound goes on bleeding, how far fine spatter carries
const WOUND = { pistol: [3, 6, 5, 0.0042, 0.8, 0.8], smg: [2, 5, 5, 0.004, 0.7, 0.8], rifle: [3, 9, 7.5, 0.0044, 1, 1], marksman: [6, 20, 10, 0.0055, 1.6, 1.5], shotgun: [12, 22, 7, 0.0055, 1.8, 1.4], lmg: [4, 11, 8, 0.0046, 1.1, 1.1], launcher: [22, 26, 8, 0.0065, 2.2, 1.6], fist: [0, 2, 3, 0.0028, 0.12, 0.25], blade: [8, 4, 4.5, 0.0045, 1.5, 0.6] };

// Blood soaking into a figure: spots in the pose it was made in, each with how far it has spread.
export function stains() { const list = Array.from({ length: STAINS }, () => new THREE.Vector4(0, -99, 0, 0.001)); return { list, node: uniformArray(list, 'vec4'), at: 0 }; }
export const soaked = (s) => Fn(() => { // 0 to 1; it runs down further than up
  const p = positionGeometry, n = noise(p.mul(21)).mul(0.34).add(noise(p.mul(67)).mul(0.22)), run = noise(vec3(p.x.mul(40), p.y.mul(3), p.z.mul(40))).mul(0.5).add(0.5), sum = float(0).toVar();
  Loop(STAINS, ({ i }) => { const w = s.node.element(i), d = p.sub(w.xyz), low = d.y.lessThan(0), l = length(vec3(d.x, d.y.mul(low.select(mix(float(0.75), float(0.24), run), float(1.1))), d.z)).div(w.w); sum.assign(sum.max(smoothstep(1.05, 0.55, l.add(n)))); }); return sum;
})();
export const stained = (m, s) => { const k = soaked(s).toVar(), c = m.colorNode, r = m.roughnessNode ?? float(m.roughness); m.colorNode = c.type === 'vec4' || c.nodeType === 'vec4' ? vec4(mix(c.rgb, c.rgb.mul(vec3(0.2, 0.012, 0.01)).add(vec3(0.045, 0.0008, 0.0008)), k), c.a) : mix(c, c.mul(vec3(0.2, 0.012, 0.01)).add(vec3(0.045, 0.0008, 0.0008)), k); m.roughnessNode = mix(r, float(0.24), k.mul(0.85)); return m; };

export class Blood {
  constructor(renderer, scene, range, squad, sound) {
    this.surface = new Surface(renderer, scene); this.solid = new Solid(range); this.air = new Strands(scene, this.surface, this.solid); Object.assign(this, { range, squad, sound, wounds: [], feet: new Map(), wet: new Map(), t: 0, dripAt: 0 }); this.much = 1; try { const k = Number(JSON.parse(localStorage.getItem(KEY) ?? '1')); if (Number.isFinite(k)) this.much = clamp(k, 0, 2.5); } catch { /* private window */ }
    this.surface.lies = (s, u, w, r, thick) => { if (s.k !== 1) return; const n = Math.ceil(r / FULL); for (let a = -n + 1; a < n; a++) for (let b = -n + 1; b < n; b++) { const k = `${Math.round(s.c * 20)}|${Math.floor(u / FULL) + a}|${Math.floor(w / FULL) + b}`, e = this.wet.get(k) ?? { a: 0, t: 0 }; e.a = Math.min(3, e.a * Math.exp((e.t - this.t) / 45) + thick * Math.min(1, (r * r) / (FULL * FULL * 0.16))); e.t = this.t; this.wet.set(k, e); } };
    this.air.onLand = (f, x, y, z, r, v) => { if (r > 0.0022 && this.t - this.dripAt > 0.035) { this.dripAt = this.t; this.sound?.('drip', V(x, y, z), Math.min(1.4, 0.25 + v * 0.1)); } };
    { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = V().fromBufferAttribute(p, i), k = 0.72 + 0.32 * Math.sin(v.x * 5 + v.y * 3) * Math.cos(v.z * 4 - v.y * 2); p.setXYZ(i, v.x * k * 1.25, v.y * k * 0.7, v.z * k * 0.9); } g.computeVertexNormals();
      const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.22 }), q = positionGeometry, a = noise(q.mul(2.2)).mul(0.5).add(0.5), b = noise(q.mul(vec3(3, 14, 3))).mul(0.5).add(0.5); m.colorNode = mix(mix(vec3(0.2, 0.006, 0.006), vec3(0.42, 0.035, 0.026), b), vec3(0.62, 0.38, 0.22), smoothstep(0.62, 0.74, a).mul(0.8)); m.roughnessNode = mix(float(0.18), float(0.4), a); this.mesh = new THREE.InstancedMesh(g, m, BITS); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.bits = Array.from({ length: BITS }, () => ({ life: 0 })); this.nextBit = 0; const o = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < BITS; i++) this.mesh.setMatrixAt(i, o); scene.add(this.mesh); }
  }
  set level(k) { this.much = k; try { localStorage.setItem(KEY, JSON.stringify(k)); } catch { /* private window */ } if (!k) this.clean(); }
  clean() { this.surface.clear(); this.air.clear(); this.wounds.length = 0; this.wet.clear(); this.feet.clear(); for (const b of this.bits) b.life = 0; for (const f of this.squad?.figures ?? []) this.wash(f); }
  wash(f) { for (const w of f.stains?.list ?? []) w.set(0, -99, 0, 0.001); }
  back(agent) { this.wounds = this.wounds.filter((w) => w.r !== agent); const f = this.squad.figures[agent.id]; if (f) this.wash(f); } // on their feet for the next drill

  // A burst out of a point: `n` strands about d, `v` metres a second, `wide` of the cone. What a mod calls as well.
  burst(p, d, { n = 6, v = 6, r = 0.004, wide = 0.35, mist = 1, dv = null } = {}) {
    n = Math.round(n * this.much + Math.random() * 0.6); d = d.clone().normalize(); const e = V();
    for (let i = 0; i < n; i++) { e.set(rnd(-1, 1), rnd(-0.8, 1.1), rnd(-1, 1)).multiplyScalar(wide * Math.random() ** 0.6).add(d).normalize(); const long = Math.random(); this.air.strand(p, e, v * rnd(0.35, 1.15), long < 0.25 ? 1 : Math.floor(rnd(3, long > 0.8 ? 15 : 9)), r * rnd(0.5, 1.35), { curl: rnd(0.4, 1.7), snap: rnd(0.1, 0.32), lag: rnd(0.3, 0.8), dv }); }
    if (mist > 0) { const h = this.range.cast(p, d, 3.6); if (h && !h.plate) { const f = this.#face(h), k = 1 - h.t / 4.2; if (f) for (let i = 0; i < 2 + 2 * mist; i++) this.surface.add(f, f.u + rnd(-0.35, 0.35) * h.t * 0.5, f.w + rnd(-0.35, 0.35) * h.t * 0.5, rnd(0.1, 0.24) * (0.6 + h.t * 0.3) * mist, rnd(0.09, 0.2) * (0.6 + h.t * 0.3) * mist, rnd(0, 6), 0.75 * k * this.much, 4); } else if (this.solid.floor !== false) { const f = this.solid.under(p.x + d.x * 1.2, p.y + 0.02, p.z + d.z * 1.2); if (f) this.surface.add(f, f.k === 0 ? this.solid.z : this.solid.x, f.k === 1 ? this.solid.z : this.solid.y, rnd(0.45, 0.8) * mist, rnd(0.2, 0.32) * mist, Math.atan2(d.z, d.x), 0.55 * this.much, 4); } }
  }
  #face(h) { const n = h.n, k = Math.abs(n.x) > 0.5 ? 0 : Math.abs(n.y) > 0.5 ? 1 : 2, s = Math.sign(n.getComponent(k)), e = 0.03, f = this.solid.hit(h.p.x + n.x * e, h.p.y + n.y * e, h.p.z + n.z * e, h.p.x - n.x * e, h.p.y - n.y * e, h.p.z - n.z * e); if (!f || f.k !== k || f.up !== s) return null; f.u = k === 0 ? h.p.z : h.p.x; f.w = k === 1 ? h.p.z : h.p.y; return f; }

  // One of them is hit (squad.js). `dead`: this was the last of it.
  hit(h, kind, force = 1, dead = false) {
    if (!this.much) return; const [front, rear, v, r, bleed, mist] = WOUND[kind] ?? WOUND.rifle, f = this.squad.figures[h.agent.id], d = h.dir.clone().normalize(), p = h.p.clone().addScaledVector(d, 0.06), out = p.clone().addScaledVector(d, h.head ? 0.13 : 0.19), k = Math.min(1.3, force) * (h.head ? 1.5 : 1), dv = V(...h.agent.v).multiplyScalar(0.5);
    if (kind === 'blade') { const a = d.clone().cross(V(0, 1, 0)).normalize(), s = Math.random() < 0.5 ? 1 : -1; for (let i = 0; i < 9; i++) this.burst(p, a.clone().multiplyScalar(s).applyAxisAngle(d, -0.9 + i * 0.24).addScaledVector(d, -0.25), { n: 1.4 * k, v: v * rnd(0.6, 1.2), r, wide: 0.1, mist: 0, dv }); } // thrown off the edge in a fan
    else { this.burst(p, d.clone().negate(), { n: front * k, v: v * 0.45, r: r * 0.85, wide: 0.75, mist: 0, dv }); this.burst(out, d, { n: rear * k, v, r, wide: h.head ? 0.5 : 0.38, mist: mist * (h.head ? 1.3 : 1), dv }); }
    if (kind === 'fist' && !h.head) return; if (dead && (kind === 'launcher' || (h.head && /marksman|shotgun/.test(kind)))) this.pieces(out, d, kind === 'launcher' ? 14 : 9, v * 0.7);
    if (!f?.skeleton?.boneMatrices || !f.names) return; const j = f.names.indexOf('mixamorig' + h.part); if (j < 0) return; const M = new THREE.Matrix4().fromArray(f.skeleton.boneMatrices, j * 16); if (Math.abs(M.determinant()) < 1e-6) return; const inv = M.clone().invert(), at = p.clone().applyMatrix4(inv), w = { r: h.agent, f, j, at, dir: d.clone().negate().transformDirection(inv), flow: bleed * k, t: 0, beat: rnd(0, 0.3), drip: 0, seen: false }; this.wounds.push(w); if (this.wounds.length > 28) this.wounds.shift();
    const s = f.stains; for (const [q, size] of kind === 'fist' ? [[at, 0.03]] : [[at, 0.035], [out.clone().applyMatrix4(inv), 0.055]]) { const e = s.list[s.at++ % STAINS]; e.set(q.x, q.y, q.z, size * k); e.goal = size * k * rnd(2, 3.1) * (0.6 + 0.4 * bleed); }
  }
  // Flesh thrown about.
  pieces(p, d, n = 8, v = 5) { for (let i = 0; i < n * Math.min(1.5, this.much); i++) { const b = this.bits[this.nextBit++ % BITS], a = V(rnd(-1, 1), rnd(-0.2, 1.4), rnd(-1, 1)).multiplyScalar(0.6).add(d).normalize(); Object.assign(b, { life: rnd(35, 60), p: p.clone().addScaledVector(a, 0.05), v: a.multiplyScalar(v * rnd(0.4, 1.2)), q: new THREE.Quaternion().random(), w: V(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)), size: rnd(0.012, 0.036), still: false, trail: 0 }); } }

  #wounds(dt) {
    const M = new THREE.Matrix4(), p = V(), d = V();
    for (const f of this.squad?.figures ?? []) for (const w of f.stains?.list ?? []) if (w.goal && w.w < w.goal) w.w = Math.min(w.goal, w.w + dt * (w.goal - w.w + 0.004) * 0.35);
    for (const w of this.wounds) {
      w.t += dt; const dead = !w.r.hp, fade = dead ? Math.exp(-Math.max(0, w.t - 2) / 11) : Math.exp(-w.t / 5), flow = w.flow * fade * this.much; if (flow < 0.03) { w.over = true; continue; }
      M.fromArray(w.f.skeleton.boneMatrices, w.j * 16); p.copy(w.at).applyMatrix4(M); d.copy(w.dir).transformDirection(M); if (!Number.isFinite(p.x)) continue; const v = w.was ? p.clone().sub(w.was).divideScalar(Math.max(dt, 0.001)).clampLength(0, 4).multiplyScalar(0.6) : V(); w.was = (w.was ?? V()).copy(p); d.y += 0.15; d.normalize(); const low = p.y < 0.28;
      if ((w.beat -= dt) < 0 && w.t < (dead ? 3.2 : 6)) { w.beat = 0.62; const n = Math.ceil(flow * 2.4); for (let i = 0; i < n; i++) this.air.strand(p, V(rnd(-0.25, 0.25), rnd(-0.1, 0.3), rnd(-0.25, 0.25)).add(d).normalize(), rnd(1, 2.6) * Math.min(1.4, 0.5 + flow), Math.floor(rnd(4, 11)), 0.0038 * rnd(0.7, 1.2), { curl: 0.5, snap: rnd(0.14, 0.4), lag: 0.85, dv: v }); } // with the heart
      if ((w.drip -= dt) < 0) { w.drip = low ? 0.045 : rnd(0.05, 0.2) / Math.max(0.3, flow); if (low) { const f = this.solid.under(p.x, p.y + 0.12, p.z); if (f?.k === 1 && flow > 0.05) this.surface.add(f, this.solid.x + rnd(-0.04, 0.04), this.solid.z + rnd(-0.04, 0.04), rnd(0.045, 0.085), rnd(0.045, 0.085), 0, 0.62 * Math.min(1.5, flow), 3); } else this.air.drop(p, v.x + rnd(-0.12, 0.12), v.y, v.z + rnd(-0.12, 0.12), 0.003 * rnd(0.7, 1.4)); }
    } if (this.wounds.some((w) => w.over)) this.wounds = this.wounds.filter((w) => !w.over);
  }
  // Bodies and slides pull it along; boots carry it away.
  // A box went away or somewhere else: what lay on it goes, and what hung from it falls.
  moved(b) { if (!b.key) return; for (let i = 0; i < 6; i++) { const id = b.key * 6 + i; if (this.solid.faces.delete(id)) this.surface.forget(id); } const s = this.air.stuck; for (let i = 0; i < this.air.top; i++) if (s[i]?.box === b) s[i] = null; }
  #under(x, z) { const f = this.solid; const face = f.hit(x, 0.3 + (this.y ?? 0), z, x, (this.y ?? 0) - 0.25, z); return face?.k === 1 ? face : null; }
  amount(x, y, z) { const e = this.wet.get(`${Math.round(y * 20)}|${Math.floor(x / FULL)}|${Math.floor(z / FULL)}`); return e ? e.a * Math.exp((e.t - this.t) / 45) : 0; }
  foot(key, p, dir, dt, floor, pace = 0) {
    let f = this.feet.get(key); if (!f) this.feet.set(key, (f = { load: 0, down: true, was: p.clone() })); const v = p.distanceTo(f.was) / Math.max(dt, 1e-3), high = p.y - floor; f.was.copy(p); const down = high < 0.135 && v < 1.1 + 0.45 * pace;
    if (down && !f.down) { const x = p.x + dir.x * 0.07, z = p.z + dir.z * 0.07, here = Math.max(this.amount(x, floor, z), this.amount(x + dir.x * 0.1, floor, z + dir.z * 0.1), this.amount(x - dir.x * 0.1, floor, z - dir.z * 0.1)); if (here > 0.12) { if (here > 0.5) this.sound?.('squelch', p, Math.min(1, here * 0.5)); f.load = Math.max(f.load, Math.min(1, here * 0.75)); }
      if (f.load > 0.035) { const face = this.solid.hit(x, floor + 0.2, z, x, floor - 0.15, z); if (face?.k === 1) this.surface.add(face, x, z, 0.148, 0.052, Math.atan2(dir.z, dir.x), 0.5 * f.load ** 0.8, 2); f.load *= 0.78; } }
    if (high > 0.16) f.down = false; else if (down) f.down = true;
    if (high < 0.13 && v > 0.25 && v < 5 && this.amount(p.x, floor, p.z) > 0.15) this.surface.drag(V(p.x + dir.x * 0.07, floor, p.z + dir.z * 0.07), V(dir.x, 0, dir.z).multiplyScalar(v * dt), 0.07, 0.5);
  }
  #walkers(dt, player, body) {
    const p = V(), q = V(), pair = (key, b, floor, pace) => { for (const s of ['Left', 'Right']) { const a = b.B(s + 'Foot'), t = b.B(s + 'ToeBase'); if (!a || !t) return; a.getWorldPosition(p); t.getWorldPosition(q); q.sub(p).setY(0); if (q.lengthSq() < 1e-6) continue; this.foot(key + s, p, q.normalize(), dt, floor, pace); } };
    if (body && player) { const y = player.floorAt(player.p[0], player.p[2], player.p[1] + 0.33); if (player.ground) pair('you', body, y, Math.hypot(player.v[0], player.v[2])); if (player.walk.slide > 0 || player.walk.floorPose > 0.5) { const v = V(player.v[0], 0, player.v[2]); if (v.length() > 0.4 && this.wet.size) { this.surface.drag(V(player.p[0], y, player.p[2]), v.clone().multiplyScalar(dt), 0.24, 0.9); this.surface.drag(V(player.p[0], y, player.p[2]).addScaledVector(v.normalize(), 0.45), v.clone().multiplyScalar(dt * Math.hypot(player.v[0], player.v[2])), 0.11, 0.8); } } }
    for (const r of this.squad?.on ? this.squad.units : []) { const f = this.squad.figures[r.id]; if (!r.ready || !f) continue; if (r.doll) { if (this.wet.size) for (const n of r.doll.nodes) { const v = Math.hypot(n.v.x, n.v.z); if (n.p.y < n.rad + 0.03 && v > 0.12) this.surface.drag(V(n.p.x, 0, n.p.z), V(n.v.x, 0, n.v.z).multiplyScalar(dt), n.rad * 0.95, 0.85); } } else if (!r.rest && this.wet.size && Math.hypot(r.v[0], r.v[2]) > 0.1) pair('r' + r.id, f.body, 0, Math.hypot(r.v[0], r.v[2])); }
  }
  #pieces(dt) {
    const m = new THREE.Matrix4(), s = V(), q = new THREE.Quaternion(); let any = false;
    for (let i = 0; i < BITS; i++) { const b = this.bits[i]; if (!(b.life > 0)) { if (b.shown) { b.shown = false; this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0)); any = true; } continue; } b.life -= dt; if (b.still && b.life > 1) continue; any = b.shown = true;
      if (!b.still) { const a = b.p.clone(); b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); const w = b.w.length(); if (w > 0.05) b.q.premultiply(q.setFromAxisAngle(b.w.clone().divideScalar(w), w * dt)); const f = this.solid.hit(a.x, a.y, a.z, b.p.x, b.p.y - b.size * 0.5, b.p.z);
        if (f) { const sp = b.v.length(), c = ['x', 'y', 'z'][f.k], S = this.solid; b.p.set(S.x, S.y, S.z); b.p[c] += f.up * b.size * 0.55; this.surface.add(f, f.k === 0 ? S.z : S.x, f.k === 1 ? S.z : S.y, b.size * rnd(1.2, 2.2), b.size * rnd(0.9, 1.4), rnd(0, 6), 1.1, 0); if (sp > 1.5) this.sound?.('squelch', b.p, 0.5); b.v[c] *= -0.22; b.v.x *= f.k === 0 ? 1 : 0.5; b.v.z *= f.k === 2 ? 1 : 0.5; b.w.multiplyScalar(0.45); if (f.k === 1 && f.up > 0 && b.v.length() < 0.5) b.still = true; }
        else if ((b.trail -= dt) < 0 && b.v.lengthSq() > 2) { b.trail = rnd(0.02, 0.06); this.air.drop(b.p, b.v.x * 0.5, b.v.y * 0.5, b.v.z * 0.5, rnd(0.0014, 0.003)); } }
      this.mesh.setMatrixAt(i, m.compose(b.p, b.q, s.setScalar(b.size * Math.min(1, b.life)))); } if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
  step(dt, player, body) { this.t += dt; if (!this.much) return; this.#wounds(dt); this.air.step(dt); this.#walkers(dt, player, body); this.#pieces(dt); this.surface.step(dt); if (this.wet.size > 6000) for (const [k, e] of this.wet) if (this.t - e.t > 90) this.wet.delete(k); }
  warm(on) { this.surface.warm(on); this.air.warm(on); }
  panel(el) { const h = document.createElement('h2'), box = document.createElement('div'), l = document.createElement('label'), n = document.createElement('span'), i = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 2.5, step: 0.25 }), b = document.createElement('button'), show = () => { i.value = this.much; n.textContent = this.much ? `Blood  ${Math.round(this.much * 100)}%` : 'Blood  off'; }; h.textContent = 'Blood'; box.className = 'tune'; i.oninput = () => { this.level = Number(i.value); show(); }; b.textContent = 'Wash everything'; b.onclick = () => this.clean(); l.append(n, i); box.append(l, b); el.append(h, box); show(); }
}
