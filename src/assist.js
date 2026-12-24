// Assisted aiming: always there on a controller, and with J held on a keyboard. Near a target the view slows down and goes along with
// it; aiming down the sights also draws towards it. It turns the view only, never a shot or the recoil.
// Ported from game-45 (assist.js, by @justdontcallmezesty with Savi).
import * as THREE from 'three/webgpu';
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), one = (x) => Math.max(0, Math.min(1, x)), V = (...a) => new THREE.Vector3(...a);
export const MODES = ['Partial', 'Lock-on', 'Free aim'];
const TIPS = ['Guides toward the target. You finish the shot.', 'Holds a target. Flick the right stick, or aim again, for another.', 'No pull, only a slower view near a target.'];

export class Assist {
  constructor(range, squad, pad) { Object.assign(this, { range, squad, pad, on: false, target: null, age: 0, set: { mode: 0, strength: 4, track: true, timer: 1.5, switching: true } }); try { Object.assign(this.set, JSON.parse(localStorage.getItem('dryline-assist') || '{}')); } catch { /* defaults */ } }
  // The five settings, as buttons in the gun list.
  panel(el) {
    const s = this.set, tip = document.createElement('p'), h = document.createElement('h2'); h.textContent = 'Assisted aim (always on with a controller, hold J without)'; el.append(h); const on = (b) => (b ? 'on' : 'off');
    const list = [[() => MODES[s.mode], () => (s.mode = (s.mode + 1) % 3)], [() => `Strength ${s.strength} of 4`, () => (s.strength = (s.strength + 1) % 5)], [() => `Tracking ${on(s.track)}`, () => (s.track = !s.track)], [() => `Lock ${s.timer} s`, () => (s.timer = s.timer === 3 ? 0.75 : s.timer * 2)], [() => `Flick to switch ${on(s.switching)}`, () => (s.switching = !s.switching)]];
    const all = list.map(([t, f]) => { const b = document.createElement('button'); b.onclick = () => { f(); show(); try { localStorage.setItem('dryline-assist', JSON.stringify(s)); } catch { /* private window */ } }; el.append(b); return [b, t]; }), show = () => { for (const [b, t] of all) b.textContent = t(); tip.textContent = TIPS[s.mode]; }; el.append(tip); show();
  }
  #seen(from, to, thing) { const d = V(...to).sub(from), l = d.length(); if (l < 0.15 || this.squad?.hides(from.toArray(), to)) return false; const h = this.range.cast(from, d.divideScalar(l), thing ? l + 0.02 : l); return thing ? h?.plate === thing && h.n.z > 0.5 : !h; }
  // `aim`: the sights are up, or J is held, which counts as asking for it.
  step(dt, look, on, aim, camera, eyes, first) {
    if (!on || !this.set.strength) { this.on = this.aimed = false; this.target = null; this.swallow = 0; return; }
    const { mode, strength, track, timer, switching } = this.set, { rx, ry } = this.pad, lock = mode === 1, s = strength / 4, fresh = !this.on, start = aim && !this.aimed, dx = fresh ? 0 : wrap(look.yaw - this.yaw), dy = fresh ? 0 : look.pitch - this.pitch, stick = Math.hypot(rx, ry), flick = this.ready && stick > 0.56; if (stick < 0.17) this.ready = true; else if (stick > 0.56) this.ready = false;
    this.on = true; this.aimed = aim; this.age += dt; const wide = aim ? 0.68 : 0.3; this.swallow = (this.swallow || 0) - dt; const O = first ? eyes : camera, list = [];
    const offer = (t, p, zone, seen) => { const x = p[0] - O.x, y = p[1] - O.y, z = p[2] - O.z, d = Math.hypot(x, y, z), yaw = Math.atan2(-x, -z), pitch = Math.atan2(y, Math.hypot(x, z)), a = wrap(yaw - look.yaw), b = pitch - look.pitch, r = Math.hypot(a, b); if (r < wide && seen(eyes) && (first || seen(O))) list.push({ t, yaw, pitch, a, b, r, d, zone: zone(d), cost: r + 0.00027 * d }); };
    for (const t of this.range.plates) { const { position: q, scale: k } = t.mesh, p = [q.x, q.y, q.z + k.z * 0.5]; if (p[2] - eyes.z < -0.03) offer(t, p, (d) => Math.min(0.22, Math.atan2(k.x * 0.49, d)) + 0.034, (o) => this.#seen(o, p, t)); }
    for (const r of this.squad?.units ?? []) if (r.ready && !r.rest && this.squad.on) { const p = [r.p[0], 1.32 - 0.4 * r.walk.low, r.p[2]]; offer(r, p, (d) => 0.032 + Math.min(0.17, 0.28 / d), (o) => this.#seen(o, p)); }
    list.sort((a, b) => a.cost - b.cost); const near = list[0]; let focus = list.find((q) => q.t === this.target); const take = (q) => { focus = q; this.target = q?.t ?? null; };
    if (start && mode !== 2 && near && near.r < (lock ? 0.28 : 0.106) + near.zone * 0.5) { take(near); this.age = 0; this.ready = stick < 0.17; } if (!focus || this.age >= (lock ? timer : 0.72) || (!lock && focus.r > 0.23)) take(null);
    if (flick && lock && switching && focus) { let best = 0.7, next = null; for (const q of list) { const x = wrap(focus.yaw - q.yaw), y = focus.pitch - q.pitch, l = Math.hypot(x, y); if ((x * rx + y * ry) / stick > l * 0.72 && l < best) { next = q; best = l; } } take(next); if (next) { this.age = 0; this.swallow = 0.17; } }
    if (stick < 0.15) this.swallow = 0; if (stick > 0.5 && this.swallow <= 0 && !start) take(null); if (!aim) take(null);
    const drag = this.swallow > 0 ? 1 : near ? one((near.zone * 1.55 - near.r) / near.zone) * s * 0.68 * one(1.35 - stick) : 0; let yaw = look.yaw - dx * drag, pitch = look.pitch - dy * drag;
    if (focus) {
      const q = focus; if (lock) { const k = 1 - Math.exp(-dt * 29 * one(1.1 - stick * 2 * (this.swallow > 0 ? 0 : 1))); yaw += wrap(q.yaw - yaw) * k; pitch += (q.pitch - pitch) * k; }
      else { const hand = one(1 - stick * 3), pull = this.age < 0.15 ? 9 : stick > 0.008 && q.a * dx + q.b * dy > 0 ? 3 : 0; if (this.age > 0 && track) { const k = 0.78 * s * hand * one(28 / q.d); yaw += wrap(q.yaw - this.lastYaw) * k; pitch += (q.pitch - this.lastPitch) * k; } const k = (1 - Math.exp(-dt * pull * s)) * hand; yaw += wrap(q.yaw - yaw) * k; pitch += (q.pitch - pitch) * k; }
      this.lastYaw = q.yaw; this.lastPitch = q.pitch;
    } else if (mode !== 2 && track && near && near.r < near.zone * 1.4) { // no pull, but it goes along with whoever is under the sights, as long as a stick is in use
      const busy = one(Math.max(stick * 4, Math.hypot(this.pad.right, this.pad.forward) * 1.5)); if (this.along === near.t && this.lastYaw !== undefined) { const k = (aim ? 0.72 : 0.5) * s * one(1.5 - stick) * busy * one(28 / near.d); yaw += wrap(near.yaw - this.lastYaw) * k; pitch += (near.pitch - this.lastPitch) * k; } this.along = near.t; this.lastYaw = near.yaw; this.lastPitch = near.pitch;
    } else this.along = null;
    this.yaw = look.yaw = yaw; this.pitch = look.pitch = Math.max(-1.45, Math.min(1.45, pitch));
  }
}
