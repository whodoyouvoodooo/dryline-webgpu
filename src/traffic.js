// Cars in the streets under the roofs. Every street is one way; a car keeps its distance to the one ahead (the intelligent driver model)
// and stops at the lights, which turn for all of one direction at once. Cars that leave the picture come in again at the other end.
import * as THREE from 'three/webgpu';
import { KIT, ORANGE } from './props.js';

const KINDS = ['sedan', 'hatch', 'suv', 'sport', 'taxi', 'pickup', 'van'], REACH = 5, PHASE = 13, CLEAR = 3.4, hash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x165667b1, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
export class Traffic {
  constructor(props, block, room) { Object.assign(this, { props, S: block, room, t: 0, streets: new Map(), on: true, near: 1e9, M: new THREE.Matrix4(), v: new THREE.Vector3() }); for (const k of KINDS) { const s = props.set(k, 90, false); s.own = true; s.n = 0; } this.long = 2 * (REACH + 0.5) * block; }
  // Which direction may drive: 0 along x, 1 along z, -1 nobody while the crossing empties.
  get go() { const t = this.t % (2 * (PHASE + CLEAR)); return t < PHASE ? 0 : t < PHASE + CLEAR ? -1 : t < 2 * PHASE + CLEAR ? 1 : -1; }
  #street(axis, n) {
    const key = axis * 100000 + n; let s = this.streets.get(key); if (s) return s; const r = (k) => hash(n * 7 + axis, k), cars = []; let at = r(1) * 20; for (let k = 0; at < this.long - 12; k++) { const kind = KINDS[Math.floor(r(k * 5 + 2) * KINDS.length)], q = r(k * 5 + 3), grey = 1.7 + r(k * 5 + 5) * 3.6; cars.push({ kind, s: at, v: 6, want: 8 + 5 * r(k * 5 + 4), half: KIT.get(kind).size[2] / 2, paint: q < 0.16 ? ORANGE.map((x) => x * 6.4) : q < 0.3 ? [1.3, 2.3, 3.3] : [grey, grey, grey * 1.02] }); at += 9 + 34 * r(k * 5 + 6); }
    s = { axis, n, way: r(9) < 0.5 ? 1 : -1, cars }; this.streets.set(key, s); return s;
  }
  step(dt, at) {
    if (!this.on || !this.room()) { if (this.shown) { for (const k of KINDS) this.props.sets.get(k).mesh.count = 1; this.shown = false; } this.near = 1e9; return; } this.shown = true; dt = Math.min(dt, 0.05); this.t += dt; const { S, long, go } = this, P = [at.x, at.z], list = []; this.near = 1e9; for (const k of KINDS) this.props.sets.get(k).n = 1;
    for (const axis of [0, 1]) { const mid = Math.round(P[1 - axis] / S - 0.5); for (let n = mid - REACH; n <= mid + REACH; n++) list.push(this.#street(axis, n)); } const live = new Set(list); for (const [k, s] of this.streets) if (!live.has(s)) this.streets.delete(k);
    for (const s of list) {
      const from = P[s.axis] - long / 2, side = (s.n + 0.5) * S, l = s.cars; for (const c of l) { const u = (((c.s - from) % long) + long) % long; c.s = from + u; c.u = s.way > 0 ? u : long - u; } l.sort((a, b) => b.u - a.u); // the first in the row leads
      l.forEach((c, i) => {
        const lead = l[i - 1]; let gap = lead ? lead.u - c.u - lead.half - c.half : 1e3, dv = lead ? c.v - lead.v : 0; if (i && gap < 0.4) { c.v = 0; }
        const x = c.s * s.way, next = (Math.floor((x - S / 2 * s.way + c.half + 3.2) / S) + 1) * S + (S / 2) * s.way - 3.2 - x - c.half; if (go !== s.axis && next < gap && next < 30 && (next > (c.v * c.v) / 9 - 0.5 || c.v < 1)) { gap = Math.max(0.05, next); dv = c.v; }
        const keep = 1.6 + Math.max(0, c.v * 1.1 + (c.v * dv) / 5.1), a = 1.9 * (1 - (c.v / c.want) ** 4 - (keep / Math.max(0.3, gap)) ** 2); c.v = Math.max(0, c.v + Math.max(-8, a) * dt); c.s += c.v * dt * s.way; c.u += c.v * dt;
        const set = this.props.sets.get(c.kind); if (set.n >= set.most) return; const X = s.axis ? side : c.s, Z = s.axis ? c.s : side, turn = s.axis ? (s.way > 0 ? 0 : 2) : s.way > 0 ? 1 : 3; this.M.makeRotationY((turn * Math.PI) / 2).setPosition(X, 0, Z); set.mesh.setMatrixAt(set.n, this.M); const { coat, paint } = set.mesh.geometry.attributes; coat.array.set(c.paint, set.n * 3); paint.array.set(c.paint, set.n * 3); set.n++; const d = Math.hypot(X - at.x, Z - at.z); if (d < this.near) { this.near = d; this.closest = c; }
      });
    }
    for (const k of KINDS) { const s = this.props.sets.get(k), g = s.mesh.geometry.attributes; s.mesh.count = s.n; s.mesh.instanceMatrix.needsUpdate = g.coat.needsUpdate = g.paint.needsUpdate = true; }
  }
}
