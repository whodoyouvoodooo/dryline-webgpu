// Smoke with a body: up to six volumes of 9.6 x 6 x 9.6 m that flood round cover, are lit through, and open where shots, blasts and
// people go through them. Ported from the Cinder volume lab (fog.js, fogField.js, fogControl.js and the haze of volume.js, by
// zestybesty on Spawn) to compute shaders and real 3D textures. Fire balls (`kind` 1) are an addition, made from the same parts.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, Break, abs, clamp, cos, dot, exp, float, floor, fract, globalId, int, length, max, min, mix, normalize, rtt, screenCoordinate, sin, smoothstep, texture3D, textureStore, uniform, uniformArray, uv, uvec3, vec2, vec3, vec4 } from 'three/tsl';

export const SLOTS = 6; const NX = 96, NY = 60, NZ = 96, CELL = 0.1, W = 48, H = 30, Z = W * H, L = Z * W, HOLES = 12, BLASTS = 6, BODIES = 6;
const V = (...a) => new THREE.Vector3(...a), V4 = () => new THREE.Vector4(), volume = () => { const t = new THREE.Storage3DTexture(NX, NY, NZ * SLOTS); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.generateMipmaps = false; return t; };
const solidMap = (data, w, h, d, format, wrap) => { const t = new THREE.Data3DTexture(data, w, h, d); t.format = format; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = wrap; t.unpackAlignment = 1; t.needsUpdate = true; return t; };

// Four smooth noises at once (one read), and round billows at two sizes.
let seed = 99244; const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const folds4 = solidMap(Uint8Array.from({ length: 32 ** 3 * 4 }, () => rand() * 256), 32, 32, 32, THREE.RGBAFormat, THREE.RepeatWrapping);
const billow = new Uint8Array(48 ** 3 * 2);
for (const [n, c] of [[5, 0], [10, 1]]) {
  const pts = Float32Array.from({ length: n * n * n * 3 }, () => 0.07 + rand() * 0.86);
  for (let z = 0; z < 48; z++) for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
    const a = (x * n) / 48, b = (y * n) / 48, d = (z * n) / 48, X = Math.floor(a), Y = Math.floor(b), Q = Math.floor(d); let r = 2;
    for (let k = Q - 1; k <= Q + 1; k++) for (let j = Y - 1; j <= Y + 1; j++) for (let i = X - 1; i <= X + 1; i++) { const p = 3 * (((i + n) % n) + n * (((j + n) % n) + n * ((k + n) % n))), u = i - a + pts[p], v = j - b + pts[p + 1], w = k - d + pts[p + 2]; r = Math.min(r, u * u + v * v + w * w); }
    billow[2 * (x + 48 * (y + 48 * z)) + c] = Math.max(0, 255 - 253 * Math.sqrt(r));
  }
}
const cells = solidMap(billow, 48, 48, 48, THREE.RGFormat, THREE.RepeatWrapping);
const folds = (p) => { const i = floor(p), f = p.sub(i); return texture3D(folds4, i.add(f.mul(f).mul(vec3(3).sub(f.mul(2)))).add(0.5).div(32)).level(0).sub(0.5); };
const banks = (p) => texture3D(cells, p).level(0).xy;

const mass = volume(), lit = volume(), access = new Uint8Array(L * SLOTS * 2), way = solidMap(access, W, H, W * SLOTS, THREE.RGFormat, THREE.ClampToEdgeWrapping);
const at = (map, g, slot) => texture3D(map, vec3(g.xy.div(vec2(NX, NY)), clamp(g.z, 0.5, NZ - 0.5).add(slot.mul(NZ)).div(NZ * SLOTS))).level(0);

// How far smoke has to travel to each cell, going round what is solid, and whether the sun gets there.
// It is done in parts, one a frame, so that a blast does not hold up the picture.
function* spread(slot, cx, cy, cz, range) {
  const cell = 0.2, solid = new Uint8Array(L), d = new Uint16Array(L).fill(65535), idx = (x, y, z) => x + W * y + Z * z, ox = cx - 4.8, oz = cz - 4.8, r = 0.05;
  for (const b of range.boxes) {
    const x0 = Math.max(0, Math.floor((b.min[0] - r - ox) / cell)), x1 = Math.min(W, Math.ceil((b.max[0] + r - ox) / cell)), y0 = Math.max(0, Math.floor((b.min[1] - cy) / cell)), y1 = Math.min(H, Math.ceil((b.max[1] - cy) / cell)), z0 = Math.max(0, Math.floor((b.min[2] - r - oz) / cell)), z1 = Math.min(W, Math.ceil((b.max[2] + r - oz) / cell));
    for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) solid[idx(x, y, z)] = 1;
  }
  const bins = Array.from({ length: 244 }, () => []), moves = [];
  for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const n = x * x + y * y + z * z; if (n && n < 3) moves.push([x, W * y, Z * z, Math.round(Math.sqrt((x * x + z * z) * 100 + y * y * 158))]); }
  for (let lift = 4; lift < 24 && !bins[6].length; lift += 3) for (let z = 23; z <= 24; z++) for (let x = 23; x <= 24; x++) { const i = idx(x, lift, z); if (!solid[i]) { d[i] = 6; bins[6].push(i); } }
  for (let k = 0; k < bins.length; k++) { if (k === 110 || k === 180) yield; for (const i of bins[k]) {
    if (d[i] !== k) continue; const x = i % W, y = Math.floor(i / W) % H, z = Math.floor(i / Z); if (!x || x === W - 1 || y === H - 1 || !z || z === W - 1) continue;
    for (const [dx, dy, dz, cost] of moves) { const next = i + dx + dy + dz, val = k + cost; if ((!y && dy < 0) || val >= 244 || d[next] <= val || solid[next] || solid[i + dx] || solid[i + dy] || solid[i + dz]) continue; d[next] = val; bins[val].push(next); }
  } }
  yield;
  const n = 13, sun = new Float32Array(n * 9 * n), p = V(); for (let z = 0; z < n; z++) { if (z === 7) yield; for (let y = 0; y < 9; y++) for (let x = 0; x < n; x++) sun[x + n * (y + 9 * z)] = range.cast(p.set(ox + x * 0.8, cy + 0.05 + y * 0.75, oz + z * 0.8), range.dir, 60) ? 0 : 1; } yield;
  for (let z = 0, o = slot * L * 2; z < W; z++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, o += 2) {
    const a = x / 4, b = y / 3.75, c = z / 4, X = a | 0, Y = b | 0, Q = c | 0, u = a - X, v = b - Y, w = c - Q, i = X + n * (Y + 9 * Q), mixed = (j) => (sun[j] * (1 - u) + sun[j + 1] * u) * (1 - v) + (sun[j + n] * (1 - u) + sun[j + n + 1] * u) * v;
    access[o] = Math.min(255, d[idx(x, y, z)]); access[o + 1] = 255 * (mixed(i) * (1 - w) + mixed(i + n * 9) * w);
  }
  way.needsUpdate = true;
}

const four = (n) => uniformArray(Array.from({ length: n }, V4), 'vec4');
class Clouds {
  constructor() {
    this.list = []; this.holes = []; this.bursts = []; this.bodies = []; this.t = 0; this.used = new Set();
    // What the compute passes are told about the one volume they work on.
    const u = this.u = { slot: uniform(0), root: uniform(V4()), clock: uniform(V4()), shape: uniform(V4()), sun: uniform(V(0.5, 0.6, 0.6)), nh: uniform(0, 'int'), nb: uniform(0, 'int'), nm: uniform(0, 'int'), ha: four(HOLES), hb: four(HOLES), ba: four(BLASTS), bb: four(BLASTS), bodies: four(BODIES) };
    this.make = this.#make(u).compute([NX / 4, NY / 4, NZ / 4], [4, 4, 4]); this.light = this.#light(u).compute([NX / 4, NY / 4, NZ / 4], [4, 4, 4]);
    // And what the view is told about all of them, nearest first: corner and slot; wind, rise, kind.
    this.v = { count: uniform(0, 'int'), box: four(SLOTS), air: four(SLOTS), eye: uniform(V()), turn: uniform(new THREE.Matrix4()), lens: uniform(new THREE.Matrix4()), on: uniform(0), stride: uniform(0.105) };
  }

  // Density, glow from inside, heat, and how the billows lie.
  #make(u) {
    return Fn(() => {
      const id = globalId, g = vec3(id).add(0.5), out = vec4(0).toVar(), there = texture3D(way, vec3(g.xy.div(vec2(NX, NY)), clamp(g.z.mul(0.5), 0.5, W - 0.5).add(u.slot.mul(W)).div(W * SLOTS))).level(0), far = there.x.mul(5.1).toVar(), age = u.clock.x, size = u.shape.x, grow = float(1).sub(exp(age.mul(-3.05))), front = size.mul(grow).toVar(), kind = u.root.w;
      If(kind.greaterThan(-0.5).and(far.lessThan(4.95)).and(far.lessThan(front.add(1.08)).or(kind.greaterThan(0.5))), () => {
        const r = g.mul(CELL).sub(vec3(4.8, 0, 4.8)).toVar(), world = r.add(u.root.xyz).toVar(), time = u.clock.y, sway = vec3(sin(r.y.mul(2.1).add(time.mul(0.47))).mul(0.22), sin(r.x.mul(2.9).add(time.mul(0.68))).mul(0.14), cos(r.x.mul(1.7).add(time.mul(0.51))).mul(0.21));
        const q = r.sub(vec3(u.clock.z.mul(0.26), time.mul(0.36).add(grow.mul(0.5)).add(u.shape.y), 0)).add(sway).toVar(), rolls = folds(q.mul(0.91).add(1.2)).toVar(), turb = folds(q.mul(2.23).add(rolls.xyz.mul(1.8)).add(vec3(0.14, -0.21, 0.17).mul(time))).toVar();
        const cell = banks(q.add(rolls.xyz.mul(0.56)).add(turb.yzx.mul(0.22)).mul(0.133).add(vec3(0.45, 0.28, 0.6))), curl = banks(q.zxy.add(turb.xyz.mul(0.36)).add(rolls.xyz.mul(0.21)).mul(0.41).add(time.mul(0.008)));
        const weather = cell.x.sub(0.44).mul(1.43).add(cell.y.sub(0.44).mul(0.72)).add(curl.x.sub(0.44).mul(0.38)).add(curl.y.sub(0.44).mul(0.19)).add(rolls.w.mul(0.87)).add(turb.w.mul(0.47)).toVar(), thick = float(0).toVar(), glow = float(0).toVar(), carve = float(1).toVar(), hot = float(0).toVar();
        If(kind.lessThan(0.5), () => {
          const shape = front.sub(far).add(weather.mul(min(1, front.mul(0.78)))); thick.assign(smoothstep(-0.38, 0.63, shape.sub(u.shape.z)).mul(weather.mul(0.35).add(0.88)).mul(smoothstep(0, 0.18, age)).mul(float(1).sub(smoothstep(4.14, 4.69, far))));
        }).Else(() => { // a ball that climbs, the stem it draws up after it, and dust running out along the floor
          const lift = u.shape.y, R = size.mul(float(1).sub(exp(age.mul(-9))).add(float(1).sub(exp(age.mul(-0.7))).mul(0.35))), c = r.sub(vec3(u.clock.z.mul(0.2), size.mul(0.42).add(lift), 0)), flat = length(r.xz), run = size.mul(1.55).mul(float(1).sub(exp(age.mul(-4.4)))), high = size.mul(0.2).add(run.mul(0.1));
          const ball = R.sub(length(c.mul(vec3(1, 1.12, 1)))), stem = min(size.mul(0.33).add(r.y.mul(0.09)).sub(flat), size.mul(0.42).add(lift).sub(r.y)), dust = min(run.sub(flat), high.sub(r.y.mul(1.25))).mul(1.15).sub(kind.greaterThan(1.5).select(float(9), float(0))), rough = weather.mul(min(1, R)).mul(size.mul(0.42)), shape = max(ball, max(stem.mul(0.8), dust)).add(rough).sub(u.shape.z).toVar();
          thick.assign(smoothstep(-0.16, 0.34, shape).mul(weather.mul(0.45).add(1)).mul(smoothstep(0, 0.035, age)).mul(float(1).sub(smoothstep(4.3, 4.9, far))).mul(mix(float(0.55), float(1.25), smoothstep(-0.2, 0.3, ball.add(rough)))));
          hot.assign(clamp(exp(age.mul(-1.9)).mul(2.3).add(weather.mul(0.95)).add(turb.y.mul(0.5)).sub(age.mul(0.42)).sub(0.2), 0, 2.4).mul(smoothstep(-0.12, 0.5, ball.add(rough))));
        });
        Loop({ start: int(0), end: u.nh, type: 'int' }, ({ i }) => {
          const a = u.ha.element(i), b = u.hb.element(i), off = world.sub(a.xyz), d = length(off.sub(b.xyz.mul(max(dot(off, b.xyz), 0)))), old = a.w, wide = b.w.mul(smoothstep(0, 0.1, old).mul(0.46).add(0.54)).mul(float(1).sub(smoothstep(0.24, 1.48, old)));
          const sd = d.sub(wide.mul(turb.y.mul(0.24).add(rolls.x.mul(0.26)).add(1))), fade = float(1).sub(smoothstep(0.91, 1.48, old)), ring = float(1).sub(smoothstep(0, 0.19, abs(sd.sub(0.065)))); carve.assign(min(carve, mix(float(1), smoothstep(-0.13, 0.08, sd), fade))); thick.addAssign(ring.mul(fade).mul(0.27).mul(smoothstep(0.02, 0.2, thick))); glow.addAssign(ring.mul(fade).mul(0.2));
        });
        Loop({ start: int(0), end: u.nb, type: 'int' }, ({ i }) => {
          const b = u.ba.element(i), old = b.w, off = world.sub(b.xyz), push = u.bb.element(i).x.sqrt().mul(3.69).mul(float(1).sub(exp(old.mul(-9)))).mul(float(1).sub(smoothstep(0.54, 3.4, old))), sd = length(off).sub(push.mul(rolls.x.mul(0.19).add(turb.z.mul(0.11)).add(1))), fade = float(1).sub(smoothstep(1.9, 3.4, old));
          carve.assign(min(carve, mix(float(1), smoothstep(-0.45, 0.12, sd), fade))); glow.addAssign(fade.mul(float(1).sub(smoothstep(0, 0.54, abs(sd)))).mul(0.3)); glow.addAssign(exp(old.mul(-3.5)).mul(6).div(dot(off, off).mul(0.36).add(1)));
        });
        Loop({ start: int(0), end: u.nm, type: 'int' }, ({ i }) => { const m = u.bodies.element(i), off = world.sub(m.xyz).toVar(); off.y.subAssign(clamp(off.y, -0.61, 0.58)); carve.assign(min(carve, smoothstep(m.w.sub(0.12), m.w.add(0.18), length(off).add(rolls.y.mul(0.07))))); });
        out.assign(vec4(thick.mul(carve).mul(u.shape.w), glow, hot, weather));
      });
      textureStore(mass, uvec3(id.x, id.y, id.z.add(u.slot.toUint().mul(NZ))), out);
    })();
  }

  // The light that gets through to each cell: sun, sky, floor and fire. Colour, and the density beside it.
  #light(u) {
    return Fn(() => {
      const id = globalId, g = vec3(id).add(0.5).toVar(), out = vec4(0).toVar(), m = at(mass, g, u.slot).toVar();
      If(m.x.greaterThan(0.0001), () => {
        const shade = float(0).toVar(), dim = float(0).toVar(), sky = float(0).toVar(), h = float(0).toVar(), step = float(1.16).toVar(), look = (d) => at(mass, g.add(vec3(...d).mul(h)), u.slot).x.mul(step);
        Loop(8, () => { h.addAssign(step); const s = g.add(u.sun.mul(h)); shade.addAssign(at(mass, s, u.slot).x.mul(step).mul(smoothstep(-1, 0, min(min(s.x, s.z), min(float(NX).sub(s.x), min(float(NY).sub(s.y), float(NZ).sub(s.z))))))); dim.addAssign(look([-0.18, 0.63, -0.76])); sky.addAssign(look([0.35, 0.92, 0.17])); step.mulAssign(1.3); });
        const open = texture3D(way, vec3(g.xy.div(vec2(NX, NY)), clamp(g.z.mul(0.5), 0.5, W - 0.5).add(u.slot.mul(W)).div(W * SLOTS))).level(0).y, fire = u.root.w.greaterThan(0.5).select(float(1), float(0)), sun = exp(shade.mul(-0.38)).add(exp(shade.mul(-0.1)).mul(0.16)).mul(open), up = exp(sky.mul(-0.131).sub(dim.mul(0.11))), low = smoothstep(-0.34, 1.2, g.y.mul(CELL)).mul(0.62).add(0.38);
        const white = vec3(0.1, 0.108, 0.122).add(vec3(0.36, 0.4, 0.46).mul(up)).add(vec3(1.12, 0.98, 0.8).mul(sun)), soot = vec3(0.021, 0.02, 0.02).add(vec3(0.062, 0.063, 0.067).mul(up)).add(vec3(0.21, 0.178, 0.142).mul(sun)), dust = white.mul(vec3(0.46, 0.41, 0.35)), smoke = mix(white, mix(dust, soot, smoothstep(0.25, 1.1, g.y.mul(CELL).add(m.w.mul(0.5)))), fire);
        const T = m.z, flame = vec3(1, 0.036, 0.002).add(vec3(0.15, 0.292, 0.022).mul(smoothstep(0.22, 0.94, T))).add(vec3(0, 0.59, 0.43).mul(smoothstep(0.9, 2.1, T))).mul(T.mul(T).mul(smoothstep(0.3, 1.9, T).mul(9).add(2.4))), d = g.mul(CELL).sub(vec3(4.8, u.shape.y.add(u.shape.x.mul(0.42)), 4.8)), within = vec3(1, 0.3, 0.075).mul(u.clock.w).div(dot(d, d).mul(0.9).add(0.7));
        out.assign(vec4(smoke.mul(m.w.mul(0.37).add(1)).mul(low).add(vec3(0.2, 0.21, 0.22).mul(min(m.y, 0.6))).add(vec3(1, 0.4, 0.14).mul(max(0, m.y.sub(0.6)))).add(flame).add(within), m.x));
      });
      textureStore(lit, uvec3(id.x, id.y, id.z.add(u.slot.toUint().mul(NZ))), out);
    })();
  }

  // The march through all of them, at half size. rgb: light on the way to the eye; a: how much of what is behind still shows.
  view(viewZ) {
    const v = this.v, sun = this.u.sun;
    const node = Fn(() => {
      const beam = float(1).toVar(), rgb = vec3(0).toVar(), shadow = float(1).toVar();
      const ndc = vec2(uv().x.mul(2).sub(1), float(1).sub(uv().y.mul(2))), e = v.lens.mul(vec4(ndc, 0.5, 1)), eyeRay = normalize(e.xyz.div(e.w)), ray = normalize(v.turn.mul(vec4(eyeRay, 0)).xyz).toVar(), inv = vec3(1).div(ray.add(vec3(1e-6))).toVar(), wall = viewZ.div(eyeRay.z.negate()).toVar(), jitter = fract(fract(dot(floor(screenCoordinate.xy), vec2(0.06711, 0.00584))).mul(52.982));
      const span = (o, i) => { const a = o.negate().mul(i), b = vec3(9.6, 6, 9.6).sub(o).mul(i), n = min(a, b), f = max(a, b); return [max(0, max(n.x, max(n.y, n.z))), min(f.x, min(f.y, f.z))]; }, hit = v.eye.add(ray.mul(wall)).toVar(), sunInv = vec3(1).div(sun);
      Loop({ start: int(0), end: v.count, type: 'int', name: 'nth' }, ({ nth }) => { // a name of its own: the loops inside are all called i
        const box = v.box.element(nth), air = v.air.element(nth), o = v.eye.sub(box.xyz).toVar(), [t0, t1] = span(o, inv), end = min(t1, wall).toVar(), stride = v.stride.add(t0.mul(0.0035)).toVar(), t = t0.add(stride.mul(jitter)).toVar(), flow = vec3(air.x.mul(0.26), air.y, 0);
        If(end.greaterThan(t0).and(beam.greaterThan(0.012)), () => {
          Loop(130, () => {
            If(t.greaterThanEqual(end).or(beam.lessThan(0.012)), () => { Break(); });
            const p = o.add(ray.mul(t)).toVar(), m = at(lit, p.div(CELL), box.w);
            If(m.w.greaterThan(0.001), () => {
              const w = p.sub(flow).toVar(), small = folds(w.mul(6.86)).toVar(), fold = small.add(folds(w.mul(15.4).add(small.xyz.mul(1.3))).mul(0.49)).toVar(), s = at(lit, p.div(CELL).add(fold.xyz.mul(1.54)), box.w), a = float(1).sub(exp(max(0, s.w.mul(fold.w.mul(1.19).add(1))).mul(-3.92).mul(stride)));
              rgb.addAssign(s.rgb.mul(fold.x.mul(0.37).add(1)).mul(a).mul(beam)); beam.mulAssign(float(1).sub(a)); t.addAssign(stride);
            }).Else(() => { t.addAssign(stride.mul(1.6)); });
          });
        });
        // Its shadow on the floor and the walls.
        If(wall.lessThan(60), () => { const h = hit.sub(box.xyz).toVar(), [s0, s1] = span(h, sunInv); If(s1.greaterThan(s0), () => { const step = min(s1.sub(s0), 9).div(9), sum = float(0).toVar(); Loop(9, ({ i: k }) => { sum.addAssign(at(lit, h.add(sun.mul(s0.add(step.mul(float(k).add(jitter))))).div(CELL), box.w).w); }); shadow.mulAssign(exp(sum.mul(step).mul(-2.6)).mul(0.62).add(0.38)); }); });
      });
      return vec4(rgb, max(0, beam.sub(0.012)).div(0.988).mul(shadow));
    })();
    this.pass = rtt(node, null, null, { resolutionScale: 0.5, autoUpdate: false, depthBuffer: false }); return this.pass;
  }

  // kind 0: a smoke grenade; 1: a blast. Returns what the caller can ask for its age.
  add(p, { kind = 0, size = kind ? 2.2 : 3.84, life = kind ? 6.5 : 14, dense = 1 } = {}) {
    if (!this.range) return null; let slot = 0; while (this.used.has(slot)) slot++; if (slot >= SLOTS) { const old = this.list.reduce((a, b) => (b.life - b.age < a.life - a.age ? b : a)); this.drop(old); slot = old.slot; }
    const c = { slot, kind, size, life, dense, p: [p[0], Math.max(0.02, p[1] ?? 0.02), p[2]], age: 0, flow: 0, wind: 0, rise: 0, stale: 9, seed: Math.random() * 20 }; this.used.add(slot); c.job = spread(slot, c.p[0], c.p[1], c.p[2], this.range); this.list.push(c); return c;
  }
  drop(c) { const i = this.list.indexOf(c); if (i >= 0) { this.list.splice(i, 1); this.used.delete(c.slot); } }
  clear() { this.list.length = 0; this.used.clear(); this.holes.length = this.bursts.length = 0; }

  // A round opens a channel through every cloud on its way.
  pierce(from, dir, wide = 0.43) { if (!this.list.some((c) => { const x = c.p[0] - from.x, y = c.p[1] + 1.35 - from.y, z = c.p[2] - from.z, t = Math.max(0, x * dir.x + y * dir.y + z * dir.z); return Math.hypot(x - dir.x * t, y - dir.y * t, z - dir.z * t) < 4.9; })) return; if (this.holes.length >= HOLES) this.holes.shift(); this.holes.push({ p: from.clone(), d: dir.clone(), born: this.t, wide }); }
  blast(p, power = 1) { if (this.bursts.length >= BLASTS) this.bursts.shift(); this.bursts.push({ p: p.clone(), born: this.t, power }); }
  // Is this sight line down a fresh channel?
  opened(a, b) { return this.holes.some((h) => { const old = this.t - h.born; if (old > 0.75) return false; const gap = (q) => { const x = q[0] - h.p.x, y = q[1] - h.p.y, z = q[2] - h.p.z, t = Math.max(0, x * h.d.x + y * h.d.y + z * h.d.z); return Math.hypot(x - h.d.x * t, y - h.d.y * t, z - h.d.z * t); }; return gap(a) < 0.5 && gap(b) < 0.7; }); }

  step(dt, bodies = []) {
    this.t += dt; this.bodies = bodies; this.holes = this.holes.filter((h) => this.t - h.born < 1.48); this.bursts = this.bursts.filter((b) => this.t - b.born < 3.4);
    for (const c of [...this.list]) { if (c.job) { if (c.job.next().done) c.job = null; else continue; } c.age += dt; c.stale += dt; c.flow += dt; c.wind += dt * 0.35; c.rise = c.kind ? c.size * 1.05 * (1 - Math.exp(-0.62 * c.age)) : 0; if (c.age > c.life) this.drop(c); }
  }

  // Once a frame, before the scene: one or two volumes are worked out anew, the most out of date first.
  draw(renderer, camera) {
    const v = this.v, u = this.u, list = this.list.filter((c) => !c.job), n = list.length; v.count.value = n; v.on.value = n ? 1 : 0; if (this.pass) this.pass.autoUpdate = n > 0; if (!n) return; if (this.range) u.sun.value.copy(this.range.dir);
    camera.updateMatrixWorld(); v.eye.value.setFromMatrixPosition(camera.matrixWorld); v.turn.value.copy(camera.matrixWorld); v.lens.value.copy(camera.projectionMatrixInverse); const eye = v.eye.value;
    const near = [...list].sort((a, b) => Math.hypot(a.p[0] - eye.x, a.p[2] - eye.z) - Math.hypot(b.p[0] - eye.x, b.p[2] - eye.z));
    near.forEach((c, i) => { v.box.array[i].set(c.p[0] - 4.8, c.p[1], c.p[2] - 4.8, c.slot); v.air.array[i].set(c.wind, c.flow * 0.36 + c.rise, 0, c.kind); });
    const due = [...list].sort((a, b) => b.stale * (b.age < 1.2 || b.kind ? 3 : 1) - a.stale * (a.age < 1.2 || a.kind ? 3 : 1)).filter((c, i) => i < 1 || c.stale > 1);
    for (const c of due) {
      c.stale = 0; const wane = Math.max(0, (c.age - c.life * (c.kind ? 0.3 : 0.72)) / (c.life * (c.kind ? 0.7 : 0.28))); u.slot.value = c.slot; u.root.value.set(...c.p, c.kind); u.clock.value.set(c.age, c.flow + c.seed, c.wind, c.kind ? 5.5 * c.size * Math.exp(-c.age * 2.3) : 0); u.shape.value.set(c.size, c.rise, wane * (c.kind ? 1.7 : 3.4), c.dense * (1 - wane) ** 0.6);
      const holes = this.holes, bursts = this.bursts.filter((b) => !c.kind || b.born > this.t - c.age + 0.05); u.nh.value = holes.length; u.nb.value = bursts.length; u.nm.value = Math.min(BODIES, this.bodies.length);
      holes.forEach((h, i) => { u.ha.array[i].set(h.p.x, h.p.y, h.p.z, this.t - h.born); u.hb.array[i].set(h.d.x, h.d.y, h.d.z, h.wide); }); bursts.forEach((b, i) => { u.ba.array[i].set(b.p.x, b.p.y, b.p.z, this.t - b.born); u.bb.array[i].x = b.power; }); this.bodies.slice(0, BODIES).forEach((b, i) => u.bodies.array[i].set(b[0], b[1], b[2], 0.34));
      renderer.compute(this.make); renderer.compute(this.light);
    }
  }
}
export const clouds = new Clouds();
