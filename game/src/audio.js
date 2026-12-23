// audio.js — tiny synthesized sound: engine hum, item chimes, drift squeal.
// Everything is oscillators; the game ships no audio files. Starts on the
// first user gesture, as browsers require, and M mutes it.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.engineGain = null;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.engine = this.ctx.createOscillator();
    this.engine.type = 'sawtooth';
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    this.engine.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
    this.engine.start();
  }

  setEngine(speedRatio, racing) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedRatio * 165;
    this.engine.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineGain.gain.setTargetAtTime(this.muted || !racing ? 0 : 0.028 + speedRatio * 0.03, t, 0.08);
  }

  blip(freq, dur = 0.12, type = 'square', vol = 0.06, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  countBeep(final) { this.blip(final ? 880 : 440, final ? 0.4 : 0.16, 'square', 0.07); }
  pickup() { this.blip(660, 0.09, 'square', 0.05); setTimeout(() => this.blip(990, 0.12, 'square', 0.05), 70); }
  boost() { this.blip(300, 0.45, 'sawtooth', 0.06, 1200); }
  shieldUp() { this.blip(520, 0.25, 'sine', 0.07, 780); }
  spin() { this.blip(700, 0.5, 'triangle', 0.07, 140); }
  bump() { this.blip(120, 0.1, 'square', 0.06, 70); }
  lap() { this.blip(784, 0.12, 'square', 0.05); setTimeout(() => this.blip(1046, 0.2, 'square', 0.05), 110); }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.blip(f, 0.28, 'square', 0.06), i * 140));
  }
}
