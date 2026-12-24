// What each of the four remembers of you, from one drill to the next: how you beat them, with what, and how often they beat you. It gives
// them a name of their own, hardens them against what they know, and is what they talk about when they see you again.
// Ported from fps-nemesis-system-simulation (memory.ts), cut down to what four people on a range can live through.
const KEY = 'dryline-grudge', LEVELS = [0, 18, 40, 65, 85], WORD = { pistol: 'pistol', smg: 'submachine gun', rifle: 'rifle', marksman: 'long rifle', shotgun: 'shotgun', lmg: 'machine gun', launcher: 'rocket', fist: 'fists', blade: 'knife' }, FRESH = () => ({ met: 0, downs: 0, wins: 0, harm: {}, last: null, saw: 0, grudge: 0, heads: 0 }), pick = (l) => l[Math.floor(Math.random() * l.length)];
export class Grudge {
  constructor(squad) { this.squad = squad; this.on = true; this.book = {}; try { this.book = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* a fresh start */ } for (const u of squad.units) this.book[u.name] = { ...FRESH(), ...this.book[u.name] }; this.spoke = new Set(); }
  of(u) { return this.book[u.name]; }
  level(u) { const g = this.of(u).grudge; return LEVELS.filter((x) => g >= x).length - 1; }
  #add(u, n) { const m = this.of(u); m.grudge = Math.max(0, Math.min(100, m.grudge + n)); }
  // A name earned by what happened to them.
  title(u) { const m = this.of(u), worst = Object.entries(m.harm).sort((a, b) => b[1] - a[1])[0]; if (!this.on) return ''; if (m.wins >= 3) return 'your bane'; if (m.heads >= 4) return 'the hard-headed'; if (m.downs >= 6) return 'the undying'; if (worst?.[1] >= 320) return { fist: 'the unbroken', blade: 'the scarred', launcher: 'the fireproof' }[worst[0]] ?? 'the bulletproof'; if (m.saw >= 8) return 'the grieving'; if (this.level(u) >= 3) return 'the vengeful'; if (m.downs >= 2) return 'the scarred'; return ''; }
  // How much of a blow still gets through: up to a third less from what they have met often.
  thick(u, kind) { if (!this.on) return 1; const m = this.of(u); return 1 - Math.min(0.32, (m.harm[kind] ?? 0) / 1600 + m.downs * 0.008); }
  // How steady the hand is: the longer the memory, the closer the shots.
  aim(u) { return this.on ? 1 - 0.07 * this.level(u) : 1; }
  taunt(u) {
    const m = this.of(u), l = []; if (m.wins) l.push(m.wins > 1 ? `Put you down ${m.wins} times. Once more.` : 'I put you down before. Remember?'); if (m.downs) l.push(m.downs > 2 ? `${m.downs} times you left me lying there.` : 'You left me for dead.'); if (m.last && m.downs) l.push(`That ${WORD[m.last]} will not save you twice.`); if (m.saw > 2) l.push('You will answer for all of them.'); return l.length ? pick(l) : '';
  }
  hit(u, kind, amount, head) { const m = this.of(u); m.harm[kind] = Math.round((m.harm[kind] ?? 0) + amount); m.last = kind; if (head) m.heads++; this.#add(u, amount * 0.05); if (!this.spoke.has(u.id) && u.hp) { this.spoke.add(u.id); m.met++; const s = this.taunt(u); if (s && this.on) return s; } return ''; }
  down(u) { this.of(u).downs++; this.#add(u, 9); for (const o of this.squad.units) if (o !== u && o.hp) { this.of(o).saw++; this.#add(o, 4); } }
  // The drill is over. `won`: they got you, `who` last hit you.
  over(won, who) { if (won && who) { this.of(who).wins++; this.#add(who, -14); } else for (const u of this.squad.units) this.#add(u, -1); this.spoke.clear(); this.save(); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.book)); } catch { /* private window */ } }
  clear() { for (const u of this.squad.units) this.book[u.name] = FRESH(); this.save(); }
  panel(el) {
    const make = (t, s) => { const e = document.createElement(t); if (s) e.textContent = s; return e; }, box = make('div'); box.className = 'tune'; const list = make('p'), show = () => { list.textContent = this.squad.units.map((u) => { const m = this.of(u), t = this.title(u); return `${u.name[0] + u.name.slice(1).toLowerCase()}${t ? ` ${t}` : ''}: down ${m.downs}, got you ${m.wins}, grudge ${Math.round(m.grudge)}`; }).join('. ') + '.'; };
    const l = make('label'), i = Object.assign(make('input'), { type: 'checkbox', checked: this.on }); i.onchange = () => { this.on = i.checked; show(); }; l.append(i, ' They remember you between drills'); const b = make('button', 'Make them forget'); b.onclick = () => { this.clear(); show(); }; box.append(l, b); el.append(make('h2', 'Memory of the squad'), list, box); show(); this.show = show;
  }
}
