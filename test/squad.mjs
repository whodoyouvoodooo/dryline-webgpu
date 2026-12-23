// The squad: a whole fight with nobody shooting back at the end, a knock-down and the way up again, punches, smoke and a decoy, and no number gone bad.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run } = await boot(a);
  const r = await run(`const V=G.THREE.Vector3,S=G.squad,U=S.units,I=G.input,bad=[],ok=(n,x)=>{if(!x)bad.push(n)},note={};let nan=0,low=9,high=-9;
    const check=()=>{for(const f of S.figures){const m=f.skeleton.boneMatrices;for(let i=0;i<52*16;i+=7)if(!Number.isFinite(m[i])){nan++;break}}for(const u of U)for(const p of u.parts){if(!Number.isFinite(p[0]+p[1]+p[2]))nan++;low=Math.min(low,p[1]);high=Math.max(high,p[1])}},go=async(n,f)=>{for(let i=0;i<n;i++){G.frame(1/60);if(i%4===0){check();await new Promise(r=>setTimeout(r,1))}if(f?.(i))return i}return n};
    const at=(u,y=1.25)=>{const d=new V(u.p[0],y,u.p[2]).sub(G.eyeAt).normalize();return S.contact(G.eyeAt,d,150)},hit=(u,kind,y)=>{const h=at(u,y);if(h&&h.agent===u){S.tag(h,kind);return true}return false},stay=()=>{S.team.you=100;G.player.p=[0,0,1.2];G.player.v=[0,0,0]};
    G.first=true;await go(30);ok('four of them',U.length===4&&U.every(u=>u.ready&&u.parts.length===45));ok('they start calm',!S.live);
    ok('a hit reaches Echo',hit(U[0],'rifle'));ok('that starts it',S.live&&U[0].active&&U[0].hp<100);
    let shots=0;const foe=G.fx.foe.bind(G.fx);G.fx.foe=(...x)=>{shots++;foe(...x)};const steps=await go(900,()=>{stay();return shots>5&&U.filter(u=>u.active).length>2});note.shots=shots;note.active=U.filter(u=>u.active).length;note.after=(steps/60).toFixed(1)+' s';ok('they shoot',shots>0);ok('others join',note.active>1);ok('orders are given',S.orders.length>0);
    const u=U.find(x=>x.active&&x.hp>0);G.player.p=[u.p[0],0,u.p[2]+1.1];G.look.yaw=0;G.look.pitch=-.12;await go(6);G.player.p=[u.p[0],0,u.p[2]+1.1];const hp=u.hp;I.hit.add('KeyK');await go(16,()=>{G.look.yaw=Math.atan2(G.eyeAt.x-u.p[0],G.eyeAt.z-u.p[2])});ok('a punch lands',u.hp<hp);note.punch=hp-u.hp;
    const v=U.find(x=>x.hp>50)??u;v.hp=100;let fell=false,up=-1;for(let i=0;i<8&&!fell;i++){const p=v.parts.find(q=>q[5]==='Spine2'),d=new V(0,.1,-1).normalize();v.hp=100;S.tag({agent:v,part:'Spine2',head:false,dir:d,p:new V(p[0],p[1],p[2])},'shotgun');v.hp=100;await go(20,()=>{stay();if(v.reflex?.fall)fell=true})}ok('a heavy blow knocks one down',fell);if(fell){up=await go(480,()=>{stay();v.hp=100;return !v.reflex?.fall});ok('and up again',up<480)}note.up=(up/60).toFixed(1)+' s';
    G.look.yaw=0;I.hit.add('KeyT');await go(40,()=>stay());ok('smoke',S.smoke.list.length>0&&!S.team.screen);ok('smoke hides',S.hides([0,1.4,-9],[0,1.5,1.2]));I.hit.add('KeyY');await go(3,()=>stay());ok('decoy',S.team.count===3||S.team.count===2);
    for(const w of U){for(let i=0;i<9&&w.hp>0;i++){const p=w.parts[0];if(!p)break;S.tag({agent:w,part:'Spine',head:false,dir:new V(0,0,-1),p:new V(p[0],p[1],p[2])},'marksman')}}await go(60);ok('cleared',S.team.end==='Squad cleared');note.lying=U.map((w,i)=>+S.figures[i].sphere.center.y.toFixed(2));await go(170);ok('and they come back',!S.live&&U.every(w=>w.hp===100));ok('drill remembered',S.book.drills>0);
    ok('no bad numbers',!nan);ok('nobody sinks or flies',low>-.25&&high<3);return {bad,nan,low:+low.toFixed(2),high:+high.toFixed(2),...note}`);
  console.log('squad', JSON.stringify(r)); console.log(r?.bad && !r.bad.length ? 'PASS squad' : 'FAIL squad');
};
