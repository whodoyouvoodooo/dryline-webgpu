// The part of the Tab list that fits things to the gun in hand: five places in a row, and under them what goes in the open one.
import { SLOTS } from './attach.js';
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export class Bench {
  constructor(guns, say, changed) { this.guns = guns; this.say = say; this.changed = changed; this.open = 'optic'; this.el = make('div', 'bench'); }
  panel(el) { el.append(this.el); }
  async put(i, slot, k) { const { attach } = this.guns; if (attach.get(i, slot) === k) return; attach.set(i, slot, k); this.say('click', 0.3, k < 0 ? 0.8 : 1.1); this.draw(); await this.guns.dress(i); this.changed(i); }
  draw() {
    const g = this.guns, a = g.attach, i = Math.max(0, g.current), name = g.kit[i][0], box = this.el, held = box.contains(document.activeElement) ? document.activeElement?.dataset.at : null; box.replaceChildren(); if (!a) return;
    const slots = SLOTS.filter(([s]) => a.options(i, s).length); box.append(make('h2', '', slots.length ? `${name}: attachments` : `${name} takes no attachments`)); if (!slots.length) return; if (!slots.some(([s]) => s === this.open)) this.open = slots[0][0];
    const tile = (k, head, on, at, act) => { const b = make('button', 'part'), t = make('span', 'txt'); if (k >= 0) { const m = make('img'); m.src = `/guns/att/${String(k).padStart(2, '0')}.webp`; m.alt = ''; b.append(m); } else b.append(make('i')); t.append(make('b', '', head), make('small', '', k >= 0 ? (act.slot ? a.parts[k].name : a.about(k)) : act.slot ? 'Empty' : 'Take it off')); b.append(t); b.setAttribute('aria-pressed', on); b.dataset.at = at; b.onclick = act.run; return b; };
    const row = make('div', 'places'); for (const [s, title] of slots) row.append(tile(a.get(i, s), title, s === this.open, `slot ${s}`, { slot: true, run: () => { this.open = s; this.draw(); } })); box.append(row);
    const now = a.get(i, this.open), list = make('div', 'choices'); list.append(tile(-1, 'Nothing', now < 0, 'part -1', { run: () => this.put(i, this.open, -1) })); for (const k of a.options(i, this.open)) list.append(tile(k, a.parts[k].name, k === now, `part ${k}`, { run: () => this.put(i, this.open, k) })); box.append(list);
    const foot = make('div', 'foot'), mix = make('button', '', 'Surprise me'), off = make('button', '', 'Take everything off'); mix.dataset.at = 'mix'; off.dataset.at = 'off'; const all = async (f) => { for (const [s] of slots) a.set(i, s, f(a.options(i, s))); this.say('click', 0.3, 1); this.draw(); await g.dress(i); this.changed(i); };
    mix.onclick = () => all((l) => l[Math.floor(Math.random() * l.length)]); off.onclick = () => all(() => -1); foot.append(mix, off); box.append(foot); if (held) box.querySelector(`[data-at="${held}"]`)?.focus();
  }
}
