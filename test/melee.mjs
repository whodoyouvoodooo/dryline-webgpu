// Close combat: each blow lands on one of the squad, the stock of a gun too, and no pose goes bad.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run } = await boot(a);
  const r = await run(`const S=G.squad,U=S.units,I=G.input,bad=[],ok=(n,x)=>{if(!x)bad.push(n)},done={};let nan=0;
    let man=null;const near=()=>{if(!man||man.rest||man.hp<=0||man.reflex?.fall)man=U.find(w=>w.ready&&!w.rest&&w.hp>0&&!w.reflex?.fall)??U[0];const u=man;S.team.you=100;G.player.p=[u.p[0],0,u.p[2]+1.15];G.player.v=[0,0,0];G.look.yaw=Math.atan2(G.eyeAt.x-u.p[0],G.eyeAt.z-u.p[2]);G.look.pitch=-.1;return u},go=async(n,f)=>{for(let i=0;i<n;i++){G.frame(1/60);f?.(i);if(!G.body.B('LeftHand').matrixWorld.elements.every(Number.isFinite))nan++;if(i%4===0)await new Promise(r=>setTimeout(r,1))}};
    for(const first of [true,false]){S.reset();man=null;G.setView(first?0:1,true);await go(20);
      near();I.hit.add('KeyH');await go(110,near);for(let n=0;n<12;n++){const u=near();u.hp=100;for(const w of U)w.hp=Math.max(w.hp,60);await go(4,near);u.hp=100;const all=()=>U.reduce((n,w)=>n+Math.max(0,w.hp),0),was=all();I.hit.add('KeyK');await go(3,near);const k=(first?'eyes ':'behind ')+G.fists.kind;await go(23,near);done[k]=Math.max(done[k]??0,Math.round(was-all()));if(n%4===3)await go(70,near);else await go(8,near)}
      I.hit.add('KeyH');await go(110,near);const u=near();u.hp=100;await go(6,near);u.hp=100;I.hit.add('KeyK');await go(30,near);done[(first?'eyes':'behind')+' stock']=100-u.hp;await go(40,near)}
    for(const [k,v] of Object.entries(done))ok(k+' does nothing',v>0);ok('four or more blows',Object.keys(done).length>=8);ok("the new blows",["smash","upper"].every(k=>Object.keys(done).some(n=>n.endsWith(k))));ok('no bad numbers',!nan);return {bad,done}`);
  console.log('melee', JSON.stringify(r)); console.log(r?.bad && !r.bad.length ? 'PASS melee' : 'FAIL melee');
};
