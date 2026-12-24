// Runs, jumps, slides and drops off ledges all over the range, and looks at the finished body: no leg kicked up, no joint jumping. In a roll the feet do go over the hips; test/tricks.mjs looks at those.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run } = await boot(a);
  const r = await run(`G.first=false;let s=${a.seed ?? 7};const R=()=>(s=(s*16807)%2147483647)/2147483647,V=G.THREE.Vector3,W=n=>G.body.B(n).getWorldPosition(new V()),K=['KeyW','KeyA','KeyS','KeyD'];let high=-9,when='',jump=0,jw='',n=0,air=0,bad=0,last=null;
  for(let e=0;e<40;e++){G.free=e%3>0;G.input.down.clear();for(const k of K)if(R()<.4)G.input.down.add(k);if(R()<.6)G.input.down.add('ShiftLeft');if(R()<.35)G.input.hit.add('Space');if(R()<.12)G.input.hit.add('KeyC');G.look.yaw+=(R()-.5)*2.4;
    if(e%6===5){const b=G.player.boxes[Math.floor(R()*G.player.boxes.length)];if(b?.max?.[1]<2.2){G.player.p[0]=(b.min[0]+b.max[0])/2;G.player.p[2]=(b.min[2]+b.max[2])/2;G.player.p[1]=b.max[1]+.02;await sim(12);last=null;}}
    for(let i=0;i<34;i++){await sim(1);n++;if(!G.player.ground)air++;const f=G.player.walk.floorPose>0||G.player.walk.slide>0||(G.tricks.on>.05&&/roll/.test(G.tricks.clip?.kind)),h=W('Hips').y,p=['LeftFoot','RightFoot'].map(W);if(f){last=null;continue;}
      for(const q of p){const d=q.y-h;if(!Number.isFinite(d))bad++;if(d>high){high=d;when='step '+n;}if(d>0)bad++;}
      if(last)p.forEach((q,j)=>{const d=q.distanceTo(last[j]);if(d>jump){jump=d;jw='step '+n+(G.player.ground?'':' in the air');}});last=p;}}
  return {steps:n,air,bad,ankleAgainstHips:high.toFixed(2)+' m, '+when,fast:jump*60,fastestFoot:(jump*60).toFixed(1)+' m/s, '+jw}`);
  console.log('legs', JSON.stringify(r)); if (r.bad || r.steps < 1000 || !(r.fast < 30)) { console.log('FAIL legs'); process.exitCode = 1; } else console.log('PASS legs');
};
