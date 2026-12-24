// Works out the light in the rooms: every point gathers from the lamps, off the walls and through the doors.
// tools/bake_rooms.mjs does it once and keeps the result. After a change to a room the page does it again on a thread of its own, and sends
// what it has several times, so the rooms are lit at once and only get smoother.
import { spaces, doors, faces, ATLAS, ray, through } from './world.js';
const [AW, AH] = ATLAS, n = AW * AH, sum = new Float32Array(n * 3), dead = new Uint8Array(n); let seed = 88172645; export const start = (s) => { seed = (88172645 ^ Math.imul(s + 1, 0x9e3779b9)) | 1; }; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
const lamps = spaces.map((s) => s.boxes.filter((b) => b.lamp)), inside = (s, p) => s.boxes.some((b) => p[0] > b.min[0] && p[0] < b.max[0] && p[1] > b.min[1] && p[1] < b.max[1] && p[2] > b.min[2] && p[2] < b.max[2]);
const direct = (s, p, nrm, out, w) => {
  const l = lamps[s.id]; if (!l.length) return; const b = l[Math.floor(rnd() * l.length)], q = [b.min[0] + rnd() * (b.max[0] - b.min[0]), b.min[1], b.min[2] + rnd() * (b.max[2] - b.min[2])], d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], r = Math.hypot(...d); if (r < 0.03) return; d[0] /= r; d[1] /= r; d[2] /= r; const c = d[0] * nrm[0] + d[1] * nrm[1] + d[2] * nrm[2]; if (c <= 0 || d[1] <= 0) return;
  const h = ray(s, p, d, r - 0.01); if (h && h.b !== b) return; const e = (w * c * d[1] * (b.max[0] - b.min[0]) * (b.max[2] - b.min[2]) * l.length) / (r * r * Math.PI); for (let k = 0; k < 3; k++) out[k] += b.lamp[k] * e;
};
const texels = []; for (const f of faces) for (let j = 0; j < f.nv; j++) for (let i = 0; i < f.nu; i++) {
  const s = spaces[f.s], p = [0, 0, 0], inn = (a, b, t) => { const e = Math.min(0.03, (b - a) * 0.2); return a + e + (b - a - 2 * e) * t; }; p[f.k] = f.at + f.sign * 0.004; p[f.u] = inn(f.u0, f.u1, i / (f.nu - 1)); p[f.v] = inn(f.v0, f.v1, j / (f.nv - 1)); const at = f.x + i + AW * (f.y + j); if (inside(s, p)) dead[at] = 1; else texels.push({ s, p, f, at });
}
const nrm = [0, 0, 0], lit = [0, 0, 0];
function gather({ s, p, f, at }) {
  nrm[0] = nrm[1] = nrm[2] = 0; nrm[f.k] = f.sign; lit[0] = lit[1] = lit[2] = 0; direct(s, p, nrm, lit, 1); let room = s, o = p, N = nrm, w = 1, doorsGone = 0;
  for (let hop = 0; hop < 3; hop++) {
    const a = rnd() * 6.2832, z = Math.sqrt(1 - rnd() * 0.9999), r = Math.sqrt(1 - z * z), k = Math.abs(N[0]) > 0.5 ? 0 : Math.abs(N[1]) > 0.5 ? 1 : 2; let d = [0, 0, 0]; d[k] = N[k] * z; d[(k + 1) % 3] = r * Math.cos(a); d[(k + 2) % 3] = r * Math.sin(a); let h, passed = 0; for (; passed < 4; passed++) { h = ray(room, o, d); if (!h?.door) break; o = through(h.door, [o[0] + d[0] * h.t, o[1] + d[1] * h.t, o[2] + d[2] * h.t]); d = through(h.door, d, true); room = spaces[doors[h.door.to].s]; o = [o[0] + d[0] * 0.002, o[1], o[2] + d[2] * 0.002]; } if (!h || h.door) return; doorsGone += passed;
    if (h.b.lamp) { if (passed) for (let k = 0; k < 3; k++) lit[k] += w * h.b.lamp[k]; return; } N = [0, 0, 0]; N[h.k] = -Math.sign(d[h.k]); o = [o[0] + d[0] * h.t + N[0] * 0.004, o[1] + d[1] * h.t + N[1] * 0.004, o[2] + d[2] * h.t + N[2] * 0.004]; w *= h.b.shade; const got = [0, 0, 0]; direct(room, o, N, got, w); const most = Math.max(...got), cap = most > 1.5 ? 1.5 / most : 1; for (let k = 0; k < 3; k++) lit[k] += got[k] * cap * room.tint[k]; // a rare very bright one would leave a spot
  }
}
export const total = sum, once = () => { for (const x of texels) { gather(x); sum[x.at * 3] += lit[0]; sum[x.at * 3 + 1] += lit[1]; sum[x.at * 3 + 2] += lit[2]; } };
export function smooth(passes) {
  const out = new Float32Array(n * 4); for (const f of faces) {
    // a light smoothing inside the face, which also fills the points that lie inside something
    for (let j = 0; j < f.nv; j++) for (let i = 0; i < f.nu; i++) { let r = 0, g = 0, b = 0, w = 0; for (let e = 1; e < 6 && !w; e++) for (let y = -e; y <= e; y++) for (let x = -e; x <= e; x++) { const u = i + x, v = j + y; if (u < 0 || v < 0 || u >= f.nu || v >= f.nv) continue; const at = f.x + u + AW * (f.y + v); if (dead[at]) continue; const k = e > 1 ? 1 : (2 - Math.abs(x)) * (2 - Math.abs(y)) + (x || y ? 0 : 2); r += sum[at * 3] * k; g += sum[at * 3 + 1] * k; b += sum[at * 3 + 2] * k; w += k; } const o = (f.x + i + AW * (f.y + j)) * 4; if (w) { w *= passes; out[o] = r / w; out[o + 1] = g / w; out[o + 2] = b / w; } out[o + 3] = 1; }
  } return out;
}
if (typeof WorkerGlobalScope !== 'undefined') {
  const ALL = 260, tell = new Set([2, 6, 14, 30, 60, 120, 190, ALL]); let pass = 0;
  const go = () => { const t = performance.now(); while (performance.now() - t < 400 && pass < ALL) { once(); if (tell.has(++pass)) { const light = smooth(pass); postMessage({ passes: pass, light, last: pass === ALL }, [light.buffer]); } } if (pass < ALL) setTimeout(go); }; go();
}
