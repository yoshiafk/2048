/**
 * Retro 8-Bit Chiptune Synthesizer via Web Audio API.
 * Uses NES/Game Boy style square waves, triangle bass, and stepped noise —
 * zero external audio assets, works 100% offline.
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
    this.noiseBuffer = null;
    this.enabled = true;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.22;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createSteppedNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Generates a retro NES-style LFSR stepped noise buffer (quantized sample-and-hold).
   */
  createSteppedNoiseBuffer(ctx) {
    const length = Math.floor(ctx.sampleRate * 0.35);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lfsr = 0x7fff;
    const holdSamples = 14; // Crunchy low-sample-rate 8-bit noise feel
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
   * Plays a crisp 8-bit square or triangle note with stepped envelope.
   */
  playTone(freq, startTime, duration, { type = 'square', volume = 0.35, slideTo = null } = {}) {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.004);
    gain.gain.setValueAtTime(volume * 0.82, startTime + duration * 0.65);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  /**
   * Crisp 8-bit slide blip.
   */
  playSlide() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(230, now, 0.045, { type: 'square', volume: 0.22, slideTo: 340 });
  }

  /**
   * Short low 8-bit bump when a slide is blocked.
   */
  playBump() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(120, now, 0.055, { type: 'square', volume: 0.2, slideTo: 72 });
  }

  /**
   * Classic NES coin / merge chirp that ascends the pentatonic scale with tile value.
   */
  playMerge(highestValue, mergeCount = 1) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const idx = Math.max(
      0,
      Math.min(CHIP_SCALE_HZ.length - 1, Math.round(Math.log2(highestValue)) - 2)
    );
    const root = CHIP_SCALE_HZ[idx];

    // Two-note NES coin chirp
    this.playTone(root, now, 0.055, { type: 'square', volume: 0.34 });
    this.playTone(root * 1.25, now + 0.05, 0.095, { type: 'square', volume: 0.32 });

    // Sparkling 3rd note + triangle bass punch on combos or >= 128 tiles
    if (mergeCount > 1 || highestValue >= 128) {
      this.playTone(root * 1.5, now + 0.095, 0.12, { type: 'square', volume: 0.3 });
      this.playTone(root * 0.5, now, 0.14, { type: 'triangle', volume: 0.45 });
    }
  }

  /**
   * Retro 8-bit rewind chirp for Undo.
   */
  playUndo() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 440.0, 329.63];
    notes.forEach((f, i) => {
      this.playTone(f, now + i * 0.045, 0.05, { type: 'square', volume: 0.28 });
    });
  }

  /**
   * Retro 8-bit teleport / warp chirp for Swap.
   */
  playSwap() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [329.63, 493.88, 659.25, 783.99];
    notes.forEach((f, i) => {
      this.playTone(f, now + i * 0.038, 0.048, { type: 'square', volume: 0.28 });
    });
  }

  /**
   * Classic NES brick-smash crunch + low square drop for Hammer.
   */
  playHammer() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Crunchy stepped 8-bit noise burst
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + 0.14);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.42, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.16);

    // Punchy square drop
    this.playTone(220, now, 0.13, { type: 'square', volume: 0.34, slideTo: 55 });
  }

  /**
   * Short 8-bit 1-UP power-up jingle for milestone unlocks.
   */
  playMilestone() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [659.25, 783.99, 1318.5, 1046.5, 1174.66, 1567.98];
    notes.forEach((f, i) => {
      this.playTone(f, now + i * 0.06, 0.07, { type: 'square', volume: 0.3 });
    });
  }

  /**
   * 8-bit stage clear fanfare with square melody + triangle bass.
   */
  playVictory() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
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
      this.playTone(n.f, now + n.t, n.d, { type: 'square', volume: 0.32 });
    }
    for (const b of bass) {
      this.playTone(b.f, now + b.t, b.d, { type: 'triangle', volume: 0.42 });
    }
  }

  /**
   * Classic descending 8-bit game-over melody.
   */
  playGameOver() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [
      { f: 392.0, t: 0.0, d: 0.12 },
      { f: 349.23, t: 0.13, d: 0.12 },
      { f: 329.63, t: 0.26, d: 0.12 },
      { f: 261.63, t: 0.39, d: 0.28 }
    ];
    for (const n of notes) {
      this.playTone(n.f, now + n.t, n.d, { type: 'square', volume: 0.28 });
    }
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
