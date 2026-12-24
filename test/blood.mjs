// Blood: it lands and stays, runs down walls and not up, is dragged, carried on boots, dries, soaks into who was hit, and washes off.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run, pic } = await boot(a);
  const r = await run(`const B=G.blood,S=B.surface,V=(x,y,z)=>new G.THREE.Vector3(x,y,z),bad=[],ok=(n,x)=>{if(!x)bad.push(n)},note={};
    const half=(h)=>{const s=(h&32768)?-1:1,e=(h>>10)&31,f=h&1023;return s*(e?2**(e-15)*(1+f/1024):2**-14*f/1024)};
    const sum=async(ps)=>{let wet=0,dry=0,n=0,cu=0,cw=0,top=0;for(const p of ps){const d=await S.read(p),k=d instanceof Uint16Array?half:(x)=>x;for(let y=0;y<512;y+=2)for(let x=0;x<512;x+=2){const o=(y*512+x)*2,a=k(d[o]),b=k(d[o+1]);if(a+b<=0)continue;wet+=a;dry+=b;if(a>.3)n++;top=Math.max(top,a);cu+=(p.u0+x/320)*a;cw+=(p.w0+y/320)*a}}return{wet,dry,n,top,u:cu/wet,w:cw/wet}};
    const pages=(k)=>S.list.filter(p=>p.s.k===k);G.squad&&(G.squad.on=false);G.player.p=[0,0,4];await sim(4);B.clean();
    // a pool: spreads, keeps what it has
    const F=B.solid.under(0,1,-3);for(let i=0;i<30;i++)S.add(F,0,-3,.06,.06,0,.8,3);await sim(2);const p0=await sum(pages(1));await sim(150);const p1=await sum(pages(1));note.pool=[p0,p1].map(p=>[Math.round(p.wet+p.dry),p.n,+p.top.toFixed(1)]);
    ok('a pool spreads',p1.n>p0.n*1.5);ok('and loses nothing',Math.abs((p1.wet+p1.dry)/(p0.wet+p0.dry)-1)<.06);ok('it has begun to dry',p1.dry>0);
    // dragged
    for(let i=0;i<20;i++){S.drag(V(i*.03,0,-3),V(.03,0,0),.09,.9);await sim(1)}await sim(2);const p2=await sum(pages(1));note.drag=+(p2.u-p1.u).toFixed(3);ok('a smear follows what made it',p2.u>p1.u+.01);
    // a wall
    B.clean();const h=G.range.cast(V(0,1.4,-6),V(1,0,0),60);for(let i=0;i<6;i++)B.burst(V(h.p.x-1,1.7,-6+i*.1),V(1,0,0),{n:12,v:7,r:.005,mist:0});await sim(40);const wall=pages(0);ok('strands reach the wall',wall.length>0);const w0=await sum(wall);await sim(110);const w1=await sum(pages(0));note.wall=[+(w0.w-w1.w).toFixed(3),wall.length];ok('it runs down',w1.w<w0.w-.004);
    // boots
    B.clean();for(let i=0;i<48;i++)S.add(F,0,2.8-i*.05,.25,.25,0,.5,3);await sim(3);let prints=0;const add=S.add.bind(S);S.add=(...o)=>{if(o[7]===2)prints++;return add(...o)};G.player.p=[0,0,3.4];G.look.yaw=0;G.input.down.add('KeyW');await sim(130);G.input.down.delete('KeyW');S.add=add;note.prints=prints;ok('boots leave prints',prints>=2);
    await sim(20);note.live=B.air.live;return {bad,...note}`);
  console.log('blood', JSON.stringify(r));
  const t = await run(`const B=G.blood,V=(x,y,z)=>new G.THREE.Vector3(x,y,z),q=G.renderer.backend.device.queue;const time=async()=>{const t=performance.now();for(let i=0;i<40;i++){G.frame(1/60);G.render()}await q.onSubmittedWorkDone();return (performance.now()-t)/40};B.clean();await sim(5);const bare=await time();for(let i=0;i<12;i++)B.burst(V(-2+i*.4,1.4,-2),V(.2,.1,-1),{n:20,v:7,mist:1.4});for(let i=0;i<12;i++)B.pieces(V(-2+i*.4,1,-2),V(0,1,0),4,3);const messy=await time();B.clean();await sim(3);return {bare:+bare.toFixed(1),messy:+messy.toFixed(1),left:B.surface.list.length+B.air.live}`);
  console.log('ms a frame', JSON.stringify(t)); const good = r?.bad && !r.bad.length && t?.left === 0 && t.messy < t.bare + 6; console.log(good ? 'PASS blood' : 'FAIL blood');
};
