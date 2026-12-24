// Echo, Kite, Rook and Vale: hit Echo (or any of them) and all four come for you. They call in what they see, split roles,
// flank, take cover, treat each other, lose you in smoke, fall for a decoy, and remember between drills how you play.
// Ported from game-45 (duel.js, hits.js, by @justdontcallmezesty with Savi).
import * as THREE from 'three/webgpu';
import { orderFor } from './orders.js';
import { react, balance, hobble } from './reflex.js';
import { Figures } from './figure.js';
import { Smoke } from './smoke.js';
import { clouds } from '../clouds.js';
import { say, away } from '../sound.js';
import { Grudge } from './grudge.js';
const HOMES = [[2.4, 0, -10], [-4, 0, -15], [9, 0, -22], [-11, 0, -29]], WALK = { low: 0, slide: 0, dive: 0, floorPose: 0, dip: 0, vy: 0 }, V = (...a) => new THREE.Vector3(...a);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), pos = (x, z, y = 1.45) => [x, y, z], angle = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), rnd = Math.random;
// What one round of each kind takes, and how hard it shoves.
const HURT = { pistol: [18, 6], smg: [17, 6], rifle: [21, 7], marksman: [52, 10], shotgun: [50, 10], lmg: [24, 8], launcher: [100, 14], fist: [34, 9], blade: [52, 8] }, NERVES = [1, 0.75, 1.3, 0.95];
const NEW = () => ({ bait: 1, smokes: 1, screen: 1, samples: 0, head: 0, near: 0, far: 0, fallen: 0, live: false, you: 100, clock: 0, stress: 0, hurt: 0, wait: 0, air: [], order: 0, lock: 0, rest: 0, silence: 0, leader: null, loss: 0, count: 0, subtitle: 0, brief: 4 });

export class Squad {
  static async load(body, guns, scene, range, fx) { return new Squad(await Figures.load(body, guns, scene), scene, range, fx); }
  constructor(figures, scene, range, fx) {
    Object.assign(this, { figures, range, fx, smoke: new Smoke(), eyes: [0, 1.6, 0], yaw: 0, orders: [], on: true }); this.boxes = range.boxes;
    this.units = ['ECHO', 'KITE', 'ROOK', 'VALE'].map((name, id) => ({ name, id, home: HOMES[id], buddy: id ^ 1, yaw: Math.PI, pitch: 0, parts: [], v: [0, 0, 0], walk: { ...WALK }, label: '', p: [...HOMES[id]] }));
    this.book = { closeRate: 0, longRate: 0, headRate: 0, lastLoss: 0, drills: 0, veteran: 0, history: 0 }; try { Object.assign(this.book, JSON.parse(localStorage.getItem('dryline-squad') || '{}')); } catch { /* a fresh start */ }
    this.grudge = new Grudge(this); this.reset();
  }
  reset() { for (const u of this.units) this.blood?.back(u); this.smoke.clear(); this.team = NEW(); this.orders = []; for (const u of this.units) Object.assign(u, { limp: null, reflex: null, doll: null, blow: null, hp: 100, rest: 0, hit: 0, fire: 0, p: [...u.home], v: [0, 0, 0], active: false, mind: null, role: 'PATROL', shock: 0, arm: 0, gaze: 0, glance: 0, look: 1 + u.id * 0.7, noise: 0, trod: 0, seen: false, send: 0, walk: { ...WALK }, delay: 1.35, patrol: u.id * 2.1, kit: true, aid: null, medic: null, patch: 0, blocked: 0, rescue: 0, treated: false, yaw: Math.PI, pitch: 0 }); }
  get live() { return this.team.live; }

  // Rays. Boxes and plates stop them, smoke only hides.
  #open(a, b) { const d = V(...b).sub(V(...a)), l = d.length(); return l < 0.01 || !this.range.cast(V(...a), d.divideScalar(l), l); }
  hides(a, b) { return this.smoke.hides(a, b); }
  get bodies() { return this.on ? this.units.filter((u) => !u.rest).map((u) => [u.p[0], u.p[1] + 1, u.p[2]]) : []; }
  clear(a, b) { return !this.hides(a, b) && this.#open(a, b); }
  #free = (x, z) => {
    if (Math.abs(x) > 18.5 || z > 9.8 || z < -55.4) return false;
    for (const b of this.boxes) if (b.max[1] > 0.12 && b.min[1] < 1.87 && x > b.min[0] - 0.36 && x < b.max[0] + 0.36 && z > b.min[2] - 0.36 && z < b.max[2] + 0.36) return false;
    for (const { mesh: { position: p, scale: s } } of this.range.plates) if (Math.abs(z - p.z) < 0.52 && Math.abs(x - p.x) < s.x * 0.5 + 0.38) return false; return true;
  };
  // Nobody walks into you: closer than an arm they are eased back, unless there is a wall behind them.
  #apart(u, dt) { const x = u.p[0] - this.eyes[0], z = u.p[2] - this.eyes[2], d = Math.hypot(x, z), near = 0.62; if (d >= near || u.reflex?.fall) return; const s = Math.min(near - d, dt * 7), k = d > 0.02 ? 1 / d : 0, a = u.p[0] + (k ? x * k : 0) * s, b = u.p[2] + (k ? z * k : -1) * s; if (this.#free(a, b)) { u.p[0] = a; u.p[2] = b; } }
  // Somebody so close that a ray from the eyes starts inside them.
  touching(r, o, d) { if (this.team.rest || !this.on || !r?.ready || r.rest || !r.hp || Math.hypot(r.p[0] - o.x, r.p[2] - o.z) > 0.8) return null; const c = r.parts.find((q) => q[5] === 'Spine2') ?? r.parts[0]; return c ? { agent: r, t: 0.3, head: false, part: c[5], dir: d.clone(), p: new THREE.Vector3(c[0], c[1], c[2]) } : null; }
  // The first of them along a ray: which, where and what part.
  contact(o, d, far = 150) {
    if (this.team.rest || !this.on) return null; let best = null;
    for (const r of this.units) { if (!r.ready || r.rest) continue; for (const [x, y, z, radius, head, part] of r.parts) { const a = x - o.x, b = y - o.y, c = z - o.z, s = a * d.x + b * d.y + c * d.z, q = radius * radius - a * a - b * b - c * c + s * s; if (q < 0) continue; const t = s - Math.sqrt(q); if (t < 0 || t >= far) continue; far = t; best = { agent: r, t, head, part, dir: d.clone(), p: o.clone().addScaledVector(d, t) }; } } return best;
  }

  // The player hits one of them. kind: the class of gun, or fist.
  // `force`: what is left of it after going through something.
  tag(h, kind, force = 1) {
    const r = h.agent, t = this.team, [hurt, power] = (HURT[kind] ?? HURT.rifle).map((x, i) => x * force * (i ? 1 : this.grudge.thick(r, kind))); t.samples++; if (h.head) t.head++; const far = dist(this.eyes, r.p); if (far < 7) t.near++; if (far > 16) t.far++;
    if (!t.live) { t.live = true; t.first = [...this.eyes]; t.counter = this.#doctrine(); this.#call(r, { WIDE: 'Long shots again. Split wide.', SPACE: 'Watch the rush. Give ground.', LOW: 'Keep low. Change levels.', STANDARD: 'Contact. Sending position.' }[t.counter]); }
    this.#alert(r, this.eyes); if (r.hp === 100) { r.delay = 1.35; r.mind = null; } if (r.mind) { r.mind.pressure += 1; r.mind.plan = 0; }
    r.hit = 0.17; if (/Arm|Hand/.test(h.part)) r.arm = Math.min(1, r.arm + 0.5); r.hp = Math.max(0, Math.round(r.hp - hurt * (h.head ? 2 : 1))); this.#thud(false, h.head); this.fx.thump(h.p, h.dir); this.blood?.hit(h, kind, force, !r.hp); r.blow = { part: h.part, at: h.p.clone(), dir: h.dir.clone(), power, v: [...r.v] }; react(r, r.blow); { const line = this.grudge.hit(r, kind, hurt, h.head); if (line) this.#call(r, line); } if (!r.hp) this.#down(r); this.struck?.(h, kind, r);
  }
  #thud(self, head) { const now = performance.now(); if (!self && now - (this.thudAt ?? 0) < 35) return; if (!self) this.thudAt = now; say('vest', self ? 0.73 : 0.56, (self ? 0.81 : head ? 1.24 : 1) + 0.11 * (rnd() - 0.5)); }
  #ear(name, p, gain, rate) { const x = p[0] - this.eyes[0], z = p[2] - this.eyes[2], d = Math.hypot(x, z) || 1; away(name, d, (x * Math.cos(this.yaw) - z * Math.sin(this.yaw)) / d, gain, rate, this.range.veil(V(p[0], Math.max(p[1], 0.9), p[2]), V(...this.eyes))); }
  // For the box that marks weapons: the rifle each of them holds, or has dropped.
  weapons() { return this.on ? this.units.flatMap((u, i) => { const f = this.figures[i], g = f.gun?.geometry; if (!f.group.visible || !g) return []; if (!g.boundingBox) g.computeBoundingBox(); return [{ id: 'squad' + i, kind: u.hp ? 'Assault rifle' : 'Assault rifle, dropped', name: 'M4A1', matrix: f.gun.matrix, box: g.boundingBox }]; }) : []; }
  get hurts() { return HURT; }
  speak(u, msg) { this.#call(u, msg); }
  #call(u, msg) { this.team.line = `${u.name}: ${msg}`; this.team.subtitle = 2.2; say('click', 0.18, 1.25); }
  #alert(u, p) { if (u.active || !u.hp) return; Object.assign(u, { active: true, role: 'CONTACT', report: [...p], delay: 1.35, yaw: Math.atan2(u.p[0] - p[0], u.p[2] - p[2]), send: 0.65 }); u.walk.low = 0; this.team.order = 0; }
  #down(u) {
    const t = this.team; t.fallen |= 1 << u.id; this.grudge.down(u); u.rest = 99; t.loss++; t.order = 0; u.v = [0, 0, 0]; u.walk.low = 1; u.mind = null; const friend = this.units[u.buddy]; if (friend.hp) { friend.shock = 5; this.#call(friend, `${u.name} down. Switching lanes.`); }
    for (const a of this.units) if (a.hp && !a.active && dist(a.p, u.p) < 18) this.#alert(a, this.eyes); if (!this.units.some((a) => a.hp)) this.#finish('Squad cleared');
  }
  #finish(msg) {
    const t = this.team, b = this.book; if (t.rest) return; t.rest = 2.8; t.end = msg; this.grudge.over(msg === 'Tagged out', this.last); if (msg === 'Squad cleared') this.praise?.('Outplayed all four'); else if (/lost/i.test(msg) && !t.screen) this.praise?.('Vanished in the smoke'); const k = b.drills ? 0.62 : 1, n = Math.max(1, t.samples);
    b.closeRate += (t.near / n - b.closeRate) * k; b.longRate += (t.far / n - b.longRate) * k; b.headRate += (t.head / n - b.headRate) * k; b.lastLoss = t.fallen; b.drills++; b.veteran = this.units.filter((a) => a.hp).sort((x, y) => y.hp - x.hp)[0]?.id ?? (b.veteran + 1) % 4; b.history = (b.history * 2 + t.loss) / 3; try { localStorage.setItem('dryline-squad', JSON.stringify(b)); } catch { /* private window */ }
  }
  #doctrine() { const b = this.book; return !b.drills ? 'STANDARD' : b.headRate > 0.45 ? 'LOW' : b.closeRate > 0.48 ? 'SPACE' : b.longRate > 0.48 ? 'WIDE' : 'STANDARD'; }

  // One treatment for each of them in a drill. Breaking it off heals nothing.
  #triage(dt) {
    const t = this.team, unit = this.units.filter((a) => a.active && a.hp && a.mind);
    for (const a of this.units) {
      a.blocked -= dt; if (!a.aid) continue; const b = a.aid; a.rescue -= dt; const close = dist(a.p, b.p) < 2.05, stop = !a.hp || !b.hp || a.hit > 0 || b.hit > 0 || a.rescue <= 0 || a.hp < 30; if (!stop && close) a.patch += dt; else a.patch = 0; if (!stop && a.patch < 1.6) continue;
      if (!stop) { b.hp = Math.min(85, b.hp + 26); a.kit = false; b.treated = true; this.#call(b, `Back up. Thanks, ${a.name}.`); } else if (a.hp && b.hp) this.#call(a, 'Too hot. Breaking off.'); b.medic = a.aid = null; a.patch = 0; b.blocked = 5; a.blocked = 4; t.order = 0; for (const u of [a, b]) if (u.mind) u.mind.plan = 0;
    }
    if (unit.length < 3 || unit.some((a) => a.aid || a.medic)) return;
    for (const b of unit) {
      if (b.hp > 45 || b.treated || b.hit > 0 || b.blocked > 0) continue; const cost = (a) => dist(a.p, b.p) + (a.buddy === b.id ? -5 : 0) + (a.role === 'COVER' ? 3 : 0), a = unit.filter((u) => u !== b && u.kit && u.blocked <= 0 && u.hp >= 55 && u.hit <= 0 && dist(u.p, b.p) < 14).sort((x, y) => cost(x) - cost(y))[0]; if (!a) continue;
      a.aid = b; b.medic = a; a.rescue = 7; a.patch = 0; t.order = 0; for (const u of [a, b]) Object.assign(u.mind, { cover: null, plan: 0, shots: 0 });
      if (t.smokes && b.seen && dist(b.p, b.mind.last) > 4) { t.smokes--; this.#screen(b.p); this.#call(a, `Smoke out. Going to ${b.name}.`); } else this.#call(a, `Going to ${b.name}. Cover me.`); break;
    }
  }
  #screen(p) { this.smoke.add(p); this.#ear('screen', p, 0.52); }

  // Radio, reserves, who leads, and what the four of them are trying to do.
  #coordinate(dt) {
    const t = this.team, all = this.units, book = this.book; t.clock += dt; for (const k of ['wait', 'order', 'lock', 'hurt']) t[k] -= dt; t.silence += dt; t.stress = Math.max(0, t.stress - dt * 0.085);
    for (const a of all) { a.shock -= dt; a.send -= dt; if (a.active && a.hp && a.seen && a.mind) { t.silence = 0; if (a.send <= 0) { t.air.push({ from: a, p: [...a.mind.last], at: t.clock, eta: t.clock + 0.52 + rnd() * 0.36 }); a.send = 1.35; } } }
    for (const f of t.air) { if (f.eta > t.clock || !f.from.hp) continue; t.intel = f; for (const a of all) { if (!a.hp || a === f.from) continue; if (!a.active) { if (dist(a.p, f.from.p) > 13 || a.id === 3 || t.clock < 1) continue; this.#alert(a, f.p); this.#call(a, 'Copy. Moving up.'); } else if (a.mind && a.mind.age > t.clock - f.at) Object.assign(a.mind, { trick: 0, last: [...f.p], age: t.clock - f.at, plan: 0 }); } }
    t.air = t.air.filter((f) => f.eta > t.clock && f.from.hp); const unit = all.filter((a) => a.hp && a.active), spare = all.filter((a) => a.hp && !a.active);
    if (spare.length && (!unit.length || (t.clock > 4 + spare.length * 1.3 && t.intel && t.stress < 0.64 && t.wait <= 0))) { const a = spare[0]; this.#alert(a, t.intel?.p || all.find((u) => !u.hp)?.p || t.first); t.wait = 4; this.#call(a, unit.length ? 'Reserve joining.' : 'Patrol missing. Checking in.'); unit.push(a); }
    if (t.silence > 12) return this.#finish('Contact lost'); this.#triage(dt); if (t.order > 0 || !unit.length) return; t.order = 1.65;
    const rank = (a) => (book.lastLoss & (1 << a.id) ? -12 : 0) + a.hp * 0.3 + (a.id === book.veteran ? 38 : 0) - a.shock * 3, lead = [...unit].sort((a, b) => rank(b) - rank(a))[0]; if (lead !== t.leader) { if (t.leader) this.#call(lead, 'Taking command.'); t.leader = lead; }
    const morale = unit.reduce((s, a) => s + a.hp / 100 - 0.08 * Math.max(0, a.shock) - 0.1 * (a.mind?.pressure || 0), 0) / unit.length + 0.07 * unit.length - 0.09 * t.loss, goal = t.silence > 1 ? 'SEARCH' : morale < 0.43 ? 'REGROUP' : orderFor(unit, t.stress);
    if (t.objective !== goal && t.clock > 1) this.#call(lead, { SEARCH: 'Lost visual. Split search.', REGROUP: 'Fall back in pairs.', HOLD: 'Hold your sectors.', ADVANCE: 'Cover the advance.' }[goal]); t.objective = goal; this.orders.push(goal); if (this.orders.length > 14) this.orders.shift();
    const pool = unit.filter((a) => !a.aid && !a.medic); let i = 0;
    for (const job of ['COVER', 'FLANK', 'POINT', 'WATCH']) {
      if (!pool.length) break; const score = (a) => { const m = a.mind, d = dist(a.p, m?.last || a.report); return a.hp * 0.12 - a.shock + (job === 'COVER' ? (a.seen ? 18 : 0) + (m?.ammo || 0) - (m?.reload > 0 ? 40 : 0) : job === 'FLANK' ? Math.abs(a.p[0]) * 0.8 : job === 'POINT' ? -d : d) + (a.role === job ? 4 : 0); };
      pool.sort((a, b) => score(b) - score(a)); const a = pool.shift(); a.role = book.lastLoss & (1 << a.buddy) && a.hp < 65 && job === 'POINT' ? 'SUPPORT' : job; a.lane = [0, a.p[0] < 0 ? -1 : 1, a.p[0] < 0 ? 1 : -1, 1.6][i++]; if (a.mind) a.mind.plan = 0;
    }
  }

  // The player's two tricks. Both work once a drill.
  throwSmoke() { const t = this.team; if (t.rest || (t.live && !t.screen)) return false; if (t.live) t.screen = 0; say('click'); return true; } // one in a drill, as many as you like before it
  throwDecoy() { const t = this.team; if (!t.live || t.rest || !t.bait) return false; t.bait = 0; const d = V(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), w = this.range.cast(V(...this.eyes), d, 14), l = Math.max(0.5, (w?.t ?? 14) - 0.55); t.lure = pos(this.eyes[0] + d.x * l, this.eyes[2] + d.z * l, 0.16); t.beat = 0.4; t.count = 3; say('click'); return true; }
  #lure(dt) {
    const t = this.team; if (!t.count || (t.beat -= dt) > 0) return; const p = t.lure; t.count--; t.beat = 0.84; this.#ear('rifle', p, 0.48); this.fx.foe(V(...p), V(0, 1, 0));
    const near = this.units.filter((a) => a.hp && a.active && !a.seen && a.mind?.lost > 0.2 && !a.aid && !a.medic && dist(a.p, p) < 26).sort((a, b) => dist(a.p, p) - dist(b.p, p)).slice(0, 2); for (const a of near) Object.assign(a.mind, { last: pos(p[0], p[2]), age: 0, plan: 0, trick: 3.2, cover: null }); if (near.length && !t.fooled) { t.fooled = true; this.#call(near[0], 'Shots over there. Checking it out.'); }
  }
  // Every shot is heard. From behind cover that gives a rough direction, not a target.
  // A round going past close by: they duck, hesitate and shoot worse, some of them more than others.
  passed(o, d, far) {
    if (!this.on || this.team.rest) return; for (const r of this.units) { const m = r.mind; if (!m || !r.active || !r.hp) continue; const x = r.p[0] - o.x, y = 1.25 - 0.45 * r.walk.low - o.y, z = r.p[2] - o.z, s = x * d.x + y * d.y + z * d.z; if (s < 1 || s > far + 1) continue;
      const gap = Math.sqrt(Math.max(0, x * x + y * y + z * z - s * s)); if (gap > 1.4) continue; m.pressure = Math.min(3, m.pressure + (0.75 - 0.35 * gap) * NERVES[r.id]); if (m.shots === 0) r.delay = Math.max(r.delay, 0.3 * NERVES[r.id]); }
  }
  // Where the head turns: about, now and then, while nothing is going on; to a shot; and from side to side when they have lost you.
  #glance(r, dt) {
    const m = r.mind; r.noise -= dt; if ((r.look -= dt) < 0) { r.look = 1.6 + rnd() * 3.4; r.glance = rnd() < 0.35 ? 0 : (rnd() * 2 - 1) * 0.95; }
    const to = r.active ? (r.seen || !m ? 0 : 0.5 * Math.sin(this.team.clock * 1.9 + r.id * 2)) : r.noise > 0 ? clamp(angle(Math.atan2(r.p[0] - this.eyes[0], r.p[2] - this.eyes[2]) - r.yaw), -1.1, 1.1) : r.glance; r.gaze += (to - r.gaze) * (1 - Math.exp(-dt * (r.noise > 0 ? 9 : 4)));
  }
  // Their boots, so that somebody coming round the side can be heard.
  #tread(r, dt) { r.trod += Math.hypot(r.v[0], r.v[2]) * dt; if (r.trod < 1.25) return; r.trod = 0; const d = dist(r.p, this.eyes); if (d < 22) this.#ear('step', [r.p[0], 0.2, r.p[2]], 0.3 * (1 - 0.6 * r.walk.low), 0.88 + r.id * 0.05 + rnd() * 0.08); }
  heard(far = 25) { const o = this.eyes; for (const r of this.units) { if (!r.active) r.noise = 1.4 + rnd(); const m = r.mind; if (dist(r.p, o) >= far || !m || r.rest || !r.hp || !r.active) continue; if (m.lost > 0.2) Object.assign(m, { trick: 0, last: pos(o[0] + rnd() * 2 - 1, o[2] + rnd() * 2 - 1), plan: 0, age: 0 }); if (m.lost < 0.15) m.pressure += 0.22; } }

  // Where to go next, for a second or so.
  #choose(r, seen) {
    const t = this.team, m = r.mind, [x, , z] = r.p, to = m.last, d = dist(to, r.p) || 0.01, dx = (to[0] - x) / d, dz = (to[2] - z) / d, point = (f, s) => pos(x + dx * f - dz * s, z + dz * f + dx * s), go = (mode, goal) => { m.mode = mode; m.goal = goal; }; m.plan = 0.72 + rnd() * 0.48;
    if (r.aid || r.medic) { m.plan = 0.16; return go(r.aid ? 'ASSIST' : 'WAIT', r.aid ? [...r.aid.p] : [...r.p]); } if (!seen && m.trick > 0) return go('CHECK', point(Math.min(6, d), m.side * 0.85));
    if (m.cover && m.hide > 0) { go(dist(r.p, m.cover) < 0.48 ? 'HOLD' : 'BREAK', m.cover); m.plan = 0.18; return; } if (m.cover) { const c = m.cover; m.cover = null; m.side *= -1; go('PEEK', pos(c[0] - dz * m.side * 2.3, c[2] + dx * m.side * 2.3)); m.plan = 1.15; return; }
    if ((m.pressure > 1.45 || m.reload > 0 || m.bursts >= 2) && m.cool <= 0 && d > 4) {
      let best = 8.8; for (const { mesh: { position: a } } of this.range.plates) { const l = Math.hypot(a.x - to[0], a.z - to[2]) || 1, c = pos(a.x + ((a.x - to[0]) / l) * 1.12, a.z + ((a.z - to[2]) / l) * 1.12, 1.23), cost = dist(c, r.p); if (cost < best && !this.units.some((u) => u !== r && u.mind?.cover && dist(u.mind.cover, c) < 1.4) && this.#free(c[0], c[2]) && !this.#open(c, to)) { m.cover = c; best = cost; } }
      if (m.cover) { m.bursts = 0; m.hide = best / 3.4 + 1.35; m.plan = 0.16; m.cool = 6; return go('BREAK', m.cover); }
    }
    const hold = t.objective === 'HOLD'; if (!hold && r.role === 'SUPPORT') { const b = this.units[r.buddy]; if (b.hp && b.active && dist(b.p, r.p) > 4) return go('PUSH', pos(b.p[0] + m.side * 2.5, b.p[2] + 2)); }
    if (t.counter === 'SPACE' && seen && d < 10) { go('EVADE', point(-3.7, m.side * 2.5)); m.side *= -1; return; } if (!hold && t.counter === 'WIDE' && seen && d > 13 && r.role !== 'COVER') return go('PUSH', point(5, (r.lane || m.side) * 3.8)); if (t.objective === 'REGROUP' && r.role !== 'COVER') return go('BREAK', point(-3, (r.lane || 0) * 2));
    if (!seen && t.silence > 1) return go('SEARCH', point(Math.min(6, Math.max(0, d - 1.5)), (r.lane || m.side) * (this.smoke.list.length ? 4.8 : 3)));
    if (seen && d > 4) { const wide = this.book.history > 2 ? 1.45 : 1; if (r.role === 'COVER' || hold || r.role === 'WATCH') { go('STRAFE', point(d > 20 ? 3 : 0, m.side * 1.45)); m.side *= -1; return; } if (r.role === 'FLANK') return go('FLANK', point(d > 9 ? 4 : -1, (r.lane || 0) * 4 * wide)); if (r.role === 'POINT') return go('PUSH', point(d > 7 ? 4 : -1, (r.lane || 0) * 1.8)); }
    if (!seen) { go(m.age > 2 ? 'SEARCH' : 'FLANK', point(Math.min(6, d * 0.8), m.side * (d < 3 ? 3.5 : 2.4))); if (m.age > 2 && rnd() < 0.45) m.side *= -1; return; }
    if (rnd() < 0.58) m.side *= -1; m.mode = d < 5 ? 'EVADE' : d > 14 ? 'PUSH' : m.pressure > 1 ? 'DODGE' : 'STRAFE'; m.goal = point(d < 5 ? -3 : d > 14 ? 5 : rnd() * 2 - 1, m.side * (m.mode === 'DODGE' ? 4 : 2.7)); m.pressure *= 0.48;
  }
  #steer(r, dt) {
    const m = r.mind, [x, , z] = r.p, g = m.goal, l = dist(g, r.p), a = Math.atan2(g[2] - z, g[0] - x), speed = Math.min(l * 5, m.mode === 'HOLD' ? 1.2 : m.mode === 'STRAFE' || m.mode === 'PEEK' ? 2.1 : 3.95); let vx = 0, vz = 0, best = -10;
    for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) { const h = a + k * 0.39 * m.side, u = Math.cos(h), v = Math.sin(h), score = 1 - 0.18 * Math.abs(k) + 0.11 * (u * r.v[0] + v * r.v[2]); if (score <= best || this.units.some((b) => b !== r && b.hp && dist(b.p, pos(x + u * 0.6, z + v * 0.6)) < 1.1)) continue; if ([Math.min(l, 0.22), l > 0.51 && 0.51, l > 0.84 && 0.84].some((s) => s !== false && !this.#free(x + s * u, z + s * v))) continue; vx = u * speed; vz = v * speed; best = score; if (!k && score > 1.2) break; }
    const f = 1 - Math.exp(-dt * 13); r.v[0] += (vx - r.v[0]) * f; r.v[2] += (vz - r.v[2]) * f; hobble(r, dt); for (const i of [0, 2]) { r.p[i] += dt * r.v[i]; if (!this.#free(r.p[0], r.p[2])) { r.p[i] -= dt * r.v[i]; r.v[i] = 0; } } if (l < 0.45 || best < -5) m.plan = Math.min(m.plan, 0.12);
  }

  #think(r, dt) {
    const t = this.team, eyes = this.eyes, [x, , z] = r.p, d = dist(r.p, eyes), head = pos(x, z, 1.58 - 0.45 * r.walk.low), who = (s) => (r.label = visible && d < 60 && d > 2.6 ? s : ''); for (const k of ['fire', 'hit']) r[k] = Math.max(0, r[k] - dt); r.walk.dip = r.hit * 3;
    const visible = !this.hides(head, eyes) && this.#open(head, eyes); who(!r.active ? r.name + (this.grudge.title(r) ? ` ${this.grudge.title(r)}` : '') + (r.id ? '' : ': hit to engage') : `${t.leader === r ? '★ ' : ''}${r.name} ${r.hp}, ${r.role.toLowerCase()}`);
    if (!r.active) { if (visible) { r.yaw += clamp(angle(Math.atan2(x - eyes[0], z - eyes[2]) - r.yaw), -3.2 * dt, 3.2 * dt); r.pitch = Math.atan2(eyes[1] - 1.5, d); } return; }
    const m = (r.mind ??= { last: [...r.report], vx: 0, vz: 0, age: 0, lost: 0, side: rnd() < 0.5 ? -1 : 1, plan: 0, hide: 0, cool: 0, pressure: 0, bursts: 0, reload: 0, ammo: 15, shots: 0, focus: 0, trick: 0 }), seen = visible && (d < 4 || Math.abs(angle(Math.atan2(x - eyes[0], z - eyes[2]) - r.yaw)) < 1.42);
    for (const k of ['plan', 'cool', 'hide', 'reload']) m[k] -= dt; r.seen = seen; m.trick = seen ? 0 : Math.max(0, m.trick - dt); m.pressure = Math.max(0, m.pressure - dt * 0.48); r.delay -= dt;
    if (seen) { const w = 1 - Math.exp(-dt * 7); for (const [i, k] of [[0, 'vx'], [2, 'vz']]) m[k] += w * ((m.lost > 0 ? 0 : clamp((eyes[i] - m.last[i]) / Math.max(dt, 0.001), -8, 8)) - m[k]); if (m.lost > 0.22) { m.plan = 0; r.delay = Math.max(0.35, r.delay); } m.last = [...eyes]; m.age = m.lost = 0; m.focus = Math.min(1, m.focus + dt * 0.75); } else { m.lost += dt; m.age += dt; m.focus = Math.max(0, m.focus - dt); m.shots = 0; }
    if (m.mode === 'BREAK' && dist(m.goal, r.p) < 0.42) m.plan = 0; if (m.plan <= 0) this.#choose(r, seen);
    if (balance(r, dt, this.boxes, this.#free)) { m.shots = 0; m.focus = 0; r.delay = Math.max(0.22, r.delay); const f = r.reflex; if (f) who(`${r.name} ${r.hp}, ${f.fall ? (f.time < 0.7 ? 'down' : 'getting up') : f.block ? 'bracing' : 'staggered'}`); return; }
    this.#steer(r, dt); const pinned = m.pressure > 1.5, low = pinned || !!r.medic || (!!r.aid && dist(r.p, r.aid.p) < 2.05) || (t.counter === 'LOW' && Math.sin(t.clock * 3 + r.id * 2) > 0) || m.mode === 'HOLD' || m.reload > 0 || (m.mode === 'PEEK' && m.plan > 0.55); r.walk.low += (Number(low) - r.walk.low) * (1 - Math.exp(-10 * dt));
    const to = m.last, turn = angle(Math.atan2(x - to[0], z - to[2]) - r.yaw); r.yaw += clamp(turn, -5 * dt, 5 * dt); r.pitch = Math.atan2(to[1] - head[1], dist(r.p, to)) - (m.reload > 0 ? 0.45 : 0);
    if (r.aid || r.medic) { who(`${r.name}, ${r.medic ? 'wounded' : r.patch ? `treating, ${Math.floor((r.patch / 1.6) * 100)}%` : `to ${r.aid.name}`}`); r.pitch = -0.46; return; } if (m.reload > 0) { who(`${r.name}, reloading`); return; } if (pinned) who(`${r.name}, pinned down`);
    if (!seen || Math.abs(turn) > 0.13 || !r.muzzle || !this.#open(r.muzzle, eyes) || m.mode === 'BREAK' || m.mode === 'HOLD') return; if (!m.shots && r.delay < 0.28) { who(`${r.name}, aiming`); r.aiming = 0.1; } if (r.delay > 0 || t.rest || (!m.shots && t.lock > 0)) return;
    if (this.units.some((a) => { if (a === r || !a.hp) return false; const u = dist(a.p, r.p); return u < d && u + dist(a.p, eyes) - d < 0.08; })) return; // never through a friend
    if (!m.shots) { Object.assign(m, { shots: 2 + Math.floor(rnd() * 3), anchor: [...eyes], lead: [m.vx, 0, m.vz], elapsed: 0 }); m.bursts++; t.lock = 0.91 + t.stress * 1.9; }
    const a = r.muzzle, b = m.anchor.map((v, i) => v + m.lead[i] * m.elapsed * 0.84), spread = (0.17 + 0.013 * d + 0.25 * (1 - m.focus) + 0.055 * Math.hypot(...r.v) + r.hit * 2 + 0.13 * Math.min(2, m.pressure) + 0.22 * r.arm) * this.grudge.aim(r), th = rnd() * 6.283, rad = spread * Math.sqrt(rnd()); b[0] += Math.cos(th) * rad * Math.cos(r.yaw); b[2] -= Math.cos(th) * rad * Math.sin(r.yaw); b[1] += Math.sin(th) * rad - 0.2;
    const hit = Math.hypot(b[0] - eyes[0], b[2] - eyes[2]) < 0.26 && Math.abs(b[1] - eyes[1] + 0.2) < 0.34; if (!this.#open(a, b)) { r.delay = 0.2; m.shots = 0; return; }
    r.fire = 0.14; m.shots--; m.ammo--; r.delay = 0.18; m.elapsed += r.delay; if (!m.shots) { r.delay = 1.1 + rnd() * 0.8; m.plan = 0; } if (!m.ammo) { Object.assign(m, { reload: 2.35, ammo: 15, shots: 0, plan: 0 }); r.delay = 2.65; say('click', 0.25); }
    const from = V(...a), way = V(...b).sub(from), len = way.length(); way.divideScalar(len); clouds.pierce(from, way, 0.36); this.fx.trail(from, hit ? V(...b) : from.clone().addScaledVector(way, len + 6)); this.fx.foe(from, way); this.through?.(from, way, hit ? len : 60); this.#ear('rifle', a, 0.52, 0.96 + rnd() * 0.08);
    if (!hit) { const h = this.range.cast(from, way, 150); if (h) { this.fx.spray(h); this.breaks?.(h, way); } const e = V(...eyes).sub(from), s = e.dot(way), gap = Math.sqrt(Math.max(0, e.lengthSq() - s * s)); if (s > 0 && gap < 1.2 && (!h || h.t > s)) this.close?.(from.clone().addScaledVector(way, s), gap); } else { t.hurt = 0.38; t.stress = Math.min(1, t.stress + 0.145); this.last = r; t.you = Math.max(0, t.you - (this.toll?.(4, r) ?? 4)); this.#thud(true); if (!t.you) this.#finish('Tagged out'); }
  }

  // `pause`: studio or a menu is open. Returns how deep in smoke the player stands.
  step(dt, eyes, yaw, pause, camera) {
    this.eyes = [eyes.x, eyes.y, eyes.z]; this.yaw = yaw; const t = this.team; for (const u of this.units) u.label = ''; if (pause || !this.on) return 0;
    this.#lure(dt); t.subtitle -= dt; const thick = this.smoke.step(dt, this.eyes);
    if (t.rest) { t.rest -= dt; t.hurt -= dt; if (t.rest <= 0) { this.reset(); return 0; } } else if (t.live) this.#coordinate(dt);
    for (const u of this.units) { u.aiming = Math.max(0, (u.aiming || 0) - dt); if (!u.ready || !u.hp || t.rest) continue;
      if (!u.active && u.id) { u.patrol += dt; const x = u.home[0] + Math.sin(u.patrol * 0.52) * (this.#doctrine() === 'WIDE' ? 4.6 : 2.4); u.v[0] = 0; if (this.#free(x, u.p[2])) { const s = clamp(x - u.p[0], -dt * 1.5, dt * 1.5); u.v[0] = s / Math.max(dt, 0.001); u.p[0] += s; } } this.#think(u, dt); this.#apart(u, dt); this.#glance(u, dt); this.#tread(u, dt); }
    if (!t.live && t.brief > 0 && this.book.drills) { t.brief -= dt; t.briefing = `Next drill: ${this.units[this.book.veteran].name} leads, ${{ WIDE: 'wide patrols', SPACE: 'keeping distance', LOW: 'low profile', STANDARD: 'rotating lead' }[this.#doctrine()]}`; } return thick;
  }
  // The bodies. Far or idle ones move less often; one that is falling moves every frame.
  draw(dt, camera, show) {
    const f = 1 / Math.tan((camera.fov * Math.PI) / 360);
    this.units.forEach((r, i) => { const g = this.figures[i]; g.group.visible = show && this.on && !r.veiled; if (!g.group.visible || (r.doll?.dead && r.doll.age >= 3 && !r.hp)) return; g.wait += dt; const size = (0.85 * f) / Math.max(0.3, g.sphere.center.distanceTo(camera.position)); g.detail(size); if (!r.blow && !r.doll && r.ready && g.wait < (size > 0.3 ? 0 : r.active && r.hp ? 0.028 : 0.05)) return; g.pose(Math.min(g.wait, 0.1), r, this.boxes); g.wait = 0; });
  }
}
