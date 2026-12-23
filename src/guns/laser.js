// The laser: a dot on whatever the gun points at, and a faint thread of light on the way there.
import * as THREE from 'three/webgpu';
import { float, length, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { airy } from '../post.js';
const Z = new THREE.Vector3(0, 0, 1), HUES = { red: [7, 0.35, 0.2], green: [0.5, 5.5, 0.6] };

export class Laser {
  constructor(scene) {
    this.hue = uniform(new THREE.Vector3(...HUES.red)); const o = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }, d = airy(new THREE.MeshBasicNodeMaterial({ ...o, side: THREE.DoubleSide })), r = length(uv().sub(0.5)).mul(2);
    d.colorNode = vec3(this.hue).mul(smoothstep(0.42, 0.16, r).add(smoothstep(1, 0.1, r).pow(3).mul(0.16))); this.dot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), d); this.dot.renderOrder = 6;
    const b = airy(new THREE.MeshBasicNodeMaterial(o)); b.colorNode = vec3(this.hue).mul(float(0.016)).mul(uv().y.oneMinus().mul(0.85).add(0.15)); this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2), b); this.beam.renderOrder = 6;
    for (const m of [this.dot, this.beam]) { m.visible = false; m.frustumCulled = false; scene.add(m); }
  }
  // tip and along: where it leaves the gun and the way the gun points. to: the point aimed at. cast(from, dir): what the light meets first.
  step(on, colour, tip, along, to, eye, cast) {
    this.dot.visible = this.beam.visible = !!on; if (!on) return; this.hue.value.set(...HUES[colour]); const dir = to.clone().sub(tip).normalize(), k = 1 - THREE.MathUtils.smoothstep(dir.angleTo(along), 0.09, 0.24); dir.lerp(along, 1 - k).normalize();
    const h = cast(tip, dir), l = Math.min(h?.t ?? 60, 60), p = tip.clone().addScaledVector(dir, l); this.dot.visible = !!h; this.at = p;
    if (h) { this.dot.position.copy(p).addScaledVector(h.n, 0.004); this.dot.quaternion.setFromUnitVectors(Z, h.n); this.dot.scale.setScalar(0.014 + 0.0042 * p.distanceTo(eye)); }
    this.beam.position.copy(tip); this.beam.quaternion.setFromUnitVectors(Z, dir); this.beam.scale.set(0.0011, 0.0011, l);
  }
}
