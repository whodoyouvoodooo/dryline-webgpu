// Sound. Steps, slides and target pings are the FPS's own files. Every gun brings its set from the ARC9 pack: the shot, the
// first slap back from nearby walls, the long tail outdoors or the short one under a roof, the parts of its reload at the
// moments the hands do them, and its casings.
const FILES = {
  step: 'sfx-single-soft-boot-step-concrete-tap', click: 'sfx-short-dry-metallic-mechanical-switch-click',
  ping: 'sfx-short-bright-metal-target-ping', slide: 'sfx-short-cloth-slide-scuff-on-cement', whoosh: 'sfx-fast-cloth-throw-whoosh', brass: 'sfx-tiny-brass-shell-casing-tinkle-on-concrete',
  vest: 'vest-thump', plate: 'plate-ring', crack: 'knuckle-crack', rifle: 'sfx-short-sharp-rifle-crack-outdoor-echo', screen: 'sfx-smoke-canister-pop-followed-by-five-seconds-of-pressurized-hiss',
  boom: 'sfx-loud-grenade-explosion-deep-thump-crack-and-echo',
};
let ctx, out; const bufs = new Map(), jobs = new Map(), any = (l) => l[Math.floor(Math.random() * l.length)], span = ([a, b]) => a + Math.random() * (b - a);
const fetchBuf = (key, url) => { if (!ctx || jobs.has(key)) return jobs.get(key); const j = fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => ctx.decodeAudioData(b)).then((b) => bufs.set(key, b)).catch((e) => console.warn('sound', key, e)); jobs.set(key, j); return j; };
export function wake() {
  if (ctx) { ctx.resume(); return; }
  ctx = new AudioContext(); out = ctx.createDynamicsCompressor(); Object.assign(out.threshold, { value: -14 }); out.ratio.value = 5; out.attack.value = 0.002; out.release.value = 0.16; const master = ctx.createGain(); master.gain.value = 0.85; out.connect(master).connect(ctx.destination);
  for (const [k, f] of Object.entries(FILES)) fetchBuf(k, `/sounds/${f}.mp3`);
  if (GunSound.live) GunSound.live.equip(GunSound.live.i);
}
function play(key, { gain = 0.3, rate = 1, delay = 0, pan = 0, low = 0, cut = null } = {}) {
  const b = bufs.get(key); if (!ctx || !b) return null; const s = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime + delay; s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; let n = s.connect(g);
  if (low) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low; n = n.connect(f); }
  if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; n = n.connect(p); }
  n.connect(out); s.start(t); if (cut) { g.gain.setValueAtTime(gain, t + cut); g.gain.exponentialRampToValueAtTime(0.001, t + cut + 0.25); s.stop(t + cut + 0.3); } return { s, g };
}
export const say = (name, gain = 0.3, rate = 1) => { play(name, { gain, rate }); };
// A sound somewhere in the range: `d` metres off, `side` -1 left to 1 right. Far ones are quieter, duller and a little late.
// Behind a wall only the low end comes through.
export const away = (name, d, side, gain, rate = 1, wall = false) => { play(name, { gain: gain * Math.min(1, 9 / (d + 4)) * (wall ? 0.6 : 1), rate, pan: side * Math.min(0.75, d / 6), low: wall ? 850 : d > 6 ? 16000 / (1 + d * 0.05) : 0, delay: Math.min(0.15, d / 343) }); };
// Short sounds with no recording: a round into concrete or steel, one passing the ear, one whining off. Noise or a falling tone.
let hiss; const SYNTH = { concrete: ['bandpass', 1500, 0.9, 0.07, 0.34], steel: ['bandpass', 3900, 7, 0.13, 0.5], pass: ['highpass', 3000, 0.7, 0.035, 0.42] };
export function tick(kind, d, side, k = 1) {
  if (!ctx) return; const t = ctx.currentTime + Math.min(0.15, d / 343), g = ctx.createGain(), p = ctx.createStereoPanner(), [type, hz, q, len, loud] = SYNTH[kind] ?? ['', 0, 0, 0.42, 0.055], gain = loud * k * Math.min(1, 7 / (d + 3)); p.pan.value = side * Math.min(0.8, d / 4); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); let s;
  if (type) { if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate); const a = hiss.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; } s = ctx.createBufferSource(); s.buffer = hiss; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz * (0.85 + Math.random() * 0.3); f.Q.value = q; s.connect(f).connect(g); }
  else { s = ctx.createOscillator(); s.type = 'triangle'; const f = 2100 + Math.random() * 1300; s.frequency.setValueAtTime(f, t); s.frequency.exponentialRampToValueAtTime(f * 0.38, t + len); s.connect(g); }
  g.connect(p).connect(out); s.start(t, type ? Math.random() * 0.2 : undefined); s.stop(t + len + 0.02);
}
// How deep the blow in the chest is, by class: hertz, length, loudness.
const BODY = { pistol: [120, 0.09, 0.32], smg: [115, 0.08, 0.26], rifle: [92, 0.11, 0.42], marksman: [62, 0.2, 0.75], shotgun: [66, 0.19, 0.75], lmg: [82, 0.12, 0.5], launcher: [48, 0.3, 0.9] };
export class GunSound {
  constructor(data) { this.data = data; this.i = -1; GunSound.live = this; }
  // Two at a time, the shot itself first, so that a gun's models never wait in line behind the sounds of the one before it.
  #load(l) { for (const f of l ?? []) if (!jobs.has(f) && !this.queue.includes(f)) this.queue.push(f); while (this.busy < 2 && this.queue.length) this.#next(); }
  async #next() { this.busy++; const f = this.queue.shift(); await fetchBuf(f, `/guns/snd/${f}.ogg`); this.busy--; this.#load(); }
  equip(i, kind = this.kind, quiet = !!this.quiet) {
    this.i = i; this.quiet = quiet; this.kind = kind; const d = this.data[i]; this.d = d; this.queue = []; this.busy ??= 0; if (!d || !ctx) return; for (const [n, s] of Object.entries(d.sound)) if (quiet ? !/^(fire|layer|far)$/.test(n) || !d.sound.quiet : !/^quiet/.test(n)) this.#load(s.files); for (const c of Object.values(d.cue)) this.#load(c.map((x) => x[1]));
    this.size = kind === 'pistol' || kind === 'smg' ? 'small' : kind === 'rifle' || kind === 'shotgun' ? 'medium' : 'large'; this.#load(this.data.move[this.size]);
  }
  // space: { near: metres to the closest wall, side: -1 left to 1 right, roof: true under one }
  shot(space, last) {
    if (!ctx || !this.d) return; const s = this.d.sound, k = this.kind, t = ctx.currentTime, one = (x, o = {}) => x && play(any(x.files), { rate: span(x.pitch.map((v) => 1 + (v - 1) * 0.35)), ...o, gain: (o.gain ?? 0.5) * Math.min(1, x.gain) });
    const hush = this.quiet && s.quiet; one(hush ? s.quiet : s.fire, { gain: hush ? 0.5 : 0.62 }); // a suppressor has its own recordings
    const [hz, len, loud] = BODY[k] ?? BODY.rifle, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(hz * 1.9, t); o.frequency.exponentialRampToValueAtTime(hz * 0.55, t + len); g.gain.setValueAtTime(loud * (this.quiet ? 0.2 : 0.7), t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.02);
    one(hush ? s.quietlayer : s.layer, { gain: 0.5 / (1 + space.near * 0.09), delay: Math.min(0.12, (2 * space.near) / 343), pan: space.side * 0.6 });
    if (this.tail && t - this.tailAt < 0.6) { const p = this.tail.g.gain; p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(0, t + 0.09); } // one tail at a time, from the last shot
    this.tail = one(hush ? s.quietfar : space.roof ? s.inside : s.far, { gain: hush ? 0.26 : space.roof ? 0.5 : 0.4, delay: 0.015 }); this.tailAt = t; if (last) play('click', { gain: 0.16, rate: 1.7, delay: 0.05 });
  }
  // Plays whatever lies between the last moment of this clip and now.
  follow(clip, at, secs, pace = 1) {
    if (!this.d) return; if (clip !== this.clip || at < this.at) { this.clip = clip; this.at = -1; } const c = this.d.cue[clip];
    if (c) for (const [t, f] of c) { const u = secs ? t / secs : 0; if (u > this.at && u <= at + 1e-6) play(f, { gain: 0.42, rate: Math.min(1.25, pace) }); } this.at = at;
  }
  aim(on) { const x = this.d?.sound[on ? 'aim' : 'unaim']; if (x) play(any(x.files), { gain: 0.16 }); }
  rattle(k) { const l = this.data.move[this.size]; if (l) play(any(l), { gain: 0.05 + 0.11 * k, rate: 0.95 + Math.random() * 0.1 }); }
  casing(p) { const x = this.d?.sound.case; if (x) play(any(x.files), { gain: 0.13, rate: 0.95 + Math.random() * 0.12, pan: p }); else play('brass', { gain: 0.12 }); }
}
