// Advance or hold, for the whole squad: a small value function trained on simulated drills. Ported from game-45 (command.js, by @justdontcallmezesty with Savi).
const weights=[-9.72069, 0.91273, 6.34259, -3.00638, -0.27532, -7.26025, -1.65118, -0.47327, 3.77284, -1.28708, 7.64673, -3.40941, 0.24868, -4.07956, 1.1275, 0.90371, 2.87476, 0.13185, 0.36857, -0.18129, 0.88532, 0.07234, 0.65789, -0.63522, 1.8582, 1.45428, -0.06732, 0.17185, 1.25291, 0.12911, -0.03433, -0.20533, -0.09889, -0.62029, -0.53635, -0.08085]
export function orderFor(unit,stress){
 let hp=0,d=0,known=0,pressure=0,ready=0
 for(const a of unit){hp+=a.hp;const m=a.mind
 if(!m)continue
 pressure+=Math.min(1,m.pressure/2)
 if(m.reload<=0&&!a.reflex&&!a.aid&&!a.medic&&m.ammo>=3)ready++
 if(m.age<2&&m.last){d+=Math.hypot(a.p[0]-m.last[0],a.p[2]-m.last[2]);known++}
 }
 if(!known)return stress>.55?'HOLD':'ADVANCE'
 const n=unit.length,x=[Math.max(.3,hp/(100*n)),n/4,Math.min(1,stress),Math.min(35,Math.max(4,d/known))/35,pressure/n,ready/n]
 let score=weights[0],k=1
 for(const v of x)score+=weights[k++]*v
 for(let i=0;i<6;i++)for(let j=i;j<6;j++)score+=weights[k++]*x[i]*x[j]
 for(const edge of [6,8,10,12,14,16,18,24])score+=weights[k++]*Math.max(0,x[3]*35-edge)
 return score>0?'ADVANCE':'HOLD'
}

export const results=[5.124196412893976, 7.587611804359925, 7.593575824125796]
