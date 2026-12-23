// Two readouts. N: what training did for the squad, and the orders it is giving right now. M: 12,480 recorded drills, setup by
// setup, with every miss marked. The records are game-45's own (training.js, drillBrowser.js, by @justdontcallmezesty with Savi).
import { results } from './squad/orders.js';
const num = (n) => n.toLocaleString('en'), $ = (s) => document.querySelector(s), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export class Lab {
  constructor(squad) {
    this.squad = squad; this.box = $('#lab'); const bar = (name, v, max, text, cls = '') => { const r = el('div', 'bar'), i = el('i'), b = el('b', cls); b.style.width = `${(100 * v) / max}%`; i.append(b); r.append(el('span', '', name), i, el('span', 'n', text)); return r; }, h = (t) => el('h2', '', t), p = (t) => el('p', '', t);
    this.now = el('p', 'now'); this.strip = el('div', 'strip'); this.cells = Array.from({ length: 14 }, () => { const c = el('i'); this.strip.append(c); return c; });
    this.box.append(h('Live orders, newest on the right'), this.now, this.strip, p('Green advances, orange holds, blue is anything else.'),
      h('Squad orders, simulated score'), ...['By rules', '225,000 drills', '750,000 drills'].map((n, i) => bar(n, results[i], 8, results[i].toFixed(2), i ? 'good' : '')), p('100,000 unseen drills: survival, hits and progress. Higher is better.'),
      h('Falls after a shove'), bar('Before', 1251, 1728, '72.4%'), bar('Side-stepping', 745, 1728, '43.1%', 'good'), p('1,728 paired shoves over 72 layouts. Lower is better.'),
      h('Head speed on landing'), bar('Before', 1.47753, 1.6, '1.48 m/s'), bar('Trained', 0.70182, 1.6, '0.70 m/s', 'good'), p('512 falls. All of them were up again within 6 seconds, before and after. Lower is better.'), p('Measured in game-45, where this squad was trained. Not measured again here.'));
  }
  get open() { return this.box.style.display === 'block'; }
  toggle(on = !this.open) { this.box.style.display = on ? 'block' : 'none'; }
  step() { if (!this.open) return; const s = this.squad, l = s?.orders ?? [], t = s?.team; this.now.textContent = t?.live && t.objective ? `${t.leader?.name ?? 'Squad'}: ${t.objective.toLowerCase()}` : s ? 'Hit any of the four to start' : 'The squad is not in this session'; this.cells.forEach((c, i) => { const v = l[l.length - 14 + i]; c.className = v === 'ADVANCE' ? 'go' : v === 'HOLD' ? 'hold' : v ? 'other' : ''; }); }
}

export class Drills {
  constructor() { this.box = $('#drills'); this.set = this.row = this.col = 0; this.flags = false; }
  get open() { return this.box.style.display === 'grid'; }
  async toggle(on = !this.open) { this.box.style.display = on ? 'grid' : 'none'; if (!on) return; if (!this.sets) { this.box.textContent = 'Loading the records'; try { this.sets = await (this.job ??= fetch('/data/drills.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })); } catch { this.job = null; this.box.textContent = 'public/data/drills.json could not be read.'; return; } this.#build(); } this.draw(); }
  #build() {
    const S = this.sets; for (const d of S) { d.met = d.rows.map((r) => r[2].reduce((n, v) => n + v[0], 0)); d.missed = d.rows.flatMap((r, i) => r[2].map((v, j) => ({ i, j, v }))).filter((c) => c.v[0] < d.reps).sort((a, b) => a.v[0] - b.v[0]); }
    this.box.textContent = ''; const top = el('header'); this.tabs = S.map((d, i) => { const b = el('button', '', d.name); b.onclick = () => this.pick(i); top.append(b); return b; }); this.flag = el('button', 'flag'); this.flag.onclick = () => this.miss(); top.append(this.flag);
    this.list = el('nav'); this.main = el('section'); this.foot = el('footer'); this.box.append(top, this.list, this.main, this.foot);
  }
  pick(i) { this.set = (i + this.sets.length) % this.sets.length; this.row = this.col = 0; this.flags = false; this.draw(); }
  step(n) { const d = this.sets[this.set]; if (this.flags) return; this.row = (this.row + n + d.rows.length) % d.rows.length; this.draw(); }
  miss() { this.flags = !this.flags && this.sets[this.set].missed.length > 0; this.col = 0; this.draw(); }
  keys(I) { if (!this.sets) return; if (I.pressed('BracketLeft')) this.pick(this.set - 1); if (I.pressed('BracketRight')) this.pick(this.set + 1); if (I.pressed('Comma')) this.step(-1); if (I.pressed('Period')) this.step(1); if (I.pressed('Slash')) this.miss(); }
  draw() {
    const d = this.sets[this.set], word = ['orders', 'rescue', 'signal', 'route'].includes(d.type), old = d.type === 'classic', unit = d.type === 'feet' ? ' m' : d.type === 'land' ? ' m/s' : ' s', val = (v) => (word ? String(v[1]).toLowerCase() : !v[0] && !['feet', 'land'].includes(d.type) ? 'none' : (v[1] / 100).toFixed(2) + unit), sum = d.met.reduce((a, b) => a + b, 0), tries = d.rows.length * d.cols.length * d.reps;
    this.tabs.forEach((b, i) => b.setAttribute('aria-pressed', i === this.set)); this.flag.textContent = d.missed.length ? `${num(d.missed.length)} with a miss` : 'No misses'; this.flag.setAttribute('aria-pressed', this.flags); this.flag.disabled = !d.missed.length;
    this.list.textContent = ''; d.rows.forEach((r, i) => { const b = el('button', d.met[i] < d.cols.length * d.reps ? 'miss' : '', r[0]); b.setAttribute('aria-pressed', !this.flags && i === this.row); b.onclick = () => { this.row = i; this.col = 0; this.flags = false; this.draw(); }; this.list.append(b); if (!this.flags && i === this.row) requestAnimationFrame(() => b.scrollIntoView({ block: 'nearest' })); });
    const cells = this.flags ? d.missed : d.rows[this.row][2].map((v, j) => ({ i: this.row, j, v })), at = cells[(this.col = Math.min(this.col, cells.length - 1))], m = this.main; m.textContent = '';
    m.append(el('h2', '', this.flags ? `${d.name}: worst first` : d.rows[this.row][0]), el('p', '', this.flags ? 'Every drill where at least one trial missed.' : `${d.rows[this.row][1]} ${num(d.met[this.row])} of ${num(d.cols.length * d.reps)} met.`)); const t = el('table'), head = el('tr'); for (const x of [this.flags ? 'Setup' : null, word ? 'Event' : 'Impact', `Met, of ${d.reps}`, d.unit[0] + d.unit.slice(1).toLowerCase()]) if (x) head.append(el('th', '', x)); t.append(head);
    cells.forEach(({ i, j, v }, k) => { const r = el('tr', `${v[0] < d.reps ? 'miss' : ''}${k === this.col ? ' on' : ''}`); if (this.flags) r.append(el('td', '', d.rows[i][0])); r.append(el('td', '', d.cols[j][0]), el('td', '', v[0]), el('td', '', val(v))); r.onclick = () => { this.col = k; const y = m.scrollTop; this.draw(); m.scrollTop = y; }; t.append(r); }); m.append(t);
    const { i, j, v } = at, extra = word ? v[3] : v[2]; this.foot.textContent = ''; this.foot.append(el('b', '', `${d.rows[i][0]}, ${d.cols[j][0].toLowerCase()}`), el('p', '', `${d.cols[j][1].replace(/([^.!?])$/, '$1.')} ${old ? `Head: ${(extra / 100).toFixed(2)} m/s.` : d.type === 'rescue' && v[1] === 'WALL' ? 'Healed through a divider.' : `${d.key}: ${extra} of ${d.reps}.`}`), el('p', 'dim', `${d.measure}: ${num(sum)} of ${num(tries)} trials in ${num(d.rows.length * d.cols.length)} drills. ${d.info}`), el('p', 'dim', '[ and ]: other set, comma and full stop: other setup, /: only misses, M: close'));
  }
}
