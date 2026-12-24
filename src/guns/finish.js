// The guns' surfaces: the original pack's full-size maps, one set per part, with what they lack on top:
// baked shading in the crevices, fine machining grain, and finger smudges that only show in the reflections.
import * as THREE from 'three/webgpu';
import { relief } from '../noise.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
const plain = new THREE.TextureLoader(); // the weapons made for this game (tools/guns_new.py) have webp maps
import { attribute, texture, uv, vec2, vec3, float, mix, smoothstep, clamp, pow, varying, positionGeometry, normalGeometry, normalView, normalMap, positionView, max, uniform, dFdx, dFdy, normalize } from 'three/tsl';

export const heat = uniform(0), hot = uniform(new THREE.Vector3()); // the barrel warms with long bursts; `hot`: muzzle, in the gun's own space

let loader, list;
export async function start(renderer) {
  loader = new KTX2Loader().setTranscoderPath('/basis/').setWorkerLimit(3).detectSupport(renderer);
  list = await (await fetch('/guns/hd/hd.json')).json(); return list;
}
export const looks = (i) => list[i];

// Noise shared by every gun: r fine grain, g smudges and wiped streaks, b slow blotches.
let noise;
function grain() {
  if (noise) return noise;
  const N = 256, d = new Uint8Array(N * N * 4), r = [], rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < N * N; i++) r.push(rnd());
  const at = (x, y, p) => { const k = N / p, x0 = Math.floor(x / p), y0 = Math.floor(y / p), u = x / p - x0, v = y / p - y0, s = (t) => t * t * (3 - 2 * t), g = (a, b) => r[((b % k + k) % k) * p % N * N + ((a % k + k) % k) * p % N]; return (g(x0, y0) * (1 - s(u)) + g(x0 + 1, y0) * s(u)) * (1 - s(v)) + (g(x0, y0 + 1) * (1 - s(u)) + g(x0 + 1, y0 + 1) * s(u)) * s(v); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4; d[o] = 255 * (0.55 * r[y * N + x] + 0.45 * at(x, y, 2)); d[o + 1] = 255 * (0.5 * at(x, y, 32) + 0.3 * at(x, y, 8) + 0.2 * at(x, y, 4)); d[o + 2] = 255 * (0.65 * at(x, y, 64) + 0.35 * at(x, y, 16)); d[o + 3] = 255; }
  noise = new THREE.DataTexture(d, N, N); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.anisotropy = 8; noise.needsUpdate = true; return noise;
}

const pool = new Map(); // file -> { job, users }, so that parts and neighbouring guns share their maps
function borrow(file, srgb) {
  let e = pool.get(file);
  if (!e) pool.set(file, e = { users: 0, job: (file.endsWith('.webp') ? plain : loader).loadAsync('/guns/hd/' + file).then((t) => { if (file.endsWith('.webp')) t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t; }) });
  e.users++; return e.job;
}
export function release(files) { for (const f of files) { const e = pool.get(f); if (e && !--e.users) { pool.delete(f); e.job.then((t) => t.dispose(), () => {}); } } }

export async function finish(e, env) {
  const files = [e.color, e.mr, e.normal].filter(Boolean), [map, mr, nm] = await Promise.all([e.color ? borrow(e.color, true) : null, e.mr ? borrow(e.mr) : null, e.normal ? borrow(e.normal) : null]);
  const m = new THREE.MeshPhysicalNodeMaterial({ name: e.name }), sees = e.mode === 'BLEND', P = positionGeometry;
  const ao = varying(attribute('open', 'float')), open = smoothstep(0.02, 0.62, ao), side = max(P.z.abs(), P.y.abs().mul(0.7));
  const n = texture(grain(), vec2(P.z.mul(0.42), P.y.add(P.x.mul(0.8)).mul(0.42))), fine = texture(grain(), uv().mul(9)).r.sub(0.5);
  const base = map ? texture(map, uv()) : vec3(0.5), surf = mr ? texture(mr, uv()) : vec3(1, 0.5, 0);
  const raw = surf.b, metal = clamp(raw.mul(1.12), 0, 1), smudge = n.g.sub(0.5), blotch = n.b.sub(0.5);
  // Coated steel is dark but still metal underneath: dark neutral colours get a share of metal reflection.
  const c = base.rgb, hi = max(c.r, max(c.g, c.b)), lo = c.r.min(c.g).min(c.b), grey = float(1).sub(smoothstep(0.12, 0.45, hi.sub(lo).div(hi.add(0.004)))), coat = grey.mul(float(1).sub(smoothstep(0.1, 0.35, hi))).mul(0.45);
  // Where the surface turns outward tightly, handling has rubbed the finish thin: curvature from neighbouring pixels, per inch.
  const Px = dFdx(P), Py = dFdy(P), bend = dFdx(normalGeometry).dot(Px).add(dFdy(normalGeometry).dot(Py)).div(Px.dot(Px).add(Py.dot(Py)).add(1e-7)), rub = smoothstep(9, 42, bend.add(blotch.mul(34)).add(smudge.mul(16))).mul(open).mul(grey).mul(/^ar15/.test(e.name) ? 0 : 0.5); // that one has its wear painted on (tools/guns_paint.py)
  const close = float(1).sub(smoothstep(0.5, 1.5, positionView.z.negate()));
  // Moulded and bead-blasted surfaces are never quite flat.
  const bump = relief(fine.mul(0.000035).add(smudge.mul(0.00006)).mul(mix(float(1), float(0.45), metal)).mul(close)).sub(normalView), N = normalize((nm ? normalMap(texture(nm, uv()), vec2(1.15, 1.15)) : normalView).add(bump));
  const crevice = mix(vec3(0.42, 0.36, 0.3), vec3(1), open); // dust and old oil settle where nothing rubs
  m.colorNode = mix(c, vec3(0.42, 0.41, 0.39), rub).mul(crevice).mul(blotch.mul(0.16).add(1)).mul(mix(float(0.58), float(1.12), metal));
  m.metalnessNode = max(max(metal, coat), rub);
  // Detail finer than a pixel widens the highlight instead of sparkling.
  const nx = dFdx(N), ny = dFdy(N), spread = nx.dot(nx).add(ny.dot(ny)).mul(0.5).min(0.16);
  m.roughnessNode = pow(clamp(surf.g.mul(0.92).add(smudge.mul(0.3)).add(fine.mul(0.1)).add(float(1).sub(open).mul(0.18)).sub(rub.mul(0.16)), 0.2, 0.95), 2).add(spread).sqrt();
  m.aoNode = open.mul(0.9).add(0.1); m.envNode = null; m.envMap = env; m.envMapIntensity = 1;
  m.normalNode = N;
  if (!nm && /lens|glass|reticle/i.test(e.name)) { m.roughness = 0.05; m.roughnessNode = float(0.05); m.metalnessNode = float(0); }
  const near = float(1).sub(smoothstep(0, 5, P.sub(hot).length())); m.emissiveNode = vec3(1, 0.13, 0.015).mul(pow(near.mul(heat), 2.5)).mul(0.9);
  if (sees) { m.transparent = true; m.opacityNode = map ? base.a.mul(0.75) : float(0.25); m.depthWrite = false; m.side = THREE.DoubleSide; }
  return { m, files, look: { map, mr, sees } };
}
