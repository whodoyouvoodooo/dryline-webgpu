// Foot contact locking + two-bone leg IK, applied to the retargeted rig.
// Contact logic follows orangeduck/Motion-Matching contact_update (MIT):
// when the database marks a toe as planted, its position is locked and
// smoothly inertialized; the leg is then solved so the toe stays put.
import * as THREE from 'three';
import { decaySpringVec } from './mm/math.js';

const V = () => new THREE.Vector3();
const toArr = (v) => [v.x, v.y, v.z];
const fromArr = (a) => new THREE.Vector3(a[0], a[1], a[2]);

class Contact {
  constructor() { this.reset(); }
  reset(p = V()) {
    this.state = false; this.lock = false;
    this.pos = p.clone(); this.vel = V(); this.point = p.clone(); this.target = p.clone();
    this.offP = [0, 0, 0]; this.offV = [0, 0, 0];
    this.init = false;
  }
  // input: toe world position, planted flag
  update(input, planted, unlockRadius, footHeight, halflife, dt) {
    if (!this.init) { this.reset(input); this.init = true; }
    const inVel = input.clone().sub(this.target).divideScalar(dt + 1e-8).clampLength(0, 12); // no foot is faster: a step in the floor is not a kick
    this.target.copy(input);

    const goal = this.lock ? this.point : input;
    const goalVel = this.lock ? V() : inVel;
    [this.offP, this.offV] = decaySpringVec(this.offP, this.offV, halflife, dt);
    this.pos.copy(goal).add(fromArr(this.offP));
    this.vel.copy(goalVel).add(fromArr(this.offV));

    const unlock = this.lock && this.point.distanceTo(input) > unlockRadius;
    if (!this.state && planted) {
      this.lock = true;
      this.point.copy(this.pos);
      this.point.y = Math.max(footHeight, Math.min(this.point.y, footHeight + 0.02));
      // transition offsets: from input to locked point
      this.offP = toArr(input.clone().add(fromArr(this.offP)).sub(this.point));
      this.offV = toArr(inVel.clone().add(fromArr(this.offV)));
    } else if ((this.lock && this.state && !planted) || unlock) {
      this.lock = false;
      this.offP = toArr(this.point.clone().add(fromArr(this.offP)).sub(input));
      this.offV = toArr(fromArr(this.offV).sub(inVel));
    }
    this.state = planted;
  }
}

export class FootIK {
  constructor(retargeter) {
    const B = retargeter.bones;
    this.scale = retargeter.scale;
    this.legs = ['Left', 'Right'].map((s) => ({
      hip: B[`${s}UpLeg`], knee: B[`${s}Leg`], foot: B[`${s}Foot`], toe: B[`${s}ToeBase`],
      contact: new Contact(),
    }));
    retargeter.model.updateMatrixWorld(true);
    // rest toe height above the ground = lowest the toe should go
    this.toeHeight = this.legs.map((l) => l.toe.getWorldPosition(V()).y);
    this.enabled = true;
    this.halflife = 0.1;
    // Uneven ground: groundAt(x, z) gives the terrain height; the animation is
    // authored on flat ground and the hips were raised by groundOffset.
    this.groundAt = null;
    this.groundOffset = 0;
    this.slopeAlign = 0.8;
  }

  #ground(x, z) { return this.groundAt ? this.groundAt(x, z) : 0; }

  resetContacts() { this.legs.forEach((l) => (l.contact.init = false)); }

  // Remember where the animation put the feet, so the hips can then be moved (crouch, slide).
  capture() {
    this.legs[0].hip.parent.updateMatrixWorld(true);
    this.held = this.legs.map((l) => ({ toe: l.toe.getWorldPosition(V()), heel: l.foot.getWorldPosition(V()), q: l.foot.getWorldQuaternion(new THREE.Quaternion()) }));
    return this.held;
  }

  // contacts: [leftPlanted, rightPlanted]
  apply(contacts, dt) {
    if (!this.enabled || dt <= 0) return;
    this.legs[0].hip.parent.updateMatrixWorld(true);
    this.legs.forEach((leg, i) => {
      leg.hip.updateMatrixWorld(true);
      const held = this.held?.[i];
      const toe = held ? held.toe.clone() : leg.toe.getWorldPosition(V());
      // Re-express the animated toe height relative to the terrain under it.
      const gToe = this.#ground(toe.x, toe.z);
      const input = toe.clone();
      leg.rise = THREE.MathUtils.damp(leg.rise ?? 0, this.air ? 0 : gToe - this.groundOffset, 22, dt); // over an edge in a few frames, not one
      input.y += leg.rise;
      leg.contact.update(input, !!contacts[i], 0.2 * this.scale, this.toeHeight[i] + gToe, this.halflife, dt);

      // Toe target: locked/inertialized contact, never below the ground.
      const target = leg.contact.pos.clone();
      if (!this.air) target.y = Math.max(target.y, this.toeHeight[i] + this.#ground(target.x, target.z));

      const heel = held ? held.heel.clone() : leg.foot.getWorldPosition(V());
      let footWorldQ = held ? held.q.clone() : leg.foot.getWorldQuaternion(new THREE.Quaternion());
      const flatQ = footWorldQ.clone();
      // Tilt the foot to the slope while it is near the ground.
      if (this.groundAt && this.slopeAlign > 0) {
        const e = 0.12, n = new THREE.Vector3(
          this.#ground(target.x - e, target.z) - this.#ground(target.x + e, target.z), 2 * e,
          this.#ground(target.x, target.z - e) - this.#ground(target.x, target.z + e)).normalize();
        const near = 1 - THREE.MathUtils.smoothstep(target.y - this.toeHeight[i] - this.#ground(target.x, target.z), 0.02, 0.12);
        const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
        tilt.slerp(new THREE.Quaternion(), 1 - near * this.slopeAlign);
        footWorldQ = tilt.multiply(footWorldQ);
      }
      // Keep the foot's orientation: heel target = toe target - (toe - heel), rotated by the tilt.
      const footFwdQ = footWorldQ.clone().multiply(flatQ.invert());
      const heelTarget = target.clone().sub(toe.clone().sub(heel).applyQuaternion(footFwdQ));

      solveTwoBone(leg.hip, leg.knee, leg.foot, heelTarget);

      // restore foot world orientation
      leg.knee.updateMatrixWorld(true);
      const kneeQ = leg.knee.getWorldQuaternion(new THREE.Quaternion());
      leg.foot.quaternion.copy(kneeQ.invert().multiply(footWorldQ));
      leg.foot.updateMatrixWorld(true);
    });
  }
}

const setWorldQuat = (bone, q) => {
  const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(pq.invert().multiply(q));
  bone.updateMatrixWorld(true);
};

// Forward / left of the pelvis from the two hip joints.
function pelvisFrame(hipB) {
  const hips = hipB.parent;
  const legs = hips.children.filter((c) => /UpLeg$/.test(c.name));
  const l = legs.find((c) => /Left/.test(c.name)), r = legs.find((c) => /Right/.test(c.name));
  const left = l.getWorldPosition(V()).sub(r.getWorldPosition(V()));
  left.y = 0;
  left.normalize();
  const fwd = new THREE.Vector3().crossVectors(left, new THREE.Vector3(0, 1, 0)).normalize();
  return { left, fwd };
}

function solveTwoBone(hipB, kneeB, footB, t) {
  const a = hipB.getWorldPosition(V()), b = kneeB.getWorldPosition(V()), c = footB.getWorldPosition(V());
  const lab = a.distanceTo(b), lcb = b.distanceTo(c);
  const lat = THREE.MathUtils.clamp(a.distanceTo(t), 0.01, lab + lcb - 0.002 * (lab + lcb));

  // 1) Knee: set interior angle so |a-c| == lat
  const ba = a.clone().sub(b).normalize(), bc = c.clone().sub(b).normalize();
  const cur = Math.acos(THREE.MathUtils.clamp(ba.dot(bc), -1, 1));
  const want = Math.acos(THREE.MathUtils.clamp((lab * lab + lcb * lcb - lat * lat) / (2 * lab * lcb), -1, 1));
  // Knee hinge. Near-straight legs give an unreliable cross product, so blend
  // toward a hinge built from the pelvis: knees bend with the shin going back.
  const pelvis = pelvisFrame(hipB);
  const fallback = new THREE.Vector3().crossVectors(ba, pelvis.fwd.clone().negate()).normalize();
  let axis = new THREE.Vector3().crossVectors(ba, bc);
  const w = THREE.MathUtils.clamp(axis.length() / 0.25, 0, 1); // sin(~15°)
  axis = axis.normalize().multiplyScalar(w).add(fallback.multiplyScalar(1 - w));
  if (axis.dot(fallback) < 0 && w < 1) axis = fallback; // never hinge backwards
  axis.normalize();
  // rotating bc around axis (= ba x bc) by +x increases the angle from ba to bc
  const dq = new THREE.Quaternion().setFromAxisAngle(axis, want - cur);
  const kneeQ = kneeB.getWorldQuaternion(new THREE.Quaternion());
  setWorldQuat(kneeB, dq.multiply(kneeQ));

  // 2) Hip: swing so the foot points at the target
  const c2 = footB.getWorldPosition(V());
  const sw = new THREE.Quaternion().setFromUnitVectors(c2.sub(a).normalize(), t.clone().sub(a).normalize());
  const hipQ = hipB.getWorldQuaternion(new THREE.Quaternion());
  setWorldQuat(hipB, sw.multiply(hipQ));
}
