// The active ragdoll. Ported from game-45 (active.js, by @justdontcallmezesty with Savi).
import {muscles} from './reflex.js'
// Position-based active puppet. Follow the motion matched skeleton without
// feeding offsets back into the animator. Free the motors when HP reaches 0.
import {matrix,vector} from './vectors.js'
const layout=[['Hips',.15,'Spine2'],['Spine',.135,'Spine2'],['Spine2',.15,'Neck'],['Neck',.089,'Head'],['Head',.151]]
for(const side of ['Left','Right'])for(const [name,r,end] of [['Arm',.105,'ForeArm'],['ForeArm',.069,'Hand'],['Hand',.067],['UpLeg',.101,'Leg'],['Leg',.092,'Foot'],['Foot',.062,'ToeBase'],['ToeBase',.046]])layout.push([side+name,r,end?side+end:null])
const lengths=[[0,1],[1,2],[2,3],[3,4],[0,2],[0,4,.9],[0,3,.94],[1,3],[2,4],[5,12],[8,15],[2,5],[2,12],[3,5],[3,12],[1,5],[1,12],[0,8],[0,15],[1,8],[1,15],[2,8],[2,15]]
for(const i of [5,12])lengths.push([i,i+1],[i+1,i+2],[i+3,i+4],[i+4,i+5],[i+5,i+6],[i,i+2,.32],[i+3,i+5,.68],[i+4,i+6,.68],[0,i+4,.86],[2,i+4,.72],[2,i+5,.78],[4,i+5,.75],[4,i+4,.75],[2,i+1,.28])
const delta=vector(),a=vector(),c=vector(),rot=matrix() // transforms in world metres
function make(b,g,r,boxes){
 const nodes=layout.map(([name,rad,end],i)=>{const bone=b.B(name),goal=bone.getWorldPosition(vector());return {name,bone,rad,end,goal,p:goal.clone(),v:vector(),prev:vector(),offset:matrix(),inv:i<3?.38:i===4?.7:1}})
 const index=new Map(nodes.map(n=>[n.bone,n]));for(const n of nodes)n.tip=n.end?index.get(b.B(n.end)):null
 const bind=b.parts.map(bone=>{while(bone&&!index.has(bone))bone=bone.parent;return index.get(bone)||nodes[0]})
 const links=lengths.map(([i,j,min])=>({a:nodes[i],b:nodes[j],min,len:0}))
 return {joints:hinges(nodes),nodes,links,bind,hand:index.get(b.B('RightHand')),age:0,spin:b.model.quaternion.clone(),walls:boxes.filter(w=>w.max[1]>.01&&w.min[1]<2.5&&w.min[0]<r.p[0]+5&&w.max[0]>r.p[0]-5&&w.min[2]<r.p[2]+5&&w.max[2]>r.p[2]-5)}
}
// A two-axis transport for chest and pelvis. The spine alone loses all
// axial rotation when the far shoulder swings across during a fall.
const reference=matrix(),posed=matrix(),X=vector(),Y=vector(),Z=vector()
function basis(out,ns,k,l,r){
 Y.subVectors(ns[2][k],ns[0][k]).normalize();X.subVectors(ns[r][k],ns[l][k]);Z.crossVectors(X,Y).normalize();X.crossVectors(Y,Z).normalize()
 return out.makeBasis(X,Y,Z)
}
function torso(ns,l,r,first,last){
 basis(reference,ns,'goal',l,r).transpose();basis(posed,ns,'p',l,r).multiply(reference)
 for(let i=first;i<=last;i++){const n=ns[i];n.offset.copy(posed);a.copy(n.goal).applyMatrix4(posed);n.offset.setPosition(c.subVectors(n.p,a))}
}
function project(n,w){const p=n.p,l=w.min,h=w.max,r=n.rad
 if(p.x<l[0]-r||p.x>h[0]+r||p.y<l[1]-r||p.y>h[1]+r||p.z<l[2]-r||p.z>h[2]+r)return
 const m=Math.min(p.x-l[0],h[0]-p.x,p.y-l[1],h[1]-p.y,p.z-l[2],h[2]-p.z)
 if(m===h[1]-p.y)p.y=h[1]+r;else if(m===p.x-l[0])p.x=l[0]-r;else if(m===h[0]-p.x)p.x=h[0]+r;else if(m===p.z-l[2])p.z=l[2]-r;else if(m===h[2]-p.z)p.z=h[2]+r;else p.y=l[1]-r
}
function solve(d,h,alive){
 const f=d.reflex,fall=alive&&f?.fall,up=fall?Math.max(0,Math.min(1,(f.time-(f.back?1.4:1.03))/.86)):1
 const loose=!alive||up===0
 muscles(d,h,alive)
 for(const n of d.nodes){const {p,v,goal}=n;n.prev.copy(p);n.incoming=v.y
 if(!loose){const k=(n.goal.y<.18?42:n.rad<.08?21:13)*(fall?up*(.44+.56*up*up*up):(1+Math.min(1,d.age*2))*(f?.reach>.05?.47:1));v.addScaledVector(delta.subVectors(goal,p).clampLength(0,.65),k*k*h).multiplyScalar(Math.exp(-1.38*k*h))}
 else {v.y-=10*h;v.multiplyScalar(Math.exp(-.72*h))}
 p.addScaledVector(v,h)
 }
 for(let it=0;it<8;it++){
 if(!d.aligning&&(loose||fall)&&it%2===0){frame(d.nodes);if(!d.joints)d.joints=hinges(d.nodes);for(const j of d.joints)align(j);separate(d.nodes)}
 for(const link of d.links){const {a,b,len,min}=link;delta.subVectors(b.p,a.p);const l=delta.length()||.00001,rest=min?Math.max(min*len,Math.min(l,len*1.04)):len
 const s=(l-rest)/l/(a.inv+b.inv);a.p.addScaledVector(delta,s*a.inv);b.p.addScaledVector(delta,-s*b.inv)}
 for(const n of d.nodes){if(!loose&&n.goal.y<.12&&(!f||f.step<.03))n.p.add(delta.subVectors(n.goal,n.p).multiplyScalar(.32*up*up*up*up).clampLength(0,.28*h));for(const w of d.walls)project(n,w);n.p.y=Math.max(n.rad,n.p.y)}
 }
 for(const n of d.nodes){
  const v=n.v;v.subVectors(n.p,n.prev).multiplyScalar(1/h).clampLength(0,10)
  if(n.p.y>n.rad+.001)continue
  const landing=n.incoming< -1.35&&n.prev.y>n.rad+.002
  const grip=n===d.nodes[7]||n===d.nodes[14]||n===d.nodes[10]||n===d.nodes[17]
  // Palms and boots grip; a hard shoulder slides through the impact.
  const lateral=Math.hypot(v.x,v.z),loss=(grip?1.18:.58)*(10*h+(landing?-n.incoming*.36:0))
  const drag=Math.max(0,1-loss/Math.max(.001,lateral))*Math.exp(-h*2.8)
  v.x*=drag;v.z*=drag;v.y=landing?Math.min(.52,-n.incoming*(grip?.026:.092)):Math.max(0,v.y)
 }
}
export function puppet(b,g,r,dt,boxes){
 if(!r.doll&&!r.blow)return null
 const d=r.doll||(r.doll=make(b,g,r,boxes)),alive=r.hp>0
 d.reflex=r.reflex
 if(!alive&&!d.dead){d.dead=true;d.weapon=g.root.matrix.clone();d.barrel=g.muzzle(false).clone();d.age=0}
 if(alive||!d.bound){for(const n of d.nodes){a.copy(n.goal);n.bone.getWorldPosition(n.goal);if(alive&&(!r.reflex?.fall||d.aligning))n.p.add(delta.subVectors(n.goal,a).clampLength(0,Math.min(.07,dt*4)))}
 for(const l of d.links)l.len=l.a.goal.distanceTo(l.b.goal);d.bound=true}
 if(r.blow){d.aligning=false;d.settled=false;d.retry=0;d.matchTime=0;const hit=r.blow;r.blow=null;d.age=0
 // Eccentric impulse around the actual body, not the animation root.
 const center=d.nodes[0].p.clone().lerp(d.nodes[2].p,.5)
 const torque=hit.at.clone().sub(center).cross(hit.dir).clampLength(0,.38).multiplyScalar(hit.power*.53)
 for(const n of d.nodes){const reach=n.p.distanceTo(hit.at),weight=Math.exp(-reach*3.1),upper=Math.min(1,n.goal.y/1.4)
 n.v.addScaledVector(delta.subVectors(n.p,center).cross(torque),-.85)
 n.v.addScaledVector(hit.dir,hit.power*(weight+(alive?.07:.065+.28*upper)));n.v.y+=weight*1.6+(alive?0:.45);if(!alive){n.v.x+=hit.v[0]*.5;n.v.z+=hit.v[2]*.5}}
 }
 if(d.age<3||alive){dt=Math.min(dt,.09);const count=Math.max(1,Math.ceil(dt*100));for(let j=0;j<count;j++)solve(d,dt/count,alive);d.age+=dt}
 if(alive){
 const f=d.reflex,ns=d.nodes
 const ready=!f||f.time>(f.fall?(f.back?2.32:1.98):.97)
 const supported=ns[0].p.distanceTo(ns[0].goal)<.16&&ns[2].p.distanceTo(ns[2].goal)<.16&&ns[4].p.y>ns[0].p.y+.32&&Math.min(ns[10].p.y,ns[17].p.y)<.27
 d.retry=Math.max(0,(d.retry||0)-dt)
 if(ready&&supported&&!d.retry)d.aligning=true
 if(d.aligning){
  // Final centimetres of physical-to-animation handoff. No timeout release.
  let gap=0
  for(const n of ns){n.p.add(delta.subVectors(n.goal,n.p).clampLength(0,Math.min(.032,dt*1.38)));gap=Math.max(gap,n.p.distanceTo(n.goal))}
  d.settled=gap<.018&&supported
  d.matchTime=(d.matchTime||0)+dt
  if(!d.settled&&d.matchTime>.42){d.matchTime=0;d.aligning=false;d.retry=.68}
  if(d.settled&&!f){r.doll=null;return null}
 }
}
 for(const n of d.nodes){const end=n.tip||d.nodes[n===d.nodes[4]?3:d.nodes.indexOf(n)-1];a.subVectors(end.goal,n.goal).normalize();c.subVectors(end.p,n.p).normalize();d.spin.setFromUnitVectors(a,c);n.offset.makeRotationFromQuaternion(d.spin);a.copy(n.goal).applyMatrix4(n.offset);n.offset.setPosition(c.subVectors(n.p,a))}
 torso(d.nodes,8,15,0,0);torso(d.nodes,5,12,1,2)
 d.gun=rot.multiplyMatrices(d.hand.offset,d.weapon||g.root.matrix);if(!alive&&d.barrel)groundGun(d);return d
}
// A hinge's bend pole rides the shoulder/hip frame as the torso rolls.
const across=vector(),up=vector(),forward=vector(),axis=vector(),pole=vector(),bend=vector(),side=vector()
function frame(ns){
 across.subVectors(ns[12].p,ns[5].p).normalize();up.subVectors(ns[2].p,ns[0].p).normalize()
 forward.crossVectors(across,up).normalize();up.crossVectors(forward,across).normalize()
}
function hinges(ns){
 frame(ns)
 return [5,12,8,15].map(i=>{
 const root=ns[i],mid=ns[i+1],tip=ns[i+2],leg=i===8||i===15
 axis.subVectors(tip.p,root.p).normalize();bend.subVectors(mid.p,root.p);bend.addScaledVector(axis,-bend.dot(axis))
 if(leg&&bend.length()<.05){bend.crossVectors(across,up);if(bend.dot(delta.subVectors(ns[i+3].p,tip.p))<0)bend.negate()}
 bend.normalize()
 return {root,mid,tip,leg,x:bend.dot(across),y:bend.dot(up),z:bend.dot(forward)}
 })
}
function align(j){
 const A=j.root.p,B=j.mid.p,C=j.tip.p
 axis.subVectors(C,A).normalize();pole.copy(across).multiplyScalar(j.x).addScaledVector(up,j.y).addScaledVector(forward,j.z)
 pole.addScaledVector(axis,-pole.dot(axis));if(pole.lengthSq()<.04)return
 pole.normalize();side.crossVectors(axis,pole);bend.subVectors(B,A)
 const out=bend.dot(side),back=Math.min(0,bend.dot(pole)-.008)
 delta.copy(side).multiplyScalar(-out*(j.leg?.19:.09)).addScaledVector(pole,-back*.35).clampLength(0,.025)
 B.add(delta);A.addScaledVector(delta,-.4);C.addScaledVector(delta,-.6)
}
const pairs=[]
for(const i of [6,7,13,14,9,16])for(const j of [0,1,2,4])pairs.push([i,j])
pairs.push([9,16],[10,17],[11,18],[6,13],[7,14],[7,9],[14,16],[7,16],[14,9])
function separate(ns){for(const [i,j] of pairs){const a=ns[i],b=ns[j],sep=(a.rad+b.rad)*.93;delta.subVectors(a.p,b.p);const l=delta.length();if(l>=sep||l<.00001)continue;delta.multiplyScalar((sep-l)/l/(a.inv+b.inv));a.p.addScaledVector(delta,a.inv);b.p.addScaledVector(delta,-b.inv)}}
const gunMatrix=matrix(),pivot=matrix()
function groundGun(d){const grip=d.hand.p
 a.copy(d.barrel).applyMatrix4(d.hand.offset).sub(grip);const len=a.length();if(len<.01)return
 const floor=.042-grip.y;if(a.y>=floor)return
 c.set(a.x,0,a.z).normalize().multiplyScalar(Math.sqrt(Math.max(0,len*len-floor*floor)));c.y=floor
 d.spin.setFromUnitVectors(a.normalize(),c.normalize());pivot.makeRotationFromQuaternion(d.spin);pivot.setPosition(c.copy(grip).sub(a.copy(grip).applyMatrix4(pivot)));d.gun=gunMatrix.multiplyMatrices(pivot,d.gun)
}
