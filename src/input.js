// Keyboard and mouse. `pressed` is true for one frame.
export class Input {
  constructor(el) {
    this.el = el; this.down = new Set(); this.hit = new Set(); this.up = new Set(); this.wheel = 0; this.mx = this.my = 0; this.locked = false; this.drag = false; this.pad = new Set(); this.at = null; this.desk = false; // `pad`: keys a controller holds; `at`: the pointer; `desk`: keyboard or mouse was touched
    addEventListener('keydown', (e) => { if (e.target.closest?.('input,select')) return; if (['Tab', 'Space', 'F1', 'F3', 'AltLeft'].includes(e.code)) e.preventDefault(); this.desk = true; if (!e.repeat) this.hit.add(e.code); this.down.add(e.code); });
    addEventListener('keyup', (e) => { if (e.code === 'AltLeft') e.preventDefault(); this.down.delete(e.code); this.up.add(e.code); });
    addEventListener('blur', () => this.down.clear());
    el.addEventListener('mousedown', (e) => { this.desk = true; this.at = [e.clientX, e.clientY]; if (e.button === 1 || e.button > 2) e.preventDefault(); this.down.add('Mouse' + e.button); this.hit.add('Mouse' + e.button); this.drag = true; });
    addEventListener('mouseup', (e) => { if (e.button > 2) e.preventDefault(); // the side buttons would leave the page
      this.down.delete('Mouse' + e.button); this.drag = false; });
    addEventListener('mousemove', (e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) this.desk = true; if (!this.locked) this.at = [e.clientX, e.clientY]; if (this.locked || this.drag) { this.mx += e.movementX; this.my += e.movementY; } });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.wheel += Math.sign(e.deltaY); }, { passive: false });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === el; if (!this.locked) this.down.clear(); });
  }
  lock() { this.el.requestPointerLock?.()?.catch?.(() => {}); }
  held(...c) { return c.some((x) => this.down.has(x) || this.pad.has(x)); }
  pressed(...c) { return c.some((x) => this.hit.has(x)); }
  released(...c) { return c.some((x) => this.up.has(x)); }
  axis(neg, pos) { return Number(this.held(...pos)) - Number(this.held(...neg)); }
  flush() { this.hit.clear(); this.up.clear(); this.wheel = 0; this.mx = this.my = 0; }
}
