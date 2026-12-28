// All sound is synthesised with WebAudio — no audio files, no network.
// Granite rumble while a stone travels, a bright clack on contact,
// brush swishes while sweeping, and small chimes for scoring.

export class SoundKit {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.rumbleGain = null;
    this.rumbleFilter = null;
    this.sweepGain = null;
  }

  /** Create/resume the context. Must be called from a user gesture. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);

    // Looping filtered noise = the low granite-on-ice rumble.
    const noise = this.noiseBuffer(2);
    const rumble = this.ctx.createBufferSource();
    rumble.buffer = noise; rumble.loop = true;
    this.rumbleFilter = this.ctx.createBiquadFilter();
    this.rumbleFilter.type = 'lowpass'; this.rumbleFilter.frequency.value = 240;
    this.rumbleGain = this.ctx.createGain(); this.rumbleGain.gain.value = 0;
    rumble.connect(this.rumbleFilter).connect(this.rumbleGain).connect(this.master);
    rumble.start();

    // A second, brighter noise loop for brush swishes.
    const sweep = this.ctx.createBufferSource();
    sweep.buffer = noise; sweep.loop = true; sweep.playbackRate.value = 1.7;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.7;
    this.sweepGain = this.ctx.createGain(); this.sweepGain.gain.value = 0;
    sweep.connect(bp).connect(this.sweepGain).connect(this.master);
    sweep.start();
  }

  noiseBuffer(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      // Pinkish noise: white noise through a one-pole lowpass.
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last * 2.4;
    }
    return buf;
  }

  /** Per-frame levels: stone speed drives rumble, sweeping the swish. */
  update(speed, sweeping) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rumble = Math.min(0.30, speed / 1400);
    this.rumbleGain.gain.setTargetAtTime(speed > 6 ? rumble : 0, t, 0.08);
    this.rumbleFilter.frequency.setTargetAtTime(180 + speed * 0.9, t, 0.1);
    this.sweepGain.gain.setTargetAtTime(sweeping ? 0.16 : 0, t, 0.05);
  }

  silence() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rumbleGain.gain.setTargetAtTime(0, t, 0.05);
    this.sweepGain.gain.setTargetAtTime(0, t, 0.05);
  }

  tone(freq, dur, type = 'sine', gain = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  /** Granite clack: a short bright ping plus a woody knock. */
  clack(impact) {
    if (!this.ctx || this.muted) return;
    const v = Math.min(0.5, 0.08 + impact / 500);
    this.tone(1900 + Math.random() * 500, 0.09, 'triangle', v, 900);
    this.tone(340, 0.07, 'sine', v * 0.8, 180);
  }

  release() { this.tone(520, 0.18, 'sine', 0.07, 240); }
  click() { this.tone(880, 0.05, 'triangle', 0.08); }
  chargeTick(p) { this.tone(420 + p * 620, 0.04, 'square', 0.025); }

  score(points, forPlayer) {
    const base = forPlayer ? [523, 659, 784, 1047] : [392, 330, 262];
    base.slice(0, Math.min(base.length, 1 + points))
      .forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.15, null, i * 0.11));
  }

  fanfare(won) {
    const notes = won ? [523, 659, 784, 1047, 1319] : [440, 415, 392, 330];
    notes.forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.16, null, i * 0.16));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) this.silence();
    return this.muted;
  }
}
