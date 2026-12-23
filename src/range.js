// The Dryline range as a greybox: boxes and targets from the FPS's range.yml in a few flat colours, a plain sky and a sun.
import * as THREE from 'three/webgpu';
import { positionWorld, normalWorldGeometry, positionLocal, attribute, vec3, float, uniform, abs, fract, fwidth, max, min, mix, pow, smoothstep, clamp, normalize } from 'three/tsl';
import { TwoShadows } from './shadows.js';

// One colour per job, so the place reads at a glance and never competes with the gun.
const PAINT = { floor: 0x8f959b, wall: 0xa9afb5, pillar: 0xbec3c7, base: 0x6d757d, cover: 0x7d9db3, line: 0xe08a3a, rail: 0x7b838b, tick: 0xd5d9dc, target: 0xf1efe9, ring: 0x3a4148, bull: 0xe2632f };
const job = (n) => (/^fin/.test(n) ? 'pillar' : /^(side|end|back)/.test(n) ? 'wall' : /^curb/.test(n) ? 'base' : /^(tower|step|barricade)/.test(n) ? 'cover' : /^(line|strip|lane$)/.test(n) ? 'line' : /^tick/.test(n) ? 'tick' : 'rail');
const HORIZON = new THREE.Color(0xc9d1d8), ZENITH = new THREE.Color(0x8ea3b6);

export class Range {
  static async load(scene, renderer) { return new Range(scene, renderer, await (await fetch('/data/range.json')).json()); }

  constructor(scene, renderer, data) {
    this.boxes = []; this.plates = []; this.marks = []; const world = scene; scene = this.scene = new THREE.Group(); world.add(scene);
    const sun = this.sun = new THREE.DirectionalLight(0xffe6c8, 4.6), dir = this.dir = new THREE.Vector3(0.62, 0.62, 0.75).normalize();
    sun.castShadow = true; sun.shadow.shadowNode = this.shade = new TwoShadows(sun, dir, [{ half: 1.15, map: 2048, bias: -0.00006, lift: 0.0016, soft: 1.6 }, { half: 16, map: 2048, bias: -0.0004, lift: 0.02, soft: 2 }]); world.add(sun, sun.target);
    world.add(new THREE.HemisphereLight(0xe2e1de, 0xaaa196, 1.0));
    const dome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }), h = normalize(positionLocal).y, c3 = (c) => vec3(c.r, c.g, c.b);
    this.shine = uniform(1); dome.colorNode = mix(c3(HORIZON), c3(ZENITH), pow(clamp(h, 0, 1), 0.55)).mul(mix(float(0.82), float(1), smoothstep(-0.25, 0.02, h))).add(vec3(1, 0.86, 0.66).mul(pow(clamp(normalize(positionLocal).dot(vec3(dir.x, dir.y, dir.z)), 0, 1), 24)).mul(0.35)).mul(this.shine);
    const sky = this.sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 24), dome); sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
    const s2 = new THREE.Scene(); s2.add(sky.clone()); world.environment = new THREE.PMREMGenerator(renderer).fromScene(s2, 0, 0.1, 2000).texture; world.environmentIntensity = 0.5;
    world.fog = new THREE.Fog(HORIZON.getHex(), 45, 260);

    const flat = (color, o = {}) => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0, ...o }); m.colorNode = color; return m; };
    const boxes = Object.entries(data).filter(([, o]) => o['shape/box'] && !o.plate), geo = new THREE.BoxGeometry(1, 1, 1), tint = new Float32Array(boxes.length * 3), m = new THREE.Matrix4(), c = new THREE.Color();
    // Tops catch a little more sky than sides, which separates the planes even in shade.
    const solid = new THREE.InstancedMesh(geo.clone(), flat(attribute('tint', 'vec3').mul(normalWorldGeometry.y.mul(0.07).add(1))), boxes.length); solid.material.shadowSide = THREE.FrontSide; // so that shade starts right where a box meets the floor
    boxes.forEach(([n, o], i) => {
      const [, x, y, z] = o.at, [w, h, d] = o.size; m.makeScale(w, h, d).setPosition(x, y, z); solid.setMatrixAt(i, m); c.setHex(PAINT[job(n)]).toArray(tint, i * 3);
      if (h > 0.12) this.boxes.push({ min: [x - w / 2, y - h / 2, z - d / 2], max: [x + w / 2, y + h / 2, z + d / 2], kind: job(n) });
    });
    solid.geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3)); solid.castShadow = solid.receiveShadow = true; solid.frustumCulled = false; scene.add(solid);
    // The floor keeps a faint metre grid, for scale and a sense of speed.
    const line = (every, px) => { const g = positionWorld.xz.div(every), w = fwidth(g).mul(px), d = abs(fract(g.sub(0.5)).sub(0.5)), l = smoothstep(w, w.mul(0.2), d); return max(l.x, l.y).mul(smoothstep(0.35, 0.08, max(w.x, w.y))); };
    c.setHex(PAINT.floor); const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), flat(vec3(c.r, c.g, c.b).mul(float(1).sub(min(line(1, 1.1).mul(0.09).add(line(5, 1.5).mul(0.13)), 0.18))))); floor.receiveShadow = true; scene.add(floor);

    const css = (k) => '#' + PAINT[k].toString(16).padStart(6, '0'), face = document.createElement('canvas'); face.width = face.height = 512; const g = face.getContext('2d');
    g.fillStyle = css('ring'); g.fillRect(0, 0, 512, 512);
    for (const [r, k] of [[240, 'target'], [168, 'ring'], [120, 'target'], [72, 'ring'], [48, 'bull']]) { g.beginPath(); g.arc(256, 256, r, 0, 7); g.fillStyle = css(k); g.fill(); }
    const ft = new THREE.CanvasTexture(face); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = 8;
    const steel = new THREE.MeshStandardNodeMaterial({ color: PAINT.ring, roughness: 0.7 }), front = new THREE.MeshStandardNodeMaterial({ map: ft, roughness: 0.8 });
    for (const [name, o] of Object.entries(data)) if (o.plate) {
      const b = new THREE.Mesh(geo, [steel, steel, steel, steel, front, steel]); b.scale.set(...o.size); b.position.set(o.at[1], o.at[2], o.at[3]); b.castShadow = b.receiveShadow = true; scene.add(b); this.plates.push({ name, mesh: b, ...o.plate, z: [8, 20, 35, 12, 50, 25, 8][o.plate.lane], flash: 0 });
    }
    // bullet marks
    const mc = document.createElement('canvas'); mc.width = mc.height = 64; const q = mc.getContext('2d'), gr = q.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(8,8,8,1)'); gr.addColorStop(0.28, 'rgba(20,19,18,.95)'); gr.addColorStop(0.4, 'rgba(90,86,80,.55)'); gr.addColorStop(1, 'rgba(90,86,80,0)'); q.fillStyle = gr; q.fillRect(0, 0, 64, 64);
    this.markMat = new THREE.MeshStandardNodeMaterial({ map: new THREE.CanvasTexture(mc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1 }); this.markGeo = new THREE.PlaneGeometry(1, 1);
    const first = new THREE.Mesh(this.markGeo, this.markMat); first.scale.setScalar(1e-5); first.frustumCulled = false; first.receiveShadow = true; scene.add(first); // so that the first hit needs no new shader
  }

  // What polished metal sees from a shooter's hands: the range and sky, plus softboxes hung around the shooter as a product
  // photographer would, which only reflections know about. Long shapes give barrels and slides their running highlights.
  reflections(renderer) {
    const s = new THREE.Scene(), parent = this.scene.parent; this.shine.value = 2.4; s.add(this.scene); s.add(new THREE.HemisphereLight(0xdbe4ee, 0x8d8983, 3.2)); const day = new THREE.DirectionalLight(0xffe3c2, 5); day.position.copy(this.dir); s.add(day);
    const lamp = (w, h, x, y, z, k, color = 0xffffff) => { const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false }), c = new THREE.Color(color), q = positionLocal.xy.div(vec3(w / 2, h / 2, 1).xy).abs(); m.colorNode = vec3(c.r, c.g, c.b).mul(k).mul(smoothstep(1, 0.72, max(q.x, q.y))); m.transparent = true; m.blending = THREE.AdditiveBlending; const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.lookAt(0, 1.45, 0); s.add(o); };
    lamp(3.2, 7, -1.6, 6.2, -1.5, 14, 0xf2f6ff); lamp(1.1, 7, 5.2, 3.4, -2, 18, 0xffecd2); lamp(0.9, 6, -5.4, 2.6, 1, 11, 0xcfe2ff); lamp(5, 1.2, 0, 3.6, 6, 9, 0xffffff);
    const t = new THREE.PMREMGenerator(renderer).fromScene(s, 0, 0.05, 2000, { position: new THREE.Vector3(0, 1.45, 0) }).texture; parent.add(this.scene); this.shine.value = 1; return t;
  }

  // `hands`: the middle of the gun and arms, or of the whole body when it is seen from outside.
  step(dt, now, at, hands = at) {
    for (const p of this.plates) { p.mesh.position.x = p.base + p.drift * Math.sin(now * 1.07 + p.base); p.mesh.position.z = -p.z; p.flash = Math.max(0, p.flash - dt); }
    this.sun.target.position.copy(at); this.sun.position.copy(at).addScaledVector(this.dir, 30); this.shade.place(hands, at, this.sun.parent);
  }

  // Nearest box, target or floor along a ray.
  cast(o, d, far = 150, from = 0) {
    let best = null; const O = [o.x, o.y, o.z], D = [d.x, d.y, d.z];
    const box = (lo, hi, plate, b0) => {
      let a = from, b = far, ax = -1, sg = 0;
      for (let k = 0; k < 3; k++) { const v = Math.abs(D[k]) < 1e-9 ? 1e-9 : D[k]; let t0 = (lo[k] - O[k]) / v, t1 = (hi[k] - O[k]) / v, s = -1; if (t0 > t1) { [t0, t1] = [t1, t0]; s = 1; } if (t0 > a) { a = t0; ax = k; sg = s; } b = Math.min(b, t1); if (a > b) return; }
      if (ax >= 0 && (!best || a < best.t)) { const n = new THREE.Vector3(); n.setComponent(ax, sg); best = { t: a, n, plate, lo, hi, box: b0 }; }
    };
    for (const b of this.boxes) box(b.min, b.max, undefined, b);
    for (const p of this.plates) { const c = p.mesh.position, s = p.mesh.scale; box([c.x - s.x / 2, c.y - s.y / 2, c.z - s.z / 2], [c.x + s.x / 2, c.y + s.y / 2, c.z + s.z / 2], p); }
    if (D[1] < 0) { const t = -O[1] / D[1]; if (t > from && t < far && (!best || t < best.t)) best = { t, n: new THREE.Vector3(0, 1, 0) }; }
    if (best) best.p = o.clone().addScaledVector(d, best.t);
    return best;
  }

  // What the shooter's surroundings do to a sound: the closest wall and its side, and whether there is a roof.
  space(p, yaw) {
    let near = 60, side = 0; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, h = this.cast(p, new THREE.Vector3(Math.sin(a), 0.02, Math.cos(a)), 60); if (h && h.t < near) { near = h.t; side = Math.sin(a) * Math.cos(yaw) - Math.cos(a) * Math.sin(yaw); } }
    return { near, side, roof: !!this.cast(p, new THREE.Vector3(0, 1, 0), 8) };
  }

  mark(h, bore = 1) {
    const m = new THREE.Mesh(this.markGeo, this.markMat); m.scale.setScalar((0.065 + Math.random() * 0.03) * bore); m.position.copy(h.p).addScaledVector(h.n, 0.004); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), h.n); m.receiveShadow = true;
    if (h.plate) { this.scene.add(m); h.plate.mesh.attach(m); } else this.scene.add(m);
    this.marks.push(m); if (this.marks.length > 90) this.marks.shift().removeFromParent();
  }
}
