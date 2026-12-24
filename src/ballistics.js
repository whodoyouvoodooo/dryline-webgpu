// What a round does after it hits: goes through thin cover, or glances off and whines away. Worked out only for the round
// that hit, so it costs a ray or two per shot.
import * as THREE from 'three/webgpu';
const V = (...a) => new THREE.Vector3(...a);
const DEPTH = { rifle: 0.2, lmg: 0.22, marksman: 0.6 }; // metres. Pistols, submachine guns and pellets stop in the first thing they meet

// Where a round leaves the box it hit, or null if it stays in there.
export function exit(h, dir, kind) {
  const most = DEPTH[kind]; if (!most || !h.lo) return null; let t = Infinity, ax = 0; const P = h.p.toArray(), D = dir.toArray();
  if (h.box?.planes) { let f = null; for (const p of h.box.planes) { const v = p[0] * D[0] + p[1] * D[1] + p[2] * D[2]; if (v <= 1e-6) continue; const u = (p[3] - p[0] * P[0] - p[1] * P[1] - p[2] * P[2]) / v; if (u < t) { t = u; f = p; } } return t > 0 && t <= most && f ? { p: h.p.clone().addScaledVector(dir, t), n: V(f[0], f[1], f[2]), box: h.box, depth: t } : null; }
  for (let k = 0; k < 3; k++) { if (Math.abs(D[k]) < 1e-6) continue; const u = ((D[k] > 0 ? h.hi[k] : h.lo[k]) - P[k]) / D[k]; if (u < t) { t = u; ax = k; } }
  if (!(t > 0 && t <= most)) return null; const n = V(); n.setComponent(ax, Math.sign(D[ax])); return { p: h.p.clone().addScaledVector(dir, t), n, plate: h.plate, box: h.box, depth: t };
}
// The way a glancing round goes on, or null. Below about 15 degrees most of them do.
export function glance(h, dir, luck = Math.random()) {
  const s = -dir.dot(h.n); if (s <= 0 || s > 0.27 || luck > 0.7) return null;
  return dir.clone().addScaledVector(h.n, s * (1.5 + luck)).add(V(luck - 0.35, luck * 0.5, 0.35 - luck).multiplyScalar(0.07)).addScaledVector(h.n, 0.03).normalize();
}
