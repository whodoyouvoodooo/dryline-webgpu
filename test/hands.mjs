// Hands free: H puts the gun away and brings it back, so do a click, R and picking another gun. In first person both hands stay in view.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run } = await boot(a);
  const r = await run(`const V=G.THREE.Vector3,I=G.input,bad=[],ok=(n,x)=>{if(!x)bad.push(n)},seen=n=>['LeftHand','RightHand'].filter(h=>{const p=G.body.B(h+'Middle1').getWorldPosition(new V()).project(G.camera);return Math.abs(p.x)<1&&Math.abs(p.y)<1&&p.z<1}).length;
    G.first=true;await sim(30);const left=G.trigger.left;
    I.hit.add('KeyH');await sim(100);ok('H puts the gun on her back',G.free&&G.holster.t===1);ok('no shot fired',G.trigger.left===left);
    let both=0,any=0;const still=seen();I.down.add('KeyW');for(let i=0;i<120;i++){await sim(1);const k=seen();if(k===2)both++;if(k)any++}I.down.clear();ok('hands in view standing',still===2);ok('hands in view walking',any>110);
    I.hit.add('KeyH');await sim(70);ok('H brings it back',!G.free&&G.guns.root.visible);const miss=Math.max(...G.body.arm.map(x=>x.miss));ok('both hands on the gun again',miss<.02);
    I.hit.add('KeyH');await sim(60);I.hit.add('KeyR');await sim(60);ok('R brings it back',!G.free);
    I.hit.add('KeyH');await sim(60);I.hit.add('KeyE');await sim(90);ok('another gun brings it back',!G.free);
    return {bad,both,any,miss:+miss.toFixed(5)}`);
  console.log('hands', JSON.stringify(r)); console.log(r.bad.length ? 'FAIL hands' : 'PASS hands');
};
