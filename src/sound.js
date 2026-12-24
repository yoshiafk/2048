/**
 * Rock-Solid Retro 8-Bit Chiptune Engine for iOS Safari, Android Chrome & Desktop.
 *
 * Key iOS Safari / WebKit fixes:
 * 1. Singleton AudioContext — NEVER closed/recreated mid-game (recreating inside
 *    pointermove leaves iOS Safari permanently suspended).
 * 2. Native hardware sampleRate (44.1/48 kHz) buffers with retro stepped synthesis —
 *    avoids CoreAudio short-buffer resampling drops while keeping crunchy 8-bit sound.
 * 3. One-time silent WAV <audio> + single cached silent AudioBuffer unlock on first
 *    touch/click/key, plus iOS 17+ navigator.audioSession.type = 'playback'.
 * 4. Argumentless src.start() for immediate sounds (0 delay) to eliminate clock drift.
 */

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

// Minimal valid 1-sample silent PCM WAV data URI to unlock iOS Safari media channel
const SILENT_WAV_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const SOUND_PACK_PROFILES = {
  classic: { lead: 'pulse25', body: 'square', bass: 'triangle', crushHz: 22050, decayStart: 0.62, pitchMult: 1.0 },
  gameboy: { lead: 'pulse12', body: 'pulse25', bass: 'square', crushHz: 14500, decayStart: 0.44, pitchMult: 1.06 },
  arcade: { lead: 'fm', body: 'fm', bass: 'triangle', crushHz: 32000, decayStart: 0.5, pitchMult: 1.0 },
  chimes: { lead: 'bell', body: 'bell', bass: 'triangle', crushHz: 44100, decayStart: 0.18, pitchMult: 1.0 }
};

function mixTone(data, sampleRate, {
  start = 0,
  duration = 0.08,
  freq = 440,
  slideTo = null,
  endFreq = null,
  type = 'pulse25',
  volume = 0.35,
  profile = SOUND_PACK_PROFILES.classic
}) {
  const targetSlide = slideTo !== null ? slideTo : endFreq;
  const startIdx = Math.max(0, Math.floor(start * sampleRate));
  const count = Math.max(1, Math.floor(duration * sampleRate));
  const endIdx = Math.min(data.length, startIdx + count);
  const attackSamples = Math.max(1, Math.floor(0.003 * sampleRate));
  const crushStep = Math.max(1, Math.round(sampleRate / (profile.crushHz || 22050)));
  const decayStart = profile.decayStart ?? 0.62;
  const pMult = profile.pitchMult || 1.0;

  // Map abstract voice roles through the active sound pack profile
  let resolvedType = type;
  if (type === 'pulse25') resolvedType = profile.lead;
  else if (type === 'square') resolvedType = profile.body;
  else if (type === 'triangle') resolvedType = profile.bass;

  let phase = 0;
  let lfsr = 0x7fff;
  let noiseVal = 0;
  let heldSample = 0;

  for (let i = startIdx; i < endIdx; i++) {
    const local = i - startIdx;
    const progress = local / count;
    const baseFreq = freq * pMult;
    const curFreq =
      targetSlide !== null
        ? baseFreq * Math.pow(Math.max(30, targetSlide * pMult) / Math.max(30, baseFreq), progress)
        : baseFreq;

    phase += curFreq / sampleRate;
    const p = phase - Math.floor(phase);

    if (local % crushStep === 0) {
      if (resolvedType === 'pulse12') {
        heldSample = p < 0.125 ? 1 : -1;
      } else if (resolvedType === 'pulse25') {
        heldSample = p < 0.25 ? 1 : -1;
      } else if (resolvedType === 'square') {
        heldSample = p < 0.5 ? 1 : -1;
      } else if (resolvedType === 'triangle') {
        const tri = p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
        heldSample = Math.round(tri * 7) / 7;
      } else if (resolvedType === 'fm') {
        const modIndex = 1.85 * Math.pow(1 - progress, 1.2);
        const mod = Math.sin(2 * Math.PI * 2.0 * p) * modIndex;
        heldSample = Math.sin(2 * Math.PI * p + mod);
      } else if (resolvedType === 'bell') {
        const s1 = Math.sin(2 * Math.PI * p);
        const s2 = Math.sin(2 * Math.PI * 2.0 * p) * 0.34 * Math.pow(1 - progress, 1.5);
        const s3 = Math.sin(2 * Math.PI * 3.0 * p) * 0.16 * Math.pow(1 - progress, 2.4);
        heldSample = (s1 + s2 + s3) * 0.85;
      } else if (resolvedType === 'noise') {
        const hold = Math.max(2, Math.floor(sampleRate / Math.max(400, curFreq)));
        if (local % hold < crushStep) {
          const bit = ((lfsr >> 0) ^ (lfsr >> 1)) & 1;
          lfsr = (lfsr >> 1) | (bit << 14);
          noiseVal = lfsr & 1 ? 1 : -1;
        }
        heldSample = noiseVal;
      }
    }

    let env = 1;
    if (local < attackSamples) {
      env = local / attackSamples;
    } else if (resolvedType === 'bell') {
      env = Math.pow(Math.max(0, 1 - progress), 1.65);
    } else if (progress > decayStart) {
      env = Math.max(0, 1 - (progress - decayStart) / Math.max(0.05, 1 - decayStart));
    }

    data[i] = Math.max(-0.98, Math.min(0.98, data[i] + heldSample * volume * env));
  }
}

function buildPcmBuffer(ctx, durationSec, painter) {
  const sr = ctx.sampleRate || 44100;
  const length = Math.max(64, Math.ceil(durationSec * sr));
  const buffer = ctx.createBuffer(1, length, sr);
  const data = buffer.getChannelData(0);
  painter(data, sr);
  return buffer;
}

class ChiptuneSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.buffers = null;
    this.buffersByPack = new Map();
    this.soundPack = 'classic';
    this.silentBuffer = null;
    this.htmlAudioUnlocked = false;
    this.primed = false;
    this.enabled = true;
    this.pendingQueue = [];
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.enabled) {
      this.unlock();
    }
  }

  setSoundPack(packId) {
    const valid = SOUND_PACK_PROFILES[packId] ? packId : 'classic';
    this.soundPack = valid;
    if (this.ctx && this.ctx.state !== 'closed') {
      if (!this.buffersByPack.has(valid)) {
        this.buffersByPack.set(valid, this.buildAllBuffers(this.ctx, valid));
      }
      this.buffers = this.buffersByPack.get(valid);
    }
  }

  configureAudioSession() {
    try {
      if (typeof navigator !== 'undefined' && 'audioSession' in navigator && navigator.audioSession) {
        if (navigator.audioSession.type !== 'playback') {
          navigator.audioSession.type = 'playback';
        }
      }
    } catch {}
  }

  buildAllBuffers(ctx, packId = this.soundPack) {
    const profile = SOUND_PACK_PROFILES[packId] || SOUND_PACK_PROFILES.classic;
    const tone = (d, sr, opts) => mixTone(d, sr, { ...opts, profile });
    const map = new Map();

    map.set('slide', buildPcmBuffer(ctx, 0.06, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.048, freq: 235, slideTo: 350, type: 'pulse25', volume: 0.25 });
    }));

    map.set('bump', buildPcmBuffer(ctx, 0.07, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.058, freq: 120, slideTo: 68, type: 'square', volume: 0.26 });
    }));

    // Ascending pentatonic merge chimes (4 -> 4096)
    CHIP_SCALE_HZ.forEach((root, idx) => {
      map.set(`merge_${idx}`, buildPcmBuffer(ctx, 0.26, (d, sr) => {
        tone(d, sr, { start: 0, duration: 0.056, freq: root, type: 'pulse25', volume: 0.34 });
        tone(d, sr, { start: 0.048, duration: 0.1, freq: root * 1.25, type: 'pulse25', volume: 0.32 });
        if (idx >= 4) {
          tone(d, sr, { start: 0.092, duration: 0.12, freq: root * 1.5, type: 'square', volume: 0.26 });
          tone(d, sr, { start: 0, duration: 0.14, freq: root * 0.5, type: 'triangle', volume: 0.4 });
        }
        if (idx >= 6) {
          tone(d, sr, { start: 0.135, duration: 0.11, freq: root * 2.0, type: 'pulse25', volume: 0.24 });
        }
      }));
    });

    map.set('combo_2', buildPcmBuffer(ctx, 0.28, (d, sr) => {
      [523.25, 659.25, 783.99].forEach((f, i) => {
        tone(d, sr, { start: i * 0.045, duration: 0.095, freq: f, type: 'pulse25', volume: 0.32 });
      });
      tone(d, sr, { start: 0, duration: 0.18, freq: 261.63, type: 'triangle', volume: 0.42 });
    }));

    map.set('combo_3', buildPcmBuffer(ctx, 0.36, (d, sr) => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone(d, sr, { start: i * 0.042, duration: 0.1, freq: f, type: 'pulse25', volume: 0.32 });
      });
      tone(d, sr, { start: 0, duration: 0.22, freq: 261.63, type: 'triangle', volume: 0.44 });
    }));

    map.set('combo_4', buildPcmBuffer(ctx, 0.42, (d, sr) => {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        tone(d, sr, { start: i * 0.04, duration: 0.11, freq: f, type: 'pulse25', volume: 0.32 });
      });
      tone(d, sr, { start: 0, duration: 0.28, freq: 261.63, type: 'triangle', volume: 0.45 });
    }));

    map.set('undo', buildPcmBuffer(ctx, 0.2, (d, sr) => {
      [587.33, 440.0, 329.63].forEach((f, i) => {
        tone(d, sr, { start: i * 0.045, duration: 0.055, freq: f, type: 'square', volume: 0.28 });
      });
    }));

    map.set('swap', buildPcmBuffer(ctx, 0.22, (d, sr) => {
      [329.63, 493.88, 659.25, 783.99].forEach((f, i) => {
        tone(d, sr, { start: i * 0.038, duration: 0.055, freq: f, type: 'pulse25', volume: 0.28 });
      });
    }));

    map.set('hammer', buildPcmBuffer(ctx, 0.22, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.15, freq: 1800, slideTo: 420, type: 'noise', volume: 0.36 });
      tone(d, sr, { start: 0, duration: 0.14, freq: 230, slideTo: 52, type: 'square', volume: 0.34 });
    }));

    map.set('milestone', buildPcmBuffer(ctx, 0.46, (d, sr) => {
      [659.25, 783.99, 1318.5, 1046.5, 1174.66, 1567.98].forEach((f, i) => {
        tone(d, sr, { start: i * 0.06, duration: 0.075, freq: f, type: 'pulse25', volume: 0.3 });
      });
    }));

    map.set('gift_unlock', buildPcmBuffer(ctx, 0.54, (d, sr) => {
      [523.25, 659.25, 783.99, 1046.5, 1567.98].forEach((f, i) => {
        tone(d, sr, { start: i * 0.068, duration: 0.15, freq: f, type: 'pulse25', volume: 0.32 });
      });
      tone(d, sr, { start: 0.12, duration: 0.36, freq: 261.63, type: 'triangle', volume: 0.36 });
    }));

    map.set('victory', buildPcmBuffer(ctx, 0.62, (d, sr) => {
      [
        [523.25, 0.0, 0.09],
        [659.25, 0.09, 0.09],
        [783.99, 0.18, 0.09],
        [1046.5, 0.28, 0.28]
      ].forEach(([f, s, dur]) => tone(d, sr, { start: s, duration: dur, freq: f, type: 'pulse25', volume: 0.32 }));
      [
        [261.63, 0.0, 0.18],
        [392.0, 0.18, 0.1],
        [523.25, 0.28, 0.28]
      ].forEach(([f, s, dur]) => tone(d, sr, { start: s, duration: dur, freq: f, type: 'triangle', volume: 0.42 }));
    }));

    map.set('gameover', buildPcmBuffer(ctx, 0.72, (d, sr) => {
      [
        [392.0, 0.0, 0.12],
        [349.23, 0.13, 0.12],
        [329.63, 0.26, 0.12],
        [261.63, 0.39, 0.28]
      ].forEach(([f, s, dur]) => tone(d, sr, { start: s, duration: dur, freq: f, type: 'square', volume: 0.28 }));
    }));

    // Battle & Quest combat cues
    map.set('attack_send', buildPcmBuffer(ctx, 0.22, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.1, freq: 360, slideTo: 1220, type: 'pulse25', volume: 0.3 });
      tone(d, sr, { start: 0.07, duration: 0.11, freq: 700, slideTo: 1580, type: 'square', volume: 0.22 });
    }));

    map.set('attack_hit', buildPcmBuffer(ctx, 0.28, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.12, freq: 1400, slideTo: 300, type: 'noise', volume: 0.34 });
      tone(d, sr, { start: 0, duration: 0.18, freq: 290, slideTo: 82, type: 'square', volume: 0.35 });
    }));

    map.set('attack_block', buildPcmBuffer(ctx, 0.22, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.06, freq: 587.33, type: 'pulse25', volume: 0.32 });
      tone(d, sr, { start: 0.055, duration: 0.13, freq: 1174.66, type: 'pulse25', volume: 0.3 });
    }));

    map.set('countdown', buildPcmBuffer(ctx, 0.14, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.1, freq: 440, type: 'square', volume: 0.28 });
    }));

    map.set('go', buildPcmBuffer(ctx, 0.28, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.22, freq: 880, type: 'pulse25', volume: 0.34 });
      tone(d, sr, { start: 0, duration: 0.22, freq: 440, type: 'triangle', volume: 0.36 });
    }));

    // Quest RPG cues
    map.set('boss_crit', buildPcmBuffer(ctx, 0.24, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.07, freq: 660, slideTo: 1320, type: 'pulse25', volume: 0.34 });
      tone(d, sr, { start: 0.06, duration: 0.14, freq: 1500, slideTo: 500, type: 'noise', volume: 0.25 });
      tone(d, sr, { start: 0.04, duration: 0.15, freq: 220, type: 'triangle', volume: 0.44 });
    }));

    map.set('boss_defeat', buildPcmBuffer(ctx, 0.56, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.16, freq: 1600, slideTo: 240, type: 'noise', volume: 0.3 });
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        tone(d, sr, { start: 0.08 + i * 0.065, duration: 0.14, freq: f, type: 'pulse25', volume: 0.32 });
      });
      tone(d, sr, { start: 0.08, duration: 0.4, freq: 261.63, type: 'triangle', volume: 0.4 });
    }));

    map.set('relic_pick', buildPcmBuffer(ctx, 0.34, (d, sr) => {
      [587.33, 880.0, 1174.66].forEach((f, i) => {
        tone(d, sr, { start: i * 0.06, duration: 0.14, freq: f, type: 'pulse25', volume: 0.32 });
      });
    }));

    map.set('level_up', buildPcmBuffer(ctx, 0.52, (d, sr) => {
      [440, 554.37, 659.25, 880, 1108.73, 1318.5].forEach((f, i) => {
        tone(d, sr, { start: i * 0.06, duration: 0.12, freq: f, type: 'pulse25', volume: 0.3 });
      });
    }));

    map.set('double', buildPcmBuffer(ctx, 0.28, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.09, freq: 440, slideTo: 660, type: 'pulse25', volume: 0.34 });
      tone(d, sr, { start: 0.08, duration: 0.18, freq: 880, type: 'pulse25', volume: 0.36 });
      tone(d, sr, { start: 0.08, duration: 0.16, freq: 440, type: 'triangle', volume: 0.28 });
    }));

    map.set('smelt', buildPcmBuffer(ctx, 0.38, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.22, type: 'noise', volume: 0.24 });
      tone(d, sr, { start: 0.02, duration: 0.18, freq: 180, slideTo: 520, type: 'triangle', volume: 0.38 });
      [659.25, 987.77, 1318.5].forEach((f, i) => {
        tone(d, sr, { start: 0.14 + i * 0.045, duration: 0.12, freq: f, type: 'pulse25', volume: 0.28 });
      });
    }));

    map.set('weakpoint', buildPcmBuffer(ctx, 0.28, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.07, freq: 784, type: 'pulse25', volume: 0.36 });
      tone(d, sr, { start: 0.06, duration: 0.2, freq: 1568, type: 'pulse25', volume: 0.34 });
    }));

    map.set('phase2', buildPcmBuffer(ctx, 0.48, (d, sr) => {
      [220, 196, 164.81, 246.94].forEach((f, i) => {
        tone(d, sr, { start: i * 0.095, duration: 0.13, freq: f, type: 'square', volume: 0.32 });
      });
      tone(d, sr, { start: 0.04, duration: 0.36, freq: 110, type: 'triangle', volume: 0.36 });
    }));

    map.set('armor_shatter', buildPcmBuffer(ctx, 0.36, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.14, type: 'noise', volume: 0.34 });
      tone(d, sr, { start: 0.04, duration: 0.12, freq: 330, slideTo: 140, type: 'square', volume: 0.3 });
      [784, 1046.5, 1318.5].forEach((f, i) => {
        tone(d, sr, { start: 0.12 + i * 0.05, duration: 0.12, freq: f, type: 'pulse25', volume: 0.3 });
      });
    }));

    map.set('interrupt', buildPcmBuffer(ctx, 0.22, (d, sr) => {
      tone(d, sr, { start: 0, duration: 0.08, freq: 659.25, type: 'pulse25', volume: 0.32 });
      tone(d, sr, { start: 0.07, duration: 0.13, freq: 1174.66, type: 'pulse25', volume: 0.32 });
    }));

    return map;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;

    this.configureAudioSession();

    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.28;
      this.masterGain.connect(this.ctx.destination);
      this.buffersByPack.clear();
      this.buffers = this.buildAllBuffers(this.ctx, this.soundPack);
      this.buffersByPack.set(this.soundPack, this.buffers);
      this.silentBuffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate || 44100);
      this.primed = false;

      this.ctx.onstatechange = () => {
        if (this.ctx && this.ctx.state === 'running') {
          this.primed = true;
          this.flushPending();
        }
      };
    }

    return this.ctx;
  }

  /**
   * Call ONLY from genuine user activation events (touchstart, touchend, click, keydown).
   * Safely resumes if suspended/interrupted without ever destroying a running AudioContext.
   */
  unlock() {
    if (!this.enabled) return null;
    const ctx = this.ensureContext();
    if (!ctx) return null;

    // One-time silent HTML5 <audio> play unlocks iOS Safari media playback session
    if (!this.htmlAudioUnlocked && typeof Audio !== 'undefined') {
      this.htmlAudioUnlocked = true;
      try {
        const a = new Audio(SILENT_WAV_URI);
        a.volume = 0.01;
        a.playsInline = true;
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {}
    }

    if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
      ctx.resume().then(() => {
        this.primed = true;
        this.flushPending();
      }).catch(() => {});
    }

    // Play cached 1-sample silent buffer ONLY ONCE until context is running
    if (!this.primed && this.silentBuffer) {
      try {
        const src = ctx.createBufferSource();
        src.buffer = this.silentBuffer;
        src.connect(ctx.destination);
        src.onended = () => {
          try {
            src.disconnect();
          } catch {}
        };
        src.start(0);
        if (ctx.state === 'running') {
          this.primed = true;
        }
      } catch {}
    }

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

    if (delaySec > 0) {
      src.start(this.ctx.currentTime + delaySec);
    } else {
      src.start();
    }
  }

  play(key, { delaySec = 0, playbackRate = 1 } = {}) {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'running') {
      this.playBufferImmediate(key, delaySec, playbackRate);
      return;
    }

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

  playUndo(delaySec = 0) { this.play('undo', { delaySec }); }
  playSwap(delaySec = 0) { this.play('swap', { delaySec }); }
  playHammer(delaySec = 0) { this.play('hammer', { delaySec }); }
  playMilestone(delaySec = 0.14) { this.play('milestone', { delaySec }); }
  playVictory(delaySec = 0.12) { this.play('victory', { delaySec }); }
  playGameOver(delaySec = 0.24) { this.play('gameover', { delaySec }); }
  playAttackSend(delaySec = 0.08) { this.play('attack_send', { delaySec }); }
  playAttackHit(delaySec = 0) { this.play('attack_hit', { delaySec }); }
  playAttackBlock(delaySec = 0.05) { this.play('attack_block', { delaySec }); }
  playCountdown(isGo = false) { this.play(isGo ? 'go' : 'countdown', { delaySec: 0 }); }
  playBossCrit(delaySec = 0.08) { this.play('boss_crit', { delaySec }); }
  playBossDefeat(delaySec = 0.1) { this.play('boss_defeat', { delaySec }); }
  playRelicPick(delaySec = 0) { this.play('relic_pick', { delaySec }); }
  playLevelUp(delaySec = 0.12) { this.play('level_up', { delaySec }); }
  playDouble(delaySec = 0) { this.play('double', { delaySec }); }
  playSmelt(delaySec = 0) { this.play('smelt', { delaySec }); }
  playWeakpointCrit(delaySec = 0.05) { this.play('weakpoint', { delaySec }); }
  playBossPhase2(delaySec = 0.14) { this.play('phase2', { delaySec }); }
  playArmorShatter(delaySec = 0.08) { this.play('armor_shatter', { delaySec }); }
  playInterrupt(delaySec = 0.06) { this.play('interrupt', { delaySec }); }
  playGiftUnlock(delaySec = 0.16) { this.play('gift_unlock', { delaySec }); }
  playPackPreview(packId) {
    this.setSoundPack(packId);
    this.play('combo_2', { delaySec: 0 });
  }
}

export const sound = new ChiptuneSoundEngine();

export function triggerHaptic(pattern = 10) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {}
  }
}
