// A run over the roofs against the clock: ten posts of light, the next one always in sight. The best time for a run is kept, and with it the
// way it was run, which goes along as a ghost.
import * as THREE from 'three/webgpu';
import { positionLocal, float, smoothstep, vec3, uniform } from 'three/tsl';
const KEY = 'dryline-run', POSTS = 10, S = 25, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`, dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export class Route {
  constructor(scene, range, el, moment, say) {
    Object.assign(this, { range, moment, say, on: false, best: {} }); try { this.best = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* private window */ }
    const beam = (k) => { const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }); m.colorNode = vec3(1, 0.3, 0.02).mul(k); m.opacityNode = smoothstep(0, 1, positionLocal.y).oneMinus().mul(k > 1 ? 0.5 : 0.25).add(smoothstep(0, 0.035, positionLocal.y).oneMinus()); const o = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0), m); o.scale.setScalar(1e-4); o.frustumCulled = false; o.renderOrder = 4; scene.add(o); return o; };
    this.beams = [beam(1.5), beam(0.5)]; const gm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, opacity: 0.32, color: 0xffa54a, blending: THREE.AdditiveBlending }); this.ghost = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.15, 6, 14).translate(0, 0.83, 0), gm); this.ghost.scale.setScalar(1e-4); this.ghost.frustumCulled = false; scene.add(this.ghost);
    this.text = document.createElement('div'); this.text.id = 'run'; this.text.hidden = true; el.append(this.text);
  }
  // From block to block, never up more than she can climb and never down more than she can roll out of.
  plan(i, j) {
    const c = this.range.city, r = dice(c.set.seed * 7919 + i * 131 + j * 17), out = [], seen = new Set([`${i},${j}`]); let way = Math.floor(r() * 4); const D = [[1, 0], [0, 1], [-1, 0], [0, -1]]; let a = c.plan(i, j);
    while (out.length < POSTS) { const l = [way, way, (way + 1) % 4, (way + 3) % 4].map((w) => [w, r()]).sort((x, y) => x[1] - y[1]); let next = null; for (const [w] of l) { const b = c.plan(a.i + D[w][0], a.j + D[w][1]), up = this.#deck(b) - this.#deck(a); if (b.tall || seen.has(`${b.i},${b.j}`) || up > 4 || up < -9) continue; next = b; way = w; break; } if (!next) { for (const [x, z] of D) { const b = c.plan(a.i + x, a.j + z); if (!b.tall && !seen.has(`${b.i},${b.j}`)) { next = b; break; } } } if (!next) break; seen.add(`${next.i},${next.j}`); out.push(this.#spot(next)); a = next; } return out;
  }
  #deck(b) { return this.range.city.top(b, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); }
  #spot(b) { const c = this.range.city, all = c.full(b), mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2; for (let k = 0; k < 60; k++) { const a = k * 2.4, r = Math.sqrt(k) * 0.95, x = mx + Math.cos(a) * r, z = mz + Math.sin(a) * r, y = c.top(b, x, z); if (all.some((o) => o.max[1] > y + 0.1 && o.min[1] < y + 2 && x > o.min[0] - 1 && x < o.max[0] + 1 && z > o.min[2] - 1 && z < o.max[2] + 1)) continue; return V(x, y, z); } return V(mx, c.top(b, mx, mz), mz); }
  toggle(player) {
    if (!this.range.endless) { this.moment('Runs are on the rooftops: open the game with ?map=rooftops'); return; } if (this.on) { this.stop(); this.moment('Run stopped'); return; }
    const i = Math.round(player.p[0] / S), j = Math.round(player.p[2] / S); this.posts = this.plan(i, j); if (this.posts.length < 3) { this.moment('No way across from here'); return; } this.id = [this.range.city.set.seed, i, j, ...['height', 'gap', 'clutter', 'run'].map((k) => this.range.city.set[k])].join('_'); this.from = [...player.p]; Object.assign(this, { on: true, t: 0, at: 0, going: false, path: [], splits: [], mark: 0 }); this.old = this.best[this.id]; this.text.hidden = false; this.say('click', 0.4, 0.8); this.moment(this.old ? `Best ${clock(this.old.time)}. The clock starts when you move` : 'The clock starts when you move');
  }
  stop() { this.on = false; this.text.hidden = true; for (const o of [...this.beams, this.ghost]) o.scale.setScalar(1e-4); }
  step(dt, player) {
    if (!this.on) return; const p = player.p; if (!this.going) { if (Math.hypot(p[0] - this.from[0], p[2] - this.from[2]) > 0.4) this.going = true; } else this.t += dt;
    this.beams.forEach((o, k) => { const q = this.posts[this.at + k]; if (!q) return o.scale.setScalar(1e-4); o.position.copy(q); o.scale.set(k ? 0.6 : 1.05, 26, k ? 0.6 : 1.05); }); const q = this.posts[this.at];
    if (this.going) { while (this.path.length * 0.1 <= this.t && this.path.length < 3000) this.path.push(p.map((x) => Math.round(x * 100) / 100)); const l = this.old?.path; if (l) { const f = this.t * 10, i = Math.floor(f); if (i < l.length - 1) { this.ghost.scale.setScalar(1); this.ghost.position.set(...l[i].map((x, k) => x + (l[i + 1][k] - x) * (f - i))); } else this.ghost.scale.setScalar(1e-4); } }
    if (Math.hypot(p[0] - q.x, p[2] - q.z) < 1.7 && p[1] > q.y - 1 && p[1] < q.y + 3.5) { this.splits.push(this.t); this.at++; const o = this.old?.splits?.[this.at - 1], d = o === undefined ? '' : `  ${this.t < o ? '−' : '+'}${Math.abs(this.t - o).toFixed(2)}`; this.say('ping', 0.3, 0.9 + this.at * 0.05); if (this.at < this.posts.length) this.moment(`${this.at} of ${this.posts.length}${d}`); else return this.#done(); }
    const n = this.posts[this.at], far = Math.hypot(n.x - p[0], n.z - p[2]); this.text.textContent = `${clock(this.t)}   ${this.at + 1}/${this.posts.length}   ${Math.round(far)} m${Math.abs(n.y - p[1]) > 1.5 ? (n.y > p[1] ? ' up' : ' down') : ''}${this.old ? `   best ${clock(this.old.time)}` : ''}`;
  }
  #done() { const better = !this.old || this.t < this.old.time, last = clock(this.t); if (better) { this.best[this.id] = { time: Math.round(this.t * 100) / 100, splits: this.splits.map((x) => Math.round(x * 100) / 100), path: this.path }; const k = Object.keys(this.best); while (k.length > 8) delete this.best[k.shift()]; try { localStorage.setItem(KEY, JSON.stringify(this.best)); } catch { /* full or private */ } } this.moment(better && this.old ? `${last}, a new best` : better ? `${last}. That is the time to beat` : `${last}, best ${clock(this.old.time)}`); this.last = this.t; this.won = (this.won ?? 0) + 1; this.stop(); }
}
