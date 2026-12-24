// What the player can see, for the view from above. The camera looks over every wall, the person on the ground does not: the floor
// behind cover is shaded, and those standing there are not drawn. Where one was last seen stays marked, and steps are heard.
import * as THREE from 'three/webgpu';
import { attribute, vec3, uniform } from 'three/tsl';
const TALL = 1.5, FAR = 90, SOFT = 0.45, EVEN = 96;

export class Sight {
  constructor(scene, range) {
    this.walls = range.boxes.filter((b) => b.max[1] > TALL && b.min[1] < 1.1); this.max = EVEN + this.walls.length * 12; const n = this.max + 1, ix = [];
    for (let i = 0; i < this.max; i++) for (let r = 0; r < 2; r++) { const a = i * 3 + r, b = a + 3; ix.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = (this.geo = new THREE.BufferGeometry()); this.at = new Float32Array(n * 9); g.setAttribute('position', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('dim', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 ? 1 : 0)), 1)); g.setIndex(ix);
    this.dark = uniform(0); const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }); m.colorNode = vec3(0.012, 0.02, 0.034); m.opacityNode = attribute('dim', 'float').mul(this.dark);
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = false; scene.add(this.mesh); this.angles = new Float64Array(this.max);
  }

  // Distance to the first wall that hides a standing person, on the flat.
  #free(x, z, dx, dz) {
    let best = FAR; for (const { min, max } of this.walls) { const a = (min[0] - x) / dx, b = (max[0] - x) / dx, c = (min[2] - z) / dz, d = (max[2] - z) / dz, near = Math.max(Math.min(a, b), Math.min(c, d)), far = Math.min(Math.max(a, b), Math.max(c, d)); if (far > Math.max(near, 0) && near > 0 && near < best) best = near; } return best;
  }

  step(dt, on, eye, squad) {
    const top = on ? 0.44 : 0; this.dark.value += (top - this.dark.value) * (1 - Math.exp(-dt * 9)); this.mesh.visible = this.dark.value > 0.01;
    if (this.mesh.visible) {
      const x = eye.x, z = eye.z, A = this.angles; let n = 0; for (let i = 0; i < EVEN; i++) A[n++] = -Math.PI + (i / EVEN) * 2 * Math.PI;
      for (const { min, max } of this.walls) for (const cx of [min[0], max[0]]) for (const cz of [min[2], max[2]]) { const a = Math.atan2(cz - z, cx - x); A[n++] = a - 2e-4; A[n++] = a; A[n++] = a + 2e-4; }
      A.sort(); for (let i = 0; i <= n; i++) { const a = A[i % n], dx = Math.cos(a) || 1e-9, dz = Math.sin(a) || 1e-9, d = this.#free(x, z, dx, dz); for (const [r, l] of [[0, d], [1, Math.min(FAR + 1, d + SOFT)], [2, FAR + 2]]) { const o = (i * 3 + r) * 3; this.at[o] = x + dx * l; this.at[o + 1] = 0.022; this.at[o + 2] = z + dz * l; } }
      this.geo.attributes.position.needsUpdate = true;
    }
    if (!squad) return; const from = [eye.x, eye.y, eye.z];
    for (const u of squad.units) {
      if (!on || !u.ready || !squad.on) { u.veiled = false; u.shown = 0; u.trace = null; continue; }
      const h = 1 - 0.35 * (u.walk?.low ?? 0), open = !u.hp || squad.clear(from, [u.p[0], u.p[1] + 1.6 * h, u.p[2]]) || squad.clear(from, [u.p[0], u.p[1] + 1.0 * h, u.p[2]]); u.shown = open ? 0.25 : (u.shown ?? 0) - dt; const was = u.veiled; u.veiled = u.shown <= 0;
      if (!u.veiled) { u.trace = null; u.steps = null; continue; }
      if (!was && u.active) u.trace = { p: [u.p[0], u.p[2]], age: 0 }; if (u.trace && (u.trace.age += dt) > 6) u.trace = null;
      if (u.trod < (u.trodden ?? 0) && Math.hypot(u.p[0] - eye.x, u.p[2] - eye.z) < 13) u.steps = { p: [u.p[0], u.p[2]], age: 0 }; u.trodden = u.trod; if (u.steps && (u.steps.age += dt) > 0.7) u.steps = null;
    }
  }
}
