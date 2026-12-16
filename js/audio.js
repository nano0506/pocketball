(function (PF) {
// Authentic 8-bit Famicom / NES Chiptune Audio Synthesizer (Lunar Ball style!)
class RetroChiptuneEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastClackTime = 0;
    this.lastCushionTime = 0;
    this.lastPowerTick = 0;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  playPowerTick(power01) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPowerTick < 0.065) return;
    this.lastPowerTick = now;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(240 + power01 * 560, now);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  playStrike(power01) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Punchy triangle pitch drop + crisp square click
    const tri = this.ctx.createOscillator();
    const tg = this.ctx.createGain();
    tri.type = 'triangle';
    tri.frequency.setValueAtTime(260 + power01 * 220, now);
    tri.frequency.exponentialRampToValueAtTime(55, now + 0.08);
    tg.gain.setValueAtTime(0.28, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    tri.connect(tg);
    tg.connect(this.ctx.destination);
    tri.start(now);
    tri.stop(now + 0.09);

    this._noiseBurst(0.03, 2200, 0.09 + power01 * 0.12);
  }

  playClack(intensity) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastClackTime < 0.022) return;
    this.lastClackTime = now;

    const vol = Math.min(0.18, Math.max(0.03, intensity * 0.18));
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    const base = 1050 + Math.random() * 260;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.setValueAtTime(base * 0.55, now + 0.015);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.038);
  }

  playCushion(intensity) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCushionTime < 0.028) return;
    this.lastCushionTime = now;

    const vol = Math.min(0.2, Math.max(0.04, intensity * 0.2));
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.055);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.064);
  }

  playBumper() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1318.5, now + 0.03);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playPocket(comboIndex = 1, isSpecial = false) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Classic Lunar Ball descending warp-blip + ascending NES coin chime!
    const warp = this.ctx.createOscillator();
    const wg = this.ctx.createGain();
    warp.type = 'square';
    warp.frequency.setValueAtTime(520, now);
    warp.frequency.exponentialRampToValueAtTime(130, now + 0.09);
    wg.gain.setValueAtTime(0.12, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    warp.connect(wg);
    wg.connect(this.ctx.destination);
    warp.start(now);
    warp.stop(now + 0.1);

    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
    const f1 = scale[Math.min(scale.length - 1, Math.max(0, comboIndex - 1))];
    const f2 = isSpecial ? f1 * 1.5 : f1 * 1.25;

    [f1, f2].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      const t = now + 0.06 + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  playScratch() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    [311.13, 277.18, 220].forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      const t = now + idx * 0.085;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.1);
    });
  }

  playExplosion() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.28);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.31);

    this._noiseBurst(0.28, 700, 0.22);
  }

  playUpgrade() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      const t = now + idx * 0.048;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.095, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  playRoundClear() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const seq = [
      [523.25, 0.0, 0.09],
      [659.25, 0.09, 0.09],
      [783.99, 0.18, 0.09],
      [1046.5, 0.27, 0.16],
      [783.99, 0.44, 0.09],
      [1046.5, 0.54, 0.3],
    ];
    for (const [f, offset, dur] of seq) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      const t = now + offset;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  }

  playClick() {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.setValueAtTime(620, now + 0.015);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.036);
  }

  _noiseBurst(duration, cutoffFreq, volume) {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    // Stepped 8-bit crunchy LFSR-like noise
    let hold = 0;
    for (let i = 0; i < length; i++) {
      if (i % 4 === 0) hold = Math.random() * 2 - 1;
      data[i] = hold * Math.exp(-i / (length * 0.4));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoffFreq;

    const gain = this.ctx.createGain();
    gain.gain.value = volume;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }
}

PF.sound = new RetroChiptuneEngine();
})(window.PF = window.PF || {});
