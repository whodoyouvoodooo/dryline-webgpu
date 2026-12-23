// Makes the squad's own light copy of the character and one rifle, in three levels of detail that share their vertices.
// Runs inside the game's page (node tools/bake-squad.mjs), where the finished body, garments and gun are already loaded.
// Clothes and gun get their colour per vertex; skin and hair keep their textures. Idea from game-45's squad exterior.
import * as THREE from 'three/webgpu';
import { texture, uv, vec4 } from 'three/tsl';
import { MeshoptSimplifier as S } from 'three/addons/libs/meshopt_simplifier.module.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), N = 256;
async function readable(renderer, map) { // a picture the page can look into, 256 pixels square, kept as square roots
  const t = new THREE.RenderTarget(N, N, { depthBuffer: false }), m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec4(texture(map, uv()).rgb.sqrt(), 1); m.toneMapped = false;
  const q = new THREE.QuadMesh(m), old = renderer.getRenderTarget(); renderer.setRenderTarget(t); q.render(renderer); renderer.setRenderTarget(old); const d = await renderer.readRenderTargetPixelsAsync(t, 0, 0, N, N); t.dispose(); m.dispose();
  return (u, v) => { const x = Math.floor((((u % 1) + 1) % 1) * (N - 0.001)), y = Math.floor((((v % 1) + 1) % 1) * (N - 0.001)), o = (y * N + x) * 4; return [d[o] / 255, d[o + 1] / 255, d[o + 2] / 255].map((c) => c * c); };
}
const LEVELS = 3;

class Part {
  constructor(name) { this.name = name; this.p = []; this.n = []; this.uv = []; this.c = []; this.j = []; this.w = []; this.ix = Array.from({ length: LEVELS }, () => []); }
  // One piece: simplified by itself, so that every garment keeps its share. `goals`: triangles at each level.
  add(piece, goals, error = [0.01, 0.03, 0.08]) {
    const at = this.p.length / 3, P = new Float32Array(piece.p), A = new Float32Array(piece.n), map = new Map(), id = (i) => { let k = map.get(i); if (k === undefined) { map.set(i, k = map.size); this.p.push(...piece.p.slice(i * 3, i * 3 + 3)); this.n.push(...piece.n.slice(i * 3, i * 3 + 3)); this.uv.push(...piece.uv.slice(i * 2, i * 2 + 2)); this.c.push(...piece.c.slice(i * 4, i * 4 + 4)); this.j.push(...piece.j.slice(i * 4, i * 4 + 4)); this.w.push(...piece.w.slice(i * 4, i * 4 + 4)); } return at + k; };
    let from = new Uint32Array(piece.ix);
    goals.forEach((g, l) => {
      if (!g) return; if (piece.cards) { const every = Math.max(1, Math.round(piece.ix.length / 3 / g)), out = []; for (let k = 0; k < piece.ix.length; k += 6) if ((k / 6) % every === 0) out.push(...piece.ix.slice(k, k + 6)); this.ix[l].push(...out.map(id)); return; } // strands: whole cards are left out, none is bent
      const want = Math.min(from.length, g * 3); let r = want < from.length ? S.simplifyWithAttributes(from, P, 3, A, 3, [0.4, 0.4, 0.4], null, want, error[l], [])[0] : from;
      if (r.length > want * 1.6) r = S.simplifySloppy(from, P, 3, null, want, 0.5)[0]; if (r.length < 3) r = from; for (const i of r) this.ix[l].push(id(i)); from = r;
    });
  }
  pack(bones) {
    const n = this.p.length / 3, c = new Uint8Array(this.c.map((v) => Math.round(Math.sqrt(Math.max(0, Math.min(1, v))) * 255))), nn = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) nn[i * 4 + k] = Math.round(this.n[i * 3 + k] * 127);
    const w = new Uint8Array(this.w.length); for (let i = 0; i < n; i++) { const l = this.w.slice(i * 4, i * 4 + 4), t = l.reduce((a, b) => a + b, 0) || 1, q = l.map((x) => Math.round((x / t) * 255)); q[q.indexOf(Math.max(...q))] += 255 - q.reduce((a, b) => a + b, 0); w.set(q, i * 4); }
    return { name: this.name, vertices: n, levels: this.ix.map((l) => l.length), data: [new Float32Array(this.p), nn, new Float32Array(this.uv), c, new Uint8Array(this.j), w, new Uint32Array(this.ix.flat())], bones };
  }
}

export async function bake(G) {
  await S.ready; const { body, renderer, guns } = G, used = [], bone = (b) => { let i = used.indexOf(b.name); if (i < 0) i = used.push(b.name) - 1; return i; };
  const skin = new Part('skin'), gear = new Part('gear'), hair = new Part('hair'), v = V(), n = V(), nm = new THREE.Matrix3(), maps = new Map(), look = async (m) => { if (!m) return null; if (!maps.has(m)) maps.set(m, await readable(renderer, m)); return maps.get(m); };
  body.rested(); // bones at rest, so that every piece lies where it was bound
  const report = [];
  // The trousers are loose, so a folded body would push skin through them: below the belt only the ankles stay.
  let belt = 9; for (const o of body.shell) if (/waistband/i.test(o.userData.raw.name || o.name)) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) belt = Math.min(belt, v.fromBufferAttribute(p, i).applyMatrix4(o.isSkinnedMesh ? o.bindMatrix : o.matrixWorld).y); } belt += 0.03; if (!(belt > 0.85 && belt < 1.05)) throw new Error(`no belt line: ${belt}`); report.push(`belt at ${belt.toFixed(3)} m`);
  const under = (p, f) => { const y = (k) => p[k * 3 + 1], x = (k) => Math.abs(p[k * 3]), top = Math.max(...f.map(y)), low = Math.min(...f.map(y)); return Math.max(...f.map(x)) < 0.27 && top < belt && !(top > 0.09 && low < 0.17); };
  for (const o of body.shell) {
    const g = o.geometry, a = g.attributes, count = a.position.count, raw = o.userData.raw, col = await look(raw.map), k = raw.color, mat = raw.name || o.name, brow = /brow|lash/i.test(o.name), cards = /hair/i.test(o.name) && !brow, piece = { p: [], n: [], uv: [], c: [], j: [], w: [], ix: [], cards: cards || brow };
    const rigid = !o.isSkinnedMesh, M = rigid ? o.matrixWorld : o.bindMatrix, head = rigid && bone(o.parent); nm.getNormalMatrix(M);
    const rough = /cornea|iris/i.test(mat) ? 0.12 : /hardware|eyelet/i.test(mat) ? 0.35 : /sole|cap|bumper|stripe/i.test(mat) ? 0.6 : 0.9, shirt = /sleeve/i.test(o.name + o.parent?.name) || /^(body|finish|seams)$/i.test(mat) && a.position.getY(0) > 0.95;
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(a.position, i).applyMatrix4(M); n.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize(); piece.p.push(v.x, v.y, v.z); piece.n.push(n.x, n.y, n.z); const U = a.uv ? [a.uv.getX(i), a.uv.getY(i)] : [0, 0]; piece.uv.push(...U);
      const t = col && !cards ? col(...U) : [1, 1, 1], q = a.color ? [a.color.getX(i), a.color.getY(i), a.color.getZ(i)] : [1, 1, 1]; piece.c.push(t[0] * k.r * q[0], t[1] * k.g * q[1], t[2] * k.b * q[2], cards ? 1 : shirt ? 0 : rough); // alpha: roughness, and 0 for the shirt, which takes each member's colour
      if (rigid) { piece.j.push(head, 0, 0, 0); piece.w.push(1, 0, 0, 0); } else for (let s = 0; s < 4; s++) { const w = a.skinWeight.getComponent(i, s); piece.j.push(w > 0 ? bone(o.skeleton.bones[a.skinIndex.getComponent(i, s)]) : 0); piece.w.push(w); }
    }
    const hid = o.userData.tucked, ix = g.index.array; for (let f = 0; f < ix.length; f += 3) { if (hid && hid[ix[f]] > 0.55 && hid[ix[f + 1]] > 0.55 && hid[ix[f + 2]] > 0.55) continue; if (o.userData.skin && under(piece.p, [ix[f], ix[f + 1], ix[f + 2]])) continue; piece.ix.push(ix[f], ix[f + 1], ix[f + 2]); }
    const T = piece.ix.length / 3, tiny = /stitch|seam|lace|eyelet|hardware|piping/i.test(mat);
    const goals = o.userData.skin ? [15000, 4200, 1100] : cards ? [T, T / 2, T / 5] : brow ? [T / 2, 0, 0] : /cornea|iris/i.test(mat) ? [T / 2, T / 6, 60] : tiny ? [T * 0.14, 0, 0] : [Math.max(200, T * 0.2), Math.max(100, T * 0.055), Math.max(40, T * 0.014)];
    (o.userData.skin ? skin : cards ? hair : gear).add(piece, goals.map(Math.round)); report.push(`${o.name}/${mat} ${T}`);
  }
  // The rifle, frozen as it is held: its own inches, hidden rounds left out, and where both of its hands are.
  const g = guns.now, gun = new Part('gun'), inv = guns.root.matrixWorld.clone().invert(), geo = g.mesh.geometry, a = geo.attributes; guns.animate('idle', 0, 1);
  for (let k = 0; k < geo.groups.length; k++) {
    const { start, count, materialIndex } = geo.groups[k], look1 = g.looks[materialIndex], col = await look(look1.map), mr = await look(look1.mr), piece = { p: [], n: [], uv: [], c: [], j: [], w: [], ix: [] }, map = new Map(); if (look1.sees) continue;
    for (let f = start; f < start + count; f++) {
      const i = geo.index.array[f]; if (!map.has(i)) {
        map.set(i, map.size); const M = g.bones[a.skinIndex.getX(i)].matrix; v.fromBufferAttribute(a.position, i).applyMatrix4(M); n.fromBufferAttribute(a.normal, i).transformDirection(M); piece.p.push(v.x, v.y, v.z); piece.n.push(n.x, n.y, n.z);
        const U = [a.uv.getX(i), a.uv.getY(i)], c = col ? col(...U) : [0.2, 0.2, 0.2], s = mr ? mr(...U) : [1, 0.5, 0], ao = 0.45 + 0.55 * a.open.getX(i); piece.uv.push(Math.sqrt(s[2]), Math.sqrt(s[1])); piece.c.push(c[0] * ao, c[1] * ao, c[2] * ao, 1); piece.j.push(0, 0, 0, 0); piece.w.push(1, 0, 0, 0);
      } piece.ix.push(map.get(i));
    }
    const hiddenTri = []; for (let f = 0; f < piece.ix.length; f += 3) { const q = [0, 1, 2].map((e) => piece.p.slice(piece.ix[f + e] * 3, piece.ix[f + e] * 3 + 3)); if (Math.hypot(q[0][0] - q[1][0], q[0][1] - q[1][1], q[0][2] - q[1][2]) > 1e-6) hiddenTri.push(piece.ix[f], piece.ix[f + 1], piece.ix[f + 2]); } piece.ix = hiddenTri; if (!piece.ix.length) continue;
    const T = piece.ix.length / 3; gun.add(piece, [Math.max(60, T * 0.3), Math.max(30, T * 0.09), Math.max(12, T * 0.025)].map(Math.round), [0.004, 0.015, 0.05]); report.push(`gun part ${k} ${T}`);
  }
  const at = (p) => p.clone().applyMatrix4(inv).toArray().map((x) => +x.toFixed(4)), hands = [0, 1].map((k) => { const h = guns.hand(k); return { wrist: at(h.wrist), sleeve: at(h.sleeve), elbow: at(h.elbow), fingers: h.fingers.map((f) => f.map(at)) }; });
  const parts = [skin, gear, hair, gun].map((p) => p.pack()), blobs = parts.flatMap((p) => p.data), head = JSON.stringify({ bones: used, parts: parts.map(({ name, vertices, levels }) => ({ name, vertices, levels })), hands, flash: g.info.flash, gun: guns.kit[g.i][0], i: g.i });
  const text = new TextEncoder().encode(head.padEnd(Math.ceil(head.length / 4) * 4)), out = new Uint8Array(4 + text.length + blobs.reduce((s, b) => s + Math.ceil(b.byteLength / 4) * 4, 0)); new DataView(out.buffer).setUint32(0, text.length, true); out.set(text, 4); let o = 4 + text.length; for (const b of blobs) { out.set(new Uint8Array(b.buffer, b.byteOffset, b.byteLength), o); o += Math.ceil(b.byteLength / 4) * 4; }
  let s = ''; for (let i = 0; i < out.length; i += 32768) s += String.fromCharCode(...out.subarray(i, i + 32768)); return { file: btoa(s), bytes: out.length, bones: used.length, parts: parts.map((p) => `${p.name}: ${p.vertices} points, ${p.levels.map((l) => l / 3).join(' / ')} triangles`), report };
}
