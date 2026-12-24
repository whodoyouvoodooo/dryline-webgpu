// What a shot leaves in the air: flash, hot gas, smoke, tracers, brass, and what it knocks out of a wall. The sprite sheets
// are the ARC9 pack's Modern Warfare set (public/fx, see tools/guns_data.py). Casing motion ported from the FPS's spent.js.
import * as THREE from 'three/webgpu';
import { uv, vec2, vec3, vec4, float, floor, mod, mix, smoothstep, texture, attribute, varying, instancedBufferAttribute } from 'three/tsl';
import { airy } from './post.js';

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), rnd = (a, b) => a + Math.random() * (b - a), V = (...a) => new THREE.Vector3(...a);

class Pool {
  constructor(scene, geo, mat, n) { this.mesh = new THREE.InstancedMesh(geo, mat, n); this.mesh.frustumCulled = false; this.items = Array.from({ length: n }, () => ({ life: 0 })); this.next = 0; this.o = new THREE.Object3D(); this.zero = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, this.zero); scene.add(this.mesh); }
  add(x) { x.max = x.life; this.items[this.next] = x; this.next = (this.next + 1) % this.items.length; return x; }
  each(dt, f) { let live = 0; this.items.forEach((x, i) => { if (x.life <= 0) { if (x.on) { this.mesh.setMatrixAt(i, this.zero); x.on = false; live++; } return; } live++; x.on = true; f(x, this.o, i); x.life -= dt; this.o.updateMatrix(); this.mesh.setMatrixAt(i, this.o.matrix); }); if (live) this.mesh.instanceMatrix.needsUpdate = true; this.mesh.visible = live > 0; }
}
// Textured quads that play through the squares of a sheet, two frames mixed. `look`: rgb tint, a strength; `cell`: frame, cells across, cells down.
class Sprites extends Pool {
  constructor(scene, map, n, [cols, rows], { add = false, order = 5, blackKey = false } = {}) {
    const g = new THREE.PlaneGeometry(1, 1), m = airy(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending })); super(scene, g, m, n); this.mesh.renderOrder = order; this.cells = cols * rows;
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.cell = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('look', this.look); g.setAttribute('cell', this.cell);
    const l = varying(attribute('look', 'vec4')), f = varying(attribute('cell', 'float')), at = (k) => { const c = floor(k), u = uv().clamp(0.004, 0.996); return texture(map, vec2(u.x.add(mod(c, cols)).div(cols), float(1).sub(floor(c.div(cols)).add(float(1).sub(u.y)).div(rows)))); };
    const a = at(f), b = at(f.add(1).min(cols * rows - 1)), t = add ? a : mix(a, b, f.fract()); m.colorNode = add ? vec4(t.rgb.mul(l.rgb).mul(l.a), 1) : vec4(t.rgb.mul(l.rgb), t.a.mul(l.a));
  }
  set(i, frame, r, g, b, a) { this.cell.array[i] = frame; this.look.array.set([r, g, b, a], i * 4); this.cell.needsUpdate = this.look.needsUpdate = true; }
}

// Turned casings. Length and width in millimetres; `neck`: how much of the length is the narrower mouth.
const CASE = { nine: [19, 9.9, 0], five7: [28, 7.9, 0.22], mag: [33, 13.4, 0], nato5: [45, 9.6, 0.24], nato7: [51, 11.9, 0.22], fifty: [99, 20.4, 0.2], shot: [70, 20.5, 0] };
const caseOf = (m = '', kind) => (/50bmg/.test(m) ? 'fifty' : /origin|jak|shot|725|m32/.test(m) || kind === 'shotgun' ? 'shot' : /357|pistol_shell/.test(m) ? 'mag' : /57x28/.test(m) ? 'five7' : /9mm|pi_/.test(m) ? 'nine' : /762|kar98|mg34|4570/.test(m) ? 'nato7' : 'nato5');
function shell(name) {
  const [L, D, neck] = CASE[name], l = L / 1000, r = D / 2000, mouth = neck ? r * 0.62 : r * 0.97, p = [[0, 0], [r * 0.3, 0], [r * 0.34, l * 0.012], [r * 0.98, 0], [r, l * 0.01], [r, l * 0.03], [r * 0.82, l * 0.045], [r * 0.82, l * 0.075], [r * 0.99, l * 0.1], [neck ? r * 0.93 : r * 0.97, l * (1 - neck - 0.08)], [mouth, l * (1 - neck)], [mouth, l], [mouth * 0.86, l], [mouth * 0.84, l * 0.6], [0, l * 0.55]];
  const g = new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 14).translate(0, -l / 2, 0).rotateZ(-Math.PI / 2); return g;
}

export class Effects {
  static async load(scene, say) {
    const tl = new THREE.TextureLoader(), T = {}; await Promise.all(['ring', 'front', 'side', 'star', 'dust', 'puff', 'smoke', 'wisp', 'flecks', 'sparks'].map(async (n) => { const t = T[n] = await tl.loadAsync(`/fx/${n}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; })); return new Effects(scene, say, T);
  }
  constructor(scene, say, T) {
    this.say = say; this.scene = scene; this.kind = 'rifle'; this.case = 'nato5'; this.hot = 0;
    this.shells = {}; for (const k of Object.keys(CASE)) { const hull = k === 'shot', m = new THREE.MeshStandardNodeMaterial({ metalness: hull ? 0 : 1, roughness: hull ? 0.5 : 0.24 }); if (hull) { const base = attribute('position', 'vec3').x.lessThan(-0.022); m.colorNode = base.select(vec3(0.72, 0.5, 0.2), vec3(0.42, 0.028, 0.02)); m.metalnessNode = base.select(1, 0); } else m.color.set(0xd9a441); this.shells[k] = new Pool(scene, shell(k), m, 40); this.shells[k].mesh.castShadow = true; }
    this.streaks = new Pool(scene, new THREE.BoxGeometry(1, 0.006, 0.006), airy(new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(12, 5.5, 1.5), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })), 160);
    this.trails = new Pool(scene, new THREE.BoxGeometry(1, 0.008, 0.008), airy(new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(2.6, 1.7, 0.8), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })), 24);
    this.front = new Sprites(scene, T.front, 12, [2, 2], { add: true, order: 9 }); this.side = new Sprites(scene, T.side, 24, [4, 2], { add: true, order: 9 }); this.ring = new Sprites(scene, T.ring, 8, [2, 2], { add: true, order: 9 }); this.star = new Sprites(scene, T.star, 12, [4, 4], { add: true, order: 9 });
    this.smoke = new Sprites(scene, T.smoke, 60, [8, 8], { order: 7 }); this.wisp = new Sprites(scene, T.wisp, 40, [8, 4], { order: 8 }); this.dust = new Sprites(scene, T.dust, 40, [4, 4], { order: 6 }); this.puff = new Sprites(scene, T.puff, 40, [4, 4], { order: 6 }); this.burst = new Sprites(scene, T.sparks, 16, [2, 1], { add: true, order: 8 });
    this.flecks = new Sprites(scene, T.flecks, 120, [8, 8], { order: 4 });
    this.wake = new Sprites(scene, T.smoke, 260, [8, 8], { order: 7 }); this.tongue = new Sprites(scene, T.side, 24, [4, 2], { add: true, order: 9 }); this.glow = new Sprites(scene, T.front, 24, [2, 2], { add: true, order: 9 });
    { const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 0.9, p.getY(i) * 0.62, p.getZ(i) * 0.75); g.computeVertexNormals(); const m = new THREE.MeshStandardNodeMaterial({ color: 0x7d7a74, roughness: 0.95, flatShading: true }); this.rubble = new Pool(scene, g, m, 90); this.rubble.mesh.castShadow = true; }
    this.light = new THREE.PointLight(0xffa850, 0, 11, 2); scene.add(this.light); this.flash = new THREE.PointLight(0xffa254, 0, 34, 1.7); scene.add(this.flash);
  }
  equip(d, kind) { this.kind = kind; this.type = d?.MuzzleParticle ?? 'muzzleflash_ar'; this.case = caseOf(d?.ShellModel, kind); this.bore = { nine: 0.8, five7: 0.75, mag: 1.35, nato5: 1, nato7: 1.3, fifty: 2.2, shot: 0.75 }[this.case]; }

  // `dir`: along the barrel. Each kind of gun has its own fire; none looks the same twice.
  fire(at, dir, first, { quiet: hush = false, flash = 1 } = {}) {
    const k = this.kind, deagle = /deagle/.test(this.type), quiet = hush || /suppressed/.test(this.type), size = quiet ? 0.05 : flash * { pistol: 0.15, smg: 0.14, rifle: 0.21, marksman: 0.27, shotgun: 0.32, lmg: 0.24, launcher: 0.4 }[k] * rnd(0.8, 1.2), p = at.clone(), d = dir.clone(); this.from = p; this.amp = quiet ? 0.12 : flash * { pistol: 0.7, smg: 0.65, rifle: 1, marksman: 1.4, shotgun: 1.5, lmg: 1.05, launcher: 1.8 }[k]; this.lit = 0.05; this.light.position.copy(p).addScaledVector(d, 0.12);
    if (deagle && !quiet) { this.ring.add({ life: 0.11, p: p.clone().addScaledVector(d, 0.03), d, spin: rnd(-0.5, 0.5), size: 0.3, fly: 1.6 }); this.front.add({ life: 0.05, p: p.clone().addScaledVector(d, 0.05), spin: rnd(0, 6), size: 0.16, f: 0, g: 3 }); this.amp = 1.5; } // the bright halo, straight out of the muzzle
    else {
      this.front.add({ life: 0.042, p: p.clone().addScaledVector(d, size * 0.28), spin: rnd(0, 6), size: size * rnd(0.9, 1.25), f: Math.random() < 0.7 ? 0 : 1, g: 3.2 });
      const tongues = k === 'shotgun' || k === 'launcher' ? 4 : k === 'lmg' || k === 'marksman' ? 3 : 2, turn = rnd(0, 3); for (let i = 0; i < tongues; i++) this.side.add({ life: rnd(0.028, 0.05), p: p.clone(), d, turn: turn + (i * Math.PI) / tongues, long: size * rnd(1, 1.75), wide: size * rnd(0.5, 0.75), f: Math.floor(rnd(0, 8)), g: quiet ? 0.6 : 3 });
      if (!quiet && (k === 'rifle' || k === 'lmg' || k === 'marksman') && Math.random() < 0.75) this.star.add({ life: 0.034, p: p.clone().addScaledVector(d, -0.01), d, spin: rnd(0, 6), size: size * rnd(0.75, 1.1), f: Math.floor(rnd(1, 8)), g: 2.4 }); // through the brake's ports
    }
    const n = quiet ? 1 : { shotgun: 4, marksman: 3, launcher: 5 }[k] ?? 1; for (let i = 0; i < n; i++) this.smoke.add({ life: rnd(0.5, 0.95) * (n > 1 ? 1.5 : 1), p: p.clone().addScaledVector(d, rnd(0.04, 0.2)), v: d.clone().multiplyScalar(rnd(0.7, 2.2)).add(V(rnd(-0.25, 0.25), rnd(0.05, 0.35), rnd(-0.25, 0.25))), spin: rnd(0, 6), size: size * rnd(0.6, 1), grow: 1.4, a: (first ? 0.3 : 0.17) * (n > 1 ? 1.15 : 1), from: rnd(0, 6) });
    this.hot = Math.min(1, this.hot + { pistol: 0.09, smg: 0.05, rifle: 0.065, marksman: 0.3, shotgun: 0.3, lmg: 0.045, launcher: 0.6 }[k]);
  }
  eject(m, left) { // m: the gun's matrix in metres, from eject() in gun.js
    const at = V().setFromMatrixPosition(m), q = new THREE.Quaternion().setFromRotationMatrix(m), v = V((left ? -1 : 1) * rnd(1.7, 2.9), rnd(1.1, 2.1), rnd(-0.2, 0.8)).applyQuaternion(q);
    this.shells[this.case].add({ life: 6, p: at, v, q: q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2 + rnd(-0.3, 0.3))), w: V(rnd(-9, 9), rnd(8, 22), rnd(-14, 14)), bounce: 0 });
    if (this.kind !== 'pistol' || Math.random() < 0.5) this.wisp.add({ life: 0.45, p: at.clone(), v: v.clone().multiplyScalar(0.12).add(V(0, 0.2, 0)), spin: rnd(-0.4, 0.4), size: 0.1, grow: 1.2, a: 0.2, from: rnd(0, 20) });
  }
  // A round arrives. Bigger ones take more of the wall with them.
  spray(h) {
    const s = this.bore * rnd(0.85, 1.15), n = h.n, p = h.p.clone().addScaledVector(n, 0.02), steel = !!h.plate || h.box?.kind === 'rail', flat = Math.abs(n.y) > 0.5;
    for (let i = 0; i < (steel ? 12 : 3) * Math.min(1.6, s); i++) { const v = n.clone().multiplyScalar(rnd(1.5, 5)).add(V(rnd(-3.4, 3.4), rnd(-1.5, 3.8), rnd(-3.4, 3.4))); this.streaks.add({ life: rnd(0.07, steel ? 0.34 : 0.16), p: p.clone(), v, len: rnd(0.04, 0.15) * s }); }
    this.struck?.(h, steel); this.burst.add({ life: 0.06, p: p.clone(), d: n, spin: rnd(0, 6), size: (steel ? 0.42 : 0.2) * s, f: Math.random() < 0.5 ? 0 : 1, g: steel ? 4 : 1.6 });
    this.puff.add({ life: rnd(0.55, 0.8), p: p.clone(), up: n, size: (steel ? 0.22 : 0.42) * s, a: steel ? 0.3 : 0.75, c: steel ? 0.5 : 0.42 }); if (!steel) this.dust.add({ life: rnd(0.8, 1.3), p: p.clone(), up: flat ? n : n.clone().add(V(0, 0.35, 0)).normalize(), size: 0.75 * s, a: 0.5, c: 0.46 });
    if (!steel) for (let i = 0; i < 5 * s; i++) this.flecks.add({ life: rnd(0.5, 1.1), p: p.clone(), v: n.clone().multiplyScalar(rnd(0.8, 3.4)).add(V(rnd(-1.3, 1.3), rnd(0, 2.4), rnd(-1.3, 1.3))), spin: rnd(0, 6), w: rnd(-16, 16), size: rnd(0.008, 0.026) * s, f: [0, 1, 2, 3, 4, 24, 25, 26, 27][Math.floor(rnd(0, 9))] });
  }
  // Dust off the floor: a slide setting off, sliding on, or a chest landing.
  scuff(kind, player) {
    const [x, y, z] = player.p, v = V(player.v[0], 0, player.v[2]), d = v.clone().normalize(), n = { slide: 5, skid: 1, land: 9 }[kind], big = kind === 'land'; if (y > 0 && !player.ground) return;
    for (let i = 0; i < n; i++) { const side = rnd(-0.28, 0.28) * (big ? 1.7 : 1), p = V(x - d.z * side, y + 0.05, z + d.x * side).addScaledVector(d, big ? rnd(-0.5, 0.4) : rnd(-0.1, 0.55)); this.smoke.add({ life: rnd(0.55, 1.05), p, v: v.clone().multiplyScalar(rnd(0.12, 0.4)).add(V(rnd(-0.5, 0.5), rnd(0.12, 0.5), rnd(-0.5, 0.5))), spin: rnd(0, 6), size: rnd(0.14, 0.26) * (big ? 1.5 : 1), grow: 1.9, c: 0.86, a: rnd(0.24, 0.42) * (big ? 1.2 : 1), from: rnd(0, 6) }); }
    if (Math.random() < 0.6 || big) for (let i = 0; i < (big ? 8 : 2); i++) this.flecks.add({ life: rnd(0.35, 0.7), p: V(x, y + 0.04, z).addScaledVector(d, rnd(-0.2, 0.6)), v: v.clone().multiplyScalar(rnd(0.2, 0.7)).add(V(rnd(-1.2, 1.2), rnd(0.5, 1.8), rnd(-1.2, 1.2))), spin: rnd(0, 6), w: rnd(-16, 16), size: rnd(0.005, 0.014), f: Math.floor(rnd(0, 5)) });
  }
  // One ball of smoke: p, v, life, size, grow, a (strength), c (grey), hot (still lit by the motor behind it).
  puff1(x) { this.wake.add({ spin: rnd(0, 6), from: rnd(0, 12), ...x }); }
  puffs(p, d, n, size) { for (let i = 0; i < n; i++) this.puff1({ p: p.clone().addScaledVector(d, rnd(0, 0.4)), v: d.clone().multiplyScalar(rnd(0.6, 4)).add(V(rnd(-0.4, 0.4), rnd(0, 0.4), rnd(-0.4, 0.4))), life: rnd(0.8, 1.5), size: size * rnd(0.8, 1.4), grow: 2, a: rnd(0.25, 0.45), c: 0.72 }); }
  // Fire out of a motor: a burst of it, or what trails a rocket this one frame.
  jet(p, d, long) { for (let i = 0; i < 4; i++) this.tongue.add({ life: rnd(0.05, 0.09), p: p.clone(), d, turn: (i * Math.PI) / 4, long: long * rnd(1.6, 2.6), wide: long * rnd(0.8, 1.1), f: Math.floor(rnd(0, 8)), g: 4 }); this.glow.add({ life: 0.07, p: p.clone(), spin: rnd(0, 6), size: long * 1.8, f: 0, g: 4 }); }
  flame(p, d) { for (let i = 0; i < 2; i++) this.tongue.add({ life: 0.022, p: p.clone(), d, turn: rnd(0, 3), long: rnd(0.45, 0.75), wide: rnd(0.16, 0.24), f: Math.floor(rnd(0, 8)), g: 5 }); this.glow.add({ life: 0.022, p: p.clone(), spin: rnd(0, 6), size: rnd(0.35, 0.5), f: 0, g: 3 }); this.flash.position.copy(p); this.lamp = Math.max(this.lamp ?? 0, 0.05); }
  // A blast's hard parts: flash, sparks, embers and broken concrete. Its fire and smoke are a volume in clouds.js.
  boom(p, n, size) {
    this.flash.position.copy(p).addScaledVector(n, 0.6); this.lamp = 1; this.power = size * 210; this.glow.add({ life: 0.09, p: p.clone(), spin: rnd(0, 6), size: size * 2.6, f: 0, g: 5 });
    const out = (lo, hi, up) => n.clone().multiplyScalar(rnd(0.3, 1)).add(V(rnd(-1, 1), rnd(-0.1, 1) * up, rnd(-1, 1))).normalize().multiplyScalar(rnd(lo, hi));
    for (let i = 0; i < 60; i++) this.streaks.add({ life: rnd(0.25, 0.95), p: p.clone(), v: out(7, 26, 0.9), len: rnd(0.12, 0.42) }); for (let i = 0; i < 34; i++) this.rubble.add({ life: rnd(2.2, 4), p: p.clone(), v: out(3, 14, 1.2), size: rnd(0.008, 0.045) * (Math.random() < 0.15 ? 1.8 : 1), q: new THREE.Quaternion().random(), w: V(rnd(-14, 14), rnd(-14, 14), rnd(-14, 14)) });
    for (let i = 0; i < 40; i++) this.flecks.add({ life: rnd(0.8, 1.8), p: p.clone(), v: out(3, 12, 1.2), spin: rnd(0, 6), w: rnd(-16, 16), size: rnd(0.012, 0.045), f: [0, 1, 2, 3, 4, 24, 25, 26, 27][Math.floor(rnd(0, 9))] }); for (let i = 0; i < 9; i++) { const v = out(7, 15, 1.1); for (let k = 0; k < 7; k++) this.puff1({ p: p.clone().addScaledVector(v, k * 0.022), v: v.clone().multiplyScalar(1 - k * 0.09), life: rnd(0.9, 1.7) * (1 - k * 0.07), size: 0.3 - k * 0.024, grow: 1.5, a: 0.4, c: 0.34 }); } // fingers of smoke behind the biggest pieces
  }
  // Shows one of everything, once, out of sight, so that the first shot doesn't stop to build shaders.
  warm(on) { for (const p of [...Object.values(this.shells), this.streaks, this.trails, this.front, this.side, this.ring, this.star, this.smoke, this.wisp, this.dust, this.puff, this.burst, this.flecks, this.wake, this.tongue, this.glow, this.rubble]) p.mesh.visible = on; }
  // Somebody else's shot, and a round that hits one of them.
  foe(at, dir) { this.front.add({ stay: true, life: 0.05, p: at.clone(), spin: rnd(0, 6), size: rnd(0.24, 0.32), f: 0, g: 3 }); this.side.add({ stay: true, life: 0.04, p: at.clone(), d: dir.clone(), turn: rnd(0, 3), long: 0.3, wide: 0.13, f: Math.floor(rnd(0, 8)), g: 3 }); this.smoke.add({ life: 0.6, p: at.clone(), v: dir.clone(), spin: rnd(0, 6), size: 0.14, grow: 1.4, a: 0.2, from: rnd(0, 6) }); }
  thump(p, d) { this.burst.add({ life: 0.07, p: p.clone(), d, spin: rnd(0, 6), size: 0.24, f: 0, g: 2 }); this.puff.add({ life: 0.4, p: p.clone(), up: d.clone().negate(), size: 0.3, a: 0.5, c: 0.5 }); }
  trail(a, b) { this.trails.add({ life: 0.05, a: a.clone(), b: b.clone(), k: rnd(0.1, 0.4) }); }

  step(dt, camera, muzzle, dir, floorAt) {
    if (muzzle) for (const pool of [this.front, this.side, this.star, this.ring]) for (const x of pool.items) if (x.life > 0 && !x.stay) { x.ahead ??= x.p.distanceTo(this.from ?? muzzle); x.ahead += (x.fly ?? 0) * dt; x.p.copy(muzzle).addScaledVector(dir, x.ahead); if (x.d) x.d.copy(dir); } // the fire stays on the muzzle however the gun jumps
    const face = camera.quaternion, eye = camera.position, spin = new THREE.Quaternion(), on = (d) => spin.setFromUnitVectors(Z, d);
    for (const [k, pool] of Object.entries(this.shells)) pool.each(dt, (x, o) => {
      if (x.bounce < 9) { x.v.y -= 9.8 * dt; x.p.addScaledVector(x.v, dt); const w = x.w.length(); if (w > 0.01) x.q.premultiply(new THREE.Quaternion().setFromAxisAngle(x.w.clone().divideScalar(w), w * dt)); const r = CASE[k][1] / 2000, f = floorAt(x.p.x, x.p.z, x.p.y + 0.1) + r;
        if (x.p.y < f) { x.p.y = f; if (!x.bounce++) this.casing?.(x.p); if (x.bounce > 3 || Math.abs(x.v.y) < 0.35) { x.bounce = 9; const a = X.clone().applyQuaternion(x.q); x.q.setFromUnitVectors(X, V(a.x, 0, a.z || 0.01).normalize()); } else { x.v.y *= -0.36; x.v.x *= 0.55; x.v.z *= 0.55; x.w.multiplyScalar(0.6).add(V(rnd(-6, 6), rnd(-6, 6), rnd(-6, 6))); } } }
      o.position.copy(x.p); o.quaternion.copy(x.q); o.scale.setScalar(1); });
    this.streaks.each(dt, (x, o) => { x.v.y -= 9 * dt; x.p.addScaledVector(x.v, dt); o.position.copy(x.p); o.quaternion.setFromUnitVectors(X, x.v.clone().normalize()); o.scale.set(x.len * Math.min(1, (x.life / x.max) * 2), 1, 1); });
    this.trails.each(dt, (x, o) => { const d = x.b.clone().sub(x.a), l = d.length(), k = Math.min(0.92, x.k + (0.05 - x.life) * 12); o.position.copy(x.a).addScaledVector(d, k); o.quaternion.setFromUnitVectors(X, d.normalize()); o.scale.set(Math.min(3, l * 0.3), 1, 1); });
    const card = (pool, f) => pool.each(dt, (x, o, i) => { const t = 1 - x.life / x.max; o.position.copy(x.p); f(x, o, i, t); }), roll = (o, a) => o.quaternion.multiply(spin.setFromAxisAngle(Z, a));
    card(this.front, (x, o, i, t) => { o.quaternion.copy(face); roll(o, x.spin); o.scale.setScalar(x.size * (0.8 + 0.5 * t)); this.front.set(i, x.f + (t > 0.6 ? 2 : 0), 1, 0.9, 0.75, x.g * (1 - t * 0.7)); });
    card(this.star, (x, o, i, t) => { o.quaternion.copy(on(x.d)); roll(o, x.spin); o.scale.setScalar(x.size * (0.9 + 0.3 * t)); this.star.set(i, x.f, 1, 0.85, 0.65, x.g * (1 - t * 0.6)); });
    card(this.ring, (x, o, i, t) => { o.quaternion.copy(face); roll(o, x.spin); o.scale.setScalar(x.size * (0.55 + 0.85 * Math.sqrt(t))); this.ring.set(i, t < 0.16 ? 1 : t < 0.5 ? 0 : t < 0.8 ? 3 : 2, 1, 0.92, 0.85, (t < 0.16 ? 1.6 : 2.6) * (1 - t * 0.75)); });
    card(this.side, (x, o, i, t) => { // the sheet's fire points up; its base sits at the muzzle
      const l = x.long * (0.8 + 0.4 * t); o.quaternion.setFromUnitVectors(Y, x.d); o.quaternion.multiply(spin.setFromAxisAngle(Y, x.turn)); o.position.addScaledVector(x.d, l * 0.42); o.scale.set(x.wide, l, 1); this.side.set(i, x.f, 1, 0.88, 0.7, x.g * (1 - t * 0.6)); });
    card(this.burst, (x, o, i, t) => { o.quaternion.copy(face); roll(o, x.spin); o.scale.setScalar(x.size * (0.6 + 0.6 * t)); this.burst.set(i, x.f, 1, 0.8, 0.6, x.g * (1 - t)); });
    const near = (p) => THREE.MathUtils.smoothstep(p.distanceTo(eye), 0.25, 0.9), drift = (x) => { x.v.multiplyScalar(Math.exp(-dt * 3.4)); x.v.y += dt * 0.22; x.p.addScaledVector(x.v, dt); };
    card(this.smoke, (x, o, i, t) => { drift(x); o.quaternion.copy(face); roll(o, x.spin + t * 0.4); o.scale.setScalar(x.size * (1 + x.grow * Math.sqrt(t) * 2)); this.smoke.set(i, x.from + t * 34, x.c ?? 0.62, (x.c ?? 0.62) * 0.985, (x.c ?? 0.62) * 0.96, x.a * Math.min(1, t * 8) * (1 - t) * (0.25 + 0.75 * near(x.p))); });
    card(this.wisp, (x, o, i, t) => { drift(x); o.quaternion.copy(face); roll(o, x.spin); o.scale.setScalar(x.size * (1 + x.grow * t * 2)); this.wisp.set(i, (x.from + t * 12) % 31, 0.75, 0.75, 0.76, x.a * Math.min(1, t * 5) * (1 - t)); });
    for (const pool of [this.dust, this.puff]) card(pool, (x, o, i, t) => { const to = eye.clone().sub(x.p).normalize(), r = x.up.clone().cross(to); if (r.lengthSq() < 0.01) r.copy(X); r.normalize(); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r, x.up, r.clone().cross(x.up))); if (Math.abs(x.up.dot(to)) > 0.8) o.quaternion.copy(face); o.scale.setScalar(x.size * (0.75 + 0.5 * Math.sqrt(t))); o.position.addScaledVector(x.up, x.size * 0.3); pool.set(i, Math.min(14.9, 0.6 + Math.sqrt(t) * 14), x.c * 1.05, x.c, x.c * 0.94, x.a * (1 - t * t)); });
    card(this.flecks, (x, o, i, t) => { x.v.y -= 9.8 * dt; x.p.addScaledVector(x.v, dt); const f = floorAt(x.p.x, x.p.z, x.p.y + 0.1) + 0.006; if (x.p.y < f) { x.p.y = f; x.v.multiplyScalar(0.35); x.v.y *= -0.8; x.w *= 0.3; } x.spin += x.w * dt; o.quaternion.copy(face); roll(o, x.spin); o.scale.setScalar(x.size * (t > 0.9 ? (1 - t) * 10 : 1)); this.flecks.set(i, x.f, 0.55, 0.53, 0.5, 1); });
    card(this.wake, (x, o, i, t) => { x.v.multiplyScalar(Math.exp(-dt * 2.8)); x.v.y += dt * 0.12; x.p.addScaledVector(x.v, dt); const c = x.c ?? 0.8, h = x.hot ? Math.exp(-t * 26) * 5 : 0; o.quaternion.copy(face); roll(o, x.spin + t * 0.5); o.scale.setScalar(x.size * (1 + x.grow * Math.sqrt(t) * 2)); this.wake.set(i, Math.min(62, x.from + t * 44), c + h, c * 0.985 + h * 0.42, c * 0.965 + h * 0.12, x.a * Math.min(1, t * 14) * (1 - t) * (0.12 + 0.88 * near(x.p))); });
    card(this.tongue, (x, o, i, t) => { o.quaternion.setFromUnitVectors(Y, x.d); o.quaternion.multiply(spin.setFromAxisAngle(Y, x.turn)); o.position.addScaledVector(x.d, x.long * 0.42); o.scale.set(x.wide, x.long, 1); this.tongue.set(i, x.f, 1, 0.8, 0.55, x.g * (1 - t * 0.7)); });
    card(this.glow, (x, o, i, t) => { o.quaternion.copy(face); roll(o, x.spin); o.scale.setScalar(x.size * (0.8 + 0.5 * t)); this.glow.set(i, x.f + (t > 0.6 ? 2 : 0), 1, 0.82, 0.58, x.g * (1 - t)); });
    this.rubble.each(dt, (x, o) => { x.v.y -= 9.8 * dt; x.p.addScaledVector(x.v, dt); const f = floorAt(x.p.x, x.p.z, x.p.y + 0.1) + x.size * 0.5; if (x.p.y < f) { x.p.y = f; x.v.multiplyScalar(0.45); x.v.y *= -0.7; x.w.multiplyScalar(0.4); } const w = x.w.length(); if (w > 0.05) x.q.premultiply(new THREE.Quaternion().setFromAxisAngle(x.w.clone().divideScalar(w), w * dt)); o.position.copy(x.p); o.quaternion.copy(x.q); o.scale.setScalar(x.size * Math.min(1, x.life * 3)); });
    this.lamp = Math.max(0, (this.lamp ?? 0) - dt * 2.6); this.flash.intensity = this.lamp > 0.08 ? (this.power ?? 0) * this.lamp ** 2.4 : this.lamp > 0 ? 26 : 0;
    // The barrel keeps smoking for a while after a long burst.
    this.hot = Math.max(0, this.hot - dt * 0.13); this.quiet = (this.quiet ?? 0) + dt; if (this.lit > 0) this.quiet = 0;
    if (muzzle && this.hot > 0.25 && this.quiet > 0.12 && (this.puffAt = (this.puffAt ?? 0) - dt) < 0) { this.puffAt = 0.05; this.wisp.add({ life: 0.9, p: muzzle.clone(), v: V(rnd(-0.03, 0.03), rnd(0.16, 0.28), rnd(-0.03, 0.03)), spin: rnd(-0.3, 0.3), size: 0.05, grow: 1.5, a: 0.34 * this.hot, from: rnd(0, 18) }); }
    this.lit = Math.max(0, (this.lit ?? 0) - dt); this.light.intensity = this.lit > 0 ? this.amp * 6 * (0.4 + 0.6 * this.lit / 0.05) : 0;
  }
}
