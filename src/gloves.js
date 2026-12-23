// Fingerless tactical gloves (BarcodeGames, Sketchfab), fitted to her hands by tools/gloves.py. They bend with the same
// joint weights as the skin beneath, and the skin they cover is left out so it never pokes through.
import * as THREE from 'three/webgpu';
import { noise, relief } from './noise.js';
import { texture, uv, vec2, vec3, float, normalMap, mix, smoothstep, attribute, varying, clamp, positionGeometry, positionView, normalView, normalize } from 'three/tsl';

export class Gloves {
  static async load() {
    const tl = new THREE.TextureLoader(), get = async (n, srgb) => { const t = await tl.loadAsync(`/gloves/${n}.webp`); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };
    const [bin, color, normal, gloss] = await Promise.all([fetch('/gloves/glove.bin').then((r) => r.arrayBuffer()), get('color', true), get('normal'), get('gloss')]);
    return new Gloves(bin, { color, normal, gloss });
  }
  constructor(bin, maps) {
    const dv = new DataView(bin), len = dv.getUint32(4, true), head = this.head = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 8, len))), n = head.vertices, g = this.geometry = new THREE.BufferGeometry(); let at = 8 + len;
    const f = (k) => { const a = new Float32Array(bin.slice(at, at + n * k * 4)); at += n * k * 4; return a; };
    this.pos = f(3); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(f(3), 3)); g.setAttribute('tangent', new THREE.BufferAttribute(f(4), 4)); g.setAttribute('uv', new THREE.BufferAttribute(f(2), 2)); g.setAttribute('skinWeight', new THREE.BufferAttribute(f(4), 4));
    this.rim = f(1); g.setAttribute('rim', new THREE.BufferAttribute(this.rim, 1)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(new Uint32Array(bin.slice(at, at + n * 16))), 4)); at += n * 16;
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(bin.slice(at, at + head.indices * 4)), 1));
    const m = this.material = new THREE.MeshPhysicalNodeMaterial({ name: 'glove', side: THREE.DoubleSide }), c = texture(maps.color, uv()).rgb, k = texture(maps.gloss, uv()), edge = smoothstep(0, 0.0022, varying(attribute('rim', 'float')));
    const lum = c.dot(vec3(0.33)), dark = mix(vec3(lum), c, 0.7).mul(vec3(2.15, 2.05, 1.85)); // the maps are dark for this light
    // Knit and lint below the maps' own detail, gone before it could shimmer.
    const P = positionGeometry, near = float(1).sub(smoothstep(0.45, 1.1, positionView.z.negate())), q = P.mul(3400), knit = q.x.sin().mul(q.y.sin().add(q.z.sin())).mul(0.5), lint = noise(P.mul(260)), fabric = k.r.oneMinus();
    m.colorNode = dark.mul(edge.mul(0.55).add(0.45)).mul(knit.mul(0.14).mul(near).mul(fabric).add(lint.mul(0.12)).add(1)); m.roughnessNode = clamp(float(0.95).sub(k.r.mul(0.55)), 0.35, 1); m.metalness = 0; m.specularIntensityNode = k.g.mul(0.8).add(0.25);
    m.normalNode = normalize(normalMap(texture(maps.normal, uv()), vec2(1.35, 1.35)).add(relief(knit.mul(0.00009).mul(fabric).add(lint.mul(0.00025)).mul(near)).sub(normalView))); m.sheen = 0.5; m.sheenRoughness = 0.55; m.sheenColor = new THREE.Color(0.3, 0.3, 0.27);
  }
  // Bind to the rest pose of `bones` (name -> bone) and mark the skin underneath.
  wear(model, bones, skin) {
    const list = this.head.bones.map((n) => bones.get(n) ?? bones.get('mixamorig' + n)), mesh = this.mesh = new THREE.SkinnedMesh(this.geometry, this.material); if (list.some((b) => !b)) throw new Error('glove: joints differ');
    const inverse = model.matrixWorld.clone().invert(); mesh.bind(new THREE.Skeleton(list, list.map((b) => b.matrixWorld.clone().premultiply(inverse).invert())), new THREE.Matrix4()); mesh.name = 'gloves'; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; model.add(mesh);
    for (const o of skin) {
      const p = o.geometry.attributes.position, out = new Float32Array(p.count), cells = new Map(), S = 0.012, key = (x, y, z) => Math.floor(x / S) * 73856093 ^ Math.floor(y / S) * 19349663 ^ Math.floor(z / S) * 83492791, v = new THREE.Vector3();
      for (let i = 0; i < this.rim.length; i++) { const k = key(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.bindMatrix); if (Math.abs(v.x) < 0.3) continue; let best = 1e9, rim = 0;
        for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of cells.get(key(v.x + a * S, v.y + b * S, v.z + c * S)) ?? []) { const d = (this.pos[j * 3] - v.x) ** 2 + (this.pos[j * 3 + 1] - v.y) ** 2 + (this.pos[j * 3 + 2] - v.z) ** 2; if (d < best) { best = d; rim = this.rim[j]; } }
        if (best < 0.0115 ** 2) out[i] = rim;
      }
      o.geometry.setAttribute('under', new THREE.BufferAttribute(out, 1));
    }
    return mesh;
  }
}
