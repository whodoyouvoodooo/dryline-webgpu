// Attachments: every gun with a full set on, aimed through its strongest sight, and then what the parts do. PART 0 or 1: half the guns each, 2: the parts.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run } = await boot(a), part = Number(process.env.PART ?? 0);
  const r = await run(`const A=G.guns.attach,V=G.THREE.Vector3,I=G.input,bad=[],ok=(n,x)=>{if(!x)bad.push(n)},note={};let worst=99,fits=0,slow=0;
    const hold=async(i)=>{G.guns.equip(i);for(let k=0;k<400&&G.guns.now?.i!==i;k++){await new Promise(r=>setTimeout(r,10));G.frame(1/60)}G.trigger.draw=0};
    const fit=async(i,o)=>{for(const s of ['optic','muzzle','grip','laser','mag'])A.set(i,s,o[s]??-1);await G.guns.dress(i);for(let k=0;k<200&&['optic','muzzle','grip','laser','mag'].some(s=>(o[s]??-1)!==(G.guns.now.att[s]?.k??-1));k++)await new Promise(r=>setTimeout(r,10));await sim(6)};
    const all=[...Array.from({length:62},(_,i)=>i),67].filter(i=>i!==13&&i!==14&&!(i>=37&&i<=43)&&i%2===${part});
    for(const i of all){await hold(i);const set={};for(const s of ['optic','muzzle','grip','laser','mag']){const l=A.options(i,s).filter(k=>i%5===4||A.id[k]!=='wojak');if(l.length)set[s]=l[l.length-1]}await fit(i,set);G.player.p=[0,0,2];G.look.yaw=0;G.look.pitch=0;await sim(30);I.down.add('Mouse2');let up=0;const off=()=>{const e=G.guns.now.att.optic;if(!e)return 9;const c=new V(...e.lens.slice(0,3)).applyMatrix4(e.meshes[0].matrixWorld).applyMatrix4(G.camera.matrixWorldInverse).divideScalar(.0254);return c.z<-.6?Math.hypot(c.x,c.y):9};while(up<90&&!(G.trigger.zoom>.99&&off()<.03)){await sim(3);up+=3}slow=Math.max(slow,up);await sim(3);
      const n=G.guns.now,e=n.att.optic,name=G.guns.kit[i][0];ok(name+' takes a sight',!!e);if(!e)continue;fits+=Object.keys(n.att).length;const c=new V(...e.lens.slice(0,3)).applyMatrix4(e.meshes[0].matrixWorld).applyMatrix4(G.camera.matrixWorldInverse).divideScalar(.0254);worst=Math.min(worst,-c.z);
      ok(name+' sight in line '+c.x.toFixed(2)+' '+c.y.toFixed(2),Math.hypot(c.x,c.y)<.03);ok(name+' eye behind the glass '+(-c.z).toFixed(1),c.z<-.6);
      const f=new V(0,0,-1).transformDirection(G.camera.matrixWorld);for(const x of Object.values(n.att)){const d=new V().setFromMatrixColumn(x.meshes[0].matrixWorld,0).normalize();ok(name+' '+x.part.name+' points ahead',x.slot==='mag'||d.dot(f)>.9);ok(name+' '+x.part.name+' in place',x.meshes[0].matrixWorld.elements.every(Number.isFinite))}
      if(set.mag!==undefined)ok(name+' holds more',G.guns.kitOf(i)[2]>G.guns.kit[i][2]);I.down.delete('Mouse2');await fit(i,{});ok(name+' bare again',!Object.keys(n.att).length&&!n.hide.size&&n.shown.length===n.groups.filter((g)=>g.kind!=='rail').length)}
    if(${part}===2){await hold(0);const id=n=>A.id.indexOf(n),shoot=async()=>{I.down.add('Mouse0');await sim(3);I.down.delete('Mouse0');await sim(12)};
      await fit(0,{muzzle:id('sup9'),mag:id('m4_xmag'),grip:id('gripverts1')});const k=G.guns.kitOf(0),b=G.guns.kit[0];ok('quiet',k.quiet===true);ok('less recoil',k[4]<b[4]);ok('45 rounds',k[2]===45);
      I.hit.add('KeyR');for(let k=0;k<30&&(k<6||G.trigger.load>0);k++)await sim(10);ok('a reload fills the big magazine '+G.trigger.left,G.trigger.left>=45);const had=G.trigger.left;await shoot();ok('it fires',G.trigger.left<had);
      await fit(0,{});await sim(4);ok('rounds fit the magazine again',G.trigger.left<=31);await fit(0,{muzzle:id('sup9')});ok('remembered',/sup9/.test(localStorage.getItem('dryline-attach')??''));A.set(0,'muzzle',-1);await G.guns.dress(0);
      ok('grip poses',Object.keys(A.holds??{}).length===6)}
    return {bad,guns:all.length,fits,nearest:+worst.toFixed(1),slowestToAim:+(slow/60).toFixed(2),...note}`);
  console.log('attachments', JSON.stringify(r)); console.log(r?.bad && !r.bad.length ? 'PASS attachments' + part : 'FAIL attachments' + part);
};
