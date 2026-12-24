// Parkour from anywhere: boxes of six shapes met in the middle and at a corner, straight and at up to 65 degrees, at a jog and a sprint, on whatever
// foot she happens to be. Each time something has to happen, smoothly, without a foot in the box, and she comes out as fast as she went in.
import { boot } from './boot.mjs';
const [PART, PARTS] = (process.env.PART ?? '0/1').split('/').map(Number);
export default async (a) => {
  const { run } = await boot(a);
  const r = await run(`if(G.squad)G.squad.on=false;const P=G.player,B=G.body,T=G.tricks,V=G.THREE.Vector3,J=['Hips','LeftFoot','RightFoot','LeftLeg','RightLeg','Head'],real=P.boxes;P.boxes=[];const out=[];let sd=7+${PART};const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;
  const boxes={wall:[4,.95,.3],crate:[1,.9,1],deep:[3,1,2.1],post:[.35,.8,.35],bench:[1.8,.75,.6],block:[6,1.05,6]};
  for(const [name,[w,h,l]] of Object.entries(boxes))for(const slant of [0,25,50,65])for(const shift of [0,.45])for(const sprint of [0,1]){ if((name=='post')&&shift)continue; if((idx=(window.idx??0)+1,window.idx=idx)%${PARTS}!==${PART})continue;
    T.stop(P);P.boxes.length=0;G.first=false;G.free=true;G.look.pitch=0;G.look.yaw=0;G.input.down.clear();P.p=[0,0,0];P.v=[0,0,0];P.ground=true;P.duck=false;for(let i=0;i<10;i++)G.frame(1/60);
    G.input.down.add('KeyW');if(sprint)G.input.down.add('ShiftLeft');const n0=36+Math.floor(rnd()*40);for(let i=0;i<n0;i++)G.frame(1/60);await new Promise(r=>setTimeout(r,2));
    // turn the run by the slant instead of the box: she runs at yaw s, box square to the axes
    const s=slant*Math.PI/180;T.stop(P);G.look.yaw=s;for(let i=0;i<30;i++)G.frame(1/60);const d=[-Math.sin(s),-Math.cos(s)],gap=2.6+rnd()*1.6+(sprint?1.5:0),side=shift*w; const cx=P.p[0]+d[0]*gap,cz=P.p[2]+d[1]*gap;
    const b={min:[cx-w/2+side,0,cz-l],max:[cx+w/2+side,h,cz],kind:'wall'};P.boxes.push(b);const run=Math.hypot(P.v[0],P.v[2]);let m=null;T.log=q=>m=q;
    let lp=null,lv=null,lr=null,lrv=null,ly=null,A=0,Ain=0,Aout=0,jl=0,ja='',yr=0,minv=9,maxv=0,deep=0,where='',end=0,n=0,slide=0,lf=null,done=0,lt=null;const k0=T.count;let c='',t0=-1,t1=-1,outv=0;const hipY=()=>{const q=new G.THREE.Quaternion();B.B('Hips').getWorldQuaternion(q);const f=new V(0,0,1).applyQuaternion(q);return Math.atan2(f.x,f.z)};
    for(let i=0;i<170;i++){if(i===3)G.input.hit.add('Space');G.frame(1/60);const act=T.act?.type==='path';if(act&&t0<0){t0=i;c=T.act.c.name}if(t0>=0&&!act&&t1<0&&!T.act){t1=i;outv=Math.hypot(P.v[0],P.v[2])}
      const W=J.map(n=>B.B(n).getWorldPosition(new V())),h=W[0].clone(),v=lp?h.clone().sub(lp).multiplyScalar(60):null;const on=T.on>0||act;
      if(v&&lv&&on){const q=v.distanceTo(lv)*60;const f=T.f,ph=act&&f<T.act.hit?'in':act?'mid':'out';if(q>A){A=q}if(ph=='in')Ain=Math.max(Ain,q);if(ph=='out')Aout=Math.max(Aout,q)}
      if(v&&act){const g=Math.hypot(v.x,v.z);minv=Math.min(minv,g);maxv=Math.max(maxv,g)}
      const y=hipY();if(ly!==null&&on)yr=Math.max(yr,Math.abs(Math.atan2(Math.sin(y-ly),Math.cos(y-ly)))*60);ly=y;
      const rel=W.map(q=>q.clone().sub(h)),rv=lr?rel.map((q,j)=>q.clone().sub(lr[j]).multiplyScalar(60)):null;if(rv&&lrv&&on)rv.forEach((q,j)=>{const z=q.distanceTo(lrv[j])*60;if(z>jl){jl=z;ja=J[j]+' '+(i-t0)+(act?(T.f<T.act.hit?' in':' mid'):' out')}});
      if(on)for(const j of [0,1,2,3,4]){const q=W[j],e=Math.min(q.x-b.min[0],b.max[0]-q.x,q.z-b.min[2],b.max[2]-q.z,b.max[1]-q.y);if(e>deep){deep=e;where=J[j]+' '+(i-t0)}}
      lp=h;lv=v;lr=rel;lrv=rv}
    const inside=P.p[0]>b.min[0]-.31&&P.p[0]<b.max[0]+.31&&P.p[2]>b.min[2]-.31&&P.p[2]<b.max[2]+.31&&P.p[1]<h-.1;const vd=Math.atan2(-P.v[0],-P.v[2]);
    out.push([name,slant,shift,sprint,T.count-k0,c.replace(/Vault|pack /g,'').slice(0,20)+(m?.flip?' m':''),m?.s,+(m?.st??0).toFixed(2),+(m?.rate??0).toFixed(2),'run '+run.toFixed(1)+' '+minv.toFixed(1)+'-'+maxv.toFixed(1)+' out '+outv.toFixed(1),'acc '+Math.round(Ain)+' '+Math.round(A)+' '+Math.round(Aout),'jolt '+Math.round(jl)+' '+ja,'yaw '+yr.toFixed(1),'in '+deep.toFixed(2)+' '+where,t0<0?'NOTHING':'at '+t0+' for '+(t1-t0),inside?'STUCK':'',A,jl,yr,deep,outv/run]);await new Promise(r=>setTimeout(r,2))}
  G.input.down.clear();T.log=null;P.boxes=real;return out`);
  if (!Array.isArray(r)) return console.log(r);
  const ok = r.filter((q) => q[4] > 0), bad = [], mid = (j) => ok.map((q) => q[j]).sort((x, y) => x - y)[ok.length >> 1];
  for (const q of r) { const n = q.slice(0, 6).join(' '); if (!(q[4] > 0)) bad.push(n + ' nothing happened'); else { if (q[17] > 900) bad.push(n + ' jolts ' + q[10] + ' ' + q[11]); if (q[19] > 0.3) bad.push(n + ' inside it ' + q[13]); } if (q[15]) bad.push(n + ' stuck'); }
  if (mid(16) > 220) bad.push('her hips are thrown about: ' + mid(16)); const kept = ok.map((q) => q[20]).sort((x, y) => x - y)[ok.length >> 1]; if (kept < 0.92) bad.push('she loses speed: ' + kept);
  console.log('angles', r.length, 'did', ok.length, 'hips', Math.round(mid(16)), 'joints', Math.round(mid(17)), 'most', Math.round(Math.max(...ok.map((q) => q[17]))), 'speed kept', kept.toFixed(2));
  if (bad.length) { console.log('FAIL angles', JSON.stringify(bad, null, 1)); process.exitCode = 1; } else console.log('PASS angles');
};
