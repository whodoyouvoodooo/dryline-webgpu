// The rest of parkour: wall run and the jump off it, rolls, a hard landing, flips, an edge grabbed in the air, a vault with a drop behind it,
// and that Space is still a plain jump when nothing is there.
import { boot } from './boot.mjs';
export default async (a) => {
  const { run } = await boot(a);
  const r = await run(`if(G.squad)G.squad.on=false;const P=G.player,B=G.body,T=G.tricks,bad=[],out={},V=G.THREE.Vector3,J=['Hips','LeftLeg','RightLeg','LeftFoot','RightFoot','LeftToeBase','RightToeBase','Head'],real=P.boxes;P.boxes=[];
    const go=async(name,{boxes=[],at=[0,0,0],v=[0,0,0],keys=['KeyW'],first=false,gun=false,wait=40,events={},n=150,want,check})=>{G.first=first;G.free=!gun;G.look.yaw=G.look.pitch=0;G.input.down.clear();T.stop(P);P.boxes.length=0;boxes.forEach(([x0,y0,z0,x1,y1,z1])=>P.boxes.push({min:[x0,y0,z0],max:[x1,y1,z1],kind:'wall'}));P.p=[...at];P.v=[...v];P.ground=!v[1];P.duck=false;await sim(v[1]?1:12);keys.forEach(k=>G.input.down.add(k));for(let i=0;i<wait;i++)G.frame(1/60);
      const seen=[];const told=T.told;T.told=(k)=>seen.push(k);let lowAt='',hip=9,last,rate,jolt=0,at_='',low=9,pitch=0,roll=0,top=-9,eye,ev,ej=0,air=0,mid=null;const k0=P.p.slice();
      for(let i=0;i<n;i++){const e=events[i];if(e)for(const q of [].concat(e))q[0]==='-'?G.input.down.delete(q.slice(1)):q[0]==='+'?G.input.down.add(q.slice(1)):G.input.hit.add(q);G.frame(1/60);top=Math.max(top,P.p[1]);if(!P.ground)air++;pitch=Math.max(pitch,Math.abs(T.head.pitch));roll=Math.max(roll,Math.abs(T.head.roll));
        const w=J.map(n=>B.B(n).getWorldPosition(new V())),toe=Math.min(...[5,6].map(j=>w[j].y-P.floorAt(w[j].x,w[j].z,P.p[1]+.33)));if(T.on>.9&&P.ground)hip=Math.min(hip,w[0].y-P.p[1]);if(T.on>.2&&toe<low){low=toe;lowAt=i+' '+(T.clip?.name||'')+' f'+Math.round(T.f)+' '+(P.ground?'ground':'air')+[P.p,w[5].toArray(),w[6].toArray(),[T.on]].map(q=>' ['+q.map(v=>v.toFixed(2))+']').join('')}const rel=w.map(v=>v.sub(new V(...P.p)));if(last){const now=rel.map((v,j)=>v.clone().sub(last[j]).multiplyScalar(60));if(rate&&T.on>0)now.forEach((v,j)=>{const q=v.distanceTo(rate[j])*60;if(q>jolt){jolt=q;at_=J[j]+' '+i}});rate=now}last=rel;
        const c=G.eyeAt.clone();if(eye){const v=c.clone().sub(eye).multiplyScalar(60);if(ev&&T.on>0)ej=Math.max(ej,v.distanceTo(ev)*60);ev=v}eye=c}
      G.input.down.clear();T.told=told;const q={seen:seen.join('+'),jolt:Math.round(jolt),at:at_,eye:Math.round(ej),low:+low.toFixed(2),hip:+hip.toFixed(2),top:+top.toFixed(2),air,pitch:+pitch.toFixed(2),roll:+roll.toFixed(2),p:P.p.map(x=>+(x).toFixed(2)),speed:+Math.hypot(P.v[0],P.v[2]).toFixed(1),ground:P.ground,on:+T.on.toFixed(2)};out[name]=JSON.stringify(q).replace(/"/g,'');
      if(want!==undefined&&q.seen.replace('spin','vault').replace(/^vault[+]roll$/,name.startsWith('over a rail')?'vault':'$&')!==want)bad.push(name+': '+(q.seen||'nothing')+' instead of '+(want||'a plain jump'));if(q.jolt>1500)bad.push(name+' jolts '+q.jolt+' '+q.at);if(low<-.06)bad.push(name+' through the floor '+q.low+' at '+lowAt);if(q.on>.02||T.act)bad.push(name+' never ends');const c=check?.(q,k0);if(c)bad.push(name+' '+c);return q};window.go2=go;
    const wall=(s)=>s>0?[[.75,0,-40,1.05,3.2,2]]:[[-1.05,0,-40,-.75,3.2,2]];
    for(const [tag,o] of [['',{}],[' gun',{gun:true}],[' own eyes',{first:true}],[' own gun',{first:true,gun:true}]]){
      for(const s of [1,-1])await go('wall run '+(s>0?'right':'left')+tag,{boxes:wall(s),wait:40,events:{4:'Space'},want:'wallrun',check:(q)=>q.top<.45?'stays low '+q.top:q.air<45?'is short '+q.air:q.roll<.1&&o.first?'does not lean':0,...o});
      await go('wall jump'+tag,{boxes:wall(1),events:{4:'Space',34:'Space'},want:'wallrun+walljump',check:q=>q.p[0]>-1?'does not leave the wall '+q.p:0,...o});
      await go('roll'+tag,{at:[0,2.6,0],v:[0,-.1,-6],wait:0,events:{12:['KeyC','+KeyC'],60:'-KeyC'},want:'roll',n:170,check:q=>q.hip>.5?'floats: hips at '+q.hip:q.speed<4.5?'loses its speed '+q.speed:o.first&&q.pitch<2.5?'does not turn the view '+q.pitch:0,...o});
      await go('hard landing'+tag,{at:[0,4.6,0],v:[0,-.1,-2],wait:0,want:'hard',...o,keys:[]});await go('landing at a run'+tag,{at:[0,4.6,0],v:[0,-.1,-6],wait:0,want:'roll',...o});
      await go('front flip'+tag,{events:{4:'Space',12:'Space'},want:'frontflip',...o});
      await go('back flip'+tag,{keys:[],events:{4:'Space',12:'Space'},want:'backflip',...o});
      await go('side flip'+tag,{keys:['KeyD'],events:{4:'Space',12:'Space'},want:o.first||o.gun?'sideflip':undefined,...o});
      await go('grab'+tag,{boxes:[[-3,0,-14,3,2.6,-6.6]],events:{0:'Space',2:'+Space',60:'-Space'},want:'climb',check:q=>Math.abs(q.top-2.6)>.12?'does not get up '+q.top:0,...o});
      await go('over a rail down'+tag,{at:[0,2.2,0],boxes:[[-4,0,-6.2,4,2.2,3],[-4,2.2,-6,4,3.2,-5.8]],events:{6:'Space'},want:'vault',check:q=>q.p[1]>.1?'stays up there '+q.p:0,...o});
    }
    await go('plain jump',{events:{4:'Space'},want:'',check:q=>q.top<.9||q.top>1.2?'jumps '+q.top:0});await go('jump off a parapet',{at:[0,9,0],boxes:[[-4,0,-6.2,4,9,3],[-4,9,-6.2,4,9.5,-5.9]],events:{18:'Space'},want:'',n:60,check:q=>q.top<9.9?'does not jump '+q.top:0});
    await go('slide still works',{keys:['KeyW','ShiftLeft'],events:{4:'KeyC'},want:'',n:90});
    P.boxes=real;return {bad,out}`);
  for (const [k, v] of Object.entries(r?.out ?? {})) console.log(k.padEnd(26), v);
  if (!r?.bad || r.bad.length) { console.log('FAIL tricks', JSON.stringify(r?.bad ?? r, null, 1)); process.exitCode = 1; } else console.log('PASS tricks');
};
