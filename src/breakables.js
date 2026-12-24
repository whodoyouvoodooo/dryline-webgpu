// Things that break where they are hit, cut up at that moment (carve.js). What still hangs together with its foot stays part of the
// range, holes and all; the rest falls as one lump and breaks again where it lands. The falling is done by Rapier, fetched after the start.
import * as THREE from 'three/webgpu';
import { attribute, float, fract, mix, positionGeometry, sin, vec3, floor } from 'three/tsl';
import { block, cut, measure, shards, touching } from './carve.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), { clamp } = THREE.MathUtils, SOFT = new Set(['cover', 'pillar', 'slab', 'brittle']);
// How much a round of each kind takes out of concrete, and how wide it cracks.
const BITE = { pistol: 0.6, smg: 0.5, rifle: 1, lmg: 1.15, marksman: 3.2, shotgun: 0.42, launcher: 3, fist: 0.35, blade: 0.1 }, TOUGH = 3, MOST = { cells: 1300, bodies: 240 }, DENSE = 2300;
// For its first moments a piece passes through what it broke out of, so that it falls clear instead of jamming in its own hole.
const STANDING = 0x0002ffff, YOUNG = 0x0004fffd, OLD = 0x0004ffff;

export class Breakables {
  constructor(scene, range, fx, say) {
    Object.assign(this, { scene, range, fx, say, lumps: new Set(), sets: new Set(), rock: new Map(), byBody: new Map(), gone: [], fading: [], loud: 0, n: 0 });
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 }), raw = attribute('raw', 'float'), p = positionGeometry, grain = fract(sin(floor(p.mul(70)).dot(vec3(12.99, 78.23, 37.7))).mul(43758.5)), blot = fract(sin(floor(p.mul(16)).dot(vec3(39.3, 11.1, 83.2))).mul(24634.6)); m.colorNode = mix(vec3(1), vec3(0.8, 0.77, 0.73).mul(float(0.82).add(grain.mul(0.22)).add(blot.mul(0.12))), raw);
    const b = (this.mesh = new THREE.BatchedMesh(MOST.cells, 90000, 180000, m)); b.sortObjects = false; b.frustumCulled = false; b.castShadow = b.receiveShadow = true; scene.add(b); this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.c = new THREE.Color();
    // The shader is made from what is in there the first time it is drawn.
    const seed = new THREE.BoxGeometry(1, 1, 1); seed.deleteAttribute('uv'); seed.setAttribute('raw', new THREE.Float32BufferAttribute(new Float32Array(24), 1)); const s = b.addInstance(b.addGeometry(seed)); b.setMatrixAt(s, new THREE.Matrix4().makeScale(1e-5, 1e-5, 1e-5).setPosition(0, -2, 0)); b.setColorAt(s, this.c.set(0xffffff));
  }
  async begin() {
    const R = await import('./vendor/rapier/rapier.es.js'); await R.init(); this.R = R; const w = (this.world = new R.World({ x: 0, y: -9.81, z: 0 })); w.createCollider(R.ColliderDesc.cuboid(300, 1, 300).setTranslation(0, -1, 0).setFriction(0.8)); if (!this.range.endless) for (const b of this.range.boxes) this.#solid(b); else this.old = -1;
    this.me = w.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 5, 0)); w.createCollider(R.ColliderDesc.capsule(0.55, 0.3), this.me);
  }
  // A box of the range as something to land on.
  #solid(b, known) { if (!this.world) return; const R = this.R, old = this.rock.get(b); if (old) { this.world.removeCollider(old, true); this.rock.delete(b); } if (!known && !this.range.boxes.includes(b)) return; let d; if (b.cell) d = R.ColliderDesc.convexHull(new Float32Array(b.cell.faces.flatMap((f) => f.pts.flat()))); if (d) d.setCollisionGroups(STANDING); d ??= R.ColliderDesc.cuboid((b.max[0] - b.min[0]) / 2, (b.max[1] - b.min[1]) / 2, (b.max[2] - b.min[2]) / 2).setTranslation((b.max[0] + b.min[0]) / 2, (b.max[1] + b.min[1]) / 2, (b.max[2] + b.min[2]) / 2); this.rock.set(b, this.world.createCollider(d.setFriction(0.8))); }
  moved(b) { if (!this.range.endless) this.#solid(b); }
  // Rooftops come and go: a few boxes a frame are made known, and at once those close to something falling.
  #sync(at) {
    if (!this.range.endless) return; if (this.old !== this.range.rev) { this.old = this.range.rev; const now = new Set(this.range.boxes); for (const [b, c] of this.rock) if (!now.has(b)) { this.world.removeCollider(c, true); this.rock.delete(b); } this.todo = [...now].filter((b) => !this.rock.has(b)); }
    if (at) this.todo = this.todo.filter((b) => { if (b.min[0] > at.x + 12 || b.max[0] < at.x - 12 || b.min[2] > at.z + 12 || b.max[2] < at.z - 12) return true; this.#solid(b, true); return false; }); else for (let k = 0; k < 50 && this.todo.length; k++) this.#solid(this.todo.pop(), true);
  }
  can(b) { return !!b && (!!b.cell || SOFT.has(b.kind)); }

  // The visible side of a cell.
  #show(cell, color) {
    const pos = [], nor = [], raw = [], idx = []; for (const f of cell.faces) { const s = pos.length / 3; for (const p of f.pts) { pos.push(p[0] - cell.c[0], p[1] - cell.c[1], p[2] - cell.c[2]); nor.push(...f.n); raw.push(f.raw); } for (let i = 1; i < f.pts.length - 1; i++) idx.push(s, s + i, s + i + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('raw', new THREE.Float32BufferAttribute(raw, 1)); g.setIndex(idx); const b = this.mesh;
    if (this.n >= MOST.cells - 2) this.#oldest(40); const add = () => { cell.g = b.addGeometry(g); cell.i = b.addInstance(cell.g); }; try { add(); } catch { b.optimize(); try { add(); } catch { this.#oldest(60); b.optimize(); try { add(); } catch { return false; } } } this.n++; b.setColorAt(cell.i, this.c.set(color)); b.setMatrixAt(cell.i, this.M.makeTranslation(...cell.c)); cell.color = color; return true;
  }
  #hide(cell) { if (cell.i === undefined) return; this.mesh.deleteInstance(cell.i); this.mesh.deleteGeometry(cell.g); cell.i = undefined; this.n--; }
  #oldest(k) { for (const l of [...this.lumps].slice(0, k)) this.#drop(l); }
  #stay(cell, set) { cell.set = set; set.cells.add(cell); cell.hp = 0.7 + cell.v * 26; const box = (cell.box = { min: cell.min, max: cell.max, kind: set.box.kind, cell, planes: cell.faces.map((f) => [...f.n, f.d]) }); this.range.boxes.push(box); this.range.moved(box); }
  #leave(cell) { cell.set?.cells.delete(cell); cell.set = null; if (cell.box) { this.range.drop(cell.box); cell.box = null; } }

  // Points to cut around: many close to `p`, a few everywhere else.
  #sites(min, max, p, r, near, far) { const out = [], inside = (q) => q.every((x, k) => x > min[k] && x < max[k]); for (let i = 0; i < near; i++) { let q = null; for (let t = 0; t < 9 && !q; t++) { const w = p.map((x) => x + (Math.random() + Math.random() + Math.random() - 1.5) * 1.5 * r); if (inside(w)) q = w; } if (q) out.push(q); } for (let i = 0; i < far; i++) out.push(min.map((x, k) => rnd(x, max[k]))); return out; }

  // Cuts a whole box up around `p` and lets go of everything within `r` of it.
  shatter(box, p, dir, force = 1, r = 0.3, loose = false, fine = 1) {
    if (!this.world || box.cell) return false; const color = box.color ?? this.range.tint(box), P = p.toArray().map((x, k) => clamp(x, box.min[k], box.max[k])), size = [0, 1, 2].map((k) => box.max[k] - box.min[k]), V3 = size[0] * size[1] * size[2], most = 5 + V3 * 60, near = Math.round(Math.min(most, clamp(16 + r * 22, 16, 46) * fine)), far = Math.round(Math.min(most, clamp(6 + V3 * 1.6 + Math.max(...size) * 2.2, 8, 30) * fine));
    this.#sync(p); const set = { box, cells: new Set(), base: box.min[1] }, cells = shards(block(box.min, box.max), this.#sites(box.min, box.max, P, r, near, far)); this.sets.add(set); if (!box.thing) this.gone.push(box); if (loose) set.base = -99; const marks = this.range.release(box); this.range.hide(box); this.range.drop(box);
    for (const c of cells) if (this.#show(c, color)) this.#stay(c, set); for (const m of marks) { const q = m.position, c = cells.find((c) => c.box && c.min[0] - 0.02 < q.x && c.max[0] + 0.02 > q.x && c.min[1] - 0.02 < q.y && c.max[1] + 0.02 > q.y && c.min[2] - 0.02 < q.z && c.max[2] + 0.02 > q.z); if (c) m.userData.box = c.box; else m.removeFromParent(); }
    this.broke?.(box); this.#burst(set, V(...P), r, dir, force); return true;
  }
  // Whole boxes that stood on what has just gone fall too, unless their middle still lies between what holds them.
  #above(a) { for (const b of [...this.range.boxes]) { if (b === a || b.cell || !SOFT.has(b.kind) || Math.abs(b.min[1] - a.max[1]) > 0.04 || b.min[0] > a.max[0] || b.max[0] < a.min[0] || b.min[2] > a.max[2] || b.max[2] < a.min[2]) continue; const at = [1e9, -1e9, 1e9, -1e9]; for (const o of this.range.boxes) if (o !== b && Math.abs(o.max[1] - b.min[1]) < 0.04 && o.max[0] > b.min[0] && o.min[0] < b.max[0] && o.max[2] > b.min[2] && o.min[2] < b.max[2]) { at[0] = Math.min(at[0], o.min[0]); at[1] = Math.max(at[1], o.max[0]); at[2] = Math.min(at[2], o.min[2]); at[3] = Math.max(at[3], o.max[2]); } const mx = (b.min[0] + b.max[0]) / 2, mz = (b.min[2] + b.max[2]) / 2; if (mx > at[0] && mx < at[1] && mz > at[2] && mz < at[3]) continue; this.shatter(b, V((b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2), V(0, -1, 0), 0.15, 0.1, true); } }
  #burst(set, p, r, dir, force) { let best = null, bd = 1e9; const out = []; for (const c of set.cells) { const d = Math.hypot(c.c[0] - p.x, c.c[1] - p.y, c.c[2] - p.z); if (d < r) out.push([c, d]); if (d < bd) { bd = d; best = c; } } if (!out.length && best) out.push([best, bd]); for (const [c, d] of out) { this.#leave(c); this.#loose([c], (l) => { const away = V(c.c[0] - p.x, c.c[1] - p.y, c.c[2] - p.z).normalize(), k = 1 - (0.6 * d) / r; return dir.clone().multiplyScalar(rnd(0.8, 2.4) * force * k).add(away.multiplyScalar(rnd(0.4, 1.6) * force * k)); }); } this.#settle(set); }

  // What no longer reaches the ground comes down; a foot too thin for what stands on it gives way.
  #settle(set) {
    const l = [...set.cells]; (this.check ??= new Set()).add(set.box); if (!l.length) { this.sets.delete(set); return; } for (const c of l) { c.next ??= new Set(); c.mark = 0; } for (const c of l) if (!c.linked) { for (const d of l) if (d !== c && !c.next.has(d) && touching(c, d)) { c.next.add(d); d.next.add(c); } c.linked = true; }
    const groups = []; for (const c of l) if (!c.mark) { const g = [], q = [c]; c.mark = 1; while (q.length) { const x = q.pop(); g.push(x); for (const d of x.next) if (d.set === set && !d.mark) { d.mark = 1; q.push(d); } } groups.push(g); }
    for (const g of groups) { const feet = g.filter((c) => c.min[1] <= set.base + 0.015); let area = 0, vol = 0; for (const c of feet) for (const f of c.faces) if (f.n[1] < -0.99) { let s = 0; const a = f.pts[0]; for (let i = 1; i < f.pts.length - 1; i++) { const b = f.pts[i], e = f.pts[i + 1]; s += Math.abs((b[0] - a[0]) * (e[2] - a[2]) - (b[2] - a[2]) * (e[0] - a[0])) / 2; } area += s; } for (const c of g) vol += c.v; if (area > 0.006 + vol * 0.018) continue; for (const c of g) this.#leave(c); this.#loose(g, () => V(rnd(-0.2, 0.2), 0, rnd(-0.2, 0.2))); this.#noise(V(...g[0].c), Math.min(1.4, 0.5 + vol)); }
  }

  // Cells as one falling body. `speed` gives its velocity.
  #loose(cells, speed, from) {
    const R = this.R, vol = cells.reduce((s, c) => s + c.v, 0), o = [0, 1, 2].map((k) => cells.reduce((s, c) => s + c.c[k] * c.v, 0) / vol); if (this.lumps.size >= MOST.bodies) this.#oldest(this.lumps.size - MOST.bodies + 1);
    const d = R.RigidBodyDesc.dynamic().setTranslation(...o).setLinearDamping(0.05).setAngularDamping(0.25).setCanSleep(true); if (vol < 0.004) d.setCcdEnabled(true); const rb = this.world.createRigidBody(d), l = { rb, cells, vol, age: 0, rest: 0, v: V(), o };
    for (const c of cells) { c.at = [c.c[0] - o[0], c.c[1] - o[1], c.c[2] - o[2]]; const pts = c.faces.flatMap((f) => f.pts.flatMap((p) => [(p[0] - c.c[0]) * 0.97 + c.at[0], (p[1] - c.c[1]) * 0.97 + c.at[1], (p[2] - c.c[2]) * 0.97 + c.at[2]])), col = R.ColliderDesc.convexHull(new Float32Array(pts)) ?? R.ColliderDesc.ball(Math.cbrt(c.v) * 0.5).setTranslation(...c.at); this.world.createCollider(col.setDensity(DENSE).setFriction(0.75).setRestitution(0.08).setCollisionGroups(YOUNG), rb); c.lump = l; }
    const v = speed(l); rb.setLinvel(v, true); rb.setAngvel({ x: rnd(-1, 1) * v.length(), y: rnd(-1, 1) * v.length(), z: rnd(-1, 1) * v.length() }, true); if (from) { rb.setTranslation(from.p, true); rb.setRotation(from.q, true); } l.v.copy(v); this.lumps.add(l); this.byBody.set(rb.handle, l); return l;
  }
  #drop(l) { if (!this.lumps.delete(l)) return; this.byBody.delete(l.rb.handle); this.world.removeRigidBody(l.rb); for (const c of l.cells) this.#hide(c); }
  // A lump that lands hard comes apart into its cells, which keep going as they were.
  #split(l, hard) { const t = l.rb.translation(), q = this.Q.copy(l.rb.rotation()).clone(), v = V().copy(l.rb.linvel()); this.lumps.delete(l); this.byBody.delete(l.rb.handle); this.world.removeRigidBody(l.rb); const T = V(t.x, t.y, t.z); for (const c of l.cells) { const p = V(...c.at).applyQuaternion(q).add(T); this.#loose([c], () => v.clone().add(V(rnd(-1, 1), rnd(0, 0.8), rnd(-1, 1)).multiplyScalar(0.12 * hard)), { p, q }); } this.#noise(T, Math.min(1.5, 0.3 + l.vol * 2)); this.fx.puffs(T.setY(Math.max(0.1, T.y - 0.3)), V(0, 1, 0), Math.min(8, 2 + l.vol * 8), 0.5); }
  // One loose cell into a few smaller ones.
  #crumble(l, p, dir, k) { const c = l.cells[0], t = l.rb.translation(), q = this.Q.copy(l.rb.rotation()).clone(), v = V().copy(l.rb.linvel()), local = p.clone().sub(t).applyQuaternion(q.clone().invert()); const at = [local.x + c.c[0], local.y + c.c[1], local.z + c.c[2]], parts = shards(c.faces, this.#sites(c.min, c.max, at, Math.cbrt(c.v) * 0.5, 4, 1)), color = c.color; this.#drop(l); for (const n of parts) { const off = V(n.c[0] - c.c[0], n.c[1] - c.c[1], n.c[2] - c.c[2]).applyQuaternion(q); if (n.v > 2e-5 && this.#show(n, color)) this.#loose([n], () => v.clone().addScaledVector(dir, rnd(0.6, 2.2) * k).add(V(rnd(-1, 1), rnd(0, 1), rnd(-1, 1)).multiplyScalar(0.8)), { p: off.add(t), q }); } }
  #noise(p, k) { const t = performance.now(); if (t - this.loud < 45) return; this.loud = t; this.say?.('crumble', p, k); }

  // A round, a fist or a blade arrives. True when something came off.
  strike(h, dir, kind, force = 1) {
    const b = h.box; if (!this.world || !this.can(b)) return false; const k = (BITE[kind] ?? 1) * force; if (!b.cell) { b.harm = (b.harm ?? 0) + k; if (b.harm < TOUGH) return false; b.harm = 0; return this.shatter(b, h.p, dir, 0.8 + 0.4 * k, 0.19 + 0.07 * Math.min(4, k)); }
    const c = b.cell; if ((c.hp -= k) > 0) return false; const set = c.set; this.#leave(c); const l = this.#loose([c], () => dir.clone().multiplyScalar(rnd(0.6, 1.8) * Math.min(2.5, k + 0.5))); if (c.v > 0.004) this.#crumble(l, h.p, dir, Math.min(2.5, k + 0.4)); this.#noise(h.p, 0.6); this.fx.puffs(h.p, h.n, 2, 0.28); if (set) this.#settle(set); return true;
  }
  // Loose pieces in the way of a round: {t, p, n, lump}.
  cast(o, d, far = 150) {
    let best = null; for (const l of this.lumps) {
      const t = l.rb.translation(), q = V(t.x - o.x, t.y - o.y, t.z - o.z), along = q.dot(d); l.wide ??= Math.max(...l.cells.map((c) => Math.hypot(...c.at) + Math.hypot(...[0, 1, 2].map((k) => Math.max(c.max[k] - c.c[k], c.c[k] - c.min[k]))))); if (along < -l.wide || along > far + l.wide || q.lengthSq() - along * along > l.wide * l.wide) continue;
      const back = new THREE.Quaternion().copy(l.rb.rotation()).invert(), O = q.negate().applyQuaternion(back), D = d.clone().applyQuaternion(back); for (const c of l.cells) { const x = O.x - c.at[0] + c.c[0], y = O.y - c.at[1] + c.c[1], z = O.z - c.at[2] + c.c[2]; let t0 = 0, t1 = best?.t ?? far, f = null; for (const p of c.faces) { const v = p.n[0] * D.x + p.n[1] * D.y + p.n[2] * D.z, s = p.d - p.n[0] * x - p.n[1] * y - p.n[2] * z; if (Math.abs(v) < 1e-9) { if (s < 0) { t0 = 1e9; break; } continue; } const u = s / v; if (v < 0) { if (u > t0) { t0 = u; f = p; } } else if (u < t1) t1 = u; if (t0 > t1) break; } if (f && t0 < t1) best = { t: t0, n: V(...f.n).applyQuaternion(back.clone().invert()), lump: l }; }
    } if (best) best.p = o.clone().addScaledVector(d, best.t); return best;
  }
  knock(h, dir, kind) { const l = h.lump, k = BITE[kind] ?? 1; if (!this.lumps.has(l)) return; if (l.cells.length > 1 && k * 0.5 > Math.random()) return this.#split(l, 1.5); if (l.cells.length === 1 && l.vol > 0.0025 && k > Math.random() * 1.4) return this.#crumble(l, h.p, dir, k); const j = dir.clone().multiplyScalar(Math.min(9 * k, l.vol * DENSE * 5)); l.rb.applyImpulseAtPoint(j, h.p, true); l.rest = 0; }
  blast(p, size) {
    if (!this.world) return; const gap = (b) => Math.hypot(...[0, 1, 2].map((k) => Math.max(b.min[k] - p.getComponent(k), 0, p.getComponent(k) - b.max[k])));
    const hit = this.range.boxes.filter((b) => !b.cell && SOFT.has(b.kind) && gap(b) < size * 0.6), fine = Math.min(1, 1.7 / Math.max(1, hit.length)) ** 0.75; hit.sort((a, b) => gap(a) - gap(b)).forEach((b, i) => { if (!i) this.#blow(b, p, size, fine); else (this.queue ??= []).push([b, p.clone(), size, fine]); }); // the nearest now, the others in the frames that follow
    for (const s of [...this.sets]) { const out = [...s.cells].filter((c) => Math.hypot(c.c[0] - p.x, c.c[1] - p.y, c.c[2] - p.z) < size * 0.62); if (!out.length) continue; for (const c of out) { this.#leave(c); this.#loose([c], () => V()); } this.#settle(s); }
    this.#fling(this.lumps, p, size); this.#noise(p, 1.4);
  }
  #blow(b, p, size, fine) { if (b.off || !this.range.boxes.includes(b)) return; const at = V(...[0, 1, 2].map((k) => clamp(p.getComponent(k), b.min[k], b.max[k]))), d = at.clone().sub(p); this.shatter(b, at, d.lengthSq() > 1e-4 ? d.normalize() : V(0, 1, 0), 2.2 * Math.sqrt(size), Math.min(1.3, size * 0.5), false, fine); }
  #fling(list, p, size) { const R = size * 1.15; for (const l of list) { const t = l.rb.translation(), a = V(t.x - p.x, t.y - p.y + 0.25, t.z - p.z), d = a.length(); if (d > R * 1.6) continue; const k = (1 - d / (R * 1.6)) * size * 4.2 * Math.min(1, 0.5 / Math.cbrt(l.vol + 0.02) * 0.6), v = V().copy(l.rb.linvel()).add(a.divideScalar(Math.max(d, 0.05)).multiplyScalar(k)); l.rb.setLinvel(v, true); l.v.copy(v); l.rb.setAngvel({ x: rnd(-6, 6), y: rnd(-6, 6), z: rnd(-6, 6) }, true); l.rest = 0; l.age = 0; } }

  step(dt, me, squad) {
    if (!this.world || dt <= 0) return; if (this.queue?.length) { const was = new Set(this.lumps), [b, p, size, fine] = this.queue.shift(); this.#blow(b, p, size, fine); this.#fling([...this.lumps].filter((l) => !was.has(l)), p, size); } this.#sync(); if (this.lumps.size) { this.me.setNextKinematicTranslation({ x: me[0], y: me[1] + 0.86, z: me[2] }); this.world.timestep = clamp(dt, 1 / 240, 1 / 40); this.world.step(); }
    const M = this.M, one = V(1, 1, 1), P = V(), hard = []; for (const l of this.lumps) {
      l.age += dt; if (!l.old && l.age > 0.35) { l.old = true; for (let k = 0; k < l.rb.numColliders(); k++) l.rb.collider(k).setCollisionGroups(OLD); } if (l.rb.isSleeping()) { l.rest += dt; if (l.shown) continue; l.shown = true; } else { l.shown = false; l.rest = 0; } const t = l.rb.translation(), q = this.Q.copy(l.rb.rotation()), v = l.rb.linvel(), lost = Math.hypot(v.x - l.v.x, v.y - l.v.y, v.z - l.v.z), was = l.v.length(); if (t.y < -20) { hard.push([l, -1]); continue; }
      if (lost > 3.2 && l.age > 0.05) { if (l.cells.length > 1) hard.push([l, lost]); else if (l.vol > 0.001) this.#noise(P.set(t.x, t.y, t.z), Math.min(0.8, lost * 0.06)); } l.v.set(v.x, v.y, v.z); if (squad && was > 4 && l.vol * DENSE > 4) for (const r of squad.units) if (r.hp && !r.rest && !(l.age - (l.hitAt ?? -9) < 1) && Math.hypot(r.p[0] - t.x, r.p[2] - t.z) < 0.45 && t.y < r.p[1] + 1.8) { l.hitAt = l.age; this.bump?.(r, P.set(t.x, t.y, t.z).clone(), l.v.clone().normalize(), Math.min(1.6, (was * Math.cbrt(l.vol)) / 2.2)); }
      for (const c of l.cells) { P.set(...c.at).applyQuaternion(q); P.x += t.x; P.y += t.y; P.z += t.z; this.mesh.setMatrixAt(c.i, M.compose(P, q, one)); }
    }
    if (this.check !== undefined) { const l = this.check; this.check = undefined; for (const b of l) this.#above(b); }
    for (const [l, k] of hard) if (k < 0) this.#drop(l); else this.#split(l, k);
    if (this.lumps.size > 170) for (const l of this.lumps) { if (l.vol < 0.0012 && l.rest > 8) { this.#drop(l); if (this.lumps.size <= 150) break; } }
  }

  // Everything whole again.
  restore() { for (const l of [...this.lumps]) this.#drop(l); for (const s of this.sets) { for (const c of [...s.cells]) { this.#leave(c); this.#hide(c); } } for (const b of this.gone) if (!this.range.boxes.includes(b)) { this.range.boxes.push(b); this.range.hide(b, false); this.range.moved(b); } this.gone = []; this.sets.clear(); this.mesh.optimize(); }
  panel(el) { const h = document.createElement('h2'), b = document.createElement('button'); h.textContent = 'Broken things'; b.textContent = 'Put everything back up'; b.onclick = () => this.restore(); el.append(h, b); }
}
