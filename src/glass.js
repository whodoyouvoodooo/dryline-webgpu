// Panes of glass. A round leaves a hole with cracks round it, a few more bring the pane down, and somebody running goes straight through.
// Broken panes are cut in rings and spokes round the blow; every piece is a flat polygon that hangs in its place until it is let go.
import * as THREE from 'three/webgpu';
import { attribute, float, mix, smoothstep, uv, vec3 } from 'three/tsl';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a), { clamp } = THREE.MathUtils, MOST = 700, VERTS = 9000, NEAR = 16, AXES = [[V(0, 0, 1), V(0, 1, 0), V(1, 0, 0)], [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)], [V(1, 0, 0), V(0, 0, 1), V(0, 1, 0)]];
// `axis` 0 faces x, 1 faces z, 2 lies flat. (x, y, z): the middle of its lower edge, or of the whole pane when it lies.
export const pane = (x, y, z, w, h, axis) => { const [u, v, n] = AXES[axis]; return { w, h, axis, u, v, n, o: V(x, y, z).addScaledVector(u, -w / 2).addScaledVector(v, axis === 2 ? -h / 2 : 0), harm: 0, gone: false, bits: null }; };
const glass = (rim) => { const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.06, metalness: 0 }); m.colorNode = mix(vec3(0.5, 0.68, 0.74), vec3(0.93, 0.98, 1), rim); m.opacityNode = mix(float(0.2), float(0.62), rim); return m; };

export class Glass {
  constructor(scene, range, noise) {
    Object.assign(this, { range, noise, list: [], bits: new Set(), broken: 0, M: new THREE.Matrix4(), dirty: false }); const g = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), e = uv().sub(0.5).abs().mul(2), k = smoothstep(0.96, 1, e.x.max(e.y));
    this.whole = new THREE.InstancedMesh(g, glass(k), 240); this.whole.count = 1; this.whole.setMatrixAt(0, this.M.makeScale(1e-5, 1e-5, 1e-5)); const b = new THREE.BufferGeometry(); for (const [n, s] of [['position', 3], ['normal', 3], ['rim', 1]]) b.setAttribute(n, new THREE.BufferAttribute(new Float32Array(VERTS * s), s).setUsage(THREE.DynamicDrawUsage)); b.setDrawRange(0, 3);
    this.mesh = new THREE.Mesh(b, glass(smoothstep(0.9, 1, attribute('rim', 'float')))); for (const m of [this.whole, this.mesh]) { m.frustumCulled = false; m.renderOrder = 3; scene.add(m); }
  }
  fill(list) { this.list = list.filter((p) => !p.gone); this.#show(); }
  #show() { let n = 1; for (const p of this.list) { if (p.gone || p.bits || n >= 240) continue; const { u, v, n: q, o } = p; this.M.set(u.x * p.w, v.x * p.h, q.x, o.x, u.y * p.w, v.y * p.h, q.y, o.y, u.z * p.w, v.z * p.h, q.z, o.z, 0, 0, 0, 1); this.whole.setMatrixAt(n++, this.M); } this.whole.count = n; this.whole.instanceMatrix.needsUpdate = true; }

  // Rings and spokes round (a, b), cut off at the frame.
  #cut(p, a, b) {
    const spokes = 9 + Math.floor(Math.random() * 5), turn = Math.random() * 6.283, far = Math.hypot(p.w, p.h), rings = [0]; for (let r = rnd(0.05, 0.08); r < far; r *= rnd(1.9, 2.5)) rings.push(r); rings.push(far * 1.5);
    const at = rings.map((r, i) => Array.from({ length: spokes }, (_, k) => { const t = turn + ((k + (i > 1 ? rnd(-0.22, 0.22) : 0)) / spokes) * 6.283, q = r * (i > 1 && i < rings.length - 1 ? rnd(0.82, 1.18) : 1); return [a + Math.cos(t) * q, b + Math.sin(t) * q]; })), out = [];
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < spokes; k++) {
      let l = i ? [at[i][k], at[i + 1][k], at[i + 1][(k + 1) % spokes], at[i][(k + 1) % spokes]] : [at[0][0], at[1][k], at[1][(k + 1) % spokes]]; for (const [ax, lim, s] of [[0, 0, 1], [0, p.w, -1], [1, 0, 1], [1, p.h, -1]]) { const q = []; l.forEach((c, j) => { const d = l[(j + 1) % l.length], x = (c[ax] - lim) * s, y = (d[ax] - lim) * s; if (x >= 0) q.push(c); if (x >= 0 !== y >= 0) { const t = x / (x - y); q.push([c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t]); } }); l = q; if (l.length < 3) break; }
      if (l.length < 3) continue; let area = 0; const c = [0, 0]; l.forEach((q, j) => { const d = l[(j + 1) % l.length], x = q[0] * d[1] - d[0] * q[1]; area += x; c[0] += (q[0] + d[0]) * x; c[1] += (q[1] + d[1]) * x; }); if (Math.abs(area) < 0.0006) continue; c[0] /= 3 * area; c[1] /= 3 * area; const P = p.o.clone().addScaledVector(p.u, c[0]).addScaledVector(p.v, c[1]);
      out.push({ pane: p, area: Math.abs(area) / 2, c, pts: l.map((q) => [q[0] - c[0], q[1] - c[1]]), p: P, q: new THREE.Quaternion().setFromRotationMatrix(this.M.makeBasis(p.u, p.v, p.u.clone().cross(p.v))), v: null, w: null, wait: 0, age: 0, rest: false });
    } return out;
  }
  // A blow at `at`, going along `dir`. `power`: 1 a rifle round, 3 a body.
  hit(p, at, dir, power = 1) {
    if (p.gone) return; const d = at.clone().sub(p.o), a = clamp(d.dot(p.u), 0.01, p.w - 0.01), b = clamp(d.dot(p.v), 0.01, p.h - 0.01); if (!p.bits) { p.bits = this.#cut(p, a, b); for (const s of p.bits) this.bits.add(s); this.#show(); } p.harm += power; const r = 0.07 + 0.05 * power, left = p.bits.filter((s) => !s.v && !s.wait), all = left.reduce((s, x) => s + x.area, 0);
    const down = p.harm >= 3.4 || all < p.w * p.h * 0.6; for (const s of left) { const l = Math.hypot(s.c[0] - a, s.c[1] - b); if (l < r || down) { s.wait = 1e-4 + (down && l > r ? l * rnd(0.05, 0.16) : 0); s.push = dir.clone().multiplyScalar((l < r ? rnd(1.5, 4) : rnd(0.1, 0.8)) * Math.min(2, power) * Math.exp(-l * 0.7)).add(V(rnd(-0.4, 0.4), rnd(-0.2, 0.5), rnd(-0.4, 0.4))); } }
    if (down) { p.gone = true; this.list = this.list.filter((x) => x !== p); this.broken++; p.fell = 0; (this.fallen ??= []).push(p); } this.noise(at, down ? 1.5 : 0.7); this.dirty = true; while (this.bits.size > MOST) this.bits.delete(this.bits.values().next().value);
  }
  // Every pane a round goes through on its way.
  pierce(o, d, far, power = 1) { for (const p of [...this.list]) { const k = d.dot(p.n); if (Math.abs(k) < 1e-5) continue; const t = p.o.clone().sub(o).dot(p.n) / k; if (t < 0 || t > far) continue; const at = o.clone().addScaledVector(d, t), q = at.clone().sub(p.o), a = q.dot(p.u), b = q.dot(p.v); if (a < 0 || b < 0 || a > p.w || b > p.h || (p.bits && !p.bits.some((s) => !s.v && Math.hypot(s.c[0] - a, s.c[1] - b) < Math.sqrt(s.area) * 0.8))) continue; this.hit(p, at, d, power); } }
  blast(at, r) { for (const p of [...this.list]) { const c = p.o.clone().addScaledVector(p.u, p.w / 2).addScaledVector(p.v, p.h / 2), d = c.sub(at), l = d.length(); if (l < r * 2.2) this.hit(p, at.clone().addScaledVector(p.n, -p.n.dot(at.clone().sub(p.o))), d.normalize(), 5 * (1.2 - l / (r * 2.2)) + 2); } }

  // Before the player moves: slowly it stops her, at a run it does not.
  meet(pl, dt) {
    const [x, y, z] = pl.p, v = V(...pl.v); for (const p of [...this.list]) {
      const c = p.o; if (Math.abs(c.x - x) > 5 || Math.abs(c.z - z) > 5) continue; const q = V(x, y, z).sub(c), a = q.dot(p.u); if (p.axis === 2) { if (a > 0 && a < p.w && q.z > 0 && q.z < p.h && Math.abs(q.y) < 0.12 && pl.ground) this.hit(p, V(x, y, z), V(0, -1, 0), 4); continue; }
      if (a < -0.2 || a > p.w + 0.2 || q.y > p.h || q.y < -1.6) continue; const s = q.dot(p.n), go = v.dot(p.n), near = pl.r + 0.03, side = Math.sign(s) || 1, next = s + go * dt * 1.6; if (Math.abs(s) > near && Math.sign(next) === side && Math.abs(next) > near) continue; if (go * side > 0.05) continue;
      if (Math.abs(go) > 3.4 || pl.tricks?.act || pl.rope?.at) { this.hit(p, V(x, y + 1.05, z), v.clone().normalize(), 3 + Math.abs(go) * 0.4); this.through?.(Math.abs(go)); continue; } const k = side * near - s, i = p.axis === 0 ? 0 : 2; if (Math.abs(s) < near) pl.p[i] += k; pl.v[i] = 0;
    }
  }
  step(dt, at) {
    if (this.fallen) for (const p of [...this.fallen]) if ((p.fell += dt) > 40 && !this.range.endless && p.o.distanceTo(at) > 7) { this.fallen.splice(this.fallen.indexOf(p), 1); Object.assign(p, { gone: false, harm: 0, bits: null }); this.list.push(p); this.#show(); } // on the range somebody puts new ones in
    if (!this.bits.size) { if (this.dirty) { this.mesh.geometry.setDrawRange(0, 3); this.dirty = false; } return; } let moved = this.dirty;
    for (const s of this.bits) {
      if (s.wait > 0 && !s.v) { s.wait -= dt; if (s.wait <= 0) { s.v = s.push; s.w = V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(rnd(2, 9)); } moved = true; } if (!s.v) { if (s.p.distanceToSquared(at) > 3600) this.bits.delete(s); continue; } moved = true; s.age += dt; if (s.age > 7) { this.bits.delete(s); continue; } if (s.rest) continue;
      s.v.y -= 9.81 * dt; s.p.addScaledVector(s.v, dt); const l = s.w.length(); if (l > 0.01) s.q.premultiply(new THREE.Quaternion().setFromAxisAngle(s.w.clone().divideScalar(l), l * dt)); s.floor ??= this.floor(s.p.x, s.p.z, s.p.y + 0.05); if (s.p.y < s.floor + 0.012) { s.floor = this.floor(s.p.x, s.p.z, s.p.y + 0.4); if (s.p.y >= s.floor + 0.012) continue; s.p.y = s.floor + 0.012; if (s.v.y < -2.2 && Math.random() < 0.12) this.noise(s.p, 0.25); if (s.v.y < -1.5 && !s.hop) { s.hop = true; s.v.set(s.v.x * 0.5 + rnd(-0.4, 0.4), -s.v.y * 0.16, s.v.z * 0.5 + rnd(-0.4, 0.4)); } else { s.rest = true; s.q.setFromAxisAngle(V(1, 0, 0), -Math.PI / 2 + rnd(-0.03, 0.03)).premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rnd(0, 6.283))); s.p.y += rnd(0, 0.006); } }
    }
    if (!moved) return; this.dirty = !!this.bits.size && [...this.bits].some((s) => s.v || s.wait); const g = this.mesh.geometry, P = g.attributes.position, N = g.attributes.normal, R = g.attributes.rim, n = V(), a = V(); let i = 0; const put = (s, x, y, r, k) => { a.set(x * k, y * k, 0).applyQuaternion(s.q).add(s.p); P.array.set([a.x, a.y, a.z], i * 3); N.array.set([n.x, n.y, n.z], i * 3); R.array[i++] = r; };
    for (const s of this.bits) { if (i + s.pts.length * 3 > VERTS) break; n.set(0, 0, 1).applyQuaternion(s.q); const k = s.age > 6 ? 7 - s.age : 0.995; s.pts.forEach((p, j) => { const q = s.pts[(j + 1) % s.pts.length]; put(s, 0, 0, 0, k); put(s, p[0], p[1], 1, k); put(s, q[0], q[1], 1, k); }); } g.setDrawRange(0, Math.max(3, i)); P.needsUpdate = N.needsUpdate = R.needsUpdate = true;
  }
  floor(x, z, top) { let h = 0; for (const b of this.range.boxes) if (b.max[1] <= top && b.max[1] > h && x > b.min[0] && x < b.max[0] && z > b.min[2] && z < b.max[2]) h = b.max[1]; return h; }
}
