// Firing, reloading, recoil and aiming. Timings and recoil shape ported from the Dryline FPS (game-24, trigger.js).
// `pitch`, `yaw` and `recoil` are the aim's own recoil. The gun's and the camera's are in guns/handling.js.
import { sidearm, selective } from './guns/gun.js';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), shotgun = (i) => i === 8 || i === 9 || (i >= 44 && i <= 47);

export class Trigger {
  constructor(guns, say, hooks) {
    this.guns = guns; this.say = say; this.hooks = hooks; this.live = -1; this.modes = {}; this.ammo = guns.kit.map((a) => a[2]);
    Object.assign(this, { zoom: 0, run: 0, move: 0, draw: 0, load: 0, check: 0, age: 8, left: 0, reloadTime: 1, shell: false, firstInsert: true, phase: 0, spread: 0, wait: 0, pv: 0, tac: 0, tap: 0, high: 0, breath: 1, rested: 0, stuck: 0, pitch: 0, yaw: 0, recoil: 0, hit: 0, travel: 0, heat: 0, burst: 0, held: 0, buffer: 0, lastStep: 0 });
  }

  // One shot a pull, or as long as it is held. Each gun remembers how it was left.
  auto(k = this.live) { return k >= 0 && (this.modes[k] ?? this.guns.kit[k][1] === 'AUTO'); }
  select() { const k = this.live; if (k < 0 || !selective(k, this.guns.kit)) return false; this.modes[k] = !this.auto(k); this.held = 0; this.wait = Math.max(this.wait, 0.09); this.say('click', 0.34, this.modes[k] ? 1.75 : 1.5); return true; }

  #reload(k, more = false) {
    const c = this.guns.rack[k].clips; this.firstInsert = !more; this.check = 0; this.shell = k === 9 || k === 46 || k === 50;
    const [, , secs] = this.shell ? c.reload_loop || c.reload : (this.left && c.reload_short) || c.reload;
    this.load = this.reloadTime = (this.guns.kitOf(k).load ?? 1) * (this.shell ? (k === 9 ? 0.52 : k === 50 ? 0.65 : 0.74) : Math.min(4.5, secs * (this.left ? 0.68 : 0.78)));
    
  }

  // Hands free: the gun is away. Only movement goes on.
  rest(dt, inp, player) {
    const w = player.walk; Object.assign(this, { load: 0, check: 0, held: 0, buffer: 0, age: 8, recoil: 0, pitch: this.pitch * Math.exp(-dt * 14), yaw: this.yaw * Math.exp(-dt * 14), travel: Math.max(0, this.travel - dt * 6) }); this.zoom = this.travel; this.hit -= dt;
    const running = this.#going(dt, inp, player); this.#sprint(dt, inp, running, player); this.run += (Number(running) - this.run) * (1 - Math.exp(-dt * 6)); this.#stride(dt, player);
  }

  // Sprinting needs somewhere to go: a wall ends it within a quarter of a second.
  #going(dt, inp, player) {
    const w = player.walk, want = w.dive <= 0 && inp.sprint && inp.forward > 0.35 && w.low < 0.25 && w.slide <= 0, sp = Math.hypot(player.v[0], player.v[2]);
    this.stuck = want && player.ground && sp < 1.4 ? this.stuck + dt : sp > 2 || !want ? 0 : this.stuck; return want && this.stuck < 0.22;
  }
  // The tactical sprint, on a double press: about four seconds of breath, back in five. A jump, a landing or a slide doesn't end it.
  #sprint(dt, inp, running, player) {
    const w = player.walk, on = inp.sprint && inp.forward > 0.35 && !inp.aim && w.dive <= 0 && this.stuck < 0.22;
    if (inp.dash) { if (this.tap > 0 && this.breath > 0.22) this.tac = 1; this.tap = 0.32; } this.tap -= dt; if (!on && this.tap < 0) this.tac = 0;
    if (this.tac && running) { this.breath -= dt / 4.2; this.rested = 0.5; if (this.breath <= 0) { this.breath = 0; this.tac = 0; this.rested = 0.9; } } else if (w.slide <= 0 && (this.rested -= dt) < 0) this.breath = Math.min(1, this.breath + dt / 5);
    this.high += (Number(running && !!this.tac) - this.high) * (1 - Math.exp(-dt * 9));
  }

  #stride(dt, player) {
    const w = player.walk, sp = Math.hypot(player.v[0], player.v[2]); this.move = Math.min(1, sp / 5.3);
    if (player.ground && w.slide <= 0 && w.dive <= 0) { 
      this.phase += dt * Math.min(sp * 1.76, 10.45 + Math.max(0, sp - 5.95) * 0.69); const beat = player.footBeat || 0, contact = beat !== (this.footBeat || 0), gap = this.phase - this.lastStep; this.footBeat = beat; // at a run the feet themselves say when they land
      if (gap > (sp > 4.8 && beat ? (contact ? 1.5 : 4.55) : 3.14)) { this.lastStep = this.phase; this.say('step', (0.14 + this.run * 0.09) * (1 - 0.51 * w.low * Math.min(1, player.lowFX || 0)), 0.93 - 0.075 * this.run + Math.random() * 0.15); } }
  }

  // A knife: cuts that alternate from side to side and end high to low, and a slower, deeper stab on the aim button.
  #cut(dt, inp, player, a, k) {
    this.travel = this.zoom = 0; this.left = a[2]; if (inp.stab) this.deep = 0.2; else this.deep = (this.deep ?? 0) - dt; const go = this.held > 0 || inp.fire, clips = this.guns.rack[k].clips;
    if ((go || this.deep > 0) && this.wait <= 0 && this.draw < 0.12 && this.guns.wanted === k) { const heavy = this.deep > 0; this.turn = heavy ? 0 : this.age > 1.1 ? 0 : ((this.turn ?? 0) + 1) % 3; this.cut = heavy ? 'stab' : ['shoot1', 'slash2', 'slash3'][this.turn]; this.held = this.deep = this.check = this.draw = this.age = 0; this.buffer = 0.19; this.wait = heavy ? clips.stab[2] * 0.94 : a[3]; this.hooks.cut({ heavy, high: this.cut === 'slash3', stroke: this.cut }); }
    const running = this.#going(dt, inp, player) && !this.buffer && this.age > 0.4; this.#sprint(dt, inp, running, player); this.run += (Number(running) - this.run) * (1 - Math.exp(-dt * (running ? 11 : 18))); if (running) this.check = 0; this.#stride(dt, player);
  }

  step(dt, inp, player) {
    const g = this.guns, w = player.walk;
    if (g.current < 0) return;
    if (g.current !== this.live) {
      if (this.live >= 0) this.ammo[this.live] = this.left;
      this.live = g.current; this.left = this.ammo[this.live]; Object.assign(this, { travel: 0, burst: 0, pitch: 0, yaw: 0, heat: 0, age: 8, load: 0, check: 0, draw: 0.43 * g.kit[this.live][9], wait: 0.24 }); 
    }
    const k = this.live, a = g.kitOf(k), clips = g.rack[k].clips, pistol = sidearm(k);
    this.draw = Math.max(0, this.draw - dt); this.wait -= dt; this.hit -= dt; this.age += dt; this.spread *= Math.exp(-dt * 7); this.heat = Math.max(0, this.heat - dt * 2.25);
    if (this.age > (pistol ? 0.062 : Math.min(0.18, a[3] + 0.032))) { const k2 = pistol ? 420 : 190, n = Math.ceil(dt * 200), h = dt / n; for (let j = 0; j < n; j++) { this.pv += (-k2 * this.pitch - 1.35 * Math.sqrt(k2) * this.pv) * h; this.pitch += this.pv * h; } this.yaw *= Math.exp(-dt * (pistol ? 26 : 14)); if (this.age > 0.31) this.burst = 0; } else this.pv = 0; // comes back a touch too far, then settles
    this.recoil *= Math.exp(-dt * 21);
    this.check = Math.max(0, this.check - dt);
    if (inp.inspect && this.draw <= 0) this.check = this.check > 0 ? 0 : clips.lookat01[2];
    if (inp.aim || inp.fire || this.load > 0) this.check = 0;
    if (this.left > a[2]) this.left = a[2]; // a smaller magazine than before
    if (inp.press) this.held = 0.155; else this.held -= dt;
    this.buffer = inp.fire || this.held > 0 ? 0.19 : Math.max(0, this.buffer - dt);
    if (this.load > 0) {
      this.load = Math.max(0, this.load - dt);
      if (this.load <= 0) { this.left = this.shell ? this.left + 1 : a[2]; if (this.shell && this.left < a[2] && !inp.fire) this.#reload(k, true); }
      else if ((inp.press || (inp.fire && this.shell)) && this.left > 0 && this.load > 0.18) { this.load = 0; this.wait = 0.08; }
    } else if (a[1] !== 'BLADE' && (inp.reload || (!this.left && this.wait <= 0)) && this.left < a[2] && this.draw <= 0) this.#reload(k);
    if (a[1] === 'BLADE') return this.#cut(dt, inp, player, a, k);
    const aim = inp.aim && !(k >= 37 && k <= 43) && this.load <= 0 && this.draw <= 0;
    this.travel = clamp(this.travel + (dt * a[5] * (pistol ? 1.22 : 1.08) * (aim ? 1 : -1.26)) / 3.52, 0, 1);
    this.zoom = this.travel * this.travel * (3 - 2 * this.travel);
    const running = this.#going(dt, inp, player) && !inp.aim && !this.buffer && this.age > 0.28;
    this.#sprint(dt, inp, running, player); this.run += (Number(running) - this.run) * (1 - Math.exp(-dt * (running ? 11 : 18))); if (running) this.check = 0;
    if ((this.held > 0 || (inp.fire && this.auto(k))) && this.left && this.load <= 0 && this.wait <= 0 && this.draw < 0.16 && this.run < 0.29 && g.wanted === k) {
      this.held = 0; this.check = this.draw = 0; this.left--; this.wait = (k === 6 ? 0.108 : k === 67 && this.auto(k) ? 0.078 : a[3]) + Math.max(-dt * 0.88, this.wait); this.age = 0;
      this.hooks.shot({ pellets: a.pellets ?? (shotgun(k) ? 9 : 1), spread: (a.spreads ?? 1) * (a.hip ?? 1) * (1 - this.zoom) * (0.002 + 0.011 * this.move + 0.014 * this.spread), left: !!clips.left && this.left % 2 === 1, burst: this.burst + 1, power: a[4], zoom: this.zoom, last: this.left === 0 });
      const kick = a[4] * (w.low > 0.45 ? 0.76 : 1) * (1 - 0.32 * this.zoom), limit = a[4] * 6; this.heat = Math.min(1, this.heat + 0.28); this.burst++;
      this.pitch = Math.min(limit, this.pitch + kick * (0.35 + 0.53 * this.heat) * (1 - this.pitch / limit));
      this.yaw = this.yaw * 0.83 + kick * (Math.sin(this.burst * 0.91 + k * 1.71) * 0.22 + (Math.random() - 0.5) * 0.045);
      this.recoil = kick * (pistol ? 1.38 : this.burst === 1 ? 1.04 : 0.66); this.spread = Math.min(1, this.spread + 0.53);
    }
    this.#stride(dt, player);
  }
}
