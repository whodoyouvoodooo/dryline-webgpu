// Motion matching character controller.
// Ported from orangeduck/Motion-Matching controller.cpp (MIT): spring-based
// simulation, trajectory prediction, feature query, database search and
// inertialized transitions with root adjustment and clamping.
// Added here: searches can run on the GPU (gpuSearch.js), and a game's own capsule can drive the simulation.
import * as M from './math.js';

const UP = [0, 1, 0];

export const defaults = {
  searchTime: 0.1,
  idleCost: 0.1,
  inertializeHalflife: 0.1,
  simVelocityHalflife: 0.27,
  simRotationHalflife: 0.27,
  run: { fwd: 4.0, side: 3.0, back: 2.5 },
  walk: { fwd: 1.75, side: 1.5, back: 1.25 },
  adjustment: true,
  adjustPosHalflife: 0.1,
  adjustRotHalflife: 0.2,
  adjustPosMaxRatio: 0.5,
  adjustRotMaxRatio: 0.5,
  clamping: true,
  clampMaxDistance: 0.15,
  clampMaxAngle: 0.5 * Math.PI,
  velocityChangeThreshold: 50,
  rotationChangeThreshold: 50,
};

export class MotionMatcher {
  constructor(db, opts = {}) {
    this.db = db;
    this.o = { ...defaults, ...opts };
    const nb = db.nbones;
    const zeros = () => Array.from({ length: nb }, () => [0, 0, 0]);

    this.frameIndex = db.clips?.find((c) => c.name === 'Neutral_ID')?.start ?? db.rangeStarts[0];
    this.curr = db.pose(this.frameIndex);
    // Output (inertialized) pose: index 0 is world-space root, others local.
    this.out = { pos: this.curr.pos.map((v) => [...v]), vel: zeros(), rot: this.curr.rot.map((q) => [...q]), angvel: zeros() };
    this.off = { pos: zeros(), vel: zeros(), rot: Array.from({ length: nb }, M.qid), angvel: zeros() };
    this.trns = { srcP: this.curr.pos[0], srcR: this.curr.rot[0], dstP: [0, 0, 0], dstR: M.qid() };

    this.sim = { p: [0, 0, 0], v: [0, 0, 0], a: [0, 0, 0], r: M.qid(), av: [0, 0, 0] };
    this.desiredVel = [0, 0, 0];
    this.desiredRot = M.qid();
    this.desiredVelChange = [[0, 0, 0], [0, 0, 0]];
    this.desiredRotChange = [[0, 0, 0], [0, 0, 0]];
    this.gait = { x: 0, v: 0 };

    this.searchTimer = this.o.searchTime;
    this.forceSearchTimer = this.o.searchTime;
    this.traj = { p: [], v: [], a: [], r: [], av: [], dv: [], dr: [] };
    this.lastCost = 0;
    this.searches = 0; this.tick = 0;
    this.transitions = 0;

    this.gpu = null; this.answer = null;
    this.#poseUpdate(0);
  }

  // The capsule's position, velocity and facing, in database units, replace the simulated ones.
  follow(p, v) {
    this.sim.p = [p[0], 0, p[1]]; this.sim.v = [v[0], 0, v[1]];
  }

  // Move everything at once (respawn).
  teleport(p) {
    const d = M.sub(p, this.out.pos[0]);
    this.sim.p = [...p]; this.sim.v = [0, 0, 0]; this.sim.a = [0, 0, 0];
    this.#rootAdjust(M.add(this.out.pos[0], d), this.out.rot[0]);
  }

  // Carry on from another animation: the recorded stride whose feet are where these are and move as they do (the first 15 features).
  join(feet) {
    if (!this.query) return; const q = Float32Array.from(this.query); q.set(feet); const { index } = this.db.search(q, -1, 0, 20, 20, this.tag ?? 1); if (!(index >= 0)) return;
    this.#transition(this.db.pose(index)); this.frameIndex = index; const o = this.off, n = o.pos.length; for (let i = 0; i < n; i++) { o.pos[i] = [0, 0, 0]; o.vel[i] = [0, 0, 0]; o.rot[i] = M.qid(); o.angvel[i] = [0, 0, 0]; } // nobody sees it change: the other one still covers it
    this.curr = this.db.pose(index); this.#poseUpdate(0); this.last = null; this.answer = null; this.joined = this.tick; this.searchTimer = this.o.searchTime * 2; this.transitions++;
  }

  #adopt(index, cost) {
    this.lastCost = cost;
    if (index === this.frameIndex || index < 0) return;
    this.#transition(this.db.pose(index));
    this.frameIndex = index;
    this.transitions++;
  }

  // input: { vel: [x, z] wanted world velocity } or
  // input: { stick: [x, z] in camera space (forward = -z), camYaw, run: bool, strafe: bool }
  update(dt, input) {
    const o = this.o;
    const stick = input.vel ? [input.vel[0], 0, input.vel[1]] : [input.stick[0], 0, input.stick[1]];
    const stickLen = M.length(stick);

    // Gait (1 = run)
    M.simpleSpringDamperFloat(this.gait, input.run ? 1 : 0, 0.1, dt);
    const g = this.gait.x;
    const speeds = {
      fwd: M.lerpf(o.walk.fwd, o.run.fwd, g),
      side: M.lerpf(o.walk.side, o.run.side, g),
      back: M.lerpf(o.walk.back, o.run.back, g),
    };

    const camQ = M.qFromAngleAxis(input.camYaw, UP);
    const desiredVelFor = (simRot) => {
      if (input.vel) return [input.vel[0], 0, input.vel[1]];
      const global = M.qmulv(camQ, stick);
      const local = M.qinvmulv(simRot, global);
      const lv = local[2] > 0 ? M.mulv([speeds.side, 0, speeds.fwd], local) : M.mulv([speeds.side, 0, speeds.back], local);
      return M.qmulv(simRot, lv);
    };
    const desiredRotFor = (prev, vel) => {
      if (input.strafe) {
        const d = M.qmulv(camQ, [0, 0, -1]);
        return M.qFromAngleAxis(Math.atan2(d[0], d[2]), UP);
      }
      if (stickLen > 0.01 && M.length(vel) > 1e-4) {
        const d = M.normalize(vel);
        return M.qFromAngleAxis(Math.atan2(d[0], d[2]), UP);
      }
      return prev;
    };

    const dvCurr = desiredVelFor(this.sim.r);
    const drCurr = desiredRotFor(this.desiredRot, dvCurr);

    this.desiredVelChange = [this.desiredVelChange[1], M.scale(M.sub(dvCurr, this.desiredVel), 1 / dt)];
    this.desiredVel = dvCurr;
    this.desiredRotChange = [this.desiredRotChange[1], M.scale(M.qToScaledAngleAxis(M.qabs(M.qmulinv(drCurr, this.desiredRot))), 1 / dt)];
    this.desiredRot = drCurr;

    let forceSearch = false;
    const vt = o.velocityChangeThreshold, rt = o.rotationChangeThreshold;
    if (this.forceSearchTimer <= 0 && (
      (M.length(this.desiredVelChange[0]) >= vt && M.length(this.desiredVelChange[1]) < vt) ||
      (M.length(this.desiredRotChange[0]) >= rt && M.length(this.desiredRotChange[1]) < rt))) {
      forceSearch = true;
      this.forceSearchTimer = o.searchTime;
    } else if (this.forceSearchTimer > 0) {
      this.forceSearchTimer -= dt;
    }

    // Predict future trajectory (4 samples, 20 frames apart)
    const tdt = 20 * dt;
    const T = this.traj;
    T.dr = [this.desiredRot];
    T.dv = [this.desiredVel];
    T.r = [this.sim.r, this.sim.r, this.sim.r, this.sim.r];
    T.av = [this.sim.av, this.sim.av, this.sim.av, this.sim.av];
    for (let i = 1; i < 4; i++) T.dr[i] = desiredRotFor(T.dr[i - 1], this.desiredVel);
    for (let i = 1; i < 4; i++) {
      const s = { q: this.sim.r, v: this.sim.av };
      M.simpleSpringDamperQuat(s, T.dr[i], o.simRotationHalflife, i * tdt);
      T.r[i] = s.q; T.av[i] = s.v;
    }
    for (let i = 1; i < 4; i++) T.dv[i] = desiredVelFor(T.r[i]);
    T.p = [this.sim.p]; T.v = [this.sim.v]; T.a = [this.sim.a];
    for (let i = 1; i < 4; i++) {
      const s = { p: T.p[i - 1], v: T.v[i - 1], a: T.a[i - 1] };
      simPositionsUpdate(s, T.dv[i], o.simVelocityHalflife, tdt);
      T.p[i] = s.p; T.v[i] = s.v; T.a[i] = s.a;
    }

    // Build query
    const db = this.db, nf = db.nfeatures;
    const query = new Float32Array(nf);
    for (let i = 0; i < 15; i++) query[i] = db.features[this.frameIndex * nf + i] * db.featScale[i] + db.featOffset[i];
    const rootP = this.out.pos[0], rootR = this.out.rot[0];
    for (let j = 0; j < 3; j++) {
      const tp = M.qinvmulv(rootR, M.sub(T.p[j + 1], rootP));
      query[15 + j * 2] = tp[0]; query[16 + j * 2] = tp[2];
      const td = M.qinvmulv(rootR, M.qmulv(T.r[j + 1], [0, 0, 1]));
      query[21 + j * 2] = td[0]; query[22 + j * 2] = td[2];
    }
    this.query = query;

    const tag = input.tag ?? 1, wrong = !!db.rangeTags && (db.tagAt(this.frameIndex) !== tag || (db.ok && !db.ok[this.frameIndex])), penalty = stickLen < 0.05 ? o.idleCost : 0; // standing still, one idle is as good as another: stay with it
    if (tag !== this.tag) { this.tag = tag; forceSearch = true; }
    let endOfAnim = db.trajectoryIndexClamp(this.frameIndex, 1) === this.frameIndex;
    // Standing still: the recorded stop plays out, then a real idle clip takes over (after game-45).
    this.rested = input.idle ? (this.rested || 0) + 1 : 0; this.neutral ??= db.clips?.find((c) => c.name === 'Neutral_ID' && c.stop - c.start > 5) ?? false; const resting = this.rested > 10 && this.neutral;
    if (resting) { this.answer = null; if (this.frameIndex < resting.start || this.frameIndex >= resting.stop - 2) this.#adopt(resting.start, 0); endOfAnim = forceSearch = false; this.searchTimer = 0.025; }
    // An answer from the GPU is for a moment ago: play it from as many frames on.
    if (this.answer) {
      const { index, cost, asked, tick, kind } = this.answer, on = index + this.tick - tick;
      this.answer = null;
      if (kind === tag && cost < asked && db.trajectoryIndexClamp(index, this.tick - tick) === on && Math.abs(on - this.frameIndex) > 2) this.#adopt(on, cost);
      else this.lastCost = Math.min(cost, asked);
    }
    const late = !resting && this.gpu?.busy && this.searchTimer < -0.15; // the GPU is held up (compiling, say): don't wait for it
    if (endOfAnim || late || ((forceSearch || this.searchTimer <= 0) && !this.gpu)) {
      const res = db.search(query, endOfAnim ? -1 : this.frameIndex, penalty, 20, 20, tag);
      this.searches++;
      this.#adopt(res.index, res.cost);
      this.searchTimer = o.searchTime;
    } else if ((forceSearch || this.searchTimer <= 0) && !this.gpu.busy) {
      let asked = wrong ? Infinity : 0; const nf2 = db.nfeatures, at = this.frameIndex * nf2, tick = this.tick;
      for (let j = 0; j < nf2; j++) asked += ((query[j] - db.featOffset[j]) / db.featScale[j] - db.features[at + j]) ** 2;
      this.searches++;
      this.gpu.search(query, this.frameIndex, penalty, tag).then((r) => { if (!(tick <= this.joined)) this.answer = { ...r, asked, tick, kind: tag }; }, (e) => { console.warn('GPU search off:', e); this.gpu = null; });
      this.searchTimer = o.searchTime;
    }
    this.searchTimer -= dt;

    // Tick frame (database is 60 fps)
    this.tick++;
    this.frameIndex++;
    this.curr = db.pose(this.frameIndex);
    this.#poseUpdate(dt);

    // Update simulation
    simPositionsUpdate(this.sim, this.desiredVel, o.simVelocityHalflife, dt);
    const rs = { q: this.sim.r, v: this.sim.av };
    M.simpleSpringDamperQuat(rs, this.desiredRot, o.simRotationHalflife, dt);
    this.sim.r = rs.q; this.sim.av = rs.v;

    // Adjustment toward simulation (clamped by velocity)
    if (o.adjustment) {
      const out = this.out;
      let adjP = M.scale(M.sub(this.sim.p, out.pos[0]), M.dampAdjustment(o.adjustPosHalflife, dt));
      const maxL = o.adjustPosMaxRatio * M.length(out.vel[0]) * dt;
      if (M.length(adjP) > maxL) adjP = M.scale(M.normalize(adjP), maxL);
      const newP = M.add(adjP, out.pos[0]);

      const diff = M.qabs(M.qnormalize(M.qmulinv(this.sim.r, out.rot[0])));
      let adjR = M.qNlerpShortest(M.qid(), diff, M.dampAdjustment(o.adjustRotHalflife, dt));
      const maxA = o.adjustRotMaxRatio * M.length(out.angvel[0]) * dt;
      const saa = M.qToScaledAngleAxis(adjR);
      if (M.length(saa) > maxA) adjR = M.qFromScaledAngleAxis(M.scale(M.normalize(saa), maxA));
      this.#rootAdjust(newP, M.qmul(adjR, out.rot[0]));
    }

    if (o.clamping) {
      const out = this.out;
      let p = out.pos[0];
      const d = M.sub(p, this.sim.p);
      if (M.length(d) > o.clampMaxDistance) p = M.add(M.scale(M.normalize(d), o.clampMaxDistance), this.sim.p);
      let r = out.rot[0];
      if (M.qAngleBetween(r, this.sim.r) > o.clampMaxAngle) {
        const [ang, axis] = M.qToAngleAxis(M.qabs(M.qmulinv(r, this.sim.r)));
        r = M.qmul(M.qFromAngleAxis(M.clampf(ang, -o.clampMaxAngle, o.clampMaxAngle), axis), this.sim.r);
      }
      this.#rootAdjust(p, r);
    }
  }

  // The pose between the last two steps, placed on the capsule: motion runs at 60 steps a second (times the
  // playing rate), screens at whatever they like, and without this some frames would show two steps and some none.
  between(k, p) {
    const now = this.globalPose(), old = this.last ?? now, rel = (q) => (x) => M.sub(x, q), a = old.pos.map(rel(old.sim ?? this.sim.p)), b = now.pos.map(rel(this.sim.p));
    return { pos: a.map((x, i) => M.add(M.add(M.scale(x, 1 - k), M.scale(b[i], k)), p)), rot: old.rot.map((q, i) => M.qNlerpShortest(q, now.rot[i], k)) };
  }

  keep() { this.last = { ...this.globalPose(), sim: [...this.sim.p] }; }

  // Global transforms of the output pose (FK), in world space.
  globalPose() {
    const { pos, rot } = this.out, par = this.db.parents;
    const gp = [], gr = [];
    for (let i = 0; i < pos.length; i++) {
      if (par[i] === -1) { gp[i] = pos[i]; gr[i] = rot[i]; }
      else { gp[i] = M.add(M.qmulv(gr[par[i]], pos[i]), gp[par[i]]); gr[i] = M.qmul(gr[par[i]], rot[i]); }
    }
    return { pos: gp, rot: gr };
  }

  #transition(dst) {
    const out = this.out, off = this.off, src = this.curr, t = this.trns;
    t.dstP = out.pos[0];
    t.dstR = out.rot[0];
    t.srcP = dst.pos[0];
    t.srcR = dst.rot[0];
    const wv = M.qmulv(t.dstR, M.qinvmulv(t.srcR, dst.vel[0]));
    const wa = M.qmulv(t.dstR, M.qinvmulv(t.srcR, dst.angvel[0]));
    // root
    off.pos[0] = M.sub(M.add(out.pos[0], off.pos[0]), out.pos[0]);
    off.vel[0] = M.sub(M.add(out.vel[0], off.vel[0]), wv);
    off.rot[0] = M.qabs(M.qmul(M.qmul(off.rot[0], out.rot[0]), M.qinv(out.rot[0])));
    off.angvel[0] = M.sub(M.add(off.angvel[0], out.angvel[0]), wa);
    for (let i = 1; i < out.pos.length; i++) {
      off.pos[i] = M.sub(M.add(src.pos[i], off.pos[i]), dst.pos[i]);
      off.vel[i] = M.sub(M.add(src.vel[i], off.vel[i]), dst.vel[i]);
      off.rot[i] = M.qabs(M.qmul(M.qmul(off.rot[i], src.rot[i]), M.qinv(dst.rot[i])));
      off.angvel[i] = M.sub(M.add(off.angvel[i], src.angvel[i]), dst.angvel[i]);
    }
  }

  #poseUpdate(dt) {
    const out = this.out, off = this.off, inp = this.curr, t = this.trns, hl = this.o.inertializeHalflife;
    const wp = M.add(M.qmulv(t.dstR, M.qinvmulv(t.srcR, M.sub(inp.pos[0], t.srcP))), t.dstP);
    const wv = M.qmulv(t.dstR, M.qinvmulv(t.srcR, inp.vel[0]));
    const wr = M.qnormalize(M.qmul(t.dstR, M.qinvmul(t.srcR, inp.rot[0])));
    const wa = M.qmulv(t.dstR, M.qinvmulv(t.srcR, inp.angvel[0]));
    const upd = (i, P, V, R, A) => {
      [off.pos[i], off.vel[i]] = M.decaySpringVec(off.pos[i], off.vel[i], hl, dt);
      out.pos[i] = M.add(P, off.pos[i]);
      out.vel[i] = M.add(V, off.vel[i]);
      [off.rot[i], off.angvel[i]] = M.decaySpringQuat(off.rot[i], off.angvel[i], hl, dt);
      out.rot[i] = M.qmul(off.rot[i], R);
      out.angvel[i] = M.add(off.angvel[i], M.qmulv(off.rot[i], A));
    };
    upd(0, wp, wv, wr, wa);
    for (let i = 1; i < out.pos.length; i++) upd(i, inp.pos[i], inp.vel[i], inp.rot[i], inp.angvel[i]);
  }

  #rootAdjust(inputP, inputR) {
    const out = this.out, t = this.trns, off = this.off;
    const diff = M.sub(inputP, out.pos[0]);
    out.pos[0] = M.add(diff, out.pos[0]);
    t.dstP = M.add(diff, t.dstP);
    t.srcP = M.add(t.srcP, M.qmulv(t.srcR, M.qinvmulv(t.dstR, M.sub(M.sub(out.pos[0], off.pos[0]), t.dstP))));
    t.dstP = out.pos[0];
    off.pos[0] = [0, 0, 0];
    const rd = M.qnormalize(M.qmulinv(inputR, out.rot[0]));
    out.rot[0] = M.qmul(rd, out.rot[0]);
    t.dstR = M.qmul(rd, t.dstR);
  }
}

function simPositionsUpdate(s, desiredVel, halflife, dt) {
  const y = M.halflifeToDamping(halflife) / 2;
  const j0 = M.sub(s.v, desiredVel);
  const j1 = M.add(s.a, M.scale(j0, y));
  const eydt = M.fastNegexp(y * dt);
  const p = M.add(M.add(M.add(M.scale(M.add(M.scale(j1, -1 / (y * y)), M.scale(M.sub(M.scale(j0, -1), M.scale(j1, dt)), 1 / y)), eydt),
    M.scale(j1, 1 / (y * y))), M.add(M.scale(j0, 1 / y), M.scale(desiredVel, dt))), s.p);
  s.v = M.add(M.scale(M.add(j0, M.scale(j1, dt)), eydt), desiredVel);
  s.a = M.scale(M.sub(s.a, M.scale(j1, y * dt)), eydt);
  s.p = p;
}
