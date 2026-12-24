// A controller. Its buttons act as the keys they stand for, so nothing else needs to know about it: some at once, some when let
// go quickly, some when held. Panels are walked with the arrows or the left stick.
// Sticks, look speeds and rumble began as a port from game-45 (pad.js, by @justdontcallmezesty with Savi).
const HOLD = 0.3; // seconds until a press counts as held
export const LAYOUT = (c) => [
  { now: 'Space' }, { now: 'KeyC', hold: 'KeyX' }, { now: 'KeyR', hold: 'KeyI' }, { tap: 'KeyE', hold: 'KeyH' },                      // A B X Y
  { now: c.parkour ? 'KeyF' : 'Backquote' }, c.rope ? { now: 'ShiftLeft' } : c.fight ? { tap: 'KeyT', hold: 'KeyY' } : { now: 'Backquote' }, // bumpers
  { now: 'Mouse2' }, { now: 'Mouse0' }, { tap: 'KeyO', hold: 'KeyN' }, { now: 'Tab' }, { now: 'PadRun' }, { now: 'KeyK' },            // triggers, back, start, sticks
  { tap: 'KeyV', hold: 'PadLayer' }, { tap: 'KeyB', hold: 'KeyG' }, { tap: 'KeyQ', hold: 'KeyZ' }, { tap: 'KeyL', hold: c.endless ? 'KeyU' : 'KeyM' }, // arrows
];
// What is printed on them, by the place they sit in.
const NAMES = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Press left stick', 'Press right stick', 'Up', 'Down', 'Left', 'Right'],
  sony: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'Up', 'Down', 'Left', 'Right'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', 'Minus', 'Plus', 'Press left stick', 'Press right stick', 'Up', 'Down', 'Left', 'Right'],
};
const WORDS = { Space: 'jump, vault, climb', KeyC: 'crouch or slide', KeyX: 'dive', KeyR: 'reload', KeyI: 'inspect gun', KeyE: 'next gun', KeyQ: 'last gun', KeyH: 'hands or gun', KeyF: 'grapple', Backquote: 'blink', ShiftLeft: 'reel in', KeyT: 'smoke', KeyY: 'decoy', Mouse2: 'aim', Mouse0: 'fire', KeyO: 'anatomy studio', KeyN: 'training lab', Tab: 'guns and settings', PadRun: 'sprint, twice for tactical', KeyK: 'punch', KeyV: 'change view', PadLayer: 'see inside the body', KeyB: 'fire mode', KeyG: 'gloves', KeyZ: 'walk or run', KeyL: 'bullet time', KeyU: 'run against the clock', KeyM: 'drill records' };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), SETS = { look: 5, flip: false, run: false, rumble: true };
// A round dead zone, so that slanted pushes are as fine as straight ones, and a gentle start.
const stick = (x, y, dead, power) => { const l = Math.hypot(x, y); if (l <= dead) return [0, 0]; const k = Math.min(1, (l - dead) / (0.97 - dead)) ** power / l; return [x * k, y * k]; };

export class Pad {
  constructor(input, layout = LAYOUT) { Object.assign(this, { input, layout, active: false, rx: 0, ry: 0, right: 0, forward: 0, old: 0, was: Array.from({ length: 16 }, () => null), pulse: [], dir: '', repeat: 0, push: 0, device: null, context: {}, set: { ...SETS } }); try { Object.assign(this.set, JSON.parse(localStorage.getItem('dryline-pad') || '{}')); } catch { /* defaults */ } }
  get names() { const id = this.device?.id ?? ''; return NAMES[/054c|dualsense|dualshock|playstation|sony|^wireless controller/i.test(id) ? 'sony' : /057e|nintendo|pro controller|joy-?con/i.test(id) ? 'nintendo' : 'xbox']; }
  // Every button with what it does now: [name, words, words when held].
  map(context = this.context) { return this.layout(context).map((b, i) => [this.names[i], WORDS[b.now ?? b.tap] ?? '', WORDS[b.hold] ?? '']); }

  #press(k) { const I = this.input; I.pad.add(k); I.hit.add(k); }
  #release(k) { const I = this.input; I.pad.delete(k); I.up.add(k); }
  // `menu`: an open panel. `context`: { parkour, fight, rope, endless }, which some buttons depend on. True when the panel should close.
  step(dt, menu, context = {}) {
    let found = null; for (const g of navigator.getGamepads?.() ?? []) { if (!g || g.connected === false || g.mapping === 'xr-standard') continue; if (!found || g.index === this.device?.index) found = g; if (g.buttons.some((b) => b.pressed) || g.axes.slice(0, 4).some((a) => Math.abs(a) > 0.24)) { found = g; break; } }
    const I = this.input, a = found?.axes ?? [], x = a[0] || 0, y = a[1] || 0; this.device = found; this.context = context; let mask = 0; if (found) for (let i = 0; i < 16; i++) { const b = found.buttons[i], old = (this.old >> i) & 1; if ((i === 6 || i === 7) ? b?.value > (old ? 0.18 : 0.28) || (b?.pressed && !b.value) : b?.pressed) mask |= 1 << i; } // a trigger lets go a little later than it takes
    [this.rx, this.ry] = stick(a[2] || 0, a[3] || 0, 0.12, 1.7); this.push = Math.hypot(this.rx, this.ry) > 0.93 ? Math.min(1, this.push + dt / 0.28) : 0;
    const move = Math.hypot(x, y), fresh = mask & ~this.old, was = this.active; if (!found) this.active = false; else if (fresh) this.active = true; else if (I.desk) this.active = false; else if (move > 0.24 || this.rx || this.ry) this.active = true; I.desk = false; if (was !== this.active) document.body.classList.toggle('pad', this.active);
    for (const k of this.pulse) this.#release(k); this.pulse = []; const now = this.layout(context);
    for (let i = 0; i < 16; i++) { // a button lets go of the keys it pressed, whatever it stands for by now
      const on = mask & (1 << i), before = this.old & (1 << i); let w = this.was[i];
      if (before && !on && w) { if (w.b.tap && !w.long) { this.#press(w.b.tap); this.pulse.push(w.b.tap); } for (const k of w.keys) this.#release(k); w = this.was[i] = null; }
      if (on && !before && !(menu && ![8, 9].includes(i))) { w = this.was[i] = { b: now[i], t: 0, long: false, keys: [] }; if (w.b.now) { w.keys.push(w.b.now); this.#press(w.b.now); } }
      if (on && w) { w.t += dt; if (!w.long && w.b.hold && w.t >= HOLD) { w.long = true; w.keys.push(w.b.hold); this.#press(w.b.hold); } }
    }
    this.old = mask; this.fresh = fresh; const s = this.active && !menu ? stick(x, y, 0.16, 1) : [0, 0]; this.right = s[0]; this.forward = -s[1];
    if (menu) this.#walk(dt, menu, fresh, mask, x, y); else this.dir = ''; return !!menu && !!(fresh & 2); // B closes
  }
  // How far to turn this frame, in radians: slower the further the sights are in, faster once the stick has lain at its edge a moment.
  look(dt, zoom, magnify) {
    const v = 0.4 + this.set.look * 0.12, q = Math.min(0.05, dt) * v * (3.55 * (1 - zoom) * (1 + 0.45 * this.push) + 1.75 * zoom * (1 - 0.75 * magnify)); return [-this.rx * q, -this.ry * q * 0.78 * (this.set.flip ? -1 : 1)];
  }

  // Arrows or stick go to whatever lies that way, the bumpers from heading to heading, A presses, sideways moves a slider.
  #walk(dt, menu, fresh, mask, x, y) {
    if (Math.abs(this.ry) > 0.05) menu.scrollTop += this.ry * dt * 1300;
    const all = [...menu.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href]')].filter((b) => b.offsetParent), at = document.activeElement, here = menu.contains(at) && all.includes(at), go = (e) => { if (!e) return; e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest' }); };
    if (fresh & 1 && here) { if (at.tagName === 'SELECT') { at.selectedIndex = (at.selectedIndex + 1) % at.options.length; at.dispatchEvent(new Event('change', { bubbles: true })); } else at.click(); }
    if (fresh & (1 << 4 | 1 << 5)) { const step = fresh & (1 << 5) ? 1 : -1, heads = [...menu.querySelectorAll('h2')].map((h) => all.find((b) => h.compareDocumentPosition(b) & 4)).filter((b, i, l) => b && l.indexOf(b) === i), i = here ? heads.findLastIndex((b) => b === at || b.compareDocumentPosition(at) & 4) : -1; go(heads[(i + step + heads.length) % heads.length] ?? all[0]); return; }
    const bit = (i) => mask & (1 << i), dir = bit(12) ? 'up' : bit(13) ? 'down' : bit(14) ? 'left' : bit(15) ? 'right' : Math.hypot(x, y) > 0.58 ? (Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up') : ''; this.repeat -= dt; const same = dir === this.dir; this.dir = dir; if (!dir || (same && this.repeat > 0)) return; this.repeat = same ? 0.09 : 0.36;
    if (!here) return go(all.find((b) => b.getAttribute('aria-pressed') === 'true') ?? all[0]); const across = dir === 'left' || dir === 'right', sign = dir === 'left' || dir === 'up' ? -1 : 1;
    if (across && at.type === 'range') { const lo = Number(at.min), hi = Number(at.max), k = Math.max(Number(at.step) || 0, (hi - lo) / 25); at.value = clamp(Number(at.value) + sign * k, lo, hi); at.dispatchEvent(new Event('input', { bubbles: true })); return; }
    const r = at.getBoundingClientRect(); let best = null, least = Infinity;
    for (const b of all) { if (b === at) continue; const q = b.getBoundingClientRect(), ahead = across ? (sign > 0 ? q.left - r.right : r.left - q.right) : sign > 0 ? q.top - r.bottom : r.top - q.bottom; if (ahead < -3) continue; const side = across ? Math.max(0, q.top - r.bottom, r.top - q.bottom) : Math.abs((q.left + q.right - r.left - r.right) / 2); if (across && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) < 4) continue; const cost = ahead + side * (across ? 1 : 0.35); if (cost < least) { least = cost; best = b; } }
    const i = all.indexOf(at); go(best ?? (across ? all[(i + sign + all.length) % all.length] : sign > 0 ? all[0] : all.at(-1)));
  }

  // The settings and the whole layout, in the list of guns. `quick`: [words, what to do], for whatever has no button of its own.
  panel(el, quick = []) {
    const make = (tag, text, up) => { const e = document.createElement(tag); if (text) e.textContent = text; up?.append(e); return e; }, s = this.set, on = (b) => (b ? 'on' : 'off');
    if (quick.length) { make('h2', 'Quick actions', el); for (const [text, f] of quick) make('button', text, el).onclick = f; } make('h2', 'Controller', el);
    const list = [[() => `Look speed ${s.look} of 10`, () => (s.look = (s.look % 10) + 1)], [() => `Up and down flipped ${on(s.flip)}`, () => (s.flip = !s.flip)], [() => `Always sprint ${on(s.run)}`, () => (s.run = !s.run)], [() => `Rumble ${on(s.rumble)}`, () => { s.rumble = !s.rumble; this.kick(0.7); }]];
    const all = list.map(([t, f]) => { const b = make('button', '', el); b.onclick = () => { f(); show(); try { localStorage.setItem('dryline-pad', JSON.stringify(s)); } catch { /* private window */ } }; return [b, t]; }), show = () => { for (const [b, t] of all) b.textContent = t(); }; show(); this.sheet = make('dl', '', el); this.sheet.className = 'buttons'; this.write();
  }
  write(el = this.sheet) { if (!el) return; el.textContent = ''; for (const [name, a, b] of [['Left stick', 'move', ''], ['Right stick', 'look', ''], ...this.map()]) { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = name; d.textContent = b ? `${a}; hold: ${b}` : a; el.append(t, d); } }
  kick(k, weak = 0.55, ms = 85) { if (!this.active || !this.set.rumble) return; try { this.device?.vibrationActuator?.playEffect?.('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: clamp(k, 0, 1), weakMagnitude: clamp(weak, 0, 1) })?.catch(() => {}); } catch { /* no motor */ } }
}
