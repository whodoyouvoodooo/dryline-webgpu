// Old motion set against new, on the same course: how well she follows the player, and how smoothly.
import fs from 'node:fs';
import { Database } from '../src/mm/database.js'; import { Motion } from '../src/mm/motion.js'; import { MotionMatcher } from '../src/mm/controller.js';
const read = (n) => { const b = fs.readFileSync(new URL(`../public/data/${n}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const old = Database.parse(read('database.bin')); old.buildFeatures(); const sets = { old, new: Motion.parse(read('motion.bin')) };
const cost = Number(process.argv[2] ?? NaN), only = process.argv[3];
const course = [['idle', 0, 0, 3], ['walk', 0, -1.4, 4], ['walk left', -1.3, 0, 3], ['walk back', 0, 1.2, 3], ['jog', 0, -3.4, 4], ['jog right', 3, 0, 3], ['stop', 0, 0, 2], ['sprint', 0, -4.6, 3], ['turn back', 0, 3.4, 3], ['crouch walk', 0, -1.1, 3, 2]];
let bad = 0;
for (const [name, db] of Object.entries(sets)) for (const strafe of [true, false]) {
  if (only && name !== only) continue;
  const size = db.p(db.clips ? db.clips.find((c) => c.name === 'Neutral_ID').start : 100, 1)[1] / 0.92; // same course, by body height
  const mm = new MotionMatcher(db, { clampMaxDistance: 0.1, clampMaxAngle: 0.4 * Math.PI, simVelocityHalflife: 0.16, simRotationHalflife: 0.2, ...(cost >= 0 ? { idleCost: cost } : {}) }), row = []; let p = [0, 0], v = [0, 0], ms = performance.now(), n = 0, before = null, rate = null;
  for (const [what, x, z, secs, tag] of course) {
    let jerk = 0, k = 0, slide = 0, plants = 0, off = 0; const t0 = mm.transitions;
    for (let i = 0; i < secs * 60; i++) {
      for (const [j, w] of [x, z].entries()) v[j] += (w * size - v[j]) * (1 - Math.exp(-7.5 / 60)); p = [p[0] + v[0] / 60, p[1] + v[1] / 60];
      mm.update(1 / 60, { vel: v, camYaw: 0, strafe, run: true, tag: tag ?? 1 }); mm.follow(p, v); n++;
      const g = mm.globalPose(); if (g.pos.flat().some((q) => !Number.isFinite(q))) { bad++; break; }
      if (before) { // joint speeds, and how suddenly they change
        const r = [4, 8, 14, 18, 22].map((b) => g.pos[b].map((q, c) => (q - before.pos[b][c]) * 60)); if (rate) { r.forEach((q, b) => { jerk += Math.hypot(...q.map((e, c) => e - rate[b][c])) * 60; }); k += 5; } rate = r;
        const c = db.contacts; for (const s of [0, 1]) if (c[mm.frameIndex * 2 + s]) { const b = s ? 9 : 5; slide += Math.hypot(g.pos[b][0] - before.pos[b][0], g.pos[b][2] - before.pos[b][2]) * 60; plants++; }
      }
      before = g; off += Math.hypot(mm.out.pos[0][0] - p[0], mm.out.pos[0][2] - p[1]);
    }
    row.push({ what, accel: +(jerk / k).toFixed(1), footSlide: +(slide / Math.max(1, plants)).toFixed(2), off: +(off / secs / 60).toFixed(3), cost: +mm.lastCost.toFixed(1), cuts: +((mm.transitions - t0) / secs).toFixed(1), hips: +mm.globalPose().pos[1][1].toFixed(2) });
  }
  console.log(`\n${name} set, ${strafe ? 'facing ahead' : 'facing where she goes'}, ${((performance.now() - ms) / n).toFixed(2)} ms a step${cost >= 0 ? `, idle cost ${cost}` : ''}`);
  console.log(['', 'accel', 'slide', 'off', 'cost', 'cuts/s', 'hips'].map((x, i) => x.padEnd(i ? 7 : 13)).join('')); for (const r of row) console.log(Object.values(r).map((x, i) => String(x).padEnd(i ? 7 : 13)).join(''));
  const avg = (k) => (row.reduce((s, r) => s + r[k], 0) / row.length).toFixed(2); console.log('average'.padEnd(13) + ['accel', 'footSlide', 'off', 'cost', 'cuts'].map((k) => avg(k).padEnd(7)).join(''));
}
process.exit(bad ? 1 : 0);
