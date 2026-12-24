/**
 * Bulletproof Retro 8-Bit Chiptune Synthesizer via Web Audio API.
 * - Uses hardware-clock scheduling (`delaySec`) inside user gestures (never setTimeout)
 * - Recovers cleanly from mobile/PWA `suspended` and `interrupted` states
 * - Disconnects finished nodes cleanly and routes through a soft limiter to prevent dropouts
 */

// 8-bit chiptune scale (C major pentatonic across 2.5 octaves)
const CHIP_SCALE_HZ = [
  261.63, // C4  (4)
  293.66, // D4  (8)
  329.63, // E4  (16)
  392.00, // G4  (32)
  440.00, // A4  (64)
  523.25, // C5  (128)
  587.33, // D5  (256)
  659.25, // E5  (512)
  783.99, // G5  (1024)
  880.00, // A5  (2048)
  1046.50 // C6  (4096+)
];

class ChiptuneSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.compressor = null;
    this.noiseBuffer = null;
    this.enabled = true;
    this.unlocked = false;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.enabled) {
      this.unlock();
    }
  }

  initGraph() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.24;

      // Soft limiter prevents clipping / browser distortion muting during rapid multi-merges
      if (typeof this.ctx.createDynamicsCompressor === 'function') {
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -10;
        this.compressor.knee.value = 12;
        this.compressor.ratio.value = 8;
        this.compressor.attack.value = 0.003;
        this.compressor.release.value = 0.08;
        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);
      } else {
        this.masterGain.connect(this.ctx.destination);
      }

      this.noiseBuffer = this.createSteppedNoiseBuffer(this.ctx);
      this.unlocked = false;
    }

    return this.ctx;
  }

  /**
   * Call synchronously inside user gestures (pointerdown, touchstart, keydown)
   * to keep AudioContext unlocked and immediately recover from mobile/PWA interruptions.
   */
  unlock() {
    if (!this.enabled) return null;
    const ctx = this.initGraph();
    if (!ctx) return null;

    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      ctx.resume().catch(() => {});
    }

    if (!this.unlocked) {
      try {
        const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
        src.onended = () => {
          try {
            src.disconnect();
          } catch {}
        };
        this.unlocked = true;
      } catch {
        // Ignore if context is not yet ready
      }
    }

    return ctx;
  }

  /**
   * Runs a sound callback with guaranteed active AudioContext and safe base time.
   * If context is still resuming (e.g. first gesture after returning to PWA),
   * queues playback right when resume resolves instead of silently dropping it.
   */
  withAudio(delaySec, fn) {
    if (!this.enabled) return;
    const ctx = this.unlock();
    if (!ctx) return;

    const runNow = () => {
      if (!this.enabled || !this.ctx || this.ctx.state === 'closed') return;
      const baseTime = this.ctx.currentTime + Math.max(0.004, delaySec || 0);
      fn(this.ctx, baseTime);
    };

    if (ctx.state === 'running') {
      runNow();
    } else {
      ctx.resume().then(runNow).catch(() => {});
    }
  }

  /**
   * Generates a retro NES-style LFSR stepped noise buffer (quantized sample-and-hold).
   */
  createSteppedNoiseBuffer(ctx) {
    const length = Math.floor(ctx.sampleRate * 0.35);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lfsr = 0x7fff;
    const holdSamples = 14;
    let current = 0;

    for (let i = 0; i < length; i++) {
      if (i % holdSamples === 0) {
        const bit = ((lfsr >> 0) ^ (lfsr >> 1)) & 1;
        lfsr = (lfsr >> 1) | (bit << 14);
        current = lfsr & 1 ? 0.85 : -0.85;
      }
      data[i] = current;
    }
    return buffer;
  }

  /**
   * Schedules a crisp 8-bit square or triangle note with automatic node cleanup.
   */
  scheduleTone(ctx, freq, startTime, duration, { type = 'square', volume = 0.35, slideTo = null } = {}) {
    if (!ctx || !this.masterGain) return;

    const t0 = Math.max(ctx.currentTime + 0.002, startTime);
    const tEnd = t0 + Math.max(0.02, duration);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freq), t0);

    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), tEnd);
    }

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.005);
    gain.gain.setValueAtTime(volume * 0.82, t0 + (tEnd - t0) * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {}
    };

    osc.start(t0);
    osc.stop(tEnd + 0.015);
  }

  /**
   * Crisp 8-bit slide blip.
   */
  playSlide(delaySec = 0) {
    this.withAudio(delaySec, (ctx, now) => {
      this.scheduleTone(ctx, 230, now, 0.045, {
        type: 'square',
        volume: 0.24,
        slideTo: 345
      });
    });
  }

  /**
   * Short low 8-bit bump when a slide is blocked.
   */
  playBump(delaySec = 0) {
    this.withAudio(delaySec, (ctx, now) => {
      this.scheduleTone(ctx, 120, now, 0.055, {
        type: 'square',
        volume: 0.22,
        slideTo: 70
      });
    });
  }

  /**
   * Classic NES coin / merge chirp that ascends with tile value, chain streak,
   * and fires rapid multi-merge staggered arpeggios when 2+ pairs join at once.
   */
  playMerge(highestValue, mergeCount = 1, streak = 1, delaySec = 0.065) {
    this.withAudio(delaySec, (ctx, now) => {
      const baseIdx = Math.max(
        0,
        Math.min(CHIP_SCALE_HZ.length - 1, Math.round(Math.log2(highestValue)) - 2)
      );
      const streakBoost = Math.pow(1.045, Math.min(Math.max(0, streak - 1), 6));
      const root = CHIP_SCALE_HZ[baseIdx] * streakBoost;

      if (mergeCount >= 2) {
        const intervals = [1, 1.25, 1.5, 2.0, 2.5];
        const steps = Math.min(mergeCount + 1, intervals.length);
        for (let i = 0; i < steps; i++) {
          this.scheduleTone(ctx, root * intervals[i], now + i * 0.042, 0.088, {
            type: 'square',
            volume: 0.34
          });
        }
        this.scheduleTone(ctx, root * 0.5, now, 0.16, {
          type: 'triangle',
          volume: 0.5
        });
        if (mergeCount >= 3) {
          this.scheduleTone(ctx, root * 2.5, now + steps * 0.042, 0.15, {
            type: 'square',
            volume: 0.3
          });
        }
        return;
      }

      // Single merge two-note NES coin chirp
      this.scheduleTone(ctx, root, now, 0.054, { type: 'square', volume: 0.36 });
      this.scheduleTone(ctx, root * 1.25, now + 0.048, 0.098, { type: 'square', volume: 0.34 });

      // Sparkling 3rd harmonic + bass punch for high tiles (>= 64) or 3+ chains
      if (highestValue >= 64 || streak >= 3) {
        this.scheduleTone(ctx, root * 1.5, now + 0.092, 0.12, { type: 'square', volume: 0.3 });
        this.scheduleTone(ctx, root * 0.5, now, 0.135, { type: 'triangle', volume: 0.44 });
      }
      if (highestValue >= 256) {
        this.scheduleTone(ctx, root * 2.0, now + 0.135, 0.145, { type: 'square', volume: 0.28 });
      }
    });
  }

  /**
   * Retro 8-bit rewind chirp for Undo.
   */
  playUndo(delaySec = 0) {
    this.withAudio(delaySec, (ctx, now) => {
      const notes = [587.33, 440.0, 329.63];
      notes.forEach((f, i) => {
        this.scheduleTone(ctx, f, now + i * 0.045, 0.052, { type: 'square', volume: 0.3 });
      });
    });
  }

  /**
   * Retro 8-bit warp chirp for Swap.
   */
  playSwap(delaySec = 0) {
    this.withAudio(delaySec, (ctx, now) => {
      const notes = [329.63, 493.88, 659.25, 783.99];
      notes.forEach((f, i) => {
        this.scheduleTone(ctx, f, now + i * 0.038, 0.05, { type: 'square', volume: 0.3 });
      });
    });
  }

  /**
   * Classic NES brick-smash crunch + low square drop for Hammer.
   */
  playHammer(delaySec = 0) {
    this.withAudio(delaySec, (ctx, now) => {
      if (this.noiseBuffer && this.masterGain) {
        const noise = ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1400, now);
        filter.frequency.exponentialRampToValueAtTime(420, now + 0.14);

        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.44, now);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);

        noise.connect(filter);
        filter.connect(nGain);
        nGain.connect(this.masterGain);

        noise.onended = () => {
          try {
            noise.disconnect();
            filter.disconnect();
            nGain.disconnect();
          } catch {}
        };

        noise.start(now);
        noise.stop(now + 0.16);
      }

      this.scheduleTone(ctx, 220, now, 0.13, {
        type: 'square',
        volume: 0.36,
        slideTo: 55
      });
    });
  }

  /**
   * Short 8-bit 1-UP power-up jingle for milestone unlocks.
   */
  playMilestone(delaySec = 0.14) {
    this.withAudio(delaySec, (ctx, now) => {
      const notes = [659.25, 783.99, 1318.5, 1046.5, 1174.66, 1567.98];
      notes.forEach((f, i) => {
        this.scheduleTone(ctx, f, now + i * 0.06, 0.072, { type: 'square', volume: 0.32 });
      });
    });
  }

  /**
   * 8-bit stage clear fanfare with square melody + triangle bass.
   */
  playVictory(delaySec = 0.12) {
    this.withAudio(delaySec, (ctx, now) => {
      const melody = [
        { f: 523.25, t: 0.0, d: 0.09 },
        { f: 659.25, t: 0.09, d: 0.09 },
        { f: 783.99, t: 0.18, d: 0.09 },
        { f: 1046.5, t: 0.28, d: 0.26 }
      ];
      const bass = [
        { f: 261.63, t: 0.0, d: 0.18 },
        { f: 392.0, t: 0.18, d: 0.1 },
        { f: 523.25, t: 0.28, d: 0.28 }
      ];
      for (const n of melody) {
        this.scheduleTone(ctx, n.f, now + n.t, n.d, { type: 'square', volume: 0.34 });
      }
      for (const b of bass) {
        this.scheduleTone(ctx, b.f, now + b.t, b.d, { type: 'triangle', volume: 0.44 });
      }
    });
  }

  /**
   * Classic descending 8-bit game-over melody.
   */
  playGameOver(delaySec = 0.26) {
    this.withAudio(delaySec, (ctx, now) => {
      const notes = [
        { f: 392.0, t: 0.0, d: 0.12 },
        { f: 349.23, t: 0.13, d: 0.12 },
        { f: 329.63, t: 0.26, d: 0.12 },
        { f: 261.63, t: 0.39, d: 0.28 }
      ];
      for (const n of notes) {
        this.scheduleTone(ctx, n.f, now + n.t, n.d, { type: 'square', volume: 0.3 });
      }
    });
  }
}

export const sound = new ChiptuneSoundEngine();

export function triggerHaptic(pattern = 10) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore unsupported environments
    }
  }
}
