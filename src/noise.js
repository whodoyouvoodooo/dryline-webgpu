// Smooth noise from a small tiling volume. It looks like mx_noise_float (same lattice, same range), but one texture read
// instead of a page of shader code: the body's skin alone took 20 s to compile with the written-out kind.
import * as THREE from 'three/webgpu';
import { texture3D, dFdx, dFdy, positionView, normalView, cross, sign, normalize } from 'three/tsl';

const N = 64, CELLS = 16, data = new Uint8Array(N ** 3);
{ // gradient noise on a lattice that wraps
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), g = Array.from({ length: CELLS ** 3 }, () => { const z = rnd() * 2 - 1, a = rnd() * 6.2832, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), w = (a) => (a + CELLS) % CELLS, k = CELLS / N;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const p = [(x + 0.5) * k, (y + 0.5) * k, (z + 0.5) * k], c = p.map(Math.floor), f = p.map((v, i) => v - c[i]), u = f.map(fade); let sum = 0;
    for (let i = 0; i < 8; i++) { const o = [i & 1, (i >> 1) & 1, i >> 2], v = g[w(c[0] + o[0]) + CELLS * (w(c[1] + o[1]) + CELLS * w(c[2] + o[2]))]; sum += (v[0] * (f[0] - o[0]) + v[1] * (f[1] - o[1]) + v[2] * (f[2] - o[2])) * (o[0] ? u[0] : 1 - u[0]) * (o[1] ? u[1] : 1 - u[1]) * (o[2] ? u[2] : 1 - u[2]); }
    data[x + N * (y + N * z)] = Math.max(0, Math.min(255, Math.round((sum * 1.2 * 0.5 + 0.5) * 255)));
  }
}
const map = new THREE.Data3DTexture(data, N, N, N); map.format = THREE.RedFormat; map.minFilter = map.magFilter = THREE.LinearFilter; map.wrapS = map.wrapT = map.wrapR = THREE.RepeatWrapping; map.unpackAlignment = 1; map.needsUpdate = true;

export const noise = (p) => texture3D(map, p.div(CELLS)).level(0).r.mul(2).sub(1);
// The normal of a surface raised by `h` metres, from how h changes between neighbouring pixels.
export const relief = (h) => {
  const dx = dFdx(positionView), dy = dFdy(positionView), r1 = cross(dy, normalView), r2 = cross(normalView, dx), det = dx.dot(r1);
  return normalize(normalView.mul(det.abs()).sub(sign(det).mul(r1.mul(dFdx(h)).add(r2.mul(dFdy(h))))));
};
