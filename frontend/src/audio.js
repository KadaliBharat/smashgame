/**
 * Zero-dependency Web Audio API synthesizer for arcade sound effects.
 * Safely unlocks on first user gesture and fails gracefully if Web Audio is unavailable.
 */
export class AudioController {
  constructor() {
    this.enabled = true;
    this.volume = 0.65;
    this.ctx = null;
  }

  unlock() {
    if (!this.enabled || typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
  }

  _playTone({ freq, endFreq, duration, type = 'triangle', gain = 0.25, delay = 0 }) {
    if (!this.enabled || !this.ctx || this.volume <= 0.01) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gainNode = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }

      const peak = Math.max(0.001, gain * this.volume);
      gainNode.gain.setValueAtTime(peak, now);
      gainNode.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gainNode);
      gainNode.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignore Web Audio scheduling errors on locked contexts
    }
  }

  playBlaster() {
    this._playTone({ freq: 720, endFreq: 210, duration: 0.12, type: 'sawtooth', gain: 0.18 });
  }

  playRocket() {
    this._playTone({ freq: 260, endFreq: 95, duration: 0.26, type: 'sawtooth', gain: 0.26 });
  }

  playBombDrop() {
    this._playTone({ freq: 340, endFreq: 160, duration: 0.15, type: 'square', gain: 0.18 });
  }

  playExplosion() {
    this._playTone({ freq: 140, endFreq: 34, duration: 0.42, type: 'sawtooth', gain: 0.35 });
    this._playTone({ freq: 95, endFreq: 28, duration: 0.35, type: 'triangle', gain: 0.3 });
  }

  playHit() {
    this._playTone({ freq: 440, endFreq: 280, duration: 0.09, type: 'square', gain: 0.14 });
  }

  playShieldBlock() {
    this._playTone({ freq: 920, endFreq: 1320, duration: 0.11, type: 'sine', gain: 0.16 });
  }

  playPickup() {
    this._playTone({ freq: 523, endFreq: 784, duration: 0.12, type: 'triangle', gain: 0.22 });
    this._playTone({ freq: 784, endFreq: 1046, duration: 0.14, type: 'triangle', gain: 0.22, delay: 0.09 });
  }

  playCountdownBeep(isStart = false) {
    if (isStart) {
      this._playTone({ freq: 880, endFreq: 1046, duration: 0.28, type: 'triangle', gain: 0.28 });
    } else {
      this._playTone({ freq: 520, endFreq: 520, duration: 0.14, type: 'sine', gain: 0.22 });
    }
  }

  playElimination() {
    this._playTone({ freq: 587, endFreq: 880, duration: 0.16, type: 'triangle', gain: 0.24 });
    this._playTone({ freq: 880, endFreq: 1175, duration: 0.2, type: 'triangle', gain: 0.24, delay: 0.11 });
  }

  playVictory() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => {
      this._playTone({ freq: n, duration: 0.22, type: 'triangle', gain: 0.26, delay: idx * 0.12 });
    });
  }

  playDefeat() {
    const notes = [440, 392, 349, 261];
    notes.forEach((n, idx) => {
      this._playTone({ freq: n, duration: 0.24, type: 'sawtooth', gain: 0.18, delay: idx * 0.15 });
    });
  }
}
