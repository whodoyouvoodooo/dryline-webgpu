// Small vector / quaternion library. Ported from orangeduck/Motion-Matching (MIT).
// vec3 = [x, y, z], quat = [w, x, y, z].

export const LN2 = 0.69314718056;
export const PI = Math.PI;

export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mulv = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (a) => Math.sqrt(dot(a, a));
export const normalize = (a, eps = 1e-8) => scale(a, 1 / (length(a) + eps));
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clampf = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
export const lerpf = (a, b, t) => a + (b - a) * t;

export const fastNegexp = (x) => 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);

export const qid = () => [1, 0, 0, 0];
export const qinv = (q) => [q[0], -q[1], -q[2], -q[3]];
export const qabs = (q) => (q[0] < 0 ? [-q[0], -q[1], -q[2], -q[3]] : q);
export const qnormalize = (q, eps = 1e-8) => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) + eps;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
export const qmul = (a, b) => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
export const qinvmul = (a, b) => qmul(qinv(a), b);
export const qmulinv = (a, b) => qmul(a, qinv(b));

export const qmulv = (q, v) => {
  const qv = [q[1], q[2], q[3]];
  const t = scale(cross(qv, v), 2);
  return add(add(v, scale(t, q[0])), cross(qv, t));
};
export const qinvmulv = (q, v) => qmulv(qinv(q), v);

export const qFromAngleAxis = (angle, axis) => {
  const c = Math.cos(angle / 2), s = Math.sin(angle / 2);
  return [c, s * axis[0], s * axis[1], s * axis[2]];
};

export const qExp = (v, eps = 1e-8) => {
  const halfangle = length(v);
  if (halfangle < eps) return qnormalize([1, v[0], v[1], v[2]]);
  const c = Math.cos(halfangle), s = Math.sin(halfangle) / halfangle;
  return [c, s * v[0], s * v[1], s * v[2]];
};
export const qLog = (q, eps = 1e-8) => {
  const l = Math.hypot(q[1], q[2], q[3]);
  if (l < eps) return [q[1], q[2], q[3]];
  const halfangle = Math.acos(clampf(q[0], -1, 1));
  return scale([q[1], q[2], q[3]], halfangle / l);
};
export const qFromScaledAngleAxis = (v) => qExp(scale(v, 0.5));
export const qToScaledAngleAxis = (q) => scale(qLog(q), 2);

export const qNlerpShortest = (a, b, t) => {
  if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) b = [-b[0], -b[1], -b[2], -b[3]];
  return qnormalize([
    lerpf(a[0], b[0], t), lerpf(a[1], b[1], t), lerpf(a[2], b[2], t), lerpf(a[3], b[3], t),
  ]);
};

export const qAngleBetween = (a, b) => {
  const d = qmulinv(a, b);
  return 2 * Math.acos(clampf(Math.abs(d[0]), 0, 1));
};

export const qToAngleAxis = (q) => {
  const s = qToScaledAngleAxis(q);
  const angle = length(s);
  return [angle, angle > 1e-8 ? scale(s, 1 / angle) : [0, 1, 0]];
};

// ---- Springs (https://theorangeduck.com/page/spring-roll-call) ----

export const halflifeToDamping = (halflife, eps = 1e-5) => (4 * LN2) / (halflife + eps);

export const dampAdjustment = (halflife, dt, eps = 1e-5) => 1 - fastNegexp((LN2 * dt) / (halflife + eps));

export function simpleSpringDamperQuat(state, goal, halflife, dt) {
  // state: { q, v }
  const y = halflifeToDamping(halflife) / 2;
  const j0 = qToScaledAngleAxis(qabs(qmul(state.q, qinv(goal))));
  const j1 = add(state.v, scale(j0, y));
  const eydt = fastNegexp(y * dt);
  state.q = qmul(qFromScaledAngleAxis(scale(add(j0, scale(j1, dt)), eydt)), goal);
  state.v = scale(sub(state.v, scale(j1, y * dt)), eydt);
}

export function simpleSpringDamperFloat(state, goal, halflife, dt) {
  const y = halflifeToDamping(halflife) / 2;
  const j0 = state.x - goal;
  const j1 = state.v + j0 * y;
  const eydt = fastNegexp(y * dt);
  state.x = eydt * (j0 + j1 * dt) + goal;
  state.v = eydt * (state.v - j1 * y * dt);
}

export function decaySpringVec(x, v, halflife, dt) {
  const y = halflifeToDamping(halflife) / 2;
  const j1 = add(v, scale(x, y));
  const eydt = fastNegexp(y * dt);
  return [scale(add(x, scale(j1, dt)), eydt), scale(sub(v, scale(j1, y * dt)), eydt)];
}

export function decaySpringQuat(x, v, halflife, dt) {
  const y = halflifeToDamping(halflife) / 2;
  const j0 = qToScaledAngleAxis(x);
  const j1 = add(v, scale(j0, y));
  const eydt = fastNegexp(y * dt);
  return [qFromScaledAngleAxis(scale(add(j0, scale(j1, dt)), eydt)), scale(sub(v, scale(j1, y * dt)), eydt)];
}
