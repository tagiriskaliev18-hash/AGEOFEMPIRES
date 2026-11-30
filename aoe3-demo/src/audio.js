/* ============================================================================
 * AGE OF EMPIRES III: REMASTERED DEMO — Procedural Web Audio Synthesizer
 * Zero external audio files — crisp colonial foley, gunpowder & brass fanfares
 * ============================================================================ */
window.AOE3 = window.AOE3 || {};

(function (NS) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.enabled = true;
      this.masterGain = null;
      this.noiseBuffer = null;
      this.lastPlay = {};
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.42;
        this.masterGain.connect(this.ctx.destination);
        this._buildNoiseBuffer();
      } catch (e) {
        this.ctx = null;
      }
    }

    _buildNoiseBuffer() {
      if (!this.ctx) return;
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    setEnabled(val) {
      this.enabled = !!val;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.enabled ? 0.42 : 0.0001, this.ctx.currentTime, 0.03);
      }
    }

    _throttle(key, minGapMs) {
      const now = performance.now();
      if (this.lastPlay[key] && now - this.lastPlay[key] < minGapMs) return false;
      this.lastPlay[key] = now;
      return true;
    }

    play(name, vol = 1.0) {
      if (!this.enabled) return;
      if (!this.ctx) this.init();
      if (!this.ctx || this.ctx.state === 'suspended') return;
      const t = this.ctx.currentTime;
      const v = Math.max(0.05, Math.min(1.2, vol));

      switch (name) {
        case 'musket':
          if (!this._throttle('musket', 55)) return;
          this._playMusket(t, v);
          break;
        case 'crackshot':
          this._playCrackshot(t, v);
          break;
        case 'cannon':
          if (!this._throttle('cannon', 90)) return;
          this._playCannon(t, v);
          break;
        case 'explosion':
          if (!this._throttle('explosion', 90)) return;
          this._playExplosion(t, v);
          break;
        case 'melee':
          if (!this._throttle('melee', 75)) return;
          this._playMelee(t, v);
          break;
        case 'gather':
          if (!this._throttle('gather', 260)) return;
          this._playGather(t, v * 0.45);
          break;
        case 'build':
          if (!this._throttle('build', 280)) return;
          this._playBuild(t, v * 0.55);
          break;
        case 'click':
          this._playClick(t, v * 0.55);
          break;
        case 'order':
          if (!this._throttle('order', 80)) return;
          this._playOrder(t, v * 0.65);
          break;
        case 'attack_order':
          if (!this._throttle('attack_order', 110)) return;
          this._playDrumTap(t, v * 0.75);
          break;
        case 'shipment_ready':
          this._playFanfare(t, [392, 523.25, 659.25], 0.14, v * 0.7);
          break;
        case 'shipment_arrive':
          this._playFanfare(t, [392, 493.88, 587.33, 783.99], 0.12, v * 0.85);
          break;
        case 'age_up':
          this._playFanfare(t, [261.63, 329.63, 392, 523.25, 659.25], 0.14, v * 0.95);
          break;
        case 'treasure':
          this._playFanfare(t, [523.25, 659.25, 783.99, 1046.5], 0.08, v * 0.7);
          break;
        case 'alert':
          if (!this._throttle('alert', 2500)) return;
          this._playFanfare(t, [440, 349.23, 440], 0.13, v * 0.7);
          break;
        case 'bell':
          this._playBell(t, v * 0.9);
          break;
        case 'victory':
          this._playFanfare(t, [261.63, 329.63, 392, 523.25, 659.25, 783.99], 0.15, v);
          break;
        case 'defeat':
          this._playFanfare(t, [392, 349.23, 311.13, 261.63], 0.24, v * 0.85);
          break;
        case 'error':
          this._playTone(t, 165, 130, 0.16, 'sawtooth', 0.25 * v);
          break;
      }
    }

    _playNoise(t, duration, filterFreq, filterType, gainPeak, q = 1.0) {
      if (!this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(filterFreq, t);
      filter.Q.value = q;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(gainPeak, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + duration + 0.02);
    }

    _playTone(t, freqStart, freqEnd, duration, type, gainPeak) {
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, t);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + duration);
      }
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(gainPeak, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    }

    _playMusket(t, v) {
      // Crisp flintlock crack + short black-powder snap
      const pitchJitter = 0.88 + Math.random() * 0.24;
      this._playNoise(t, 0.16, 1700 * pitchJitter, 'bandpass', 0.34 * v, 0.8);
      this._playNoise(t, 0.09, 3600, 'highpass', 0.22 * v, 0.7);
      this._playTone(t, 240 * pitchJitter, 68, 0.09, 'triangle', 0.26 * v);
    }

    _playCrackshot(t, v) {
      this._playNoise(t, 0.28, 2200, 'bandpass', 0.55 * v, 1.1);
      this._playTone(t, 520, 95, 0.22, 'sawtooth', 0.32 * v);
      this._playTone(t + 0.05, 880, 440, 0.2, 'sine', 0.16 * v);
    }

    _playCannon(t, v) {
      // Deep black-powder boom + low punch
      this._playTone(t, 125, 32, 0.42, 'sine', 0.62 * v);
      this._playNoise(t, 0.48, 420, 'lowpass', 0.52 * v, 0.9);
      this._playNoise(t, 0.15, 1100, 'bandpass', 0.25 * v, 0.7);
    }

    _playExplosion(t, v) {
      this._playTone(t, 92, 26, 0.5, 'triangle', 0.52 * v);
      this._playNoise(t, 0.55, 340, 'lowpass', 0.5 * v, 0.8);
    }

    _playMelee(t, v) {
      const f = 900 + Math.random() * 500;
      this._playTone(t, f, f * 0.55, 0.08, 'triangle', 0.16 * v);
      this._playNoise(t, 0.07, 2600, 'bandpass', 0.18 * v, 2.2);
    }

    _playGather(t, v) {
      this._playTone(t, 320 + Math.random() * 80, 140, 0.06, 'triangle', 0.22 * v);
      this._playNoise(t, 0.05, 1300, 'bandpass', 0.14 * v, 1.2);
    }

    _playBuild(t, v) {
      this._playTone(t, 260, 180, 0.07, 'square', 0.12 * v);
      this._playNoise(t, 0.06, 900, 'bandpass', 0.16 * v, 1.5);
    }

    _playClick(t, v) {
      this._playTone(t, 640, 480, 0.045, 'triangle', 0.18 * v);
    }

    _playOrder(t, v) {
      this._playTone(t, 440, 587, 0.07, 'triangle', 0.14 * v);
    }

    _playDrumTap(t, v) {
      // Colonial marching snare double-tap
      this._playNoise(t, 0.08, 1200, 'bandpass', 0.25 * v, 1.4);
      this._playTone(t, 190, 110, 0.08, 'triangle', 0.24 * v);
      this._playNoise(t + 0.09, 0.12, 1100, 'bandpass', 0.3 * v, 1.2);
      this._playTone(t + 0.09, 175, 95, 0.11, 'triangle', 0.28 * v);
    }

    _playBell(t, v) {
      [523.25, 1046.5, 1568].forEach((freq, i) => {
        this._playTone(t, freq, freq * 0.996, 1.1 / (i + 1), 'sine', (0.26 / (i + 1)) * v);
        this._playTone(t + 0.32, freq, freq * 0.996, 1.0 / (i + 1), 'sine', (0.22 / (i + 1)) * v);
      });
    }

    _playFanfare(t, notes, stepSec, v) {
      notes.forEach((freq, idx) => {
        const start = t + idx * stepSec;
        const dur = idx === notes.length - 1 ? stepSec * 2.8 : stepSec * 1.15;
        // Warm brass harmonic pair
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        osc1.type = 'sawtooth';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(freq, start);
        osc2.frequency.setValueAtTime(freq * 0.5, start);
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1600, start);
        filter.frequency.exponentialRampToValueAtTime(950, start + dur);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.2 * v, start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        osc1.start(start);
        osc2.start(start);
        osc1.stop(start + dur + 0.03);
        osc2.stop(start + dur + 0.03);
      });
    }
  }

  NS.sound = new SoundEngine();
})(window.AOE3);
