// Blood in the air. Not drops alone: it leaves in strands that hold together, stretch, thin out in the middle and snap, and lie
// down in one piece where they land. Every strand is a row of points on weak springs; whatever a point touches, it sticks to.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, clamp, cross, distance, float, max, mix, normalize, positionGeometry, select, smoothstep, varying, vec3, cameraViewMatrix, vec4 } from 'three/tsl';
import { noise } from '../noise.js';

const N = 5000, G = 9.8, rnd = (a, b) => a + Math.random() * (b - a), FLOOR = { id: 'floor', k: 1, c: 0, up: 1, lo: [-1e4, -1e4], hi: [1e4, 1e4] }, CELL = 4;

// What there is to land on: the range's boxes, looked up by where they stand.
export class Solid {
  constructor(range) { this.range = range; this.faces = new Map(); this.build(); }
  build() { this.of = this.range.boxes; this.rev = this.range.rev; this.count = this.of.length; this.cells = new Map(); for (const b of this.of) { b.key ??= Solid.keys = (Solid.keys ?? 0) + 1; for (let x = Math.floor((b.min[0] - 0.05) / CELL); x <= Math.floor((b.max[0] + 0.05) / CELL); x++) for (let z = Math.floor((b.min[2] - 0.05) / CELL); z <= Math.floor((b.max[2] + 0.05) / CELL); z++) { const k = x * 4096 + z; let l = this.cells.get(k); if (!l) this.cells.set(k, (l = [])); l.push(b); } } }
  face(b, k, up) { const id = b.key * 6 + k * 2 + (up > 0 ? 1 : 0); let f = this.faces.get(id); if (!f) { const u = k === 0 ? 2 : 0, w = k === 1 ? 2 : 1; f = { id, k, up, c: up > 0 ? b.max[k] : b.min[k], lo: [b.min[u], b.min[w]], hi: [b.max[u], b.max[w]], box: b }; this.faces.set(id, f); } return f; }
  // From a to b: the first face in the way. Leaves where in `this.at`.
  hit(ax, ay, az, bx, by, bz) {
    let best = 1, face = null; const dx = bx - ax, dy = by - ay, dz = bz - az; if (this.floor !== false && by <= 0 && ay > -0.02) { best = ay <= 0 ? 0 : ay / (ay - by); face = FLOOR; }
    const cx = Math.floor(bx / CELL), cz = Math.floor(bz / CELL), l = this.cells.get(cx * 4096 + cz); if (l) for (const b of l) {
      const lo = b.min, hi = b.max; if (Math.max(ax, bx) < lo[0] || Math.min(ax, bx) > hi[0] || Math.max(ay, by) < lo[1] || Math.min(ay, by) > hi[1] || Math.max(az, bz) < lo[2] || Math.min(az, bz) > hi[2]) continue;
      let t0 = -1e9, t1 = 1, k = -1, up = 0; const sx = dx || 1e-9, sy = dy || 1e-9, sz = dz || 1e-9;
      let p = (lo[0] - ax) / sx, q = (hi[0] - ax) / sx, s = -1; if (p > q) { const h = p; p = q; q = h; s = 1; } if (p > t0) { t0 = p; k = 0; up = s; } if (q < t1) t1 = q;
      p = (lo[1] - ay) / sy; q = (hi[1] - ay) / sy; s = -1; if (p > q) { const h = p; p = q; q = h; s = 1; } if (p > t0) { t0 = p; k = 1; up = s; } if (q < t1) t1 = q;
      p = (lo[2] - az) / sz; q = (hi[2] - az) / sz; s = -1; if (p > q) { const h = p; p = q; q = h; s = 1; } if (p > t0) { t0 = p; k = 2; up = s; } if (q < t1) t1 = q;
      if (t0 > t1 || t0 < -1e-3 || t0 > best) continue; best = Math.max(0, t0); face = this.face(b, k, up);
    }
    if (face) { this.x = ax + dx * best; this.y = ay + dy * best; this.z = az + dz * best; } return face;
  }
  under(x, y, z) { return this.hit(x, y, z, x, y - 6, z); }
}

export class Strands {
  constructor(scene, surface, solid) {
    this.surface = surface; this.solid = solid; for (const k of ['x', 'y', 'z', 'ox', 'oy', 'oz', 'r', 'v', 'life', 'rest', 'len', 'snap', 'thin']) this[k] = new Float32Array(N); this.next = new Int32Array(N).fill(-1); this.stuck = new Array(N).fill(null); this.live = 0; this.free = Array.from({ length: N }, (_, i) => N - 1 - i); this.top = 0; this.heard = 0;
    // One tube with round ends, its two ends put where the points are.
    const RINGS = [[-90, 0], [-45, 0], [0, 0], [0, 0.25], [0, 0.5], [0, 0.75], [0, 1], [45, 1], [90, 1]], S = 7, pos = [], ix = [];
    for (const [a, t] of RINGS) for (let i = 0; i < S; i++) { const e = (a * Math.PI) / 180, q = (i / S) * 6.2832; pos.push(Math.cos(q) * Math.cos(e), Math.sin(q) * Math.cos(e), t * 4 + Math.sin(e)); } // z: which end, times four, and how far beyond it
    for (let j = 0; j < RINGS.length - 1; j++) for (let i = 0; i < S; i++) { const a = j * S + i, b = j * S + ((i + 1) % S); ix.push(a, b, a + S, b, b + S, a + S); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(ix); this.at = {}; for (const k of ['headAt', 'tailAt']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); this.at[k] = a; } g.instanceCount = 0; this.g = g;
    const A = attribute('headAt', 'vec4'), B = attribute('tailAt', 'vec4'), pg = positionGeometry, t = clamp(pg.z.div(4), 0, 1), end = pg.z.min(0).add(pg.z.sub(4).max(0)), mid = vec3(A.xyz).add(B.xyz).mul(0.5), far = distance(mid, cameraPosition);
    const span = B.xyz.sub(A.xyz), long = span.length().max(1e-5), dir = span.div(long), side = normalize(cross(dir, select(abs(dir.y).greaterThan(0.9), vec3(1, 0, 0), vec3(0, 1, 0)))), other = cross(dir, side), ends = mix(A.w, B.w, t), neck = ends.mul(1.4).div(long.add(ends.mul(1.4))).max(0.16), raw = ends.mul(mix(float(1), neck, t.mul(t.oneMinus()).mul(4).pow(0.6))), R = max(raw, far.mul(0.00075)); // never thinner than a pixel
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.16 }); m.positionNode = mix(A.xyz, B.xyz, t).add(side.mul(pg.x).add(other.mul(pg.y)).add(dir.mul(end)).mul(R)); const n = varying(normalize(side.mul(pg.x).add(other.mul(pg.y)).add(dir.mul(end)))); m.normalNode = cameraViewMatrix.mul(vec4(n.normalize(), 0)).xyz.normalize();
    const thick = varying(raw); m.colorNode = mix(vec3(0.3, 0.012, 0.005), vec3(0.13, 0.0018, 0.0018), smoothstep(0.0008, 0.006, thick)); m.emissiveNode = vec3(0.02, 0.0004, 0.0002).mul(smoothstep(0.004, 0.0005, thick)); m.envMapIntensity = 1.3;
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true; scene.add(this.mesh);
  }
  #point(x, y, z, vx, vy, vz, r, life = 6) { if (!this.free.length) return -1; const i = this.free.pop(), dt = 1 / 100; this.x[i] = x; this.y[i] = y; this.z[i] = z; this.ox[i] = x - vx * dt; this.oy[i] = y - vy * dt; this.oz[i] = z - vz * dt; this.r[i] = r; this.life[i] = life; this.next[i] = -1; this.stuck[i] = null; this.live++; if (i >= this.top) this.top = i + 1; return i; }
  #gone(i) { this.life[i] = 0; this.next[i] = -1; this.stuck[i] = null; this.free.push(i); this.live--; }

  // A strand: `n` points leaving p along d, the front ones fastest. `v` metres a second, `r` how thick, `curl` how far it whips sideways.
  strand(p, d, v, n, r, { curl = 1, snap = 0.16, lag = 0.55, dv = null } = {}) {
    const a = Math.random() * 6.283, sx = d.y * Math.cos(a) - d.z * Math.sin(a), sy = d.z * Math.cos(a) * 0.6 - d.x * Math.cos(a), sz = d.x * Math.sin(a) - d.y * Math.sin(a) * 0.6, w = rnd(0.5, 1.6) * curl, ph = rnd(0, 6); let last = -1;
    for (let j = 0; j < n; j++) { const t = n > 1 ? j / (n - 1) : 1, k = v * (1 - lag * (1 - t)), s = Math.sin(ph + t * 4.2) * w, e = 0.12 * v * 0.12, i = this.#point(p.x + d.x * t * 0.02, p.y + d.y * t * 0.02, p.z + d.z * t * 0.02, d.x * k + sx * s + rnd(-e, e) + (dv?.x ?? 0), d.y * k + sy * s + rnd(-e, e) + (dv?.y ?? 0), d.z * k + sz * s + rnd(-e, e) + (dv?.z ?? 0), r * rnd(0.55, 1.3) * (j === n - 1 ? 1.7 : j === 0 ? 1.2 : 0.8)); if (i < 0) return; if (last >= 0) { this.next[last] = i; this.rest[last] = rnd(0.008, 0.03); this.snap[last] = snap * rnd(0.4, 2.2); } last = i; }
  }
  drop(p, vx, vy, vz, r) { this.#point(p.x, p.y, p.z, vx, vy, vz, r); }

  #land(i, f, vx, vy, vz) {
    const s = this.solid, k = f.k, r = this.r[i], speed = Math.hypot(vx, vy, vz), into = Math.abs(k === 0 ? vx : k === 1 ? vy : vz), tu = k === 0 ? vz : vx, tw = k === 1 ? vz : vy, slide = Math.hypot(tu, tw), slant = Math.min(5, speed / Math.max(into, 0.25)), wide = r * (1.5 + 1.1 * Math.sqrt(Math.min(into, 9))), u = k === 0 ? s.z : s.x, w = k === 1 ? s.z : s.y;
    this.x[i] = s.x; this.y[i] = s.y; this.z[i] = s.z; const out = 0.001 * f.up; if (k === 0) this.x[i] += out; else if (k === 1) this.y[i] += out; else this.z[i] += out; this.ox[i] = this.x[i]; this.oy[i] = this.y[i]; this.oz[i] = this.z[i]; this.stuck[i] = f; this.life[i] = Math.min(this.life[i], rnd(0.2, k === 1 ? 0.5 : 1.6));
    const mass = (r / 0.004) ** 0.8; this.surface.add(f, u, w, wide * slant * 0.9, wide, Math.atan2(tw, tu), Math.min(3, 0.75 * mass), 0); this.onLand?.(f, s.x, s.y, s.z, r, speed);
    if (speed > 3.4 && r > 0.0022 && Math.random() < 0.55) for (let n = Math.random() < 0.4 ? 3 : 1; n--;) { const e = speed * rnd(0.12, 0.34), a = Math.random() * 6.283, U = Math.cos(a) * e + tu * 0.35, W = Math.sin(a) * e + tw * 0.35, O = f.up * e * rnd(0.3, 0.9); this.#point(this.x[i], this.y[i], this.z[i], k === 0 ? O : U, k === 1 ? O : W, k === 0 ? U : k === 1 ? W : O, r * rnd(0.22, 0.42)); }
  }
  // Two points of one strand on the same surface: what was between them lies there too.
  #lay(i, j, f) { const k = f.k, u0 = k === 0 ? this.z[i] : this.x[i], w0 = k === 1 ? this.z[i] : this.y[i], u1 = k === 0 ? this.z[j] : this.x[j], w1 = k === 1 ? this.z[j] : this.y[j], l = Math.hypot(u1 - u0, w1 - w0); if (l > 0.004) this.surface.add(f, (u0 + u1) / 2, (w0 + w1) / 2, l / 2, Math.min(0.011, (this.r[i] + this.r[j]) * 0.55 * Math.min(1.4, 0.35 + 0.05 / l)), Math.atan2(w1 - w0, u1 - u0), 1.15, 1); }

  step(dt) {
    if (this.solid.of !== this.solid.range.boxes || this.solid.count !== this.solid.range.boxes.length || this.solid.rev !== this.solid.range.rev) this.solid.build(); if (!this.live) { this.g.instanceCount = 0; return; }
    const n = dt > 0.017 ? 2 : 1, h = dt / n, { x, y, z, ox, oy, oz, r, life, next, rest, snap, stuck, solid } = this, back = (this.was ?? 0.01) || 0.01;
    for (let sub = 0; sub < n; sub++) {
      const k0 = sub ? 1 : h / back; // the frame before was longer or shorter
      for (let i = 0; i < this.top; i++) { if (life[i] <= 0 || stuck[i]) continue; const drag = Math.exp(-h * (0.25 + 0.0022 / Math.max(r[i], 0.0004))), a = x[i], b = y[i], c = z[i]; x[i] += (a - ox[i]) * k0 * drag; y[i] += (b - oy[i]) * k0 * drag - G * h * h; z[i] += (c - oz[i]) * k0 * drag; ox[i] = a; oy[i] = b; oz[i] = c; }
      for (let it = 0; it < 2; it++) for (let i = 0; i < this.top; i++) { const j = next[i]; if (j < 0) continue; if (life[j] <= 0 || life[i] <= 0) { next[i] = -1; continue; } const dx = x[j] - x[i], dy = y[j] - y[i], dz = z[j] - z[i], l = Math.hypot(dx, dy, dz); if (l > snap[i] && !(stuck[i] && stuck[j])) { next[i] = -1; const q = 0.35 * Math.min(r[i], r[j]); r[i] += q; r[j] += q; continue; } if (l <= rest[i]) continue; const wi = stuck[i] ? 0 : 1, wj = stuck[j] ? 0 : 1; if (!wi && !wj) continue; const s = ((l - rest[i]) / l) * (0.035 + 0.05 * Math.min(1, l / snap[i])) / (wi + wj); x[i] += dx * s * wi; y[i] += dy * s * wi; z[i] += dz * s * wi; x[j] -= dx * s * wj; y[j] -= dy * s * wj; z[j] -= dz * s * wj; }
      for (let i = 0; i < this.top; i++) { if (life[i] <= 0) continue; life[i] -= h; if (life[i] <= 0) { this.#gone(i); continue; } if (stuck[i]) { const j = next[i]; if (j >= 0 && stuck[j]) { if (stuck[j] === stuck[i]) this.#lay(i, j, stuck[i]); next[i] = -1; } continue; } const f = solid.hit(ox[i], oy[i], oz[i], x[i], y[i], z[i]); if (f) this.#land(i, f, (x[i] - ox[i]) / h, (y[i] - oy[i]) / h, (z[i] - oz[i]) / h); else if (y[i] < -30) this.#gone(i); }
    }
    this.was = h; while (this.top > 0 && life[this.top - 1] <= 0) this.top--;
    const A = this.at.headAt.array, B = this.at.tailAt.array; let c = 0; for (let i = 0; i < this.top; i++) { if (life[i] <= 0) continue; const j = next[i], o = c * 4; if (j >= 0) { A[o] = x[i]; A[o + 1] = y[i]; A[o + 2] = z[i]; A[o + 3] = r[i]; B[o] = x[j]; B[o + 1] = y[j]; B[o + 2] = z[j]; B[o + 3] = r[j]; c++; } else if (!stuck[i]) { const s = 0.35; A[o] = x[i]; A[o + 1] = y[i]; A[o + 2] = z[i]; A[o + 3] = r[i]; B[o] = x[i] - (x[i] - ox[i]) * s; B[o + 1] = y[i] - (y[i] - oy[i]) * s; B[o + 2] = z[i] - (z[i] - oz[i]) * s; B[o + 3] = r[i] * 0.6; c++; } }
    this.g.instanceCount = c; for (const k of ['headAt', 'tailAt']) { const a = this.at[k]; a.clearUpdateRanges(); a.addUpdateRange(0, c * 4); a.needsUpdate = true; }
  }
  clear() { for (let i = 0; i < this.top; i++) if (this.life[i] > 0) this.#gone(i); this.top = 0; }
  warm(on) { if (on) { this.held = this.g.instanceCount; this.g.instanceCount = Math.max(1, this.held); } else this.g.instanceCount = this.held; }
}
