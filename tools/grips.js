// Fits her hands to each gun. The original animations were made for a bigger pair of hands, so copying their joints leaves
// gaps under the palm and fingers in the air. This runs in the page (tools/bake-grips.mjs starts it): the gun becomes a solid
// distance field, and a least-squares fit moves the palm and bends the fingers until they lie on it. Result: a few small
// angles per joint in public/guns/grips.json, which src/body.js adds on top of the original pose.
import * as THREE from 'three/webgpu';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), M4 = () => new THREE.Matrix4(), INCH = 0.0254, CELL = 0.002, clamp = THREE.MathUtils.clamp;
const rot = (v) => { const a = v.length(); return a < 1e-9 ? Q() : Q().setFromAxisAngle(v.clone().divideScalar(a), a); };

// Squared distance to the marked cells, exactly, one axis after another (Felzenszwalb & Huttenlocher).
function distances(mask, [nx, ny, nz], want) {
  const N = mask.length, d = new Float32Array(N), big = 1e10; for (let i = 0; i < N; i++) d[i] = (mask[i] === want) ? 0 : big;
  const n = Math.max(nx, ny, nz), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const line = (o, s, len) => {
    for (let i = 0; i < len; i++) f[i] = d[o + i * s]; let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < len; q++) { let s1; for (;;) { const p = v[k]; s1 = (f[q] + q * q - f[p] - p * p) / (2 * (q - p)); if (s1 > z[k] || k === 0) break; k--; } if (s1 <= z[k]) { v[0] = q; k = 0; z[0] = -1e20; z[1] = 1e20; continue; } k++; v[k] = q; z[k] = s1; z[k + 1] = 1e20; }
    k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[o + q * s] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (let y = 0; y < ny; y++) for (let k = 0; k < nz; k++) line(nx * (y + ny * k), 1, nx);
  for (let x = 0; x < nx; x++) for (let k = 0; k < nz; k++) line(x + nx * ny * k, nx, ny);
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) line(x + nx * y, nx * ny, nz);
  for (let i = 0; i < N; i++) d[i] = Math.sqrt(d[i]) * CELL; return d;
}

// Signed distance to a gun near a hand: thin shells become solid by closing holes narrower than 9 mm.
function field(tris, seeds, box, flesh) {
  const dim = box.getSize(V()).divideScalar(CELL).toArray().map((x) => Math.ceil(x) + 1), [nx, ny, nz] = dim, o = box.min, shell = new Uint8Array(nx * ny * nz), at = (p) => { const x = Math.round((p.x - o.x) / CELL), y = Math.round((p.y - o.y) / CELL), z = Math.round((p.z - o.z) / CELL); return x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz ? -1 : x + nx * (y + ny * z); };
  const p = V(), e1 = V(), e2 = V();
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]]; if (Math.max(a.x, b.x, c.x) < o.x || Math.max(a.y, b.y, c.y) < o.y || Math.max(a.z, b.z, c.z) < o.z || Math.min(a.x, b.x, c.x) > box.max.x || Math.min(a.y, b.y, c.y) > box.max.y || Math.min(a.z, b.z, c.z) > box.max.z) continue;
    e1.copy(b).sub(a); e2.copy(c).sub(a); const n = Math.max(1, Math.ceil(Math.max(e1.length(), e2.length(), b.distanceTo(c)) / (CELL * 0.7)));
    for (let u = 0; u <= n; u++) for (let w = 0; w <= n - u; w++) { p.copy(a).addScaledVector(e1, u / n).addScaledVector(e2, w / n); const k = at(p); if (k >= 0) shell[k] = 1; }
  }
  const r = 0.0045, D = distances(shell, dim, 1), open = new Uint8Array(shell.length), todo = [];
  const visit = (i) => { if (!open[i] && D[i] >= r) { open[i] = 1; todo.push(i); } }; for (const s of seeds) { const k = at(s); if (k >= 0) visit(k); }
  while (todo.length) { const i = todo.pop(), x = i % nx, y = Math.floor(i / nx) % ny, z = Math.floor(i / (nx * ny)); if (x) visit(i - 1); if (x < nx - 1) visit(i + 1); if (y) visit(i - nx); if (y < ny - 1) visit(i + nx); if (z) visit(i - nx * ny); if (z < nz - 1) visit(i + nx * ny); }
  const E = distances(open, dim, 1), solid = new Uint8Array(shell.length); for (let i = 0; i < solid.length; i++) solid[i] = shell[i] || E[i] > r ? 1 : 0;
  // hollow parts open at one end, such as a grip: walls on both sides and on three of the other four count as solid
  const walls = new Uint8Array(solid.length), sweep = (bit, starts, step, len) => { for (const s of starts) { let seen = 0; for (let i = 0, k = s; i < len; i++, k += step) { if (shell[k]) seen = bit; walls[k] |= seen; } } }, sx = [], sy = [], sz = [], L = nx * ny;
  for (let z = 0; z < nz; z++) { for (let y = 0; y < ny; y++) sx.push(nx * y + L * z); for (let x = 0; x < nx; x++) sy.push(x + L * z); } for (let i = 0; i < L; i++) sz.push(i);
  for (const [bit, starts, step, len] of [[1, sx, 1, nx], [4, sy, nx, ny], [16, sz, L, nz]]) { sweep(bit, starts, step, len); sweep(bit * 2, starts.map((s) => s + step * (len - 1)), -step, len); }
  for (let i = 0; i < solid.length; i++) { const w = walls[i]; if ((w & 3) === 3 && ((w >> 2) & 1) + ((w >> 3) & 1) + ((w >> 4) & 1) + (w >> 5) >= 3) solid[i] = 1; }
  for (const q of flesh) { const k = at(q); if (k >= 0) solid[k] = 1; }
  const out = distances(solid, dim, 1), inn = distances(solid, dim, 0); for (let i = 0; i < out.length; i++) out[i] -= inn[i];
  return (x, y, z) => {
    x = clamp((x - o.x) / CELL, 0, nx - 1.001); y = clamp((y - o.y) / CELL, 0, ny - 1.001); z = clamp((z - o.z) / CELL, 0, nz - 1.001); const i = x | 0, j = y | 0, k = z | 0, u = x - i, v = y - j, w = z - k, a = i + nx * (j + ny * k), L = nx * ny;
    return ((out[a] * (1 - u) + out[a + 1] * u) * (1 - v) + (out[a + nx] * (1 - u) + out[a + nx + 1] * u) * v) * (1 - w) + ((out[a + L] * (1 - u) + out[a + L + 1] * u) * (1 - v) + (out[a + L + nx] * (1 - u) + out[a + L + nx + 1] * u) * v) * w - CELL * 0.5;
  };
}

// The visible surface of one hand: glove, and the skin it leaves bare. A few hundred points that carry their joint weights.
function surface(body, A) {
  if (A.points) return A.points;
  const names = [A.hand, ...A.fingers.flat()], id = new Map(names.map((b, i) => [b, i])), all = [];
  for (const o of [body.gloves, ...body.shell.filter((x) => x.userData.skin)]) {
    const g = o.geometry.attributes, inv = o.skeleton.boneInverses, bs = o.skeleton.bones, un = g.under;
    for (let i = 0; i < g.position.count; i++) {
      if (un && un.getX(i) > 0.0035) continue; const w = []; let lost = 0, best = 0, main = -1;
      for (let j = 0; j < 4; j++) { const q = g.skinWeight.getComponent(i, j); if (!q) continue; const b = bs[g.skinIndex.getComponent(i, j)], k = id.get(b); if (k === undefined) lost += q; else { const p = V().fromBufferAttribute(g.position, i).applyMatrix4(o.bindMatrix), n = V().fromBufferAttribute(g.normal, i).transformDirection(o.bindMatrix); p.applyMatrix4(inv[g.skinIndex.getComponent(i, j)]); w.push({ k, q, p }); if (q > best) { best = q; main = k; } if (k === main) w.n = n; } }
      if (lost > 0.12 || main < 0) continue; w.forEach((x) => (x.q /= 1 - lost)); all.push({ w, main, n: w.n, rest: V().fromBufferAttribute(g.position, i).applyMatrix4(o.bindMatrix) });
    }
  }
  // palm side of each piece: where bending the finger takes its tip
  const R = body.rest, r = (b) => R[b.name.replace('mixamorig', '')], palm = names.map((b, i) => { const n = i ? Math.floor((i - 1) / 3) : 1, j = i ? (i - 1) % 3 : 0, bs = A.fingers[n], c = A.curl[n][j], d = (j < 2 ? r(bs[j + 1]).p.clone().sub(r(bs[j]).p) : r(bs[2]).p.clone().sub(r(bs[1]).p)).normalize(); return c.axis.clone().applyQuaternion(r(bs[j]).q).cross(d).normalize(); });
  const out = [];
  for (let k = 0; k < 16; k++) { // spread evenly
    const l = all.filter((p) => p.main === k), want = k ? 26 : 90, d = l.map(() => 1e9); let c = 0;
    for (let i = 0; i < Math.min(want, l.length); i++) { const p = l[c]; p.pad = p.n.dot(palm[k]); out.push(p); let far = -1; for (let j = 0; j < l.length; j++) { d[j] = Math.min(d[j], l[j].rest.distanceToSquared(p.rest)); if (d[j] > far) { far = d[j]; c = j; } } }
  }
  // places that should end up touching: three pads a finger, and six patches of the palm
  const pads = Array.from({ length: 15 }, (_, i) => out.flatMap((p, j) => (p.main === i + 1 && p.pad > 0.45 ? [j] : []))), hp = out.flatMap((p, j) => (p.main === 0 && p.pad > 0.35 ? [j] : [])), W = r(A.hand).p, along = A.knuckle.clone().normalize(), across = r(A.fingers[3][0]).p.clone().sub(r(A.fingers[0][0]).p).normalize();
  const patch = Array.from({ length: 6 }, () => []); for (const j of hp) { const q = out[j].rest.clone().sub(W), u = q.dot(along) / A.knuckle.length(), s = q.dot(across); patch[(u > 0.62 ? 0 : 3) + (s < -0.012 ? 0 : s < 0.014 ? 1 : 2)].push(j); }
  return (A.points = { out, pads, patch, all, names, palm });
}

export function fit(G, k, other, x0) { // with x0: only measure that grip
  const { body, guns } = G, A = body.arm[k], g = guns.now, S = surface(body, A), toGun = M4().makeScale(INCH, INCH, INCH).multiply(guns.root.matrixWorld.clone().invert()), trig = k === 1 || !!g.info.clips.left;
  const { goal, q } = body.hold(guns, k), scale = A.hand.getWorldScale(V()), h = guns.hand(k), base = [A.hand, ...A.fingers.flat()].map((b) => ({ p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() }));
  // her fingers in the original pose, before any fitting
  const handM = M4().compose(goal, q, scale); { const w = body.fingersAt(A, h.fingers, handM); w.forEach((x, i) => (base[i + 1].q = x)); }
  const world = Array.from({ length: 16 }, M4), gun = M4(), hq = Q(), tmp = M4(), P = new Float64Array(S.out.length * 3), phi = new Float64Array(S.out.length);
  const pose = (x, one = -1) => { // 0-2 move (5 cm), 3-5 turn, then four a finger: bend, bend, bend, spread
    if (one < 0) hq.copy(q).multiply(rot(V(x[3], x[4], x[5]))), gun.compose(goal.clone().add(V(x[0], x[1], x[2]).multiplyScalar(0.05).applyQuaternion(q)), hq, scale), world[0].multiplyMatrices(toGun, gun);
    for (let n = one < 0 ? 0 : one; n < (one < 0 ? 5 : one + 1); n++) for (let j = 0; j < 3; j++) { const i = 1 + n * 3 + j, b = base[i], c = A.curl[n][j], l = b.q.clone(); if (!j) l.multiply(Q().setFromAxisAngle(A.spread[n], x[6 + n * 4 + 3])); l.multiply(Q().setFromAxisAngle(c.axis, x[6 + n * 4 + j])); world[i].multiplyMatrices(world[j ? i - 1 : 0], tmp.compose(b.p, l, b.s)); }
  };
  const put = (list, to) => { for (let i = 0; i < list.length; i++) { let X = 0, Y = 0, Z = 0; for (const { k: b, q: w, p } of list[i].w) { const e = world[b].elements; X += w * (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]); Y += w * (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]); Z += w * (e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]); } to[i * 3] = X; to[i * 3 + 1] = Y; to[i * 3 + 2] = Z; } };
  const zero = new Float64Array(26); pose(zero); put(S.out, P);
  const box = new THREE.Box3(); for (let i = 0; i < P.length; i += 3) box.expandByPoint(V(P[i], P[i + 1], P[i + 2])); box.expandByScalar(0.032);
  // the gun as it stands, in metres
  const tris = [], ix = g.mesh.geometry.index.array, pos = g.mesh.geometry.attributes.position, si = g.mesh.geometry.attributes.skinIndex, cache = new Map(), vert = (i) => { let v = cache.get(i); if (!v) { const m = g.bones[si.getX(i)].matrix; v = V().fromBufferAttribute(pos, i).applyMatrix4(m).multiplyScalar(INCH); v.gone = Math.abs(m.determinant()) < 1e-6; cache.set(i, v); } return v; };
  for (let i = 0; i < ix.length; i += 3) { const a = vert(ix[i]); if (!a.gone) tris.push(a, vert(ix[i + 1]), vert(ix[i + 2])); }
  for (const e of Object.values(g.att ?? {})) for (const o of e.meshes) if (Array.isArray(o.material)) { const m = g.bones[e.bone].matrix.clone().multiply(o.matrix), p = o.geometry.attributes.position, l = o.geometry.index.array, v = Array.from({ length: p.count }, (_, i) => V().fromBufferAttribute(p, i).applyMatrix4(m).multiplyScalar(INCH)); if (o.name !== 'spare') for (const r of o.geometry.groups) for (let i = r.start; i < r.start + r.count; i++) tris.push(v[l[i]]); } // whatever is fitted to it
  // free air: behind the back of the hand
  const back = S.palm[0].clone().applyQuaternion(body.rest[A.s + 'Hand'].q.clone().invert()).negate(), seeds = []; for (let i = 0; i < S.out.length; i++) if (S.out[i].main === 0 && S.out[i].pad < -0.5) for (const d of [0.012, 0.025]) seeds.push(V(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).add(back.clone().transformDirection(world[0]).multiplyScalar(d)));
  const phiAt = field(tris, seeds, box, other ?? []);
  const toTrigger = trig ? h.fingers[0][2].clone().lerp(h.fingers[0][3], 0.55).applyMatrix4(toGun) : null, seg = (n, j) => V().setFromMatrixPosition(world[1 + n * 3 + j]), ends = A.fingers.map((bs) => { const [a, b] = [bs[1], bs[2]].map((x) => body.rest[x.name.replace('mixamorig', '')]); return b.p.clone().sub(a.p).applyQuaternion(b.q.clone().invert()).normalize(); }), endOf = (n) => ends[n].clone().transformDirection(world[3 + n * 3]), tipOf = (n) => seg(n, 2).addScaledVector(endOf(n), n === 4 ? 0.02 : 0.013);
  const offTrigger = () => { const t = tipOf(0).lerp(seg(0, 2), 0.35).sub(toTrigger).multiplyScalar(1000); t.x *= Math.sign(world[0].elements[12] - toTrigger.x) || 1; return t; }; // x: how far short of the trigger, from the hand's side
  const soft = (mm, s) => mm / Math.sqrt(1 + (mm / s) ** 2), nP = S.out.length, nr = nP + 21 + 26 + 12 + 23, was = h.fingers.map((f) => f.map((p) => p.clone().applyMatrix4(toGun))), thumb = h.fingers[4].slice(1).map((p) => p.clone().applyMatrix4(toGun)), step = new Float64Array(26).fill(0.02); step.fill(0.03, 0, 3);
  const near = (list) => { let m = 1; for (const j of list) if (phi[j] < m) m = phi[j]; return m === 1 ? 0 : m * 1000; };
  // Bending one finger moves only that finger's points, so only those are worked out again (`one`), from the state in `rest`.
  const mine = Array.from({ length: 5 }, (_, f) => S.out.flatMap((p, j) => (p.w.some((w) => w.k > f * 3 && w.k <= f * 3 + 3) ? [j] : []))), rest = { phi: new Float64Array(nP), world: Array.from({ length: 16 }, M4), r: new Float64Array(nr) };
  const keep = (r) => { rest.phi.set(phi); rest.r.set(r); world.forEach((m, i) => rest.world[i].copy(m)); }, back1 = (f) => { for (const j of mine[f]) phi[j] = rest.phi[j]; for (let b = f * 3 + 1; b < f * 3 + 4; b++) world[b].copy(rest.world[b]); };
  const point = (j) => { let X = 0, Y = 0, Z = 0; for (const { k: b, q: w, p } of S.out[j].w) { const e = world[b].elements; X += w * (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]); Y += w * (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]); Z += w * (e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]); } phi[j] = phiAt(X, Y, Z); };
  const cost = (x, r, one = -1) => {
    pose(x, one); if (one < 0) for (let j = 0; j < nP; j++) point(j); else { r.set(rest.r); for (const j of mine[one]) point(j); }
    let i = 0; for (let j = 0; j < nP; j++) { const deep = -phi[j] * 1000 - (S.out[j].pad > 0.3 ? 1.1 : 0.2); r[i++] = deep > 0 ? deep * 0.55 : 0; }
    for (let n = 0; n < 15; n++) { const f = Math.floor(n / 3), skip = trig && f === 0; r[i++] = skip ? 0 : soft(Math.max(0, near(S.pads[n])), 14) * [0.45, 0.5, 0.75][n % 3] * (f === 4 ? 0.7 : 1); }
    for (let n = 0; n < 6; n++) r[i++] = soft(Math.max(0, near(S.patch[n])), 12) * (n < 3 ? 0.7 : 0.5);
    for (let n = 0; n < 3; n++) r[i++] = x[n] * 50 * 0.1; for (let n = 3; n < 6; n++) r[i++] = x[n] * 9;
    for (let f = 0; f < 5; f++) { r[i++] = x[6 + f * 4] * 2.6; r[i++] = x[7 + f * 4] * 2.6; r[i++] = x[8 + f * 4] * 3.6 ; r[i++] = x[9 + f * 4] * (f === 4 ? 3 : 8); }
    for (let f = 0; f < 3; f++) for (let j = 0; j < 4; j++) { const u = (n) => (j < 3 ? seg(n, j) : tipOf(n)), d = u(f).distanceTo(u(f + 1)) * 1000; r[i++] = Math.max(0, (j ? 15 : 13) - d) * 0.6; }
    if (toTrigger) { const t = offTrigger(); r[i++] = soft(t.x, 30) * (t.x > 0 ? 0.6 : 0.12); r[i++] = soft(t.y, 30) * 0.55; r[i++] = soft(t.z, 30) * 0.55; } else i += 3;
    { const t = tipOf(4).sub(thumb[2]).multiplyScalar(1000); for (const v of [t.x, t.y, t.z]) r[i++] = soft(v, 18) * 0.3; } // the thumb goes round the same side
    r[i++] = Math.max(0, seg(4, 2).sub(seg(4, 1)).angleTo(endOf(4)) - 0.75) * 14; // and its joints do not fold up
    r[i++] = Math.max(0, seg(4, 1).sub(seg(4, 0)).angleTo(seg(4, 2).sub(seg(4, 1))) - 0.45) * 16;
    r[i++] = trig ? Math.max(0, seg(0, 1).sub(seg(0, 0)).angleTo(seg(0, 2).sub(seg(0, 1))) - 0.6) * 17 : 0; // the trigger finger reaches in rather than arching
    for (let f = 1; f < 4; f++) { const t = tipOf(f).sub(was[f][3]).multiplyScalar(1000); for (const v of [t.x, t.y, t.z]) r[i++] = soft(v, 20) * 0.25; } // the other fingers wrap as far round
    { const t = seg(0, 0).sub(was[0][0]).multiplyScalar(1000); for (const v of [t.x, t.y, t.z]) r[i++] = trig ? soft(v, 20) * 0.3 : 0; } // and the first knuckle stays level with the trigger
    { const W = V().setFromMatrixPosition(world[0]), L = []; for (let f = 0; f < 4; f++) { const a = seg(f, 0), b = seg(f, 1), c = seg(f, 2); L.push([W, a, 22], [a, b, 18], [b, c, 16], [c, tipOf(f), 15]); }
      for (const p of [seg(4, 2), tipOf(4)]) { let worst = 0; for (const [a, b, room] of L) { const d = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(d) / d.lengthSq(), 0, 1); worst = Math.max(worst, room - a.clone().addScaledVector(d, t).distanceTo(p) * 1000); } r[i++] = worst * 0.9; } } // nor does the thumb pass through her own hand
    let e = 0; for (let j = 0; j < nr; j++) e += r[j] * r[j]; return e;
  };
  const solve = (x0, rounds) => {
    const n = 26, x = Float64Array.from(x0), r = new Float64Array(nr), r2 = new Float64Array(nr), J = Array.from({ length: n }, () => new Float64Array(nr)); let e = cost(x, r), lam = 0.5;
    for (let it = 0; it < rounds; it++) {
      cost(x, r2); keep(r2);
      for (let a = 0; a < n; a++) { const s = step[a] * (it < 20 ? 1 : 0.35), was = x[a], f = a < 6 ? -1 : (a - 6) >> 2; x[a] = was + s; cost(x, r2, f); if (f >= 0) back1(f); x[a] = was - s; const r3 = J[a]; cost(x, r3, f); x[a] = was; if (f >= 0) back1(f); else if (a === 5) { cost(x, r2); } for (let j = 0; j < nr; j++) r3[j] = (r2[j] - r3[j]) / (2 * s); }
      const H = Array.from({ length: n }, () => new Float64Array(n + 1)); for (let a = 0; a < n; a++) { for (let b = a; b < n; b++) { let s = 0; const p = J[a], q = J[b]; for (let j = 0; j < nr; j++) s += p[j] * q[j]; H[a][b] = H[b][a] = s; } let s = 0; for (let j = 0; j < nr; j++) s += J[a][j] * r[j]; H[a][n] = -s; }
      let done = false;
      for (let t = 0; t < 7; t++) {
        const M = H.map((h2, a) => { const c = Float64Array.from(h2); c[a] += lam * (H[a][a] + 1); return c; });
        for (let a = 0; a < n; a++) { let p = a; for (let b = a + 1; b < n; b++) if (Math.abs(M[b][a]) > Math.abs(M[p][a])) p = b; [M[a], M[p]] = [M[p], M[a]]; for (let b = a + 1; b < n; b++) { const f = M[b][a] / M[a][a]; if (f) for (let c = a; c <= n; c++) M[b][c] -= f * M[a][c]; } }
        const dx = new Float64Array(n); for (let a = n - 1; a >= 0; a--) { let s = M[a][n]; for (let b = a + 1; b < n; b++) s -= M[a][b] * dx[b]; dx[a] = s / M[a][a]; }
        const y = x.map((v, a) => { const f = a >= 6 ? (a - 6) % 4 : -1; return clamp(v + clamp(dx[a], -0.25, 0.25), a < 3 ? -0.7 : a < 6 ? -0.55 : f === 3 ? (a === 25 ? -0.8 : -0.3) : a > 21 ? -1.2 : -0.9, a < 3 ? 0.7 : a < 6 ? 0.55 : f === 3 ? (a === 25 ? 0.8 : 0.3) : 1.1); }), e2 = cost(y, r2);
        if (e2 < e) { done = e - e2 > 1e-3 * e; x.set(y); r.set(r2); e = e2; lam = Math.max(1e-3, lam * 0.4); break; } lam *= 4;
      }
      if (!done && lam > 50) break; if (!done && it > 20) break;
    }
    return { x, e };
  };
  const open = new Float64Array(26); for (let f = 0; f < 5; f++) { open[6 + f * 4] = -0.25; open[7 + f * 4] = -0.3; open[8 + f * 4] = -0.15; }
  const tell = (x) => { cost(x, new Float64Array(nr)); let deep = 0; for (const v of phi) deep = Math.max(deep, -v * 1000); return { deep: +deep.toFixed(1), pads: S.pads.map((p) => +near(p).toFixed(0)), palm: S.patch.map((p) => +near(p).toFixed(0)), trigger: toTrigger ? +((t) => Math.hypot(Math.max(0, t.x), t.y, t.z))(offTrigger()).toFixed(0) : null }; };
  const before = tell(zero), lost = before.pads.reduce((s, v) => s + Math.max(0, v), 0) / 15 > 20, round = [-0.55, 0.55].map((s) => { const x = open.slice(); x[25] = s; return x; }), tried = x0 ? [{ x: x0 }] : [zero, open, ...round].map((x) => solve(x, 14)).sort((a, b) => a.e - b.e), bl = S.palm[0].clone().applyQuaternion(body.rest[A.s + 'Hand'].q.clone().invert()).negate();
  let best = x0 ? tried[0] : solve(tried[0].x, 45), after = tell(best.x);
  if (!x0) if (after.deep > 5.5 || after.trigger > 5) for (const s of [0.15, 0.35]) { const x = open.slice(); x[0] = bl.x * s; x[1] = bl.y * s; x[2] = bl.z * s; const o = solve(x, 45); if (o.e < best.e) { best = o; after = tell(o.x); } } // stuck: start again from further off the gun

  if (lost) { best = { x: zero, e: 0 }; after = before; } // this gun's model has nothing here to hold: keep the original fist
  // the finished hand as solid flesh, for the other hand to lie on
  pose(best.x); const list = S.all, PP = new Float64Array(list.length * 3), flesh = []; put(list, PP);
  for (let i = 0; i < list.length; i++) { const m = list[i].main, p = V(PP[i * 3], PP[i * 3 + 1], PP[i * 3 + 2]); let core; if (m === 0) { const u = clamp(list[i].rest.clone().sub(body.rest[A.s + 'Hand'].p).dot(A.knuckle) / A.knuckle.lengthSq(), 0, 1); core = V().setFromMatrixPosition(world[0]).lerp(seg(1, 0).lerp(seg(2, 0), 0.5), u); const c2 = V().setFromMatrixPosition(world[0]).lerp(seg(0, 0), u), c3 = V().setFromMatrixPosition(world[0]).lerp(seg(3, 0), u); for (const c of [c2, c3]) if (c.distanceTo(p) < core.distanceTo(p)) core = c; } else { const n = Math.floor((m - 1) / 3), j = (m - 1) % 3, a = seg(n, j), b = j < 2 ? seg(n, j + 1) : tipOf(n), d = b.clone().sub(a); core = a.addScaledVector(d, clamp(p.clone().sub(a).dot(d) / d.lengthSq(), 0, 1)); } const c = Math.ceil(p.distanceTo(core) / (CELL * 0.8)); for (let t = 0; t <= c; t++) flesh.push(p.clone().lerp(core, t / Math.max(1, c))); }
  return { x: [...best.x].map((v) => +v.toFixed(3)), before, after, flesh };
}

// Every joint set for both hands of the gun in hand now.
export function fitGun(G) {
  const guns = G.guns; guns.grips = null; guns.animate('idle', 0, 1); guns.root.updateMatrixWorld(true);
  const right = fit(G, 1), left = fit(G, 0, guns.now.info.clips.left ? null : right.flesh);
  return { left: left.x, right: right.x, told: { left: [left.before, left.after], right: [right.before, right.after] } };
}

// How the baked grips lie on the gun in hand now (test/grips.mjs).
export function check(G) {
  const guns = G.guns, g = guns.grips?.[guns.now.i], keep = guns.grips, e = guns.now.att?.grip, hold = e && guns.attach.holds[guns.attach.id[e.k]], own = hold?.fit; if (hold) hold.fit = null; guns.grips = null; // a fitted grip has its own angles guns.animate('idle', 0, 1); guns.root.updateMatrixWorld(true);
  const right = fit(G, 1, null, g.right), left = fit(G, 0, guns.now.info.clips.left ? null : right.flesh, own ?? g.left).after; guns.grips = keep; if (hold) hold.fit = own; return { left, right: right.after };
}

// How the left hand holds each fitted grip, as joints in the grip's own space (x to the muzzle, y up, z right, inches) and the
// same 26 small angles. Upright grips get a fist with the palm to the right, slanted ones the hand of the pack's own mount point.
export async function fitHolds(G, only) {
  const { guns } = G, { attach } = guns, g = guns.now, out = {}, M = (r) => M4().set(...r.flat(), 0, 0, 0, 1), h = g.hands[0], from = M(attach.guns[g.i].tag_ik_loc_le.m).invert(), at = (v) => v.clone().applyMatrix4(from);
  const own = { wrist: at(h.joint), sleeve: at(h.wrist), elbow: at(h.elbow), fingers: h.fingers.map((f) => f.pts.map(at)) }, stub = attach.parts[attach.id.indexOf('gripverts1')].hand, keep = guns.grips;
  for (let k = 0; k < attach.parts.length; k++) {
    const p = attach.parts[k], id = attach.id[k]; if (p.slot !== 'grip' || (only && !only.includes(id))) continue; const post = !/ang/.test(id), H = M(post ? stub : p.hand), f = own.fingers.map((l) => l.map((v) => v.clone()));
    if (post) { const mid = (p.box[0][0] + p.box[1][0]) / 2; H.elements[12] += mid - 1; H.elements[13] = p.box[0][1] < -3.8 ? -2.15 : -1.8; // the hand sits right under the rail
      f.forEach((l, n) => { const L = [1, 2, 3].map((j) => l[j].distanceTo(l[j - 1])), a = n < 4 ? [48, 128, 190] : [100, 62, 22]; // the thumb goes round behind and forward along the other side
        for (let j = 1; j < 4; j++) { const t = (a[j - 1] * Math.PI) / 180; l[j].copy(l[j - 1]).add(V(Math.cos(t), n < 4 ? 0 : -0.12, -Math.sin(t)).multiplyScalar(L[j - 1])); } }); }
    const place = (v) => v.clone().applyMatrix4(H).toArray().map((x) => +x.toFixed(3)), hold = (attach.holds[id] = { wrist: place(own.wrist), sleeve: place(own.sleeve), elbow: place(own.elbow), fingers: f.map((l) => l.map(place)), fit: null });
    for (const s of ['optic', 'muzzle', 'laser', 'mag']) attach.set(g.i, s, -1); attach.set(g.i, 'grip', k); await guns.dress(g.i); guns.grips = null; guns.animate('idle', 0, 1); g.ease = [1, 1]; guns.root.updateMatrixWorld(true);
    const right = fit(G, 1), left = fit(G, 0, right.flesh); hold.fit = left.x; out[id] = hold; hold.told = [left.before, left.after];
  }
  guns.grips = keep; return out;
}
