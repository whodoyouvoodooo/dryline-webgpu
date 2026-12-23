// How a hit body staggers, braces, falls and gets up again. Ported from game-45 (reflex.js, by @justdontcallmezesty with Savi).
import {footwork} from './footwork.js'
// Dryline balance controller, inspired by PhoriaSB. All forces in puppet space.
import {vector} from './vectors.js'
const clamp=x=>Math.max(0,Math.min(1,x))
export function react(r,hit){
 const old=r.reflex,part=hit.part||'',leg=part?part.endsWith('Leg'):hit.at.y<.79-.24*r.walk.low,side=part.startsWith('Left')?-1:part.startsWith('Right')?1:(hit.at.x-r.p[0])*Math.cos(r.yaw)-(hit.at.z-r.p[2])*Math.sin(r.yaw)
 if(leg)r.limp={time:3.7,side:side>0?1:-1,phase:0}
 const stress=Math.min(2,(old?.stress||0)+hit.power*.09+(leg?.57:0)+(part==='Head'?.26:0))
 const fall=!!r.hp&&(stress>=1.42||old?.fall)
 const dir=hit.dir.clone();dir.y=0;dir.normalize()
 r.reflex={armHit:part.endsWith("Arm"),time:0,stress,dir,leg,side:side>0?1:-1,fall,spot:hit.at.clone(),start:vector(...r.p),step:0,block:false,reach:0,spent:0}
}
export function balance(r,dt,boxes,free){
 const f=r.reflex;if(!f)return false
 f.time+=dt;f.stress=Math.max(0,f.stress-dt*.6)
 const t=f.time,ns=r.doll?.nodes
 // The clock can request a handoff, never force one.
 if(r.doll?.settled && !r.blow){r.reflex=null;r.doll=null;return false}
 if(!ns)return true
 const chest=ns[2],hips=ns[0],left=ns[10].p,right=ns[17].p
 if(f.fall&&t>.64&&f.back===undefined){
  const shoulder=ns[12].p.clone().sub(ns[5].p),spine=chest.p.clone().sub(hips.p)
  f.back=shoulder.cross(spine).y>0
  f.roll=ns[5].p.y<ns[12].p.y?1:-1
 }
 // Project the mass over the foot support segment a fraction ahead.
 const com=hips.p.clone().lerp(chest.p,.43).addScaledVector(chest.v,.115).addScaledVector(hips.v,.08)
 const base=right.clone().sub(left);base.y=0
 const off=com.sub(left);off.y=0;off.addScaledVector(base,-clamp(off.dot(base)/Math.max(.001,base.lengthSq())))
 const lean=off.dot(f.dir),demand=Math.min(2.6,Math.max(0,(lean-.035)*8+f.stress*1.55))
 if(!f.fall&&t<.42&&lean>.43)f.fall=true
 if(!f.move&&!f.fall)f.move=footwork(r,f,lean,base,off,hips,chest)
 const move=f.fall?null:f.move
 let speed=t<.6&&!f.block?demand*(move?move[0]:1):0
 if(f.plant)speed=Math.min(speed*.68,Math.max(0,f.limit-f.spent)/Math.max(.001,dt))
 if(speed*dt+f.spent>.76)speed=Math.max(0,.76-f.spent)/Math.max(.001,dt)
 if(f.fall)speed*=clamp(1-t*3)
 if(f.spent>.76)speed=0
 // A short lateral plant along the barrier. Keep impact and step directions separate.
 let axis=f.plant||f.dir
 let x=r.p[0]+axis.x*speed*dt,z=r.p[2]+axis.z*speed*dt
 if(speed&&move&&!f.plant&&f.stress>.85&&!free(x,z,boxes)){
  const sign=off.z*f.dir.x-off.x*f.dir.z>=0?1:-1
  for(const side of [sign,-sign]){
   const dx=-side*f.dir.z,dz=side*f.dir.x
   if(!free(r.p[0]+dx*.15,r.p[2]+dz*.15,boxes))continue
   const stride=Math.min(.055,speed*dt*.68)
   const nx=r.p[0]+dx*stride,nz=r.p[2]+dz*stride
   if(!free(nx,nz,boxes))continue
   axis=f.plant=vector(dx,0,dz);x=nx;z=nz;speed=stride/dt
   f.limit=f.spent+.19
   break
  }
 }
 if(speed&&!free(x,z,boxes)){f.block=true;speed=0;if(f.stress>.85)f.fall=true}
 if(speed){r.p[0]=x;r.p[2]=z;f.spent+=speed*dt}
 r.v[0]=axis.x*speed;r.v[2]=axis.z*speed
 if(f.fall&&t>.32){
  // Walk the animation target after the physical body, never the reverse.
  const x=r.p[0],z=r.p[2],later=t>(f.back?1.38:1.01)
  let dx=hips.p.x-x,dz=hips.p.z-z
  if(later){
   dx=0;dz=0
   for(const w of r.doll.walls){const a=x-Math.max(w.min[0],Math.min(w.max[0],x)),b=z-Math.max(w.min[2],Math.min(w.max[2],z)),l=Math.hypot(a,b)
    if(l>.001&&l<.88){dx+=a*(.88-l)/l;dz+=b*(.88-l)/l}}
   if(t>2.6&&!r.doll.aligning){const phase=(t-2.6)*2.7;dx+=.19*Math.sin(phase);dz+=.19*Math.cos(phase)}
  }
  const length=Math.hypot(dx,dz),step=Math.min(.045,dt*(later?.52:2.3),length),angle=Math.atan2(dz,dx)
  if(step>.0001&&!r.doll.aligning)for(const offset of [0,.62,-.62,1.25,-1.25]){
   const nx=x+Math.cos(angle+offset)*step,nz=z+Math.sin(angle+offset)*step
   if(!free(nx,nz,boxes))continue
   r.p[0]=nx;r.p[2]=nz;break
  }
 }
 f.step=Math.sin(Math.PI*clamp((t-.04+(move?move[1]:0))*3.1));f.reach=clamp(t*6)*clamp((1-t)*3)
 r.walk.low+=((f.fall?clamp(((f.back?2.43:2.12)-t)*2):f.leg?.75*f.reach:.23*f.reach)-r.walk.low)*(1-Math.exp(-dt*9))
 r.pitch=-.32*f.reach
 return f.fall||t<.73
}
const target=vector(),err=vector(),arm=vector()
function drive(n,p,k,h){err.subVectors(p,n.p).clampLength(0,.49);n.v.addScaledVector(err,k*k*h).multiplyScalar(Math.exp(-1.55*k*h))}
// 10-minute paired evolution run, checkpoint 64800. Roll (4), palm
// prediction/drive (5), impact damping (2), head, push-off, neck clearance.
const bracing=[1.2623242593918367,1.2460235747177115,1.231524913123546,0.8176939791721752,1.146224071034633,1.2108305825122734,0.8068872736605148,0.9999322777469302,0.7944872346598446,1.0574683013476778,0.8005805761554633,1.277046002393973,0.8892091682601923,1.2187726685839348]
const neutral=Array(14).fill(1)
export function muscles(d,h,alive){
 const gain=alive?bracing:neutral
 const f=d.reflex;if(!f)return
 const ns=d.nodes,t=f.time,fall=alive&&f.fall,flat=fall&&t<1.03
 const lift=fall?clamp((t-(f.back?1.4:1.03))/.86):1
 const chest=ns[2],head=ns[4],hip=ns[0]
 if(fall&&f.back&&t>.68&&t<1.41){
  // Curl, roll over the low shoulder, tuck one knee and plant the opposite palm.
  const weight=Math.sin(Math.PI*clamp((t-.68)/.73)),s=f.roll
  target.copy(hip.p);target.y+=.37;target.x+=f.dir.z*s*.24;target.z-=f.dir.x*s*.24
  drive(chest,target,gain[0]*15*weight,h)
  target.copy(chest.p);target.y+=.22;drive(head,target,gain[1]*16,h)
  target.copy(hip.p).addScaledVector(f.dir,-.27);target.y=.09;drive(ns[s>0?10:17],target,gain[2]*18*weight,h)
  target.copy(ns[s>0?5:12].p);target.y=.065;drive(ns[s>0?7:14],target,gain[3]*17,h)
  return
 }
 if(!alive||flat){
 // Catch a fall with palms first. Fade strength on knockout.
 const descent=clamp(-chest.v.y*.35),nearGround=clamp((1.14-chest.p.y)*1.65)
 const power=alive?1:clamp(1-d.age*1.95)
 if(power>0){for(const [i,s] of [[7,-1],[14,1]]){
 const shoulder=ns[i-2],catching=Math.max(descent,nearGround)
 target.copy(shoulder.p).addScaledVector(f.dir,gain[4]*.18).addScaledVector(chest.v,gain[5]*.075*catching)
 target.y=Math.max(.068,shoulder.p.y-gain[6]*(.26+.29*catching))
 target.x+=s*f.dir.z*.17*gain[7];target.z-=s*f.dir.x*.17*gain[7]
 if(ns[i].p.y<.084&&chest.v.y<0){target.x=ns[i].p.x;target.z=ns[i].p.z}
 drive(ns[i],target,gain[8]*(12+12*catching)*power,h)
 // Flex at the elbow once the hand has taken the load.
 if(alive&&ns[i].p.y<.095&&shoulder.v.y<0){shoulder.v.y*=Math.exp(gain[9]*-8*h);chest.v.y*=Math.exp(gain[10]*-3*h)}}
 target.copy(chest.p);target.y+=gain[13]*.24;drive(head,target,gain[11]*11*power,h)}
 return
 }
 if(fall){
 // Plant hands while the pelvis comes back under the shoulders.
 for(const i of [7,14]){target.copy(ns[i-2].p);target.y=.06;drive(ns[i],target,gain[12]*18*(1-lift),h)}
 return
 }
 const w=f.reach
 target.copy(chest.goal).addScaledVector(f.dir,w*.24);target.y-=.12*w;drive(chest,target,22,h)
 target.copy(head.goal).addScaledVector(f.dir,.12*w);target.y-=.19*w;drive(head,target,21,h)
 if(f.armHit){
  // The struck arm recoils and hangs; the other pulls in to protect the chest.
  const struck=f.side>0?14:7,other=21-struck
  target.copy(ns[struck-2].p).addScaledVector(f.dir,.19);target.y-=.49
  drive(ns[struck],target,32*w,h)
  target.copy(chest.p).addScaledVector(f.dir,-.23);target.y-=.055
  drive(ns[other],target,24*w,h)
  return
 }
 const hand=ns[7],elbow=ns[6]
 arm.copy(f.spot).sub(f.start);arm.y=Math.max(.52,Math.min(1.43,arm.y));arm.add(f.start).addScaledVector(f.dir,f.spent-.1)
 if(f.block)arm.copy(ns[5].p).addScaledVector(f.dir,.48)
 target.copy(hand.goal).lerp(arm,w);drive(hand,target,32,h)
 target.copy(elbow.goal);target.y-=.23*w;drive(elbow,target,20,h)
 const foot=f.side>0?10:17
 for(const i of [foot,foot+1]){target.copy(ns[i].goal).addScaledVector(f.plant||f.dir,(f.move?f.move[2]:.24)*f.step);target.y+=.13*f.step;drive(ns[i],target,39,h)}
}

export function hobble(r,dt){
 const l=r.limp
 if(!l||!r.hp||r.reflex)return
 l.time-=dt;if(l.time<=0){r.limp=null;return}
 const speed=Math.hypot(r.v[0],r.v[2]);l.phase+=dt*(7+speed*2)
 const amount=clamp(l.time/1.1)*clamp(speed*1.4),load=amount*Math.max(0,Math.sin(l.phase))
 const stride=1-.18*amount-.39*load
 r.v[0]=r.v[0]*stride-l.side*Math.cos(r.yaw)*load*.22;r.v[2]=r.v[2]*stride+l.side*Math.sin(r.yaw)*load*.22;r.walk.dip=Math.max(r.walk.dip,load*.64)
 r.walk.low=Math.min(1,r.walk.low+dt*load*3)
}
