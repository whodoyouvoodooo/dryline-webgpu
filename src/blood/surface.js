// Where blood lies. Every wall and floor that gets some is given pages of 1.6 x 1.6 m out of one big picture that holds how thick
// it is, wet and dried, to 3 mm. Splats, strands and prints only ever add to that thickness; the graphics card then lets it creep
// outwards, run down walls, dry from the thin edges in, and be dragged by whatever slides through it. Its colour is nothing but the
// thickness: a film lets amber through, more of it only red, a clot nothing at all.
import * as THREE from 'three/webgpu';
import { Fn, If, abs, attribute, cameraViewMatrix, clamp, cos, dot, exp, float, floor, fract, int, ivec2, length, max, min, mix, mod, mrt, normalize, positionWorld, sin, smoothstep, step, texture, textureLoad, uniform, uniformArray, uv, varying, vec2, vec3, vec4, Loop, positionGeometry } from 'three/tsl';
import { noise } from '../noise.js';

export const PAGE = 1.6; const PX = 512, SIDE = 8, SLOTS = SIDE * SIDE, ATLAS = PX * SIDE, STAMPS = 3000, BRUSHES = 24, FLOWS = 12, T = PAGE / PX;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), four = (n) => uniformArray(Array.from({ length: n }, () => new THREE.Vector4()), 'vec4');
// The two directions along a surface that faces along axis k; for walls the second is up.
const U = [[0, 0, 1], [1, 0, 0], [1, 0, 0]], W = [[0, 1, 0], [0, 0, 1], [0, 1, 0]], IU = [2, 0, 0], IW = [1, 2, 1];
const quad = (attrs, n) => { const g = new THREE.InstancedBufferGeometry(), o = {}; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const k of attrs) { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); o[k] = a; } g.instanceCount = 0; return { g, o }; };
const custom = (m, src, dst) => { m.transparent = true; m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = src; m.blendDst = dst; m.blendSrcAlpha = src; m.blendDstAlpha = dst; m.depthWrite = false; return m; };
const onSheet = (p) => vec4(p.x.mul(2 / ATLAS).sub(1), float(1).sub(p.y.mul(2 / ATLAS)), 0, 1); // texels to where the card draws them

export class Surface {
  constructor(renderer, scene) {
    const rt = () => { const t = new THREE.RenderTarget(ATLAS, ATLAS, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); t.texture.colorSpace = THREE.NoColorSpace; return t; };
    this.r = renderer; this.a = rt(); this.b = rt(); this.pages = new Map(); this.list = []; this.free = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i); this.clock = 0; this.n = 0; this.cam = new THREE.OrthographicCamera(); this.hot = 0; this.fresh = [];
    this.brush = { at: four(BRUSHES), way: four(BRUSHES), n: uniform(0, 'int') }; this.dt = uniform(1); this.dry = uniform(0); this.reach = uniform(1);
    this.#stamps(); this.#flow(); this.#show(scene); this.#clear();
  }
  #clear() { const r = this.r, old = r.getRenderTarget(), c = new THREE.Color(), a = r.getClearAlpha(); r.getClearColor(c); r.setClearColor(0, 0); for (const t of [this.a, this.b]) { r.setRenderTarget(t); r.clear(true, false, false); } r.setRenderTarget(old); r.setClearColor(c, a); }

  // One page of a surface; made when it is first needed. `s`: { k: axis, c: where on it, up: which way it faces, id, lo, hi: its extent }
  page(s, i, j) {
    const key = `${s.id}|${i}|${j}`; let p = this.pages.get(key); if (p) return p; const u0 = i * PAGE, w0 = j * PAGE, clip = [Math.max(u0, s.lo[0]), Math.max(w0, s.lo[1]), Math.min(u0 + PAGE, s.hi[0]), Math.min(w0 + PAGE, s.hi[1])]; if (clip[2] - clip[0] < 0.004 || clip[3] - clip[1] < 0.004) return null;
    if (!this.free.length) this.#drop(this.list.reduce((a, b) => (a.used < b.used ? a : b)));
    p = { key, s, i, j, u0, w0, clip, slot: this.free.pop(), used: this.clock, wet: -9, due: 0, near: false }; this.pages.set(key, p); this.list.push(p); this.fresh.push(p.slot); this.dirty = true; return p;
  }
  #drop(p) { this.pages.delete(p.key); this.list.splice(this.list.indexOf(p), 1); this.free.push(p.slot); this.dirty = true; }
  clear() { for (const p of [...this.list]) this.#drop(p); this.n = 0; this.#clear(); this.fresh.length = 0; }
  // Everything that lay on a surface that is no more (something was broken).
  forget(id) { for (const p of this.list.filter((q) => q.s.id === id)) this.#drop(p); }

  // Adds blood: `u`, `w` along the surface; `l`, `b` half length and half width in metres; `a` its angle; `thick`: 1 is a full red.
  // kind 0 splat, 1 strand, 2 sole, 3 soft, feeding a pool, 4 fine spatter.
  add(s, u, w, l, b, a, thick, kind = 0, seed = Math.random() * 64) {
    const e = kind === 1 ? l + b * 2 : Math.max(l, b) * 1.7, x = Math.abs(Math.cos(a)), y = Math.abs(Math.sin(a)), eu = kind === 1 ? l * x + b * 3 : e, ew = kind === 1 ? l * y + b * 3 : e, o = this.st.o; if (kind !== 4) this.lies?.(s, u, w, Math.max(l, b), thick);
    for (let j = Math.floor((w - ew) / PAGE); j <= Math.floor((w + ew) / PAGE); j++) for (let i = Math.floor((u - eu) / PAGE); i <= Math.floor((u + eu) / PAGE); i++) {
      if (this.n >= STAMPS) return; const p = this.page(s, i, j); if (!p) continue; p.used = p.wet = this.clock; if (kind === 3 || thick > 0.9) p.near = true;
      const n = this.n++, X = (p.slot % SIDE) * PX, Y = Math.floor(p.slot / SIDE) * PX; o.a.array.set([X + (u - p.u0) / T, Y + (w - p.w0) / T, l / T, b / T], n * 4); o.b.array.set([Math.cos(a), Math.sin(a), thick, seed], n * 4); o.c.array.set([X, Y, kind, 0], n * 4);
    }
  }
  // Something sliding: at P, by D since the last frame, with a width of r. `hard`: how much of it is wiped along, 0 to 1.
  drag(P, D, r, hard) { const b = this.brush, n = b.n.value; if (n >= BRUSHES) return; b.at.array[n].set(P.x, P.y, P.z, r); b.way.array[n].set(D.x, D.y, D.z, hard); b.n.value = n + 1; for (const p of this.list) { const s = p.s, q = [P.x, P.y, P.z]; if (Math.abs(q[s.k] - s.c) < r && q[IU[s.k]] > p.clip[0] - r && q[IU[s.k]] < p.clip[2] + r && q[IW[s.k]] > p.clip[1] - r && q[IW[s.k]] < p.clip[3] + r) p.wet = Math.max(p.wet, this.clock - 3); } }

  #stamps() {
    const { g, o } = quad(['a', 'b', 'c'], STAMPS), a = attribute('a', 'vec4'), b = attribute('b', 'vec4'), c = attribute('c', 'vec4'), m = custom(new THREE.NodeMaterial(), THREE.OneFactor, THREE.OneFactor); m.depthTest = false; m.side = THREE.DoubleSide;
    const line = step(0.5, c.z).mul(step(c.z, 1.5)), ext = mix(vec2(max(a.z, a.w).mul(1.7)), vec2(a.z.add(a.w.mul(3)), a.w.mul(3)), line).add(1.5), q = positionGeometry.xy.mul(2).sub(1).mul(ext), at = a.xy.add(vec2(q.x.mul(b.x).sub(q.y.mul(b.y)), q.x.mul(b.y).add(q.y.mul(b.x))));
    m.vertexNode = onSheet(at); const L = varying(q), S = varying(at), A = varying(a), B = varying(b), C = varying(c);
    m.fragmentNode = Fn(() => {
      const page = S.sub(C.xy), out = float(0).toVar(), kind = C.z, thick = B.z, seed = B.w; page.x.lessThan(0).or(page.y.lessThan(0)).or(page.x.greaterThan(PX)).or(page.y.greaterThan(PX)).discard();
      If(kind.lessThan(0.5), () => { // a drop that burst: a lumpy blot, spines where it flew fastest, and a thicker rim
        const p = L.div(A.zw), r = length(p).max(1e-4), d = p.div(r), lump = noise(vec3(d.mul(1.3), seed)).mul(0.42).add(noise(vec3(d.mul(4.2), seed.add(9))).mul(0.3)), rim = r.sub(lump.mul(smoothstep(0.1, 0.9, r)));
        const spine = smoothstep(0.52, 0.9, noise(vec3(d.mul(9), seed.add(3))).add(0.42)).mul(smoothstep(1.62, 0.7, r)), body = smoothstep(0.98, 0.8, rim.sub(spine.mul(0.45))), specks = smoothstep(0.5, 0.62, noise(vec3(L.mul(0.33), seed))).mul(smoothstep(1.65, 0.9, r)).mul(step(6, A.w));
        out.assign(body.mul(mix(float(0.72), float(1.25), smoothstep(0.45, 0.85, rim))).add(specks.mul(0.5)).mul(thick)); })
      .ElseIf(kind.lessThan(1.5), () => { // a strand that came to rest: beads on a hair
        const x = L.x.div(A.w.max(1)), wave = noise(vec3(L.x.mul(0.045), seed, 2)).mul(A.w).mul(1.3), beads = noise(vec3(x.mul(0.21), seed, 7)).mul(0.5).add(0.5), w = A.w.mul(mix(float(0.22), float(1.5), beads.mul(beads))).max(0.55), off = max(abs(L.x).sub(A.z), 0), d = length(vec2(off, L.y.sub(wave)));
        out.assign(smoothstep(w.add(0.7), w.mul(0.45), d).mul(thick).mul(beads.mul(1.2).add(0.25))); })
      .ElseIf(kind.lessThan(2.5), () => { // a boot: the toe is towards +x, a waist, a heel, and bars across
        const p = L.div(A.zw), x = p.x, wide = mix(float(0.66), float(0.98), smoothstep(-0.15, 0.45, x)).mul(sin(clamp(x.add(1).mul(0.5), 0.01, 0.99).mul(3.1416)).pow(0.33)).sub(smoothstep(0.35, 0, abs(x.add(0.22))).mul(0.2)), sole = smoothstep(wide.add(0.05), wide.sub(0.09), abs(p.y)).mul(step(abs(x), 1)), arch = smoothstep(0.02, 0.1, abs(x.add(0.22))), bars = smoothstep(0.32, 0.46, abs(fract(x.mul(5.5).add(abs(p.y).mul(0.5))).sub(0.5)).mul(2)), worn = smoothstep(-0.5, 0.25, noise(vec3(L.mul(0.12), seed)).add(noise(vec3(L.mul(0.5), seed)).mul(0.6)));
        out.assign(sole.mul(arch).mul(bars).mul(worn).mul(thick)); })
      .ElseIf(kind.lessThan(3.5), () => { const p = L.div(A.zw); out.assign(exp(dot(p, p).mul(-3.2)).mul(thick)); })
      .Else(() => { // hundreds of specks in one go
        const p = L.div(A.zw), r = length(p), cell = float(11), g = L.div(cell), i = floor(g), f = fract(g).sub(0.5), h = fract(sin(vec3(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)), dot(i, vec2(419.2, 371.9))).add(seed)).mul(43758.5453)), big = h.z.mul(h.z).mul(h.z).mul(3.4).add(0.6), d = length(f.sub(h.xy.sub(0.5).mul(0.62)).mul(cell)), there = step(r.mul(r.mul(0.5).add(0.62)), h.x.mul(0.55).add(h.y.mul(0.45)));
        out.assign(smoothstep(big.add(0.6), big.sub(0.5), d).mul(there).mul(thick).mul(smoothstep(1.25, 0.8, r))); });
      return vec4(out.max(0), 0, 0, 1);
    })();
    const scene = new THREE.Scene(), mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; scene.add(mesh); this.st = { g, o, scene };
  }

  // One step of creeping, running, drying and dragging, for the pages that need it: worked out into the second picture, and copied back.
  #flow() {
    const { g, o } = quad(['a', 'b', 'c', 'n'], FLOWS), a = attribute('a', 'vec4'), b = attribute('b', 'vec4'), c = attribute('c', 'vec4'), n = attribute('n', 'vec4'), src = this.a.texture, P = varying(positionGeometry.xy.mul(PX)), A = varying(a), B = varying(b), C = varying(c), N = varying(n), pos = a.xy.add(positionGeometry.xy.mul(PX));
    const m = new THREE.NodeMaterial(); m.vertexNode = onSheet(pos); m.depthTest = m.depthWrite = false; m.side = THREE.DoubleSide; m.blending = THREE.NoBlending;
    const wall = A.z.lessThan(0.5).or(A.z.greaterThan(1.5)), cellAt = (q) => { // the same spot in world metres, for noise that goes on across pages
      return q.mul(T).add(B.xy); };
    // How thick it can be before it moves. Uneven, so that edges wander and walls run in separate drips.
    const hold = (w) => { const fl = noise(vec3(w.mul(9), 3)).mul(0.34).add(noise(vec3(w.mul(37), 8)).mul(0.2)).add(0.62), wa = noise(vec3(w.x.mul(62), w.y.mul(3.1), 5)).mul(1.05).add(noise(vec3(w.x.mul(23), w.y.mul(1.4), 1)).mul(0.6)).add(1.0); return wall.select(wa.max(0.3), fl.max(0.2)); };
    const turn = (w) => floor(noise(vec3(w.mul(vec2(26, 17)), 11)).mul(2.3).add(0.5)).clamp(-1, 1); // a drip's way down is not straight
    const get = (q) => { const ox = q.x.lessThan(0).select(N.x, q.x.greaterThanEqual(PX).select(N.y, q.y.lessThan(0).select(N.z, q.y.greaterThanEqual(PX).select(N.w, float(-2))))), slot = ox.lessThan(-1.5).select(A.w, ox), sx = mod(slot, SIDE), sy = floor(slot.div(SIDE)), r = mod(q.add(PX), PX), shut = slot.lessThan(-0.5).or(q.x.lessThan(C.x)).or(q.y.lessThan(C.y)).or(q.x.greaterThanEqual(C.z)).or(q.y.greaterThanEqual(C.w)); return { v: textureLoad(src, ivec2(vec2(sx, sy).max(0).mul(PX).add(r))).rg, shut }; };
    m.fragmentNode = Fn(() => {
      const q = floor(P).toVar(), own = textureLoad(src, ivec2(A.xy.add(q))).rg.toVar(), h = own.x.toVar(), w0 = cellAt(q).toVar(), dt = this.dt;
      const push = (v, w) => max(v.sub(hold(w)), 0);
      // smears: what lies here came from where the thing was a moment ago, in lines as of a brush
      Loop(this.brush.n, ({ i }) => { const at = this.brush.at.element(i), way = this.brush.way.element(i), k = A.z, U0 = k.lessThan(0.5).select(vec2(at.z, at.y), k.lessThan(1.5).select(at.xz, at.xy)), D = k.lessThan(0.5).select(vec2(way.z, way.y), k.lessThan(1.5).select(way.xz, way.xy)), high = k.lessThan(0.5).select(at.x, k.lessThan(1.5).select(at.y, at.z)).sub(B.z).abs(), len = length(D).max(1e-5), dir = D.div(len), rel = w0.sub(U0), along = dot(rel, dir), side = rel.x.mul(dir.y).sub(rel.y.mul(dir.x)), back = clamp(along, len.negate(), 0), d = length(rel.sub(dir.mul(back))), near = smoothstep(at.w, at.w.mul(0.72), d).mul(step(high, at.w)), hair = noise(vec3(side.mul(240), float(i).mul(3.7), along.mul(4))).mul(0.5).add(0.5).toVar();
        If(near.greaterThan(0.01), () => { const from = clamp(q.sub(D.div(T).mul(hair.mul(0.85).add(0.35))), vec2(0.5), vec2(PX - 0.5)), was = texture(src, A.xy.add(from).add(0.5).div(ATLAS)).level(0).rg, k2 = near.mul(way.w), film = was.x.mul(mix(float(0.45), float(0.97), hair)); h.assign(mix(h, max(film, h.mul(mix(float(0.12), float(0.6), hair.mul(hair)))), k2)); }); });
      const gain = float(0).toVar(), mine = push(h, w0).toVar(), rate = float(0.19).mul(dt);
      If(wall, () => { // down, one or none to the side, faster where more of it is
        const s0 = turn(w0), into = get(q.add(vec2(s0, -1))), v = mine.mul(0.55).mul(dt).min(h.mul(0.9)); gain.subAssign(into.shut.select(0, v));
        for (const x of [-1, 0, 1]) { const up = q.add(vec2(x, 1)), g1 = get(up), w1 = cellAt(up), hits = turn(w1).add(x).abs().lessThan(0.5); gain.addAssign(g1.shut.or(hits.not()).select(0, push(g1.v.x, w1).mul(0.55).mul(dt).min(g1.v.x.mul(0.9)))); }
      }).Else(() => { for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const p1 = q.add(vec2(x, y).mul(this.reach)), g1 = get(p1), w1 = cellAt(p1); gain.addAssign(g1.shut.select(0, push(g1.v.x, w1).sub(mine).mul(rate))); } });
      h.assign(max(h.add(gain), 0)); const lost = min(h, this.dry.mul(float(0.006).add(float(0.02).div(h.add(0.5))))); // a film is dry in half a minute, a pool in several
      return vec4(h.sub(lost), own.y.add(lost), 0, 1);
    })();
    const back = new THREE.NodeMaterial(); back.vertexNode = onSheet(pos); back.fragmentNode = vec4(textureLoad(this.b.texture, ivec2(A.xy.add(floor(P)))).rg, 0, 1); back.depthTest = back.depthWrite = false; back.side = THREE.DoubleSide; back.blending = THREE.NoBlending;
    const make = (mat) => { const s = new THREE.Scene(), e = new THREE.Mesh(g, mat); e.frustumCulled = false; s.add(e); return s; }; const none = new THREE.NodeMaterial(); none.vertexNode = onSheet(pos); none.fragmentNode = vec4(0, 0, 0, 1); none.depthTest = none.depthWrite = false; none.side = THREE.DoubleSide; none.blending = THREE.NoBlending; this.fl = { g, o, go: make(m), back: make(back), wipe: make(none) };
  }
  #fill(list) { const o = this.fl.o; list.forEach((p, i) => { const s = p.s, x = (p.slot % SIDE) * PX, y = Math.floor(p.slot / SIDE) * PX, id = (a, b) => { const q = this.pages.get(`${s.id}|${p.i + a}|${p.j + b}`); return q ? q.slot : -1; }; o.a.array.set([x, y, s.k, p.slot], i * 4); o.b.array.set([p.u0, p.w0, s.c, 0], i * 4); o.c.array.set([(p.clip[0] - p.u0) / T, (p.clip[1] - p.w0) / T, (s.hi[0] - p.u0) / T, (s.hi[1] - p.w0) / T], i * 4); if (s.lo[0] < p.u0) o.c.array[i * 4] = -9; if (s.lo[1] < p.w0) o.c.array[i * 4 + 1] = -9; o.n.array.set([id(-1, 0), id(1, 0), id(0, -1), id(0, 1)], i * 4); }); for (const k of ['a', 'b', 'c', 'n']) o[k].needsUpdate = true; this.fl.g.instanceCount = list.length; }

  // The pages as they are seen: first as a filter over what they lie on, then their wet shine on top.
  #show(scene) {
    const { g, o } = quad(['org', 'cut'], SLOTS), a = attribute('org', 'vec4'), b = attribute('cut', 'vec4'), k = floor(a.w.div(1000)), face = step(500, mod(a.w, 1000)), slot = mod(a.w, 500), P = mix(b.xy, b.zw, positionGeometry.xy), axis = (x, y, z) => k.lessThan(0.5).select(x, k.lessThan(1.5).select(y, z)), out = a.z.add(face.mul(2).sub(1).mul(0.0022)), at = axis(vec3(out, P.y, P.x), vec3(P.x, out, P.y), vec3(P.x, P.y, out));
    const E = varying(P.sub(a.xy).div(T)), S = varying(vec2(mod(slot, SIDE), floor(slot.div(SIDE))).mul(PX)), K = varying(k), F = varying(face.mul(2).sub(1)), W0 = varying(P), read = (d) => texture(this.a.texture, S.add(clamp(E.add(d), vec2(0.5), vec2(PX - 0.5))).div(ATLAS)).level(0).rg;
    const parts = () => { const v = read(vec2(0)).toVar(), rough = noise(vec3(W0.mul(310), 2)).mul(0.5).add(noise(vec3(W0.mul(900), 4)).mul(0.4)), t = v.x.add(v.y), edge = smoothstep(0.03, 0.1, t.add(rough.mul(0.07).mul(smoothstep(1, 0.1, t)))); return { wet: v.x.mul(edge), dry: v.y.mul(edge) }; };
    const filter = custom(new THREE.MeshBasicNodeMaterial(), THREE.DstColorFactor, THREE.ZeroFactor); filter.positionNode = at; filter.side = THREE.DoubleSide; filter.fog = false; filter.mrtNode = mrt({ normal: vec4(1) });
    filter.colorNode = Fn(() => { const { wet, dry } = parts(), fogged = smoothstep(45, 260, positionWorld.sub(uniform(V()).onRenderUpdate(({ camera }, n) => n.value.setFromMatrixPosition(camera.matrixWorld))).length()), thru = exp(vec3(0.42, 3.9, 6.4).mul(wet.mul(1.75)).add(vec3(0.85, 3.4, 4.6).mul(dry)).negate()); return mix(thru, vec3(1), fogged); })();
    filter.polygonOffset = true; filter.polygonOffsetFactor = -5; filter.polygonOffsetUnits = -5;
    const shine = new THREE.MeshStandardNodeMaterial({ color: 0x000000, metalness: 0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, envMapIntensity: 0.5, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }); shine.positionNode = at; shine.mrtNode = mrt({ normal: vec4(0) });
    const nw = Fn(() => { const l = (d) => read(d).x.min(2.4), dx = l(vec2(1.5, 0)).sub(l(vec2(-1.5, 0))), dy = l(vec2(0, 1.5)).sub(l(vec2(0, -1.5))), ripple = noise(vec3(W0.mul(45), 6)).mul(0.05), s = vec2(dx, dy).mul(-0.32).add(ripple), up = F, n = K.lessThan(0.5).select(vec3(up, s.y, s.x), K.lessThan(1.5).select(vec3(s.x, up, s.y), vec3(s.x, s.y, up))); return cameraViewMatrix.mul(vec4(normalize(n), 0)).xyz.normalize(); })();
    shine.normalNode = nw; shine.roughnessNode = Fn(() => { const { wet } = parts(); return mix(float(0.55), float(0.13), smoothstep(0.15, 0.9, wet)); })(); shine.opacityNode = Fn(() => { const { wet } = parts(); return smoothstep(0.06, 0.55, wet); })();
    this.show = { g, o }; for (const [m, order] of [[filter, 0.5], [shine, 0.6]]) { const e = new THREE.Mesh(g, m); e.frustumCulled = false; e.renderOrder = order; e.receiveShadow = m === shine; scene.add(e); (this.meshes ??= []).push(e); }
  }
  #lay() { const { g, o } = this.show; this.list.forEach((p, i) => { o.org.array.set([p.u0, p.w0, p.s.c, p.s.k * 1000 + (p.s.up > 0 ? 500 : 0) + p.slot], i * 4); o.cut.array.set(p.clip, i * 4); }); o.org.needsUpdate = o.cut.needsUpdate = true; g.instanceCount = this.list.length; this.dirty = false; }
  warm(on) { if (on) { this.held = this.show.g.instanceCount; this.show.g.instanceCount = Math.max(1, this.held); } else this.show.g.instanceCount = this.held; }

  step(dt) {
    this.clock += dt; const r = this.r, old = r.getRenderTarget(), auto = r.autoClear, go = (scene, to) => { r.setRenderTarget(to); r.render(scene, this.cam); };
    // Pools near an edge get the page beyond it before they arrive there.
    const round = (p) => (p.s.k === 1 ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : [[0, -1]]);
    for (const p of [...this.list]) if (p.near && this.clock - p.wet < 7) for (const [a, b] of round(p)) { const q = p.around ? this.pages.get(`${p.s.id}|${p.i + a}|${p.j + b}`) : this.page(p.s, p.i + a, p.j + b); if (q) q.wet = Math.max(q.wet, p.wet - 1); p.last = this.clock; }
    for (const p of this.list) if (p.near) p.around = true;
    if (this.dirty) this.#lay(); r.autoClear = false;
    if (this.fresh.length) { const was = this.fresh.splice(0, FLOWS), o = this.fl.o; was.forEach((slot, i) => o.a.array.set([(slot % SIDE) * PX, Math.floor(slot / SIDE) * PX, 0, slot], i * 4)); o.a.needsUpdate = true; this.fl.g.instanceCount = was.length; go(this.fl.wipe, this.a); }
    if (this.n && !this.fresh.length) { const { g, o, scene } = this.st; for (const k of ['a', 'b', 'c']) { o[k].clearUpdateRanges(); o[k].addUpdateRange(0, this.n * 4); o[k].needsUpdate = true; } g.instanceCount = this.n; go(scene, this.a); this.n = 0; }
    // Wet pages move every frame, drying ones now and then, old ones no more.
    const busy = this.list.filter((p) => this.clock - p.wet < 7), hot = busy.slice(0, FLOWS); if (busy.length > FLOWS) { const at = (this.turn = ((this.turn ?? 0) + FLOWS) % busy.length); hot.length = 0; for (let i = 0; i < FLOWS; i++) hot.push(busy[(at + i) % busy.length]); }
    this.hot = hot.length; if (hot.length) { this.reach.value = this.reach.value === 1 ? 3 : 1; this.dt.value = Math.min(1.25, dt * 60 * Math.min(1.5, busy.length / hot.length)); this.dry.value = dt * Math.max(1, busy.length / FLOWS); this.#fill(hot); go(this.fl.go, this.b); go(this.fl.back, this.a); }
    else if ((this.rest = (this.rest ?? 0) + dt) > 0.25) { const old = this.list.filter((p) => this.clock - p.wet < 240).sort((a, b) => a.due - b.due).slice(0, 4); this.rest = 0; if (old.length) { this.reach.value = 1; this.dt.value = 0.2; for (const p of old) { p.gap = Math.min(4, this.clock - (p.due || this.clock - 0.25)); p.due = this.clock; } this.dry.value = old.reduce((s, p) => s + p.gap, 0) / old.length; this.#fill(old); go(this.fl.go, this.b); go(this.fl.back, this.a); } }
    this.brush.n.value = 0; r.setRenderTarget(old); r.autoClear = auto;
  }
  // The thickness, read back: for tests.
  async read(p) { const x = (p.slot % SIDE) * PX, y = Math.floor(p.slot / SIDE) * PX; return this.r.readRenderTargetPixelsAsync(this.a, x, y, PX, PX); }
}
