// The Dryline range as a greybox: boxes and targets from the FPS's range.yml in a few flat colours, a plain sky and a sun.
import * as THREE from 'three/webgpu';
import { positionWorld, normalWorldGeometry, positionLocal, attribute, vec3, float, uniform, abs, fract, fwidth, max, min, mix, pow, smoothstep, clamp, normalize } from 'three/tsl';
import { TwoShadows } from './shadows.js';
import * as kit from './props.js';
import { pane } from './glass.js';

// One colour per job, so the place reads at a glance and never competes with the gun.
const PAINT = { floor: 0x8f959b, wall: 0xa9afb5, pillar: 0xbec3c7, base: 0x6d757d, cover: 0x7d9db3, slab: 0xb9b2a6, line: 0xe08a3a, rail: 0x7b838b, tick: 0xd5d9dc, target: 0xf1efe9, ring: 0x3a4148, bull: 0xe2632f };
const job = (n) => (/^fin/.test(n) ? 'pillar' : /^(side|end|back)/.test(n) ? 'wall' : /^slab/.test(n) ? 'slab' : /^curb/.test(n) ? 'base' : /^(tower|step|barricade)/.test(n) ? 'cover' : /^(line|strip|lane$)/.test(n) ? 'line' : /^tick/.test(n) ? 'tick' : 'rail');
const HORIZON = new THREE.Color(0xc9d1d8), ZENITH = new THREE.Color(0x8ea3b6);

export class Range {
  // The thin walls and the gate on the left are there to be broken (breakables.js).
  static RUIN = [['slab0', -15.1, 1.25, -4, 0.5, 2.5, 0.5], ['slab1', -11.9, 1.25, -4, 0.5, 2.5, 0.5], ['slab2', -13.5, 2.7, -4, 4, 0.4, 0.55], ['slab3', -13.6, 1.15, -7.5, 3.4, 2.3, 0.2], ['slab4', -10.6, 0.55, -1.2, 2.4, 1.1, 0.25]];
  static async load(scene, renderer) { await kit.load(); return new Range(scene, renderer, await (await fetch('/data/range.json')).json()); }

  // How wide the far shadow reaches, and where the haze starts and ends.
  get reach() { return { half: 16, map: 2048, haze: [45, 260] }; }
  constructor(scene, renderer, data) {
    this.boxes = []; this.plates = []; this.marks = []; const world = scene; scene = this.scene = new THREE.Group(); world.add(scene);
    const sun = this.sun = new THREE.DirectionalLight(0xffe6c8, 4.6), dir = this.dir = new THREE.Vector3(0.62, 0.62, 0.75).normalize();
    sun.castShadow = true; sun.shadow.shadowNode = this.shade = new TwoShadows(sun, dir, [{ half: 1.15, map: 2048, bias: -0.00006, lift: 0.0016, soft: 1.6 }, { half: this.reach.half, map: this.reach.map, bias: -0.0004, lift: 0.02, soft: 2 }]); world.add(sun, sun.target);
    world.add(new THREE.HemisphereLight(0xe2e1de, 0xaaa196, 1.0));
    const dome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }), h = normalize(positionLocal).y, c3 = (c) => vec3(c.r, c.g, c.b);
    this.shine = uniform(1); dome.colorNode = mix(c3(HORIZON), c3(ZENITH), pow(clamp(h, 0, 1), 0.55)).mul(mix(float(0.82), float(1), smoothstep(-0.25, 0.02, h))).add(vec3(1, 0.86, 0.66).mul(pow(clamp(normalize(positionLocal).dot(vec3(dir.x, dir.y, dir.z)), 0, 1), 24)).mul(0.35)).mul(this.shine);
    const sky = this.sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 24), dome); sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
    const s2 = new THREE.Scene(); s2.add(sky.clone()); world.environment = new THREE.PMREMGenerator(renderer).fromScene(s2, 0, 0.1, 2000).texture; world.environmentIntensity = 0.5;
    world.fog = new THREE.Fog(HORIZON.getHex(), ...this.reach.haze); this.layout(scene, data);
    // bullet marks
    const mc = document.createElement('canvas'); mc.width = mc.height = 64; const q = mc.getContext('2d'), gr = q.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(8,8,8,1)'); gr.addColorStop(0.28, 'rgba(20,19,18,.95)'); gr.addColorStop(0.4, 'rgba(90,86,80,.55)'); gr.addColorStop(1, 'rgba(90,86,80,0)'); q.fillStyle = gr; q.fillRect(0, 0, 64, 64);
    this.markMat = new THREE.MeshStandardNodeMaterial({ map: new THREE.CanvasTexture(mc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1 }); this.markGeo = new THREE.PlaneGeometry(1, 1);
    const first = new THREE.Mesh(this.markGeo, this.markMat); first.scale.setScalar(1e-5); first.frustumCulled = false; first.receiveShadow = true; scene.add(first); // so that the first hit needs no new shader
  }

  layout(scene, data) {
    const flat = (color, o = {}) => { const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.86, metalness: 0, ...o }); m.colorNode = color; return m; };
    for (const [n, x, y, z, ...size] of Range.RUIN) data[n] = { 'shape/box': 1, at: [0, x, y, z], size };
    const boxes = Object.entries(data).filter(([, o]) => o['shape/box'] && !o.plate), geo = new THREE.BoxGeometry(1, 1, 1), tint = new Float32Array(boxes.length * 3), m = new THREE.Matrix4(), c = new THREE.Color();
    // Tops catch a little more sky than sides, which separates the planes even in shade.
    const solid = new THREE.InstancedMesh(geo.clone(), flat(attribute('tint', 'vec3').mul(normalWorldGeometry.y.mul(0.07).add(1))), boxes.length); solid.material.shadowSide = THREE.FrontSide; // so that shade starts right where a box meets the floor
    boxes.forEach(([n, o], i) => {
      const [, x, y, z] = o.at, [w, h, d] = o.size; m.makeScale(w, h, d).setPosition(x, y, z); solid.setMatrixAt(i, m); c.setHex(PAINT[job(n)]).toArray(tint, i * 3);
      if (h > 0.12) this.boxes.push({ min: [x - w / 2, y - h / 2, z - d / 2], max: [x + w / 2, y + h / 2, z + d / 2], kind: job(n), slot: i });
    }); this.solid = solid;
    solid.geometry.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3)); solid.castShadow = solid.receiveShadow = true; solid.frustumCulled = false; scene.add(solid); this.furnish(scene);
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
  }

  // Things from the asset folders, down both sides so that the lanes stay clear.
  static THINGS = [['container', 16.4, -14.2, 0, 'orange'], ['scaffold', 16.4, -9.4, 0, 'orange'], ['rail4', 11.6, 3.4, 1, 'orange'], ['plastic', 9.2, 0.4, 1, 'orange'], ['barrier', 12.6, -1.2, 1, 'grey'], ['sacks', 12.4, -20, 1, 'sand'], ['sackslow', -14.6, -13.2, 1, 'sand'], ['wreck', -15.6, -20.5, 0, 'grey'], ['crate', -16.6, -11.4, 0, 'sand'], ['crate', -16.5, -10.4, 1, 'sand'], ['boxes', -16.6, -9.2, 0, 'sand'], ['pallet', -16.4, -7.8, 1, 'sand'], ['tyres', 17.3, -5.2, 0, 'dark'], ['tyres', 17.2, -4.2, 1, 'dark'], ['barrel', 17.3, -3.1, 0, 'blue'], ['fuel', 13.6, -16.6, 0, 'grey'], ['fuel', 14.3, -17.1, 1, 'grey'], ['gas', 13.4, -17.6, 0, 'grey'], ['fuel', -12.6, -21.8, 0, 'grey'], ['gas', -13.1, -17.2, 2, 'grey'], ['fuel', 16.9, -30, 0, 'grey'], ['gas', -16.8, -33, 0, 'grey'], ['cone', 10.6, -3.4, 0, 'grey'], ['cone', 14.2, 1.4, 0, 'grey']];
  furnish(scene) {
    const K = { orange: [[0.74, 0.24, 0.035], [0.74, 0.24, 0.035]], grey: [[0.42, 0.45, 0.47], [0.74, 0.24, 0.035]], sand: [[0.46, 0.42, 0.34], [0.46, 0.4, 0.3]], dark: [[0.09, 0.1, 0.11], [0.09, 0.1, 0.11]], blue: [[0.2, 0.33, 0.44], [0.2, 0.33, 0.44]] };
    this.props = new kit.Props(scene, { most: 12 }); this.things = Range.THINGS.map(([n, x, z, turn, k]) => kit.thing(n, x, 0, z, turn, ...K[k])); this.props.fill(this.things); for (const it of this.things) this.boxes.push(...kit.solids(it)); const deck = this.things[1], s = kit.across('scaffold', 0), post = { kind: 'rail', ghost: true, item: deck };
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const x = deck.x + i * (s[0] / 2 - 0.12), z = deck.z + j * (s[1] / 2 - 0.12); this.boxes.push({ ...post, min: [x - 0.04, 0, z - 0.04], max: [x + 0.04, 2.62, z + 0.04] }); } this.boxes.push({ ...post, min: [deck.x - s[0] / 2 + 0.1, 2.6, deck.z - s[1] / 2 + 0.1], max: [deck.x + s[0] / 2 - 0.1, 2.7, deck.z + s[1] / 2 - 0.1] });
    const m = new THREE.Mesh(new THREE.BoxGeometry(s[0] - 0.2, 0.1, s[1] - 0.2), new THREE.MeshStandardNodeMaterial({ color: PAINT.line, roughness: 0.86 })); m.position.set(deck.x, 2.65, deck.z); m.castShadow = m.receiveShadow = true; scene.add(m);
    this.panes = [0, 1, 2].map((i) => pane(-15.2 + i * 1.72, 0, 1.6, 1.64, 2.2, 1)); const steel = new THREE.MeshStandardNodeMaterial({ color: PAINT.rail, roughness: 0.6 }), bar = (x, y, w, h) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.07), steel); b.position.set(x, y, 1.6); b.castShadow = b.receiveShadow = true; scene.add(b); this.boxes.push({ min: [x - w / 2, y - h / 2, 1.565], max: [x + w / 2, y + h / 2, 1.635], kind: 'rail', ghost: true }); }; for (let i = 0; i < 4; i++) bar(-16.06 + i * 1.72, 1.13, 0.07, 2.26); bar(-13.48, 2.26, 5.23, 0.07);
  }
  // Takes a thing away, or puts it back.
  vanish(it, off = true) { this.props.hide(it, off); if (off) { for (const b of this.boxes.filter((b) => b.item === it)) { b.off = true; (it.was ??= []).push(b); this.drop(b); } } else { for (const b of it.was ?? []) { b.off = false; this.boxes.push(b); this.moved(b); } it.was = null; } }
  // How much stands between two places, for the ear: 0 nothing, 0.5 there is a way round close by, 1 a wall.
  veil(a, b) { const open = (p, q) => { const d = q.clone().sub(p), l = d.length(); return l < 0.6 || !this.cast(p, d.divideScalar(l), l - 0.3); }; if (open(a, b)) return 0; const d = b.clone().sub(a), s = new THREE.Vector3(-d.z, 0, d.x).normalize(); for (const o of [new THREE.Vector3(0, 2.6, 0), s.clone().multiplyScalar(2.4), s.clone().multiplyScalar(-2.4)]) { const c = a.clone().lerp(b, 0.5).add(o); if (open(a, c) && open(c, b)) return 0.5; } return 1; }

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
      if (ax >= 0 && b0?.planes) { // a piece of something broken: its own faces, not the box around it
        let t0 = from, t1 = far, f = null; for (const p of b0.planes) { const v = p[0] * D[0] + p[1] * D[1] + p[2] * D[2], s = p[3] - p[0] * O[0] - p[1] * O[1] - p[2] * O[2]; if (Math.abs(v) < 1e-9) { if (s < 0) return; continue; } const t = s / v; if (v < 0) { if (t > t0) { t0 = t; f = p; } } else if (t < t1) t1 = t; if (t0 > t1) return; }
        if (f && (!best || t0 < best.t)) best = { t: t0, n: new THREE.Vector3(f[0], f[1], f[2]), plate, lo, hi, box: b0 }; return;
      }
      if (ax >= 0 && (!best || a < best.t)) { const n = new THREE.Vector3(); n.setComponent(ax, sg); best = { t: a, n, plate, lo, hi, box: b0 }; }
    };
    for (const b of this.boxes) box(b.min, b.max, undefined, b);
    for (const p of this.plates) { const c = p.mesh.position, s = p.mesh.scale; box([c.x - s.x / 2, c.y - s.y / 2, c.z - s.z / 2], [c.x + s.x / 2, c.y + s.y / 2, c.z + s.z / 2], p); }
    if (D[1] < 0) { const t = -O[1] / D[1]; if (t > from && t < far && (!best || t < best.t)) best = { t, n: new THREE.Vector3(0, 1, 0) }; }
    if (best) best.p = o.clone().addScaledVector(d, best.t);
    return best;
  }

  // Boxes that come, go or move after the start: everyone reads the same list, and whoever sorts it (the blood) is told.
  moved(b) { this.rev = (this.rev ?? 0) + 1; this.told?.(b); }
  hide(b, off = true) { b.off = off; if (b.item) this.props.hide(b.item, off); if (b.slot === undefined) return; const m = new THREE.Matrix4(); if (off) m.makeScale(0, 0, 0); else m.makeScale(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]).setPosition((b.max[0] + b.min[0]) / 2, (b.max[1] + b.min[1]) / 2, (b.max[2] + b.min[2]) / 2); this.solid.setMatrixAt(b.slot, m); this.solid.instanceMatrix.needsUpdate = true; }
  tint(b) { if (b.item) return new THREE.Color(...b.item.paint).getHex(); return PAINT[b.kind] ?? PAINT.slab; }
  release(b) { const l = this.marks.filter((m) => m.userData.box === b); for (const m of l) m.userData.box = null; for (const m of this.soot ?? []) if (m.userData.box === b) m.removeFromParent(); return l; }
  drop(b) { for (const m of this.marks) if (m.userData.box === b) m.removeFromParent(); const i = this.boxes.indexOf(b); if (i >= 0) this.boxes.splice(i, 1); this.moved(b); }

  // What the shooter's surroundings do to a sound: the closest wall and its side, and whether there is a roof.
  space(p, yaw) {
    let near = 60, side = 0; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, h = this.cast(p, new THREE.Vector3(Math.sin(a), 0.02, Math.cos(a)), 60); if (h && h.t < near) { near = h.t; side = Math.sin(a) * Math.cos(yaw) - Math.cos(a) * Math.sin(yaw); } }
    return { near, side, roof: !!this.cast(p, new THREE.Vector3(0, 1, 0), 8) };
  }

  // Soot where something went off, `r` metres across; the oldest wash away.
  scorch(h, r) {
    if (!this.sootMat) { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); for (let i = 0; i < 260; i++) { const a = Math.random() * 6.283, d = Math.random() ** 1.4 * 96, s = 10 + Math.random() * 30 * (1 - d / 130), q = g.createRadialGradient(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 0, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d, s); q.addColorStop(0, `rgba(14,12,11,${0.2 * (1 - d / 120)})`); q.addColorStop(1, 'rgba(14,12,11,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); } for (let i = 0; i < 70; i++) { const a = Math.random() * 6.283; g.strokeStyle = `rgba(16,14,12,${0.1 + Math.random() * 0.2})`; g.lineWidth = 1 + Math.random() * 3; g.beginPath(); g.moveTo(128 + Math.cos(a) * 34, 128 + Math.sin(a) * 34); const l = 60 + Math.random() * 62; g.lineTo(128 + Math.cos(a) * l, 128 + Math.sin(a) * l); g.stroke(); } this.sootMat = this.markMat.clone(); this.sootMat.map = new THREE.CanvasTexture(c); this.sootMat.polygonOffsetFactor = -3; this.soot = []; }
    const lo = h.lo, hi = h.hi, size = [r * 2, r * 2]; if (lo && !h.plate) { const k = Math.abs(h.n.x) > 0.5 ? 0 : Math.abs(h.n.y) > 0.5 ? 1 : 2, e = [0, 1, 2].filter((i) => i !== k).map((i) => 2 * Math.min(h.p.getComponent(i) - lo[i], hi[i] - h.p.getComponent(i))); size[0] = size[1] = Math.max(0.25, Math.min(r * 2, ...e)); } else if (h.plate) size[0] = size[1] = Math.min(r * 2, h.plate.mesh.scale.x);
    const m = new THREE.Mesh(this.markGeo, this.sootMat); m.scale.set(...size, 1); m.position.copy(h.p).addScaledVector(h.n, 0.003 + 0.0005 * (this.soot.length % 4)); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), h.n); m.rotateZ(Math.random() * 6.283 * (lo ? 0 : 1)); m.receiveShadow = true; m.userData.box = h.box; this.scene.add(m); if (h.plate) h.plate.mesh.attach(m); this.soot.push(m); if (this.soot.length > 24) this.soot.shift().removeFromParent();
  }

  mark(h, bore = 1) {
    const m = new THREE.Mesh(this.markGeo, this.markMat); m.scale.setScalar((0.065 + Math.random() * 0.03) * bore); m.position.copy(h.p).addScaledVector(h.n, 0.004); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), h.n); m.receiveShadow = true; m.userData.box = h.box;
    if (h.plate) { this.scene.add(m); h.plate.mesh.attach(m); } else this.scene.add(m);
    this.marks.push(m); if (this.marks.length > 90) this.marks.shift().removeFromParent();
  }
}
