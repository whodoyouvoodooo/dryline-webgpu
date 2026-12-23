// The two moves no recorded clip has: a slide on one hip with the leading leg out, and a dive that tips over in the air,
// lands on the chest, and gets up over one knee. Both set the pelvis and the legs; the spine keeps aiming, the arms keep the gun.
import * as THREE from 'three/webgpu';
import { V, Q, X, turnY, turnX, clamp, swing, wq, wp, setWorld } from './body.js';
const { lerp, damp } = THREE.MathUtils, ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, turnZ = (a) => Q().setFromAxisAngle(V(0, 0, 1), a), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// How a leg piece is turned when it runs along `down` with the knee facing `front`.
const along = (down, front) => { const y = down.clone().negate().normalize(), z = front.clone().addScaledVector(y, -front.dot(y)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z)); };
const UP = new THREE.Vector3(0, 1, 0), KNEE = 0.06, ANKLE = 0.08, TOE = 0.02; // no joint gets closer to the floor than this
// The ankle goes from where the recorded clip has it to `to`, the knee points at `pole`; both by `w`, and neither through the floor.
function solve(b, s, to, pole, foot, w, floor) {
  const R = b.rest, up = b.B(s + 'UpLeg'), low = b.B(s + 'Leg'), f = b.B(s + 'Foot'), a = R[s + 'UpLeg'].p.distanceTo(R[s + 'Leg'].p), c = R[s + 'Leg'].p.distanceTo(R[s + 'Foot'].p), S = wp(up), was = wp(f), turn = wq(f).slerp(foot.clone().multiply(R[s + 'Foot'].q), w), bent = wp(low).sub(S), line = was.clone().sub(S).normalize();
  const goal = was.lerp(to, w); goal.y = Math.max(goal.y, floor + ANKLE); const d = goal.sub(S), D = clamp(d.length(), Math.abs(a - c) + 0.03, (a + c) * 0.995); d.normalize(); if (S.y + d.y * D < floor + ANKLE) { const y = clamp((floor + ANKLE - S.y) / D, -1, 1), k = Math.sqrt(1 - y * y) / (Math.hypot(d.x, d.z) || 1); d.set(d.x * k, y, d.z * k); }
  const own = V(), side = bent.addScaledVector(line, -bent.dot(line)); side.normalize().applyQuaternion(swing(line, d)); own.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); side.lerp(own, w); const out = side.addScaledVector(d, -side.dot(d)).normalize().clone(), x = (a * a - c * c + D * D) / (2 * D), y = Math.sqrt(Math.max(0, a * a - x * x)), knee = V(); const lift = UP.clone().addScaledVector(d, -d.y).normalize(); if (own.y > 0.2) lift.multiplyScalar(0.5).add(own).normalize(); // off the floor towards the side the pose wants
  // A nearly straight leg has no clear side for its knee, so the side may only come round so fast.
  const old = (b.knees ??= {})[s], last = old && old.tick >= b.tick - 1 ? old.v.clone().applyQuaternion(swing(old.d, d)) : null, most = 20 * (b.dt || 1 / 60), outer = wp(up).sub(wp(b.B((s === 'Left' ? 'Right' : 'Left') + 'UpLeg')));
  // Round the leg's own line from where the knee was, by the outside when both ways are as long.
  const angle = (to) => { const t = Math.atan2(d.dot(last.clone().cross(to)), last.dot(to)), way = d.clone().cross(last).dot(outer) >= 0 ? 1 : -1; return Math.abs(t) > 2.2 && Math.sign(t) !== way ? t + way * 2 * Math.PI : t; }, by = (t) => last.clone().applyAxisAngle(d, t), towards = (to) => { const t = angle(to); return by(clamp(t, -most, most)); };
  if (last) out.copy(towards(out)).addScaledVector(d, -out.dot(d)).normalize();
  const bend = (t) => { side.copy(out).lerp(lift, t).normalize(); knee.copy(d).multiplyScalar(x).addScaledVector(side, y); return S.y + knee.y > floor + KNEE; };
  if (!bend(0) && last) { // round from where the knee was, no further than the floor asks for
    const all = angle(lift), end = Math.abs(all); for (let i = 0, t = Math.min(end, most * 0.6); i <= 50; i++) { out.copy(by(t * Math.sign(all))); if (bend(0) || t >= end) break; t = Math.min(end, t + 0.06); }
  }
  if (!bend(0)) { let lo = 0, hi = 1; for (let i = 0; i < 9; i++) { const t = (lo + hi) / 2; if (bend(t)) hi = t; else lo = t; } bend(hi); } out.copy(side); b.knees[s] = { v: out.clone(), d: d.clone(), tick: b.tick };
  const set = (n, next, dir) => setWorld(b.B(s + n), along(dir, out).multiply(along(R[s + next].p.clone().sub(R[s + n].p), V(0, 0, 1)).invert()).multiply(R[s + n].q));
  set('UpLeg', 'Leg', knee); set('Leg', 'Foot', d.multiplyScalar(D).sub(knee)); setWorld(f, turn);
  const t = b.B(s + 'ToeBase'); t.quaternion.slerp(R[s + 'ToeBase'].l, w); t.updateMatrixWorld(true); const h = wp(f), v = wp(t).sub(h), short = floor + TOE - h.y - v.y; if (short > 0) { const l = v.length(), n = v.clone().setY(0), y2 = clamp(v.y + short, -l, l); n.setLength(Math.sqrt(Math.max(1e-6, l * l - y2 * y2))).setY(y2); setWorld(f, swing(v, n).multiply(wq(f))); }
}
// By angles in the plane the body falls in: `hip` from straight down towards the back, then `knee` further back.
function swingLeg(b, s, yaw, hip, knee, apart, flex, w, floor) {
  const R = b.rest, k = s === 'Left' ? 1 : -1, d = (a) => V(k * apart, -Math.cos(a), -Math.sin(a)).normalize().applyQuaternion(yaw), low = hip + knee, a = R[s + 'UpLeg'].p.distanceTo(R[s + 'Leg'].p), c = R[s + 'Leg'].p.distanceTo(R[s + 'Foot'].p);
  solve(b, s, wp(b.B(s + 'UpLeg')).addScaledVector(d(hip), a).addScaledVector(d(low), c), V(0, -Math.sin(hip), Math.cos(hip)).applyQuaternion(yaw), yaw.clone().multiply(turnX(low + flex)), w, floor);
}
// Poses between which the dive moves: tilt of the pelvis, its height, how far it trails, then hip and knee of either leg.
const KEYS = {
  launch: [0.42, 0.86, 0, 0.75, 0.25, -0.75, 1.15], fly: [1.12, 0.62, -0.26, 1.2, 0.5, 0.95, 0.95], fall: [1.5, 0.34, -0.44, 1.5, 0.42, 1.42, 0.62], hit: [1.52, 0.165, -0.46, 1.5, 0.75, 1.48, 0.55], prone: [1.5, 0.165, -0.46, 1.5, 0.07, 1.47, 0.1], push: [1.12, 0.36, -0.4, 0.62, 1.0, 0.12, 1.45], knee: [0.42, 0.47, -0.16, 0.12, 1.45, -1.38, 1.42],
  // the same, backwards: on the back, feet towards what she looks at
  launchB: [-0.3, 0.8, 0, -0.35, 0.6, -0.6, 0.9], flyB: [-0.85, 0.58, 0.12, -1.35, 0.55, -1.15, 0.75], fallB: [-1.15, 0.3, 0.2, -1.6, 0.6, -1.5, 0.85], hitB: [-1.2, 0.16, 0.22, -1.85, 0.7, -1.75, 0.95], proneB: [-1.12, 0.155, 0.22, -1.62, 0.55, -1.9, 1.25], pushB: [-0.45, 0.24, 0.1, -2.05, 1.95, -1.85, 1.75], kneeB: [0.2, 0.42, -0.02, -1.55, 1.85, -1.3, 1.6],
};
const between = (a, b, t) => a.map((x, i) => lerp(x, b[i], t));
function divePose(p) {
  const h = p.walk, n = p.back ? 'B' : '', K = (k) => KEYS[k + n];
  if (h.phase === 'air') { const u = p.arc; return u < 0.38 ? between(K('launch'), K('fly'), ease(u / 0.38)) : between(K('fly'), K('fall'), ease((u - 0.38) / 0.62)); }
  if (h.phase === 'down') { const t = h.at; return t < 0.09 ? between(K('fall'), K('hit'), ease(t / 0.09)) : between(K('hit'), K('prone'), ease((t - 0.09) / 0.24)); }
  const t = h.at / p.rise; return t < 0.42 ? between(K('prone'), K('push'), ease(t / 0.42)) : between(K('push'), K('knee'), ease((t - 0.42) / 0.36));
}

// Before the feet are solved. Moves `hp`, the pelvis, and turns it. Returns nothing; legs() finishes the pose.
export function pelvis(b, dt, player, look, hp) {
  const h = player.walk, p = player.p, sit = h.glide || 0, m = (b.moving ??= { sit: 0, w: 0, yaw: 0 }); m.sit = sit; m.w = 0; const face = look.yaw + Math.PI, hips = b.B('Hips');
  if (sit > 0.004) {
    const turn = clamp(wrap(Math.atan2(player.skid[0], player.skid[1]) - face), -1, 1), yaw = turnY(face + turn), shake = 0.006 * Math.min(1, player.pace / 8) * Math.sin(h.slid * 71); m.yaw = face + turn; m.slide = yaw;
    hp.lerp(V(-0.03, 0.2 + shake + 0.05 * (1 - sit), 0.02).applyQuaternion(yaw).add(V(...p)), sit); setWorld(hips, wq(hips).slerp(yaw.clone().multiply(turnY(-0.3)).multiply(turnZ(-0.24)).multiply(turnX(-0.62)).multiply(b.rest.Hips.q), sit));
  }
  if (h.dive > 0) {
    const way = Math.atan2(player.dir[0], player.dir[1]) + (player.back ? Math.PI : 0), side = wrap(way - face), yaw = turnY(face + clamp(side, -1.05, 1.05)), k = (m.pose = divePose(player)), tip = Math.sin(clamp(side, -1.05, 1.05)) * 0.55 * (h.phase === 'up' ? 1 - ease(h.at / 0.3) : 1);
    m.w = h.phase === 'air' ? ease(h.at / 0.13) : h.phase === 'down' ? 1 : 1 - ease((h.at / player.rise - 0.7) / 0.3); m.dive = yaw; m.tip = tip;
    hp.lerp(V(0, k[1] + 0.05 * Math.abs(tip), k[2]).applyQuaternion(yaw).add(V(...p)), m.w); setWorld(hips, wq(hips).slerp(yaw.clone().multiply(turnX(k[0])).multiply(turnY(-tip)).multiply(b.rest.Hips.q), m.w));
  }
}
export function legs(b, player) {
  const m = b.moving, h = player.walk, p = V(...player.p); if (!m) return; const floor = player.floorAt(p.x, p.z, p.y + 0.3);
  const kick = ease(player.sat * 1.65); // the legs are in place before the hips are down, and leave after they are up
  if (m.sit > 0.004) { // the right leg leads, heel down and toes up; the left is folded under it, lying on its outside
    const at = (x, y, z) => V(x, y, z).applyQuaternion(m.slide).add(p), to = (x, y, z) => V(x, y, z).applyQuaternion(m.slide), buzz = 0.012 * Math.min(1, player.pace / 8) * Math.sin(h.slid * 53), late = ease(1 - h.slide / 0.22) * (h.slide > 0 ? 1 : 0);
    solve(b, 'Right', at(-0.12, 0.085 + buzz, 0.72 - 0.2 * late), to(-0.25, 1, 0.15), m.slide.clone().multiply(turnY(-0.12)).multiply(turnX(-0.72 + 0.5 * late)), kick, floor);
    solve(b, 'Left', at(-0.02, 0.1, 0.2 - 0.12 * late), to(1, 0.42, 0.55), m.slide.clone().multiply(turnY(-0.95)).multiply(turnZ(-1.0)).multiply(turnX(0.55)), kick, floor);
  }
  if (m.w > 0.004) { const k = m.pose, flat = player.back ? 0.15 : 0.85, up = h.phase === 'up' ? ease(h.at / player.rise / 0.6) : 0; swingLeg(b, 'Right', m.dive, k[3], k[4], 0.1, flat * (1 - up), m.w, floor); swingLeg(b, 'Left', m.dive, k[5], k[6], 0.13, flat * (1 - up), m.w, floor); }
}
