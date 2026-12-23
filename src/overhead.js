// The view from above: the mouse points at where the gun looks, the picture leans that way, and markers at the edge say who is
// out there. Ported from game-45 (overhead.js, by @justdontcallmezesty with Savi).
import * as THREE from 'three/webgpu';
const TILT = 0.51, C = Math.cos(TILT), S = Math.sin(TILT), LENS = 0.68, T = 2 * Math.tan(LENS / 2), lim = (x, m) => Math.max(-m, Math.min(m, x)), V = (...a) => new THREE.Vector3(...a);

export class Overhead {
  constructor(el, range, squad, pad, input) { Object.assign(this, { el, range, squad, pad, input, on: false, turn: 0, px: 0, py: 0, high: 18, cx: 0, cz: 0, panX: 0, panZ: 0, span: 15 }); const make = (c) => { const d = document.createElement('div'); d.className = c; el.append(d); return d; }; this.ring = make('ring'); this.line = make('line'); this.dot = make('dot'); this.tags = [0, 1, 2, 3].map(() => make('tag')); }
  clear() { this.on = false; this.el.hidden = true; }
  #project(x, y, z) { const h = this.high + 1.6 - y, k = innerHeight / (T * Math.max(1, h * C + (this.cz - z) * S)); return [innerWidth / 2 + (x - this.cx) * k, innerHeight / 2 + ((z - this.cz) * C + h * S) * k]; }

  // Turns the player to whatever the mouse or right stick points at. Returns that heading.
  steer(dt, look, player, eyes, f, live) {
    const w = innerWidth, h = innerHeight, p = player.p, unit = h / T, wide = w / h, size = (14.6 + 1.9 * f.run - 1.65 * f.zoom) * (this.tune?.above ?? 1) * Math.max(1, Math.min(1.6, 0.84 / wide));
    if (!this.on) { Object.assign(this, { on: true, panX: 0, panZ: 0, span: size, turn: look.yaw, cx: p[0], cz: p[2] + (size * S) / T }); if (!this.input.at) this.input.at = [w / 2, h * 0.3]; } this.span += (size - this.span) * (1 - Math.exp(-dt * 4.5)); const span = this.span, high = (this.high = (span * C) / T);
    const [ox, oy] = this.#project(p[0], 1, p[2]), pad = this.pad; if (live) { if (pad.active) { if (Math.hypot(pad.rx, pad.ry) > 0.24) this.turn = Math.atan2(-pad.rx, -pad.ry); const r = Math.min(w * 0.33, h * 0.32); this.px = ox - Math.sin(this.turn) * r; this.py = oy - Math.cos(this.turn) * r; } else [this.px, this.py] = this.input.at; }
    // A small correction near the middle never drags the whole picture.
    const dx = (this.px - w / 2) / w, dz = (this.py - h / 2) / h, gain = live ? Math.min(1, Math.max(0, (Math.hypot(dx, dz) - 0.08) / 0.34)) * (0.38 + 0.17 * f.zoom) : 0, W = span * wide, tx = lim(dx * W * gain, 0.2 * W), tz = lim(dz * span * gain, 0.2 * span), rate = Math.min(1 - Math.exp(-dt * 6.8), (dt * span * 0.69) / Math.max(0.01, Math.hypot(tx - this.panX, tz - this.panZ))); this.panX += (tx - this.panX) * rate; this.panZ += (tz - this.panZ) * rate;
    const track = (now, at, v, pan, size, lo, hi) => { const m = Math.min(size * 0.45, (hi - lo) / 2), want = at + pan + v * 0.085, edge = Math.min(hi - m, Math.max(lo + m, want)), to = at + lim(want - at + lim(edge - want, size * 0.16), size * 0.21); return at + lim(now + (to - now) * (1 - Math.exp(-dt * 15)) - at, size * 0.24); };
    this.cx = track(this.cx, p[0], player.v[0], this.panX, W, -20, 20); this.cz = track(this.cz - (high * S) / C, p[2], player.v[2], this.panZ, span, -57, 11) + (high * S) / C;
    const u = (this.px - w / 2) / unit, v = (this.py - h / 2) / unit, dy = C + v * S, dd = -S + v * C, far = (high + 0.25) / dy; let gx = this.cx - p[0] + u * far, gz = this.cz - p[2] + dd * far, ty = 1.35, near = Infinity;
    for (const a of this.squad?.units ?? []) if (a.hp && this.squad.on) for (const [x, y, z, r] of a.parts) { const t = (high + 1.6 - y) / dy, d = Math.hypot(x - this.cx - u * t, z - this.cz - dd * t); if (d < r + 0.11 && d < near) { near = d; gx = x - p[0]; gz = z - p[2]; ty = y; } }
    if (Math.hypot(gx, gz) > 0.24) this.turn = Math.atan2(-gx, -gz); look.yaw = this.turn; look.pitch = Math.max(-0.9, Math.min(0.8, Math.atan2(ty - eyes.y, Math.max(0.6, Math.hypot(gx, gz))))); return this.turn;
  }

  // Places the camera and draws the ring, the line of fire and the markers. `aim`: what a shot would do now.
  place(camera, player, eyes, aim, armed) {
    const p = player.p; camera.position.set(this.cx, this.high + 1.6, this.cz); camera.rotation.set(TILT - Math.PI / 2, 0, 0); camera.fov = (LENS * 180) / Math.PI; camera.updateProjectionMatrix(); this.el.hidden = false;
    const put = (e, o) => Object.assign(e.style, o), [fx, fy] = this.#project(p[0], p[1] + 0.04, p[2]), r = Math.max(12, Math.min(31, (((innerHeight / T) * 0.43) * C) / this.high)); put(this.ring, { left: `${fx - r}px`, top: `${fy - r * C}px`, width: `${r * 2}px`, height: `${r * 2 * C}px` });
    this.line.hidden = this.dot.hidden = !armed; if (armed) { const d = V(-Math.sin(aim.yaw) * Math.cos(aim.pitch), Math.sin(aim.pitch), -Math.cos(aim.yaw) * Math.cos(aim.pitch)), wall = this.range.cast(eyes, d, 150), hit = this.squad?.contact(eyes, d, wall?.t ?? 150), end = eyes.clone().addScaledVector(d, hit?.t ?? wall?.t ?? 150), [ax, ay] = this.#project(...eyes), [bx, by] = this.#project(...end), color = hit ? '#ff7044' : wall?.plate ? '#64ffda' : '#ffda81'; put(this.line, { left: `${ax}px`, top: `${ay}px`, width: `${Math.hypot(bx - ax, by - ay)}px`, transform: `rotate(${Math.atan2(by - ay, bx - ax)}rad)`, background: `linear-gradient(90deg,transparent 15px,${color}bf 48px,${color}55)` }); put(this.dot, { left: `${bx - 4}px`, top: `${by - 4}px`, background: color }); }
    this.tags.forEach((t, i) => {
      const a = this.squad?.on ? this.squad.units[i] : null; t.hidden = !a?.hp || !a.label; if (t.hidden) return; const [x, y] = this.#project(a.p[0], 0.08, a.p[2]), vx = x - fx, vy = y - fy, hot = a.active && (a.fire > 0 || a.aiming > 0), tint = hot ? '#ff512e' : a.active ? '#ff926c' : '#ffda9a', w = innerWidth, h = innerHeight;
      if (x < 22 || y < (this.squad.live ? 104 : 28) || x > w - 30 || y > h - 23) { if (!a.active && i) return void (t.hidden = true); const k = Math.min(1, (vx < 0 ? fx - 38 : w - fx - 64) / Math.max(0.01, Math.abs(vx)), (vy < 0 ? fy - (this.squad.live ? 118 : 42) : h - fy - 72) / Math.max(0.01, Math.abs(vy))); t.textContent = `${['▶', '◢', '▼', '◣', '◀', '◤', '▲', '◥'][(Math.round((Math.atan2(vy, vx) * 4) / Math.PI) + 8) % 8]} ${Math.round(Math.hypot(a.p[0] - p[0], a.p[2] - p[2]))} m`; t.className = 'tag edge'; put(t, { left: `${fx + k * vx}px`, top: `${fy + k * vy}px`, width: '', height: '', color: tint, background: '' }); return; }
      const s = Math.min(43, Math.max(24, (h / this.span) * 0.86)); t.textContent = ''; t.className = 'tag'; put(t, { left: `${x - s / 2}px`, top: `${y + s * 0.45}px`, width: `${s}px`, height: hot ? '6px' : '4px', background: `linear-gradient(90deg,${tint} ${a.hp}%,#141d25bd ${a.hp}%)` });
    });
  }
}
