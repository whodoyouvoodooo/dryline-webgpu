// Parkour: every recorded move on a box of its size, at two speeds, hands free and with a gun: that it starts, joins on without a jolt, keeps
// feet and knees out of the box, has its hands on the edge, and ends standing on the far floor or on top.
import { boot } from './boot.mjs';
const [PART, PARTS] = (process.env.PART ?? '0/1').split('/').map(Number); // one share of the clips, so that several can run side by side
export default async (a) => {
  const { run } = await boot(a);
  const r = await run(`if(G.squad)G.squad.on=false;const P=G.player,B=G.body,T=G.tricks,bad=[],out={},V=G.THREE.Vector3,J=['Hips','LeftLeg','RightLeg','LeftFoot','RightFoot','LeftToeBase','RightToeBase','Head'],home=P.boxes;P.boxes=[];const real=home.slice();
    window.course=(boxes)=>{P.boxes.length=0;boxes.forEach(b=>P.boxes.push(b))};
    const go=async(o)=>{G.first=!!o.first;G.free=!o.gun;G.look.yaw=G.look.pitch=0;G.input.down.clear();T.stop(P);G.stroll=!!o.slow;T.only=o.only??null;P.boxes.length=0;P.v=[0,0,0];P.p=[0,0,0];P.ground=true;P.duck=false;await sim(12);for(const k of o.keys??['KeyW'])G.input.down.add(k);for(let i=0;i<40;i++)G.frame(1/60);
      const z=P.p[2]-(o.gap??3.2),b={min:[P.p[0]-2,0,z-o.thick],max:[P.p[0]+2,o.top,z],kind:'wall'};P.boxes.push(b);if(o.far)P.boxes.push({min:[P.p[0]-2,-3,z-o.thick-9],max:[P.p[0]+2,o.far,z-o.thick],kind:'floor'});const k0=T.count;let last,rate,jolt=0,at='',deep=0,where='',miss=[0,0],clip='',t0=0,t1=0,eye,ev,ejolt=0,lowgun=9,low=9,run=Math.hypot(P.v[0],P.v[2]);
      for(let i=0;i<(o.n??170);i++){if(i===(o.slow?62:6))G.input.hit.add('Space');if(o.hold&&i>=6)G.input.down.add('Space');G.frame(1/60);if(T.act?.type==='path'){clip=T.act.c.name+(T.act.c.flip?' m':'');t0||=i;t1=i;miss=miss.map((m,j)=>Math.max(m,T.miss?.[j]??0));}
        const w=J.map(n=>B.B(n).getWorldPosition(new V()));if(T.on>.3)for(const j of [1,2,3,4,5,6]){const q=w[j],d=Math.min(q.x-b.min[0],b.max[0]-q.x,q.z-b.min[2],b.max[2]-q.z,b.max[1]-q.y);if(d>deep){deep=d;where=J[j]+' '+(i-t0)}}if(T.act)low=Math.min(low,Math.min(w[5].y,w[6].y));
        const e=o.first?G.camera.position.clone():G.eyeAt.clone();if(eye){const v=e.clone().sub(eye).multiplyScalar(60);if(ev&&(T.act||T.on>0)){const q=v.distanceTo(ev)*60;if(q>ejolt)ejolt=q}ev=v}eye=e;
        const rel=w.map(v=>v.sub(new V(...P.p)));if(last){const now=rel.map((v,j)=>v.clone().sub(last[j]).multiplyScalar(60));if(rate&&(T.act||T.on>0))now.forEach((v,j)=>{const q=v.distanceTo(rate[j])*60;if(q>jolt){jolt=q;at=J[j]+' '+(i-t0)}});rate=now}last=rel}
      G.input.down.clear();return{clip,n:T.count-k0,t:((t1-t0)/60).toFixed(2),jolt:Math.round(jolt),at,deep:+deep.toFixed(3),where,miss:miss.map(m=>+m.toFixed(3)),held:[...T.planted],eye:Math.round(ejolt),y:+P.p[1].toFixed(2),past:+(z-o.thick-P.p[2]).toFixed(2),run:+run.toFixed(1),low:+low.toFixed(2),ground:P.ground}};
    const names=[...new Set(T.clips.map(c=>c.name))].filter((n,i)=>i%${PARTS}===${PART}),of=n=>T.clips.find(c=>c.name===n);window.go=go;
    for(const n of names){const c=of(n);if(!['vault','spin','over','step','onto','climb'].includes(c.kind))continue;const over=['vault','spin','over'].includes(c.kind);
      for(const [tag,o] of [['run',{}],['sprint gun',{keys:['KeyW','ShiftLeft'],gun:true,gap:4.5}],['own eyes',{first:true}]]){if(c.kind==='spin'&&tag!=='run'||n==='ClimbWallPop_1640'&&tag==='sprint gun')continue;const top=Math.max(.45,c.top*T.k)+(tag==='run'?0:tag==='own eyes'?-.08:.08),q=await go({only:n,slow:n==='ClimbWallPop_1640',top,thick:over?.32:12,n:n==='ClimbWallPop_1640'?200:c.kind==='climb'?130:120,...o}),k=n.slice(0,34)+', '+tag;T.dice=.05;out[k]=JSON.stringify(q).replace(/"/g,'');
        if(!q.n||!q.clip.startsWith(n))bad.push(k+' did not happen');else{if(q.jolt>(first=>first?2600:2000)(o.first))bad.push(k+' jolts '+q.jolt+' '+q.at);if(q.deep>.09)bad.push(k+' inside it by '+q.deep+' '+q.where);if(Math.max(...q.miss)>.08)bad.push(k+' hands off by '+q.miss);if(c.hands.some(Boolean)&&Math.max(...q.held)<3)bad.push(k+' hardly touches it '+q.held);if(over?q.past<.2||q.y>.05:Math.abs(q.y-top)>.05&&q.past<0)bad.push(k+' ends in the wrong place '+q.y+' '+q.past);if(over&&!q.ground)bad.push(k+' not on the floor')}}}
    T.only=null;P.boxes=home;return {bad,out}`);
  for (const [k, v] of Object.entries(r?.out ?? {})) console.log(k.padEnd(48), v);
  if (!r?.bad || r.bad.length) { console.log('FAIL parkour', JSON.stringify(r?.bad ?? r, null, 1)); process.exitCode = 1; } else console.log('PASS parkour');
};
