// Cutting convex solids. A solid is a list of faces {n, d, pts, raw}: outward normal, distance, corners in a row, and whether it is a cut
// (raw) or part of the old surface. `cut` keeps what lies behind a plane and closes the hole; `shards` cuts a solid into the cells of a
// Voronoi diagram, one plane between every two points that are close enough to matter.
const EPS = 1e-5;
export const block = (lo, hi) => {
  const p = (x, y, z) => [x ? hi[0] : lo[0], y ? hi[1] : lo[1], z ? hi[2] : lo[2]], f = (n, d, ...c) => ({ n, d, raw: 0, pts: c.map((k) => p(...k)) });
  return [f([-1, 0, 0], -lo[0], [0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]), f([1, 0, 0], hi[0], [1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]), f([0, -1, 0], -lo[1], [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]), f([0, 1, 0], hi[1], [0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]), f([0, 0, -1], -lo[2], [1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]), f([0, 0, 1], hi[2], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1])];
};

export function cut(faces, n, d) {
  let hit = false; const out = [], rim = [];
  for (const f of faces) {
    const s = f.pts.map((p) => n[0] * p[0] + n[1] * p[1] + n[2] * p[2] - d), over = s.some((x) => x > EPS), under = s.some((x) => x < -EPS);
    if (!over) { out.push(f); f.pts.forEach((p, i) => { if (s[i] > -EPS) rim.push(p); }); continue; } hit = true; if (!under) continue;
    const pts = []; for (let i = 0; i < s.length; i++) { const j = (i + 1) % s.length, a = f.pts[i], b = f.pts[j]; if (s[i] <= EPS) { pts.push(a); if (s[i] > -EPS) rim.push(a); } if ((s[i] > EPS && s[j] < -EPS) || (s[i] < -EPS && s[j] > EPS)) { const t = s[i] / (s[i] - s[j]), q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; pts.push(q); rim.push(q); } }
    if (pts.length > 2) out.push({ ...f, pts });
  }
  if (!hit) return faces; if (!out.length) return null; const ring = []; for (const p of rim) if (!ring.some((q) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) < 4 * EPS)) ring.push(p); if (ring.length < 3) return out;
  const c = [0, 1, 2].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length), u = Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [0, -n[2], n[1]], l = Math.hypot(...u); u.forEach((x, k) => (u[k] = x / l)); const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const turn = (p) => { const a = p[0] - c[0], b = p[1] - c[1], e = p[2] - c[2]; return Math.atan2(a * v[0] + b * v[1] + e * v[2], a * u[0] + b * u[1] + e * u[2]); }; ring.sort((a, b) => turn(a) - turn(b)); out.push({ n: [...n], d, raw: 1, pts: ring }); return out;
}

// Middle, volume and extent, or null for a splinter not worth keeping.
export function measure(faces) {
  const o = faces[0]?.pts[0]; if (!o || faces.length < 4) return null; let v = 0; const c = [0, 0, 0], min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const f of faces) { const a = f.pts[0]; for (const p of f.pts) for (let k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; } for (let i = 1; i < f.pts.length - 1; i++) { const b = f.pts[i], e = f.pts[i + 1], A = [a[0] - o[0], a[1] - o[1], a[2] - o[2]], B = [b[0] - o[0], b[1] - o[1], b[2] - o[2]], C = [e[0] - o[0], e[1] - o[1], e[2] - o[2]], w = (A[0] * (B[1] * C[2] - B[2] * C[1]) + A[1] * (B[2] * C[0] - B[0] * C[2]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6; v += w; for (let k = 0; k < 3; k++) c[k] += (w * (A[k] + B[k] + C[k])) / 4; } }
  return v < 2e-6 ? null : { c: c.map((x, k) => o[k] + x / v), v, min, max };
}

export function shards(faces, sites) {
  const out = []; for (let i = 0; i < sites.length; i++) {
    const a = sites[i], near = []; for (let j = 0; j < sites.length; j++) if (j !== i) { const b = sites[j], q = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2; if (q > 1e-8) near.push([q, b]); } near.sort((x, y) => x[0] - y[0]); let cell = faces;
    for (const [q, b] of near) { let far = 0; for (const f of cell) for (const p of f.pts) far = Math.max(far, (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2 + (p[2] - a[2]) ** 2); if (q > 4 * far) break; const l = Math.sqrt(q), n = [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; cell = cut(cell, n, (n[0] * (a[0] + b[0]) + n[1] * (a[1] + b[1]) + n[2] * (a[2] + b[2])) / 2); if (!cell) break; }
    const m = cell && measure(cell); if (m) out.push({ faces: cell, ...m });
  } return out;
}

// Do two cells share a piece of the same cut?
export function touching(a, b) {
  for (let k = 0; k < 3; k++) if (a.min[k] > b.max[k] + 1e-3 || b.min[k] > a.max[k] + 1e-3) return false;
  for (const f of a.faces) for (const g of b.faces) { if (Math.abs(f.d + g.d) > 1e-3 || f.n[0] * g.n[0] + f.n[1] * g.n[1] + f.n[2] * g.n[2] > -0.9999) continue; let ok = true; for (let k = 0; k < 3 && ok; k++) { let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of f.pts) { a0 = Math.min(a0, p[k]); a1 = Math.max(a1, p[k]); } for (const p of g.pts) { b0 = Math.min(b0, p[k]); b1 = Math.max(b1, p[k]); } if (a0 > b1 + 1e-4 || b0 > a1 + 1e-4) ok = false; } if (ok) return true; } return false;
}
