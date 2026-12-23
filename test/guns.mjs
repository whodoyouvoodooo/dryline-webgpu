// Every gun: loads, both hands reach it, and nothing hangs in the air. Then GPU search against CPU search.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run } = await boot(a), part = Number(process.env.PART || 0), of = Number(process.env.OF || 1);
  console.log(await run(`const bad=[],below=[];let n=0,worst=0,pull=0,stow={};
    for(let i=${part};i<67;i+=${of}){G.guns.equip(i);for(let j=0;j<1800&&G.trigger.live!==i;j++){await new Promise(r=>setTimeout(r,8));G.frame(1/60)}
      if(G.trigger.live!==i){bad.push(i+' did not load');continue} n++;
      G.trigger.draw=0;for(let j=0;j<40;j++)G.frame(1/60);const m=Math.max(...G.body.arm.map(x=>x.miss));worst=Math.max(worst,m);pull=Math.max(pull,G.body.pull);if(m>.02)bad.push(i+' idle miss '+m.toFixed(3));if(G.guns.now.stowed)stow[G.guns.kit[i][0]]=G.guns.now.stowed;
      G.trigger.left=Math.max(0,G.guns.kit[i][2]-1);G.input.hit.add('KeyR');let r=0,hid=0;for(let j=0;j<60;j++){G.frame(1/30);const g=G.guns.now;G.body.arm.forEach((x,k)=>{const h=g.hands[k],p=h.fingers[1].pts[0].clone().applyMatrix4(g.bones[h.hand].matrix).applyMatrix4(g.bones[g.main].matrix.clone().invert());const q=h.fingers[1].pts[0].clone().applyMatrix4(g.bones[h.hand].matrix).applyMatrix4(G.guns.root.matrixWorld).project(G.camera),shown=q.z<1&&Math.abs(q.x)<1.05&&Math.abs(q.y)<1.05;if(g.body.clone().expandByScalar(-2).containsPoint(p)){if(shown)r=Math.max(r,x.miss);else hid=Math.max(hid,x.miss)}})}if(hid>.06)below.push(G.guns.kit[i][0]+' '+hid.toFixed(2));if(r>.06)bad.push(G.guns.kit[i][0]+' slips off gun in reload '+r.toFixed(3));
      if([...G.guns.root.matrixWorld.elements].some(Number.isNaN))bad.push(i+' NaN')}
    return JSON.stringify({guns:n,worstMiss:worst,maxPull:pull,stow,outOfView:below,bad})`));
  if (!part) console.log(await run(`const mm=G.body.mm,db=mm.db,gpu=mm.gpu;mm.gpu=null;while(gpu.busy)await new Promise(r=>setTimeout(r,5));let same=0,off=[];const N=60;
    for(let i=0;i<N;i++){const f=Math.floor(Math.random()*db.nframes),t=db.tagAt?.(f)??1,q=new Float32Array(27);for(let j=0;j<27;j++)q[j]=(db.features[f*27+j]+(Math.random()-.5)*.8)*db.featScale[j]+db.featOffset[j];
      const c=db.search(q,-1,undefined,undefined,undefined,t),g=await gpu.search(q,-1,0,t);if(db.tagAt(g.index)===t&&c.index===g.index||db.tagAt(g.index)===t&&Math.abs(c.cost-g.cost)<1e-3*c.cost)same++;else off.push([c.index,c.cost,g.index,g.cost])}
    mm.gpu=gpu;return 'GPU search agrees with CPU search: '+same+'/'+N+' '+JSON.stringify(off.slice(0,3))+' last '+gpu.ms.toFixed(1)+' ms'`));
};
