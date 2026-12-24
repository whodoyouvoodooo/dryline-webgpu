// One full body for both views: the MetaHuman-derived character with the anatomy bound to the same
// joints, moved by motion matching, aiming with its spine and holding the gun with its own hands.
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Retargeter } from './retarget.js';
import { FootIK } from './footik.js';
import { MotionMatcher } from './mm/controller.js';
import { Gloves } from './gloves.js';
import { U, SHOWS, kindOf, skin, cloth, head, tissue, ghost, glow } from './materials.js';
import { leadOf, runDrive, sideStep, freeArm } from './gait.js';
import { pelvis, legs } from './moves.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
export const X = V(1), Y = V(0, 1), turnY = (a) => Q().setFromAxisAngle(Y, a), turnX = (a) => Q().setFromAxisAngle(X, a);
export const clamp = THREE.MathUtils.clamp, swing = (a, b) => Q().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
export const basis = (x, y) => { x = x.clone().normalize(); const z = x.clone().cross(y).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)); };
export const wq = (b) => b.getWorldQuaternion(Q()), wp = (b) => b.getWorldPosition(V());
export const setWorld = (b, q) => { b.quaternion.copy(wq(b.parent).invert().multiply(q)); b.updateMatrixWorld(true); };
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'];

export class Body {
  static async load(renderer, db, say) {
    const ktx = new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer), gl = new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder), tl = new THREE.TextureLoader();
    const tex = async (n, srgb) => { const t = await tl.loadAsync(`/skin/g9_${n}.jpg`); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };
    say('Loading the body and its anatomy');
    const [gloves, p, a, color, normal, mr] = await Promise.all([Gloves.load(), gl.loadAsync('/models/petite.glb'), gl.loadAsync('/models/anatomy.glb'), tex('basecolor', true), tex('normal'), tex('metalrough')]);
    ktx.dispose();
    return new Body(p.scene, a.scene, { color, normal, mr }, db, gloves);
  }

  // Another body with the same joints and none of the meshes: one of the squad. It borrows the measurements of this one.
  twin() { return new Body(null, null, null, this.db, null, this); }
  #borrow(of) {
    const top = new THREE.Group(), made = this.bones = new Map();
    for (const [name, b] of of.bones) {
      if (!name.startsWith('mixamorig')) continue; const r = of.rest[name.replace('mixamorig', '')], c = new THREE.Bone(); c.name = name; c.position.copy(r.at); c.quaternion.copy(r.l); c.scale.copy(b.scale); made.set(name, c);
      if (made.has(b.parent.name)) made.get(b.parent.name).add(c); else { b.parent.updateWorldMatrix(true, false); b.parent.matrixWorld.decompose(top.position, top.quaternion, top.scale); top.add(c); }
    }
    top.updateMatrixWorld(true); return top;
  }

  constructor(model, anatomy, maps, db, gloves, of) {
    this.db = db; this.anatomy = []; this.shell = []; this.of = of; this.model = model ??= this.#borrow(of);
    if (!of) this.#dress(model, anatomy, maps, gloves); const bones = this.bones;
    this.retarget = new Retargeter(model, db); this.mm = new MotionMatcher(db, { clampMaxDistance: 0.1, clampMaxAngle: 0.4 * Math.PI, simVelocityHalflife: 0.16, simRotationHalflife: 0.2 });
    this.feet = new FootIK(this.retarget); this.scale = this.retarget.scale; this.acc = 0;
    // rest pose, for turning bones by what they should face
    const B = (n) => bones.get('mixamorig' + n); this.B = B;
    this.rest = {}; for (const [n, b] of bones) this.rest[n.replace('mixamorig', '')] = { p: wp(b), q: wq(b), l: b.quaternion.clone(), at: b.position.clone() };
    if (of) this.eyeRest = of.eyeRest;
    else { const eyes = new THREE.Box3(); model.traverse((o) => { if (o.isMesh && /_eye/i.test(o.name)) eyes.union(new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position)); }); this.eyeRest = eyes.getCenter(V()); this.eyeRest.z += 0.01; }
    this.arm = ['Left', 'Right'].map((s, k) => {
      const r = this.rest, w = r[s + 'Hand'].p, m = r[s + 'HandMiddle1'].p, i = r[s + 'HandIndex1'].p, p = r[s + 'HandPinky1'].p;
      return { s, k, sh: B(s + 'Shoulder'), up: B(s + 'Arm'), fore: B(s + 'ForeArm'), hand: B(s + 'Hand'), frame: basis(m.clone().sub(w), p.clone().sub(i)), knuckle: m.clone().sub(w), a: r[s + 'Arm'].p.distanceTo(r[s + 'ForeArm'].p), b: r[s + 'ForeArm'].p.distanceTo(w),
        fingers: FINGERS.map((f) => [1, 2, 3].map((n) => B(`${s}Hand${f}${n}`))) };
    });
    // relaxed fingers: each joint bends about the line across the knuckles, towards the palm
    for (const A of this.arm) {
      const at = (b) => this.rest[b.name.replace('mixamorig', '')], across = at(A.fingers[3][0]).p.clone().sub(at(A.fingers[0][0]).p).normalize();
      A.curl = A.fingers.map((bs, n) => {
        const d = (i, j) => at(bs[j]).p.clone().sub(at(bs[i]).p).normalize(), tip = V(0, 1).applyQuaternion(at(bs[2]).q), bend = d(0, 1).cross(n === 4 ? tip : d(1, 2)), axis = n === 4 ? bend.normalize() : across.clone().multiplyScalar(Math.sign(bend.dot(across)) || 1);
        return bs.map((b) => ({ b, l: at(b).l, axis: axis.clone().applyQuaternion(at(b).q.clone().invert()).normalize() }));
      });
    }
    for (const A of this.arm) A.spread = A.fingers.map((bs, n) => { const at = (b) => this.rest[b.name.replace('mixamorig', '')], d = at(bs[1]).p.clone().sub(at(bs[0]).p).normalize(); return A.curl[n][0].axis.clone().cross(d.applyQuaternion(at(bs[0]).q.clone().invert())).normalize(); });
    if (!of) this.#creases();
    this.stand = db.fkVel(this.retarget.refFrame, 1).p[1] * this.scale;
    this.eye = new THREE.Matrix4(); this.eyePos = V(0, 1.6, 0); this.pull = 0.05; this.armed = 1; this.t = 0; this.layer = 0;
    if (!of) { this.ghost = ghost(); this.setLayer(0); }
  }

  #dress(model, anatomy, maps, gloves) {
    this.maps = maps;
    model.updateMatrixWorld(true);
    // The file holds one skeleton per garment, the copies renamed _1, _2 ... : everything moves onto the first.
    const bones = new Map(), copies = [], one = (n) => n.replace(/_\d+$/, ''); model.traverse((o) => { if (o.isBone) { if (o.name === one(o.name)) bones.set(o.name, o); else copies.push(o); } }); this.bones = bones;
    const wear = []; model.traverse((o) => { if (o.isSkinnedMesh) o.bind(new THREE.Skeleton(o.skeleton.bones.map((b) => bones.get(one(b.name))), o.skeleton.boneInverses), o.bindMatrix); else if (o.isMesh && !bones.has(o.parent.name) && bones.has(one(o.parent.name))) wear.push(o); });
    for (const o of wear) bones.get(one(o.parent.name)).add(o);
    for (const o of copies) if (!o.parent.isBone) o.removeFromParent();
    const drop = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false; o.geometry.morphAttributes = {}; o.morphTargetInfluences = undefined; o.morphTargetDictionary = undefined;
      if (/teeth/i.test(o.name)) { drop.push(o); return; }                    // 167k triangles behind closed lips
      const h = /eye|brow|lash|hair/i.test(o.name), b = /fitted_body/i.test(o.name);
      const m = b ? skin(o.material, maps) : h ? head(o.material) : cloth(o.material);
      o.userData.raw = o.material; o.userData.solid = o.material = m; o.receiveShadow = true;
      o.castShadow = b || /hair/i.test(o.name) || ['body', 'whole', 'canvas', 'pockets', 'sole', 'cap'].includes(m.name);
      this.shell.push(o); o.userData.head = h; o.userData.skin = b;
    });
    drop.forEach((o) => o.removeFromParent());
    // Weights stored in 8 bits don't quite add up to one, which pulls vertices towards the world's centre, further the
    // further away she is. Whole numbers again, in full precision.
    const whole = (o) => { const w = o.geometry.attributes.skinWeight, out = new Float32Array(w.count * 4); for (let i = 0; i < w.count; i++) { let t = 0; for (let j = 0; j < 4; j++) t += out[i * 4 + j] = w.getComponent(i, j); for (let j = 0; j < 4; j++) out[i * 4 + j] /= t || 1; } o.geometry.setAttribute('skinWeight', new THREE.BufferAttribute(out, 4)); };
    [model, anatomy].forEach((r) => r.traverse((o) => o.isSkinnedMesh && whole(o)));
    this.#tuck();
    // Anatomy joins the same skeleton, bone for bone. Heart, lungs, diaphragm and jaw keep joints of their own.
    anatomy.updateMatrixWorld(true);
    const extra = [], meshes = []; anatomy.traverse((o) => { if (o.isBone && o.name.startsWith('anatomy')) extra.push(o); if (o.isSkinnedMesh) meshes.push(o); });
    for (const o of extra) { bones.get(o.parent.name).add(o); bones.set(o.name, o); }
    this.organ = Object.fromEntries(extra.map((o) => [o.name.slice(7), o]));
    for (const o of meshes) {
      o.bind(new THREE.Skeleton(o.skeleton.bones.map((b) => bones.get(b.name)), o.skeleton.boneInverses.map((m) => m.clone())), o.bindMatrix.clone());
      o.userData.solid = o.material = tissue(o.material, o.name); o.userData.kind = kindOf(o.name); o.frustumCulled = false; o.receiveShadow = true; o.castShadow = true; o.visible = false;
      model.add(o); this.anatomy.push(o);
    }
    model.updateMatrixWorld(true); this.gloves = gloves.wear(model, bones, this.shell.filter((o) => o.userData.skin));
  }

  // Where each bit of finger skin lies: how far past the middle and the last joint (metres), back (1) or palm side (-1), and
  // how far out along the finger. The skin shader draws the creases and the redder knuckles and tips from it.
  #creases() {
    const v = V(), n = V(), at = (b) => this.rest[b.name.replace('mixamorig', '')];
    const lines = this.arm.flatMap((A) => A.fingers.map((bs, f) => { const p = bs.map((b) => at(b).p), d = [p[1].clone().sub(p[0]).normalize(), p[2].clone().sub(p[1]).normalize()]; return { x: Math.sign(p[0].x), p, d, len: p[0].distanceTo(p[1]), mid: p[1].distanceTo(p[2]), palm: A.curl[f][1].axis.clone().applyQuaternion(at(bs[1]).q).cross(d[1]).normalize() }; }));
    for (const o of this.shell.filter((x) => x.userData.skin)) {
      const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, out = new Float32Array(P.count * 4);
      for (let i = 0; i < P.count; i++) {
        out[i * 4] = out[i * 4 + 1] = -1; v.fromBufferAttribute(P, i).applyMatrix4(o.bindMatrix); if (Math.abs(v.x) < 0.36) continue; let best = 0.016, L = null, on = 0;
        for (const l of lines) { if (l.x * v.x < 0) continue; for (const [a, d, len, from] of [[l.p[0], l.d[0], l.len, 0], [l.p[1], l.d[1], l.mid + 0.03, l.len]]) { const w = v.clone().sub(a), t = w.dot(d), c = w.addScaledVector(d, -Math.max(0, Math.min(len, t))).length(); if (c < best) { best = c; L = l; on = from + Math.min(len, t); } } }
        if (!L) continue; n.fromBufferAttribute(N, i).transformDirection(o.bindMatrix); out[i * 4] = on - L.len; out[i * 4 + 1] = on - L.len - L.mid; out[i * 4 + 2] = -n.dot(L.palm); out[i * 4 + 3] = Math.max(0, Math.min(1, on / (L.len + L.mid + 0.02)));
      }
      o.geometry.setAttribute('finger', new THREE.BufferAttribute(out, 4));
    }
  }
  // Skin lying just under a garment is drawn in a few millimetres, so it never shows through when both bend.
  #tuck() {
    const cell = 0.02, grid = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`, inv = new THREE.Matrix4(), v = V(), n = V();
    for (const o of this.shell) if (!o.userData.head && !o.userData.skin) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.bindMatrix); const k = key(v.x, v.y, v.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(v.x, v.y, v.z); } }
    const o = this.shell.find((x) => x.userData.skin), p = o.geometry.attributes.position, N = o.geometry.attributes.normal, out = new Float32Array(p.count * 3), hid = o.userData.tucked = new Float32Array(p.count); inv.copy(o.bindMatrix).invert(); let moved = 0;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.bindMatrix); n.fromBufferAttribute(N, i).transformDirection(o.bindMatrix); let best = 1;
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const g = grid.get(key(v.x + a * cell, v.y + b * cell, v.z + c * cell)); if (g) for (let j = 0; j < g.length; j += 3) best = Math.min(best, (g[j] - v.x) ** 2 + (g[j + 1] - v.y) ** 2 + (g[j + 2] - v.z) ** 2); }
      const t = 1 - THREE.MathUtils.smoothstep(Math.sqrt(best), 0.008, 0.02); if (t > 0) { v.addScaledVector(n, -0.009 * t); moved++; hid[i] = t; }
      v.applyMatrix4(inv).toArray(out, i * 3);
    }
    o.geometry.setAttribute('position', new THREE.BufferAttribute(out, 3)); this.tucked = moved / p.count;
    // Dressed, the skin from the belt down to the ankles isn't drawn at all: no stride or fold can push it through the trousers.
    let belt = 9; for (const s of this.shell) if (/waistband/i.test(s.userData.raw.name)) { const q = s.geometry.attributes.position; for (let i = 0; i < q.count; i++) belt = Math.min(belt, v.fromBufferAttribute(q, i).applyMatrix4(s.bindMatrix).y); } belt += 0.03; if (!(belt > 0.85 && belt < 1.05)) return void console.warn('no belt line', belt);
    const at = new Float32Array(p.count * 2), all = o.geometry.index, keep = []; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.bindMatrix); at[i * 2] = Math.abs(v.x); at[i * 2 + 1] = v.y; }
    for (let f = 0; f < all.count; f += 3) { const t = [all.getX(f), all.getX(f + 1), all.getX(f + 2)], y = t.map((i) => at[i * 2 + 1]), top = Math.max(...y), low = Math.min(...y); if (!(Math.max(...t.map((i) => at[i * 2])) < 0.27 && top < belt && !(top > 0.09 && low < 0.17))) keep.push(...t); }
    o.userData.index = { all, worn: new THREE.BufferAttribute(new Uint32Array(keep), 1) };
  }

  setLayer(i, systems) {
    this.layer = i; U.layer.value = i; const show = systems ?? SHOWS[i], x = i === 5;
    for (const o of this.shell) { o.visible = i < 2 || (x && !o.userData.head); o.material = x ? this.ghost : o.userData.solid; o.castShadow = x ? false : (o.userData.cast ??= o.castShadow); }
    for (const o of this.shell) if (o.userData.index) o.geometry.setIndex(i ? o.userData.index.all : o.userData.index.worn);
    if (this.gloves) this.gloves.visible = i < 1 && U.gloves.value > 0.5;
    for (const o of this.anatomy) { o.visible = show.includes(o.userData.kind); o.userData.glow ??= glow(o.name); o.material = x ? o.userData.glow : o.userData.solid; o.castShadow = !x && i > 1 && o.visible; }
  }

  // Every bone back to how the model was bound.
  rested() { for (const b of this.bones.values()) { const r = this.rest[b.name.replace('mixamorig', '')]; b.quaternion.copy(r.l); if (r.at) b.position.copy(r.at); } this.model.updateMatrixWorld(true); }

  wearGloves(on) { U.gloves.value = on ? 1 : 0; this.setLayer(this.layer); }

  // Locomotion: the matcher follows the capsule. Speeds past the recorded 4 m/s play the same strides faster.
  move(dt, player, look, facing) {
    this.tick = (this.tick || 0) + 1; this.dt = dt; const s = this.scale, v = player.v, w = player.walk, sp = Math.hypot(v[0], v[2]), kind = w.low > 0.45 && (w.floorPose <= 0 || w.phase === 'up') && w.slide <= 0 ? 2 : 1, mm = this.mm, busy = w.floorPose > 0 || w.dive > 0, // under a slide the run goes on, so she comes out of it running
      lively = player.lively;
    let rate = clamp(sp / (this.db.top?.[kind] ?? 3.9) / s, 1, 1.7); if (lively && kind === 1 && sp > 4 && !busy) rate = Math.min(rate, 1.12 + 0.17 * THREE.MathUtils.smoothstep(sp, 5.95, 9.5)); // the fastest recorded runs, without a frantic clock
    if (player.tune && kind === 1 && !player.sprinting && !busy) rate *= 1 + (player.tune.tempo - 1) * THREE.MathUtils.smoothstep(sp, 2, 5);
    rate *= this.tempo ?? 1; // no two of the squad keep exactly the same time
    const vel = busy ? [0, 0] : [v[0] / s / rate, v[2] / s / rate];
    this.acc += Math.min(dt, 0.1) * rate; const hipYaw = look.yaw - (this.hipLead = leadOf(this, dt, player, look, facing && !busy && kind === 1, sp));
    while (this.acc >= 1 / 60) { mm.keep(); mm.update(1 / 60, { vel, camYaw: hipYaw, strafe: facing && !player.sprinting, run: true, tag: kind, idle: !!lively && player.ground && sp < 0.12 && kind === 1 && w.low < 0.1 && !busy }); this.acc -= 1 / 60; const ago = this.acc / rate; mm.follow([(player.p[0] - v[0] * ago) / s, (player.p[2] - v[2] * ago) / s], vel); } // where the player was at that step, not where this frame ends
    const R = this.retarget; R.groundOffset = player.p[1]; R.apply(mm.between(this.acc * 60, [player.p[0] / s, 0, player.p[2] / s])); const leap = this.leaps ? (this.leaps.step(dt, this, player, look.yaw, facing), this.leaps.over(this, player, this.seen)) : false, soft = 1 - (this.leaps?.on ?? 0), strike = !!this.strikes?.over(this, player, look.yaw, this.seen) || leap;
    const hips = this.B('Hips'), F = this.feet, held = F.capture(), low = w.low, fp = w.floorPose, fwd = turnY(look.yaw + Math.PI), slide = w.glide || 0;
    hips.updateMatrixWorld(true);
    const hp = wp(hips); if (lively) { runDrive(this, dt, player, look, facing, held, hp, sp); sideStep(this, dt, player, look, facing, held, hp, sp, fwd); }
    hp.y -= Math.max(0, 0.36 * low - Math.max(0, this.stand + player.p[1] - hp.y)) * (1 - fp) + 0.1 * w.dip * (1 - fp) * (this.seen ? 1 : soft);
    const hard = (this.hard = THREE.MathUtils.damp(this.hard || 0, player.high || 0, 9, dt)) * (this.driveRun || 0); // all out: the pelvis tips forward too, and turns with the leading leg
    if (hard > 0.01) { setWorld(hips, turnY(look.yaw + Math.PI - 0.2 * hard * (this.swingRun || 0)).multiply(turnX(0.2 * hard)).multiply(turnY(-look.yaw - Math.PI)).multiply(wq(hips))); hp.y -= 0.02 * hard; }
    pelvis(this, dt, player, look, hp);
    hips.position.copy(hips.parent.worldToLocal(hp)); hips.updateMatrixWorld(true);
    const air = !player.ground && !fp; this.air = THREE.MathUtils.damp(this.air || 0, air ? 1 : 0, 12, dt);
    if (air) held.forEach((h, i) => { const l = (i ? 0.2 : 0.1) * this.air * soft * (1 - 0.75 * low), d = low > 0.05 ? Math.min(0, hp.y - 0.27 - h.heel.y - l) * this.air * low * soft : 0; h.heel.y += l + d; h.toe.y += l * 0.7 + d; }); // stepping off an edge in a crouch her hips are low: the feet stay under them
    const bal = this.tricks?.balance, top = player.ground && bal?.beam ? player.p[1] : bal?.under ?? null; // on something narrow, or about to land on it, a foot beside it is not over the street below
    F.groundOffset = player.p[1]; F.air = air; F.groundAt = (x, z) => (top ?? player.floorAt(x, z, player.p[1] + 0.33)); F.slopeAlign = 0;
    if (fp < 0.5) { const i = mm.frameIndex * this.db.ncontacts, c = this.db.contacts; F.apply(strike || air || slide > 0.3 || (this.sideBlend ?? 0) > 0.035 ? [0, 0] : [c[i], c[i + 1]], dt); } else F.resetContacts();
    legs(this, player); const T = this.tricks; if (T) { T.step(dt, this, this.seen, player); T.balance.over(this, player, dt, look); T.over(this, player, dt); T.climb.over(this, player, dt, look); if (!this.seen && !T.on) player.air?.over(this); }
  }

  // Chest, neck and head come round to where the player looks. Leaves this.eye.
  aim(dt, look, w) {
    const B = this.B, R = this.rest, fp = w.floorPose; this.t += dt; const tr = this.tricks, laid = tr?.on > 0 ? ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head'].map((n) => [B(n), B(n).quaternion.clone()]) : null; this.armed = THREE.MathUtils.damp(this.armed, tr?.put ? 0 : w.armed, tr?.put ? 24 : 8, dt);
    const drive = (this.driveRun || 0) * (1 - w.zoom), base = turnY(look.yaw + Math.PI), blade = (w.twist || 0) + 0.05 + 0.45 * this.armed * (1 - 0.35 * fp) - drive * (0.19 + 0.18 * w.run + 0.092 * (this.swingRun || 0)), sit = w.sit || 0, up = 0.09 + 0.28 * w.low * (1 - sit) + 0.14 * w.run + drive * (0.105 + 0.048 * w.run + 0.2 * (w.high || 0)), lean = THREE.MathUtils.lerp(up + sit * (-0.36 + 0.2 * w.zoom - up), w.back ? -0.62 : 1.13 + 0.12 * (w.dip || 0), fp);
    const goal = base.clone().multiply(turnY(-blade)).multiply(turnX(-look.pitch * (w.box ? 0.78 : 0.5) * (1 - fp) + lean + (0.008 + 0.016 * (w.tired || 0)) * Math.sin(this.breath = (this.breath || 0) + dt * (1.7 + 4 * (w.tired || 0))))), inv = goal.clone().invert();
    [['Spine', 0.34], ['Spine1', 0.5], ['Spine2', 1]].forEach(([n, f]) => {
      const b = B(n), top = B('Spine2'), now = wq(top).multiply(R.Spine2.q.clone().invert()), sway = Q().slerp(inv.clone().multiply(now), 0.2 * (1 - w.zoom)), D = goal.clone().multiply(sway).multiply(now.invert());
      if (D.w < 0) D.set(-D.x, -D.y, -D.z, -D.w);
      setWorld(b, Q().slerp(D, f * (w.box ? 1 - 0.88 * (w.own || 0) : this.armed)).multiply(wq(b)));
    }); if (w.own > 0.01) { const s = B('Spine1'), a = V(1, 0, 0).applyQuaternion(base); setWorld(s, Q().setFromAxisAngle(a, -look.pitch * 0.5 * w.own).multiply(wq(s))); } // a recorded strike keeps its own back, bent to where the player looks
    const face = turnY(look.yaw + Math.PI + (w.gaze || 0)).multiply(turnX(-look.pitch * 0.92)), free = 1 - this.armed;
    // hands free: the head still looks where the player looks, as far as a neck goes
    const chest = V(0, 0, 1).applyQuaternion(wq(B('Spine2')).multiply(R.Spine2.q.clone().invert())), off = Math.atan2(Math.sin(look.yaw + Math.PI - Math.atan2(chest.x, chest.z)), Math.cos(look.yaw + Math.PI - Math.atan2(chest.x, chest.z)));
    this.glance = THREE.MathUtils.damp(this.glance ?? 0, Math.abs(off) < 1.9 ? clamp(off, -1.1, 1.1) : 0, 7, dt); this.nod = THREE.MathUtils.damp(this.nod ?? 0, Math.abs(off) < 1.9 ? clamp(look.pitch, -0.7, 0.6) : 0, 7, dt);
    const loose = turnY(Math.atan2(chest.x, chest.z) + this.glance).multiply(turnX(-this.nod * 0.8)), gaze = w.studio ? 0 : 0.75;
    for (const [n, f] of [['Neck', 0.5], ['Head', 1]]) { const b = B(n), q = wq(b), g = face.clone().multiply(R[n].q), l = q.clone().slerp(loose.clone().multiply(R[n].q), f * gaze); setWorld(b, l.slerp(g, f * (w.box ? 1 : 1 - free))); }
    if (laid) { laid.forEach(([b, q]) => b.quaternion.slerp(q, tr.on)); laid[0][0].updateMatrixWorld(true); } // in a vault or a roll the recorded back and neck are kept
    if (free > 0.01) for (const A of this.arm) A.curl.forEach((js, n) => js.forEach(({ b, l, axis }, j) => { // a loose hand, closing with speed
      const c = (n === 4 ? 0.1 : [0.2, 0.27, 0.33, 0.38][n] * [1, 1.15, 0.8][j]) * (1 + 1.5 * w.pace) + 0.04 * Math.sin(this.t * 0.9 + n * 0.7 + A.k * 2);
      b.quaternion.copy(l).multiply(Q().setFromAxisAngle(axis, c));
    }));
    const H = B('Head'), hq = wq(H).multiply(R.Head.q.clone().invert()), hp = wp(H);
    this.eyePos.copy(this.eyeRest).sub(R.Head.p).applyQuaternion(hq).add(hp);
    if (!this.of) U.head.value.copy(V(0, 0.075, 0.03).applyQuaternion(hq).add(hp));
    this.eye.compose(this.eyePos, Q().setFromEuler(new THREE.Euler(look.pitch, look.yaw, 0, 'YXZ')), V(1, 1, 1)); if (this.of) return;
    // heart and breath
    const beat = Math.pow(Math.max(0, Math.sin(this.t * 7.2)), 6) * 0.07, air = Math.sin(this.t * 1.7) * 0.025;
    this.organ.Heart?.scale.setScalar(1 - beat); for (const k of ['LeftLung', 'RightLung']) this.organ[k]?.scale.setScalar(1 + air); this.organ.Diaphragm?.scale.set(1, 1 - air * 2, 1);
  }

  // Where one hand goes: her knuckles on the original hand's knuckles, turned like its palm, then the small fit that lays
  // her own, smaller hand on this gun (tools/grips.js). `fit.w` fades as the hand leaves its place, to reload for instance.
  hold(guns, k) {
    const A = this.arm[k], h = guns.hand(k), f = h.fingers, turn = basis(f[1][0].clone().sub(h.wrist), f[3][0].clone().sub(f[0][0])).multiply(A.frame.clone().invert());
    const goal = f[1][0].clone().sub(A.knuckle.clone().applyQuaternion(turn)), q = turn.multiply(this.rest[A.s + 'Hand'].q), fit = guns.fit(k);
    if (fit) { const x = fit.x, r = V(x[3], x[4], x[5]).multiplyScalar(fit.w), a = r.length(); goal.add(V(x[0], x[1], x[2]).multiplyScalar(0.05 * fit.w).applyQuaternion(q)); if (a > 1e-6) q.multiply(Q().setFromAxisAngle(r.divideScalar(a), a)); }
    return { h, goal, q, fit };
  }
  palm(guns, A) { const h = guns.hand(A.k), f = h.fingers; return basis(f[1][0].clone().sub(h.wrist), f[3][0].clone().sub(f[0][0])).multiply(A.frame.clone().invert()).multiply(this.rest[A.s + 'Hand'].q); }
  // Local turns of all fifteen finger joints when each piece points the way the original's does, for a hand at `hand`.
  fingersAt(A, f, hand) {
    const out = [], q0 = Q().setFromRotationMatrix(hand);
    A.fingers.forEach((bs, n) => { const up = q0.clone(); bs.forEach((b, j) => { const l = this.rest[b.name.replace('mixamorig', '')].l, w = up.clone().multiply(l), next = (j < 2 ? bs[j + 1].position.clone() : bs[2].position.clone().applyQuaternion(this.rest[bs[2].name.replace('mixamorig', '')].l.clone().invert())).applyQuaternion(w), s = swing(next, f[n][j + 1].clone().sub(f[n][j])).multiply(w); out.push(up.clone().invert().multiply(s)); up.copy(s); }); });
    return out;
  }

  // How far each arm falls short of the gun, with the shoulder's give counted in. The gun then comes in by that much.
  // `most`: while a gun is being drawn its support hand starts far off, which is no reason to haul the gun back.
  reach(guns, dt, most = 0.42) {
    if (this.armed < 0.02 || !guns.now) return 0; const need = this.short(guns);
    this.pull = clamp(this.pull + (need > 0 ? need * 1.15 : Math.max(need, -0.04) * (1 - Math.exp(-dt * 7))), 0, most);
    return this.pull < most ? need : 0;
  }
  short(guns) {
    let need = -1;
    for (const A of this.arm) {
      if (!A.k && guns.release > 0.08) continue; const { goal } = this.hold(guns, A.k);
      const b = wp(A.sh), S = wp(A.up).sub(b); S.applyQuaternion(Q().slerp(swing(S, goal.clone().sub(b)), 0.38)).add(b);
      need = Math.max(need, S.distanceTo(goal) - (A.a + A.b) * 0.985);
    }
    return need;
  }

  // Reloading: a hand that is about to go further than its arm does brings the gun in beforehand, evenly, instead of with a jerk.
  foresee(guns, p, left, whole, dt) {
    let v = 0; for (const t of [0.05, 0.1, 0.15, 0.21]) { if (t >= left) break; guns.animate(p.clip, p.at + t / whole, 1); guns.place(this.eye, p, this.pull); v = Math.max(v, (this.short(guns) * 1.15) / t); }
    this.pull = Math.min(0.42, this.pull + v * dt);
  }

  // A gun just taken up: how far in it is held at rest, so that it is drawn straight to its place.
  settle(guns, p) {
    this.pull = 0; guns.animate('idle', 0, 1); guns.place(this.eye, p, 0);
    for (let k = 0; k < 12 && this.reach(guns, 0) > 0.001; k++) guns.place(this.eye, p, this.pull);
    return (this.rested = this.pull);
  }

  // A pair: each pistol stays with its hand, so where the arm runs out the pistol comes to the hand.
  join(guns) {
    if (this.armed < 0.02 || !guns.now?.frames) return;
    for (const A of this.arm) {
      const { goal } = this.hold(guns, A.k), b = wp(A.sh), S = wp(A.up).sub(b); S.applyQuaternion(Q().slerp(swing(S, goal.clone().sub(b)), 0.3)).add(b);
      const d = goal.clone().sub(S), over = d.length() - (A.a + A.b) * 0.97; if (over > 0) guns.shift(A.k, d.normalize().multiplyScalar(-over));
    }
  }

  // One arm to a wrist: `goal` in the world, `handq` the hand's turn there, `hint` where the elbow would go, `w` how much of it.
  limb(A, goal, handq, hint, w) {
    A.sh.quaternion.slerp(this.rest[A.s + 'Shoulder'].l, w); A.sh.updateMatrixWorld(true); // reach: the shoulder gives a little before the arm runs out
    let S = wp(A.up), d = S.distanceTo(goal); const L = A.a + A.b, base = wp(A.sh);
    const give = clamp((d - L * 0.86) / (L * 0.25), 0, 1) * 0.38 * w;
    if (give > 0) { const q = Q().slerp(swing(S.clone().sub(base), goal.clone().sub(base)), give); setWorld(A.sh, q.multiply(wq(A.sh))); S = wp(A.up); d = S.distanceTo(goal); }
    const dir = goal.clone().sub(S).normalize(), D = clamp(d, Math.abs(A.a - A.b) + 0.02, L * 0.998), x = (A.a * A.a - A.b * A.b + D * D) / (2 * D), y = Math.sqrt(Math.max(0, A.a * A.a - x * x));
    // elbow: towards the original forearm, and always somewhat down and out
    const side = hint.clone().addScaledVector(dir, -hint.dot(dir)).normalize(), elbow = S.clone().addScaledVector(dir, x).addScaledVector(side, y), wrist = S.clone().addScaledVector(dir, D);
    const upq = wq(A.up), upg = swing(wp(A.fore).sub(S), elbow.clone().sub(S)).multiply(upq); setWorld(A.up, upq.clone().slerp(upg, w));
    const foq = wq(A.fore), s2 = swing(wp(A.hand).sub(wp(A.fore)), wrist.clone().sub(wp(A.fore))).multiply(foq);
    setWorld(A.fore, foq.clone().slerp(s2, w));
    // half of the hand's roll goes into the forearm, as the radius turns over the ulna
    const ax = wp(A.hand).sub(wp(A.fore)).normalize(), rel = handq.clone().multiply(wq(A.hand).invert()), tw = Q(), pr = ax.clone().multiplyScalar(V(rel.x, rel.y, rel.z).dot(ax)); tw.set(pr.x, pr.y, pr.z, rel.w); if (tw.lengthSq() > 1e-6) { tw.normalize(); if (tw.w < 0) tw.set(-tw.x, -tw.y, -tw.z, -tw.w); setWorld(A.fore, Q().slerp(tw, 0.5 * w).multiply(wq(A.fore))); }
    setWorld(A.hand, wq(A.hand).slerp(handq, w));
  }

  // Both hands onto the gun: knuckles meet the original hands' knuckles, then each finger follows its original.
  grip(guns) {
    if (this.armed < 0.02 || !guns.now) return;
    for (const A of this.arm) {
      const loose = guns.release || 0, w = this.armed * (A.k ? 1 : 1 - loose); if (!A.k && loose > 0.01 && !(this.tricks?.on > 0.3)) freeArm(this, A, loose); // tactical sprint: the support arm runs along
      if (w < 0.005) { A.curl.forEach((js, n) => js.forEach(({ b, l, axis }, j) => b.quaternion.copy(l).multiply(Q().setFromAxisAngle(axis, n === 4 ? [0.42, 0.26, 0.22][j] : [0.92, 1.17, 0.67][j])))); continue; }
      const { h, goal, q: handq, fit } = this.hold(guns, A.k), f = h.fingers;
      this.limb(A, goal, handq, h.elbow.clone().sub(h.sleeve).normalize().multiplyScalar(0.6).addScaledVector(V(A.k ? -1 : 1, 0, 0).applyQuaternion(wq(this.B('Spine2')).multiply(this.rest.Spine2.q.clone().invert())), 0.35).add(V(0, -0.75, 0)), w);
      // fingers point the way the original's do as seen from its own palm, then close onto the surface
      const joints = this.fingersAt(A, f, new THREE.Matrix4().makeRotationFromQuaternion(fit ? this.palm(guns, A) : handq));
      A.fingers.forEach((bs, n) => bs.forEach((b, j) => {
        const l = joints[n * 3 + j]; if (fit) { const x = fit.x, o = 6 + n * 4; if (!j) l.multiply(Q().setFromAxisAngle(A.spread[n], x[o + 3] * fit.w)); l.multiply(Q().setFromAxisAngle(A.curl[n][j].axis, x[o + j] * fit.w)); }
        if (A.k && n < 4 && loose > 0) l.multiply(Q().setFromAxisAngle(A.curl[n][j].axis, (n === 3 ? [0.14, 0.19, 0.12] : [0.16, 0.22, 0.12])[j] * loose)); // one hand has to hold it all
        b.quaternion.copy(this.rest[b.name.replace('mixamorig', '')].l).slerp(l, w);
      }));
      A.hand.updateMatrixWorld(true);
      A.miss = wp(A.hand).distanceTo(goal);
    }
  }
}
