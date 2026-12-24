// The hands lie on the guns: measures the grips in public/guns/grips.json against the guns' own surfaces, and checks that the
// original motion takes over when a hand leaves the gun to reload. After changing the hands, gloves or guns: node tools/bake-grips.mjs
import { readFileSync } from 'node:fs';
import { boot } from './boot.mjs';
export default async (a) => {
  const all = JSON.parse(readFileSync('public/guns/grips.json', 'utf8')), bad = [], out = [];
  for (let i = 0; i < 70; i++) for (const h of ['left', 'right']) if (all[i]?.[h]?.length !== 26 || !all[i][h].every(Number.isFinite)) bad.push(`gun ${i} has no ${h} grip`);
  const { run } = await boot(a);
  for (const i of [0, 1, 8, 20, 33, 48]) {
    const r = await run(`G.guns.equip(${i});for(let j=0;j<2000&&G.guns.now?.i!==${i};j++)await new Promise(r=>setTimeout(r,8));await sim(70);
      const told=(await import('/tools/grips.js')).check(G);let low=1,jump=0,last=null;const w0=G.guns.fit(0)?.w;
      G.trigger.left=1;G.input.hit.add('KeyR');for(let n=0;n<70;n++){await sim(1);const w=G.guns.fit(0)?.w??0;low=Math.min(low,w);if(last!==null)jump=Math.max(jump,Math.abs(w-last));last=w}
      return {name:G.guns.now.info.name,told,w0,low,jump:+jump.toFixed(2)}`);
    if (typeof r === 'string') { bad.push(r); continue; }
    const m = Object.entries(r.told).map(([h, t]) => { const pads = t.pads.slice(h === 'right' ? 3 : 0).map((v) => Math.max(0, v)), gap = pads.reduce((s, v) => s + v, 0) / pads.length; if (gap > 4) bad.push(`${r.name}: ${h} fingers ${gap.toFixed(1)} mm off the gun`); if (t.deep > 8) bad.push(`${r.name}: ${h} hand ${t.deep} mm inside the gun`); if (t.trigger > 8) bad.push(`${r.name}: trigger finger ${t.trigger} mm off`); return `${h} gap ${gap.toFixed(1)} cut ${t.deep}`; });
    if (!(r.w0 > 0.95)) bad.push(`${r.name}: grip only ${r.w0} on while standing`); if (r.jump > 0.4) bad.push(`${r.name}: the grip changes by ${r.jump} in one frame`); if (r.low > 0.05) bad.push(`${r.name}: left hand never lets go in the reload`);
    out.push(`${r.name}: ${m.join(', ')}, lets go to ${r.low.toFixed(2)}, fastest change ${r.jump} a frame`);
  }
  console.log(out.join('\n')); for (const b of bad) console.log('grip:', b); console.log(bad.length ? 'FAIL grips' : 'PASS grips');
};
