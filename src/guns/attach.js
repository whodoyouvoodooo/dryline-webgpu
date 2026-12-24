// What can be fitted to a gun: optics, muzzle devices, grips, lasers and magazines. The parts are real meshes from the Modern
// Warfare II (2022) attachment pack, exported by tools/attachments.py, and sit on the mount points of the ARC9 guns' own
// skeletons. What each part does to the handling starts from the numbers in the user's own game-24 (fittings.js).
import * as THREE from 'three/webgpu';
import { Fn, If, abs, attribute, bool, cameraPosition, dFdx, dFdy, float, length, max, mix, modelWorldMatrixInverse, normalize, positionGeometry, positionView, screenUV, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { finish, release } from './finish.js';
import { airy } from '../post.js';

const V = (...a) => new THREE.Vector3(...a), M4 = () => new THREE.Matrix4(), QUERY = new URLSearchParams(globalThis.location?.search ?? ''), SHAPE = QUERY.has('shape'), KEY = 'dryline-attach';
export const SLOTS = [['optic', 'Sight'], ['muzzle', 'Muzzle'], ['grip', 'Grip'], ['laser', 'Laser'], ['mag', 'Magazine']];

// zoom: how many times nearer things look. mark: what is drawn in the glass. fill: how much of half the screen's height the eyepiece takes up.
// kick, ads, hip: recoil, aiming speed and hip-fire spread against the bare gun. load: reload time. room: rounds.
const DOES = {
  minired_4: { zoom: 1.3, mark: 'dot', fill: 0.3, ads: 1.06 }, minired5: { zoom: 1.3, mark: 'dot', fill: 0.3, ads: 1.06 }, reflex_2: { zoom: 1.4, mark: 'dot', fill: 0.29, ads: 1.02, tube: true }, reflex_1: { zoom: 1.35, mark: 'circle', fill: 0.3, ads: 1.03 }, reflex_5: { zoom: 1.4, mark: 'dot', fill: 0.31, tube: true }, reflex_3: { zoom: 1.4, mark: 'chevron', fill: 0.34 },
  sz_lonewolf_optic: { zoom: 1.45, mark: 'holo', fill: 0.38 }, holo1: { zoom: 1.45, mark: 'holo', fill: 0.36 }, forge_tac_delta_4: { zoom: 2.1, mark: 'circle', fill: 0.6, ads: 0.94, scope: true }, schlager_3_4x: { zoom: 3.4, mark: 'horseshoe', fill: 0.76, ads: 0.88, scope: true }, sz_bullseye_optic: { zoom: 4, mark: 'acog', fill: 0.78, ads: 0.87, scope: true }, scope8: { zoom: 6, mark: 'cross', fill: 0.86, ads: 0.8, scope: true }, scope1: { zoom: 8, mark: 'cross', fill: 0.88, ads: 0.76, scope: true },
  wojak: { zoom: 1.25, fill: 0.3, ads: 1.05, open: true }, // Wojak points at it, through his ring; a post stands behind
  sup9: { quiet: true, kick: 0.96, ads: 0.95 }, sup2: { quiet: true, kick: 0.92, ads: 0.91 }, sup30: { quiet: true, kick: 0.99, ads: 0.98 }, sup6: { quiet: true, kick: 0.94, ads: 0.94 }, comp12: { kick: 0.82, ads: 0.96, flash: 1.1 }, comp22: { kick: 0.72, ads: 0.93, flash: 1.3 }, flash9: { kick: 0.95, flash: 0.35 }, flash14: { kick: 0.93, flash: 0.3 }, melee1: { kick: 0.9, flash: 0.8, blow: 1.35 },
  gripvert2: { kick: 0.82, ads: 0.96 }, merc_foregrip: { kick: 0.79, ads: 0.94, hip: 0.92 }, gripverts1: { kick: 0.87, ads: 1.03 }, gripverts4: { kick: 0.88, ads: 1.02 }, gripang2: { kick: 0.9, ads: 1.09 }, gripang5: { kick: 0.92, ads: 1.12 },
  laser1: { hip: 0.6, ads: 0.98, beam: 'red' }, laser10: { hip: 0.52, ads: 0.96, beam: 'green' }, psflashlight: { hip: 0.62, beam: 'red' }, laser4: { hip: 0.66, ads: 1.02, beam: 'green' },
  xmag: { room: 1.5, ads: 0.96, load: 1.04 }, drum: { room: 2, ads: 0.89, load: 1.14 },
};
const PISTOL = (i) => i === 6 || i === 7 || (i >= 32 && i <= 43), LONG = (i) => i === 10 || i === 11 || (i >= 48 && i <= 54), SHOT = (i) => i === 8 || i === 9 || (i >= 44 && i <= 47), LMG = (i) => i === 12 || (i >= 55 && i <= 61), SMG = (i) => (i >= 3 && i <= 5) || (i >= 25 && i <= 31);
const NONE = (i) => i !== 67 && (i === 13 || i === 14 || (i >= 37 && i <= 43) || i >= 62); // pairs, the minigun, launchers and the crossbow keep what they have

// The eye looks through a scope: whatever of the gun lies behind the eyepiece's glass is left out, since the glass shows the world.
const through = uniform(new THREE.Vector4(0, 0, -1, 0)); // the glass in view space, and its radius (0: not looking through)
const clearView = Fn(() => { const p = positionView, at = p.xy.mul(through.z.div(p.z.min(-1e-4))); return through.w.lessThan(1e-5).or(p.z.greaterThan(through.z.sub(0.0008))).or(length(at.sub(through.xy)).greaterThan(through.w)); });

// Printed plastic with no pictures of its own: one colour, darker in the folds so that the drawn lines of the face read.
function plain({ plain: c, rough = 0.6 }, env) { const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0, envMap: env, envMapIntensity: 0.35 }); m.colorNode = vec3(...c).mul(mix(0.03, 0.5, smoothstep(0.45, 0.93, attribute('open', 'float')))); return { m, files: [] }; }
const pool = new Map(); // part number -> { job, users }
async function shape(k, part) {
  const b = await (await fetch(`/guns/att/${String(k).padStart(2, '0')}.bin`)).arrayBuffer(), n = part.vertices, pos = new Float32Array(b, 0, n * 3), uv = new Float32Array(b, n * 12, n * 2), nor = new Int16Array(b, n * 20, n * 4), tan = new Int16Array(b, n * 28, n * 4), index = new Uint32Array(b, n * 36, part.indices), open = new Float32Array(n);
  for (let v = 0; v < n; v++) { open[v] = nor[v * 4 + 3] / 32767; tan[v * 4 + 3] = tan[v * 4 + 3] < 0 ? -32767 : 32767; }
  const g = new THREE.BufferGeometry(), glass = part.materials.map((m) => m.mode === 'BLEND' || /Glass/.test(m.name)), body = part.runs.filter((r) => !glass[r[2]]), clear = part.runs.filter((r) => glass[r[2]]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('tangent', new THREE.BufferAttribute(tan, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('open', new THREE.BufferAttribute(open, 1)); g.setIndex(new THREE.BufferAttribute(index, 1)); for (const [a, c, m] of body) g.addGroup(a, c, m);
  // each pane of glass by itself, back to front, and only its side towards the eye
  const lens = (part.lens ?? []).map((l) => { const both = [[], []]; for (const [a, c] of clear) for (let t = a; t < a + c; t += 3) { const [p, q, r] = [0, 1, 2].map((o) => index[t + o]), x = (pos[p * 3] + pos[q * 3] + pos[r * 3]) / 3; if (x < l[5] - 0.05 || x > l[6] + 0.05) continue; const e = (i, j, c) => pos[j * 3 + c] - pos[i * 3 + c], nx = e(p, q, 1) * e(p, r, 2) - e(p, q, 2) * e(p, r, 1); both[nx < 0 ? 0 : 1].push(p, q, r); }
    const one = new THREE.BufferGeometry(); one.setAttribute('position', g.attributes.position); one.setAttribute('normal', g.attributes.normal); one.setIndex(both[0].length ? both[0] : both[1]); return one; });
  return { g, lens };
}

// What the eye sees in the glass. Every mark is drawn in angles from the bore, so it stays on what the gun points at wherever the
// eye is behind the glass: a real sight's mark is focused far away in the same manner.
// Inches a scope sits further out on its rail, on long guns that an arm's length brings close to the face.
const AHEAD = { 18: 1.5, 48: 4, 50: 2, 51: 2, 52: 1.5, 56: 1.5, 59: 3, 60: 2 };
function pane(kind, l, { scope, rear, edge = 1 }) {
  const m = airy(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })), on = uniform(1), eye = varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz), P = positionGeometry, v = P.sub(eye), a = v.yz.div(max(v.x, 1e-3)), px = max(length(dFdx(a)), length(dFdy(a))).max(1e-6);
  const y = a.x, x = a.y, r = length(a), line = (d, w) => smoothstep(px.mul(0.75), px.mul(-0.75), abs(d).sub(max(float(w), px.mul(0.95)))), disc = (c, w) => smoothstep(px.mul(0.8), px.mul(-0.8), length(a.sub(c)).sub(max(float(w), px.mul(1.75)))), box = (p, h) => smoothstep(px.mul(0.75), px.mul(-0.75), max(abs(p.x).sub(h.x), abs(p.y).sub(h.y))), O = vec2(0, 0);
  let lit = float(0), ink = float(0);
  if (kind === 'dot') lit = disc(O, 0.0017);
  else if (kind === 'circle') lit = max(disc(O, 0.00085), line(r.sub(0.0085), 0.0005));
  else if (kind === 'holo') { const tick = max(box(vec2(x, abs(y).sub(0.0108)), vec2(0.0004, 0.0016)), box(vec2(abs(x).sub(0.0108), y), vec2(0.0016, 0.0004))); lit = max(max(disc(O, 0.0008), line(r.sub(0.0098), 0.0006)), tick); }
  else if (kind === 'chevron') { const d = y.add(abs(x).mul(1.15)); lit = max(line(d, 0.0006).mul(smoothstep(0.0062, 0.0057, abs(x))), max(box(vec2(x, y.add(0.0135)), vec2(0.00035, 0.0035)), box(vec2(abs(x).sub(0.0125), y.add(0.0068)), vec2(0.0035, 0.00035)))); }
  else if (kind === 'horseshoe') { lit = max(disc(O, 0.00045), line(r.sub(0.0068), 0.0008).mul(smoothstep(-0.0042, -0.0036, y))); let s = box(vec2(x, y.add(0.0085)), vec2(0.00014, 0.0065)); for (const [d, w] of [[0.0045, 0.0014], [0.0075, 0.001], [0.0108, 0.0008]]) s = max(s, box(vec2(x, y.add(d)), vec2(w, 0.00014))); ink = s; }
  else if (kind === 'acog') { const d = y.add(abs(x).mul(1.3)); lit = line(d.add(0.0009), 0.0009).mul(smoothstep(0.0036, 0.0033, abs(x))); let s = box(vec2(x, y.add(0.0108)), vec2(0.00016, 0.0052)); for (const [d, w] of [[0.0068, 0.0021], [0.0088, 0.0016], [0.0111, 0.0012], [0.0137, 0.0009]]) s = max(s, box(vec2(x, y.add(d)), vec2(w, 0.00017))); ink = s; }
  else if (kind === 'cross') { // fine wires, thick posts outside, a mark every milliradian
    const u = max(abs(x), abs(y)), n = abs(x).min(abs(y)), k = u.div(0.001), tick = smoothstep(0.11, 0.07, abs(k.sub(k.round()))).mul(smoothstep(0.0095, 0.009, u)).mul(smoothstep(px.mul(0.6), px.mul(-0.6), n.sub(0.00032))).mul(smoothstep(0.0006, 0.0008, u));
    ink = max(max(line(n, 0.00006).mul(smoothstep(0.00035, 0.0005, u)), line(n, 0.0005).mul(smoothstep(0.0118, 0.0121, u))), tick); lit = disc(O, 0.00014); }
  // Behind a scope the picture is only whole with the eye in line: away from it a round shadow comes in from one side.
  const q = P.yz.sub(vec2(l[0 + 1], l[2])).div(vec2(l[3], l[4])), off = eye.yz.sub(vec2(l[1], l[2])).div(l[3]), rim = length(q), glow = vec3(2.4, 0.03, 0.03), green = vec3(0.1, 1.35, 0.14), hue = kind === 'chevron' || kind === 'circle' ? green : glow;
  const sky = smoothstep(0.1, 0.9, normalize(v).y.mul(-0.5).add(0.5)), coat = mix(vec3(0.02, 0.035, 0.05), vec3(0.05, 0.13, 0.16), sky);
  if (scope && rear) { const far = eye.x.negate().add(l[0]), lost = smoothstep(0.16, 0.5, length(off)).max(smoothstep(24, 40, far)), shade = smoothstep(0.93, 1.02, length(q.add(off.mul(2.2)))).max(smoothstep(edge * 0.975, edge * 1.02, r)).max(smoothstep(0.95, 1, rim).mul(0.8)), dark = max(shade, max(lost, on.oneMinus())); const seen = dark.oneMinus(), black = max(dark, ink.mul(0.92).mul(seen)), alpha = max(black, lit.mul(seen)); m.colorNode = mix(vec3(0.006).mul(1).add(coat.mul(lost).mul(0.5)), hue, lit.mul(seen)); m.opacityNode = max(alpha, 0.035); }
  else if (scope) { m.colorNode = coat.mul(1.1); m.opacityNode = float(0.9); m.maskNode = clearView(); }
  else { const tint = float(0.05).add(smoothstep(0.78, 1.05, rim).mul(0.1)); m.colorNode = mix(vec3(0.03, 0.055, 0.075), hue, lit); m.opacityNode = max(tint, lit.mul(0.97)); }
  m.userData.on = on; return m;
}

// A piece of accessory rail where a gun has none to reach the part: `gap` inches tall, `up` for the top of a gun or its underside.
function riser(gap, from, to, up, env) {
  const parts = [], add = (x0, x1, y0, y1, w) => { const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, w * 2); g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0); parts.push(g); }, s = up ? 1 : -1, y = (a, b) => (s > 0 ? [-b, -a] : [a, b]); add(from, to, ...y(0.11, gap + 0.06), 0.3); for (let x = from; x < to - 0.15; x += 0.394) add(x, Math.min(to, x + 0.206), ...y(-0.005, 0.12), 0.417); add(from, to, ...y(0.1, 0.2), 0.36);
  const n = parts.reduce((t, g) => t + g.attributes.position.count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), ix = []; let o = 0; for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); ix.push(...[...g.index.array].map((i) => i + o)); o += g.attributes.position.count; g.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(ix); const m = new THREE.MeshStandardNodeMaterial({ color: 0x1b1d1f, metalness: 0.55, roughness: 0.52, envMap: env }); m.maskNode = clearView(); m.maskShadowNode = bool(true); return new THREE.Mesh(g, m);
}

export class Attach {
  static async load() { const [d, holds] = await Promise.all([fetch('/guns/att/att.json').then((r) => { if (!r.ok) throw new Error('public/guns/att is missing. Run: python tools/attachments.py'); return r.json(); }), fetch('/guns/att/holds.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}))]); return new Attach(d, holds); }
  constructor(d, holds = {}) {
    this.holds = holds; this.parts = d.parts; this.guns = d.guns; this.mags = d.mags; this.id = d.parts.map((p) => p.file.split('/')[1]); this.on = {}; this.kits = new Map(); this.version = 0;
    this.does = this.id.map((id, k) => DOES[id] ?? DOES[/drum|rpk/.test(id) ? 'drum' : 'xmag']);
    try { for (const [i, s] of Object.entries(JSON.parse(localStorage.getItem(KEY) ?? '{}'))) for (const [slot] of SLOTS) { const k = this.id.indexOf(s?.[slot]); if (k >= 0 && this.options(Number(i), slot).includes(k)) (this.on[i] ??= {})[slot] = k; } } catch { /* private window */ }
  }

  // Which mount a part uses on this gun: the first of its own that lies close to the gun's surface.
  mount(i, k) {
    const p = this.parts[k], g = this.guns[i]; if (!g) return null; if (p.slot === 'mag') return g.j_mag1 && g.mag ? { tag: 'j_mag1', gap: 0 } : null;
    const tags = p.slot === 'optic' ? [...new Set([...p.tags, 'tag_holo', 'tag_scope', 'tag_reflex', 'tag_acog_2'])] : p.tags, l = tags.filter((t) => g[t]?.m).map((tag) => ({ tag, gap: g[tag].gap ?? (p.slot === 'muzzle' || p.slot === 'laser' ? 0 : 9) }));
    return l.find((x) => Math.abs(x.gap) < 0.16) ?? l.sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap)).find((x) => Math.abs(x.gap) < 1.12) ?? null;
  }
  options(i, slot) {
    if (NONE(i)) return []; const id = this.id, pick = (...l) => l.map((n) => id.indexOf(n)); let l = [];
    if (slot === 'optic') l = PISTOL(i) ? pick('minired_4', 'minired5', 'reflex_1', 'wojak') : this.parts.flatMap((p, k) => (p.slot === 'optic' && (LONG(i) || this.does[k].zoom <= (SMG(i) || SHOT(i) ? 3.4 : 6)) ? [k] : []));
    if (slot === 'muzzle') l = i === 7 || i === 8 || i === 16 ? [] : PISTOL(i) ? pick('sup6', 'sup30', 'comp12') : LONG(i) || LMG(i) ? pick('sup9', 'sup2', 'sup30', 'comp12', 'comp22', 'flash9', 'flash14') : SHOT(i) ? pick('sup2', 'sup30', 'comp22', 'melee1') : pick('sup9', 'sup2', 'sup30', 'comp12', 'comp22', 'flash9', 'flash14', 'melee1');
    if (slot === 'grip') l = PISTOL(i) || i === 4 || i === 8 || i === 9 || i === 10 || i === 50 ? [] : this.parts.flatMap((p, k) => (p.slot === 'grip' ? [k] : [])); // the pumps and the bare wooden stocks have no place for one
    if (slot === 'laser') l = i === 7 ? [] : PISTOL(i) ? pick('psflashlight', 'laser4') : pick('laser1', 'laser10');
    if (slot === 'mag') l = this.mags[i] ?? [];
    return l.filter((k) => k >= 0 && this.mount(i, k));
  }
  get(i, slot) { return this.on[i]?.[slot] ?? -1; }
  set(i, slot, k) { const s = (this.on[i] ??= {}); if (k >= 0) s[slot] = k; else delete s[slot]; this.kits.delete(i); this.version++; this.save(); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(this.on).map(([i, s]) => [i, Object.fromEntries(Object.entries(s).map(([a, k]) => [a, this.id[k]]))]).filter(([, s]) => Object.keys(s).length)))); } catch { /* private window */ } }

  // The gun's own numbers with its parts counted in. Same order as rack.json's kit: 2 rounds, 4 recoil, 5 aiming speed, 8 zoom.
  kit(i, base) {
    let k = this.kits.get(i); if (k) return k; k = Object.assign([], base, { hip: 1, load: 1, flash: 1, blow: 1, quiet: false, beam: null });
    for (const n of Object.values(this.on[i] ?? {})) { const d = this.does[n]; k[4] *= d.kick ?? 1; k[5] *= d.ads ?? 1; k.hip *= d.hip ?? 1; k.load *= d.load ?? 1; k.flash *= d.flash ?? 1; k.blow *= d.blow ?? 1; if (d.quiet) k.quiet = true; if (d.beam) k.beam = d.beam; if (d.room) k[2] = Math.round(base[2] * d.room); if (d.zoom) k[8] = 1 - (Math.atan(Math.tan((28.5 * Math.PI) / 180) / d.zoom) * 360) / Math.PI / 57; }
    this.kits.set(i, k); return k;
  }
  about(k) { const d = this.does[k], o = [], pc = (v, up, down) => { const n = Math.round((v - 1) * 100); if (n) o.push(`${Math.abs(n)}% ${n > 0 ? up : down}`); }; if (d.zoom) o.push(`${d.zoom}x`); if (d.quiet) o.push('quiet'); if (d.room) o.push(d.room === 2 ? 'twice the rounds' : 'half as many rounds again'); pc(d.kick ?? 1, 'more recoil', 'less recoil'); pc(d.hip ?? 1, 'wider from the hip', 'tighter from the hip'); pc(d.ads ?? 1, 'faster to aim', 'slower to aim'); if (d.flash < 0.6) o.push('small flash'); if (d.blow) o.push('harder stock blow'); if (d.load > 1.1) o.push('slower to load'); return o.join(', '); }

  #take(k) { let e = pool.get(k); if (!e) pool.set(k, (e = { users: 0, job: shape(k, this.parts[k]) })); e.users++; return e.job; }
  #give(k) { const e = pool.get(k); if (e && !--e.users) { pool.delete(k); e.job.then((s) => { s.g.dispose(); s.lens.forEach((g) => g.dispose()); }, () => {}); } }
  // Where part space lies on the gun, in the bundle's rest space: x to the muzzle, y up, z to the right.
  #seat(i, k, tag, gap) {
    const p = this.parts[k], g = this.guns[i], t = g[tag], m = M4().set(...t.m.flat(), 0, 0, 0, 1);
    if (m.elements[2] < 0.7) { const l = Object.values(g).find((x) => x?.m && x.m[2][0] > 0.7 && x.m[1][1] > 0.7), at = V().setFromMatrixPosition(m); m.copy(l ? M4().set(...l.m.flat(), 0, 0, 0, 1) : M4().set(0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1)).setPosition(at); } // a few guns have mounts turned the wrong way
    if (p.slot === 'laser' && g.side) { const roll = /laser10/.test(p.file) ? M4() : M4().makeRotationX(-Math.PI / 2), d = /laser10/.test(p.file) ? V(0, 0, 0.3) : V(0, 0, 0.16); m.setPosition(...g.side).multiply(M4().makeTranslation(d.x, d.y, d.z)).multiply(roll); } // on the right of the handguard, clear of the sights
    if (this.does[k].scope) m.multiply(M4().makeTranslation(AHEAD[i] ?? 0, 0, 0)); if (p.slot === 'optic' && gap < -0.03) m.multiply(M4().makeTranslation(0, -gap, 0)); if (p.slot === 'grip' && gap < -0.03) m.multiply(M4().makeTranslation(0, gap, 0));
    if (p.slot === 'mag') { m.setPosition(0, 0, 0); const top = V(p.lips[1], p.lips[0], 0).applyMatrix4(m), c = g.mag; m.setPosition((c.lo[0] + c.hi[0]) / 2 - top.x, c.lips[0] - top.y, c.lips[1] - top.z); } // the lips of the new one where the old one's were
    return m;
  }

  // Puts what was chosen on a loaded gun, and takes off what no longer is.
  async dress(b, env) {
    const want = this.on[b.i] ?? {}; b.att ??= {}; b.hide ??= new Set();
    for (const [slot] of SLOTS) if (b.att[slot] && b.att[slot].k !== want[slot]) this.#off(b, slot);
    const fresh = await Promise.all(SLOTS.map(async ([slot]) => {
      const k = want[slot]; if (k === undefined || b.att[slot]) return null; const at = this.mount(b.i, k), p = this.parts[k]; if (!at) return null;
      const [s, coats] = await Promise.all([this.#take(k), Promise.all(p.materials.map((e) => (SHAPE || e.mode === 'BLEND' || /Glass/.test(e.name) ? { m: new THREE.MeshBasicNodeMaterial({ visible: SHAPE }), files: [] } : e.plain ? plain(e, env) : finish(e, env))))]); return { slot, k, p, at, s, coats };
    }));
    for (const f of fresh) {
      if (!f) continue; if (b.att[f.slot] || (this.on[b.i] ?? {})[f.slot] !== f.k || b.gone) { this.#give(f.k); f.coats.forEach((c) => { c.m.dispose(); release(c.files); }); continue; } // changed again meanwhile
      const { slot, k, p, at, s, coats } = f, g = this.guns[b.i], seat = this.#seat(b.i, k, at.tag, at.gap), bone = b.bones[g[at.tag].bone], does = this.does[k], meshes = [], put = (mesh, m, to = bone) => { mesh.matrixAutoUpdate = false; mesh.matrix.copy(m); mesh.frustumCulled = false; to.add(mesh); meshes.push(mesh); return mesh; };
      for (const m of [...coats.map((c) => c.m), ...(does.scope ? b.mesh.material : [])]) if (!m.maskNode && !SHAPE) { m.maskNode = clearView(); m.maskShadowNode = bool(true); m.needsUpdate = true; }
      const main = new THREE.Mesh(s.g, coats.map((c) => c.m)); main.castShadow = main.receiveShadow = true; main.name = p.name; put(main, seat);
      if (slot === 'mag' && g.j_mag2) put(main.clone(), M4().set(...g.j_mag2.m.flat(), 0, 0, 0, 1).multiply(M4().set(...g.j_mag1.m.flat(), 0, 0, 0, 1).invert()).multiply(seat), b.bones[g.j_mag2.bone]).name = 'spare';
      const e = (b.att[slot] = { k, slot, tag: at.tag, bone: g[at.tag].bone, seat, meshes, coats, does, part: p });
      if (at.gap > 0.12 && (slot === 'optic' || slot === 'grip') && !SHAPE) { const [lo, hi] = p.box, o = slot === 'optic'; e.rail = put(riser(at.gap, Math.max(lo[0], o ? -0.4 : -0.1), Math.min(hi[0], o ? 4 : 4.6), o, env), seat); e.rail.castShadow = true; }
      if (slot === 'optic' && does.open) e.lens = p.lens[0]; else if (slot === 'optic' && p.lens?.length && !SHAPE) { const last = p.lens.length - 1; p.lens.forEach((l, n) => { const rear = does.scope ? n === 0 : n === last, m = pane(rear ? does.mark : '', [...l.slice(0, 3), l[3], l[4]], { scope: does.scope, rear, edge: Math.tan(Math.atan(Math.tan((28.5 * Math.PI) / 180) / does.zoom) * does.fill) }), x = put(new THREE.Mesh(s.lens[n], m), seat); x.renderOrder = rear ? 4 : 3; if (rear) e.pane = m; }); e.lens = p.lens[does.scope ? 0 : last]; e.mouth = does.scope || does.tube ? p.lens[0] : null; }
      if (p.tip) e.tip = V(...p.tip).applyMatrix4(seat);
      b.hide.add(slot === 'optic' ? 'sight' : slot);
    }
    this.show(b);
  }
  #off(b, slot) { const e = b.att[slot]; delete b.att[slot]; b.hide.delete(slot === 'optic' ? 'sight' : slot); for (const x of e.meshes) x.removeFromParent(); if (e.rail) { e.rail.geometry.dispose(); e.rail.material.dispose(); } for (const x of e.meshes) if (x !== e.rail && !Array.isArray(x.material)) x.material.dispose(); for (const c of e.coats) { c.m.dispose(); release(c.files); } this.#give(e.k); }
  strip(b) { b.gone = true; for (const slot of Object.keys(b.att ?? {})) this.#off(b, slot); }
  // The gun's own sights, muzzle device or magazine are left out while something else is in their place.
  show(b) { b.shown = b.groups.filter((g) => !b.hide.has(g.kind) && (g.kind !== 'rail' || b.hide.has('sight'))); if (!b.all) b.mesh.geometry.groups = b.shown; }

  // Aiming through a fitted sight: how the gun has to lie for the middle of the glass to be before the eye. `turn` is Guns.place's own.
  aim(b, turn) {
    const e = b.att?.optic; if (!e?.lens) return null; const l = e.lens, c = V(l[0], l[1], l[2]).applyMatrix4(e.seat), a = V().setFromMatrixColumn(e.seat, 0), up = V().setFromMatrixColumn(e.seat, 1);
    if (!e.pose) {
      let p = { roll: 0, pitch: 0, yaw: 0 }; for (let n = 0; n < 8; n++) { const u = turn(p, -up.x, up.y, up.z); p.roll += Math.atan2(u[0], u[1]); let f = turn(p, -a.x, a.y, a.z); p.pitch -= Math.atan2(f[1], f[2]); f = turn(p, -a.x, a.y, a.z); p.yaw -= Math.atan2(f[0], f[2]); }
      const o = turn(p, -c.x, c.y, c.z - 10), half = Math.atan(Math.tan((28.5 * Math.PI) / 180) / e.does.zoom), relief = Math.max(3.4, Math.min(l[3], l[4]) / Math.tan(half * e.does.fill)); e.pose = { ...p, x: -o[0], y: -o[1], at: o[2] + 10, relief };
    }
    return e.pose;
  }
  // Tells the shaders where the eyepiece is this frame, once the eye is behind it.
  look(b, camera, zoom, first) {
    through.value.w = 0; const e = b?.att?.optic; if (!e?.mouth) return; const k = first ? THREE.MathUtils.smoothstep(zoom, 0.62, 0.9) : 0; if (e.pane && e.does.scope) e.pane.userData.on.value = k; if (k < 0.01) return;
    const m = e.meshes[0].matrixWorld, c = V(e.mouth[0], e.mouth[1], e.mouth[2]).applyMatrix4(m).applyMatrix4(camera.matrixWorldInverse); if (c.z < -0.02) through.value.set(c.x, c.y, c.z, Math.min(e.mouth[3], e.mouth[4]) * 0.0254 * 0.985 * k);
  }
}
