// Barrels and gas tanks that go off. The first round makes a hole that burns; a moment later, or with a few more rounds, all of it goes,
// and takes what stands next to it along.
import * as THREE from 'three/webgpu';
const KIND = { fuel: { size: 2.5, holds: 3, fuse: 2.6 }, gas: { size: 1.7, holds: 1.7, fuse: 1.5 } }, V = (...a) => new THREE.Vector3(...a);
const BITE = { pistol: 0.7, smg: 0.6, rifle: 1, lmg: 1.1, marksman: 3, shotgun: 0.45, launcher: 9, fist: 0, blade: 0 };
export class Fuel {
  constructor(range, rockets, fx, say) { Object.assign(this, { range, rockets, fx, say, lit: new Set(), gone: [], t: 0 }); }
  shot(h, dir, kind, force = 1) {
    const it = h.box?.item, K = it && KIND[it.name]; if (!K || it.off) return false; const b = (BITE[kind] ?? 1) * force; if (!b) return false; it.harm = (it.harm ?? 0) + b; it.fuse = Math.min(it.fuse ?? K.fuse, it.harm >= K.holds ? 0.03 : K.fuse); (it.jets ??= []).length < 3 && it.jets.push({ p: h.p.clone(), n: h.n.clone() }); if (!this.lit.has(it)) this.say(h.p, 'screen', 0.3, 2.1); this.lit.add(it); return true;
  }
  // Something else went off at `p`.
  blast(p, r) { for (const b of this.range.boxes) { const it = b.item; if (!it || !KIND[it.name] || it.off) continue; const d = Math.hypot(it.x - p.x, it.y + 0.5 - p.y, it.z - p.z); if (d < r * 1.5) { it.fuse = Math.min(it.fuse ?? 9, 0.07 + 0.09 * d + Math.random() * 0.08); this.lit.add(it); } } }
  step(dt, at) {
    this.t += dt; for (const it of [...this.lit]) { it.fuse -= dt; for (const j of it.jets ?? []) { this.fx.flame(j.p.clone().addScaledVector(j.n, 0.06), j.n.clone().add(V(0, 0.35, 0)).normalize()); } if (it.fuse > 0) continue; this.lit.delete(it); this.range.vanish(it); this.gone.push([it, this.t]); this.count = (this.count ?? 0) + 1; this.rockets.boom(V(it.x, it.y + 0.45, it.z), V(0, 1, 0), KIND[it.name].size); }
    if (!this.range.endless && this.gone.length && this.t - this.gone[0][1] > 45 && Math.hypot(this.gone[0][0].x - at.x, this.gone[0][0].z - at.z) > 9) { const [it] = this.gone.shift(); Object.assign(it, { harm: 0, fuse: undefined, jets: null }); this.range.vanish(it, false); } // on the range new ones are put out
  }
}
