// What is only on the rooftops: the run against the clock, glass and barrels up there, cars in the streets.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run } = await boot(a);
  const r = await run(`const bad=[],out={},ok=(n,x)=>{if(!x)bad.push(n)},P=G.player,R=G.range,C=R.city,Q=G.route,KEY='dryline-run',kept=localStorage.getItem(KEY);Q.best={};let short=0,hard=0,blocked=0,legs=0;
    const all=(i,j)=>C.full(C.plan(i,j));for(let i=-6;i<6;i+=2)for(let j=-6;j<6;j+=2){const l=Q.plan(i,j);if(l.length<6)short++;l.forEach((q,k)=>{legs++;const b=C.plan(Math.round(q.x/25),Math.round(q.z/25));if(C.full(b).some(o=>o.max[1]>q.y+.1&&o.min[1]<q.y+1.7&&q.x>o.min[0]&&q.x<o.max[0]&&q.z>o.min[2]&&q.z<o.max[2]))blocked++;if(k&&q.y-l[k-1].y>4.3)hard++})}out.plan={short,hard,blocked,legs};ok('long enough',short<4);ok('no post inside something',!blocked);ok('mostly within reach',hard<legs*.05);
    const same=JSON.stringify(Q.plan(1,1))===JSON.stringify(Q.plan(1,1));ok('the same each time',same);
    const race=async(slow)=>{P.p=[...R.start];await sim(5);Q.toggle(P);ok('on',Q.on);await sim(5);ok('waits for her',Q.t===0);const l=Q.posts;P.p[0]+=.6;await sim(3);ok('then runs',Q.t>0);for(const q of l){await sim(slow);P.p=[q.x,q.y+.05,q.z];P.v=[0,0,0];await sim(2)}return Q.last};
    const t1=await race(12);ok('finished',!Q.on&&Q.won===1);const b=Object.values(Q.best)[0];ok('time kept',Math.abs(b.time-t1)<.02&&b.path.length>5&&b.splits.length===Q.posts.length);const t2=await race(5);ok('a better one replaces it',t2<t1&&Math.abs(Object.values(Q.best)[0].time-t2)<.02);await race(20);ok('a worse one does not',Math.abs(Object.values(Q.best)[0].time-t2)<.02);out.times=[t1,t2].map(x=>+x.toFixed(2));P.p=[...R.start];await sim(5);Q.toggle(P);P.p[0]+=.6;await sim(20);ok('the ghost goes along',Q.ghost.scale.x===1);Q.toggle(P);ok('and stops',!Q.on&&Q.text.hidden);if(kept)localStorage.setItem(KEY,kept);else localStorage.removeItem(KEY);
    // glass and barrels on the roofs, still broken after coming back
    let panes=0,fuel=0;for(let i=-8;i<8;i++)for(let j=-8;j<8;j++){const p=C.plan(i,j);C.full(p);panes+=p.panes.length;fuel+=p.items.filter(t=>t.name==='fuel'||t.name==='gas').length}out.found={panes,fuel};ok('glass on the roofs',panes>60);ok('fuel on the roofs',fuel>10);
    let q=null,it=null;for(let i=-8;i<8;i++)for(let j=-8;j<8;j++){const p=C.plan(i,j);q??=p.panes.find(x=>x.axis===2)&&[p,p.panes.find(x=>x.axis===2)];it??=p.items.find(t=>t.name==='fuel')&&[p,p.items.find(t=>t.name==='fuel')]}
    const visit=async(b)=>{P.p=[(b.x0+b.x1)/2,b.y+3,(b.z0+b.z1)/2];P.v=[0,0,0];await sim(30)};await visit(q[0]);ok('panes are shown',G.panes.list.includes(q[1]));G.panes.hit(q[1],q[1].o.clone().addScaledVector(q[1].u,.5).addScaledVector(q[1].v,.5),new G.THREE.Vector3(0,-1,0),5);await sim(30);ok('a skylight breaks',q[1].gone);
    await visit(it[0]);const f=it[1],n=R.boxes.filter(x=>x.item===f).length;ok('a barrel is solid',n>0);G.fuel.blast(new G.THREE.Vector3(f.x,f.y+.4,f.z),2);await sim(60);ok('and goes off',f.off&&!R.boxes.some(x=>x.item===f));P.p=[...R.start];await sim(20);await visit(it[0]);ok('and stays gone',!R.boxes.some(x=>x.item===f));
    if(R.traffic){R.traffic.on=true;const p0=[...R.start];P.p=p0;await sim(120);out.near=+R.traffic.near.toFixed(1);ok('cars go by',Number.isFinite(R.traffic.near))}
    return {bad,out}`);
  if (typeof r === 'string') return console.log('FAIL runs', r); console.log(JSON.stringify(r.out)); console.log(r.bad.length ? 'FAIL runs: ' + r.bad.join(', ') : 'PASS runs');
};
