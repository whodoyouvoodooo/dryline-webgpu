// What the player is told about the squad: names over heads, who is in the fight, what they radio, hits taken, smoke in the eyes.
import * as THREE from 'three/webgpu';
const $ = (s) => document.querySelector(s), WORD = { ADVANCE: 'advancing', HOLD: 'holding', SEARCH: 'searching', REGROUP: 'falling back' };

export class SquadHud {
  constructor(squad) {
    this.squad = squad; this.v = new THREE.Vector3(); const make = (to, html) => { const d = document.createElement('div'); d.innerHTML = html; $(to).append(d); return d; };
    this.chips = squad.units.map((u) => make('#team', `<span>${u.name[0] + u.name.slice(1).toLowerCase()}</span><i><b></b></i>`)); this.labels = squad.units.map(() => make('#tags', ''));
  }
  step(camera, { show, top, thick }) {
    const s = this.squad, t = s.team, on = show && s.on, fight = on && (t.live || t.rest > 0); $('#team').style.display = fight ? 'flex' : 'none'; $('#you').style.display = fight ? '' : 'none';
    if (fight) {
      s.units.forEach((u, i) => { const c = this.chips[i]; c.className = !u.hp ? 'out' : u.active ? 'in' : ''; c.querySelector('b').style.width = `${u.hp}%`; });
      $('#you b').textContent = t.you; $('#you span').textContent = [t.screen ? 'T: smoke' : '', t.bait ? 'Y: decoy' : ''].filter(Boolean).join(', ') || 'Smoke and decoy used';
    }
    const line = t.rest > 0 ? t.end : t.subtitle > 0 ? t.line : fight && t.silence > 1 ? `They have lost you. ${Math.ceil(12 - t.silence)} s to get away` : !t.live && t.brief > 0 && s.book.drills ? t.briefing : fight ? `Squad ${WORD[t.objective] ?? 'in contact'}` : ''; $('#radio').textContent = on ? line || '' : ''; $('#radio').style.display = on && line ? '' : 'none';
    $('#hurt').style.opacity = on ? Math.min(1, Math.max(0, t.hurt) * 2.4) : 0; $('#fog').style.opacity = on && !top ? thick * 0.8 : 0;
    s.units.forEach((u, i) => { const l = this.labels[i], p = this.v.set(u.p[0], u.p[1] + 2.02 - 0.5 * u.walk.low, u.p[2]).project(camera), off = !on || top || !u.label || p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1; l.hidden = off; if (off) return; if (l.textContent !== u.label) l.textContent = u.label; l.className = u.fire > 0 || u.aiming > 0 ? 'hot' : ''; l.style.left = `${(p.x * 0.5 + 0.5) * innerWidth}px`; l.style.top = `${(0.5 - p.y * 0.5) * innerHeight}px`; });
  }
}
