export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuf = null;
  }
  init() {
    if (this.ctx) return;
    const AC = typeof AudioContext !== 'undefined' ? AudioContext : null;
    if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { this.ctx = null; }
  }
  tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  noise(dur, vol, freq) {
    if (!this.ctx || this.muted) return;
    if (!this.noiseBuf) {
      this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(this.ctx.destination);
    src.start(t0); src.stop(t0 + dur);
  }
  play(name) {
    switch (name) {
      case 'place': this.tone(240, 0.09, 'square', 0.12, 170); break;
      case 'explode': this.noise(0.4, 0.35, 900); this.tone(90, 0.35, 'sine', 0.3, 40); break;
      case 'power':
        this.tone(520, 0.08, 'square', 0.1);
        setTimeout(() => this.tone(780, 0.1, 'square', 0.1), 70);
        break;
      case 'die': this.tone(420, 0.45, 'sawtooth', 0.14, 70); break;
      case 'win':
        [440, 554, 659, 880].forEach((f, i) => setTimeout(() => this.tone(f, 0.12, 'square', 0.09), i * 90));
        break;
    }
  }
}
