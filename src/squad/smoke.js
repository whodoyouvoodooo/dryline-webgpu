// Smoke screens: a grenade's cloud for fourteen seconds. Nobody sees through one, except down the channel a round has just torn.
// The rules (who is hidden) are from game-45 (duel.js); the cloud itself is clouds.js.
import { clouds } from '../clouds.js';
const MOST = 4;

export class Smoke {
  constructor() { this.list = []; }
  add(p) { if (this.list.length >= MOST) clouds.drop(this.list.shift().cloud); const cloud = clouds.add([p[0], 0.02, p[2]]); this.list.push({ x: p[0], z: p[2], age: 0, radius: 0, cloud }); }
  clear() { this.list.length = 0; clouds.clear(); }
  // Is the straight line from a to b cut by smoke?
  hides(a, b) {
    const x = b[0] - a[0], z = b[2] - a[2], len = Math.hypot(x, z); if (len < 1.15) return false;
    return this.list.some((f) => { const dx = f.x - a[0], dz = f.z - a[2], u = Math.max(0, Math.min(1, (dx * x + dz * z) / (len * len))); return Math.hypot(dx - u * x, dz - u * z) < f.radius && a[1] + u * (b[1] - a[1]) < 3.5; }) && !clouds.opened(a, b);
  }
  // Returns how deep in smoke `eye` stands, 0 to 1.
  step(dt, eye) {
    let thick = 0; for (const f of this.list) f.age += dt; this.list = this.list.filter((f) => f.age < 14);
    for (const f of this.list) { const rise = 1 - Math.exp(-3.05 * f.age), fade = Math.min(1, (14 - f.age) * 0.36); f.radius = 3.35 * rise * fade; thick = Math.max(thick, Math.min(1, Math.max(0, f.radius - Math.hypot(f.x - eye[0], f.z - eye[2]))) * fade); }
    return thick;
  }
}
