export const boot=async(a)=>{for(let i=0;i<200&&!await a.eval('window.ready');i++)await a.nap(300);
const run=js=>a.eval(`(async()=>{try{${js}}catch(e){return "ERROR "+e.stack}})()`);
await run(`if(G.guns.attach){const A=G.guns.attach;for(const i of Object.keys(A.on))for(const s of Object.keys(A.on[i]))A.set(Number(i),s,-1);if(G.guns.now)await G.guns.dress(G.guns.now.i)}G.begin();window.sim=async(n)=>{for(let i=0;i<n;i++){G.frame(1/60);if(i%3==0)await new Promise(r=>setTimeout(r,3))}};
window.cam=(x,y,z,tx,ty,tz,fov)=>{const p=G.player.p,c=G.camera;c.position.set(p[0]+x,p[1]+y,p[2]+z);c.up.set(0,1,0);c.lookAt(p[0]+tx,p[1]+ty,p[2]+tz);c.fov=fov;c.updateProjectionMatrix();c.updateMatrixWorld()};
for(let i=0;i<300&&G.trigger.live<0;i++){await new Promise(r=>setTimeout(r,20));G.frame(1/60)}await sim(80);G.render()`);await a.nap(300);
const pic=async(n,js)=>{const r=await run(js+';G.render();const Q=G.renderer.backend.device.queue;await Q.onSubmittedWorkDone();G.render();await Q.onSubmittedWorkDone();return window.note||""');await a.nap(260);await a.shot(n);if(r)console.log(n,r)};return{run,pic}};
