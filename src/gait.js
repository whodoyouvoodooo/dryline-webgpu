// What the recorded clips lack: a forward run that carries its weight ahead of the feet, side steps that keep the eyes level, and a free arm that pumps while the other carries the gun. Ported from game-45 (pack/kin.js, by @justdontcallmezesty with Savi).
import * as THREE from 'three/webgpu';
import { V, Q, X, turnY, clamp, swing, wq, wp, setWorld } from './body.js';
const { damp, smoothstep } = THREE.MathUtils;

// Leaves driveRun (0 to 1, how much of a forward run this is), swingRun (-1 to 1, which leg leads) and the player's footBeat.
export function runDrive(b, dt, player, look, facing, feet, hips, speed) {
  const { v, walk: w, p } = player, s = Math.sin(look.yaw), c = Math.cos(look.yaw), ahead = -v[0] * s - v[2] * c; b.runYaw = look.yaw;
  const goal = facing && player.ground && !w.floorPose && w.slide <= 0 && !player.duck ? smoothstep(ahead, 3, 5.7) * (1 - smoothstep(w.low, 0, 0.4)) : 0; b.driveRun = damp(b.driveRun || 0, goal, 16, dt);
  const d = feet[1].heel.clone().sub(feet[0].heel), lead = clamp((-d.x * s - d.z * c) * 1.52, -1, 1); b.swingRun = damp(b.swingRun || 0, lead, 36, dt);
  if (goal > 0.6) { const l = lead > 0.33 ? 1 : lead < -0.33 ? -1 : b.lead; if (l && b.lead && l !== b.lead) player.footBeat = (player.footBeat || 0) + 1; b.lead = l; } else b.lead = player.footBeat = 0;
  const k = b.driveRun; hips.x += (p[0] - hips.x) * 0.44 * k; hips.z += (p[2] - hips.z) * 0.44 * k; hips.y += (p[1] + b.stand - 0.036 - hips.y) * k * 0.34;
}

// Running to the side: nobody shuffles at six metres a second. The hips and legs turn into the run, the chest stays on the aim.
// Towards the back they turn the other way, so that the run goes straight backwards. Radians, positive to the right.
// The chest is already bladed to the right by the gun, so the hips turn less far to the left.
export function leadOf(b, dt, player, look, facing, speed) {
  const { v, walk: w } = player, s = Math.sin(look.yaw), c = Math.cos(look.yaw), side = v[0] * c - v[2] * s, ahead = -v[0] * s - v[2] * c, on = facing && w.low < 0.45 && w.slide <= 0 ? smoothstep(speed, 2.3, 3.7) : 0; let to = 0;
  if (on > 0) { const a = Math.atan2(side, ahead), away = Math.abs(a); if (b.leadBack ? away < 1.68 : away > 1.95) b.leadBack = !b.leadBack; const t = b.leadBack ? a - Math.sign(a) * Math.PI : a; to = clamp(t * 0.86, -0.98, 1.22) * on; }
  b.sideRun = damp(b.sideRun || 0, on, 12, dt); return damp(b.hipLead || 0, to, 11, dt);
}

// A and D at a walk, seen through her own eyes: the recorded side steps sway and dip, which is good to look at but not to aim from. So here
// the outside foot carries first, then the inside foot closes. From outside, the recording plays. `feet` is what the leg solver will aim for.
export function sideStep(b, dt, player, look, facing, feet, hips, speed, fwd) {
  const { v, walk: w, p } = player, side = v[0] * Math.cos(look.yaw) - v[2] * Math.sin(look.yaw), on = player.ground && !w.floorPose && w.slide <= 0;
  const across = facing && on ? smoothstep(Math.abs(side) / Math.max(0.1, speed), 0.72, 0.97) * smoothstep(speed, 0.12, 0.83) * (1 - (b.sideRun || 0)) * (b.seen ? 1 : 0) : 0;
  b.sideStop = across > 0.45 ? 0.5 : Math.max(0, (b.sideStop || 0) - dt); const settling = speed < 0.7 && b.sideStop > 0 && w.low <= 0.45;
  const much = (b.sideBlend = damp(b.sideBlend || 0, settling ? 1 : across, across ? 17 : 14, dt)), step = (b.stepReach = damp(b.stepReach || 0, across, 16, dt));
  if (much > 0.035) b.wasSide = true; else if (b.wasSide) { b.feet.resetContacts(); b.wasSide = false; }
  if (much <= 0.005 || w.floorPose || w.slide > 0) { b.sideDir = 0; return; } // a jump out of a side step lets go of it over a tenth of a second
  const way = side < 0 ? -1 : 1, fast = smoothstep(speed, 2.1, 5.85), stride = 1.08 + 0.85 * fast - 0.19 * w.low, plant = 0.29 - 0.105 * fast;
  if (!b.sideDir || (b.sideDir !== way && across > 0.25)) { b.sidePhase = b.sideDir ? (1.5 + plant - b.sidePhase) % 1 : way > 0 ? 0.5 : 0; b.sideDir = way; }
  b.sidePhase = ((b.sidePhase || 0) + (Math.min(dt, 0.05) * Math.abs(side)) / stride) % 1;
  const pelvis = b.B('Hips'), chest = b.B('Spine'), upper = wq(chest); setWorld(pelvis, wq(pelvis).slerp(fwd.clone().multiply(b.rest.Hips.q), much * 0.94)); setWorld(chest, upper);
  hips.x += (p[0] - hips.x) * much; hips.z += (p[2] - hips.z) * much; hips.y += (p[1] + b.stand - 0.02 - 0.032 * step - 0.012 * fast + 0.01 * Math.cos(4 * Math.PI * b.sidePhase) - hips.y) * much;
  for (let j = 0; j < 2; j++) {
    const f = feet[j], ph = (b.sidePhase + (1 - j) * 0.5) % 1, leg = j ? 1 : -1, air = clamp((ph - plant) / (1 - plant), 0, 1), travel = ph < plant ? plant * 0.5 - ph : -plant * 0.5 + plant * air * air * (3 - 2 * air);
    const out = leg * (0.153 + 0.041 * step + 0.014 * fast) + b.sideDir * travel * stride * step, rest = b.rest[(j ? 'Right' : 'Left') + 'Foot'], goal = V(-out, 0, leg * 0.052).applyQuaternion(fwd).add(V(...p)); goal.y = p[1] + rest.p.y + step * (0.063 + 0.03 * fast) * Math.sin(air * Math.PI) ** 2;
    const q = fwd.clone().multiply(rest.q), toe = f.toe.clone().sub(f.heel).applyQuaternion(f.q.clone().invert()).applyQuaternion(q).add(goal); f.toe.lerp(toe, much); f.heel.lerp(goal, much); f.q.slerp(q, much);
  }
}

// The support arm off the gun in a tactical sprint: a compact swing, forward as the right leg leads.
export function freeArm(b, A, loose) {
  const mix = (b.driveRun || 0) * loose, beat = b.swingRun || 0, frame = turnY((b.runYaw ?? 0) + Math.PI); if (mix < 0.01) return;
  const S = wp(A.up), hard = b.hard || 0, dir = V(0.125 + 0.06 * hard, -1, -0.27 - 0.12 * hard + (0.69 + 0.42 * hard) * beat).applyQuaternion(frame); setWorld(A.up, wq(A.up).slerp(swing(wp(A.fore).sub(S), dir).multiply(wq(A.up)), mix * 0.88));
  const E = wp(A.fore), aim = V(-0.15 - 0.16 * hard * beat, 0.22 + 0.24 * hard + (0.63 + 0.2 * hard) * beat, 1).applyQuaternion(frame); setWorld(A.fore, wq(A.fore).slerp(swing(wp(A.hand).sub(E), aim).multiply(wq(A.fore)), mix * 0.87));
}
