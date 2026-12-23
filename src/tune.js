// Six sliders for how moving feels, and the short line for something well done.
// What can be set, its limits and its defaults ported from game-45 (you.yml, follow.js, by @justdontcallmezesty with Savi).
const ROWS = { speed: ['Movement speed', 0.65, 1.45], tempo: ['Jogging step rate', 0.85, 1.2], crouch: ['Crouch weight', 0, 1.5], sprint: ['Sprint, slide and dive effects', 0, 1.5], jump: ['Jump weight', 0, 1.6], above: ['Distance of the view from above', 0.73, 1.55] };

export class Tune {
  constructor() { for (const k in ROWS) this[k] = 1; try { const s = JSON.parse(localStorage.getItem('dryline-tune') ?? '{}'); for (const k in ROWS) if (Number.isFinite(s[k])) this[k] = Math.max(ROWS[k][1], Math.min(ROWS[k][2], s[k])); } catch { /* private window */ } }
  save() { try { localStorage.setItem('dryline-tune', JSON.stringify(Object.fromEntries(Object.keys(ROWS).map((k) => [k, this[k]])))); } catch { /* private window */ } }
  panel(el) {
    const h = document.createElement('h2'), box = document.createElement('div'), all = []; h.textContent = 'Movement'; box.className = 'tune'; el.append(h, box);
    for (const [k, [name, min, max]] of Object.entries(ROWS)) { const l = document.createElement('label'), n = document.createElement('span'), i = Object.assign(document.createElement('input'), { type: 'range', min, max, step: 0.05 }), show = () => { i.value = this[k]; n.textContent = `${name}  ${Math.round(this[k] * 100)}%`; }; i.oninput = () => { this[k] = Number(i.value); show(); this.save(); }; l.append(n, i); box.append(l); all.push(show); show(); }
    const b = document.createElement('button'); b.textContent = 'Back to normal'; b.onclick = () => { for (const k in ROWS) this[k] = 1; all.forEach((f) => f()); this.save(); }; box.append(b);
  }
}
let timer; export function moment(text) { const e = document.querySelector('#moment'); e.textContent = text; e.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => e.classList.remove('on'), 2400); }
