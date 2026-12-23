// Real-time play: frame rate, then the same controls a player uses.
export default async (a) => {
  for (let i = 0; i < 80 && !await a.eval('window.ready'); i++) await a.nap(300);
  await a.mouse('mousePressed', 640, 300, 'left', 1); await a.mouse('mouseReleased', 640, 300, 'left', 0); await a.nap(2500);
  const fps = (s) => a.eval(`new Promise(r=>{let n=0,t=performance.now(),w=0,l=t;const f=()=>{const q=performance.now();w=Math.max(w,q-l);l=q;n++;q-t<${s * 1000}?requestAnimationFrame(f):r((n/(q-t)*1000).toFixed(0)+' fps, worst frame '+w.toFixed(0)+' ms')};requestAnimationFrame(f)})`);
  console.log(a.t(), 'first person', await fps(3), await a.eval('innerWidth+"x"+innerHeight+" at "+G.renderer.getPixelRatio()+", triangles "+G.renderer.info.render.triangles'));
  await a.key('KeyV'); await a.down('KeyW'); console.log(a.t(), 'third person, running', await fps(3)); await a.up('KeyW');
  await a.key('Digit2'); await a.nap(1500); console.log('section layer', await fps(2)); await a.key('Digit1'); await a.key('KeyV');
  await a.mouse('mousePressed', 640, 300, 'left', 1); await a.nap(700); await a.mouse('mouseReleased', 640, 300, 'left', 0);
  console.log('after firing', await a.eval('JSON.stringify({left:G.trigger.left,pos:G.player.p.map(x=>+x.toFixed(2)),first:G.first,score:document.querySelector("#score b").textContent,ratio:G.renderer.getPixelRatio(),search:G.body.mm.gpu.count})'));
};
