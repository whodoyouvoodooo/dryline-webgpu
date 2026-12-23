// Motion database: loading, matching features and accelerated search.
// Ported from orangeduck/Motion-Matching database.h (MIT).
import { qmul, qmulv, qinvmulv, add, cross } from './math.js';

export const Bone = {
  Entity: 0, Hips: 1,
  LeftUpLeg: 2, LeftLeg: 3, LeftFoot: 4, LeftToe: 5,
  RightUpLeg: 6, RightLeg: 7, RightFoot: 8, RightToe: 9,
  Spine: 10, Spine1: 11, Spine2: 12, Neck: 13, Head: 14,
  LeftShoulder: 15, LeftArm: 16, LeftForeArm: 17, LeftHand: 18,
  RightShoulder: 19, RightArm: 20, RightForeArm: 21, RightHand: 22,
};
export const BoneNames = Object.keys(Bone);

const BOUND_SM = 16;
const BOUND_LR = 64;

export class Database {
  static parse(buffer) {
    const dv = new DataView(buffer);
    let o = 0;
    const int = () => { const v = dv.getInt32(o, true); o += 4; return v; };
    const f32 = (n) => { const a = new Float32Array(buffer.slice(o, o + n * 4)); o += n * 4; return a; };
    const arr2 = (comp) => { const r = int(), c = int(); return { rows: r, cols: c, data: f32(r * c * comp) }; };
    const arr1i = () => { const n = int(); const a = new Int32Array(buffer.slice(o, o + n * 4)); o += n * 4; return a; };

    const db = new Database();
    const pos = arr2(3);
    db.nframes = pos.rows;
    db.nbones = pos.cols;
    db.pos = pos.data;
    db.vel = arr2(3).data;
    db.rot = arr2(4).data; // w x y z
    db.angvel = arr2(3).data;
    db.parents = arr1i();
    db.rangeStarts = arr1i();
    db.rangeStops = arr1i();
    const cr = int(), cc = int();
    db.contacts = new Uint8Array(buffer.slice(o, o + cr * cc));
    db.ncontacts = cc;
    o += cr * cc;
    return db;
  }

  // Accessors returning plain arrays
  p(f, b) { const i = (f * this.nbones + b) * 3; return [this.pos[i], this.pos[i + 1], this.pos[i + 2]]; }
  v(f, b) { const i = (f * this.nbones + b) * 3; return [this.vel[i], this.vel[i + 1], this.vel[i + 2]]; }
  r(f, b) { const i = (f * this.nbones + b) * 4; return [this.rot[i], this.rot[i + 1], this.rot[i + 2], this.rot[i + 3]]; }
  av(f, b) { const i = (f * this.nbones + b) * 3; return [this.angvel[i], this.angvel[i + 1], this.angvel[i + 2]]; }

  pose(f) {
    const P = [], V = [], R = [], A = [];
    for (let b = 0; b < this.nbones; b++) { P.push(this.p(f, b)); V.push(this.v(f, b)); R.push(this.r(f, b)); A.push(this.av(f, b)); }
    return { pos: P, vel: V, rot: R, angvel: A };
  }

  clipAt(frame) {
    const s = this.rangeStarts; let a = 0, b = s.length - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (s[m] <= frame) a = m; else b = m - 1; }
    return a;
  }

  // What kind of movement a frame belongs to (1 standing, 2 crouched).
  tagAt(frame) { return this.rangeTags ? this.rangeTags[this.clipAt(frame)] : 1; }

  trajectoryIndexClamp(frame, offset) {
    for (let i = 0; i < this.rangeStarts.length; i++) {
      if (frame >= this.rangeStarts[i] && frame < this.rangeStops[i]) {
        return Math.min(Math.max(frame + offset, this.rangeStarts[i]), this.rangeStops[i] - 1);
      }
    }
    return frame;
  }

  fkVel(f, bone) {
    const parent = this.parents[bone];
    if (parent === -1) return { p: this.p(f, bone), v: this.v(f, bone), r: this.r(f, bone), a: this.av(f, bone) };
    const P = this.fkVel(f, parent);
    const lp = this.p(f, bone);
    const rp = qmulv(P.r, lp);
    return {
      p: add(rp, P.p),
      v: add(add(P.v, qmulv(P.r, this.v(f, bone))), cross(P.a, rp)),
      r: qmul(P.r, this.r(f, bone)),
      a: add(qmulv(P.r, this.av(f, bone)), P.a),
    };
  }

  buildFeatures(w = { footPos: 0.75, footVel: 1.0, hipVel: 1.0, trajPos: 1.0, trajDir: 1.5 }) {
    const n = this.nframes;
    const nf = 27;
    this.nfeatures = nf;
    const F = new Float32Array(n * nf);
    this.features = F;
    this.featOffset = new Float32Array(nf);
    this.featScale = new Float32Array(nf);
    const fwd = [0, 0, 1];

    for (let i = 0; i < n; i++) {
      const rootP = this.p(i, 0), rootR = this.r(i, 0);
      const lf = this.fkVel(i, Bone.LeftFoot), rf = this.fkVel(i, Bone.RightFoot), hp = this.fkVel(i, Bone.Hips);
      const put = (off, v) => { F[i * nf + off] = v[0]; F[i * nf + off + 1] = v[1]; F[i * nf + off + 2] = v[2]; };
      put(0, qinvmulv(rootR, [lf.p[0] - rootP[0], lf.p[1] - rootP[1], lf.p[2] - rootP[2]]));
      put(3, qinvmulv(rootR, [rf.p[0] - rootP[0], rf.p[1] - rootP[1], rf.p[2] - rootP[2]]));
      put(6, qinvmulv(rootR, lf.v));
      put(9, qinvmulv(rootR, rf.v));
      put(12, qinvmulv(rootR, hp.v));
      [20, 40, 60].forEach((k, j) => {
        const t = this.trajectoryIndexClamp(i, k);
        const tp = this.p(t, 0);
        const d = qinvmulv(rootR, [tp[0] - rootP[0], tp[1] - rootP[1], tp[2] - rootP[2]]);
        F[i * nf + 15 + j * 2] = d[0];
        F[i * nf + 15 + j * 2 + 1] = d[2];
        const dir = qinvmulv(rootR, qmulv(this.r(t, 0), fwd));
        F[i * nf + 21 + j * 2] = dir[0];
        F[i * nf + 21 + j * 2 + 1] = dir[2];
      });
    }

    const groups = [[0, 3, w.footPos], [3, 3, w.footPos], [6, 3, w.footVel], [9, 3, w.footVel], [12, 3, w.hipVel], [15, 6, w.trajPos], [21, 6, w.trajDir]];
    for (const [off, size, weight] of groups) this.#normalize(off, size, weight);
    this.buildBounds();
  }

  #normalize(off, size, weight) {
    const n = this.nframes, nf = this.nfeatures, F = this.features;
    const mean = new Float64Array(size), vars = new Float64Array(size);
    for (let i = 0; i < n; i++) for (let j = 0; j < size; j++) mean[j] += F[i * nf + off + j] / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < size; j++) vars[j] += (F[i * nf + off + j] - mean[j]) ** 2 / n;
    let std = 0;
    for (let j = 0; j < size; j++) std += Math.sqrt(vars[j]) / size;
    for (let j = 0; j < size; j++) { this.featOffset[off + j] = mean[j]; this.featScale[off + j] = std / weight; }
    for (let i = 0; i < n; i++) for (let j = 0; j < size; j++) F[i * nf + off + j] = (F[i * nf + off + j] - mean[j]) / (std / weight);
  }

  buildBounds() {
    const n = this.nframes, nf = this.nfeatures, F = this.features;
    const mk = (size) => {
      const nb = Math.ceil(n / size);
      const mn = new Float32Array(nb * nf).fill(Infinity), mx = new Float32Array(nb * nf).fill(-Infinity);
      for (let i = 0; i < n; i++) {
        const b = (i / size) | 0;
        for (let j = 0; j < nf; j++) {
          const x = F[i * nf + j];
          if (x < mn[b * nf + j]) mn[b * nf + j] = x;
          if (x > mx[b * nf + j]) mx[b * nf + j] = x;
        }
      }
      return [mn, mx];
    };
    [this.smMin, this.smMax] = mk(BOUND_SM);
    [this.lrMin, this.lrMax] = mk(BOUND_LR);
  }

  // query: denormalized feature array. Returns {index, cost}.
  search(query, bestIndex, transitionCost = 0, ignoreRangeEnd = 20, ignoreSurrounding = 20, tag = 1) {
    const nf = this.nfeatures, F = this.features;
    const q = new Float32Array(nf);
    for (let i = 0; i < nf; i++) q[i] = (query[i] - this.featOffset[i]) / this.featScale[i];

    const curr = bestIndex;
    let bestCost = Infinity;
    if (bestIndex !== -1 && (this.tagAt(bestIndex) !== tag || (this.ok && !this.ok[bestIndex]))) bestIndex = -1;
    if (bestIndex !== -1) {
      bestCost = 0;
      for (let j = 0; j < nf; j++) bestCost += (q[j] - F[bestIndex * nf + j]) ** 2;
    }

    const boxCost = (mn, mx, b) => {
      let c = transitionCost;
      for (let j = 0; j < nf; j++) {
        const lo = mn[b * nf + j], hi = mx[b * nf + j];
        const qj = q[j];
        const cl = qj < lo ? lo : qj > hi ? hi : qj;
        c += (qj - cl) ** 2;
        if (c >= bestCost) break;
      }
      return c;
    };

    for (let r = 0; r < this.rangeStarts.length; r++) {
      if (this.rangeTags && this.rangeTags[r] !== tag) continue;
      let i = this.rangeStarts[r];
      const end = this.rangeStops[r] - ignoreRangeEnd;
      while (i < end) {
        const ilr = (i / BOUND_LR) | 0;
        const ilrNext = (ilr + 1) * BOUND_LR;
        if (boxCost(this.lrMin, this.lrMax, ilr) >= bestCost) { i = ilrNext; continue; }
        while (i < ilrNext && i < end) {
          const ism = (i / BOUND_SM) | 0;
          const ismNext = (ism + 1) * BOUND_SM;
          if (boxCost(this.smMin, this.smMax, ism) >= bestCost) { i = ismNext; continue; }
          while (i < ismNext && i < end) {
            if ((curr !== -1 && Math.abs(i - curr) < ignoreSurrounding) || (this.ok && !this.ok[i])) { i++; continue; }
            let c = transitionCost;
            const base = i * nf;
            for (let j = 0; j < nf; j++) {
              c += (q[j] - F[base + j]) ** 2;
              if (c >= bestCost) break;
            }
            if (c < bestCost) { bestIndex = i; bestCost = c; }
            i++;
          }
        }
      }
    }
    return { index: bestIndex, cost: bestCost };
  }
}
