// How well she follows the player, and how smoothly, on a course at the game's own speeds. With recordings left out, to see what they are worth:
//   node test/motion.mjs [set] [short]    all, epic (only gait.npz's), before (the clips from before gait.npz), first (the earliest set), no-<pattern> (all but the clips whose names match)
import fs from 'node:fs';
import { Database } from '../src/mm/database.js'; import { Motion } from '../src/mm/motion.js'; import { MotionMatcher } from '../src/mm/controller.js';
const read = (n) => { const b = fs.readFileSync(new URL(`../public/data/${n}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const name = process.argv[2] ?? 'all', lafan = (n) => /_subject\d/.test(n), style = (n) => /^(Neutral|Crouched)_/.test(n), storror = (n) => n.startsWith('ST_'), keep = { all: () => true, epic: (n) => /_ID/.test(n) || !(lafan(n) || style(n) || storror(n)), before: (n) => lafan(n) || style(n) }[name] ?? ((n) => !new RegExp(name.replace(/^no-/, '')).test(n));
const db = name === 'first' ? Database.parse(read('database.bin')) : Motion.parse(...(process.env.MOTION ?? 'motion.bin,motion-2.bin').split(',').map(read)); if (name === 'first') db.buildFeatures();
else { db.clips.forEach((c) => { if (!keep(c.name)) db.ok.fill(0, c.start, c.stop); }); db.top = db.speeds(); }
// what, sideways, ahead (metres a second, ahead is negative), seconds, crouched
const R = 5.95, D = R * Math.SQRT1_2, course = [['idle', 0, 0, 2], ['walk', 0, -2.1, 2], ['walk left', -2.1, 0, 2], ['walk back', 0, 1.9, 2], ['walk stop', 0, 0, 1.2], ['run', 0, -R, 2.5], ['run stop', 0, 0, 1.2], ['run right', R, 0, 2], ['run left', -R, 0, 2], ['run back', 0, R * 0.89, 2], ['run ahead right', D, -D, 1.5], ['run back left', -D, D, 1.5], ['stop', 0, 0, 1],
  ...[0, 1, 2, 3, 4, 5].map((i) => ['zigzag', (i % 2 ? -1 : 1) * R, 0, 0.45]), ['sprint', 0, -8.65, 2], ['sprint back', 0, 8.65, 2], ['sprint stop', 0, 0, 1.2], ...[0, 1, 2, 3].map((i) => ['tap', i % 2 ? 0 : -R, 0, 0.3]), ['crouch ahead', 0, -3.3, 2, 2], ['crouch right', 3.3, 0, 2, 2], ['crouch back', 0, 3, 2, 2], ['crouch stop', 0, 0, 1.5, 2]];
const ROUNDS = 16; let seed = Number(process.env.SEED ?? 7); const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, shuffled = () => { const a = []; for (const c of course) if (c[0] === a.at(-1)?.[0][0] && /zigzag|tap/.test(c[0])) a.at(-1).push(c); else a.push([c]); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.flat(); }; // runs of short taps stay together
const size = db.p(db.clips ? db.clips.find((c) => c.name === 'Neutral_ID').start : 100, 1)[1] / 0.92, use = {}; let bad = 0;
for (const strafe of [true, false]) {
  const mm = new MotionMatcher(db, { clampMaxDistance: 0.1, clampMaxAngle: 0.4 * Math.PI, simVelocityHalflife: 0.16, simRotationHalflife: 0.2 }), rows = {}; let p = [0, 0], v = [0, 0], ms = performance.now(), n = 0, before = null, rate = null;
  for (let round = 0; round < ROUNDS; round++) for (const [what, x, z, long, tag = 1] of round ? shuffled() : course) { const secs = long * (0.8 + 0.4 * random());
    const row = (rows[what] ??= { jerk: 0, k: 0, slide: 0, plants: 0, off: 0, cost: 0, n: 0, cuts: 0, hips: 0, turn: 0 }), t0 = mm.transitions;
    for (let i = 0; i < secs * 60; i++) {
      for (const [j, w] of [x, z].entries()) v[j] += (w * size - v[j]) * (1 - Math.exp(-7.5 / 60)); const sp = Math.hypot(...v), play = Math.min(1.7, Math.max(1, sp / (db.top?.[tag] ?? 3.9)), tag === 1 && sp > 4 ? 1.12 + 0.17 * Math.min(1, Math.max(0, (sp / size - 5.95) / 3.55)) : 9), w = [v[0] / play, v[1] / play]; p = [p[0] + w[0] / 60, p[1] + w[1] / 60];
      const lead = strafe && sp > 2.8 && tag === 1 ? Math.atan2(v[0], -v[1]) : 0, turn = Math.abs(lead) > 1.9 ? lead - Math.sign(lead) * Math.PI : lead; // her hips turn into a run to the side, as in src/gait.js
      mm.update(1 / 60, { vel: w, camYaw: -Math.max(-0.98, Math.min(1.22, turn * 0.86)), strafe, run: true, tag }); mm.follow(p, w); n++; row.n++; row.cost += mm.lastCost;
      const g = mm.globalPose(); if (g.pos.flat().some((q) => !Number.isFinite(q))) { bad++; break; } if (db.clips) { const c = db.clips[db.clipAt(mm.frameIndex)].name, k = lafan(c) ? 'LAFAN1' : style(c) ? '100STYLE' : storror(c) ? 'Storror' : c.startsWith('MF_') ? 'Lyra' : 'Epic'; use[k] = (use[k] || 0) + 1; }
      if (before) { // joint speeds, and how suddenly they change
        const r = [4, 8, 14].map((b) => g.pos[b].map((q, c) => (q - before.pos[b][c]) * 60 * play)); if (rate) { r.forEach((q, b) => { row.jerk += Math.hypot(...q.map((e, c) => e - rate[b][c])) * 60; }); row.k += 3; } rate = r;
        const c = db.contacts; for (const s of [0, 1]) if (c[mm.frameIndex * 2 + s]) { const b = s ? 9 : 5; row.slide += Math.hypot(g.pos[b][0] - before.pos[b][0], g.pos[b][2] - before.pos[b][2]) * 60 * play; row.plants++; }
      }
      before = g; row.off += Math.hypot(mm.out.pos[0][0] - p[0], mm.out.pos[0][2] - p[1]); row.hips += g.pos[1][1];
    }
    row.cuts += mm.transitions - t0;
  }
  const out = Object.entries(rows).map(([w, r]) => [w, r.jerk / r.k, r.slide / r.n, r.off / r.n, r.cost / r.n, (r.cuts / r.n) * 60, r.hips / r.n]), line = (a) => a.map((x, i) => (typeof x === 'number' ? x.toFixed(2) : x).padEnd(i ? 7 : 16)).join('');
  const mean = (i) => out.reduce((s, r) => s + r[i], 0) / out.length; if (process.argv[3] !== 'short') {
  console.log(`\n${name}, ${strafe ? 'facing ahead' : 'facing where she goes'}, ${((performance.now() - ms) / n).toFixed(2)} ms a step, top speeds ${JSON.stringify(db.top)}\n${line(['', 'accel', 'slide', 'off', 'cost', 'cuts/s', 'hips'])}`); for (const r of out) console.log(line(r)); }
  console.log(line([strafe ? 'average, ahead' : 'average, along', ...[1, 2, 3, 4, 5].map(mean)]));
}
const all = Object.values(use).reduce((a, b) => a + b, 0); console.log('\nplayed from', Object.entries(use).map(([k, c]) => `${k} ${Math.round((c / all) * 100)}%`).join(', ')); console.log(bad ? 'FAIL motion' : 'PASS motion');
