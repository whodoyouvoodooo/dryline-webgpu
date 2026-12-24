// From behind: the gun points at what the middle of the picture is on, rounds leave the muzzle, and it is tucked in at walls. And the box that marks weapons.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run } = await boot(a);
  const r = await run(`const V=(x,y,z)=>new G.THREE.Vector3(x,y,z),bad=[],note={turn:[],wall:[]},ok=(n,x)=>{if(!x)bad.push(n)};G.setView(1,true);G.squad.on=false;
    const take=async(i)=>{G.guns.equip(i);for(let k=0;k<400&&G.trigger.live!==i;k++){await new Promise(r=>setTimeout(r,20));G.frame(1/60)}await sim(50)};
    const wx=G.range.cast(V(5,1.4,2),V(1,0,0),60).p.x;
    for(const i of [0,33,3,48]){await take(i);G.player.p=[0,0,3];G.look.yaw=.12;G.look.pitch=-.03;await sim(110);const m=G.guns.muzzle(false),w=G.barrel.goal.clone().sub(m).normalize(),e=w.angleTo(G.guns.along.clone().normalize())*57.3;note.turn.push(+e.toFixed(2));ok('gun '+i+' points at the middle',e<1.6);
      for(const d of [1.1,.8,.55,.34]){G.player.p=[wx-d,0,2];G.look.yaw=-Math.PI/2;G.look.pitch=0;await sim(45);const x=G.guns.muzzle(false).x-wx;note.wall.push(+x.toFixed(2));ok('gun '+i+' keeps out of the wall at '+d+' m',x<.06)}}
    await take(0);G.player.p=[0,0,3];G.look.yaw=0;G.look.pitch=0;await sim(80);const trail=G.fx.trail.bind(G.fx),l=[];G.fx.trail=(p,q)=>{l.push([p.clone(),q.clone()]);return trail(p,q)};G.input.down.add('Mouse0');G.input.hit.add('Mouse0');await sim(3);G.input.down.delete('Mouse0');G.fx.trail=trail;const s=l[0];ok('it fired',!!s);if(s){ok('from the muzzle',s[0].distanceTo(G.guns.muzzle(false))<.25);const d=V(0,0,-1).applyEuler(new G.THREE.Euler(G.look.pitch,G.look.yaw,0,'YXZ')),o=s[1].clone().sub(G.camera.position),off=o.clone().sub(d.multiplyScalar(o.dot(d))).length();note.off=+off.toFixed(3);ok('to the middle of the picture',off<.35)}
    G.squad.on=true;G.player.p=[0,0,-3];G.look.yaw=-.25;const e=document.querySelector('#spot'),x=[];for(let i=0;i<40;i++){await sim(1);x.push(Math.abs(G.spot.r.x-G.spot.goal.x))}ok('a box',e.classList.contains('on')&&/M4A1/.test(e.textContent)&&/Assault rifle/.test(e.textContent));note.settles=+Math.max(...x.slice(25)).toFixed(2);ok('that stays on the weapon',note.settles<3);G.look.yaw=2.6;await sim(60);ok('and leaves',!e.classList.contains('on')&&G.spot.in===0);
    return {bad,...note}`);
  console.log('barrel', JSON.stringify(r)); console.log(r?.bad && !r.bad.length ? 'PASS barrel' : 'FAIL barrel');
};
