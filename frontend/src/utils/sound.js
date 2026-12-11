const MUTE_KEY = 'aara_kallan_muted';
const VOLUME_KEY = 'aara_kallan_sound_volume';

class SoundEffects {
  constructor() {
    this.ctx = null;
    this.scratchBuffer = null;
    try {
      const rawVolume = localStorage.getItem(VOLUME_KEY);
      const savedVolume = Number(rawVolume);
      this.volume = rawVolume === null ? 0.7 : Number.isFinite(savedVolume) ? Math.min(1, Math.max(0, savedVolume)) : 0.7;
    } catch { this.volume = 0.7; }
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === 'true';
    } catch {
      this.muted = false;
    }
  }

  getContext() {
    if (this.muted || this.volume === 0 || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock() {
    if (this.muted || this.volume === 0 || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setVolume(value) {
    this.volume = Math.min(1, Math.max(0, Number(value) || 0));
    try { localStorage.setItem(VOLUME_KEY, String(this.volume)); } catch { /* Ignore */ }
    return this.volume;
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_KEY, String(this.muted));
    } catch {
      // Ignore
    }
    return this.muted;
  }

  playTone(freq, duration = 0.14, type = 'triangle', gainVal = 0.08, delay = 0) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal * this.volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  cardFlip() {
    this.playTone(440, 0.09, 'sine', 0.06, 0);
    this.playTone(660, 0.12, 'triangle', 0.06, 0.05);
  }

  /** One second of decaying white noise, reused for every scratch stroke. */
  getScratchBuffer(ctx) {
    if (!this.scratchBuffer) {
      const length = Math.ceil(ctx.sampleRate * 0.5);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      }
      this.scratchBuffer = buffer;
    }
    return this.scratchBuffer;
  }

  /** Foil-on-cardboard rasp. Called on a throttle while a stroke is moving. */
  scratch() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getScratchBuffer(ctx);
    src.playbackRate.value = 0.85 + Math.random() * 0.4;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400 + Math.random() * 1200;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.035 * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.14);
  }

  roleReveal() {
    this.playTone(523.25, 0.12, 'triangle', 0.08, 0);
    this.playTone(783.99, 0.14, 'triangle', 0.08, 0.1);
    this.playTone(1046.5, 0.3, 'sine', 0.07, 0.22);
  }

  rajaHorn() {
    this.playTone(392, 0.16, 'triangle', 0.08, 0);
    this.playTone(523.25, 0.24, 'triangle', 0.09, 0.12);
  }

  cluePing() {
    this.playTone(587.33, 0.12, 'sine', 0.06, 0);
    this.playTone(880, 0.18, 'sine', 0.06, 0.09);
  }

  caughtFanfare() {
    this.playTone(523.25, 0.14, 'triangle', 0.09, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.09, 0.11);
    this.playTone(783.99, 0.22, 'triangle', 0.1, 0.22);
    this.playTone(1046.5, 0.35, 'triangle', 0.1, 0.34);
  }

  escapedSting() {
    this.playTone(392, 0.18, 'sawtooth', 0.05, 0);
    this.playTone(349.23, 0.18, 'sawtooth', 0.05, 0.15);
    this.playTone(293.66, 0.35, 'sawtooth', 0.06, 0.3);
  }

  warnTick() {
    this.playTone(880, 0.09, 'square', 0.05, 0);
    this.playTone(880, 0.09, 'square', 0.05, 0.18);
  }

  /** Countdown tick at every alert interval; rises in pitch as the deadline closes in. */
  alertTick(urgent = false) {
    if (urgent) {
      this.playTone(988, 0.08, 'square', 0.06, 0);
      this.playTone(1319, 0.14, 'square', 0.07, 0.1);
    } else {
      this.playTone(740, 0.07, 'square', 0.04, 0);
    }
  }

  identifyTurn() {
    this.playTone(523.25, 0.12, 'triangle', 0.08, 0);
    this.playTone(659.25, 0.12, 'triangle', 0.08, 0.1);
    this.playTone(880, 0.24, 'triangle', 0.09, 0.2);
  }

  identifyCorrect() {
    this.playTone(659.25, 0.11, 'triangle', 0.09, 0);
    this.playTone(880, 0.13, 'triangle', 0.1, 0.09);
    this.playTone(1174.7, 0.3, 'triangle', 0.1, 0.2);
  }

  identifyWrong() {
    this.playTone(415.3, 0.16, 'sawtooth', 0.05, 0);
    this.playTone(311.13, 0.3, 'sawtooth', 0.06, 0.14);
  }

  selection() {
    this.playTone(660, 0.07, 'sine', 0.035);
  }

  cardExchange() {
    this.playTone(440, 0.1, 'triangle', 0.06, 0);
    this.playTone(330, 0.13, 'triangle', 0.06, 0.08);
  }

  scoreAward() {
    this.playTone(784, 0.1, 'triangle', 0.06, 0);
    this.playTone(1174.7, 0.2, 'sine', 0.07, 0.08);
  }
}

export const soundFx = new SoundEffects();
