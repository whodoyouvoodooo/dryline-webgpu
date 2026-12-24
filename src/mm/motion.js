// The larger motion set (tools/mocap.py) in a compact form: rotations as 16-bit quaternions, velocities
// worked out from neighbouring frames when a pose is read, and matching features ready made.
import { Database } from './database.js';
import { qmulinv, qabs, qToScaledAngleAxis, scale } from './math.js';

export class Motion extends Database {
  static parse(buffer, more) { // the file may come in two parts
    if (more) { const all = new Uint8Array(buffer.byteLength + more.byteLength); all.set(new Uint8Array(buffer)); all.set(new Uint8Array(more), buffer.byteLength); buffer = all.buffer; }
    const n0 = new DataView(buffer).getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n0))), db = new Motion();
    let o = 8 + n0; const take = (T, n) => { const a = new T(buffer, o, n); o += a.byteLength; return a; }, n = head.frames, nb = head.parents.length;
    db.nframes = n; db.nbones = nb; db.parents = Int32Array.from(head.parents); db.bones = head.bones; db.clips = head.clips;
    db.rangeStarts = head.clips.map((c) => c.start); db.rangeStops = head.clips.map((c) => c.stop); db.rangeTags = head.clips.map((c) => c.tag);
    db.move = take(Float32Array, n * 5); db.features = head.packed ? new Float32Array(n * 27) : take(Float32Array, n * 27); if (head.packed) { const s = take(Int16Array, n * 27), F = db.features, k = 1 / head.packed; for (let i = 0; i < s.length; i++) F[i] = s[i] * k; } db.quats = take(Int16Array, n * nb * 4); db.contacts = take(Uint8Array, n * 2); db.ok = take(Uint8Array, n);
    db.ncontacts = 2; db.nfeatures = 27; db.featOffset = Float32Array.from(head.offset); db.featScale = Float32Array.from(head.scale);
    // the fastest steady speed of each kind of movement; anything beyond plays the strides faster
    db.top = db.speeds();
    db.buildBounds(); return db;
  }

  speeds() { const top = {}; for (const t of new Set(this.rangeTags)) { const v = []; this.clips.forEach((c) => { if (c.tag === t) for (let i = c.start; i < c.stop - 6; i += 6) if (this.ok[i]) v.push(Math.hypot(this.move[i * 5 + 30] - this.move[i * 5], this.move[i * 5 + 31] - this.move[i * 5 + 1]) * 10); }); v.sort((a, b) => a - b); top[t] = v[Math.floor(v.length * 0.97)]; } return top; }

  p(f, b) { const m = this.move, i = f * 5; return b === 0 ? [m[i], 0, m[i + 1]] : b === 1 ? [m[i + 2], m[i + 3], m[i + 4]] : [...this.bones[b]]; }
  r(f, b) { const q = this.quats, i = (f * this.nbones + b) * 4, a = q[i], x = q[i + 1], y = q[i + 2], z = q[i + 3], k = 1 / Math.hypot(a, x, y, z); return [a * k, x * k, y * k, z * k]; }
  #around(f) { const c = this.clipAt(f); return [Math.max(f - 1, this.rangeStarts[c]), Math.min(f + 1, this.rangeStops[c] - 1)]; }
  v(f, b) { if (b > 1) return [0, 0, 0]; const [a, c] = this.#around(f), k = 60 / Math.max(1, c - a), p = this.p(a, b), q = this.p(c, b); return [(q[0] - p[0]) * k, (q[1] - p[1]) * k, (q[2] - p[2]) * k]; }
  av(f, b) { const [a, c] = this.#around(f); return scale(qToScaledAngleAxis(qabs(qmulinv(this.r(c, b), this.r(a, b)))), 60 / Math.max(1, c - a)); }
}
