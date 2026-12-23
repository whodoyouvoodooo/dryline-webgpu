// A standard controller. Its buttons act as the keys they stand for, so nothing else needs to know about it.
// Sticks, dead zones, look speeds and rumble ported from game-45 (pad.js, by @justdontcallmezesty with Savi).
const KEYS = ['Space', 'KeyC', 'KeyR', 'KeyF', 'KeyQ', 'KeyE', 'KeyJ', 'Mouse0', 'KeyO', 'Tab', 'PadRun', 'KeyX', 'KeyV', 'KeyH', 'KeyG', 'KeyZ'];
const curve = (x) => Math.sign(x) * Math.max(0, (Math.abs(x) - 0.21) / 0.79) ** 1.6;

export class Pad {
  constructor(input) { Object.assign(this, { input, active: false, rx: 0, ry: 0, right: 0, forward: 0, old: 0, was: Array(16), dir: 0, repeat: 0, device: null }); }
  // `menu`: an open panel, which the stick and the arrows then walk through. `fight`: down and right throw smoke and a decoy.
  step(dt, menu, fight) {
    let found = null; for (const g of navigator.getGamepads?.() ?? []) { if (!g || g.connected === false || g.mapping === 'xr-standard') continue; if (!found || g.index === this.device?.index) found = g; if (g.buttons.some((b) => b.pressed) || g.axes.slice(0, 4).some((a) => Math.abs(a) > 0.24)) { found = g; break; } }
    const I = this.input, a = found?.axes ?? [], x = a[0] || 0, y = a[1] || 0; this.device = found; this.rx = curve(a[2] || 0); this.ry = curve(a[3] || 0); let mask = 0; if (found) for (let i = 0; i < 16; i++) { const b = found.buttons[i]; if (b?.pressed || ((i === 6 || i === 7) && b?.value > 0.28)) mask |= 1 << i; }
    const move = Math.hypot(x, y), fresh = mask & ~this.old; if (!found) this.active = false; else if (fresh) this.active = true; else if (I.desk) this.active = false; else if (move > 0.21 || this.rx || this.ry) this.active = true; I.desk = false;
    for (let i = 0; i < 16; i++) { // a button lets go of the key it pressed, whatever it stands for by now
      const on = mask & (1 << i), before = this.old & (1 << i); if (before && !on && this.was[i]) { I.pad.delete(this.was[i]); I.up.add(this.was[i]); this.was[i] = null; }
      if (on && !before && !(menu && ![8, 9].includes(i))) { const k = fight && i === 13 ? 'KeyT' : fight && i === 15 ? 'KeyY' : KEYS[i]; this.was[i] = k; I.pad.add(k); I.hit.add(k); }
    }
    this.old = mask; const s = this.active && move > 0.18 ? Math.min(1, (move - 0.18) / 0.82) / move : 0; this.right = x * s; this.forward = -y * s;
    const v = Math.abs(x) > Math.abs(y) ? x : y, next = menu ? (fresh & (1 << 13 | 1 << 15 | 1 << 5) ? 1 : fresh & (1 << 12 | 1 << 14 | 1 << 4) ? -1 : Math.abs(v) > 0.58 ? Math.sign(v) : 0) : 0; this.repeat -= dt;
    if (next && (next !== this.dir || this.repeat <= 0)) { this.repeat = next === this.dir ? 0.16 : 0.4; const l = [...menu.querySelectorAll('button:not([disabled])')].filter((b) => b.offsetParent), i = l.indexOf(document.activeElement); l[(i + next + l.length) % l.length]?.focus(); } this.dir = next;
    if (menu && fresh & 1 && menu.contains(document.activeElement)) document.activeElement.click(); return !!menu && !!(fresh & 2); // B closes
  }
  kick(k) { if (!this.active) return; try { this.device?.vibrationActuator?.playEffect?.('dual-rumble', { startDelay: 0, duration: 85, strongMagnitude: k, weakMagnitude: 0.55 })?.catch(() => {}); } catch { /* no motor */ } }
}
