// Procedural WebAudio sound: engine, SFX and a small chiptune loop.
class AudioManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.musicGain = null;
    this.musicTimer = null;
    this.musicStep = 0;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(this.ctx.destination);
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  // ---------- engine ----------
  startEngine() {
    if (!this.ctx || this.engineOsc) return;
    const ctx = this.ctx;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;

    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 60;

    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 31;

    this.engineOsc.connect(filter);
    this.engineOsc2.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();
  }

  updateEngine(speedRatio, boosting) {
    if (!this.engineOsc) return;
    const t = this.ctx.currentTime;
    const base = 55 + speedRatio * 160 + (boosting ? 40 : 0);
    this.engineOsc.frequency.setTargetAtTime(base, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(base * 0.52, t, 0.06);
    this.engineGain.gain.setTargetAtTime(0.035 + speedRatio * 0.05, t, 0.1);
  }

  stopEngine() {
    if (!this.engineOsc) return;
    try { this.engineOsc.stop(); this.engineOsc2.stop(); } catch (e) { /* already stopped */ }
    this.engineOsc = this.engineOsc2 = null;
  }

  // ---------- one-shot helpers ----------
  blip(freq, dur, type, vol, slideTo) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol || 0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  noise(dur, vol, freq) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq || 800;
    const g = ctx.createGain();
    g.gain.value = vol || 0.25;
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
  }

  countdownBeep(isGo) {
    if (isGo) this.blip(880, 0.55, 'square', 0.25);
    else this.blip(440, 0.25, 'square', 0.22);
  }
  itemPickup() { this.blip(660, 0.08, 'square', 0.15, 990); this.blip(990, 0.1, 'square', 0.12, 1320); }
  itemRoulette() { this.blip(520 + Math.random() * 200, 0.05, 'square', 0.07); }
  boost() { this.blip(200, 0.4, 'sawtooth', 0.22, 900); this.noise(0.3, 0.18, 1800); }
  hop() { this.blip(300, 0.1, 'triangle', 0.16, 500); }
  spinOut() { this.blip(500, 0.5, 'sawtooth', 0.2, 90); this.noise(0.4, 0.22, 500); }
  bonk() { this.noise(0.12, 0.2, 350); }
  shellThrow() { this.noise(0.18, 0.2, 1200); this.blip(420, 0.15, 'square', 0.12, 240); }
  star() { this.blip(523, 0.12, 'square', 0.16, 1046); this.blip(659, 0.16, 'square', 0.14, 1318); }
  lightning() { this.noise(0.7, 0.3, 2500); this.blip(1400, 0.6, 'sawtooth', 0.2, 100); }
  lapBell() { this.blip(784, 0.12, 'square', 0.18); this.blip(1046, 0.25, 'square', 0.18); }
  finishFanfare() {
    const notes = [523, 523, 523, 659, 784, 1046];
    notes.forEach((n, i) => setTimeout(() => this.blip(n, 0.22, 'square', 0.2), i * 140));
  }
  miniTurboCharge(stage) { this.blip(stage === 2 ? 900 : 700, 0.1, 'square', 0.12); }

  // ---------- music ----------
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.16;
    this.musicGain.connect(this.master);
    this.musicStep = 0;
    // upbeat 16-step loop: [melody, bass] in Hz (0 = rest)
    this.melody = [
      659, 0, 659, 0, 659, 0, 523, 659, 784, 0, 0, 0, 392, 0, 0, 0,
      523, 0, 0, 392, 0, 0, 330, 0, 440, 0, 494, 0, 466, 440, 0, 392,
    ];
    this.bass = [
      131, 0, 165, 0, 196, 0, 165, 0, 131, 0, 165, 0, 196, 0, 165, 0,
      110, 0, 131, 0, 165, 0, 131, 0, 147, 0, 175, 0, 196, 0, 175, 0,
    ];
    const stepDur = 0.135;
    this.musicTimer = setInterval(() => {
      const ctx = this.ctx, t = ctx.currentTime;
      const i = this.musicStep % this.melody.length;
      const m = this.melody[i], b = this.bass[i];
      if (m) this.note(m, stepDur * 0.9, 'square', 0.5, t);
      if (b) this.note(b, stepDur * 1.7, 'triangle', 0.8, t);
      this.musicStep++;
    }, stepDur * 1000);
  }

  note(freq, dur, type, vol, t) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.musicGain);
    o.start(t); o.stop(t + dur + 0.02);
  }

  stopMusic() {
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }
}

window.gameAudio = new AudioManager();
