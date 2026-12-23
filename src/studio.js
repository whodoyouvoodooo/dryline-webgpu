// Anatomy studio: orbit the body, choose systems, slice it, read the names. After Atlas (game-28).
import * as THREE from 'three/webgpu';
import { LAYERS, SHOWS, U } from './materials.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SYSTEMS = [['bone', 'Skeleton'], ['muscle', 'Muscles'], ['organ', 'Organs'], ['vessel', 'Vessels']];
const NAMES = { Brain: 'Brain', Heart: 'Heart', Lungs: 'Lungs', Liver: 'Liver', Digestion: 'Digestive tract', Renal: 'Kidneys', Diaphragm: 'Diaphragm', Gallbladder: 'Gallbladder', Cranium: 'Skull', Thorax: 'Rib cage', Pelvis: 'Pelvis', Vertebrae: 'Spine' };

export class Studio {
  constructor(body, camera, scene, range) {
    Object.assign(this, { body, camera, on: false, yaw: 0.5, tilt: 0.06, far: 2.6, height: 1.0, at: V(), names: true }); this.el = document.querySelector('#studio'); this.box = document.querySelector('#names'); this.layer = 1; this.systems = new Set();
    this.key = new THREE.DirectionalLight(0xfff1e0, 0); this.rim = new THREE.DirectionalLight(0x9cc4ff, 0); scene.add(this.key, this.key.target, this.rim, this.rim.target); this.scene = scene; this.range = range;
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(9, 96).rotateX(-Math.PI / 2), new THREE.MeshLambertNodeMaterial({ color: 0x101316 })); this.floor.receiveShadow = true; this.floor.visible = false; scene.add(this.floor); this.dark = new THREE.Color(0x20262b); this.fog = new THREE.Fog(0x20262b, 3, 8.5);
    this.tags = Object.entries(NAMES).map(([n, label]) => { // follow the vertex nearest each part's middle
      const mesh = body.anatomy.find((o) => o.name === n); if (!mesh) return null;
      const p = mesh.geometry.attributes.position, box = new THREE.Box3().setFromBufferAttribute(p), c = box.getCenter(V()); c.z = box.max.z; let best = 0, d = 1e9; const v = V();
      for (let i = 0; i < p.count; i += 3) { const e = v.fromBufferAttribute(p, i).distanceToSquared(c); if (e < d) { d = e; best = i; } }
      const span = document.createElement('span'); span.textContent = label; span.hidden = true; this.box.append(span); return { mesh, i: best, span };
    }).filter(Boolean);
    this.el.innerHTML = '';
    this.views = LAYERS.map((n, i) => this.#button(n, () => this.show(i)));
    const l = document.createElement('label'); l.textContent = 'Slice'; this.slice = Object.assign(document.createElement('input'), { type: 'range', min: 0, max: 100, value: 0 }); this.slice.oninput = () => (U.cut.value = this.slice.value > 0 ? 0.17 - this.slice.value * 0.0029 : 9); l.append(this.slice); this.el.append(l);
    this.sys = SYSTEMS.map(([k, n]) => [k, this.#button(n, () => { this.systems.has(k) ? this.systems.delete(k) : this.systems.add(k); this.#apply(); })]);
    this.#button('Names', (b) => { this.names = !this.names; b.setAttribute('aria-pressed', this.names); }).setAttribute('aria-pressed', true);
  }
  #button(t, f) { const b = document.createElement('button'); b.textContent = t; b.onclick = () => f(b); this.el.append(b); return b; }
  #apply() { const extra = SHOWS[this.layer].filter((k) => k === 'eye' || k === 'cover'); this.body.setLayer(this.layer, [...this.systems, ...extra]); this.views.forEach((b, i) => b.setAttribute('aria-pressed', i === this.layer)); this.sys.forEach(([k, b]) => b.setAttribute('aria-pressed', this.systems.has(k))); }
  show(i) { this.layer = i; this.systems = new Set(SHOWS[i].filter((k) => k !== 'eye' && k !== 'cover')); this.#apply(); }
  toggle(on) { this.on = on; this.el.style.display = on ? 'flex' : 'none'; U.cut.value = on && this.slice.value > 0 ? 0.17 - this.slice.value * 0.0029 : 9; this.key.intensity = on ? 2.2 : 0; this.rim.intensity = on ? 2.4 : 0; this.range.scene.visible = !on; this.floor.visible = on; const s = this.scene; if (on) { this.old = s.fog; s.fog = this.fog; s.background = this.dark; const p = this.body.B('Hips').getWorldPosition(V()); this.floor.position.set(p.x, this.body.retarget.groundOffset - 0.002, p.z); } else if (this.old) { s.fog = this.old; s.background = null; }
    if (on) U.first.value = 0; else this.tags.forEach((t) => (t.span.hidden = true)); }
  step(dt, I) {
    if (I.drag) { this.yaw -= I.mx * 0.006; this.tilt = THREE.MathUtils.clamp(this.tilt + I.my * 0.004, -0.5, 1.2); }
    this.far = THREE.MathUtils.clamp(this.far * (1 + I.wheel * 0.09), 0.45, 5); this.height = THREE.MathUtils.clamp(this.height + dt * 0.7 * I.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']), 0.1, 1.75);
    const h = this.body.B('Hips').getWorldPosition(V()), c = V(h.x, h.y - 0.95 + this.height, h.z), cam = this.camera, base = Math.PI;
    cam.position.set(Math.sin(this.yaw + base) * Math.cos(this.tilt), Math.sin(this.tilt), Math.cos(this.yaw + base) * Math.cos(this.tilt)).multiplyScalar(this.far).add(c); cam.position.y = Math.max(0.08, cam.position.y); cam.lookAt(c); cam.fov = 34; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const right = V(1).applyQuaternion(cam.quaternion), back = cam.position.clone().sub(c).normalize();
    this.key.target.position.copy(c); this.key.position.copy(c).addScaledVector(back, 3).addScaledVector(right, -2.4).add(V(0, 2)); this.rim.target.position.copy(c); this.rim.position.copy(c).addScaledVector(back, -3).addScaledVector(right, 2).add(V(0, 1.5));
    const v = V(), used = [];
    for (const t of this.tags) {
      const show = this.names && this.layer > 0 && t.mesh.visible; if (!show) { t.span.hidden = true; continue; }
      t.mesh.getVertexPosition(t.i, v).applyMatrix4(t.mesh.matrixWorld).project(cam); let x = (v.x * 0.5 + 0.5) * innerWidth, y = (0.5 - v.y * 0.5) * innerHeight;
      const off = v.z > 1 || x < 0 || x > innerWidth || y < 0 || y > innerHeight || (this.layer === 1 && /Skull|Pelvis|Kidneys|Spine/.test(t.span.textContent)); t.span.hidden = off; if (off) continue;
      const y0 = y; while (used.some(([a, b]) => Math.abs(b - y) < 24 && Math.abs(a - x) < 130)) y += 24; if (y - y0 > 72) { t.span.hidden = true; continue; } used.push([x, y]); t.span.style.left = x + 'px'; t.span.style.top = y + 'px';
    }
  }
}
