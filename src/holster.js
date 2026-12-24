// The gun on her back. Put away for bare hands, a gun goes over the right shoulder and hangs there on a sling, pistols at the small of the back.
// It hangs on two points that have weight of their own: springs hold them near the body, gravity and every stride pull at them, the back stops them.
import * as THREE from 'three/webgpu';
import { V, Q, wq, wp } from './body.js';
const { clamp, damp, smoothstep } = THREE.MathUtils, INCH = 0.0254, H = 1 / 240, WIDE = 0.034, N = 72, MIRROR = new THREE.Matrix4().makeScale(1, 1, -1); // the guns' own space is left-handed

export class Holster {
  constructor(scene, say) { Object.assign(this, { scene, say, t: 0, live: false, of: -1, hit: 0, swing: 0, worn: 0 }); this.sizes = new Map(); }

  // How far her back stands out at each height, and the sling: a band round the chest that bends with the clothes under it.
  fit(body) {
    const bones = [...body.bones.values()], at = new Map(bones.map((b, i) => [b, i])), inv = bones.map(() => new THREE.Matrix4()), P = [], v = V(); this.body = body;
    for (const o of body.shell) {
      if (o.userData.head) continue; const g = o.geometry.attributes, sk = o.skeleton; sk.bones.forEach((b, i) => at.has(b) && inv[at.get(b)].copy(sk.boneInverses[i]));
      for (let i = 0; i < g.position.count; i++) { const w = [0, 1, 2, 3].map((j) => [at.get(sk.bones[g.skinIndex.getComponent(i, j)]), g.skinWeight.getComponent(i, j)]), top = w.reduce((a, b) => (b[1] > a[1] ? b : a)); if (!/(Hips|Spine\d?|Shoulder|UpLeg|Neck)$/.test(bones[top[0]]?.name ?? '')) continue; v.fromBufferAttribute(g.position, i).applyMatrix4(o.bindMatrix); if (v.y > 0.7) P.push([v.x, v.y, v.z, w, bones[top[0]].name]); }
    }
    this.depth = Array.from({ length: 20 }, (_, k) => { let d = 0.06; for (const p of P) if (Math.abs(p[1] - 0.7 - k * 0.05) < 0.04 && Math.abs(p[0]) < 0.16) d = Math.max(d, -p[2]); return d; });
    const a = 0.6, m = V(Math.sin(a), -Math.cos(a), 0), n = V(Math.cos(a), Math.sin(a), 0), c = V(-0.005, 1.2, -0.01), far = Array(N).fill(0), on = P.filter((p) => !/UpLeg/.test(p[4])).map((p) => { const d = V(p[0], p[1], p[2]).sub(c); return { p, h: d.dot(n), f: Math.atan2(d.z, d.dot(m)), r: Math.hypot(d.z, d.dot(m)) }; });
    for (let k = 0; k < N; k++) { const f = (k / N) * Math.PI * 2 - Math.PI; for (const o of on) if (Math.abs(o.h) < 0.03 && Math.abs(Math.atan2(Math.sin(o.f - f), Math.cos(o.f - f))) < 0.09) far[k] = Math.max(far[k], o.r); }
    for (let s = 0; s < 3; s++) { const w = [...far]; for (let k = 0; k < N; k++) far[k] = Math.max(w[k], (w[(k + 1) % N] + w[(k + N - 1) % N]) / 2) * 0.5 + 0.5 * ((w[(k + 1) % N] + w[(k + N - 1) % N] + w[k]) / 3); }
    this.mid = []; const pos = new Float32Array((N + 1) * 6), si = new Uint16Array((N + 1) * 8), sw = new Float32Array((N + 1) * 8), nor = new Float32Array((N + 1) * 6), idx = [];
    for (let k = 0; k <= N; k++) {
      const f = ((k % N) / N) * Math.PI * 2 - Math.PI, u = m.clone().multiplyScalar(Math.cos(f)).add(V(0, 0, Math.sin(f))), q = c.clone().addScaledVector(u, far[k % N] + 0.007); let best = 1e9, w = null; for (const { p } of on) { const d = (p[0] - q.x) ** 2 + (p[1] - q.y) ** 2 + (p[2] - q.z) ** 2; if (d < best) { best = d; w = p[3]; } }
      this.mid.push(q); for (let e = 0; e < 2; e++) { w.forEach(([b, x], j) => { si[k * 8 + e * 4 + j] = b ?? 0; sw[k * 8 + e * 4 + j] = x; }); u.toArray(nor, k * 6 + e * 3); } if (k < N) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
    }
    const g = new THREE.BufferGeometry(); this.pos = pos; this.across = n; for (const [name, l, s] of [['position', pos, 3], ['normal', nor, 3], ['skinIndex', si, 4], ['skinWeight', sw, 4]]) g.setAttribute(name, new THREE.BufferAttribute(l, s)); g.setIndex(idx);
    this.sling = new THREE.SkinnedMesh(g, new THREE.MeshStandardNodeMaterial({ color: 0x1b1d1a, roughness: 0.86, side: THREE.DoubleSide })); this.sling.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4()); this.sling.frustumCulled = false; this.sling.castShadow = this.sling.receiveShadow = true; this.sling.visible = false; body.model.add(this.sling); this.#band(0);
  }
  #band(w) { this.mid.forEach((q, k) => { for (const e of [0, 1]) V().copy(q).addScaledVector(this.across, (e - 0.5) * WIDE * w).toArray(this.pos, k * 6 + e * 3); }); this.sling.geometry.attributes.position.needsUpdate = true; }
  #back(y) { const k = clamp((y - 0.7) / 0.05, 0, 18.99), i = Math.floor(k); return this.depth[i] + (this.depth[i + 1] - this.depth[i]) * (k - i); }

  // Where this gun hangs, from how long and thick it is: its middle, its two mounts and which way its side faces, on the body as it was bound.
  #size(g, pistol) {
    if (this.sizes.has(g.i)) return this.sizes.get(g.i); const p = g.mesh.geometry.attributes.position, b = g.mesh.geometry.attributes.skinIndex, ix = g.mesh.geometry.index, l = [[], [], []], v = V();
    for (let i = 0; i < ix.count; i += 7) { const a = ix.getX(i), m = g.bones[b.getX(a)].matrix; if (!m.elements[0] && !m.elements[1] && !m.elements[2]) continue; v.fromBufferAttribute(p, a).applyMatrix4(m); l[0].push(v.x); l[1].push(v.y); l[2].push(v.z); }
    const [x, y, z] = l.map((q) => { q.sort((a, b) => a - b); return (u) => q[Math.floor(u * (q.length - 1))]; }), long = (z(0.998) - z(0.002)) * INCH, pair = !!g.frames, slant = pistol ? 0.28 : clamp(0.95 - long * 0.42, 0.42, 0.62);
    const Z = pair ? V(0, -1, 0) : V(Math.sin(slant), -Math.cos(slant), 0), X = pair ? V(-1, 0, 0) : V(0, 0, 1), near = (pair ? y(0.99) - y(0.5) : x(0.985) - x(0.5)) * INCH, C = pistol ? V(pair ? 0 : -0.05, 1.0, 0) : V(-0.03, 1.5 - Math.min(0.56, long * 0.42) * Math.cos(slant), 0), half = long * 0.3, gap = pistol ? -0.03 : 0, A = C.clone().addScaledVector(Z, -half), B = C.clone().addScaledVector(Z, half);
    A.z = -this.#back(A.y) - near - gap; B.z = -this.#back(B.y) - near - gap; let more = 0; for (let k = 0; k <= 8; k++) { const u = k / 8; more = Math.max(more, this.#back(A.y + (B.y - A.y) * u) + near + gap + A.z + (B.z - A.z) * u); } A.z -= more; B.z -= more;
    const s = { A, B, X, half, pistol, pivot: V(pair ? (x(0) + x(1)) / 2 : x(0.5), y(0.5), (z(0.002) + z(0.998)) / 2), long }; this.sizes.set(g.i, s); return s;
  }

  // Moves the gun's root between the hands (where it stands now) and her back. True while it is not simply in her hands.
  step(dt, guns, body, { on, pistol, quick, floor = -1e9 }) {
    if (this.body !== body) this.fit(body); const g = guns.now; if (this.of !== g.i) { this.of = g.i; this.live = false; if (!on) this.t = 0; } dt = Math.min(dt, 0.05); this.t = clamp(this.t + (on ? dt : -dt) / (quick ? 0.2 : 0.42), 0, 1);
    const worn = this.t > 0.45 && !pistol ? 1 : 0; if (this.worn !== worn) { this.worn = worn > this.worn ? Math.min(1, this.worn + dt * 7) : Math.max(0, this.worn - dt * 7); this.#band(this.worn); } this.sling.visible = this.worn > 0 && !body.layer;
    if (!this.t) { this.live = false; return false; } if (this.t > 0.6) guns.animate('idle', 0, 1);
    const s = this.#size(g, pistol), R = body.rest, frame = (n) => { const b = body.B(n), q = wq(b).multiply(R[n].q.clone().invert()), o = wp(b); return { q, on: (p) => p.clone().sub(R[n].p).applyQuaternion(q).add(o) }; }, up = frame(pistol ? 'Spine' : 'Spine2'), low = frame('Hips'), A = up.on(s.A), B = up.on(s.B).lerp(low.on(s.B), pistol ? 0.6 : 0.4), out = V(0, 0, -1).applyQuaternion(up.q);
    if (!this.live || this.goal[0].distanceTo(A) > 1.2) { this.live = true; this.at = [A.clone(), B.clone()]; this.v = [V(), V()]; this.goal = [A.clone(), B.clone()]; this.pace = [V(), V()]; this.roll = this.turn = 0; }
    const from = this.goal, to = [A, B], n = Math.max(1, Math.round(dt / H)), h = dt / n, pull = V(0, -1, 0).sub(V(0, -1, 0).applyQuaternion(up.q)).multiplyScalar(9.81), stiff = pistol ? [2600, 2000] : [1500, 320], ease = pistol ? [70, 60] : [46, 8.5], most = pistol ? 0.02 : 0.12, side = V().crossVectors(out, B.clone().sub(A).normalize()); let hit = 0;
    if (h > 1e-5) for (let k = 1; k <= n; k++) {
      const goal = from.map((f, i) => f.clone().lerp(to[i], k / n)); for (const i of [0, 1]) {
        const p = this.at[i], v = this.v[i], w = to[i].clone().sub(from[i]).divideScalar(dt); this.pace[i].lerp(w, 1 - Math.exp(-h * 60)); v.addScaledVector(goal[i].clone().sub(p), stiff[i] * h).addScaledVector(this.pace[i].clone().sub(v), Math.min(1, ease[i] * h)); if (i) v.addScaledVector(pull, h); p.addScaledVector(v, h);
        const e = p.clone().sub(goal[i]), d = e.dot(out), far = i ? most : Math.min(0.03, most); if (d < -0.004) { const x = v.clone().sub(this.pace[i]).dot(out); p.addScaledVector(out, -0.004 - d); if (x < 0) { v.addScaledVector(out, -x * 1.25); hit = Math.max(hit, -x); } } e.copy(p).sub(goal[i]); if (e.length() > far) { const l = e.length(), x = v.clone().sub(this.pace[i]).dot(e) / l; p.copy(goal[i]).addScaledVector(e, far / l); if (x > 0) v.addScaledVector(e, (-x * 1.1) / l); }
      }
      const d = this.at[1].clone().sub(this.at[0]), l = d.length(); this.at[1].addScaledVector(d, (s.half * 2 - l) / l); const low = this.at[1].y + ((this.at[1].y - this.at[0].y) / l) * s.half * 0.7 - floor - 0.05; if (low < 0) { this.at[1].y -= low / 1.35; this.v[1].y = Math.max(0, this.v[1].y); } // the muzzle stays off the floor this.turn += (-this.roll * 420 - this.turn * 9 + this.v[1].clone().sub(this.pace[1]).dot(side) * 34) * h; this.roll = clamp(this.roll + this.turn * h, -0.4, 0.4);
    }
    this.goal = to; this.hit -= dt; if (hit > 0.75 && this.hit < 0 && this.t === 1) { this.hit = 0.16; this.say('vest', clamp(hit * 0.09, 0.05, 0.2), 0.9 + Math.random() * 0.25); } this.swing = this.at[1].distanceTo(B);
    const z = this.at[1].clone().sub(this.at[0]).normalize(), y = V().crossVectors(s.X.clone().applyQuaternion(up.q), z).normalize(), x = V().crossVectors(z, y), q = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z.clone().negate())).multiply(Q().setFromAxisAngle(V(0, 0, 1), this.roll)), c = this.at[0].clone().add(this.at[1]).multiplyScalar(0.5);
    // on the way there it goes round the shoulder, not through it
    if (this.t < 1) { const u = smoothstep(this.t, 0, 1), M = guns.root.matrix, q0 = Q(); M.clone().multiply(MIRROR).decompose(V(), q0, V()); const c0 = s.pivot.clone().applyMatrix4(M), arc = Math.sin(Math.PI * u); c.lerpVectors(c0, c, u).addScaledVector(V(-1, 0, 0).applyQuaternion(up.q), 0.26 * arc).addScaledVector(V(0, 1, 0), 0.12 * arc); q.copy(q0.slerp(q, u)); }
    const mid = c.clone(), o = s.pivot.clone().applyMatrix4(MIRROR).multiplyScalar(INCH).applyQuaternion(q); guns.root.matrix.compose(c.sub(o), q, V(INCH, INCH, INCH)).multiply(MIRROR); guns.root.updateMatrixWorld(true);
    if (g.frames) for (const k of [0, 1]) { guns.shift(k, V()); const f = g.frames.find((e) => e.b === g.held[k].f), now = f.box.getCenter(V()).applyMatrix4(g.bones[f.b].matrix).applyMatrix4(guns.root.matrixWorld), l = V(1, 0, 0).applyQuaternion(up.q); guns.shift(k, l.multiplyScalar(((k ? -0.055 : 0.055) - now.sub(mid).dot(l)) * smoothstep(this.t, 0.1, 0.9))); } // a pair side by side
    return true;
  }
  away() { this.t = 0; this.live = false; this.worn = 0; if (this.sling) this.sling.visible = false; }
}
