// The view from above: the mouse points at where the gun looks, the picture leans that way, and markers at the edge say who is
// out there. Holding aim looks further ahead. The reticle opens with the real spread, carries the rounds left and the reload, and
// a cross shows where cover stops the shot. Shots and blasts push the picture. What hides behind cover: see sight.js. Ported from game-45 (overhead.js, by @justdontcallmezesty with Savi).
import * as THREE from 'three/webgpu';
const TILT = 0.51, C = Math.cos(TILT), S = Math.sin(TILT), LENS = 0.68, T = 2 * Math.tan(LENS / 2), lim = (x, m) => Math.max(-m, Math.min(m, x)), V = (...a) => new THREE.Vector3(...a);

const $hit = document.querySelector('#hit');

export class Overhead {
  constructor(el, range, squad, pad, input) { Object.assign(this, { el, range, squad, pad, input, on: false, turn: 0, px: 0, py: 0, high: 18, cx: 0, cz: 0, panX: 0, panZ: 0, span: 15 }); const make = (c) => { const d = document.createElement('div'); d.className = c; el.append(d); return d; }; this.ring = make('ring'); this.line = make('line'); this.dot = make('dot'); this.tags = [0, 1, 2, 3].map(() => make('tag')); this.threat = [0, 1, 2, 3].map(() => make('threat')); this.ghosts = [0, 1, 2, 3].map(() => make('ghost')); this.heard = [0, 1, 2, 3].map(() => make('heard')); this.aim = make('aim'); this.aim.innerHTML = '<u></u><i></i><i></i><i></i><i></i>'; this.stopped = make('stopped'); this.fall = make('fall'); Object.assign(this, { kx: 0, kz: 0, vx: 0, vz: 0, hp: [], fell: 9, mark: null }); }
  // A shot pushes the picture back along the barrel; it swings home within a fifth of a second.
  kick(yaw, k) { this.vx += Math.sin(yaw) * k * 9; this.vz += Math.cos(yaw) * k * 9; }
  clear() { $hit.style.left = $hit.style.top = ''; this.on = false; this.el.hidden = true; }
  #project(x, y, z) { const h = this.high + 1.6 - y, k = innerHeight / (T * Math.max(1, h * C + (this.cz - z) * S)); return [innerWidth / 2 + (x - this.cx) * k, innerHeight / 2 + ((z - this.cz) * C + h * S) * k]; }

  // The stick points roughly; whoever stands near that line and can be seen is what it meant. `help`: 0 to 1.
  #help(turn, p) {
    let best = 0.24, to = 0; if (this.help) for (const a of this.squad?.on ? this.squad.units : []) { if (!a.hp) continue; const x = a.p[0] - p[0], z = a.p[2] - p[2], l = Math.hypot(x, z), d = Math.atan2(-x, -z) - turn, off = Math.atan2(Math.sin(d), Math.cos(d)); if (l < 0.5 || l > 22 || Math.abs(off) >= best || this.squad.hides?.([p[0], 1.4, p[2]], [a.p[0], 1.2, a.p[2]])) continue; const from = new THREE.Vector3(p[0], p[1] + 1.4, p[2]), way = new THREE.Vector3(x / l, 0, z / l); if (this.range.cast(from, way, l)) continue; best = Math.abs(off); to = off; }
    return turn + to * 0.85 * (this.help || 0);
  }

  // Turns the player to whatever the mouse or right stick points at. Returns that heading.
  // `go`: the heading of someone sprinting, who looks where they run until they aim or fire.
  steer(dt, look, player, eyes, f, live, go = null) {
    const w = innerWidth, h = innerHeight, p = player.p, unit = h / T, wide = w / h, size = (14.6 + 1.9 * f.run - 1.65 * f.zoom) * (this.tune?.above ?? 1) * Math.max(1, Math.min(1.6, 0.84 / wide));
    if (!this.on) { Object.assign(this, { on: true, panX: 0, panZ: 0, span: size, turn: look.yaw, cx: p[0], cz: p[2] + (size * S) / T }); if (!this.input.at) this.input.at = [w / 2, h * 0.3]; } this.span += (size - this.span) * (1 - Math.exp(-dt * 4.5)); const span = this.span, high = (this.high = (span * C) / T);
    const [ox, oy] = this.#project(p[0], 1, p[2]), pad = this.pad; if (live) { if (pad.active) { if (Math.hypot(pad.rx, pad.ry) > 0.12) this.turn = this.#help(Math.atan2(-pad.rx, -pad.ry), p); const r = Math.min(w * 0.33, h * 0.32); this.px = ox - Math.sin(this.turn) * r; this.py = oy - Math.cos(this.turn) * r; } else [this.px, this.py] = this.input.at; }
    // A small correction near the middle never drags the whole picture.
    const dx = (this.px - w / 2) / w, dz = (this.py - h / 2) / h, gain = live ? Math.min(1, Math.max(0, (Math.hypot(dx, dz) - 0.08) / 0.34)) * (0.38 + 0.52 * f.zoom) : 0, ahead = 0.2 + 0.13 * f.zoom, W = span * wide, tx = lim(dx * W * gain, ahead * W), tz = lim(dz * span * gain, ahead * span), rate = Math.min(1 - Math.exp(-dt * 6.8), (dt * span * 0.69) / Math.max(0.01, Math.hypot(tx - this.panX, tz - this.panZ))); this.panX += (tx - this.panX) * rate; this.panZ += (tz - this.panZ) * rate;
    const track = (now, at, v, pan, size, lo, hi) => { const m = Math.min(size * 0.45, (hi - lo) / 2), more = 0.12 * f.zoom, want = at + pan + v * 0.085, edge = Math.min(hi - m, Math.max(lo + m, want)), to = at + lim(want - at + lim(edge - want, size * 0.16), size * (0.21 + more)); return at + lim(now + (to - now) * (1 - Math.exp(-dt * 15)) - at, size * (0.24 + more)); };
    this.cx = track(this.cx, p[0], player.v[0], this.panX, W, -20, 20); this.cz = track(this.cz - (high * S) / C, p[2], player.v[2], this.panZ, span, -57, 11) + (high * S) / C;
    const u = (this.px - w / 2) / unit, v = (this.py - h / 2) / unit, dy = C + v * S, dd = -S + v * C, far = (high + 0.25) / dy; let gx = this.cx - p[0] + u * far, gz = this.cz - p[2] + dd * far, ty = 1.35, near = Infinity;
    for (const a of this.squad?.units ?? []) if (a.hp && this.squad.on) for (const [x, y, z, r] of a.parts) { const t = (high + 1.6 - y) / dy, d = Math.hypot(x - this.cx - u * t, z - this.cz - dd * t); if (d < r + 0.11 && d < near) { near = d; gx = x - p[0]; gz = z - p[2]; ty = y; } }
    if (Math.hypot(gx, gz) > 0.24) this.turn = Math.atan2(-gx, -gz); this.far = Math.hypot(gx, gz);
    { const h2 = dt * 0.5; for (let i = 0; i < 2; i++) { this.vx += (-620 * this.kx - 38 * this.vx) * h2; this.vz += (-620 * this.kz - 38 * this.vz) * h2; this.kx += this.vx * h2; this.kz += this.vz * h2; } }
    if (go !== null) { const d = Math.atan2(Math.sin(go - look.yaw), Math.cos(go - look.yaw)); look.yaw += d * (1 - Math.exp(-dt * 15)); look.pitch = 0; return look.yaw; }
    look.yaw = this.turn; look.pitch = Math.max(-0.9, Math.min(0.8, Math.atan2(ty - eyes.y, Math.max(0.6, Math.hypot(gx, gz))))); return this.turn;
  }

  // Four ticks as far apart as the rounds would land, and round them what is left in the magazine.
  #reticle(armed, f, kit, knife) {
    const e = this.aim, k = innerHeight / (T * Math.max(1, this.high * C + (this.cz - (this.cz + (this.py / innerHeight - 0.5))) * S)), near = Math.max(1, this.far ?? 5), open = (kit.hip ?? 1) * (1 - (f.zoom ?? 0)) * (0.002 + 0.011 * (f.move ?? 0) + 0.014 * (f.spread ?? 0)), gap = Math.min(64, 7 + near * open * k * 1.6); e.hidden = $hit.hidden = false; if (!armed) { e.hidden = true; return; }
    const loading = f.load > 0, part = loading ? 1 - f.load / f.reloadTime : knife ? 0 : f.left / Math.max(1, kit[2]); Object.assign(e.style, { left: `${this.px}px`, top: `${this.py}px` }); e.style.setProperty('--gap', `${gap.toFixed(1)}px`); e.style.setProperty('--part', `${(part * 360).toFixed(0)}deg`); e.classList.toggle('low', !loading && !knife && part <= 0.25); e.classList.toggle('load', loading); $hit.style.left = `${this.px}px`; $hit.style.top = `${this.py}px`;
  }

  // Who is about to fire at the player, where someone was last seen, a step heard behind a wall, and who just went down.
  #signs(fx, fy, dt, p) {
    const put = (e, o) => Object.assign(e.style, o); this.fell += dt; if (this.fell < 0.5 && this.mark) { const [x, y] = this.#project(...this.mark), s = 22 + 70 * Math.sqrt(this.fell / 0.5); this.fall.hidden = false; put(this.fall, { left: `${x}px`, top: `${y}px`, width: `${s}px`, height: `${s}px`, opacity: 1 - this.fell / 0.5 }); } else this.fall.hidden = true;
    for (let i = 0; i < 4; i++) {
      const u = this.squad?.on ? this.squad.units[i] : null, t = this.threat[i], g = this.ghosts[i], h = this.heard[i]; if (u && this.hp[i] > 0 && !u.hp) { this.fell = 0; this.mark = [u.p[0], 0.9, u.p[2]]; this.kick(this.turn, 0.35); } this.hp[i] = u?.hp;
      const eyes = u?.hp && u.active && !u.veiled && (u.fire > 0 ? 1 : u.seen && u.delay < 0.6 ? 0.25 + 0.75 * (1 - Math.max(0, u.delay) / 0.6) : 0); t.hidden = !eyes; if (eyes) { const [x, y] = this.#project(u.p[0], 1.3, u.p[2]), a = Math.atan2(fy - y, fx - x), l = Math.max(0, Math.hypot(fx - x, fy - y) - 34); put(t, { left: `${x}px`, top: `${y}px`, width: `${l}px`, opacity: eyes * 0.8, transform: `rotate(${a}rad)` }); }
      g.hidden = !(u?.hp && u.trace); if (!g.hidden) { const [x, y] = this.#project(u.trace.p[0], 0.1, u.trace.p[1]); put(g, { left: `${x}px`, top: `${y}px`, opacity: 1 - u.trace.age / 6 }); g.textContent = '?'; }
      h.hidden = !(u?.hp && u.steps); if (!h.hidden) { const [x, y] = this.#project(u.steps.p[0], 0.1, u.steps.p[1]), s = 10 + 46 * (u.steps.age / 0.7); put(h, { left: `${x}px`, top: `${y}px`, width: `${s}px`, height: `${s * C}px`, opacity: 0.8 * (1 - u.steps.age / 0.7) }); }
    }
  }

  // Places the camera and draws the ring, the line of fire and the markers. `aim`: what a shot would do now.
  place(camera, player, eyes, aim, armed, { f = {}, kit = [], quake = 0, knife = false, dt = 0.016 } = {}) {
    const now = performance.now() * 0.001, q = 0.3 * quake ** 2, p = player.p; camera.position.set(this.cx + this.kx + q * Math.sin(now * 57), this.high + 1.6, this.cz + this.kz + q * Math.sin(now * 71 + 1)); camera.rotation.set(TILT - Math.PI / 2, 0, q * 0.02 * Math.sin(now * 49)); camera.fov = (LENS * 180) / Math.PI; camera.updateProjectionMatrix(); this.el.hidden = false;
    const put = (e, o) => Object.assign(e.style, o), [fx, fy] = this.#project(p[0], p[1] + 0.04, p[2]), r = Math.max(12, Math.min(31, (((innerHeight / T) * 0.43) * C) / this.high)); put(this.ring, { left: `${fx - r}px`, top: `${fy - r * C}px`, width: `${r * 2}px`, height: `${r * 2 * C}px` });
    this.#reticle(armed, f, kit, knife); const reach = armed && !knife && f.run < 0.5; this.line.hidden = this.dot.hidden = !reach; this.stopped.hidden = true; if (reach) { const d = V(-Math.sin(aim.yaw) * Math.cos(aim.pitch), Math.sin(aim.pitch), -Math.cos(aim.yaw) * Math.cos(aim.pitch)), wall = this.range.cast(eyes, d, 150), hit = this.squad?.contact(eyes, d, wall?.t ?? 150), end = eyes.clone().addScaledVector(d, hit?.t ?? wall?.t ?? 150), [ax, ay] = this.#project(...eyes), [bx, by] = this.#project(...end), color = hit ? '#ff7044' : wall?.plate ? '#64ffda' : '#ffda81'; put(this.line, { left: `${ax}px`, top: `${ay}px`, width: `${Math.hypot(bx - ax, by - ay)}px`, transform: `rotate(${Math.atan2(by - ay, bx - ax)}rad)`, background: `linear-gradient(90deg,transparent 15px,${color}bf 48px,${color}55)` }); put(this.dot, { left: `${bx - 3}px`, top: `${by - 3}px`, background: color }); this.aim.classList.toggle('on', !!hit);
      const short = !hit && wall && !wall.plate && wall.box && this.far - Math.hypot(end.x - eyes.x, end.z - eyes.z) > 0.7; this.stopped.hidden = !short; if (short) put(this.stopped, { left: `${bx}px`, top: `${by}px` }); } else this.aim.classList.remove('on');
    this.#signs(fx, fy, dt, p);
    this.tags.forEach((t, i) => {
      const a = this.squad?.on ? this.squad.units[i] : null; t.hidden = !a?.hp || !a.label || a.veiled; if (t.hidden) return; const [x, y] = this.#project(a.p[0], 0.08, a.p[2]), vx = x - fx, vy = y - fy, hot = a.active && (a.fire > 0 || a.aiming > 0), tint = hot ? '#ff512e' : a.active ? '#ff926c' : '#ffda9a', w = innerWidth, h = innerHeight;
      if (x < 22 || y < (this.squad.live ? 104 : 28) || x > w - 30 || y > h - 23) { if (!a.active && i) return void (t.hidden = true); const k = Math.min(1, (vx < 0 ? fx - 38 : w - fx - 64) / Math.max(0.01, Math.abs(vx)), (vy < 0 ? fy - (this.squad.live ? 118 : 42) : h - fy - 72) / Math.max(0.01, Math.abs(vy))); t.textContent = `${['▶', '◢', '▼', '◣', '◀', '◤', '▲', '◥'][(Math.round((Math.atan2(vy, vx) * 4) / Math.PI) + 8) % 8]} ${Math.round(Math.hypot(a.p[0] - p[0], a.p[2] - p[2]))} m`; t.className = 'tag edge'; put(t, { left: `${fx + k * vx}px`, top: `${fy + k * vy}px`, width: '', height: '', color: tint, background: '' }); return; }
      const s = 1.15 * Math.min(43, Math.max(24, (h / this.span) * 0.86)); t.textContent = ''; t.className = 'tag'; put(t, { left: `${x - s / 2}px`, top: `${y + s * 0.45}px`, width: `${s}px`, height: hot ? '6px' : '4px', background: `linear-gradient(90deg,${tint} ${a.hp}%,#141d25bd ${a.hp}%)` });
    });
  }
}
