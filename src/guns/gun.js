// Weapon in hand. The bundles (geometry, animation rows) and the framing maths are
// from the Dryline FPS (game-24: viewmodel.js, trigger.js; models from its ARC9 pack). There they drew
// a camera-only viewmodel. Here the same gun is a real object in the world, placed in front of the
// body's eyes, and its hand bones are read out so the body's own arms can hold it.
import * as THREE from 'three/webgpu';
import { finish, looks, release, start, hot } from './finish.js';
import { alignment, serviceFrame, kin, blade } from './tables.js';
import { Attach } from './attach.js';
import { irons, lifted } from './irons.js';

const ALONE = new URLSearchParams(globalThis.location?.search ?? '').has('alone'); // tests: don't fetch the guns next to this one
const SHAPE = new URLSearchParams(globalThis.location?.search ?? '').has('shape'); // tools/bake-grips.mjs: no textures

export const INCH = 0.0254;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const V = (...a) => new THREE.Vector3(...a);
const rot = (a, x, y) => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y];
export const turn = (p, x, y, z) => { const s = rot(p.roll, x, y), t = rot(-p.pitch, s[1], z), h = rot(-p.yaw, s[0], t[1]); return [h[0], t[0], h[1]]; }; // x right, y up, z ahead
// Rifles and submachine guns with a selector: machine guns only know one way, the rest one shot at a time.
export const selective = (i, kit) => i === 67 || (kit[i][1] === 'AUTO' && ![12, 13, 44, 68].includes(i) && !(i >= 55 && i <= 60));
export const sidearm = (i) => i === 6 || i === 7 || (i >= 32 && i <= 43) || blade(i);

// How a gun is held so that its own rear sight and front post both lie on the eye's axis, upright. The rear sight comes no nearer than NEAR inches.
const NEAR = 10, aimed = {};
export const ironed = (i) => aimed[i] ??= (() => {
  const e = irons[i]; if (!e) return null; const flip = (v) => V(-v[0], v[1], v[2]), d = flip(e[1]).sub(flip(e[0])).normalize(), u = flip(e[2]); u.addScaledVector(d, -u.dot(d)).normalize();
  const side = u.clone().cross(d), pitch = Math.asin(u.z), p = { pitch, roll: Math.atan2(u.x, u.y), yaw: Math.asin(side.z / Math.cos(pitch)) }, r = turn(p, -e[0][0], e[0][1], e[0][2] - 10);
  const z = Math.max(kin(i) >= 15 ? 1.52 : -0.08, NEAR - r[2] - 10); return { ...p, x: -r[0], y: -r[1], z, near: z + r[2] + 10 }; // near: from the eye to the rear sight
})();

export class Guns {
  static async load(table, renderer, env) { const [grips, , attach] = await Promise.all([fetch('/guns/grips.json').then((r) => (r.ok ? r.json() : null)).catch(() => null), start(renderer), Attach.load().catch((e) => { console.warn('attachments', e); return null; })]), g = new Guns(table, env); g.grips = grips; g.attach = attach; return g; }
  constructor(table, env) {
    this.env = env; this.rack = table.rack; this.kit = table.kit;
    this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; this.root.name = 'gun';
    this.nursery = new THREE.Group(); this.nursery.matrixAutoUpdate = false; this.nursery.matrix.makeScale(1e-5, 1e-5, 1e-5); this.queue = []; this.cache = new Map(); this.current = -1; this.wanted = -1; this.now = null;
  }

  // A gun met for the first time costs the renderer some 200 ms of shader work. The neighbours are prepared ahead, a part a
  // frame, by drawing them too small to see.
  warm() {
    const b = this.queue[0]; if (!b) return; if (b === this.now || !this.cache.has(b.i)) { this.queue.shift(); this.#warmed(b); this.nursery.remove(b.holder); return; }
    if (!b.all) { b.all = b.groups; b.part = 0; this.nursery.add(b.holder); b.extra = Object.values(b.att ?? {}).flatMap((e) => e.meshes); b.extra.forEach((m) => (m.visible = false)); }
    if (b.part < b.all.length) b.mesh.geometry.groups = [b.all[b.part++]]; else if (b.extra.length) { b.mesh.geometry.groups = []; b.extra.shift().visible = true; } else { this.#warmed(b); this.nursery.remove(b.holder); this.queue.shift(); }
  }

  #warmed(b) { b.mesh.geometry.groups = b.shown ?? b.groups; b.all = null; b.extra?.forEach((m) => (m.visible = true)); b.extra = null; b.warm = true; }
  // What was chosen for a gun goes on it, whether it is in hand or waiting next in line.
  async dress(i) { const b = await this.cache.get(i); if (b && this.attach) await this.attach.dress(b, this.env); }
  // Rounds, recoil, aiming speed and zoom of a gun with its parts counted in.
  kitOf(i) { return this.attach ? this.attach.kit(i, this.kit[i]) : this.kit[i]; }

  async #bundle(i) {
    if (!this.cache.has(i)) this.cache.set(i, this.#build(i).then(async (b) => { await this.attach?.dress(b, this.env); return b; }).catch((e) => { this.cache.delete(i); throw e; }));
    return this.cache.get(i);
  }

  async #build(i) {
    const info = this.rack[i], all = looks(i), used = [...new Set(all.runs.map((r) => r[2]))], look = { materials: used.map((k) => all.materials[k]), runs: all.runs.map(([a, c, k]) => [a, c, used.indexOf(k)]) }, get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}. Run: python tools/guns_hd.py`); return r.arrayBuffer(); };
    const [zip, exact, coats] = await Promise.all([get(`/guns/${info.file}`), get(`/guns/hd/${String(i).padStart(2, '0')}.bin`), Promise.all(look.materials.map((e) => (SHAPE ? { m: new THREE.MeshBasicNodeMaterial(), files: [] } : finish(e, this.env))))]);
    const dv = new DataView(zip), at = 30 + dv.getUint16(26, true) + dv.getUint16(28, true), raw = new Uint32Array(zip.slice(at, at + dv.getUint32(18, true))); // a stored zip; the first file holds mesh and animation
    const f = new Float32Array(raw.buffer), n = info.vertices, nb = info.stride / 3;
    const pos = new Float32Array(n * 3), tex = new Float32Array(exact, 0, n * 2), nor = new Int16Array(exact, n * 8, n * 4), tan = new Int16Array(exact, n * 16, n * 4), open = new Float32Array(n);
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), hand = new Uint8Array(n);
    const handBones = new Map();
    for (let v = 0; v < n; v++) {
      const o = v * 6, b = raw[o + 3] >>> 24;
      pos.set([f[o], f[o + 1], f[o + 2]], v * 3);
      open[v] = nor[v * 4 + 3] / 32767; if (tan[v * 4 + 3] >= 0) tan[v * 4 + 3] = 32767;
      si[v * 4] = b; sw[v * 4] = 1;
      if (raw[o + 5] & 0x8000) { hand[v] = 1; if (!handBones.has(b)) handBones.set(b, []); handBones.get(b).push(v); }
    }
    for (const l of lifted[i] ?? []) for (const [a, c] of l.runs) for (let v = a; v < a + c; v++) { // a quarter turn about its pin: what points back points up
      const o = v * 3, q = v * 4, y = pos[o + 1] - l.at[1], z = pos[o + 2] - l.at[2]; pos[o + 1] = l.at[1] - z; pos[o + 2] = l.at[2] + y; for (const s of [nor, tan]) { const k = s[q + 1]; s[q + 1] = -s[q + 2]; s[q + 2] = k; }
    }
    const first = n * 6, coatOf = new Uint8Array(n), KINDS = ['', 'sight', 'muzzle', 'mag', 'rail'], index = look.materials.map(() => KINDS.map(() => [])), g = new THREE.BufferGeometry(), kindOf = this.#kinds(i, look.materials, pos, si);
    for (const [a, c, k] of look.runs) coatOf.fill(k, a, a + c);
    for (let k = 0; k < info.count; k += 3) { const a = raw[first + k]; if (!hand[a]) index[coatOf[a]][kindOf(coatOf[a], a, raw[first + k + 1], raw[first + k + 2])].push(a, raw[first + k + 1], raw[first + k + 2]); }
    let at0 = 0; const groups = []; index.forEach((kinds, k) => kinds.forEach((l, n) => { if (l.length) groups.push({ start: at0, count: l.length, materialIndex: k, kind: KINDS[n] }); at0 += l.length; })); g.groups = groups;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('open', new THREE.BufferAttribute(open, 1));
    g.setAttribute('tangent', new THREE.BufferAttribute(tan, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(tex, 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(index.flat(2)), 1));
    const bones = Array.from({ length: nb }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; return b; });
    const mesh = new THREE.SkinnedMesh(g, coats.map((c) => c.m)); mesh.name = `gun ${info.name}`;
    const holder = new THREE.Group(); holder.add(...bones, mesh);
    mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
    return { info, i, holder, groups, looks: coats.map((c) => c.look), files: coats.flatMap((c) => c.files), bones, mesh, nb, rows: f, row0: first + info.count, ...this.#parts(raw, pos, hand, n, nb, !!info.clips.left, info.spin?.with), hands: this.#hands(handBones, pos) };
  }

  // Which triangles belong to something that can come off: 1 the gun's own sights, 2 whatever sits past the muzzle's thread, 3 the magazine,
  // 4 a rail that only an optic needs and that would stand in front of the gun's own sights.
  #kinds(i, materials, pos, si) {
    const t = this.attach?.guns[i]; if (!t) return () => 0; const sight = materials.map((m) => /sights?(_|$)|sight_tritvial/.test(m.name) && !/rail/.test(m.name)), mag = materials.map((m) => !!t.mag?.mats.includes(m.name)), rail = materials.map((m) => /^(uzi_sight_rail|asval_siderail|sks_rail|renetti_railmount)$/.test(m.name)), s = t.tag_silencer, inv = s && new THREE.Matrix4().set(...s.m.flat(), 0, 0, 0, 1).invert(), v = V(), past = (a) => { v.fromArray(pos, a * 3).applyMatrix4(inv); return v.x > -0.03 && v.y * v.y + v.z * v.z < 1.7; };
    return (k, a, b, c) => (mag[k] && (si[a * 4] === t.j_mag1?.bone || si[a * 4] === t.j_mag2?.bone) ? 3 : rail[k] ? 4 : sight[k] ? 1 : t.past ? (si[a * 4] === 1 && si[b * 4] === 1 ? 2 : 0) : inv && past(a) && past(b) && past(c) ? 2 : 0);
  }

  // The pack parks spare rounds and magazines beside the gun, out of the old camera's sight. Out in the
  // world they would hang in the air, so each part is only drawn along the bore
  // (sights, stock, bolt), beside the main part, or near a hand. A pair is reloaded with both hands full, down by the hips and
  // out of the old camera's sight: there a part is only drawn while it sits in one of the two pistols.
  // `spin`: the largest part of a minigun is its barrels, which turn; its body is the main part.
  #parts(raw, pos, hand, n, nb, pair, spin) {
    const box = Array.from({ length: nb }, () => new THREE.Box3()), all = box.map((b) => b.clone()), count = new Array(nb).fill(0), v = V();
    for (let i = 0; i < n; i++) all[raw[i * 6 + 3] >>> 24].expandByPoint(v.fromArray(pos, i * 3)); const mids = all.map((b) => (b.isEmpty() ? null : b.getCenter(V())));
    for (let i = 0; i < n; i++) if (!hand[i]) { const b = raw[i * 6 + 3] >>> 24; box[b].expandByPoint(v.fromArray(pos, i * 3)); count[b]++; }
    const parts = box.flatMap((b, i) => (count[i] ? [{ b: i, c: b.getCenter(V()) }] : []));
    let main = parts.reduce((m, p) => { const s = box[p.b].getSize(V()).length(); return s > m.s ? { b: p.b, s } : m; }, { s: -1 }).b;
    if (spin !== undefined) main = spin; const twin = pair && parts.filter((p) => Math.sign(p.c.x) !== Math.sign(box[main].getCenter(V()).x)).reduce((m, p) => { const s = box[p.b].getSize(V()).length(); return s > m.s ? { b: p.b, s } : m; }, { s: -1 }).b;
    return { mids, parts: parts.filter((p) => p.b !== main && p.b !== twin), main, body: box[main].clone().expandByScalar(3.5), frames: pair ? [main, twin].map((b) => ({ b, box: box[b].clone().expandByScalar(1.6) })) : null };
  }

  #stow(g) {
    if (g.frames) { const seats = g.frames.map((f) => ({ box: f.box, inv: g.bones[f.b].matrix.clone().invert() })), v = V(); g.stowed = 0; for (const { b, c } of g.parts) { const m = g.bones[b].matrix; v.copy(c).applyMatrix4(m); if (!seats.some((s) => s.box.containsPoint(v.clone().applyMatrix4(s.inv)))) { m.makeScale(0, 0, 0); g.stowed++; } } return; }
    const inv = g.bones[g.main].matrix.clone().invert(), hands = g.hands.map((h) => h.fingers[1].pts[0].clone().applyMatrix4(g.bones[h.hand].matrix)); let hid = 0;
    for (const { b, c } of g.parts) {
      if (b === g.info.spin?.bone) continue; // long barrels, far ahead of the rest
      const m = g.bones[b].matrix, p = c.clone().applyMatrix4(m);
      const h = p.clone().applyMatrix4(inv), f = g.info.flash;
      if (g.body.containsPoint(h) || (Math.abs(h.x - f[0]) < 1.5 && h.y > f[1] - 3.4 && h.y < f[1] + 3.4 && h.z > -6 && h.z < f[2] + 4) || hands.some((h) => h.distanceTo(p) < 5.5)) continue;
      m.makeScale(0, 0, 0); hid++;
    }
    g.stowed = hid;
  }

  // Rest joints of the bundle's two hands, from the little glove tubes skinned to each bone:
  // hand, forearm, then index, middle, ring, little, thumb as tip, middle, base. Same in every bundle.
  #hands(groups, pos) {
    const ids = [...groups.keys()].sort((a, b) => a - b), at = (v) => V(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    const mean = (l) => l.reduce((s, v) => s.add(at(v)), V()).divideScalar(l.length);
    const ends = (b, from) => { // both ends of a tube, nearer to `from` first
      const l = groups.get(b), c = mean(l); let axis = V(), far = 0;
      for (const v of l) { const d = at(v).sub(c), k = d.length(); if (k > far) { far = k; axis.copy(d); } }
      for (let k = 0; k < 8; k++) { const s = V(); for (const v of l) { const d = at(v).sub(c); s.addScaledVector(d, d.dot(axis)); } axis = s.normalize(); }
      const t = l.map((v) => [at(v).sub(c).dot(axis), v]).sort((x, y) => x[0] - y[0]), n = Math.max(4, l.length >> 2);
      const e = [mean(t.slice(0, n).map((x) => x[1])), mean(t.slice(-n).map((x) => x[1]))];
      return e[0].distanceTo(from) < e[1].distanceTo(from) ? e : e.reverse();
    };
    return [0, 17].map((o) => {
      const hand = ids[o], arm = ids[o + 1], c = mean(groups.get(hand)), [wrist, elbow] = ends(arm, c);
      const fingers = [0, 1, 2, 3, 4].map((k) => {
        const [tip, mid, base] = [0, 1, 2].map((s) => ids[o + 2 + k * 3 + s]);
        const b = ends(base, c), m = ends(mid, b[1]), t = ends(tip, m[1]);
        return { bones: [base, mid, tip], pts: [b[0], b[1].add(m[0]).multiplyScalar(0.5), m[1].add(t[0]).multiplyScalar(0.5), t[1]] };
      });
      // The forearm piece starts half way up the sleeve. The wrist itself is where the glove is 8.5 to 10.5 cm behind the knuckles.
      const K = fingers[1].pts[0].clone().add(fingers[2].pts[0]).multiplyScalar(0.5), ring = groups.get(hand).map(at).filter((v) => { const d = v.distanceTo(K) * INCH; return d > 0.085 && d < 0.105 && v.distanceTo(wrist) < K.distanceTo(wrist); }), joint = new THREE.Box3().setFromPoints(ring).getCenter(V()).multiplyScalar(0.5).add(ring.reduce((s, v) => s.add(v), V()).divideScalar(ring.length).multiplyScalar(0.5));
      return { hand, arm, wrist, elbow, joint, fingers };
    });
  }

  equip(i) {
    if (this.wanted === i) return;
    this.wanted = i;
    this.#bundle(i).then((b) => {
      if (this.wanted !== i) return;
      if (b.all) this.#warmed(b); this.root.clear(); this.root.add(b.holder); this.now = b; this.current = i; hot.value.set(b.info.flash[0], b.info.flash[1], b.info.flash[2]);
      if (!ALONE) for (const d of [1, -1]) this.#bundle((i + d + this.rack.length) % this.rack.length).then((x) => { if (!x.all && !x.warm && !this.queue.includes(x)) this.queue.push(x); }, () => {});
      for (const [k, job] of this.cache) if (Math.min((k - i + this.rack.length) % this.rack.length, (i - k + this.rack.length) % this.rack.length) > 2) { // keep neighbours only
        this.cache.delete(k); job.then((x) => { this.attach?.strip(x); x.mesh.geometry.dispose(); for (const m of x.mesh.material) m.dispose(); release(x.files); }, () => {});
      }
    }).catch((e) => { console.error('gun', i, e); this.wanted = this.current; });
  }

  // Bone matrices for this instant: two neighbouring rows of the clip, mixed, then eased from rest by `blend`.
  // Some clips do not begin or end at rest (a shell loop has no way in or out), so with `dt` a change of clip is blended over.
  animate(clip, phase, blend, dt) {
    const g = this.now; if (!g) return;
    const c = g.info.clips[clip] || g.info.clips.idle, t = c[0] + clamp(phase, 0, 0.99999) * (c[1] - 1), a = Math.floor(t), mix = t - a, n = g.nb * 12;
    const A = g.row0 + a * n, B = mix > 0 ? A + n : A, r = g.rows;
    for (let b = 0; b < g.nb; b++) {
      const e = g.bones[b].matrix.elements, hop = Math.abs(r[A + b * 12 + 3] - r[B + b * 12 + 3]) + Math.abs(r[A + b * 12 + 7] - r[B + b * 12 + 7]) + Math.abs(r[A + b * 12 + 11] - r[B + b * 12 + 11]) > 9, k = hop ? Math.round(mix) : mix; // a spare round put somewhere else is not flown there
      for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) {
        const o = b * 12 + row * 4 + col, id = row === col ? 1 : 0;
        e[col * 4 + row] = id + (r[A + o] * (1 - k) + r[B + o] * k - id) * blend;
      }
      e[3] = e[7] = e[11] = 0; e[15] = 1;
    }
    if (dt !== undefined) this.#cross(g, clip, dt);
    if (g.info.spin) this.#whirl(g, clip);
    if (g.info.dial) { const s = g.info.dial, p = V(...s.at), way = V(...s.way); g.bones[s.bone].matrix.multiply(new THREE.Matrix4().makeRotationAxis(way, this.dial ?? Math.PI / 2).setPosition(p.clone().sub(p.clone().applyAxisAngle(way, this.dial ?? Math.PI / 2)))); }
    if (g.frames && clip.startsWith('reload')) this.#cling(g);
    this.#stow(g);
  }

  // The barrels of a rotary gun run up while it fires and coast down afterwards, faster than any clip has them.
  drive(dt, firing) { this.speed = firing ? Math.min(41, (this.speed ?? 0) + dt * 260) : Math.max(0, (this.speed ?? 0) * Math.exp(-dt * 1.7) - dt * 2.5); this.turned = ((this.turned ?? 0) + this.speed * dt) % (Math.PI * 2); }
  #whirl(g, clip) { const s = g.info.spin, m = g.bones[s.bone].matrix, p = V(...s.at); if (clip === 'shoot1') m.copy(g.bones[s.with].matrix); m.multiply(new THREE.Matrix4().makeRotationAxis(V(...s.way), this.turned ?? 0).setPosition(p.clone().sub(p.clone().applyAxisAngle(V(...s.way), this.turned ?? 0)))); }

  // Each piece goes from where it was to where the new clip has it, by its own middle.
  #cross(g, clip, dt) {
    g.was ??= g.bones.map((b) => b.matrix.clone());
    if (g.clip !== clip) { g.fade = !g.clip || clip.startsWith('draw') ? 0 : clip === 'idle' || clip.startsWith('reload') || clip === 'lookat01' ? 0.22 : g.clip.startsWith('reload') ? 0.07 : 0; g.over = g.fade; if (g.fade) g.from = g.was.map((m) => m.clone()); g.clip = clip; }
    if (g.frames && !(g.over > 0) && g.clip === clip) for (const { b } of g.frames) { const c = g.mids[b]; if (c && V().copy(c).applyMatrix4(g.was[b]).distanceTo(V().copy(c).applyMatrix4(g.bones[b].matrix)) > 3.5) { g.from = g.was.map((m) => m.clone()); g.over = g.fade = 0.2; } } // pistols that change place below the old camera's view
    if (g.over > 0) {
      const u = 1 - g.over / g.fade, w = u * u * (3 - 2 * u), p = V(), q = V(), a = new THREE.Quaternion(), b = new THREE.Quaternion(); g.over -= dt;
      for (let n = 0; n < g.nb; n++) { const to = g.bones[n].matrix, was = g.from[n], c = g.mids[n]; if (!c) continue; p.copy(c).applyMatrix4(was); q.copy(c).applyMatrix4(to); if (p.distanceTo(q) > (g.frames ? 45 : 22)) continue; a.setFromRotationMatrix(was).slerp(b.setFromRotationMatrix(to), w); p.lerp(q, w); to.makeRotationFromQuaternion(a).setPosition(p.sub(q.copy(c).applyQuaternion(a))); }
    }
    g.bones.forEach((b, n) => g.was[n].copy(b.matrix));
  }

  // `eye`: matrix of the body's eyes (x right, y up, -z forward). p: x, y, z, roll, pitch, yaw in the
  // pack's inches; pull: meters back toward the chest, for shorter arms.
  place(eye, p, pull) {
    const X = turn(p, -1, 0, 0), Y = turn(p, 0, 1, 0), Z = turn(p, 0, 0, 1), O = turn(p, 0, 0, -10), s = INCH;
    const m = new THREE.Matrix4().set(
      X[0] * s, Y[0] * s, Z[0] * s, (O[0] + p.x) * s,
      X[1] * s, Y[1] * s, Z[1] * s, (O[1] + p.y) * s,
      -X[2] * s, -Y[2] * s, -Z[2] * s, -(O[2] + 10 + p.z) * s + pull,
      0, 0, 0, 1);
    this.root.matrix.multiplyMatrices(eye, m);
    this.root.updateMatrixWorld(true);
  }

  // World-space joints of one hand (0 left, 1 right).
  hand(k) {
    const g = this.now; if (!g) return null;
    const h = g.hands[k], W = this.root.matrixWorld, p = (v, b) => v.clone().applyMatrix4(g.bones[b].matrix).applyMatrix4(W);
    const own = { wrist: p(h.joint, h.hand), sleeve: p(h.wrist, h.arm), elbow: p(h.elbow, h.arm), fingers: h.fingers.map(({ bones, pts }) => [p(pts[0], bones[0]), p(pts[1], bones[1]), p(pts[2], bones[2]), p(pts[3], bones[2])]) };
    if (k) return own; const e = g.att?.grip, on = e && this.attach.holds[this.attach.id[e.k]], w = on ? (g.ease?.[0] ?? 1) : 0; if (w < 0.001) { const d = g.att?.mag; return d?.does.room === 2 ? this.#under(g, d, own) : own; }
    // A fitted grip: the hand is on it while it rests on the gun, and takes the animation's way to the magazine and back.
    const M = W.clone().multiply(g.bones[e.bone].matrix).multiply(e.seat), mix = (a, b) => a.lerp(V(...b).applyMatrix4(M), w); mix(own.wrist, on.wrist); mix(own.sleeve, on.sleeve); mix(own.elbow, on.elbow); own.fingers.forEach((f, n) => f.forEach((q, j) => mix(q, on.fingers[n][j]))); return own;
  }

  // A drum is held from below, not by its neck.
  #under(g, d, own) {
    const c = d.part.box, M = this.root.matrixWorld, near = d.meshes.reduce((m, x) => { const p = V((c[0][0] + c[1][0]) / 2, c[0][1] * 0.6, 0).applyMatrix4(x.matrixWorld), q = p.distanceTo(own.fingers[1][0]) / INCH; return q < m.q ? { q, x } : m; }, { q: 99 }); if (near.q > 7) return own;
    const down = V(0, -1, 0).transformDirection(near.x.matrixWorld).multiplyScalar(INCH * 2.1 * (1 - THREE.MathUtils.smoothstep(near.q, 4, 7))); for (const p of [own.wrist, own.sleeve, own.elbow, ...own.fingers.flat()]) p.add(down); return own;
  }

  // Which pieces belong to which pistol of a pair, and how each hand holds its own at rest.
  #halves(g) {
    if (g.sides) return; const keep = g.bones.map((b) => b.matrix.clone()), v = V(); this.animate('idle', 0, 1); g.sides = [[], []];
    const at = g.hands.map((h) => v.copy(h.joint).applyMatrix4(g.bones[h.hand].matrix).x), mid = (at[0] + at[1]) / 2, side = (b) => ((v.copy(g.mids[b]).applyMatrix4(g.bones[b].matrix).x > mid) === (at[0] > mid) ? 0 : 1); g.mids.forEach((c, b) => { if (c) g.sides[side(b)].push(b); });
    const own = new Set(g.hands.flatMap((h) => [h.hand, h.arm, ...h.fingers.flatMap((f) => f.bones)])); g.metal = g.sides.map((l) => l.filter((b) => !own.has(b)));
    g.held = g.hands.map((h, k) => { const f = g.frames.find((f) => side(f.b) === k).b; return { f, rel: g.bones[h.hand].matrix.clone().invert().multiply(g.bones[f].matrix) }; }); g.bones.forEach((b, i) => b.matrix.copy(keep[i]));
  }
  // Below the old camera's view the clips let go of a pistol to work on the other. Here it never leaves the hand.
  #cling(g) { this.#halves(g); g.held.forEach(({ f, rel }, k) => { const d = g.bones[g.hands[k].hand].matrix.clone().multiply(rel).multiply(g.bones[f].matrix.clone().invert()); for (const b of g.metal[k]) g.bones[b].matrix.premultiply(d); }); }

  // One pistol of a pair, with the hand that holds it, moved by `d` metres in the world.
  shift(k, d) {
    const g = this.now; this.#halves(g);
    const v = d.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(this.root.matrixWorld).invert()); for (const b of g.sides[k]) { const e = g.bones[b].matrix.elements; e[12] += v.x; e[13] += v.y; e[14] += v.z; }
  }

  // The small fit of one hand on this gun, and how much of it counts now: all of it while the hand sits where it does at
  // rest, on the gun or on its main part, and none once it has moved an inch and a half away. `settle` eases that over a
  // tenth of a second, so a quick hand never snaps from one pose to the other.
  fit(k) { const g = this.now, e = !k && g?.att?.grip, x = e && this.attach.holds[this.attach.id[e.k]] ? this.attach.holds[this.attach.id[e.k]].fit : this.grips?.[g?.i]?.[k ? 'right' : 'left']; if (!x) return null; const w = g.ease?.[k] ?? this.#resting(k); return w > 0.001 ? { x, w } : null; }
  settle(dt) { const g = this.now; if (g && this.grips) g.ease = [0, 1].map((k) => { const to = this.#resting(k); return g.ease ? THREE.MathUtils.damp(g.ease[k], to, 22, dt) : to; }); }
  #resting(k) {
    const g = this.now, h = g.hands[k], M = g.bones[h.hand].matrix, main = g.bones[g.main].matrix;
    if (!g.home) { const keep = g.bones.map((b) => b.matrix.clone()); this.animate('idle', 0, 1); g.home = g.hands.map((h) => [g.bones[h.hand].matrix.clone(), g.bones[g.main].matrix.clone().invert().multiply(g.bones[h.hand].matrix)]); g.bones.forEach((b, i) => b.matrix.copy(keep[i])); }
    const away = (now, then) => { const p = h.fingers[1].pts[0], w = h.joint; return Math.max(p.clone().applyMatrix4(now).distanceTo(p.clone().applyMatrix4(then)), w.clone().applyMatrix4(now).distanceTo(w.clone().applyMatrix4(then))); };
    const d = Math.min(away(M, g.home[k][0]), away(main.clone().invert().multiply(M), g.home[k][1])); return 1 - THREE.MathUtils.smoothstep(d, 0.35, 1.6);
  }

  muzzle(left) {
    const f = this.now?.info.flash; if (!f) return null; const e = this.now.att?.muzzle; if (e?.tip) return e.tip.clone().applyMatrix4(this.now.bones[e.bone].matrix).applyMatrix4(this.root.matrixWorld);
    return V(left ? -f[0] : f[0], f[1], f[2] + 1).applyMatrix4(this.root.matrixWorld);
  }
  get along() { return V(0, 0, 1).transformDirection(this.root.matrixWorld); }

  // The ejection port, turned like the gun (x right, z back), in metres.
  port(left) {
    const g = this.now; if (!g) return null; const f = g.info.flash, l = looks(g.i), p = l.brass ? V(...l.brass).applyMatrix4(g.bones[l.bone].matrix) : V(f[0], f[1] + 0.3, f[2] * 0.4); if (left) p.x = -p.x;
    p.applyMatrix4(this.root.matrixWorld); const z = this.along.negate(), y = V(0, 1, 0).transformDirection(this.root.matrixWorld), x = y.clone().cross(z).normalize(); return new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(p);
  }
}

// Where a gun of each class rests at the hip, against the old camera's framing: nearer, higher, turned in towards the middle.
export const POSE = {
  rifle: { x: 0.35, y: 0.75, z: -0.6, yaw: -0.035, pitch: 0.012 }, smg: { x: 0.35, y: 0.7, z: -0.3, yaw: -0.035, pitch: 0.012 }, pistol: { x: 0.5, y: 0.75, z: 0.2, yaw: -0.03, pitch: 0.01 }, marksman: { x: 0.35, y: 0.65, z: -0.5, yaw: -0.03, pitch: 0.01 },
  shotgun: { x: 0.35, y: 0.7, z: -0.4, yaw: -0.03, pitch: 0.012 }, lmg: { x: 0.4, y: 0.45, z: -0.3, yaw: -0.03, pitch: 0.01 }, launcher: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 },
};

// Where the gun sits this frame. Port of trigger.js's frame handler, without the attachment cases.
export class Framing {
  frame(s, dt, now) {
    const { i: id, info, kit: a, f, walk, hold: h, pose: q, glass, first, pull = 0 } = s, clips = info.clips, z = f.zoom, hip = 1 - z, run = f.run * hip, low = walk.low;
    const i = kin(id), cut = blade(id) ? f.cut ?? 'shoot1' : 'shoot1'; let clip = 'idle', at = 0, blend = 1;
    if (f.draw > 0) { clip = clips.draw_short ? 'draw_short' : 'draw'; at = 1 - f.draw / (0.43 * a[9]); }
    else if (f.load > 0) { clip = f.shell && clips.reload_loop ? 'reload_loop' : f.left && clips.reload_short ? 'reload_short' : 'reload'; at = 1 - f.load / f.reloadTime; }
    else if (f.check > 0) { clip = 'lookat01'; at = 1 - f.check / clips.lookat01[2]; }
    else if (f.age < clips[cut][2]) { clip = clips.left && f.left % 2 ? 'left' : cut; at = f.age / clips[cut][2]; if (!blade(id)) blend = (1 - z * 0.83) * Math.min(1, (1 - at) * 6); if (i < 6 || i === 12 || i === 13) blend *= Math.exp(-Math.max(0, f.age - 0.05) * 15); }
    // In first person an arm too short for the gun may not drag the rear sight into the eye.
    const own = glass ? null : ironed(id), sight = glass ? [glass.x, glass.y, glass.yaw, glass.pitch] : own ? [own.x, own.y, own.yaw, own.pitch] : alignment[i] || info.aim || [info.flash[0], -info.flash[1] - 1.98, 0, 0];
    if (z > 0.001) blend *= 1 - z;
    const move = f.move * hip, ease = (u) => { const v = clamp(u, 0, 1); return v * v * (3 - 2 * v); };
    const cycle = Math.cos(f.phase), lift = Math.sin(f.phase * 2);
    const pistol = sidearm(id), pair = !!clips.left;
    const dip = walk.dip * hip, slide = walk.glide || 0, view = clip === 'lookat01' ? Math.min(1, at * 4, (1 - at) * 4) : 0, clear = i >= 15 ? ease(view * 1.65) : 0;
    const x = (i === 63 || i === 65 || i === 66 ? 3.9 * z : 0) + (pair ? -1 : 0) - view * 1.53 + 1.06 * hip + sight[0] * z + cycle * move * (0.19 + run * 0.49) - run * 0.54;
    const y = view * 0.99 + (i === 6 ? 0.36 : i === 14 ? 0.49 : -1.39) * hip + sight[1] * z + lift * move * (0.095 + run * 0.24) - 0.58 * run - dip * 0.96 - clamp(walk.vy * 0.04, -0.24, 0.3) * hip;
    const back = 1.7 + clear * 4.1 - z * 1.78 + run * 1.75;
    const fr = serviceFrame[i], enter = f.shell && !f.firstInsert ? 1 : ease(at * (f.shell ? 3.6 : 4.2)), leave = f.shell && f.left + 1 < a[2] ? 1 : ease((1 - at) * (f.shell ? 3.8 : 4.5));
    const reach = f.load > 0 ? enter * leave : 0, belt = i >= 55 && i <= 60 && i !== 57;
    const up = fr ? fr[1] : i === 64 ? 3.9 : i === 50 ? 2.85 : i === 46 ? 2.35 : belt ? 1.5 : pair ? 0.45 : i >= 63 ? 0.65 : 1.38;
    const side = fr ? fr[0] : pair ? 0 : i === 50 ? 2.6 : i === 46 ? 0.3 : i === 64 ? 0.8 : belt ? 2.6 : 1.06;
    const out = fr ? fr[2] : i === 64 ? 5.6 : f.shell ? 3.6 : belt ? 4.2 : pair ? 0 : 1.75;
    return {
      clip, at, blend, zoom: z,
      x: h.x + q.x * hip * (1 - view) + x - reach * side - (pistol && !pair ? 0.46 : 0) * hip * (1 - reach) * (1 - view),
      y: h.y + q.y * hip * (1 - view) + y + reach * up - (glass ? 0 : i === 63 ? 6 : i === 65 || i === 66 ? 2.8 : 0) * z + (id === 68 ? 1.3 * hip : 0),
      z: h.z + q.z * hip + back + reach * out + (own ? (own.z + 0.08 + (first ? clamp(pull / INCH - own.near + 8.5, 0, 9) : 0)) * z : i >= 15 ? 1.6 * z : 0) - (glass && first ? clamp(glass.at + (i >= 15 ? 1.52 : -0.08) - glass.relief - pull / INCH, -1.5, 8) * z : 0) + (pair && clip === 'reload' ? Math.sin(at * Math.PI) * 5 : 0),
      roll: -0.16 * slide * z + (glass ? glass.roll : own ? own.roll : 0) * z + hip * (0.025 * cycle * move - 0.33 * run - 0.18 * slide + 0.055 * low) + h.roll,
      pitch: h.pitch + q.pitch * hip + sight[3] * z - 0.08 * run - 0.036 * dip,
      yaw: h.yaw + q.yaw * hip + sight[2] * z - run * 0.16,
      load: reach,
    };
  }
}
