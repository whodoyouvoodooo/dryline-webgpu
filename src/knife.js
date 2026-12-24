// The karambit. It hangs by its ring on her index finger, so everything it does is done by the hand: the fingers open, the finger
// swings it round, the fist closes on the handle again. The cuts are recorded moves (tools/blade_clips.py) seen through her eyes;
// grip, spins, draw and idle are keyed here. Lengths in inches from the eyes: right, up, ahead. One vector holds the whole pose.
import * as THREE from 'three/webgpu';
import { attribute, vec3, float, uniform } from 'three/tsl';
import { V, Q, clamp, basis, wq, wp } from './body.js';
import { BLOWS } from './melee.js';
import { INCH } from './guns/gun.js';
import { airy } from './post.js';
const { damp, smoothstep } = THREE.MathUtils, PI = Math.PI, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// Fingers: index, middle, ring, little, each [sideways, first, second, last joint], in radians of bend. The thumb: how far it is folded over the fist,
// then its joints. THUMB: the three pieces of a folded one, in the palm's own directions (knuckles, palm, little finger).
const FIST = [[0, 1.28, 1.6, 1.0], [0, 1.22, 1.5, 0.75], [0, 1.24, 1.55, 0.8], [0, 1.26, 1.5, 0.8], [1, 0, 0, 0]], THUMB = [[0.7, 0.72, -0.1], [0.66, 0.62, 0.42], [0.3, 0.02, 0.95]],
  OPEN = [[0, 1.12, 0.12, 0.08], [0, 0.02, 0.22, 0.16], [-0.1, -0.04, 0.26, 0.18], [-0.24, 0.0, 0.34, 0.22], [0.05, -0.05, 0, 0]], // the index stands out of the palm and carries the ring, the rest are out of its way
  HALF = [[0, 1.2, 0.5, 0.3], [0, 0.55, 0.85, 0.5], [-0.05, 0.5, 0.95, 0.5], [-0.1, 0.42, 0.95, 0.5], [0.5, 0, 0, 0]],
  EASY = [[0.06, 0.16, 0.3, 0.2], [0.02, 0.3, 0.4, 0.25], [-0.04, 0.38, 0.46, 0.28], [-0.14, 0.4, 0.46, 0.3], [0.3, 0, 0, 0]],  // the other hand
  WIDE = [[0.12, 0.0, 0.16, 0.12], [0.03, 0.06, 0.2, 0.14], [-0.08, 0.1, 0.22, 0.16], [-0.24, 0.1, 0.24, 0.16], [0.12, 0, 0, 0]],
  CLAW = [[0.05, 0.4, 0.7, 0.4], [0, 0.5, 0.8, 0.45], [-0.04, 0.55, 0.85, 0.45], [-0.12, 0.55, 0.8, 0.45], [0.45, 0, 0, 0]];
// A hand: where the wrist is, which way the hand points, which way the palm faces, the fingers. Then turns of the knife, how loose
// it hangs in its ring, and how far the head goes along (yaw, pitch, roll).
const HAND = 29, SPIN = 58, LOOSE = 59, HEAD = 60, SIZE = 63;
const REST = { r: [[4.7, -4.7, 10.8], [-0.3, 0.55, 0.78], [-0.1, -0.76, 0.64], FIST], l: [[-5.4, -5.3, 11], [0.5, 0.42, 0.76], [0.1, -0.86, 0.5], EASY], spin: 0, loose: 0, head: [0, 0, 0] };
const write = (o, at, h) => { for (let c = 0; c < 3; c++) for (let i = 0; i < 3; i++) o[at + c * 3 + i] = h[c][i]; h[3].forEach((f, n) => f.forEach((v, j) => { o[at + 9 + n * 4 + j] = v; })); }; export const POSES = { FIST, OPEN, HALF, EASY, WIDE, CLAW, REST };
const vector = (k) => { const o = new Float64Array(SIZE); write(o, 0, k.r); write(o, HAND, k.l); o[SPIN] = k.spin; o[LOOSE] = k.loose; k.head.forEach((v, i) => { o[HEAD + i] = v; }); return o; };

// A fist by the way it points and where the blade then goes: the palm that makes it so.
const held = (along, edge) => { const f = V(-along[0], along[1], along[2]).normalize(), x = V(-edge[0], edge[1], edge[2]); x.addScaledVector(f, -x.dot(f)).normalize(); const p = f.clone().cross(x); return [[-f.x, f.y, f.z], [-p.x, p.y, p.z]]; };
// A clip from keys. What a key leaves out stays as it was; `r` and `l` may leave out parts of a hand with null. The path runs smoothly through all.
function keyed(all, keys, says = []) {
  let was = REST; const T = [], K = []; for (const [t, k] of keys) { const hand = (n) => (k[n] ? [0, 1, 2, 3].map((i) => k[n][i] ?? was[n][i]) : was[n]); was = { ...was, ...k, r: hand('r'), l: hand('l') }; T.push(t); K.push(vector(was)); }
  const D = K.map((_, i) => { const d = new Float64Array(SIZE); if (i && i < K.length - 1) for (let c = 0; c < SIZE; c++) { const a = (K[i][c] - K[i - 1][c]) / (T[i] - T[i - 1]), b = (K[i + 1][c] - K[i][c]) / (T[i + 1] - T[i]); d[c] = a * b <= 0 ? 0 : (2 * a * b) / (a + b); } return d; }); // never beyond a key: no overshoot but what is keyed
  return { all, says, at(t) { t = clamp(t, 0, T[T.length - 1]); let i = 0; while (i < T.length - 2 && t > T[i + 1]) i++; const h = T[i + 1] - T[i], u = (t - T[i]) / h, a = u * u * (3 - 2 * u), p = u * (1 - u) * (1 - u) * h, q = -u * u * (1 - u) * h, o = new Float64Array(SIZE); for (let c = 0; c < SIZE; c++) o[c] = K[i][c] * (1 - a) + K[i + 1][c] * a + D[i][c] * p + D[i + 1][c] * q; return o; } };
}
const home = (o = {}) => ({ r: REST.r, l: REST.l, loose: 0, head: [0, 0, 0], ...o });

const CLIPS = {
  // Up from the belt, already turning; two turns, and the handle slaps into the palm.
  draw: keyed(0.8, [
    [0, { r: [[6.4, -14, 6.5], [-0.1, -0.35, 0.93], [-0.5, -0.8, -0.2], OPEN], l: [[-7, -14, 7], [0.3, 0.1, 0.95], [0.2, -0.95, 0.1], EASY], spin: -2.2, loose: 1 }],
    [0.24, { r: [[4.6, -6.6, 11.2], [-0.24, 0.9, 0.36], [-0.42, -0.12, -0.9], OPEN], spin: -1.35, loose: 1, head: [0.004, -0.006, 0.01] }],
    [0.42, { r: [[4.3, -6.0, 11.4], [-0.3, 0.92, 0.26], [-0.45, -0.2, -0.87], OPEN], l: [[-5.9, -8.2, 10], null, null, WIDE], spin: -0.55 }],
    [0.55, { r: [[4.9, -6.3, 11], [-0.32, 0.72, 0.6], [-0.3, -0.7, 0.4], HALF], spin: 0.03, loose: 0.3 }],
    [0.63, { r: [[5.3, -7.1, 10.4], [-0.3, 0.44, 0.85], [-0.1, -0.84, 0.54], FIST], l: [[-5.5, -7.6, 10.6], null, null, EASY], spin: 0, loose: 0, head: [-0.002, 0.007, -0.006] }], [0.8, home({ spin: 0 })]], [[0.02, 'air', 0.2, 1.7], [0.2, 'air', 0.17, 2.1], [0.4, 'air', 0.13, 2.4], [0.57, 'catch']]),
  // A look at it: the hand turns up and opens, the knife goes round the finger four times, quick and quicker, back once, and is caught.
  look: keyed(3.3, [
    [0, home({ spin: 0 })],
    [0.22, { r: [[4.4, -6.2, 11], [-0.3, 0.8, 0.5], [-0.35, -0.6, 0.2], HALF], spin: 0.1, loose: 0.4, l: [[-6.2, -8.6, 9.6], null, null, EASY] }],
    [0.42, { r: [[3.4, -5.6, 11.8], [-0.26, 0.93, 0.24], [-0.42, -0.2, -0.88], OPEN], spin: -0.35, loose: 1, l: [[-6.6, -9.6, 9.2], null, null, EASY] }],
    [0.72, { r: [[3.0, -5.1, 12], [-0.16, 0.97, 0.16], [-0.3, -0.14, -0.94], OPEN], spin: -1.35 }],
    [0.98, { r: [[3.3, -5.3, 11.8], [-0.3, 0.93, 0.2], [-0.44, -0.2, -0.87], OPEN], spin: -2.35 }],
    [1.22, { r: [[2.9, -5.0, 12], [-0.14, 0.97, 0.16], [-0.26, -0.14, -0.95], OPEN], spin: -3.35 }],
    [1.45, { r: [[3.2, -5.0, 11.8], [-0.28, 0.94, 0.2], [-0.4, -0.18, -0.9], OPEN], spin: -4.18 }],
    [1.62, { r: [[3.4, -4.7, 11.6], [-0.16, 0.95, 0.22], [-0.32, -0.12, -0.92], HALF], spin: -4.06, loose: 0.7 }],
    [1.72, { r: [[3.7, -5.3, 11.2], [-0.02, 0.96, 0.26], [-0.26, -0.2, -0.93], FIST], spin: -4, loose: 0, head: [0.004, 0.006, -0.008] }],
    [1.86, { r: [[3.4, -4.9, 11.5], [-0.1, 0.97, 0.2], [-0.2, -0.16, -0.95], FIST] }],
    [2.36, { r: [[3.0, -4.6, 11.8], [0.12, 0.97, 0.18], [0.12, -0.12, -0.98], FIST], spin: -4 }],
    [2.64, { r: [[3.8, -4.9, 11.5], [-0.3, 0.86, 0.4], [-0.75, -0.56, 0.0], FIST], spin: -4, head: [0, 0, 0] }],
    [2.95, { r: [[4.8, -5.2, 10.9], [-0.36, 0.62, 0.7], [-0.2, -0.76, 0.6], FIST], l: [[-5.7, -7.4, 10.4], null, null, WIDE] }], [3.3, home({ spin: -4 })]],
    [[0.36, 'air', 0.12, 1.9], [0.62, 'air', 0.15, 2.1], [0.86, 'air', 0.16, 2.25], [1.1, 'air', 0.17, 2.4], [1.34, 'air', 0.14, 2.5], [1.72, 'catch'], [2.4, 'cloth']]),
  // The other look: rolled over to the back of the hand, a fan to and fro, then two turns the other way.
  fan: keyed(2.7, [
    [0, home({ spin: 0 })],
    [0.25, { r: [[4.2, -5.6, 11.2], [-0.42, 0.7, 0.58], [-0.3, -0.72, 0.55], HALF], spin: -0.06, loose: 0.5, l: [[-6.2, -8.8, 9.6], null, null, EASY] }],
    [0.48, { r: [[3.6, -5.0, 11.8], [-0.3, 0.86, 0.4], [0.2, -0.36, 0.9], OPEN], spin: 0.45, loose: 1 }],
    [0.7, { r: [[3.9, -5.2, 11.8], [-0.14, 0.9, 0.4], [0.3, -0.36, 0.88], OPEN], spin: -0.12 }],
    [0.92, { r: [[3.5, -4.9, 11.9], [-0.32, 0.86, 0.38], [0.2, -0.34, 0.92], OPEN], spin: 0.55 }],
    [1.14, { r: [[3.8, -5.0, 11.8], [-0.16, 0.9, 0.36], [0.28, -0.32, 0.9], OPEN], spin: 0.25 }],
    [1.44, { r: [[3.4, -4.8, 12], [-0.3, 0.9, 0.3], [0.1, -0.3, 0.95], OPEN], spin: 1.25 }],
    [1.7, { r: [[3.8, -5.0, 11.8], [-0.2, 0.9, 0.36], [0.2, -0.36, 0.9], OPEN], spin: 2.02, loose: 1 }],
    [1.84, { r: [[4.3, -5.4, 11.4], [-0.3, 0.8, 0.5], [0, -0.56, 0.8], FIST], spin: 2, loose: 0, head: [-0.003, 0.006, 0.007] }],
    [2.2, { r: [[4.4, -5.6, 11.2], [-0.42, 0.72, 0.52], [-0.12, -0.6, 0.78], FIST], l: [[-5.7, -7.6, 10.4], null, null, WIDE], spin: 2, head: [0, 0, 0] }], [2.7, home({ spin: 2 })]],
    [[0.34, 'air', 0.12, 1.8], [0.58, 'air', 0.12, 2.1], [0.8, 'air', 0.12, 1.9], [1.24, 'air', 0.15, 2.1], [1.5, 'air', 0.16, 2.4], [1.8, 'catch']]),
  // Standing about: one quick turn without looking.
  flick: keyed(0.95, [
    [0, home({ spin: 0 })], [0.16, { r: [[4.9, -6.3, 10.5], [-0.28, 0.68, 0.68], [-0.12, -0.7, 0.7], HALF], spin: 0.08, loose: 0.6 }],
    [0.28, { r: [[4.7, -6.0, 10.8], [-0.24, 0.76, 0.6], [0, -0.6, 0.8], OPEN], spin: -0.25, loose: 1 }],
    [0.56, { r: [[4.9, -6.1, 10.7], [-0.3, 0.72, 0.62], [-0.06, -0.62, 0.78], OPEN], spin: -0.96, loose: 1 }],
    [0.66, { r: [[5.2, -6.8, 10.3], [-0.3, 0.5, 0.8], [-0.1, -0.8, 0.6], FIST], spin: -1, loose: 0 }], [0.95, home({ spin: -1 })]], [[0.24, 'air', 0.1, 2.1], [0.6, 'catch', 0.6]]),
  // The heavy one: drawn back beside the ear, then down and through with the weight of the shoulder.
  stab: keyed(0.84, [
    [0, home({ spin: 0 })], [0.1, { r: [[5.0, -2.6, 9.6], ...held([-0.05, 0.98, 0.1], [0.1, 0.1, 1]), FIST], l: [[-3.8, -5.2, 13], [0.36, 0.7, 0.62], [0.3, -0.6, 0.74], WIDE], head: [-0.012, 0.012, -0.02] }],
    [0.19, { r: [[5.3, -1.1, 9.2], ...held([0.02, 0.9, -0.45], [-0.12, 0.42, 0.9]), FIST], head: [-0.016, 0.016, -0.026] }],
    [0.265, { r: [[1.7, -2.6, 16.4], ...held([-0.25, 0.8, 0.5], [-0.42, -0.5, 0.76]), FIST], l: [[-7.2, -7.2, 9], [0.4, 0.3, 0.86], [0.2, -0.9, 0.36], CLAW], head: [0.012, -0.016, 0.022] }],
    [0.34, { r: [[-0.6, -4.2, 16.6], ...held([-0.4, 0.7, 0.62], [-0.62, -0.72, 0.34]), FIST], head: [0.016, -0.02, 0.028] }],
    [0.48, { r: [[-1.4, -4.8, 13.6], ...held([-0.52, 0.62, 0.6], [-0.1, -0.78, 0.7]), FIST], l: [[-6.6, -6.8, 9.4], null, null, CLAW] }],
    [0.64, { r: [[2.6, -5.0, 11.4], [-0.4, 0.5, 0.78], [-0.2, -0.8, 0.5], FIST], head: [0, 0, 0] }], [0.84, home({ spin: 0 })]]),
};
// The recorded cuts: which one, when it leaves the rest and when it is home again, how the hand's path is laid into the view, and where the other hand goes.
const CUTS = { shoot1: { name: 'fore', out: 0.055, back: 0.25, to: [0.6, -1.6, 10.6], by: [0.72, 0.3, 0.3], l: [[-7.2, -8.4, 8.8], [0.42, 0.3, 0.86], [0.2, -0.9, 0.36], CLAW], roll: 1 }, slash2: { name: 'step', out: 0.055, back: 0.25, to: [0, -2.4, 10.6], by: [0.62, 0.34, 0.3], l: [[-5.4, -8.2, 10], [0.5, 0.36, 0.78], [0.1, -0.88, 0.46], CLAW], roll: -1 }, slash3: { name: 'up', out: 0.055, back: 0.3, to: [0.8, -1.2, 10.6], by: [0.62, 0.36, 0.3], l: [[-7.6, -7.6, 8.8], [0.42, 0.34, 0.84], [0.2, -0.9, 0.36], WIDE], roll: 1 } };
export const STROKE = { shoot1: 'fore', slash2: 'step', slash3: 'up', stab: 'spin' };

export class Knife {
  constructor(scene, strikes, sound) {
    Object.assign(this, { strikes, sound, on: 0, clip: 'idle', t: 0, seam: 1, span: 0.18, lag: 0, still: 0, next: 6, clock: 0, run: 0, twist: 0, looks: 0, from: vector(REST), now: vector(REST), head: { yaw: 0, pitch: 0, roll: 0 }, flow: V(), speed: 0 }); this.cuts = {};
    // the edge draws a thin bright sheet through the air
    const n = (this.rows = 36), g = (this.sheet = new THREE.BufferGeometry()); this.path = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('fade', new THREE.BufferAttribute(new Float32Array(n * 2), 1).setUsage(THREE.DynamicDrawUsage)); const ix = []; for (let i = 0; i < n - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(ix);
    const m = airy(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })); m.colorNode = vec3(0.86, 0.93, 1); m.opacityNode = attribute('fade', 'float').mul(this.glow = uniform(0.34)); this.air = new THREE.Mesh(g, m); this.air.frustumCulled = false; this.air.visible = false; this.air.renderOrder = 5; scene.add(this.air);
  }
  get busy() { return this.clip !== 'idle' && this.clip !== 'flick'; }

  #start(clip, span) { this.from = this.now.slice(); this.clip = clip; this.t = 0; this.lag = 0; this.seam = 0; this.span = span; const to = this.#sample(0)[SPIN]; this.from[SPIN] -= Math.round(this.from[SPIN] - to); }

  #sample(t) {
    const c = CUTS[this.clip]; if (!c) return (CLIPS[this.clip] ?? { at: () => vector(REST) }).at(t);
    const m = this.strikes.clips[c.name], v = m.view, f = clamp(m.hit + (t < c.out ? -4 : t < 0.17 ? -4 + (8 * (t - c.out)) / (0.17 - c.out) : 4 + (t - 0.17) * 16), 0, v.length - 1.001), i = Math.floor(f), u = f - i, r = (k) => v[i][k] * (1 - u) + v[i + 1][k] * u, o = vector(REST), w = ease(t / c.out) * (1 - ease((t - 0.165) / c.back)), at = [0, 1, 2].map((k) => (r(k) / INCH) * c.by[k] + c.to[k]); at[2] = Math.max(9.5, at[2]); for (const k of [0, 1]) { const e = at[2] * (k ? (at[k] > 0 ? 0.34 : 0.21) : 0.52); at[k] = e * Math.tanh(at[k] / e); } // what was recorded, in metres, laid into the view
    for (let k = 0; k < 3; k++) { o[k] += (at[k] - o[k]) * w; o[3 + k] += (r(3 + k) - o[3 + k]) * w; o[6 + k] += (r(6 + k) - o[6 + k]) * w; }
    const l = new Float64Array(HAND), z = ease(t / 0.1) * (1 - ease((t - 0.24) / 0.24)); write(l, 0, c.l); for (let k = 0; k < HAND; k++) o[HAND + k] += (l[k] - o[HAND + k]) * z; return o;
  }

  // One step of the clock. f: the trigger. `held`: time stops for an instant when it lands.
  step(dt, f, { up, first, held, run, phase, move, calm }) {
    this.on = damp(this.on, up ? 1 : 0, up ? 13 : 16, dt); if (this.on < 0.003) { this.on = 0; this.still = 0; } this.clock += dt; this.run = damp(this.run, run, 9, dt); if (held) { this.lag += dt; } const length = CLIPS.draw.all;
    let clip = 'idle', t = 0; if (f.draw > 0) { clip = 'draw'; t = length - f.draw; } else if (f.check > 0) { clip = this.clip === 'fan' || (this.clip !== 'look' && this.looks % 2) ? 'fan' : 'look'; t = 3.3 - f.check; if (clip === 'fan' && t > CLIPS.fan.all) { clip = 'idle'; f.check = 0; } } else if (f.age < (BLOWS[STROKE[f.cut]]?.all ?? 0) + this.lag) { clip = f.cut; t = f.age; if (this.clip === clip && f.age < this.t - 0.05) this.#start(clip, 0.05); }
    this.still = clip === 'idle' && calm && !run ? this.still + dt : 0; if (clip === 'idle' && this.still > this.next) { if (this.clip !== 'flick') { this.#start('flick', 0.05); this.said = -1; } if ((this.t += dt) < CLIPS.flick.all) { clip = 'flick'; t = this.t; } else { this.still = 0; this.next = 5 + 7 * Math.random(); } }
    if (clip !== this.clip) { if (this.clip === 'look' || this.clip === 'fan') this.looks++; const cut = !!STROKE[clip]; this.#start(clip, clip === 'draw' ? 0.001 : cut ? 0.045 : clip === 'idle' ? 0.2 : 0.14); this.said = -1; if (cut) this.next = 5 + 5 * Math.random(); }
    this.t = t = Math.max(0, t - this.lag); this.seam = Math.min(1, this.seam + dt / this.span); const o = this.#sample(t);
    if (this.seam < 1) { const u = ease(this.seam); for (let i = 0; i < SIZE; i++) o[i] = this.from[i] * (1 - u) + o[i] * u; }
    for (const [at, what, a, b] of CLIPS[clip]?.says ?? []) if (at > this.said && at <= t) this.sound(what, a, b); this.said = t;
    const was = this.now, d = dt > 0 ? 1 / dt : 0; this.flow.lerp(V((o[0] - was[0]) * d, (o[1] - was[1]) * d, (o[2] - was[2]) * d), 1 - Math.exp(-dt * 40)); this.now = o.slice();
    // The rest is alive: breath, a slow drift of each hand, now and then a firmer hold; walking and running swing them.
    const n = this.clock, q = clip === 'idle' || clip === 'flick' ? 1 : 0.35, br = Math.sin(n * 1.7), R = this.run, beat = Math.sin(phase), two = Math.cos(phase * 2); this.quiet = damp(this.quiet ?? 1, q, 8, dt); const k = this.quiet;
    o[0] += k * (0.09 * Math.sin(n * 0.83) + 0.05 * Math.sin(n * 1.9 + 1)); o[1] += k * (0.13 * br + 0.05 * Math.sin(n * 1.1)); o[2] += k * 0.1 * Math.sin(n * 0.97 + 2); o[4] += k * 0.035 * Math.sin(n * 0.9 + 0.6); o[3] += k * 0.03 * Math.sin(n * 1.27);
    o[HAND] += k * (0.13 * Math.sin(n * 0.71 + 2)); o[HAND + 1] += k * (0.15 * Math.sin(n * 1.7 - 0.5)); o[HAND + 4] += k * 0.05 * Math.sin(n * 0.8 + 3); const grip = Math.max(0, Math.sin(n * 0.52)) ** 8; for (let i = 0; i < 4; i++) { o[HAND + 9 + i * 4 + 1] += k * 0.07 * Math.sin(n * 0.9 - i * 0.55); o[9 + i * 4 + 2] += (i ? k : 0) * (0.05 * grip - 0.03 * Math.sin(n * 1.7 - i * 0.4)); }
    const w = move * (1 - R) * k; o[0] += w * 0.35 * beat; o[1] += w * 0.22 * two; o[HAND] += w * 0.35 * beat; o[HAND + 1] -= w * 0.22 * two; o[2] += w * 0.5 * beat; o[HAND + 2] -= w * 0.5 * beat;
    if (R > 0.003) { const g = R * k; o[0] += g * (0.6 - 0.9 * beat); o[1] += g * (-0.3 + 1.5 * beat + 0.4 * two); o[2] += g * (0.4 + 3.2 * beat); o[4] += g * 0.3 * beat; o[HAND] += g * (-0.4 - 0.9 * beat); o[HAND + 1] += g * (0.1 - 1.5 * beat + 0.4 * two); o[HAND + 2] -= g * 3.2 * beat; o[HAND + 4] -= g * 0.3 * beat; for (let i = 0; i < 4; i++) for (let j = 1; j < 4; j++) o[HAND + 9 + i * 4 + j] += g * 0.45; }
    this.far = first ? 0 : 1; this.out = o; const c = this.head, a = first ? 1 : 0.4, cut = STROKE[clip] && clip !== 'stab' ? 1 : 0; // the head goes a little with the arm
    c.yaw = damp(c.yaw, a * (o[HEAD] - cut * clamp(this.flow.x * 0.000055, -0.017, 0.017)), 24, dt); c.pitch = damp(c.pitch, a * (o[HEAD + 1] + cut * clamp(this.flow.y * 0.00005, -0.014, 0.014)), 24, dt); c.roll = damp(c.roll, a * (o[HEAD + 2] - cut * clamp(this.flow.x * 0.00008, -0.026, 0.026)), 18, dt);
    this.twist = damp(this.twist, STROKE[clip] ? clamp(-(o[0] - 5) * 0.035, -0.3, 0.42) : 0, 16, dt);
  }

  // Both arms, the fingers and the knife. `root`: the frame the hands move in. `arms`: 1 here, 0 where a recorded strike has them already.
  pose(body, guns, arms) {
    const o = this.out, on = this.on, W = guns.root.matrixWorld, turn = Q().setFromRotationMatrix(new THREE.Matrix4().extractRotation(W)), w = on * arms; if (!o || !on) return;
    for (const A of body.arm) {
      const s = A.k ? 0 : HAND, v = (i, to) => to.set(-o[s + i], o[s + i + 1], o[s + i + 2]);
      if (w > 0.004) {
        const goal = v(0, V()); goal.y -= (1 - on) * 11 + this.far * 5.5; goal.z += this.far * 2; goal.applyMatrix4(W); const along = v(3, V()).normalize(), palm = v(6, V()); palm.addScaledVector(along, -palm.dot(along)).normalize(); const across = palm.cross(along).multiplyScalar(A.k ? 1 : -1);
        const hand = turn.clone().multiply(basis(along, across)).multiply(A.frame.clone().invert()).multiply(body.rest[A.s + 'Hand'].q), hint = V(A.k ? -0.42 : 0.42, -0.95, -0.25).applyQuaternion(turn); body.limb(A, goal, hand, hint, w); A.hand.updateMatrixWorld(true); A.miss = w > 0.99 ? A.hand.getWorldPosition(new THREE.Vector3()).distanceTo(goal) : 0;
      }
      A.thumb ??= (() => { let up = Q(); return A.curl[4].map(({ l }, j) => { const base = up.clone().multiply(l), q = Q().setFromUnitVectors(V(1).applyQuaternion(base).normalize(), V(...THUMB[j]).normalize()).multiply(base), own = up.clone().invert().multiply(q); up = q; return own; }); })();
      A.fingers.forEach((bs, n) => bs.forEach((b, j) => { const c = A.curl[n][j], i = s + 9 + n * 4, l = c.l.clone(); if (n === 4) l.slerp(A.thumb[j], clamp(o[i], 0, 1)); else if (!j) l.multiply(Q().setFromAxisAngle(A.spread[n], o[i])); b.quaternion.slerp(l.multiply(Q().setFromAxisAngle(c.axis, o[i + 1 + j])), on); }));
      A.hand.updateMatrixWorld(true);
    }
    // In the ring: across the first piece of the index finger, near its middle joint.
    const A = body.arm[1], [b, nextb] = A.fingers[0], F = (this.fit ??= this.#mount(body, A)), p = wp(b), to = wp(nextb), q = wq(b).multiply(F), spin = o[SPIN] * 2 * PI, swung = q.clone().multiply(Q().setFromAxisAngle(V(0, 0, 1), spin + TILT[2])).multiply(Q().setFromAxisAngle(V(1), TILT[0] * (1 - o[LOOSE]))).multiply(Q().setFromAxisAngle(V(0, 1), TILT[1] * (1 - o[LOOSE])));
    const at = p.lerp(to, SEAT.t + (0.72 - SEAT.t) * o[LOOSE]).addScaledVector(V(1).applyQuaternion(swung), INCH * (SEAT.x + o[LOOSE] * 0.13)).addScaledVector(V(0, 1).applyQuaternion(swung), INCH * SEAT.y * (1 - o[LOOSE])), M = new THREE.Matrix4().compose(at, swung, V(INCH, INCH, INCH));
    guns.now.bones[guns.now.main].matrix.copy(W).invert().multiply(M); this.at = M;
  }
  #mount(body, A) { const R = body.rest, n = (b) => R[b.name.replace('mixamorig', '')], b = A.fingers[0][0], d = n(A.fingers[0][1]).p.clone().sub(n(b).p).normalize(), x = n(A.fingers[3][0]).p.clone().sub(n(A.fingers[0][0]).p); x.addScaledVector(d, -x.dot(d)).normalize(); const z = d.clone().negate(), y = z.clone().cross(x); return n(b).q.clone().invert().multiply(Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))); }

  // The sheet of air behind the edge, kept in the frame of the eyes so that looking round doesn't smear it.
  trail(dt, eye, show) {
    const cut = STROKE[this.clip], b = cut && BLOWS[cut], live = show && b && this.on > 0.5 && this.t > b.hit - 0.1 && this.t < b.hit + 0.1, P = this.path; for (const x of P) x.age += dt; while (P.length && P[P.length - 1].age > 0.1) P.pop();
    if (live && this.at) { const inv = eye.clone().invert().multiply(this.at); P.unshift({ age: 0, a: V(3.4, 0.1, 0).applyMatrix4(inv), b: V(6.8, 0.92, 0).applyMatrix4(inv) }); }
    this.air.visible = P.length > 2; if (!this.air.visible) return; const p = this.sheet.attributes.position, f = this.sheet.attributes.fade, v = V(); const n = P.length - 1, on = (k, j, u, to) => { const [a, b, c, d] = [-1, 0, 1, 2].map((q) => P[clamp(j + q, 0, n)][k]); return to.copy(b).multiplyScalar(2).addScaledVector(c.clone().sub(a), u).addScaledVector(a.clone().multiplyScalar(2).addScaledVector(b, -5).addScaledVector(c, 4).sub(d), u * u).addScaledVector(b.clone().multiplyScalar(3).sub(a).addScaledVector(c, -3).add(d), u * u * u).multiplyScalar(0.5); }, x = { a: V(), b: V() };
    for (let i = 0; i < this.rows; i++) { const q = (i / (this.rows - 1)) * n, j = Math.min(n - 1, Math.floor(q)), age = P[j].age + (P[j + 1].age - P[j].age) * (q - j), k = (1 - clamp(age / 0.1, 0, 1)) ** 2 * clamp(P[j].b.distanceTo(P[j + 1].b) / 0.05, 0, 1) * (1 - i / (this.rows - 1)); on('a', j, q - j, x.a); on('b', j, q - j, x.b); v.copy(x.a).applyMatrix4(eye); p.setXYZ(i * 2, v.x, v.y, v.z); v.copy(x.b).applyMatrix4(eye); p.setXYZ(i * 2 + 1, v.x, v.y, v.z); f.setX(i * 2, 0); f.setX(i * 2 + 1, k); } p.needsUpdate = f.needsUpdate = true;
  }
}
// How the closed fist holds it: where along the finger the ring sits, and the small turns that lay the handle into the palm.
export const SEAT = { t: 0.5, x: 0, y: 0 }, TILT = [0, -0.24, 0.14];
