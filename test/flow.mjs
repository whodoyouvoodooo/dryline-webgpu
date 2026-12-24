// Flow: runs at whatever stands on the rooftops, from anywhere, and compares her speed before, during and after each move. test/angles.mjs does it on plain boxes.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run } = await boot(a);
  const r = await run(`if(G.squad)G.squad.on=false;const P=G.player,T=G.tricks;let sd=${process.env.SEED ?? 77};const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;const list=P.boxes.filter(b=>{const w=b.max[0]-b.min[0],l=b.max[2]-b.min[2];return Math.max(w,l)>.3&&Math.min(w,l)<9});const rows=[];let skip=0;
   for(let q=0;q<${process.env.COUNT ?? 90};q++){const b=list[Math.floor(rnd()*list.length)],cx=(b.min[0]+b.max[0])/2,cz=(b.min[2]+b.max[2])/2,a=rnd()*6.283,R=Math.hypot(b.max[0]-b.min[0],b.max[2]-b.min[2])/2+3.5+rnd()*2;let tx=b.min[0]+rnd()*(b.max[0]-b.min[0]),tz=b.min[2]+rnd()*(b.max[2]-b.min[2]);const x=cx+Math.sin(a)*R,z=cz+Math.cos(a)*R,base=b.min[1],y=P.floorAt(x,z,base+.4),top=b.max[1]-y;if(top<.36||top>2.6||Math.abs(y-base)>.5||P.hits(x,y+.02,z,1.6)){if(++skip>9000)break;q--;continue}
     T.stop(P);G.input.down.clear();P.p=[x,y,z];P.v=[0,0,0];P.ground=true;P.duck=false;P.walk.slide=0;const yaw=Math.atan2(-(tx-x),-(tz-z));G.look.yaw=yaw;G.look.pitch=0;G.first=rnd()<.5;G.free=rnd()<.5;const sprint=rnd()<.6,d=[-Math.sin(yaw),-Math.cos(yaw)];P.v=[d[0]*(sprint?8.6:5.9),0,d[1]*(sprint?8.6:5.9)];G.input.down.add('KeyW');if(sprint)G.input.down.add('ShiftLeft');for(let i=0;i<20;i++)G.frame(1/60);
     const before=Math.hypot(P.v[0],P.v[2]);if(before<4)continue;let seen='',told=T.told;T.told=k=>{seen+=(seen?'+':'')+k;told(k)};G.input.hit.add('Space');let dist=0,t=0,min=99,after=null,end=-1,last=[...P.p],c='',falls=0,y0=P.p[1],sp=[];
     for(let i=0;i<150;i++){G.frame(1/60);const v=Math.hypot(P.p[0]-last[0],P.p[2]-last[2])*60;last=[...P.p];if(T.act){if(end<0){dist+=v/60;t+=1/60;min=Math.min(min,v);c=T.clip?.name??c}}else if(t>0&&end<0)end=i;if(end>=0&&i===end+6)after=Math.hypot(P.v[0],P.v[2]);if(end>=0&&i>end+6)break}T.told=told;await new Promise(r=>setTimeout(r,1));
     if(t>0&&end>=0)rows.push({x:end>=0&&after<before*.6?[seen,P.hits(...P.p,1.4)?'BLOCKED':'',P.p.map(v=>v.toFixed(1))+'',P.v.map(v=>v.toFixed(1))+'',P.ground].join(' '):'',k:seen.split('+')[0],c,top,before,mean:dist/t,min,after,t,sprint})}
   G.input.down.clear();return rows`);
  if (!Array.isArray(r)) return console.log(r);
  const by = {}; for (const q of r) (by[q.k] ??= []).push(q); const av = (l, f) => (l.reduce((s, q) => s + f(q), 0) / l.length).toFixed(2);
  for (const [k, l] of [...Object.entries(by), ['ALL', r]]) console.log(k.padEnd(9), String(l.length).padStart(3), 'before', av(l, (q) => q.before), '| during', av(l, (q) => q.mean / q.before), '| slowest', av(l, (q) => q.min / q.before), '| after', av(l, (q) => q.after / q.before), '| secs', av(l, (q) => q.t));
  const bad = [], mid = (l, f) => l.map(f).sort((x, y) => x - y)[l.length >> 1], v = by.vault ?? [], free = r.filter((q) => !q.x); if (r.length < 40) bad.push('only ' + r.length + ' moves');
  if (mid(v, (q) => q.mean / q.before) < 0.88) bad.push('slow over things ' + mid(v, (q) => q.mean / q.before)); if (mid(free, (q) => q.after / q.before) < 0.95) bad.push('slower afterwards ' + mid(free, (q) => q.after / q.before)); if (av(r, (q) => q.after / q.before) < 0.86) bad.push('stops too often');
  if (bad.length) { console.log('FAIL flow', JSON.stringify(bad, null, 1)); process.exitCode = 1; } else console.log('PASS flow');
};
