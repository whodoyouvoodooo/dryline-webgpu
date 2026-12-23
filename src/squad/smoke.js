// Smoke screens: a dome of soft clouds for seven seconds. Nobody sees through one. Ported from game-45 (duel.js, puffs.js).
import * as THREE from 'three/webgpu';
import { attribute, float, mix, positionWorld, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { airy } from '../post.js';
import { noise } from '../noise.js';
const EACH = 30, MOST = 5;

export class Smoke {
  constructor(scene) {
    this.list = []; const g = new THREE.PlaneGeometry(1, 1), m = airy(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })), n = EACH * MOST; this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); g.setAttribute('puff', this.alpha);
    const p = varying(attribute('puff', 'vec2')), u = uv(), cloud = noise(vec3(u.mul(3.1), p.y)).mul(0.6).add(noise(vec3(u.mul(8.3), p.y.add(4))).mul(0.4)).mul(0.5).add(0.5), r = u.sub(0.5).length().mul(2);
    m.colorNode = vec4(mix(vec3(0.3, 0.33, 0.36), vec3(0.8, 0.82, 0.83), float(0.12).add(u.y.mul(0.52)).add(cloud.mul(0.5)).clamp(0, 1)), float(1).sub(smoothstep(0.22, 1, r.add(float(0.45).sub(cloud).mul(0.5)))).mul(p.x).mul(smoothstep(0, 0.75, positionWorld.y)));
    this.mesh = new THREE.InstancedMesh(g, m, n); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false; scene.add(this.mesh); this.o = new THREE.Object3D(); this.zero = new THREE.Matrix4().makeScale(0, 0, 0);
  }
  add(p) { if (this.list.length >= MOST) this.list.shift(); this.list.push({ x: p[0], z: p[2], age: 0, radius: 0 }); }
  clear() { this.list.length = 0; this.mesh.visible = false; }
  // Is the straight line from a to b cut by smoke?
  hides(a, b) {
    const x = b[0] - a[0], z = b[2] - a[2], len = Math.hypot(x, z); if (len < 1.15) return false;
    return this.list.some((f) => { const dx = f.x - a[0], dz = f.z - a[2], u = Math.max(0, Math.min(1, (dx * x + dz * z) / (len * len))); return Math.hypot(dx - u * x, dz - u * z) < f.radius && a[1] + u * (b[1] - a[1]) < 3.5; });
  }
  // Returns how deep in smoke `eye` stands, 0 to 1.
  step(dt, eye, camera) {
    let thick = 0, i = 0; this.list = this.list.filter((f) => (f.age += dt) < 7);
    const o = this.o, seen = []; for (const f of this.list) {
      const a = f.age, rise = Math.min(1, a * 1.6), fade = Math.min(1, (7 - a) * 0.68); f.radius = 3.35 * rise * fade; thick = Math.max(thick, Math.min(1, Math.max(0, f.radius - Math.hypot(f.x - eye[0], f.z - eye[2]))) * fade);
      for (let k = 0; k < EACH; k++) { const t = k * 2.4 + a * 0.14, r = (k % 5) * 0.63 * rise, p = new THREE.Vector3(f.x + Math.cos(t) * r, 0.12 + rise * (0.63 + (k % 3) * 0.7 + 0.28 * Math.sin(t * 2 + a)), f.z + Math.sin(t) * r); seen.push({ p, s: 3.65 * rise * (0.58 + 0.75 * Math.sqrt(Math.min(1, a / 3))), a: 0.84 * rise * fade * Math.min(1, Math.max(0, p.distanceTo(camera.position) - 0.35)), y: k * 1.7 + a * 0.12, d: p.distanceToSquared(camera.position), turn: k * 2.4 }); }
    }
    seen.sort((a, b) => b.d - a.d); for (const q of seen) { o.position.copy(q.p); o.quaternion.copy(camera.quaternion); o.rotateZ(Math.sin(q.turn) * 0.5); o.scale.setScalar(q.s); o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix); this.alpha.setXY(i++, q.a, q.y); }
    if (i || this.mesh.visible) { this.mesh.count = Math.max(1, i); if (!i) this.mesh.setMatrixAt(0, this.zero); this.mesh.instanceMatrix.needsUpdate = this.alpha.needsUpdate = true; this.mesh.visible = i > 0; } return thick;
  }
}
