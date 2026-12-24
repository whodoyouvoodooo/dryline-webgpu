// The box that finds weapons: when one comes into sight it slides in from the side, closes round it, and says what kind it is and
// what it is called. It follows the weapon, and slides out when it is lost. `things` gives {id, kind, name, matrix, box} for each one there is.
import * as THREE from 'three/webgpu';
const KEY = 'dryline-spot', V = () => new THREE.Vector3(), make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }, { clamp } = THREE.MathUtils;
const FAR = 45, LOSE = 0.35;

export class Spotter {
  constructor(hud, range, things) {
    Object.assign(this, { range, things, now: null, seen: 0, lost: 0, look: 0, in: 0, p: V(), c: V() }); this.on = localStorage.getItem(KEY) !== 'off'; this.r = { x: 0, y: 0, w: 0, h: 0, vx: 0, vy: 0, vw: 0, vh: 0 };
    const e = (this.el = make('div')); e.id = 'spot'; for (let i = 0; i < 4; i++) e.append(make('i')); const t = (this.tag = make('div', 'tag')); this.kind = make('small'); this.name = make('b'); this.far = make('span'); t.append(this.kind, this.name, this.far); e.append(t); hud.append(e);
  }
  panel(el) { const h = make('h2', '', 'Weapon box'), b = make('button', '', 'Mark weapons in sight'); b.setAttribute('aria-pressed', String(this.on)); b.onclick = () => { this.on = !this.on; localStorage.setItem(KEY, this.on ? 'on' : 'off'); b.setAttribute('aria-pressed', String(this.on)); }; el.append(h, b); }

  // Where it is on the screen, in pixels, or null.
  #rect(o, camera) {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9; const { min, max } = o.box, p = this.p; for (let i = 0; i < 8; i++) { p.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(o.matrix); p.applyMatrix4(camera.matrixWorldInverse); if (p.z > -0.1) return null; p.applyMatrix4(camera.projectionMatrix); const x = (p.x * 0.5 + 0.5) * innerWidth, y = (0.5 - p.y * 0.5) * innerHeight; a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); }
    return { x: a, y: b, w: c - a, h: d - b };
  }
  #open(o, eye) { const c = o.box.getCenter(this.c).applyMatrix4(o.matrix), way = this.p.copy(c).sub(eye), l = way.length(); if (l > FAR || l < 0.4) return 0; const h = this.range.cast(eye, way.divideScalar(l), l); return !h || h.t > l - 0.25 ? l : 0; }

  step(dt, camera, eye, show) {
    show &&= this.on; if ((this.look -= dt) <= 0) { // looks about ten times a second
      this.look = 0.09; let best = null, score = 1e9; if (show) for (const o of this.things()) { const r = this.#rect(o, camera); if (!r || r.w < 7) continue; const x = (r.x + r.w / 2) / innerWidth - 0.5, y = (r.y + r.h / 2) / innerHeight - 0.5; if (Math.abs(x) > 0.42 || Math.abs(y) > 0.42) continue; const s = Math.hypot(x * camera.aspect, y) - (o.id === this.now?.id ? 0.12 : 0); if (s < score && (o.d = this.#open(o, eye))) { score = s; best = o; } }
      if (best) { this.lost = 0; if (best.id !== this.now?.id) { if (!this.now || (this.seen += 0.09) > 0.15) this.#take(best, camera); } else { this.now = best; this.seen = 0; } } else if (this.now && (this.lost += 0.09) > LOSE) this.now = null;
    }
    if (!show) this.now = null; const o = this.now, to = o && this.#rect(o, camera), r = this.r; this.in = clamp(this.in + (to ? dt / 0.34 : -dt / 0.22), 0, 1); this.el.classList.toggle('on', !!to); this.el.style.opacity = Math.min(1, this.in * 2.2); if (!this.in) return;
    if (to) { const pad = 7 + to.h * 0.12, g = { x: to.x - pad, y: to.y - pad, w: Math.max(34, to.w + pad * 2), h: Math.max(22, to.h + pad * 2) }, k = 190 + 900 * this.in ** 3, _ = (this.goal = g), n = 1 + Math.floor(dt * 120), h = dt / n; for (let i = 0; i < n; i++) for (const q of ['x', 'y', 'w', 'h']) { r['v' + q] += ((g[q] - r[q]) * k - 2 * Math.sqrt(k) * 0.86 * r['v' + q]) * h; r[q] += r['v' + q] * h; } if (this.far.dataset.d !== String(Math.round(o.d))) this.far.textContent = `${(this.far.dataset.d = Math.round(o.d))} m`; } else r.x += dt * 260;
    this.el.style.transform = `translate(${r.x.toFixed(1)}px,${r.y.toFixed(1)}px)`; this.el.style.width = `${Math.max(8, r.w).toFixed(1)}px`; this.el.style.height = `${Math.max(8, r.h).toFixed(1)}px`; this.tag.classList.toggle('left', r.x + r.w > innerWidth - 240);
  }
  // Found: it comes in wide from the nearer side of the picture.
  #take(o, camera) { const g = this.#rect(o, camera); this.seen = 0; if (!g) return; if (!this.in) { const left = g.x + g.w / 2 < innerWidth / 2; Object.assign(this.r, { x: left ? g.x - 260 : g.x + g.w + 90, y: g.y - 18, w: Math.max(90, g.w * 1.8), h: Math.max(60, g.h * 1.8), vx: 0, vy: 0, vw: 0, vh: 0 }); } this.now = o; this.kind.textContent = o.kind; this.name.textContent = o.name; }
}
