// Retargets the LAFAN1 motion database skeleton onto a Mixamo-named rig.
//
// Both skeletons have different bone axes and rest poses (LAFAN zero pose vs
// the GLB's A-pose). For every mapped bone we precompute a correction C so
// that   targetWorld = sourceWorld * C * targetRestWorld
// C = S * G, where G aligns the hips frames (up + left) of both rest poses
// and S is a swing that points the target bone along the source bone.
import * as THREE from 'three';
import { Bone, BoneNames } from './mm/database.js';

const MAP = {
  Hips: 'Hips', Spine: 'Spine', Spine1: 'Spine1', Spine2: 'Spine2', Neck: 'Neck', Head: 'Head',
  LeftUpLeg: 'LeftUpLeg', LeftLeg: 'LeftLeg', LeftFoot: 'LeftFoot', LeftToe: 'LeftToeBase',
  RightUpLeg: 'RightUpLeg', RightLeg: 'RightLeg', RightFoot: 'RightFoot', RightToe: 'RightToeBase',
  LeftShoulder: 'LeftShoulder', LeftArm: 'LeftArm', LeftForeArm: 'LeftForeArm', LeftHand: 'LeftHand',
  RightShoulder: 'RightShoulder', RightArm: 'RightArm', RightForeArm: 'RightForeArm', RightHand: 'RightHand',
};

// Child used to define each bone's direction. Leaves inherit their parent's swing.
const CHILD = {
  Hips: null, Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head', Head: null,
  LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', LeftFoot: 'LeftToe', LeftToe: null,
  RightUpLeg: 'RightLeg', RightLeg: 'RightFoot', RightFoot: 'RightToe', RightToe: null,
  LeftShoulder: 'LeftArm', LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand', LeftHand: null,
  RightShoulder: 'RightArm', RightArm: 'RightForeArm', RightForeArm: 'RightHand', RightHand: null,
};

const toQ = (q) => new THREE.Quaternion(q[1], q[2], q[3], q[0]);

// Pick a still, upright, feet-together standing frame.
function findNeutralFrame(db) {
  let best = 0, bestScore = Infinity;
  const len = (v) => Math.hypot(v[0], v[1], v[2]);
  const idle = db.clips?.find((c) => c.name === 'Neutral_ID') ?? { start: 0, stop: db.nframes };
  for (let f = idle.start; f < idle.stop; f += 4) {
    const hips = db.fkVel(f, Bone.Hips), lf = db.fkVel(f, Bone.LeftFoot), rf = db.fkVel(f, Bone.RightFoot);
    const head = db.fkVel(f, Bone.Head), lh = db.fkVel(f, Bone.LeftHand), rh = db.fkVel(f, Bone.RightHand);
    const still = len(hips.v) + len(lf.v) + len(rf.v) + 0.5 * (len(lh.v) + len(rh.v));
    // upright: head straight above hips
    const lean = Math.hypot(head.p[0] - hips.p[0], head.p[2] - hips.p[2]);
    // feet level and roughly shoulder width under the hips
    const feet = Math.abs(lf.p[1] - rf.p[1]) + Math.abs(Math.hypot(lf.p[0] - rf.p[0], lf.p[2] - rf.p[2]) - 0.22);
    // hands hanging low beside the hips
    const hands = Math.max(0, lh.p[1] - hips.p[1] + 0.05) + Math.max(0, rh.p[1] - hips.p[1] + 0.05);
    const score = still + 2 * lean + 2 * feet + 2 * hands;
    if (score < bestScore) { bestScore = score; best = f; }
  }
  return best;
}

export class Retargeter {
  constructor(model, db, prefix = 'mixamorig') {
    this.model = model;
    this.bones = {};
    model.traverse((o) => { if (o.isBone && o.name.startsWith(prefix)) this.bones[o.name.slice(prefix.length)] = o; });
    for (const k of Object.keys(MAP)) if (!this.bones[MAP[k]]) throw new Error(`Missing bone ${prefix}${MAP[k]}`);

    model.updateMatrixWorld(true);
    const tgtPos = {}, tgtRot = {};
    for (const k of Object.keys(MAP)) {
      const b = this.bones[MAP[k]];
      tgtPos[k] = b.getWorldPosition(new THREE.Vector3());
      tgtRot[k] = b.getWorldQuaternion(new THREE.Quaternion());
    }

    // Source rest pose: identity rotations, local offsets from frame 0.
    const srcPos = [];
    for (let i = 0; i < db.nbones; i++) {
      const lp = new THREE.Vector3(...db.p(0, i));
      const par = db.parents[i];
      srcPos[i] = par === -1 ? new THREE.Vector3() : srcPos[par].clone().add(lp);
    }
    const sp = (k) => srcPos[Bone[k]];

    const frame = (up, left) => {
      up = up.clone().normalize();
      left = left.clone().sub(up.clone().multiplyScalar(left.dot(up))).normalize();
      const fwd = new THREE.Vector3().crossVectors(left, up);
      return new THREE.Matrix4().makeBasis(left, up, fwd);
    };
    const Bs = frame(sp('Spine').clone().sub(sp('Hips')), sp('LeftUpLeg').clone().sub(sp('RightUpLeg')));
    const Bt = frame(tgtPos.Spine.clone().sub(tgtPos.Hips), tgtPos.LeftUpLeg.clone().sub(tgtPos.RightUpLeg));
    const G = new THREE.Quaternion().setFromRotationMatrix(Bs.clone().multiply(Bt.clone().transpose()));

    // Calibrate against a neutral standing frame of the database: at that frame
    // the torso, neck, head, shoulders and legs reproduce the target rest
    // posture exactly. Only the upper/lower arms get a swing so the arms hang
    // like the source (the target rest is an A-pose).
    const ref = (db.neutral ??= findNeutralFrame(db));
    this.refFrame = ref;
    const Qref = {}, Pref = {};
    for (const k of Object.keys(MAP)) {
      const fk = db.fkVel(ref, Bone[k]);
      Qref[k] = toQ(fk.r);
      Pref[k] = new THREE.Vector3(...fk.p);
    }
    // Target rest frame -> source reference frame, kept upright: world up plus
    // the horizontal facing (from the hip joints) of both. Copying the source
    // pelvis tilt here would make the whole character lean.
    const Y = new THREE.Vector3(0, 1, 0);
    const flatLeft = (l, r) => { const v = l.clone().sub(r); v.y = 0; return v.normalize(); };
    const uprightFrame = (left) => new THREE.Matrix4().makeBasis(left, Y, new THREE.Vector3().crossVectors(left, Y));
    const Bref = uprightFrame(flatLeft(Pref.LeftUpLeg, Pref.RightUpLeg));
    const BtUp = uprightFrame(flatLeft(tgtPos.LeftUpLeg, tgtPos.RightUpLeg));
    const H = new THREE.Quaternion().setFromRotationMatrix(Bref.multiply(BtUp.transpose()));
    const SWING = ['LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm'];
    const S = {};
    for (const k of SWING) {
      const c = CHILD[k];
      const tdir = tgtPos[c].clone().sub(tgtPos[k]).normalize().applyQuaternion(H);
      const sdir = Pref[c].clone().sub(Pref[k]).normalize();
      S[k] = new THREE.Quaternion().setFromUnitVectors(tdir, sdir);
    }
    // Forearm swing is applied on top of the upper arm swing.
    for (const side of ['Left', 'Right']) {
      S[`${side}ForeArm`] = S[`${side}ForeArm`].clone();
      S[`${side}Hand`] = S[`${side}ForeArm`].clone();
    }
    this.C = {};
    for (const k of Object.keys(MAP)) {
      const s = S[k] ?? new THREE.Quaternion();
      this.C[k] = Qref[k].clone().invert().multiply(s).multiply(H);
    }
    this.restRot = tgtRot;

    // Scale source positions by leg length ratio.
    const leg = (P, a, b, c) => P(a).distanceTo(P(b)) + P(b).distanceTo(P(c));
    const srcLeg = leg(sp, 'LeftUpLeg', 'LeftLeg', 'LeftFoot');
    const tgtLeg = leg((k) => tgtPos[k], 'LeftUpLeg', 'LeftLeg', 'LeftFoot');
    this.scale = tgtLeg / srcLeg;

    // Order: parents first (LAFAN order already is).
    this.order = Object.keys(MAP).sort((a, b) => Bone[a] - Bone[b]);
    this.hipsParent = this.bones.Hips.parent;
    this.dbParents = db.parents;
    this._w = {};
  }

  // pose: { pos: [[x,y,z]...], rot: [[w,x,y,z]...] } global (world) source transforms
  apply(pose) {
    const W = this._w;
    const tmp = new THREE.Quaternion();
    this.hipsParent.updateMatrixWorld(true);
    const hipsParentQ = this.hipsParent.getWorldQuaternion(new THREE.Quaternion());

    for (const k of this.order) {
      const w = toQ(pose.rot[Bone[k]]).multiply(this.C[k]).multiply(this.restRot[k]);
      W[k] = w;
      const bone = this.bones[MAP[k]];
      const parentName = k === 'Hips' ? null : BoneNames[this._parentIdx(k)];
      const pq = parentName ? W[parentName] : hipsParentQ;
      bone.quaternion.copy(tmp.copy(pq).invert().multiply(w));
    }

    const hp = pose.pos[Bone.Hips];
    const world = new THREE.Vector3(hp[0], hp[1], hp[2]).multiplyScalar(this.scale);
    world.y += this.groundOffset ?? 0; // terrain height under the character
    this.bones.Hips.position.copy(this.hipsParent.worldToLocal(world));
  }

  _parentIdx(k) {
    return this.dbParents[Bone[k]];
  }
}
