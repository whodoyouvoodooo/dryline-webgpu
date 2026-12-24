// Steps, the switch, knocks, and the hum of the lamps, each with the echo of the room she is in.
export class Ears {
  wake(room) {
    if (this.c) { this.c.resume(); return; } const c = (this.c = new AudioContext()), out = (this.out = c.createGain()); out.gain.value = 0.8; out.connect(c.destination); this.bufs = {};
    for (const [k, f] of [['step', 'sfx-single-soft-boot-step-concrete-tap'], ['click', 'sfx-short-dry-metallic-mechanical-switch-click'], ['clank', 'sfx-short-metal-clank-concrete']]) fetch(`/sounds/${f}.mp3`).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).then((b) => (this.bufs[k] = b)).catch(() => {});
    const n = c.sampleRate * 2.6, ir = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const a = ir.getChannelData(ch); let low = 0; for (let i = 0; i < n; i++) { const t = i / n; low += ((Math.random() * 2 - 1) * (1 - t) ** 3.4 - low) * (0.5 - 0.42 * t); a[i] = low; } } const hall = (this.hall = c.createConvolver()); hall.buffer = ir; this.wet = c.createGain(); hall.connect(this.wet).connect(out);
    const hum = (this.hum = c.createGain()); hum.gain.value = 0; for (const [f, g] of [[100, 0.5], [200, 0.28], [300.6, 0.1], [401, 0.06]]) { const o = c.createOscillator(), a = c.createGain(); o.frequency.value = f; a.gain.value = g; o.connect(a).connect(hum); o.start(); } const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; hum.connect(f).connect(out); this.room(room);
  }
  room(s) { if (!this.c) return; const t = this.c.currentTime; this.wet.gain.setTargetAtTime(s.echo * 1.6, t, 0.12); this.hum.gain.setTargetAtTime(0.02 - s.echo * 0.012, t, 0.3); }
  play(k, gain, rate) { const b = this.bufs?.[k]; if (!b) return; const s = this.c.createBufferSource(), g = this.c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g); g.connect(this.out); g.connect(this.hall); s.start(); }
  step(k) { this.play('step', k, 0.86 + Math.random() * 0.2); }
  click(on) { this.play('click', 0.35, on ? 1.35 : 1.15); }
  knock(k) { this.play('clank', 0.1 + 0.4 * k, 1.5 + Math.random() * 0.3); }
}
