/**
 * High-DPI Canvas Visual Effects Engine for 2048.
 * Renders pixel sparks, expanding shockwave rings, multi-merge energy arcs,
 * floating score/combo callouts, and celebratory fireworks — 60/120fps GPU-friendly.
 */

const TILE_PALETTE = {
  2: '#FAF7F0',
  4: '#ECE0C8',
  8: '#DC8C52',
  16: '#BF4E22',
  32: '#B43B24',
  64: '#8E241B',
  128: '#DFB44B',
  256: '#D49C2A',
  512: '#C08217',
  1024: '#9E630D',
  2048: '#DFAA3B',
  4096: '#F0C45A'
};

const TIER_CALLOUTS = {
  128: 'FORGED 128',
  256: 'TEMPERED 256',
  512: 'BLAZING 512',
  1024: 'CROWN 1024',
  2048: '2048 FORGED!'
};

export class ParticleSystem {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.rings = [];
    this.arcs = [];
    this.popups = [];
    this.rafId = null;
    this.lastTime = 0;
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  isReducedMotion() {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  startLoop() {
    if (!this.rafId) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame((now) => this.loop(now));
    }
  }

  /**
   * Standard particle burst (used for Hammer smash and individual merges).
   */
  burst(x, y, value, { count = 12, smash = false, power = 1 } = {}) {
    if (this.isReducedMotion()) return;

    const baseColor = TILE_PALETTE[value] || '#F5C451';
    const isHigh = value >= 128;

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const baseSpeed = smash ? 2.8 : 1.5 + power * 0.65;
      const speed = baseSpeed + Math.random() * (smash ? 4.4 : 2.3 * power);
      const isPixelShard = smash || i % 2 === 0;

      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (smash ? 1.5 : 0.6),
        size: smash ? 4.5 + Math.random() * 5 : (isHigh ? 3.5 : 2.8) + Math.random() * (isHigh ? 4.5 : 2.8),
        rotation: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.24,
        alpha: 1,
        decay: smash ? 0.025 + Math.random() * 0.014 : 0.026 + Math.random() * 0.016,
        gravity: smash ? 0.17 : 0.06,
        drag: 0.955,
        color: i % 4 === 0 ? '#FFF9E6' : i % 5 === 0 && isHigh ? '#FFDA75' : baseColor,
        shape: isPixelShard ? 'square' : (isHigh && i % 3 === 0 ? 'diamond' : 'circle')
      });
    }

    this.startLoop();
  }

  /**
   * Expanding shockwave ring centered on a tile collision.
   */
  spawnRing(x, y, value, { maxRadius = 52, lineWidth = 3, delay = 0 } = {}) {
    if (this.isReducedMotion()) return;
    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius,
      lineWidth,
      alpha: 0.85,
      color: TILE_PALETTE[value] || '#F5C451',
      delay
    });
    this.startLoop();
  }

  /**
   * Crisp retro arcade floating popup (+value, DOUBLE!, TRIPLE!, etc.) on canvas.
   */
  spawnPopup(x, y, text, { color = '#FFF9EB', bg = null, size = 14, rise = 34, duration = 680 } = {}) {
    if (this.isReducedMotion()) return;
    // Clamp slightly inward so text never clips at board edges
    const clampedX = Math.max(46, Math.min(this.width - 46, x));
    const clampedY = Math.max(26, Math.min(this.height - 16, y));

    this.popups.push({
      x: clampedX,
      y: clampedY,
      startY: clampedY,
      text,
      color,
      bg,
      size,
      rise,
      elapsed: 0,
      duration
    });
    this.startLoop();
  }

  /**
   * Pixelated golden energy arc connecting simultaneous multi-merge points!
   */
  spawnEnergyArc(p1, p2, color = '#F5C451') {
    if (this.isReducedMotion()) return;
    // Generate jagged 8-bit lightning waypoints between p1 and p2
    const segments = 6;
    const points = [{ x: p1.x, y: p1.y }];
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const jitter = (Math.random() - 0.5) * Math.min(22, len * 0.16);
      points.push({
        x: p1.x + dx * t + nx * jitter,
        y: p1.y + dy * t + ny * jitter
      });
    }
    points.push({ x: p2.x, y: p2.y });

    this.arcs.push({
      points,
      color,
      alpha: 1,
      elapsed: 0,
      duration: 340
    });
    this.startLoop();
  }

  /**
   * Full choreographed merge celebration covering single joins, multi-merge combos,
   * streak chains, and epic milestone fireworks.
   */
  celebrateMerges(mergePoints, { highestValue = 4, streak = 1 } = {}) {
    if (this.isReducedMotion() || mergePoints.length === 0) return;

    const count = mergePoints.length;

    // 1. Per-tile impact burst + shockwave + floating +value pop
    for (const pt of mergePoints) {
      const val = pt.value;
      const tierPower =
        val >= 1024 ? 1.8 :
        val >= 256 ? 1.45 :
        val >= 64 ? 1.2 :
        val >= 16 ? 1.0 : 0.85;

      const sparkCount =
        val >= 1024 ? 28 :
        val >= 256 ? 20 :
        val >= 64 ? 14 :
        val >= 16 ? 10 : 7;

      this.burst(pt.x, pt.y, val, { count: sparkCount, power: tierPower });
      this.spawnRing(pt.x, pt.y, val, {
        maxRadius: val >= 256 ? 68 : val >= 32 ? 54 : 42,
        lineWidth: val >= 256 ? 3.5 : 2.4
      });

      if (val >= 64) {
        this.spawnRing(pt.x, pt.y, 2048, {
          maxRadius: val >= 512 ? 84 : 66,
          lineWidth: 1.8,
          delay: 70
        });
      }

      // Floating +value right above the joined tile
      const labelColor = val <= 4 ? '#FAF7F2' : (TILE_PALETTE[val] || '#FFE484');
      this.spawnPopup(pt.x, pt.y - 10, `+${val}`, {
        color: labelColor,
        size: val >= 128 ? 16 : 13,
        rise: 28,
        duration: 600
      });
    }

    // 2. Simultaneous Multi-Merge: connect join points with glowing 8-bit energy arcs + combo callout!
    if (count >= 2) {
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < count; i++) {
        cx += mergePoints[i].x;
        cy += mergePoints[i].y;
        if (i > 0) {
          this.spawnEnergyArc(mergePoints[i - 1], mergePoints[i], '#FFD25A');
        }
      }
      if (count >= 3) {
        // Close the loop for Triple / Quadra combos!
        this.spawnEnergyArc(mergePoints[count - 1], mergePoints[0], '#FF9F45');
      }
      cx /= count;
      cy /= count;

      const comboLabel =
        count >= 5 ? `MEGA x${count}` :
        count === 4 ? 'QUADRA x4' :
        count === 3 ? 'TRIPLE x3' : 'DOUBLE x2';

      this.spawnPopup(cx, cy - 22, comboLabel, {
        color: '#FAF7F0',
        bg: count >= 3 ? '#B42C24' : '#B83D1B',
        size: count >= 3 ? 15 : 13.5,
        rise: 40,
        duration: 860
      });
    }

    // 3. Milestone tier callout (128, 256, 512, 1024, 2048)
    const tierCallout = TIER_CALLOUTS[highestValue] || (highestValue >= 4096 ? `FORGED ${highestValue}` : null);
    if (tierCallout) {
      const hero = mergePoints.find((p) => p.value === highestValue) || mergePoints[0];
      this.spawnPopup(hero.x, hero.y - 34, tierCallout, {
        color: '#1D1A17',
        bg: '#DFAA3B',
        size: highestValue >= 1024 ? 17 : 14.5,
        rise: 46,
        duration: 1000
      });
    } else if (streak >= 3 && count === 1) {
      // Show chain callout on sustained streaks
      const pt = mergePoints[0];
      this.spawnPopup(pt.x, pt.y - 30, `${streak}x CHAIN`, {
        color: '#FAF7F0',
        bg: '#B83D1B',
        size: 13,
        rise: 36,
        duration: 760
      });
    }

    // 4. Epic fireworks waves for 512 / 1024 / 2048+
    if (highestValue >= 512) {
      const waves = highestValue >= 2048 ? 4 : highestValue >= 1024 ? 3 : 2;
      for (let w = 0; w < waves; w++) {
        setTimeout(() => {
          const fx = this.width * (0.2 + Math.random() * 0.6);
          const fy = this.height * (0.18 + Math.random() * 0.55);
          this.burst(fx, fy, w % 2 === 0 ? 2048 : 32, { count: 18, power: 1.5 });
          this.spawnRing(fx, fy, 2048, { maxRadius: 62, lineWidth: 2 });
        }, 120 + w * 140);
      }
    }
  }

  /**
   * Fires 8-bit energy beams from merged tiles up toward the Quest Boss HP bar.
   */
  fireBossBeams(mergePoints, { damage = 0, isCrit = false } = {}) {
    if (this.isReducedMotion() || !mergePoints.length || damage <= 0) return;

    const target = { x: this.width / 2, y: 4 };
    const color = isCrit ? '#DFAA3B' : '#E05D34';

    for (const pt of mergePoints) {
      this.spawnEnergyArc(pt, target, color);
    }

    const label = isCrit ? `CRIT -${damage}` : `HIT -${damage}`;
    this.spawnPopup(this.width / 2, 24, label, {
      color: '#FAF7F0',
      bg: isCrit ? '#B42C24' : '#B83D1B',
      size: isCrit ? 15 : 13.5,
      rise: 22,
      duration: 780
    });
  }

  loop(now) {
    const dt = Math.min(32, Math.max(8, now - this.lastTime));
    const step = dt / 16.667;
    this.lastTime = now;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Expanding Shockwave Rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      if (r.delay > 0) {
        r.delay -= dt;
        continue;
      }
      r.radius += (r.maxRadius - r.radius) * 0.2 * step + 1.1 * step;
      r.alpha -= 0.045 * step;

      if (r.alpha <= 0 || r.radius >= r.maxRadius) {
        this.rings.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, r.alpha);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.lineWidth * r.alpha);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Multi-Merge Energy Arcs
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      const arc = this.arcs[i];
      arc.elapsed += dt;
      const progress = arc.elapsed / arc.duration;
      if (progress >= 1) {
        this.arcs.splice(i, 1);
        continue;
      }

      const alpha = 1 - progress * progress;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Outer warm glow stroke
      ctx.globalAlpha = alpha * 0.45;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = 7 * (1 - progress * 0.5);
      ctx.beginPath();
      arc.points.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();

      // Inner bright core stroke
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#FFFDF0';
      ctx.lineWidth = 2.4 * (1 - progress * 0.4);
      ctx.beginPath();
      arc.points.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      ctx.restore();
    }

    // 3. Particles (squares, diamonds, circles)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vy += p.gravity * step;
      p.vx *= Math.pow(p.drag, step);
      p.rotation += p.vRot * step;
      p.alpha -= p.decay * step;

      if (p.alpha <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      if (p.shape === 'square') {
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      } else if (p.shape === 'diamond') {
        const s = p.size * 0.7;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.7, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.7, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Floating Arcade Callouts (+16, DOUBLE x2!, SWEET!, etc.)
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.elapsed += dt;
      const t = pop.elapsed / pop.duration;
      if (t >= 1) {
        this.popups.splice(i, 1);
        continue;
      }

      const easeOut = 1 - Math.pow(1 - t, 3);
      const y = pop.startY - pop.rise * easeOut;
      const scale = t < 0.16 ? 0.65 + (t / 0.16) * 0.45 : t < 0.3 ? 1.1 - ((t - 0.16) / 0.14) * 0.1 : 1;
      const alpha = t < 0.68 ? 1 : Math.max(0, 1 - (t - 0.68) / 0.32);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pop.x, y);
      ctx.scale(scale, scale);
      ctx.font = `800 ${pop.size}px "JetBrains Mono", "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (pop.bg) {
        const metrics = ctx.measureText(pop.text);
        const padX = 9;
        const boxW = metrics.width + padX * 2;
        const boxH = pop.size + 10;
        const r = 7;

        ctx.fillStyle = pop.bg;
        ctx.shadowColor = 'rgba(20, 14, 8, 0.32)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 3;
        this.roundRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, r);
        ctx.fill();

        ctx.shadowColor = 'transparent';
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, 0, 0.5);
      } else {
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(28, 22, 17, 0.68)';
        ctx.strokeText(pop.text, 0, 0);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, 0, 0);
      }
      ctx.restore();
    }

    if (
      this.particles.length > 0 ||
      this.rings.length > 0 ||
      this.arcs.length > 0 ||
      this.popups.length > 0
    ) {
      this.rafId = requestAnimationFrame((ts) => this.loop(ts));
    } else {
      this.rafId = null;
    }
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
