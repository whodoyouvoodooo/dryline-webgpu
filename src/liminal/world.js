// The rooms, and the doors that join them. Every room has its own space; a door is a rectangle in one room that is the same place as a
// rectangle in another. That is all it takes for a hut to hold a hall, or for three metres of tunnel to be forty metres long.
const W = 0.4, D = 1.2, H = 2.2, { PI, sin, cos, floor, ceil, abs, min, max, round } = Math;
export const spaces = [], doors = [];
const space = (name, lo, hi, tint, glow, echo) => { const s = { id: spaces.length, name, lo, hi, tint, glow, echo, boxes: [], props: [] }; spaces.push(s); return s; };
const box = (s, x0, y0, z0, x1, y1, z1, o = {}) => { const b = { min: [min(x0, x1), min(y0, y1), min(z0, z1)], max: [max(x0, x1), max(y0, y1), max(z0, z1)], shade: 0.62, ...o }; s.boxes.push(b); if (o.prop) s.props.push(b); return b; };
const lamp = (s, x, z, w, d, power = 9, y = s.hi[1]) => box(s, x - w / 2, y - 0.04, z - d / 2, x + w / 2, y + 0.1, z + d / 2, { lamp: s.glow.map((c) => c * power), shade: 0.9 });
// A door in room s, standing at (x, y, z) and opening towards `turn`, half circles.
const door = (s, x, y, z, turn, w = D, h = H) => { const yaw = turn * PI, d = { id: doors.length, s: s.id, p: [x, y, z], yaw, n: [round(sin(yaw)), 0, round(cos(yaw))], w, h, to: -1 }; doors.push(d); return d; };
const join = (a, b) => { a.to = b.id; b.to = a.id; };
// Floor, ceiling and four walls, with holes where the doors are.
function room(s) {
  const [x0, y0, z0] = s.lo, [x1, y1, z1] = s.hi; box(s, x0 - 1.5, y0 - 0.5, z0 - 1.5, x1 + 1.5, y0, z1 + 1.5, { shade: 0.5 }); box(s, x0 - W, y1, z0 - W, x1 + W, y1 + 0.5, z1 + W, { shade: 0.74 });
  for (const [k, at, sign] of [[0, x0, 1], [0, x1, -1], [2, z0, 1], [2, z1, -1]]) {
    const o = 2 - k, a = s.lo[o] - W, b = s.hi[o] + W, far = at - sign * W, put = (u0, v0, u1, v1) => { if (u1 - u0 < 0.01 || v1 - v0 < 0.01) return; if (k) box(s, u0, v0, at, u1, v1, far); else box(s, at, v0, u0, far, v1, u1); };
    let u = a; for (const d of doors.filter((d) => d.s === s.id && d.n[k] === sign && abs(d.p[k] - at) < 0.01).sort((p, q) => p.p[o] - q.p[o])) { const l = d.p[o] - d.w / 2, r = d.p[o] + d.w / 2; put(u, y0, l, y1); put(l, y0, r, d.p[1]); put(l, d.p[1] + d.h, r, y1); u = r; } put(u, y0, b, y1);
  }
}
// Something with a door in its front (and one in its back) that is far too small, or far too large, for what is behind it.
function hut(s, x, z, w, h, d, two = false, dw = D, dh = H) {
  const p = { prop: true, shade: 0.68 }, z1 = z + d / 2, z0 = z - d / 2, face = (e, inn) => { box(s, x - w / 2, 0, e, x - dw / 2, h, inn, p); box(s, x + dw / 2, 0, e, x + w / 2, h, inn, p); box(s, x - dw / 2, dh, e, x + dw / 2, h, inn, p); }, t = min(0.7, d * 0.4);
  face(z1, z1 - t); if (two) face(z0, z0 + t); box(s, x - w / 2, 0, two ? z0 + t : z0, x + w / 2, h, z1 - t, p); box(s, x - w / 2 - 0.12, h, z0 - 0.12, x + w / 2 + 0.12, h + 0.14, z1 + 0.12, { prop: true, shade: 0.75 });
  return two ? [door(s, x, 0, z1, 0, dw, dh), door(s, x, 0, z0, 1, dw, dh)] : door(s, x, 0, z1, 0, dw, dh);
}
const col = (s, x, z, w = 0.9, y0 = 0, y1 = s.hi[1]) => box(s, x - w / 2, y0, z - w / 2, x + w / 2, y1, z + w / 2, { prop: true, shade: 0.66 });

const A = space('hall', [-22, 0, -22], [22, 9, 22], [1, 0.99, 0.96], [1, 0.95, 0.86], 0.5), B = space('inside the hut', [-12, 0, -32], [12, 7, 0], [1, 0.93, 0.72], [1, 0.84, 0.52], 0.42), C = space('inside the hut inside the hut', [-20, 0, -56], [20, 17, 0], [0.86, 0.98, 1], [0.72, 0.93, 1], 0.75), L = space('three metres of tunnel', [-1.2, 0, -20], [1.2, 2.7, 20], [1, 0.97, 0.9], [1, 0.9, 0.72], 0.25), E = space('twenty metres of tunnel', [-1.2, 0, -1.25], [1.2, 2.7, 1.25], [1, 0.9, 0.86], [1, 0.72, 0.6], 0.12), F = space('corridor', [-1.3, 0, -24], [1.3, 2.8, 0], [0.98, 1, 0.93], [0.9, 1, 0.82], 0.3);
{
  const a = hut(A, 0, 0, 3.4, 2.8, 3.4), [t1, t2] = hut(A, -9, 0, 2.4, 2.8, 3, true, 1.4, 2.3), [u1, u2] = hut(A, 9, -2, 2.4, 2.8, 20, true, 1.4, 2.3), back = door(A, 0, 0, -22, 0), west = door(A, -22, 0, 0, 0.5), east = door(A, 22, 0, 0, -0.5);
  for (const [x, z] of [[-15, 14], [15, 14], [-15, -14], [15, -14], [-15, 0], [15, 0]]) col(A, x, z, 1); for (const x of [-15, -5, 5, 15]) for (const z of [-15, -4, 8]) if (!(x === 5 && z === -15) && !(x === -15 && z === 8)) lamp(A, x, z, 1.4, 4.2, 8); room(A);
  join(a, door(B, 0, 0, 0, 1)); const b = hut(B, 0, -18, 3.4, 2.8, 3.4), up = door(B, -7, 1.2, -32, 0); for (const x of [-6, 6]) for (const z of [-7, -14, -21]) col(B, x, z); box(B, -12, 0, -32, 12, 1.2, -28, { shade: 0.55, prop: true }); for (let k = 0; k < 5; k++) box(B, -9, 0, -28 + k * 0.36, -5, 1.0 - k * 0.2, -27.64 + k * 0.36, { shade: 0.55 }); lamp(B, 0, -6, 3, 3, 9); lamp(B, 6.5, -25, 2, 2, 9); box(B, 8, 0, -4, 9, 1, -3, { prop: true }); box(B, 8.2, 1, -3.8, 8.8, 1.6, -3.2, { prop: true }); room(B); join(up, east);
  join(b, door(C, 0, 0, 0, 1)); const big = hut(C, 0, -32, 17, 14, 17); for (const x of [-14.5, 14.5]) for (const z of [-10, -24, -38, -50]) col(C, x, z, 2); lamp(C, 0, -10, 5, 5, 14); lamp(C, -15, -44, 3, 3, 12); room(C); join(big, west);
  join(t1, door(L, 0, 0, 20, 1, 1.4, 2.3)); join(t2, door(L, 0, 0, -20, 0, 1.4, 2.3)); for (const z of [16, 9, -5, -12, -18]) lamp(L, 0, z, 0.5, 1.4, 5); box(L, 0.75, 0, 1.6, 1.2, 0.45, 2.4, { prop: true }); box(L, -1.2, 0, -9, -0.9, 1.9, -8.2, { prop: true }); room(L);
  join(u1, door(E, 0, 0, 1.25, 1, 1.4, 2.3)); join(u2, door(E, 0, 0, -1.25, 0, 1.4, 2.3)); lamp(E, 0, 0, 0.6, 0.6, 7); room(E);
  join(door(F, 0, 0, -24, 0, 2.6, 2.8), door(F, 0, 0, 0, 1, 2.6, 2.8)); join(back, door(F, 1.3, 0, -12, -0.5)); lamp(F, 0, -4, 0.5, 1.4, 5); lamp(F, 0, -14, 0.5, 1.4, 5); box(F, -1.3, 0, -19.5, -0.95, 0.9, -18.5, { prop: true }); room(F);
}

// Through a door: a point or a direction in one room, as seen from the other.
export const turnOf = (d) => doors[d.to].yaw - d.yaw + PI;
export function through(d, p, dir = false) { const o = doors[d.to], t = turnOf(d), c = cos(t), s = sin(t), [x, y, z] = dir ? p : [p[0] - d.p[0], p[1] - d.p[1], p[2] - d.p[2]], q = [x * c + z * s, y, -x * s + z * c]; return dir ? q : [q[0] + o.p[0], q[1] + o.p[1], q[2] + o.p[2]]; }
// Where the way from a to b goes through door d, 0 to 1, or -1. Only from the front.
export function crossing(d, a, b) { const f = (p) => (p[0] - d.p[0]) * d.n[0] + (p[2] - d.p[2]) * d.n[2], u = f(a), v = f(b); if (u < 0 || v >= 0) return -1; const t = u / (u - v), x = a[0] + (b[0] - a[0]) * t - d.p[0], y = a[1] + (b[1] - a[1]) * t - d.p[1], z = a[2] + (b[2] - a[2]) * t - d.p[2]; return abs(x * d.n[2] - z * d.n[0]) <= d.w / 2 && y >= 0 && y <= d.h ? t : -1; }
for (const s of spaces) s.doors = doors.filter((d) => d.s === s.id);

// The nearest thing along a line, inside one room: { t, b, k: axis, door }.
export function ray(s, o, d, far = 500) {
  const F = (s.flat ??= Float64Array.from(s.boxes.flatMap((b) => [...b.min, ...b.max]))), [ox, oy, oz] = o, ix = 1 / (d[0] || 1e-12), iy = 1 / (d[1] || 1e-12), iz = 1 / (d[2] || 1e-12); let best = null, T = far, B = -1, K = -1;
  for (let i = 0, n = F.length; i < n; i += 6) {
    let t0 = 1e-4, t1 = T, k = -1, a = (F[i] - ox) * ix, c = (F[i + 3] - ox) * ix; if (a > c) { const q = a; a = c; c = q; } if (a > t0) { t0 = a; k = 0; } if (c < t1) t1 = c; if (t0 > t1) continue;
    a = (F[i + 1] - oy) * iy; c = (F[i + 4] - oy) * iy; if (a > c) { const q = a; a = c; c = q; } if (a > t0) { t0 = a; k = 1; } if (c < t1) t1 = c; if (t0 > t1) continue;
    a = (F[i + 2] - oz) * iz; c = (F[i + 5] - oz) * iz; if (a > c) { const q = a; a = c; c = q; } if (a > t0) { t0 = a; k = 2; } if (c < t1) t1 = c; if (k >= 0 && t0 <= t1) { T = t0; B = i / 6; K = k; }
  } if (B >= 0) best = { t: T, b: s.boxes[B], k: K };
  for (const q of s.doors) { const v = d[0] * q.n[0] + d[2] * q.n[2]; if (v > -1e-6) continue; const t = ((q.p[0] - o[0]) * q.n[0] + (q.p[2] - o[2]) * q.n[2]) / v; if (t < 0 || t > T + 0.02) continue; const x = o[0] + d[0] * t - q.p[0], y = o[1] + d[1] * t - q.p[1], z = o[2] + d[2] * t - q.p[2]; if (abs(x * q.n[2] - z * q.n[0]) > q.w / 2 || y < 0 || y > q.h) continue; T = t; best = { t, door: q }; } return best;
}
// How far one can see that way, doors and all.
export function sight(s, o, d, far = 200) { let gone = 0; for (let k = 0; k < 6; k++) { const h = ray(s, o, d); if (!h) return far; gone += h.t; if (!h.door || gone > far) return min(far, gone); o = through(h.door, o.map((v, i) => v + d[i] * h.t)); d = through(h.door, d, true); s = spaces[doors[h.door.to].s]; o = o.map((v, i) => v + d[i] * 0.002); } return min(far, gone); }

// Straight back from her eye, through whatever door she came in by: where a camera ends up, and how far it got.
export function retreat(s, o, d, far) { let gone = 0, turn = 0; for (let k = 0; ; k++) { const h = ray(s, o, d, far - gone + 0.3), t = h ? (h.door && k < 4 ? h.t : Math.max(0, h.t - 0.25)) : far - gone; if (!h?.door || k > 3 || gone + t >= far) { const u = Math.min(t, far - gone); return { room: s.id, p: o.map((v, i) => v + d[i] * u), turn, gone: gone + u }; } gone += t; turn += turnOf(h.door); o = through(h.door, o.map((v, i) => v + d[i] * t)); d = through(h.door, d, true); s = spaces[doors[h.door.to].s]; } }

// The faces one can see, each with its own patch in the picture that holds the light.
export const faces = [], ATLAS = [1024, 1024];
for (const s of spaces) for (const b of s.boxes) for (let k = 0; k < 3; k++) for (const sign of [-1, 1]) {
  const at = sign > 0 ? b.max[k] : b.min[k]; if (at + sign * 0.02 < s.lo[k] - 0.35 || at + sign * 0.02 > s.hi[k] + 0.35) continue; const u = (k + 1) % 3, v = (k + 2) % 3, clip = (i) => [max(b.min[i], s.lo[i] - W), min(b.max[i], s.hi[i] + W)], [u0, u1] = clip(u), [v0, v1] = clip(v); if (u1 - u0 < 0.01 || v1 - v0 < 0.01) continue;
  const big = max(u1 - u0, v1 - v0), size = big > 14 ? 0.5 : big > 4 ? 0.3 : 0.16, nu = max(2, ceil((u1 - u0) / size) + 1), nv = max(2, ceil((v1 - v0) / size) + 1); faces.push({ s: s.id, b, k, sign, at, u, v, u0, u1, v0, v1, nu, nv });
}
{ let x = 1, y = 1, row = 0; for (const f of [...faces].sort((a, b) => b.nv - a.nv || b.nu - a.nu)) { if (x + f.nu + 1 > ATLAS[0]) { x = 1; y += row + 1; row = 0; } f.x = x; f.y = y; x += f.nu + 1; row = max(row, f.nv); } ATLAS[1] = 2 ** ceil(Math.log2(y + row + 1)); }
// Changes whenever a room does, so that light worked out for other rooms is never used.
export const KEY = (() => { let h = 7; for (const c of JSON.stringify([ATLAS, faces.map((f) => [f.s, f.x, f.y, f.nu, f.nv, f.at, f.u0, f.v0, f.b.shade, f.b.lamp]), doors.map((d) => [d.s, d.p, d.yaw, d.w, d.h, d.to]), spaces.map((s) => [s.tint, s.lo, s.hi])])) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0; return h >>> 0; })();
