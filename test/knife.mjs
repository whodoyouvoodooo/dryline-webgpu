// The karambit: it hangs on the finger through every move, turns as it should, cuts from both views; and the fire selector.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run } = await boot(a);
  const r = await run(`const V=G.THREE.Vector3,I=G.input,T=G.trigger,K=G.knife,bad=[],ok=(n,x)=>{if(!x)bad.push(n)},say={};G.look.yaw=G.look.pitch=0;const wait=async(i)=>{G.guns.equip(i);for(let j=0;j<4500&&(G.guns.now?.i!==i||T.live!==i);j++){G.frame(1/60);await new Promise(r=>setTimeout(r,8))}};await wait(69);
    let off=0,nan=0,near=9,jump=0,last=null;const P=(b)=>new V().setFromMatrixPosition(b.matrixWorld),seg=(p,a,b)=>{const d=b.clone().sub(a),t=Math.max(0,Math.min(1,p.clone().sub(a).dot(d)/d.lengthSq()));return p.distanceTo(a.clone().addScaledVector(d,t))/.0254};
    const go=async(n,watch=true)=>{for(let i=0;i<n;i++){G.frame(1/60);if(watch&&K.at){const m=K.at,f=G.body.arm[1].fingers,c=new V().setFromMatrixPosition(m);if(!m.elements.every(Number.isFinite))nan++;off=Math.max(off,seg(c,P(f[0][0]),P(f[0][1])));if(K.out[59]>.95)for(const x of [1.4,2.2,3,3.8]){const p=new V(x,0,0).applyMatrix4(m);for(const n of [1,2,3])near=Math.min(near,seg(p,P(f[n][0]),P(f[n][1])),seg(p,P(f[n][1]),P(f[n][2])))}const q=P(G.body.arm[1].hand).applyMatrix4(G.body.eye.clone().invert());if(last)jump=Math.max(jump,q.distanceTo(last)/.0254);last=q}if(i%6===0)await new Promise(r=>setTimeout(r,1))}};
    await go(100,false);const turns=async(n)=>{let lo=9,hi=-9;for(let i=0;i<n;i++){await go(1);const s=K.out[58];lo=Math.min(lo,s);hi=Math.max(hi,s)}return hi-lo};
    for(const first of [true,false]){G.setView(first?0:1,true);const n=first?'eyes':'behind';last=null;K.next=99;await go(40);const at=K.looks;I.hit.add('KeyF');const one=await turns(230);await go(20);I.hit.add('KeyF');const two=await turns(200);say[n+' turns']=[one.toFixed(1),two.toFixed(1)];ok(n+' spins',Math.max(one,two)>3.8&&Math.min(one,two)>1.8);ok(n+' both looks',K.looks>=at+1);
      T.draw=.8;ok(n+' draw spins',await turns(70)>1.8);const seen=new Set();for(let k=0;k<5;k++){I.hit.add(k===4?'Mouse2':'Mouse0');await go(first?22:26);seen.add(K.clip);if(!first)ok('body cuts '+K.clip,G.strikes.on>.3);await go(k===4?60:14)}say[n+' cuts']=[...seen];ok(n+' cuts',['shoot1','slash2','slash3','stab'].filter(c=>seen.has(c)).length>=3);
      K.still=100;K.next=1;await go(3);ok(n+' idle turn',!first||K.clip==='flick');await go(70)}
    ok('on the finger '+off.toFixed(2),off<.3);ok('clear of the other fingers '+near.toFixed(2),near>.12);ok('finite',!nan);Object.assign(say,{off:off.toFixed(2),near:near.toFixed(2),jump:jump.toFixed(1)});
    G.setView(0,true);const shots=async()=>{T.left=30;I.down.add('Mouse0');I.hit.add('Mouse0');await go(60,false);I.down.delete('Mouse0');await go(20,false);return 30-T.left};
    for(const [i,auto] of [[67,false],[0,true]]){await wait(i);T.draw=0;await go(60,false);for(const want of [auto,!auto,auto]){const n=await shots();say[i+(want?' auto':' semi')]=n;ok(i+(want?' auto':' semi'),want?n>8:n===1);I.hit.add('KeyB');await go(12,false)}}
    await wait(12);I.hit.add('KeyB');await go(3,false);ok('a machine gun has no selector',T.auto(12));return {bad,say}`);
  console.log('knife', JSON.stringify(r)); console.log(r?.bad && !r.bad.length ? 'PASS knife' : 'FAIL knife');
};
