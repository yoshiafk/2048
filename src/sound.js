/**
 * Indestructible Retro 8-Bit Chiptune Engine via Pre-Rendered PCM AudioBuffers.
 *
 * Why PCM AudioBuffers instead of live OscillatorNodes + AudioParam ramps?
 * - Eliminates iOS Safari WebKit AudioParam race conditions & voice-limit dropouts.
 * - Sets navigator.audioSession.type = 'playback' (iOS 17+) so game audio works
 *   even when the phone's side mute/silent switch is engaged.
 * - Self-heals automatically if iOS/Android suspends or interrupts the AudioContext.
 * - Uses authentic NES 25%/50% duty pulse waves, 4-bit quantized triangle bass,
 *   and 15-bit LFSR noise at a crisp 22.05 kHz retro sample rate.
 */

const SAMPLE_RATE = 22050;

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

function mixTone(data, {
  start = 0,
  duration = 0.08,
  freq = 440,
  slideTo = null,
  type = 'pulse25',
  volume = 0.35
}) {
  const startIdx = Math.max(0, Math.floor(start * SAMPLE_RATE));
  const count = Math.max(1, Math.floor(duration * SAMPLE_RATE));
  const endIdx = Math.min(data.length, startIdx + count);
  const attackSamples = Math.max(1, Math.floor(0.003 * SAMPLE_RATE));

  let phase = 0;
  let lfsr = 0x7fff;
  let noiseVal = 0;

  for (let i = startIdx; i < endIdx; i++) {
    const local = i - startIdx;
    const progress = local / count;
    const curFreq = slideTo !== null
      ? freq * Math.pow(Math.max(30, slideTo) / Math.max(30, freq), progress)
      : freq;

    phase += curFreq / SAMPLE_RATE;
    const p = phase - Math.floor(phase);

    let sample = 0;
    if (type === 'pulse25') {
      sample = p < 0.25 ? 1 : -1;
    } else if (type === 'square') {
      sample = p < 0.5 ? 1 : -1;
    } else if (type === 'triangle') {
      // 4-bit quantized NES triangle bass
      const tri = p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
      sample = Math.round(tri * 7) / 7;
    } else if (type === 'noise') {
      const hold = Math.max(2, Math.floor(SAMPLE_RATE / Math.max(400, curFreq)));
      if (local % hold === 0) {
        const bit = ((lfsr >> 0) ^ (lfsr >> 1)) & 1;
        lfsr = (lfsr >> 1) | (bit << 14);
        noiseVal = lfsr & 1 ? 1 : -1;
      }
      sample = noiseVal;
    }

    // Fast click-free 8-bit envelope
    let env = 1;
    if (local < attackSamples) {
      env = local / attackSamples;
    } else if (progress > 0.62) {
      env = Math.max(0, 1 - (progress - 0.62) / 0.38);
    }

    data[i] = Math.max(-0.98, Math.min(0.98, data[i] + sample * volume * env));
  }
}

function buildPcmBuffer(ctx, durationSec, painter) {
  const length = Math.max(1, Math.ceil(durationSec * SAMPLE_RATE));
  const buffer = ctx.createBuffer(1, length, SAMPLE_RATE);
  const data = buffer.getChannelData(0);
  painter(data);
  return buffer;
}

class ChiptuneSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.buffers = null;
    this.enabled = true;
    this.lastClock = -1;
    this.lastClockWall = 0;
    this.pendingQueue = [];
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.enabled) {
      this.unlock();
    }
  }

  configureAudioSession() {
    try {
      if (typeof navigator !== 'undefined' && 'audioSession' in navigator && navigator.audioSession) {
        if (navigator.audioSession.type !== 'playback') {
          navigator.audioSession.type = 'playback';
        }
      }
    } catch {
      // Unsupported browser or restricted context
    }
  }

  buildAllBuffers(ctx) {
    const map = new Map();

    map.set('slide', buildPcmBuffer(ctx, 0.06, (d) => {
      mixTone(d, { start: 0, duration: 0.048, freq: 235, slideTo: 350, type: 'pulse25', volume: 0.24 });
    }));

    map.set('bump', buildPcmBuffer(ctx, 0.07, (d) => {
      mixTone(d, { start: 0, duration: 0.058, freq: 120, slideTo: 68, type: 'square', volume: 0.26 });
    }));

    // Individual tile-tier merge coin chimes (4 -> 4096)
    CHIP_SCALE_HZ.forEach((root, idx) => {
      map.set(`merge_${idx}`, buildPcmBuffer(ctx, 0.26, (d) => {
        mixTone(d, { start: 0, duration: 0.056, freq: root, type: 'pulse25', volume: 0.34 });
        mixTone(d, { start: 0.048, duration: 0.1, freq: root * 1.25, type: 'pulse25', volume: 0.32 });
        if (idx >= 4) {
          mixTone(d, { start: 0.092, duration: 0.12, freq: root * 1.5, type: 'square', volume: 0.26 });
          mixTone(d, { start: 0, duration: 0.14, freq: root * 0.5, type: 'triangle', volume: 0.4 });
        }
        if (idx >= 6) {
          mixTone(d, { start: 0.135, duration: 0.11, freq: root * 2.0, type: 'pulse25', volume: 0.24 });
        }
      }));
    });

    // Multi-merge combo arpeggios (Double, Triple, Quadra+)
    map.set('combo_2', buildPcmBuffer(ctx, 0.28, (d) => {
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((f, i) => {
        mixTone(d, { start: i * 0.045, duration: 0.095, freq: f, type: 'pulse25', volume: 0.32 });
      });
      mixTone(d, { start: 0, duration: 0.18, freq: 261.63, type: 'triangle', volume: 0.42 });
    }));

    map.set('combo_3', buildPcmBuffer(ctx, 0.36, (d) => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        mixTone(d, { start: i * 0.042, duration: 0.1, freq: f, type: 'pulse25', volume: 0.32 });
      });
      mixTone(d, { start: 0, duration: 0.22, freq: 261.63, type: 'triangle', volume: 0.44 });
    }));

    map.set('combo_4', buildPcmBuffer(ctx, 0.42, (d) => {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((f, i) => {
        mixTone(d, { start: i * 0.04, duration: 0.11, freq: f, type: 'pulse25', volume: 0.32 });
      });
      mixTone(d, { start: 0, duration: 0.28, freq: 261.63, type: 'triangle', volume: 0.45 });
    }));

    map.set('undo', buildPcmBuffer(ctx, 0.2, (d) => {
      [587.33, 440.0, 329.63].forEach((f, i) => {
        mixTone(d, { start: i * 0.045, duration: 0.055, freq: f, type: 'square', volume: 0.28 });
      });
    }));

    map.set('swap', buildPcmBuffer(ctx, 0.22, (d) => {
      [329.63, 493.88, 659.25, 783.99].forEach((f, i) => {
        mixTone(d, { start: i * 0.038, duration: 0.055, freq: f, type: 'pulse25', volume: 0.28 });
      });
    }));

    map.set('hammer', buildPcmBuffer(ctx, 0.22, (d) => {
      mixTone(d, { start: 0, duration: 0.15, freq: 1800, slideTo: 420, type: 'noise', volume: 0.36 });
      mixTone(d, { start: 0, duration: 0.14, freq: 230, slideTo: 52, type: 'square', volume: 0.34 });
    }));

    map.set('milestone', buildPcmBuffer(ctx, 0.46, (d) => {
      [659.25, 783.99, 1318.5, 1046.5, 1174.66, 1567.98].forEach((f, i) => {
        mixTone(d, { start: i * 0.06, duration: 0.075, freq: f, type: 'pulse25', volume: 0.3 });
      });
    }));

    map.set('victory', buildPcmBuffer(ctx, 0.62, (d) => {
      const melody = [
        [523.25, 0.0, 0.09],
        [659.25, 0.09, 0.09],
        [783.99, 0.18, 0.09],
        [1046.5, 0.28, 0.28]
      ];
      const bass = [
        [261.63, 0.0, 0.18],
        [392.0, 0.18, 0.1],
        [523.25, 0.28, 0.28]
      ];
      melody.forEach(([f, s, dur]) => mixTone(d, { start: s, duration: dur, freq: f, type: 'pulse25', volume: 0.32 }));
      bass.forEach(([f, s, dur]) => mixTone(d, { start: s, duration: dur, freq: f, type: 'triangle', volume: 0.42 }));
    }));

    map.set('gameover', buildPcmBuffer(ctx, 0.72, (d) => {
      [
        [392.0, 0.0, 0.12],
        [349.23, 0.13, 0.12],
        [329.63, 0.26, 0.12],
        [261.63, 0.39, 0.28]
      ].forEach(([f, s, dur]) => mixTone(d, { start: s, duration: dur, freq: f, type: 'square', volume: 0.28 }));
    }));

    // Battle 2048 8-bit cues
    map.set('attack_send', buildPcmBuffer(ctx, 0.24, (d) => {
      mixTone(d, { start: 0, duration: 0.11, freq: 340, slideTo: 1180, type: 'pulse25', volume: 0.32 });
      mixTone(d, { start: 0.08, duration: 0.12, freq: 680, slideTo: 1560, type: 'square', volume: 0.24 });
    }));

    map.set('attack_hit', buildPcmBuffer(ctx, 0.28, (d) => {
      mixTone(d, { start: 0, duration: 0.12, freq: 1400, slideTo: 300, type: 'noise', volume: 0.34 });
      mixTone(d, { start: 0, duration: 0.18, freq: 290, slideTo: 82, type: 'square', volume: 0.35 });
    }));

    map.set('attack_block', buildPcmBuffer(ctx, 0.22, (d) => {
      mixTone(d, { start: 0, duration: 0.06, freq: 587.33, type: 'pulse25', volume: 0.32 });
      mixTone(d, { start: 0.055, duration: 0.13, freq: 1174.66, type: 'pulse25', volume: 0.3 });
    }));

    map.set('countdown', buildPcmBuffer(ctx, 0.14, (d) => {
      mixTone(d, { start: 0, duration: 0.1, freq: 440, type: 'square', volume: 0.28 });
    }));

    map.set('go', buildPcmBuffer(ctx, 0.28, (d) => {
      mixTone(d, { start: 0, duration: 0.22, freq: 880, type: 'pulse25', volume: 0.34 });
      mixTone(d, { start: 0, duration: 0.22, freq: 440, type: 'triangle', volume: 0.36 });
    }));

    return map;
  }

  recreateContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (this.ctx) {
      try {
        this.ctx.close();
      } catch {}
    }

    this.configureAudioSession();
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.28;
    this.masterGain.connect(this.ctx.destination);
    this.buffers = this.buildAllBuffers(this.ctx);
    this.lastClock = this.ctx.currentTime;
    this.lastClockWall = performance.now();

    this.ctx.onstatechange = () => {
      if (this.ctx && this.ctx.state === 'running') {
        this.flushPending();
      }
    };

    return this.ctx;
  }

  ensureReady() {
    if (!this.enabled) return null;
    this.configureAudioSession();

    if (!this.ctx || this.ctx.state === 'closed') {
      return this.recreateContext();
    }

    // Self-healing watchdog: detect iOS/WebKit stalled AudioContext clock
    const nowWall = performance.now();
    if (
      this.ctx.state === 'running' &&
      this.lastClockWall > 0 &&
      nowWall - this.lastClockWall > 900 &&
      this.ctx.currentTime === this.lastClock
    ) {
      return this.recreateContext();
    }

    if (this.ctx.currentTime !== this.lastClock) {
      this.lastClock = this.ctx.currentTime;
      this.lastClockWall = nowWall;
    }

    return this.ctx;
  }

  unlock() {
    if (!this.enabled) return null;
    const ctx = this.ensureReady();
    if (!ctx) return null;

    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      ctx.resume().then(() => this.flushPending()).catch(() => {});
    }

    // Lightweight 1-sample silent buffer pulse unlocks iOS Safari reliably
    try {
      const silent = ctx.createBuffer(1, 1, SAMPLE_RATE);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {}

    return ctx;
  }

  flushPending() {
    if (!this.ctx || this.ctx.state !== 'running' || this.pendingQueue.length === 0) return;
    const queue = this.pendingQueue.splice(0);
    const now = performance.now();
    for (const item of queue) {
      if (now - item.queuedAt < 350) {
        this.playBufferImmediate(item.key, item.delaySec, item.playbackRate);
      }
    }
  }

  playBufferImmediate(key, delaySec = 0, playbackRate = 1) {
    if (!this.ctx || !this.buffers || !this.masterGain) return;
    const buffer = this.buffers.get(key);
    if (!buffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    if (playbackRate !== 1) {
      src.playbackRate.value = playbackRate;
    }
    src.connect(this.masterGain);
    src.onended = () => {
      try {
        src.disconnect();
      } catch {}
    };

    const when = this.ctx.currentTime + Math.max(0, delaySec);
    src.start(when);
  }

  play(key, { delaySec = 0, playbackRate = 1 } = {}) {
    if (!this.enabled) return;
    const ctx = this.ensureReady();
    if (!ctx) return;

    if (ctx.state === 'running') {
      this.playBufferImmediate(key, delaySec, playbackRate);
      return;
    }

    // Queue briefly while AudioContext finishes resuming on gesture
    this.pendingQueue.push({ key, delaySec, playbackRate, queuedAt: performance.now() });
    if (this.pendingQueue.length > 6) {
      this.pendingQueue.shift();
    }
    ctx.resume().then(() => this.flushPending()).catch(() => {});
  }

  playSlide(delaySec = 0) {
    this.play('slide', { delaySec });
  }

  playBump(delaySec = 0) {
    this.play('bump', { delaySec });
  }

  playMerge(highestValue, mergeCount = 1, streak = 1, delaySec = 0.065) {
    const streakRate = Math.pow(1.035, Math.min(Math.max(0, streak - 1), 6));

    if (mergeCount >= 4) {
      this.play('combo_4', { delaySec, playbackRate: streakRate });
      return;
    }
    if (mergeCount === 3) {
      this.play('combo_3', { delaySec, playbackRate: streakRate });
      return;
    }
    if (mergeCount === 2) {
      this.play('combo_2', { delaySec, playbackRate: streakRate });
      return;
    }

    const idx = Math.max(
      0,
      Math.min(CHIP_SCALE_HZ.length - 1, Math.round(Math.log2(highestValue)) - 2)
    );
    this.play(`merge_${idx}`, { delaySec, playbackRate: streakRate });
  }

  playUndo(delaySec = 0) {
    this.play('undo', { delaySec });
  }

  playSwap(delaySec = 0) {
    this.play('swap', { delaySec });
  }

  playHammer(delaySec = 0) {
    this.play('hammer', { delaySec });
  }

  playMilestone(delaySec = 0.14) {
    this.play('milestone', { delaySec });
  }

  playVictory(delaySec = 0.12) {
    this.play('victory', { delaySec });
  }

  playGameOver(delaySec = 0.24) {
    this.play('gameover', { delaySec });
  }

  playAttackSend(delaySec = 0.08) {
    this.play('attack_send', { delaySec });
  }

  playAttackHit(delaySec = 0) {
    this.play('attack_hit', { delaySec });
  }

  playAttackBlock(delaySec = 0.05) {
    this.play('attack_block', { delaySec });
  }

  playCountdown(isGo = false) {
    this.play(isGo ? 'go' : 'countdown', { delaySec: 0 });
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
